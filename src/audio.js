// 音(BGM と効果音)。すべて Web Audio で合成する。音声ファイルなし、file:// で動く。
// ファミコン(2A03)風の音源: パルス2ch + 三角波 + ノイズ + DPCM キック。曲はトラッカー風のパターンデータ。
// API は docs/AUDIO.md の通り。AudioContext が使えない/まだ解錠されていないときは何もしない(例外を出さない)。
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : this;
  var SF = (W.SF = W.SF || {});
  var AC = W.AudioContext || W.webkitAudioContext;
  var STORE = 'sf.audio';
  var LOOKAHEAD = 0.15;   // 何秒先まで予約するか
  var TICK_MS = 25;       // スケジューラの周期
  var FADE = 1.0;         // BGM のクロスフェード秒
  var MAX_VOICES = 16;    // 効果音の同時発音数
  var THROTTLE = 0.04;    // 同じ効果音の最短間隔(秒)
  var BGM_TRIM = 0.62;    // BGM を効果音より少し下げる
  var SE_TRIM = 1.0;

  // ---------------------------------------------------------------- 設定(localStorage)
  var vol = { master: 0.8, bgm: 0.6, se: 0.8 };
  var muted = false;
  try {
    var saved = JSON.parse(W.localStorage.getItem(STORE) || 'null');
    if (saved) {
      ['master', 'bgm', 'se'].forEach(function (k) { if (typeof saved[k] === 'number' && isFinite(saved[k])) vol[k] = clamp01(saved[k]); });
      muted = !!saved.muted;
    }
  } catch (e) {}
  function save() { try { W.localStorage.setItem(STORE, JSON.stringify({ master: vol.master, bgm: vol.bgm, se: vol.se, muted: muted })); } catch (e) {} }
  function clamp01(v) { v = +v; return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ================================================================ 2A03 のしくみ
  var CPU = 1789773;      // NTSC の CPU クロック
  var FR = 1 / 60;        // 1 フレーム(エンベロープ・マクロ・エフェクトはこの単位で動く)
  // ノイズの周期表(NTSC)。0 が一番高く、15 が一番低い
  var NOISE_P = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];
  // ミキサー: 実機の非線形ミキサーを線形近似した各チャンネルの振幅(音量15のとき、±1 の波形に掛ける)
  var MIX = 3.4;
  var AMP = { pulse: 0.0565 * MIX, tri: 0.064 * MIX, noise: 0.037 * MIX, dmc: 0.2125 * MIX };
  var SE_MIX = 1.5;       // 効果音はこの倍率で鳴らす(ゲーム中に埋もれないように)

  var NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  var NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
  function midi(name) { // "c5" "f#4" "bb3" → MIDI 番号(c4 = 60)
    var m = /^([a-g])(#|b)?(-?\d)$/.exec(name);
    if (!m) return null;
    return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
  }
  function noteName(m) { return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  // 周波数 ⇔ 周期レジスタ(11bit)。音程は必ずこの表に丸められる(実機と同じ微妙なズレが出る)
  function period(kind, f) { return Math.round(CPU / ((kind === 'tri' ? 32 : 16) * Math.max(1, f)) - 1); }
  function periodHz(kind, P) {
    P = Math.round(P);
    if (kind === 'tri') { P = clamp(P, 2, 2047); return CPU / (32 * (P + 1)); }
    P = clamp(P, 8, 2047); return CPU / (16 * (P + 1));
  }
  // ビブラートの深さ(周期の単位)。4xy の y → 振れ幅
  var VIB_DEPTH = [0, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20, 24, 28];

  // ================================================================ 楽器(FamiTracker 風のマクロ)
  // v: 音量 0..15 のフレーム列、d: デューティ 0=12.5% 1=25% 2=50% 3=75%(ノイズでは 0=長周期 1=短周期)、
  // a: アルペジオ(半音、絶対値)、p: ピッチ(周期への相対値、フレームごとに足し込む)。
  // "|" より後ろはループする(無ければ最後の値を保つ。p は終わったら止まる)。
  // vib: "xy" = ビブラート(4xy と同じ)を vd フレーム後から自動でかける。
  var INST = {
    // パルス
    a: { v: '15 14 13 12 11 10 10 9 9 8 8 7 | 7', d: '2 2 1' },                 // はずむリード(50%→25%)
    L: { v: '15 15 14 13 13 12 | 12', d: '2 2 2 1', vib: '45', vd: 16 },         // 夜・ボスの主旋律
    l: { v: '13 14 13 12 12 11 11 | 11', d: '0 0 | 1 1 1 1 1 1 2 2 2 2 2 2', vib: '34', vd: 20 }, // デューティを揺らす(コーラス風)
    g: { v: '9 11 12 12 11 11 10 10 9 9 8 8 | 8', d: '2', vib: '33', vd: 24 },    // やさしい音
    b: { v: '13 10 8 6 4 3 2 1 0', d: '1' },                                     // 短いブリップ(分散和音)
    c: { v: '11 10 9 9 8 8 7 7 6 6 5 5 4 | 4', d: '0' },                         // 和音アルペジオ(長め)
    s: { v: '13 10 8 6 4 3 2 1 0', d: '0' },                                     // 和音スタブ(短い)
    // 三角波(音量は無い。0 で消えるだけ)
    T: { v: '15' },                                                              // 伸ばす
    t: { v: '15 15 15 15 15 15 15 15 0' },                                       // スタッカート
    u: { v: '15 15 15 15 15 0' },                                                // とても短い
    tk: { v: '15 15 15 15 0', p: '0 250 260 260' },                              // キック(三角波の急降下)
    // ノイズ(d: 0=長周期のホワイトノイズ 1=短周期の金属音)
    nh: { v: '6 4 2 1 0', d: '0' },
    nx: { v: '3 2 1 0', d: '0' },
    no: { v: '6 6 5 5 4 4 3 3 2 2 2 1 1 1 0', d: '0' },
    ns: { v: '13 12 10 9 8 7 6 5 4 3 2 2 1 1 0', a: '0 2 3 4 | 4', d: '0' },
    nS: { v: '15 15 13 12 11 10 9 8 7 6 5 4 3 2 1 1 0', a: '0 1 3 4 | 4', d: '0' },
    nk: { v: '11 8 5 2 0', a: '0 1 2 3', d: '0' },
    nc: { v: '13 13 12 12 11 11 10 10 10 9 9 9 8 8 8 7 7 7 6 6 6 6 5 5 5 5 4 4 4 4 3 3 3 3 3 2 2 2 2 2 1 1 1 1 1 1 0', d: '0' },
    nt: { v: '6 3 1 0', d: '1' },
    nT: { v: '5 3 1 0', d: '1' },
    nm: { v: '9 6 3 1 0', d: '1' }
  };
  // ノイズの列で使うドラム記号 → 楽器・ノイズ周期(0..15)。tri: 三角波キックを重ねる、dmc: DPCM キックを鳴らす
  var DRUMS = {
    k: { i: 'nk', n: 12, tri: 1 }, K: { i: 'nk', n: 12, dmc: 1 },
    s: { i: 'ns', n: 5 }, S: { i: 'nS', n: 5 },
    h: { i: 'nh', n: 1 }, x: { i: 'nx', n: 1 }, o: { i: 'no', n: 2 },
    c: { i: 'nc', n: 3 }, C: { i: 'nc', n: 3, tri: 1 },
    t: { i: 'nt', n: 1 }, T: { i: 'nT', n: 4 }, m: { i: 'nm', n: 8 }
  };
  function macro(str) {
    if (str == null) return null;
    var seq = [], loop = -1;
    String(str).trim().split(/\s+/).forEach(function (x) { if (x === '|') loop = seq.length; else if (x !== '') seq.push(+x); });
    return seq.length ? { s: seq, l: loop < seq.length ? loop : -1 } : null;
  }
  function mval(m, k, def) {
    if (!m) return def;
    if (k < m.s.length) return m.s[k];
    if (m.l >= 0) return m.s[m.l + (k - m.l) % (m.s.length - m.l)];
    return m.s[m.s.length - 1];
  }
  function mdelta(m, k) { // 相対マクロ(終わったら 0)
    if (!m) return 0;
    if (k < m.s.length || m.l < 0) return k < m.s.length ? m.s[k] : 0;
    return m.s[m.l + (k - m.l) % (m.s.length - m.l)];
  }
  function inst(song, key) {
    var src = (song && song.inst && song.inst[key]) || INST[key] || INST.a;
    if (!src._m) src._m = { v: macro(src.v), d: macro(src.d), a: macro(src.a), p: macro(src.p), vib: src.vib ? parseInt(src.vib, 16) : 0, vd: src.vd || 0 };
    return src._m;
  }
  // 音量マクロの長さ(ループ無しで 0 に落ちるならそこまで)
  function naturalFrames(im) {
    var v = im.v; if (!v || v.l >= 0) return Infinity;
    return v.s[v.s.length - 1] === 0 ? v.s.length : Infinity;
  }

  // ================================================================ パターンの書き方
  // 1 トークン = 1 行(16分音符)。"音[@楽器][v音量][エフェクト...][:行数]"
  //   音: c5 f#4 bb3 / . = 何もしない(前の音が続く) / - または r = 音を切る
  //   @x 楽器(1文字)、v0..vf 音量(以後も保持)、エフェクトは大文字1字+16進2桁:
  //   Axy アルペジオ(0,+x,+y 半音を毎フレーム切替 = 和音) Pxx ポルタメント Uxx/Dxx ピッチを上/下へスライド
  //   Vxy ビブラート(x=速さ y=深さ) Wxx デューティ固定(0..3) Sxx xx フレーム後に音を切る Gxx xx フレーム遅らせて鳴らす
  //   :n はそのトークンが n 行を占める(= 後ろに "." が n-1 個あるのと同じ)
  // ノイズの列は 1 文字 = 1 行のドラム記号(DRUMS)、"." は何もしない、"-" は切る。空白は無視。
  var TOK = /^(?:([a-g](?:#|b)?-?\d)|(\.)|(-|r))(?:@(\w))?(?:v([0-9a-fA-F]))?((?:[A-Z][0-9a-fA-F]{2})*)(?::(\d+))?$/;
  function parsePattern(src, ch, warn) {
    if (Array.isArray(src)) src = src.join(' ');
    src = String(src);
    var rows = [];
    if (ch === 'no') {
      src.replace(/\s+/g, '').split('').forEach(function (c) {
        if (c === '.') rows.push(null);
        else if (c === '-') rows.push({ cut: true });
        else if (DRUMS[c]) rows.push({ drum: c });
        else { warn('不明なドラム記号 ' + c); rows.push(null); }
      });
      return rows;
    }
    src.trim().split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      var m = TOK.exec(tok);
      if (!m) { warn('読めないトークン ' + tok); rows.push(null); return; }
      var len = m[7] ? Math.max(1, +m[7]) : 1, e = null;
      if (m[1] || m[3] || m[4] || m[5] || m[6]) {
        e = {};
        if (m[1]) e.n = midi(m[1]);
        if (m[3]) e.cut = true;
        if (m[4]) e.i = m[4];
        if (m[5]) e.v = parseInt(m[5], 16);
        if (m[6]) { e.fx = {}; m[6].replace(/([A-Z])([0-9a-fA-F]{2})/g, function (_, k, h) { e.fx[k] = parseInt(h, 16); }); }
      }
      rows.push(e);
      for (var i = 1; i < len; i++) rows.push(null);
    });
    return rows;
  }

  // ---- 曲を書くための小さな道具(結果はただのパターン文字列)
  // 和音名: C Am G7 Fmaj7 Bdim E5(パワーコード) Csus4 …。"F/G" は 1 小節を半分ずつ。
  var QUAL = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7], sus2: [0, 2, 7], '5': [0, 7, 12] };
  function chord(name) {
    var m = /^([A-G])(#|b)?(.*)$/.exec(name) || [0, 'C', '', ''];
    return { root: (NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, iv: QUAL[m[3]] || QUAL[''] };
  }
  function chordRows(list) { // 1 行ごとの和音
    var out = [];
    list.trim().split(/\s+/).forEach(function (bar) {
      var parts = bar.split('/'), n = parts.length;
      for (var r = 0; r < 16; r++) out.push(chord(parts[Math.floor(r * n / 16)]));
    });
    return out;
  }
  function tok(m, inst, v, fx) { return noteName(m) + (inst ? '@' + inst : '') + (v != null ? 'v' + v.toString(16) : '') + (fx || ''); }
  // ベース: R=根音 3 5 7 6 2 O=オクターブ上 L=5度下 a=次の小節の根音へ半音下から . -
  function bassLine(chords, rhythm, oct, ins) {
    var rows = chordRows(chords), out = [];
    for (var r = 0; r < rows.length; r++) {
      var c = rhythm[r % rhythm.length], ch = rows[r], base = ch.root + 12 * (oct + 1);
      if (c === '.' || c === '-') { out.push(c); continue; }
      var semi = { R: 0, '3': ch.iv[1], '5': 7, '7': ch.iv[3] || 10, '6': 9, '2': 2, O: 12, L: -5 }[c];
      var m;
      if (c === 'a') { var nx = rows[(r - r % 16 + 16) % rows.length]; m = nx.root + 12 * (oct + 1) - 1; if (m < base - 6) m += 12; }
      else if (semi == null) { out.push('.'); continue; } else m = base + semi;
      out.push(tok(m, ins));
    }
    return out.join(' ');
  }
  // 和音スタブ: x = 根音 + Axy(1チャンネルで和音を 60Hz アルペジオ)
  function stabs(chords, rhythm, oct, ins, v) {
    var rows = chordRows(chords), out = [];
    for (var r = 0; r < rows.length; r++) {
      var c = rhythm[r % rhythm.length], ch = rows[r];
      if (c !== 'x') { out.push(c === '-' ? '-' : '.'); continue; }
      var x = Math.min(15, ch.iv[1]), y = Math.min(15, ch.iv[2]);
      out.push(tok(ch.root + 12 * (oct + 1), ins, v, 'A' + x.toString(16) + y.toString(16)));
    }
    return out.join(' ');
  }
  // 分散和音: 数字 = 和音の何番目の音(下から、足りなければ上のオクターブ)
  function broken(chords, rhythm, oct, ins, v) {
    var rows = chordRows(chords), out = [];
    for (var r = 0; r < rows.length; r++) {
      var c = rhythm[r % rhythm.length], ch = rows[r];
      if (!/\d/.test(c)) { out.push(c === '-' ? '-' : '.'); continue; }
      var i = +c, n = Math.min(ch.iv.length, 4);
      out.push(tok(ch.root + ch.iv[i % n] + 12 * Math.floor(i / n) + 12 * (oct + 1), ins, v));
    }
    return out.join(' ');
  }
  function rep(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s; return o; }

  // ================================================================ 曲データ
  // 各曲: bpm(1 拍 = 4 行)、groove(行の長さの比、はね)、key、echo(パルス2の "~" フレーム: d 行遅れ・音量 v・デューティ w)、
  // p1 p2 tr no = チャンネルごとのパターン、order = フレーム表("p1 p2 tr no" のパターン名、- は無音、~ はエコー)、loop = ループ先のフレーム番号。
  // 1 フレームの長さは一番長いパターンに合わせ、短いパターンは繰り返す。
  var DAY_A = 'F Am Bb C F Dm Gm/C F', DAY_B = 'Bb C Am Dm Gm Am Bb C';
  var DUSK_A = 'Cm Ab Fm G Cm Ab Fm/G Cm', DUSK_B = 'Ab/Adim Bb/Bdim Cm/C#dim Ddim/D7 Fm Ab G G';
  var NI_I = 'Dm Dm Bb A', NI_A = 'Dm Dm Bb C Dm Dm Bb A', NI_B = 'Gm Gm Dm Dm Bb C A A', NI_C = 'F C Dm Bb Gm Bb A A';
  var BO_I = 'E5 E5', BO_A = 'E5 F5 E5 F5 E5 F5 C5 B5', BO_B = 'Am Am F F Dm C B B';
  var TI_I = 'D A', TI_A = 'D Bm G A D Bm G/A D', TI_B = 'Bm G D A Bm G Em A7';
  var RE_V = 'Cmaj7 Fmaj7 Cmaj7 G';
  var NI_BEAT = 'k.h.s.hkk.h.s.h.', BO_BEAT = 'K.hhs.hKK.hhs.hs', TI_BEAT = 'k.h.s.h.k.k.s.h.';

  var SONGS = {
    // タイトル: 希望に満ちた宇宙の冒険。D メジャー 126BPM。イントロ2小節 → A(エコー)→ B(スタブ)→ A(分散和音)
    title: {
      bpm: 126, key: 'D major', echo: { d: 3, v: 5, w: 0 },
      p1: {
        i: 'd5@l:2 f#5:2 a5:2 d6:10  e6:2 d6:2 c#6:2 a5:10',
        a: ['a4@l:2 d5:2 a5:6 g5:2 f#5:2 e5:2  f#5:6 e5:2 d5:4 b4:4  g5:2 b5:2 d6:6 c#6:2 b5:2 a5:2  a5:6 g5:2 f#5:4 e5:4',
            'a4:2 d5:2 a5:6 g5:2 f#5:2 e5:2  f#5:2 g5:2 a5:4 d6:4 b5:4  g5:2 a5:2 b5:2 d6:2 c#6:4 e6:4  d6:12 r:4'],
        b: ['b5@L:4 a5:2 f#5:2 d5:4 f#5:4  g5:4 f#5:2 d5:2 b4:4 d5:4  f#5:2 a5:2 d6:4 c#6:2 d6:2 e6:4  c#6:8 a5:8',
            'b5:4 a5:2 f#5:2 d5:4 f#5:4  g5:4 a5:2 b5:2 d6:4 g6:4  f#6:4 e6:4 b5:4 g5:4  a5:2 b5:2 c#6:2 e6:2 g6:4 a6:4']
      },
      p2: { i: stabs(TI_I, 'x.......x...x...', 4, 'c', 10), b: stabs(TI_B, 'x..x..x.x..x..x.', 4, 's', 10), a2: broken(TI_A, '0.1.2.1.0.1.2.1.', 4, 'b', 7) },
      tr: { i: 'd2@T:16 a1:16', a: bassLine(TI_A, 'R...O.R.R...O.5.', 2, 't'), b: bassLine(TI_B, 'R.R.O.R.R.R.O.R.', 2, 't') },
      no: {
        i: 'C...h...h...h... k.h.s.h.s.s.SsSS',
        a: 'C.h.s.h.k.k.s.h.' + rep(TI_BEAT, 2) + 'k.h.s.h.k.k.s.ss' + rep(TI_BEAT, 3) + 'k.h.s.s.ssssSSSS',
        b: 'C.h.s.hkk.h.s.h.' + rep('k.h.s.hkk.h.s.h.', 6) + 'k.s.s.s.SsSsSSSS'
      },
      order: ['i i i i', 'a ~ a a', 'b b b b', 'a a2 a a'], loop: 1
    },
    // 昼: のどかな田園。F メジャー 88BPM、ゆるいはね。歌えるメロディー(問い 4 小節 → 答え 4 小節)、長い音と息つぎ。
    // 耳にやさしく: 主旋律は 50%/25% デューティでふわっと立ち上がって小さめに保つ(遅れてビブラート)、12.5% と高音域の長い音は使わない。
    // 三角波のベースは根音と5度・歩くベース、ノイズは暗めのシェイカーだけ(キック・スネア無し)。
    // イントロ2 → A(静かな分散和音)→ A'(変奏・エコー)→ B(IV・vi の色、8分の分散和音)→ A(内声の対旋律)→ 2小節の息つぎ → A へ
    day: {
      bpm: 88, groove: [1.08, 0.92], key: 'F major', echo: { d: 3, v: 4, w: 2 }, dmcLevel: 80, // $4011 で三角波・ノイズを約 0.57 倍に
      inst: {
        m: { v: '5 8 9 9 8 8 8 7 7 7 7 6 6 6 6 5 | 5', d: '2', vib: '43', vd: 22 },        // 主旋律(50%、やわらかい立ち上がり)
        n: { v: '5 8 9 9 8 8 7 7 7 6 6 6 6 5 | 5', d: '1 2 2 1', vib: '43', vd: 22 },    // 変奏(25% 寄り、少しだけ明るい)
        k: { v: '3 5 6 6 6 5 5 5 5 5 5 4 | 4', d: '1', vib: '32', vd: 30 },                // 内声の対旋律(小さく)
        B: { v: '15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 15 0' }, // 三角波ベース(少し切って息つぎ)
        w: { v: '9 8 7 6 6 5 5 4 4 4 3 3 3 2 2 2 2 1 1 1 1 0', d: '2' },                  // ハープ風の分散和音(減衰)
        nx: { v: '3 2 1 0', a: '4', d: '0' },                                               // 暗めのシェイカー(ノイズ周期を下げる)
        nh: { v: '4 3 2 1 0', a: '4', d: '0' }
      },
      p1: {
        i: 'r:32',
        a: ['a4@m:4 c5:4 f5:6 e5:2  e5:4 c5:4 a4:8  d5:4 f5:4 bb5:6 a5:2  g5:12 r:4',
            'a4:4 c5:4 f5:6 g5:2  a5:4 f5:4 d5:8  d5:4 bb4:2 d5:2 c5:6 e5:2  f5:12 r:4'],
        v: ['a4@n:4 c5:4 f5:6 e5:2  e5:2 d5:2 c5:4 a4:8  d5:4 f5:4 bb5:4 a5:2 g5:2  c6:6 bb5:2 g5:8',
            'a5:6 g5:2 f5:4 c5:4  d5:4 f5:4 a5:8  g5:4 bb5:2 a5:2 g5:6 e5:2  f5:12 r:4'],
        b: ['f5@m:6 d5:2 bb4:8  g5:6 e5:2 c5:8  a5:6 g5:2 e5:4 c5:4  d5:12 r:4',
            'bb4:4 d5:4 g5:6 f5:2  e5:4 c5:4 a5:6 g5:2  f5:4 d5:4 bb5:4 a5:4  g5:6 a5:2 g5:4 e5:4'],
        t: 'r:32'
      },
      p2: {
        i: broken('F C', '0.1.2.3.4.3.2.1.', 3, 'w', 5),
        r: broken(DAY_A, '0...1...2...1...', 3, 'w', 6),
        b: broken(DAY_B, '0.1.2.3.4.3.2.1.', 3, 'w', 5),
        k: 'a4@k:16 g4:16 f4:16 e4:16  a4:8 c5:8 a4:16 bb4:8 g4:8 a4:12 r:4'
      },
      tr: { i: bassLine('F C', 'R.......5.......', 1, 'B'), a: bassLine(DAY_A, 'R.......5...3...', 1, 'B'),
            a2: bassLine(DAY_A, 'R...5...O...5...', 1, 'B'), b: bassLine(DAY_B, 'R...3...5...a...', 1, 'B') },
      no: {
        x: rep('..x...x...x...x.', 3) + '..x...x.........',
        h: rep('..x...h...x...h.', 3) + '..x...h...x.x.x.'
      },
      order: ['i i i -', 'a r a -', 'v ~ a2 x', 'b b b h', 'a k a2 x', 't i i -'], loop: 1
    },
    // 夕方: 昼のモチーフを C マイナーで和声づけし直し、時計のチクタク。B で半音ずつ上がって緊張が高まる。108BPM
    dusk: {
      bpm: 108, key: 'C minor', echo: { d: 4, v: 4, w: 0 },
      p1: {
        i: 'r:28 g4@l:4',
        a: ['c5@l:3 c5:1 eb5:2 g5:2 ab5:3 g5:1 eb5:4  f5:2 eb5:2 d5:2 c5:2 d5:4 g4:4  ab5:3 ab5:1 c6:2 ab5:2 g5:3 f5:1 eb5:4  d5:2 eb5:2 f5:2 eb5:2 d5:6 r:2',
            'c5:3 c5:1 eb5:2 g5:2 c6:3 b5:1 c6:4  eb6:2 d6:2 c6:2 bb5:2 ab5:4 eb5:4  f5:2 ab5:2 c6:2 ab5:2 g5:2 b5:2 d6:2 b5:2  c6:4 g5:2 eb5:2 c5:4 r:4'],
        b: 'c5@L:8 c5:8  d5:8 d5:8  eb5:8 e5:8  f5:8 f#5:8  f5:4 ab5:4 c6:8  eb6:8 d6:4 c6:4  b5:16  b5:8 d6:4 g5U01:4'
      },
      p2: { b: stabs(DUSK_B, 'x.x.x.x.x.x.x.x.', 4, 's', 8) },
      tr: { i: bassLine('Cm Cm', 'R..R............', 2, 't'), a: bassLine(DUSK_A, 'R..R....R..R....', 2, 't'),
            b: bassLine('Ab/A Bb/B Cm/C# D/D', 'R.......R.......', 2, 't') + ' ' + bassLine('Fm Ab G G', 'R.R.O.R.R.R.O.R.', 2, 't') },
      no: {
        i: 'k...T...t...T...k...T...t...T...',
        a: rep('k...T...t...T...', 7) + 'k...T...t.T.t.T.',
        b: rep('t.T.t.T.t.T.t.T.', 3) + 'k.T.t.T.k.T.s.T.' + rep('k.T.s.T.k.T.s.T.', 2) + 'k.t.s.t.k.t.s.ts' + 'ssssSsSsSSSSSSSS'
      },
      order: ['i - i i', 'a ~ a a', 'b b b b'], loop: 1
    },
    // 夜: 疾走する D マイナー 140BPM。和音アルペジオ、8分のオクターブベース。A(スタブ)→ B(分散)→ A(エコー)→ C(長い音)
    night: {
      bpm: 140, key: 'D minor', echo: { d: 3, v: 5, w: 1 },
      p1: {
        i: 'r:32 a4@L:2 d5:2 e5:2 f5:2 g5:2 a5:2 bb5:2 a5:2 c#5:4 e5:4 a5:8',
        a: ['d5@L:3 d5:3 f5:2 a5:4 g5:2 f5:2  e5:3 f5:3 e5:2 d5:4 a4:4  d5:3 d5:3 f5:2 bb5:4 a5:2 g5:2  a5:6 g5:2 e5:4 g5:4',
            'd5:3 d5:3 f5:2 a5:4 c6:2 bb5:2  a5:3 g5:3 f5:2 e5:4 f5:4  d6:3 c6:3 bb5:2 c6:4 d6:4  c#6:8 e6:4 a5:4'],
        b: ['g5@L:2 r:2 g5:2 bb5:2 d6:4 c6:2 bb5:2  a5:2 r:2 a5:2 g5:2 f5:4 g5:4  f5:2 r:2 f5:2 a5:2 d6:4 c6:2 a5:2  c6:4 a5:4 f5:4 d5:4',
            'bb5:2 a5:2 bb5:2 d6:2 f6:4 d6:4  e6:2 d6:2 c6:2 e6:2 g6:4 e6:4  c#6:4 e6:4 a6:4 g6:2 e6:2  a6:8 e6:2 c#6:2 a5:4'],
        c: ['a5@l:12 g5:2 a5:2  g5:8 e5:4 c5:4  f5:12 e5:2 f5:2  d5:8 f5:4 bb5:4',
            'bb5:12 a5:2 bb5:2  d6:8 c6:4 bb5:4  c#6:8 e6:8  a5@L:2 a5:2 r:2 a5:2 r:2 a5:2 c#6:2 e6:2']
      },
      p2: { i: stabs(NI_I, 'x..x..x...x..x..', 4, 's', 11), a: stabs(NI_A, 'x..x..x...x..x..', 4, 's', 11),
            b: broken(NI_B, '0121012101210121', 4, 'b', 7), c: broken(NI_C, '0.1.2.3.4.3.2.1.', 4, 'b', 7) },
      tr: { i: bassLine(NI_I, 'R.O.R.O.R.O.R.O.', 2, 't'), a: bassLine(NI_A, 'R.O.R.O.R.O.R.O.', 2, 't'),
            b: bassLine(NI_B, 'R.O.R.O.R.O.R.O.', 2, 't'), c: bassLine(NI_C, 'R.......R.O.R...', 2, 't') },
      no: {
        i: 'h.h.h.h.h.h.h.h.h.h.h.h.h.h.h.o.' + NI_BEAT + 'k.s.s.s.ssssSSSS',
        a: 'C.h.s.hkk.h.s.h.' + rep(NI_BEAT, 6) + 'k.h.s.hkk.s.SsSS',
        c: 'C...h...s...h...' + rep('k...h...s...h...', 5) + NI_BEAT + 'k.s.s.s.ssssSSSS'
      },
      order: ['i i i i', 'a a a a', 'b b b a', 'a ~ a a', 'c c c c'], loop: 1
    },
    // ボス: E フリジア 168BPM。パワーコードの刻み、DPCM キック、半音上(F)のぶつかり、最後に B メジャーで劇的に
    boss: {
      bpm: 168, key: 'E phrygian', echo: { d: 2, v: 6, w: 0 },
      p1: {
        i: 'r:32',
        a: ['e5@L:4 b5:4 c6:2 b5:2 a5:2 g5:2  f5:4 c6:4 b5:2 a5:2 g5:2 f5:2  e5:2 g5:2 b5:2 e6:6 d6:2 c6:2  c6:4 b5:4 a5:4 f5:4',
            'e5:4 b5:4 c6:2 b5:2 a5:2 g5:2  f5:4 c6:4 d6:2 c6:2 b5:2 a5:2  g5:2 a5:2 b5:2 c6:2 e6:4 g6:4  f#6:8 d#6:4 b5:4'],
        b: ['a5@L:6 b5:2 c6:4 e6:4  d6:4 c6:4 b5:4 a5:4  c6:6 d6:2 e6:4 f6:4  e6:4 d6:4 c6:4 a5:4',
            'f6:6 e6:2 d6:4 a5:4  g6:6 f6:2 e6:4 c6:4  f#6:4 d#6:4 b5:4 a5:4  b5:12 b5D04:4']
      },
      p2: { i: stabs(BO_I, 'x.xx.xx.x.xx.x.x', 3, 's', 12), a: stabs(BO_A, 'x.xx.xx.x.xx.x.x', 3, 's', 12), b: broken(BO_B, '0120012001200120', 4, 'b', 7) },
      tr: { i: bassLine(BO_I, 'RRORRRORRRORRORO', 2, 'u'), a: bassLine(BO_A, 'RRORRRORRRORRORO', 2, 'u'), b: bassLine(BO_B, 'R.R.O.R.R.R.O.R.', 2, 't') },
      no: {
        i: 'C.h.h.h.k.h.h.h.sssssssSSSSSSSSS',
        a: 'C.hhs.hKK.hhs.hs' + rep(BO_BEAT, 2) + 'K.hhs.hKK.s.SsSS' + 'C.hhs.hKK.hhs.hs' + rep(BO_BEAT, 2) + 'K.s.s.sss.SsSSSS',
        b: 'C.h.s.h.K.hKs.hh' + rep('K.h.s.h.K.hKs.hh', 6) + 'SsSsSsSsSSSSSSSS'
      },
      order: ['i i i i', 'a a a a', 'b b b b', 'a ~ a a'], loop: 1
    },
    // 報酬: 短いファンファーレ(3小節)のあと、おだやかなヴァンプ(4小節)をループ。C メジャー 132BPM
    reward: {
      bpm: 132, key: 'C major', echo: { d: 3, v: 4, w: 0 },
      p1: { f: 'g4@a:2 c5:2 e5:2 g5:2 c6:4 e6:4  f6:4 e6:2 d6:2 b5:4 g5:4  c6@L:12 r:4',
            v: 'e5@gv9:4 g5:4 b5:8  a5:4 g5:4 e5:8  g5:4 e5:4 c5:8  d5:8 r:8' },
      p2: { f: 'e4@av9:2 g4:2 c5:2 e5:2 g5:4 c6:4  a5:4 c6:2 b5:2 g5:4 d5:4  e5@L:12 r:4', v: broken(RE_V, '0.1.2.3.2.1.0.1.', 4, 'b', 5) },
      tr: { f: 'c3@t:4 c3:4 c3:4 c3:4  f2@T:8 g2:8  c3:12 r:4', v: bassLine(RE_V, 'R.......5.......', 2, 'T') },
      no: { f: 's.s.s.s.ssssSSSS k.h.s.h.k.h.s.ss C...............', v: 'x.......x...x...' },
      order: ['f f f f', 'v v v v'], loop: 1
    },
    // ゲームオーバー: 下がっていく短い悲しいジングル(A マイナー 76BPM)、そのあと小さな分散和音だけの静かなループ
    gameover: {
      bpm: 76, key: 'A minor',
      p1: { j: 'e5@gvc:4 d5:4 c5:4 b4:4  c5:2 b4:2 a4:4 g#4:8  a4:12 a4D01:4' },
      p2: { j: 'c5@gv8:4 b4:4 a4:4 g#4:4  a4:2 g#4:2 e4:4 e4:8  c4:16', q: broken('Am Am F E', '0.......1.......', 4, 'b', 3) },
      tr: { j: 'a2@T:8 g2:8  f2:8 e2:8  a1:12 r:4' },
      no: {},
      order: ['j j j -', '- q - -'], loop: 1
    }
  };
  var BGM_NAMES = Object.keys(SONGS);
  var CH = ['p1', 'p2', 'tr', 'no'];
  var DEF_INST = { p1: 'a', p2: 'c', tr: 'T' };

  // 曲を行の一覧にまとめる(最初に使うときに1回だけ)
  function compile(s) {
    if (s._c) return s._c;
    var warns = [];
    function warn(m) { if (warns.length < 20) warns.push(m); }
    var rows = { p1: [], p2: [], tr: [], no: [] }, total = 0, loopRow = 0, echoes = [], cache = {};
    function pat(ch, id) {
      var key = ch + ':' + id;
      if (!cache[key]) {
        var src = s[ch] && s[ch][id];
        if (src == null) { warn(ch + ' のパターン ' + id + ' がない'); cache[key] = []; } else cache[key] = parsePattern(src, ch, warn);
      }
      return cache[key];
    }
    s.order.forEach(function (fr, fi) {
      var ids = fr.trim().split(/\s+/), pats = {}, len = 0;
      CH.forEach(function (ch, ci) {
        var id = ids[ci] || '-';
        pats[ch] = id === '-' ? null : id === '~' ? '~' : pat(ch, id);
        if (pats[ch] && pats[ch] !== '~') len = Math.max(len, pats[ch].length);
      });
      if (!len) len = 16;
      if (fi === (s.loop || 0)) loopRow = total;
      CH.forEach(function (ch) {
        var p = pats[ch];
        if (p === '~') echoes.push([total, total + len]);
        for (var r = 0; r < len; r++) rows[ch].push(p && p !== '~' && p.length ? (p[r % p.length] || null) : null);
        if (!p) rows[ch][total] = { cut: true };
        else if (p !== '~' && len % p.length) warn(ch + ' のパターンの長さ ' + p.length + ' が ' + len + ' 行で割り切れない');
      });
      total += len;
    });
    // 楽器と音量は次に指定されるまで続く
    function resolve(ch) {
      var ci = DEF_INST[ch], cv = 15;
      rows[ch].forEach(function (e) {
        if (!e) return;
        if (e.i) ci = e.i; if (e.v != null) cv = e.v;
        if (e.n != null) { e.i = ci; e.v = cv; }
      });
    }
    resolve('p1');
    // エコー: パルス1 を d 行遅らせて音量を下げ、パルス2 で鳴らす(ループ区間では曲の終わりから回り込む)
    var E = s.echo || { d: 3, v: 5 };
    echoes.forEach(function (rg) {
      for (var r = rg[0]; r < rg[1]; r++) {
        var src = r - E.d;
        if (r >= loopRow && src < loopRow) src = total - (loopRow - src);
        var e = src >= 0 ? rows.p1[src] : null, c = null;
        if (e) {
          c = { n: e.n, cut: e.cut, i: e.i, fx: {} };
          if (e.v != null) c.v = Math.max(1, Math.round(e.v * E.v / 15));
          for (var k in e.fx) c.fx[k] = e.fx[k];
          if (E.w != null && e.n != null) c.fx.W = E.w;
        }
        rows.p2[r] = c;
      }
      if (!rows.p2[rg[0]]) rows.p2[rg[0]] = { cut: true };
    });
    resolve('p2'); resolve('tr');
    // 音の長さ(次の音か「切る」まで。ループを回り込む)
    function wrap(r) { return r < total ? r : loopRow + (r - total) % Math.max(1, total - loopRow); }
    CH.forEach(function (ch) {
      var a = rows[ch];
      for (var r = 0; r < total; r++) {
        var e = a[r]; if (!e || !(e.n != null || e.drum)) continue;
        var k = 1;
        for (; k < total; k++) { var x = a[wrap(r + k)]; if (x && (x.n != null || x.cut || x.drum)) break; }
        e.len = k;
      }
    });
    var kick = [];
    for (var r2 = 0; r2 < total; r2++) { var d = rows.no[r2]; kick.push(!!(d && d.drum && DRUMS[d.drum].tri)); }
    s._c = { rows: rows, total: total, loopRow: loopRow, kick: kick, warns: warns, wrap: wrap };
    return s._c;
  }

  // ================================================================ 音のグラフ
  function buildGraph(ctx) {
    var g = { ctx: ctx, waves: {}, buf: {} };
    g.out = ctx.createGain();
    // 本体の出力段: 低域カット(実機の DC カット)と 14kHz のローパス
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 37; hp.Q.value = 0.5;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 14000; lp.Q.value = 0.5;
    g.comp = ctx.createDynamicsCompressor();
    try {
      g.comp.threshold.value = -10; g.comp.knee.value = 8; g.comp.ratio.value = 12;
      g.comp.attack.value = 0.003; g.comp.release.value = 0.2;
    } catch (e) {}
    // 最後の安全装置: 0.8 までは素通し、それ以上はなめらかに 0.99 で頭打ち(音割れ防止)
    g.limit = ctx.createGain(); g.limit.gain.value = 0.9 * 0.5; // シェーパーの入力は ±2 を ±1 に詰めて渡す
    g.out.connect(hp); hp.connect(lp); lp.connect(g.comp); g.comp.connect(g.limit);
    try {
      var sh = ctx.createWaveShaper(), N = 4096, curve = new Float32Array(N);
      for (var ci = 0; ci < N; ci++) {
        var x = (ci / (N - 1)) * 4 - 2, ax = Math.abs(x);
        var y = ax <= 0.8 ? ax : 0.8 + 0.19 * Math.tanh((ax - 0.8) / 0.19);
        curve[ci] = x < 0 ? -y : y;
      }
      sh.curve = curve; sh.oversample = 'none'; // オーバーサンプルすると頭打ちを少し超えるので使わない
      g.limit.connect(sh); sh.connect(ctx.destination);
    } catch (e) { g.limit.gain.value = 0.9; g.limit.connect(ctx.destination); }
    g.bgmBus = ctx.createGain(); g.bgmBus.connect(g.out);
    g.seBus = ctx.createGain(); g.seBus.connect(g.out);
    return g;
  }
  function applyVolumes(g) {
    if (!g) return;
    var t = g.ctx.currentTime;
    setP(g.out.gain, muted ? 0 : vol.master, t, 0.03);
    setP(g.bgmBus.gain, vol.bgm * BGM_TRIM, t, 0.03);
    setP(g.seBus.gain, vol.se * SE_TRIM, t, 0.03);
  }
  function setP(param, v, t, tc) {
    try { if (param.cancelScheduledValues) param.cancelScheduledValues(t); param.setTargetAtTime(v, t, tc); } catch (e) { try { param.value = v; } catch (e2) {} }
  }
  // パルス波(±1、DC なし)をフーリエ級数で。デューティ 12.5/25/50%(75% は 25% の反転)
  function pulseWave(g, duty) {
    var key = 'p' + duty;
    if (g.waves[key]) return g.waves[key];
    var d = [0.125, 0.25, 0.5][duty], n = 256, re = new Float32Array(n), im = new Float32Array(n);
    for (var k = 1; k < n; k++) {
      re[k] = 2 * Math.sin(2 * Math.PI * k * d) / (Math.PI * k);
      im[k] = 2 * (1 - Math.cos(2 * Math.PI * k * d)) / (Math.PI * k);
    }
    g.waves[key] = g.ctx.createPeriodicWave(re, im, { disableNormalization: true });
    return g.waves[key];
  }
  // 三角波は 4bit の階段(32 段: 15→0→15)。階段のままの倍音を持たせる
  function triWave(g) {
    if (g.waves.tri) return g.waves.tri;
    var n = 256, re = new Float32Array(n), im = new Float32Array(n), seq = [];
    for (var j = 0; j < 32; j++) seq.push(j < 16 ? 15 - j : j - 16);
    for (var k = 1; k < n; k++) {
      var a = 0, b = 0, w = 2 * Math.PI * k;
      for (var i = 0; i < 32; i++) {
        var v = (seq[i] - 7.5) / 7.5, x0 = i / 32, x1 = (i + 1) / 32;
        a += 2 * v * (Math.sin(w * x1) - Math.sin(w * x0)) / w;
        b += 2 * v * (Math.cos(w * x0) - Math.cos(w * x1)) / w;
      }
      re[k] = a; im[k] = b;
    }
    g.waves.tri = g.ctx.createPeriodicWave(re, im, { disableNormalization: true });
    return g.waves.tri;
  }
  // ノイズ: 15bit LFSR。mode 0 = 長周期(32767)、1 = 短周期(93、金属的な音)。1 ステップを 4 サンプルで持つ
  var NOISE_HOLD = 4;
  function noiseBuf(g, mode) {
    var key = 'n' + mode;
    if (g.buf[key]) return g.buf[key];
    var reg = 1, tap = mode ? 6 : 1;
    function step() { var fb = (reg & 1) ^ ((reg >> tap) & 1); reg = (reg >> 1) | (fb << 14); }
    for (var w = 0; w < 400; w++) step();            // 周期の中に入る
    var start = reg, len = 0;
    do { step(); len++; } while (reg !== start && len < 40000);
    var b = g.ctx.createBuffer(1, len * NOISE_HOLD, g.ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) { step(); var v = (reg & 1) ? -1 : 1; for (var h = 0; h < NOISE_HOLD; h++) d[i * NOISE_HOLD + h] = v; }
    g.buf[key] = b;
    return b;
  }
  // DPCM キック: キックの波形を 1bit デルタ変調(±2 ずつしか動けない)で作り、7bit に戻したもの。33.1kHz
  function dmcKick(g) {
    if (g.buf.dmc) return g.buf.dmc;
    var sr = 33144, n = Math.floor(sr * 0.2), b;
    try { b = g.ctx.createBuffer(1, n, sr); } catch (e) { sr = g.ctx.sampleRate; n = Math.floor(sr * 0.2); b = g.ctx.createBuffer(1, n, sr); }
    var d = b.getChannelData(0), lvl = 64, ph = 0;
    for (var i = 0; i < n; i++) {
      var t = i / sr, f = 48 + 150 * Math.exp(-t * 32);
      ph += 2 * Math.PI * f / sr;
      var target = 64 + 62 * Math.sin(ph) * Math.exp(-t * 13);
      lvl = target > lvl ? Math.min(127, lvl + 2) : Math.max(0, lvl - 2);
      d[i] = (lvl - 64) / 64;
    }
    g.buf.dmc = b;
    return b;
  }

  // ---------------------------------------------------------------- 1 音を鳴らす(フレーム列 → Web Audio の予約)
  // frames: [{ f: 周波数(ノイズは LFSR の歩む速さ), v: 音量 0..15, d: デューティ }]。60Hz で値が切り替わる(なめらかにしない)。
  function voice(g, out, kind, t0, frames, amp) {
    var ctx = g.ctx, n = frames.length, end = t0 + n * FR, gains = [], srcs = [];
    if (!n) return null;
    function track(param, k, v, last) { if (v !== last) param.setValueAtTime(v, t0 + k * FR); return v; }
    if (kind === 'pulse') {
      var used = {};
      frames.forEach(function (fr) { used[fr.d === 3 ? 1 : fr.d] = 1; });
      Object.keys(used).forEach(function (key) {
        var wd = +key, o = ctx.createOscillator(), gn = ctx.createGain();
        o.setPeriodicWave(pulseWave(g, wd)); gn.gain.value = 0;
        var lf = -1, lv = -9;
        for (var k = 0; k < n; k++) {
          var fr = frames[k], dd = fr.d === 3 ? 1 : fr.d;
          lf = track(o.frequency, k, fr.f, lf);
          lv = track(gn.gain, k, dd === wd ? (fr.d === 3 ? -1 : 1) * fr.v / 15 * amp : 0, lv);
        }
        gn.gain.setValueAtTime(0, end);
        o.connect(gn); gn.connect(out); o.start(t0); o.stop(end + 0.02);
        gains.push(gn); srcs.push(o);
      });
    } else if (kind === 'tri') {
      var o2 = ctx.createOscillator(), g2 = ctx.createGain(), lf2 = -1, lv2 = -9;
      o2.setPeriodicWave(triWave(g)); g2.gain.value = 0;
      for (var k2 = 0; k2 < n; k2++) { lf2 = track(o2.frequency, k2, frames[k2].f, lf2); lv2 = track(g2.gain, k2, frames[k2].v > 0 ? amp : 0, lv2); }
      g2.gain.setValueAtTime(0, end);
      o2.connect(g2); g2.connect(out); o2.start(t0); o2.stop(end + 0.02);
      gains.push(g2); srcs.push(o2);
    } else if (kind === 'noise') {
      var s = ctx.createBufferSource(), g3 = ctx.createGain(), lr = -1, lv3 = -9, buf = noiseBuf(g, frames[0].d ? 1 : 0);
      s.buffer = buf; s.loop = true; g3.gain.value = 0;
      for (var k3 = 0; k3 < n; k3++) {
        lr = track(s.playbackRate, k3, frames[k3].f * NOISE_HOLD / ctx.sampleRate, lr);
        lv3 = track(g3.gain, k3, frames[k3].v / 15 * amp, lv3);
      }
      g3.gain.setValueAtTime(0, end);
      s.connect(g3); g3.connect(out); s.start(t0, Math.random() * buf.duration); s.stop(end + 0.02);
      gains.push(g3); srcs.push(s);
    }
    return { gains: gains, srcs: srcs, end: end };
  }
  function cutVoice(v, t) { // ハードカット(実機と同じく、すぐ消す)
    if (!v || t >= v.end) return;
    v.gains.forEach(function (gn) { try { gn.gain.cancelScheduledValues(t); gn.gain.setValueAtTime(0, t); } catch (e) {} });
    v.end = t;
  }
  function playDmc(g, out, t, amp) {
    var s = g.ctx.createBufferSource(), gn = g.ctx.createGain();
    s.buffer = dmcKick(g); gn.gain.value = amp;
    s.connect(gn); gn.connect(out); s.start(t);
    return { gains: [gn], srcs: [s], end: t + s.buffer.duration };
  }

  // ---------------------------------------------------------------- 曲の 1 音 → フレーム列
  // e: 行のイベント、im: 楽器、n: フレーム数、mids: 音の途中の行 [{k: フレーム, e}]、prev: 直前の周期(ポルタメント用)、mute: 三角波キックで消すフレーム
  function noteFrames(kind, e, im, n, mids, prev, mute) {
    var frames = [], fx = e.fx || {}, vol = e.v == null ? 15 : e.v;
    var W_ = fx.W, A_ = fx.A, V_ = fx.V != null ? fx.V : 0, slide = (fx.U ? -fx.U : 0) + (fx.D || 0), porta = fx.P || 0;
    var cutAt = fx.S != null ? fx.S : Infinity, delay = fx.G || 0;
    var base = kind === 'noise' ? 0 : period(kind, hz(e.n));
    var off = porta && prev ? prev - base : 0, acc = 0, vph = 0, mi = 0, P = base;
    for (var k = 0; k < n; k++) {
      while (mi < mids.length && mids[mi].k <= k) { // 音の途中で変わるもの
        var me = mids[mi++], mf = me.e.fx || {};
        if (me.e.v != null) vol = me.e.v;
        if (mf.W != null) W_ = mf.W; if (mf.A != null) A_ = mf.A; if (mf.V != null) V_ = mf.V;
        if (mf.U != null || mf.D != null) slide = (mf.U ? -mf.U : 0) + (mf.D || 0);
        if (mf.S != null) cutAt = k + mf.S;
      }
      var kk = k - delay;
      if (kk < 0 || k >= cutAt) { frames.push({ f: frames.length ? frames[frames.length - 1].f : 440, v: 0, d: 2 }); continue; }
      var vm = mval(im.v, kk, 15), lv = vm === 0 || vol === 0 ? 0 : Math.max(1, Math.ceil(vol * vm / 15));
      if (mute && mute[k]) lv = 0;
      var duty = W_ != null ? W_ : mval(im.d, kk, 2);
      var arp = A_ ? (A_ & 15 ? [0, A_ >> 4, A_ & 15][kk % 3] : [0, A_ >> 4][kk % 2]) : mval(im.a, kk, 0);
      if (kind === 'noise') {
        frames.push({ f: CPU / NOISE_P[clamp(e.n + arp, 0, 15)], v: lv, d: duty });
        continue;
      }
      acc += mdelta(im.p, kk);
      off += slide;
      if (porta) off = off > 0 ? Math.max(0, off - porta) : Math.min(0, off + porta);
      var vib = 0, vv = V_ || (kk >= im.vd ? im.vib : 0);
      if (vv) { vph += vv >> 4; vib = Math.sin(vph / 64 * 2 * Math.PI) * VIB_DEPTH[vv & 15]; }
      P = (arp ? period(kind, hz(e.n + arp)) : base) + acc + off + vib;
      frames.push({ f: periodHz(kind, P), v: lv, d: duty });
    }
    return { frames: frames, end: Math.round(P) };
  }

  // ---------------------------------------------------------------- 再生(プレイヤー)
  var tempoTarget = 1;
  var chMute = {};         // 確認用: チャンネルを消す
  // DPCM の出力レベル($4011)を上げたままにすると、実機の非線形ミキサーで三角波とノイズが小さくなる(よく使われた技)。
  // 曲の dmcLevel(0..127、既定 0 = 変化なし)→ 三角波・ノイズに掛ける倍率(nesdev のミキサー式の差分から)
  function tndScale(lv) {
    lv = clamp(+lv || 0, 0, 127);
    function tnd(tri, dmc) { var x = tri / 8227 + dmc / 22638; return x > 0 ? 159.79 / (1 / x + 100) : 0; }
    return (tnd(15, lv) - tnd(0, lv)) / tnd(15, 0);
  }
  function rowDur(p, r) {
    var s = p.song, gr = s.groove;
    return 60 / (s.bpm * 4) / p.mult * (gr ? gr[r % gr.length] : 1);
  }
  function doRow(g, p, r, t) {
    var c = p.c, s = p.song, out = p.out;
    ['p1', 'p2', 'tr'].forEach(function (ch) {
      var e = c.rows[ch][r];
      if (!e) return;
      if (e.cut || e.n != null) cutVoice(p.v[ch], t);
      if (e.n == null || chMute[ch]) return;
      // 長さ(秒)と、音の途中の行
      var kind = ch === 'tr' ? 'tri' : 'pulse', dur = 0, mids = [], mute = null, kickF = [];
      for (var i = 0; i < e.len; i++) {
        var rr = c.wrap(r + i), k = Math.round(dur / FR);
        if (i > 0 && c.rows[ch][rr]) mids.push({ k: k, e: c.rows[ch][rr] });
        if (kind === 'tri' && c.kick[rr]) kickF.push(k);
        dur += rowDur(p, rr);
      }
      var n = Math.max(1, Math.round(dur / FR));
      if (kickF.length) { mute = {}; kickF.forEach(function (k0) { for (var j = 0; j < 4; j++) mute[k0 + j] = 1; }); }
      var nf = noteFrames(kind, e, inst(s, e.i), n, mids, p.prev[ch], mute);
      p.prev[ch] = nf.end;
      p.v[ch] = voice(g, out, kind, t, nf.frames, AMP[kind] * (kind === 'tri' ? p.tnd : 1));
    });
    var d = c.rows.no[r];
    if (d && (d.cut || d.drum)) cutVoice(p.v.no, t);
    if (d && d.drum) {
      var dr = DRUMS[d.drum], im = inst(s, dr.i), dur2 = 0;
      for (var j2 = 0; j2 < d.len; j2++) dur2 += rowDur(p, c.wrap(r + j2));
      var nn = Math.max(1, Math.min(Math.round(dur2 / FR), naturalFrames(im)));
      if (!chMute.no) p.v.no = voice(g, out, 'noise', t, noteFrames('noise', { n: dr.n, v: 15 }, im, nn, [], 0, null).frames, AMP.noise * p.tnd);
      if (dr.tri && !chMute.tr) voice(g, out, 'tri', t, noteFrames('tri', { n: 57 }, inst(null, 'tk'), 5, [], 0, null).frames, AMP.tri * p.tnd);
      if (dr.dmc && !chMute.dmc) { cutVoice(p.v.dmc, t); p.v.dmc = playDmc(g, out, t, AMP.dmc * 0.8); }
    }
  }
  function makePlayer(g, name, t0, fadeIn) {
    var s = SONGS[name], c = compile(s), ctx = g.ctx;
    var out = ctx.createGain();
    out.connect(g.bgmBus);
    if (fadeIn) { out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(1, t0 + fadeIn); } else out.gain.value = 1;
    return { name: name, song: s, c: c, tnd: tndScale(s.dmcLevel), row: 0, next: t0, mult: tempoTarget, out: out, v: {}, prev: {}, stopAt: Infinity, loops: 0 };
  }
  function schedule(g, p, until) {
    while (p.next < until && p.next < p.stopAt) {
      if (p.fixed == null) p.mult += (tempoTarget - p.mult) * Math.min(1, rowDur(p, p.row) / 0.6); // テンポはなめらかに追いつく
      try { doRow(g, p, p.row, p.next); } catch (e) { note(e); }
      p.next += rowDur(p, p.row);
      p.row++;
      if (p.row >= p.c.total) { p.row = p.c.loopRow; p.loops++; }
    }
  }
  function fadeOut(g, p, t) {
    if (p.stopAt !== Infinity) return;
    p.stopAt = t + FADE;
    try { var pr = p.out.gain; pr.cancelScheduledValues(t); pr.setValueAtTime(pr.value, t); pr.linearRampToValueAtTime(0.0001, t + FADE); } catch (e) {}
  }

  // ================================================================ 効果音(同じ 2A03 の音で)
  // sfx: 1 チャンネル分の短い音。o = {
  //   ch: 'p' パルス | 't' 三角波 | 'n' ノイズ、n: MIDI か f: Hz、f1: 終わりの Hz(指数カーブ、sw 秒で到達)、
  //   fr: フレーム数(または dur 秒)、v: 音量 0..15、dec: 音量を 1 下げるフレーム数(実機の減衰エンベロープ)、hold: 減衰前に保つフレーム、
  //   env: 音量列(指定すると v/dec より優先)、d: デューティ(数か配列でループ)、arp: 半音の列(毎フレーム切替)、
  //   vib: [Hz, セント]、sweep: [shift, 上げる?, 何フレームごと](実機のスイープ: 周期 ± 周期>>shift)、
  //   nn / nn1: ノイズ周期 0..15(始め/終わり)、mode: ノイズ 0 長 1 短、det: 周期のずらし(2 音を少しずらしてうねらせる) }
  function sfx(g, t, out, o, p) {
    var kind = o.ch === 't' ? 'tri' : o.ch === 'n' ? 'noise' : 'pulse';
    var n = o.fr || Math.max(1, Math.round((o.dur || 0.1) * 60));
    p = p || 1;
    var f0 = (o.f || hz(o.n == null ? 69 : o.n)) * (kind === 'noise' ? 1 : p), f1 = o.f1 ? o.f1 * p : 0;
    var swN = Math.max(1, o.sw ? Math.round(o.sw * 60) : n - 1), v0 = o.v == null ? 15 : o.v;
    var P = period(kind, f0), frames = [];
    for (var k = 0; k < n; k++) {
      var lv = o.env ? o.env[Math.min(k, o.env.length - 1)] : o.dec ? Math.max(0, v0 - Math.floor(Math.max(0, k - (o.hold || 0)) / o.dec)) : v0;
      var duty = Array.isArray(o.d) ? o.d[k % o.d.length] : o.d == null ? 2 : o.d, f;
      if (kind === 'noise') {
        var idx = o.nn1 != null ? o.nn + (o.nn1 - o.nn) * Math.min(1, k / swN) : (o.nn || 0);
        f = CPU / NOISE_P[clamp(Math.round(idx), 0, 15)] * p;
        duty = o.mode || 0;
      } else if (o.sweep) {
        if (k && k % (o.sweep[2] || 1) === 0) P += (o.sweep[1] ? -1 : 1) * (P >> o.sweep[0]);
        f = periodHz(kind, P + (o.det || 0));
        if (P < 8 || P > 2047) lv = 0; // 範囲外になると実機は黙る
      } else {
        var fk = f1 ? f0 * Math.pow(f1 / f0, Math.min(1, k / swN)) : f0;
        if (o.arp) fk *= Math.pow(2, o.arp[k % o.arp.length] / 12);
        if (o.vib) fk *= Math.pow(2, Math.sin(2 * Math.PI * o.vib[0] * k / 60) * o.vib[1] / 1200);
        f = periodHz(kind, period(kind, fk) + (o.det || 0));
      }
      frames.push({ f: f, v: lv, d: duty });
    }
    voice(g, out, kind, t, frames, AMP[kind] * SE_MIX);
    return n * FR;
  }
  // 音符の列を 1 チャンネルで: list = [[MIDI, 開始フレーム, フレーム数], ...]
  function seq(g, t, out, list, o, p) {
    var end = 0;
    list.forEach(function (x) {
      var q = {}; for (var k in o) q[k] = o[k];
      q.n = x[0]; q.fr = x[2];
      end = Math.max(end, x[1] * FR + sfx(g, t + x[1] * FR, out, q, p));
    });
    return end;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var SE = {
    // UI
    ui_click: function (g, t, p, out) { return sfx(g, t, out, { f: 1400, fr: 3, env: [9, 6, 2], d: 1 }, p); },
    ui_hover: function (g, t, p, out) { return sfx(g, t, out, { f: 2100, fr: 2, env: [3, 1], d: 0 }, p); },
    ui_open: function (g, t, p, out) { return sfx(g, t, out, { f: 520, sweep: [3, 1, 1], fr: 8, env: [11, 11, 10, 9, 7, 5, 3, 1], d: 1 }, p); },
    ui_close: function (g, t, p, out) { return sfx(g, t, out, { f: 1000, sweep: [3, 0, 1], fr: 8, env: [11, 11, 10, 9, 7, 5, 3, 1], d: 1 }, p); },
    ui_deny: function (g, t, p, out) {
      for (var i = 0; i < 2; i++) {
        sfx(g, t + i * 0.13, out, { f: 98, fr: 6, env: [12, 12, 12, 11, 9, 0], d: 2 }, p);
        sfx(g, t + i * 0.13, out, { f: 98, det: 3, fr: 6, env: [8, 8, 8, 7, 6, 0], d: 1 }, p);
      }
      return 0.26;
    },
    ui_select: function (g, t, p, out) { return seq(g, t, out, [[81, 0, 4], [88, 3, 9]], { d: 1, v: 11, dec: 1, hold: 2 }, p); },
    // 作業
    till: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 10, nn1: 13, fr: 9, env: [15, 13, 10, 8, 6, 4, 3, 1, 0] }, p);
      sfx(g, t, out, { ch: 't', f: 140, f1: 50, fr: 5, v: 15 }, p);
      return 0.16;
    },
    fertilize: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 11, nn1: 13, fr: 13, env: [10, 11, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 0] }, p);
      sfx(g, t, out, { ch: 't', f: 260, f1: 80, fr: 9, v: 15 }, p);
      return 0.23;
    },
    plant: function (g, t, p, out) {
      sfx(g, t, out, { f: 300, f1: 950, fr: 5, env: [12, 12, 11, 9, 6], d: 1 }, p);
      sfx(g, t, out, { ch: 'n', nn: 6, fr: 2, env: [8, 3] }, p);
      return 0.1;
    },
    harvest: function (g, t, p, out) { return seq(g, t, out, [[72, 0, 3], [76, 3, 3], [79, 6, 9]], { d: 1, v: 12, dec: 1, hold: 2 }, p); },
    harvest_ripe: function (g, t, p, out) {
      var e = seq(g, t, out, [[72, 0, 3], [76, 3, 3], [79, 6, 3], [84, 9, 20]], { d: 2, v: 12, dec: 2, hold: 3 }, p);
      seq(g, t + 4 * FR, out, [[72, 0, 3], [76, 3, 3], [79, 6, 3], [84, 9, 16]], { d: 0, v: 5, dec: 3 }, p); // チップチューン流のエコー
      seq(g, t + 12 * FR, out, [[96, 0, 3], [100, 3, 3], [103, 6, 8]], { d: 0, v: 6, dec: 1, hold: 2 }, p);
      return Math.max(e, 0.5);
    },
    water: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 2, fr: 20, env: [2, 4, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 0] }, p);
      for (var i = 0; i < 4; i++) {
        var f = rnd(600, 1300);
        sfx(g, t + i * 0.06 + rnd(0, 0.03), out, { f: f, sweep: [2, 1, 1], fr: 4, env: [9, 8, 6, 3], d: 0 }, p);
      }
      return 0.4;
    },
    build: function (g, t, p, out) {
      for (var i = 0; i < 3; i++) {
        var s = t + i * 0.11;
        sfx(g, s, out, { ch: 'n', nn: 8, fr: 4, env: [14, 10, 5, 1] }, p);
        sfx(g, s, out, { f: i === 2 ? 220 : 180, f1: 90, fr: 4, env: [9, 7, 4, 1], d: 2 }, p);
      }
      return 0.32;
    },
    demolish: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 8, nn1: 14, fr: 30, v: 15, dec: 2 }, p);
      sfx(g, t, out, { ch: 't', f: 160, f1: 40, fr: 20, v: 15 }, p);
      for (var i = 1; i < 4; i++) sfx(g, t + i * 0.08, out, { ch: 'n', nn: 5 + i, mode: 1, fr: 3, env: [8, 4, 1] }, p);
      return 0.5;
    },
    upgrade: function (g, t, p, out) {
      var e = seq(g, t, out, [[72, 0, 4], [76, 4, 4], [79, 8, 4], [84, 12, 22]], { d: [2, 2, 1, 1], v: 11, dec: 2, hold: 4, vib: [8, 25] }, p);
      seq(g, t + 3 * FR, out, [[72, 0, 4], [76, 4, 4], [79, 8, 4], [84, 12, 18]], { d: 0, v: 5, dec: 3 }, p);
      return Math.max(e, 0.55);
    },
    power_on: function (g, t, p, out) {
      sfx(g, t, out, { f: 180, sweep: [4, 1, 1], fr: 18, env: [8, 9, 10, 11, 12, 12, 12, 12, 11, 11, 10, 10, 9, 8, 7, 5, 3, 1], d: 1 }, p);
      sfx(g, t + 0.2, out, { ch: 't', f: 110, fr: 14, v: 15 }, p);
      return 0.45;
    },
    power_off: function (g, t, p, out) { return sfx(g, t, out, { f: 900, sweep: [4, 0, 1], fr: 28, v: 12, dec: 3, hold: 4, d: 1 }, p); },
    refine: function (g, t, p, out) {
      for (var i = 0; i < 6; i++) sfx(g, t + i * 0.07 + rnd(0, 0.02), out, { f: rnd(250, 600), sweep: [2, 1, 1], fr: 4, env: [10, 9, 6, 2], d: i % 2 }, p);
      sfx(g, t, out, { ch: 'n', nn: 12, fr: 30, env: [1, 2, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 0] }, p);
      return 0.5;
    },
    clone_start: function (g, t, p, out) { return sfx(g, t, out, { f: 300, f1: 1200, fr: 36, v: 11, dec: 6, hold: 6, d: [0, 0, 1, 1], arp: [0, 0, 12, 12] }, p); },
    clone_done: function (g, t, p, out) {
      var e = seq(g, t, out, [[88, 0, 6], [95, 6, 28]], { d: 2, v: 11, dec: 3, hold: 4, vib: [6, 20] }, p);
      seq(g, t + 5 * FR, out, [[88, 0, 6], [95, 6, 22]], { d: 0, v: 4, dec: 5 }, p);
      return e;
    },
    // ロケット・お金
    rocket_launch: function (g, t, p, out) {
      var env = []; for (var i = 0; i < 96; i++) env.push(i < 24 ? Math.round(4 + i / 24 * 11) : i < 60 ? 15 : Math.max(0, Math.round(15 - (i - 60) / 36 * 15)));
      sfx(g, t, out, { ch: 'n', nn: 14, nn1: 4, fr: 96, env: env }, p);
      sfx(g, t, out, { ch: 't', f: 45, f1: 120, fr: 84, v: 15 }, p);
      return 1.6;
    },
    rocket_land: function (g, t, p, out) {
      var env = []; for (var i = 0; i < 52; i++) env.push(Math.round(i < 12 ? 6 + i * 0.6 : 13 - (i - 12) * 0.2));
      sfx(g, t, out, { ch: 'n', nn: 4, nn1: 12, fr: 52, env: env }, p);
      sfx(g, t + 0.87, out, { ch: 't', f: 140, f1: 40, fr: 10, v: 15 }, p);
      sfx(g, t + 0.87, out, { ch: 'n', nn: 12, nn1: 14, fr: 16, v: 15, dec: 1 }, p);
      return 1.15;
    },
    coin: function (g, t, p, out) { return seq(g, t, out, [[83, 0, 4], [88, 4, 22]], { d: 1, v: 11, dec: 2, hold: 2 }, p); },
    sale: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 0, fr: 3, env: [12, 8, 3] }, p);
      var e = seq(g, t + 0.04, out, [[91, 0, 4], [96, 4, 36]], { d: 2, v: 11, dec: 3, hold: 3 }, p);
      seq(g, t + 0.04 + 5 * FR, out, [[91, 0, 4], [96, 4, 30]], { d: 0, v: 5, dec: 4 }, p);
      return Math.max(e + 0.04, 0.8);
    },
    // ワナ
    fire_sprinkler: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 4, nn1: 1, fr: 8, env: [14, 13, 11, 9, 7, 5, 3, 1] }, p);
      sfx(g, t, out, { f: 600, sweep: [2, 1, 1], fr: 4, env: [9, 7, 4, 1], d: 0 }, p);
      return 0.14;
    },
    fire_scarecrow: function (g, t, p, out) { return sfx(g, t, out, { f: 900, f1: 1800, fr: 13, v: 12, dec: 1, hold: 3, vib: [30, 120], d: 0 }, p); },
    fire_tractor: function (g, t, p, out) {
      sfx(g, t, out, { f: 180, sweep: [3, 0, 1], fr: 13, v: 12, dec: 1, d: 2 }, p);
      sfx(g, t, out, { ch: 'n', nn: 9, nn1: 13, fr: 11, v: 14, dec: 1 }, p);
      return 0.23;
    },
    explosion: function (g, t, p, out) {
      sfx(g, t, out, { ch: 'n', nn: 11, nn1: 15, fr: 54, v: 15, dec: 4, hold: 4 }, p);
      sfx(g, t, out, { ch: 't', f: 110, f1: 30, fr: 24, v: 15 }, p);
      return 0.9;
    },
    // 敵
    enemy_spawn: function (g, t, p, out) { return sfx(g, t, out, { ch: 't', f: 250, f1: 700, fr: 9, v: 15, vib: [25, 120] }, p); },
    enemy_hit: function (g, t, p, out) {
      sfx(g, t, out, { f: 650, f1: 300, fr: 3, env: [12, 9, 5], d: 1 }, p);
      sfx(g, t, out, { ch: 'n', nn: 3, fr: 2, env: [8, 3] }, p);
      return 0.06;
    },
    enemy_die: function (g, t, p, out) {
      sfx(g, t, out, { f: 600, sweep: [3, 0, 1], fr: 17, v: 13, dec: 1, hold: 2, d: [2, 1] }, p);
      sfx(g, t, out, { ch: 'n', nn: 6, nn1: 11, fr: 12, v: 10, dec: 1 }, p);
      return 0.29;
    },
    enemy_eat: function (g, t, p, out) {
      for (var i = 0; i < 3; i++) sfx(g, t + i * 0.09, out, { ch: 'n', nn: 9, mode: i === 1 ? 1 : 0, fr: 4, env: [13, 10, 5, 1] }, p);
      return 0.26;
    },
    crow_caw: function (g, t, p, out) {
      for (var i = 0; i < 2; i++) {
        var s = t + i * 0.22;
        sfx(g, s, out, { f: 780, f1: 520, fr: 10, env: [9, 12, 12, 12, 11, 11, 10, 8, 5, 2], d: [0, 0, 1], vib: [40, 80] }, p);
        sfx(g, s, out, { ch: 'n', nn: 3, mode: 1, fr: 8, env: [4, 5, 5, 4, 4, 3, 2, 1] }, p);
      }
      return 0.4;
    },
    house_hit: function (g, t, p, out) {
      sfx(g, t, out, { ch: 't', f: 150, f1: 45, fr: 14, v: 15 }, p);
      sfx(g, t, out, { ch: 'n', nn: 12, nn1: 14, fr: 12, v: 15, dec: 1 }, p);
      sfx(g, t + 0.02, out, { f: 95, fr: 10, v: 9, dec: 1, d: 2 }, p);
      return 0.25;
    },
    boss_appear: function (g, t, p, out) {
      var env = []; for (var i = 0; i < 100; i++) env.push(Math.round(i < 20 ? 3 + i * 0.5 : i < 70 ? 13 : 13 - (i - 70) * 0.43));
      sfx(g, t, out, { f: 55, f1: 110, fr: 100, env: env, d: 2 }, p);
      sfx(g, t, out, { f: 55, f1: 110, det: 9, fr: 100, env: env, d: 1 }, p);   // 少しずらしてうねらせる
      sfx(g, t, out, { ch: 'n', nn: 13, nn1: 6, fr: 72, env: env }, p);
      sfx(g, t + 1.2, out, { ch: 't', f: 120, f1: 35, fr: 30, v: 15 }, p);
      return 1.8;
    },
    boss_roar: function (g, t, p, out) {
      sfx(g, t, out, { f: 95, f1: 55, fr: 60, v: 14, dec: 4, hold: 20, vib: [28, 70], d: [2, 2, 3, 3] }, p);
      sfx(g, t, out, { f: 64, f1: 55, det: 7, fr: 60, v: 10, dec: 5, hold: 20, d: 0 }, p);
      sfx(g, t, out, { ch: 'n', nn: 11, nn1: 13, fr: 56, v: 13, dec: 4, hold: 10 }, p);
      return 1.02;
    },
    // 女王イナゴの足音: 低い「ズシン」(三角波の短い急降下 + ごく小さい低いノイズ)。ゲームは 1.2 秒に1回まで・小さい音量で鳴らす
    boss_step: function (g, t, p, out) {
      sfx(g, t, out, { ch: 't', f: 105, f1: 42, fr: 8, v: 15 }, p);
      sfx(g, t, out, { ch: 'n', nn: 14, nn1: 15, fr: 6, env: [3, 3, 2, 1, 1, 0] }, p);
      return 0.14;
    },
    // 女王イナゴの羽音: かすかな「カサカサ」(短い長周期ノイズを2回)。足音の何回かに1回だけ
    boss_rustle: function (g, t, p, out) {
      for (var i = 0; i < 2; i++) sfx(g, t + i * 0.07, out, { ch: 'n', nn: 6, nn1: 8, fr: 4, env: [2, 3, 2, 1] }, p);
      return 0.15;
    },
    boss_die: function (g, t, p, out) {
      sfx(g, t, out, { f: 420, f1: 55, fr: 96, v: 13, dec: 7, hold: 6, vib: [12, 60], d: [2, 2, 1, 1, 0, 0] }, p);
      for (var i = 0; i < 3; i++) {
        sfx(g, t + i * 0.35, out, { ch: 'n', nn: 10 + i, nn1: 15, fr: 50, v: 15, dec: 4, hold: 2 }, p);
        sfx(g, t + i * 0.35, out, { ch: 't', f: 110, f1: 30, fr: 22, v: 15 }, p);
      }
      return 1.9;
    },
    // 進行
    night_start: function (g, t, p, out) {
      var e1 = []; for (var i = 0; i < 78; i++) e1.push(Math.max(0, Math.round(i < 4 ? 8 + i : 12 - Math.max(0, i - 24) * 0.22)));
      sfx(g, t, out, { n: 45, fr: 78, env: e1, d: 2 }, p);
      sfx(g, t, out, { n: 45, det: 6, fr: 78, env: e1, d: 1 }, p);
      sfx(g, t + 0.45, out, { n: 50, fr: 84, env: e1, d: 2, vib: [5, 15] }, p);
      sfx(g, t + 0.45, out, { ch: 't', n: 38, fr: 84, v: 15 }, p);
      return 1.9;
    },
    morning: function (g, t, p, out) {
      var e = seq(g, t, out, [[72, 0, 7], [76, 7, 7], [79, 14, 7], [84, 21, 40]], { d: [1, 1, 2, 2], v: 11, dec: 4, hold: 3, vib: [6, 15] }, p);
      seq(g, t + 4 * FR, out, [[72, 0, 7], [76, 7, 7], [79, 14, 7], [84, 21, 32]], { d: 0, v: 4, dec: 6 }, p);
      seq(g, t, out, [[60, 0, 14], [67, 14, 14], [48, 28, 30]], { ch: 't' }, p);
      return Math.max(e, 1.0);
    },
    season_clear: function (g, t, p, out) {
      var L = [[72, 0, 6], [72, 7, 6], [72, 14, 6], [79, 21, 15], [84, 37, 46]];
      var e = seq(g, t, out, L, { d: 2, v: 12, dec: 4, hold: 4, vib: [6, 18] }, p);
      seq(g, t, out, L.map(function (x) { return [x[0] - 8 + (x[0] === 79 ? 1 : 0), x[1], x[2]]; }), { d: 1, v: 8, dec: 5, hold: 4 }, p);
      seq(g, t + 37 * FR, out, [[48, 0, 40]], { ch: 't' }, p);
      sfx(g, t + 37 * FR, out, { ch: 'n', nn: 3, fr: 40, v: 11, dec: 4 }, p);
      return e;
    },
    reward_pick: function (g, t, p, out) {
      var e = seq(g, t, out, [[84, 0, 3], [88, 3, 3], [91, 6, 3], [96, 9, 18]], { d: 1, v: 11, dec: 2, hold: 2 }, p);
      sfx(g, t + 9 * FR, out, { ch: 'n', nn: 0, mode: 1, fr: 18, v: 5, dec: 4 }, p);
      return e;
    },
    gameover: function (g, t, p, out) { return seq(g, t, out, [[67, 0, 21], [66, 21, 21], [65, 42, 21], [64, 63, 60]], { ch: 't', vib: [5, 25] }, p); },
    memori_talk: function (g, t, p, out) { // ファミコン RPG の文字送りのようなブリップ
      var n = 3 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) sfx(g, t + i * 0.055, out, { f: rnd(700, 1400), fr: 2, env: [8, 5], d: 1 }, p);
      return n * 0.055 + 0.02;
    },
    memori_alarm: function (g, t, p, out) {
      for (var i = 0; i < 6; i++) sfx(g, t + i * 0.13, out, { f: i % 2 ? 660 : 880, fr: 7, env: [10, 10, 10, 10, 9, 6, 0], d: 1 }, p);
      return 0.8;
    }
  };
  var SE_NAMES = Object.keys(SE);
  var SE_JITTER = { enemy_hit: 1, enemy_die: 1, till: 1, plant: 1, fire_sprinkler: 1, fire_tractor: 1, explosion: 1, house_hit: 1, enemy_eat: 1, coin: 1, ui_hover: 1, ui_click: 1, fertilize: 1, water: 1, build: 1, enemy_spawn: 1, crow_caw: 1, fire_scarecrow: 1 };

  // ================================================================ 実行時の状態
  var G = null;           // 本番のグラフ
  var players = [];       // 鳴っている(フェード中を含む)曲
  var current = null;     // 今の曲名
  var wanted = null;      // 欲しい曲名(解錠前に bgm() されたもの)
  var timer = null;
  var lastPlay = {};      // 効果音ごとの最終再生時刻
  var voices = [];        // 効果音の終了時刻

  var errors = [];         // 握りつぶした例外(確認用、最大20件)
  function note(e) { if (errors.length < 20) errors.push(String(e && e.message || e)); }

  function ready() { return !!(G && G.ctx.state === 'running'); }

  function ensureCtx() {
    if (G || !AC) return G;
    try { G = buildGraph(new AC()); applyVolumes(G); } catch (e) { G = null; return null; }
    try { G.ctx.onstatechange = function () { if (ready()) startWanted(); }; } catch (e) {}
    return G;
  }
  function tick() {
    timer = null;
    if (!G) return;
    var now = G.ctx.currentTime;
    players = players.filter(function (p) {
      if (now > p.stopAt + 0.5) { try { p.out.disconnect(); } catch (e) {} return false; }
      return true;
    });
    if (G.ctx.state === 'running') players.forEach(function (p) {
      if (p.next < now - 0.5) p.next = now + 0.02; // 長く止まっていたら追いつかずに今から
      schedule(G, p, now + LOOKAHEAD);
    });
    if (players.length) timer = setTimeout(tick, TICK_MS);
  }
  function startWanted() {
    if (!ready()) return;
    if (wanted === current && players.some(function (p) { return p.name === current && p.stopAt === Infinity; })) return;
    var t = G.ctx.currentTime + 0.05;
    players.forEach(function (p) { fadeOut(G, p, t); });
    current = wanted;
    if (wanted && SONGS[wanted]) players.push(makePlayer(G, wanted, t, players.length ? FADE : 0.05));
    if (!timer) tick();
  }

  // ================================================================ 公開 API
  var api = {
    unlock: function () {
      try {
        var g = ensureCtx(); if (!g) return;
        if (g.ctx.state !== 'running' && g.ctx.resume) {
          var pr = g.ctx.resume(); if (pr && pr.then) pr.then(startWanted, function () {});
        }
        startWanted();
      } catch (e) {}
    },
    play: function (name, opts) {
      var pan;
      try {
        if (!SE[name] || !ready() || muted) return;
        opts = opts || {};
        var g = G, ctx = g.ctx, now = ctx.currentTime;
        var last = lastPlay[name];
        if (last != null && now - last < THROTTLE) return;
        voices = voices.filter(function (e) { return e > now; });
        if (voices.length >= MAX_VOICES) return;
        var p = +opts.pitch > 0 ? +opts.pitch : 1;
        if (SE_JITTER[name] || (last != null && now - last < 0.5)) p *= 1 + (Math.random() * 2 - 1) * 0.05;
        lastPlay[name] = now;
        var v = opts.volume == null ? 1 : clamp01(opts.volume);
        var vc = ctx.createGain(); vc.gain.value = v;
        if (opts.pan && ctx.createStereoPanner) {
          pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, +opts.pan || 0));
          vc.connect(pan); pan.connect(g.seBus);
        } else vc.connect(g.seBus);
        var dur = SE[name](g, now + 0.005, p, vc) || 0.5;
        voices.push(now + dur);
        setTimeout(function () { try { vc.disconnect(); if (pan) pan.disconnect(); } catch (e) {} }, (dur + 0.3) * 1000);
      } catch (e) { note(e); }
    },
    bgm: function (name) {
      try {
        if (name != null && !SONGS[name]) return; // 存在しない名前は無視
        wanted = name || null;
        if (ready()) startWanted();
      } catch (e) {}
    },
    // テンポ倍率 1..2(夜の早送り用)。曲は頭に戻らず、0.6 秒ほどでなめらかに追いつく
    setTempo: function (mult) {
      try { mult = +mult; if (!isFinite(mult)) return; tempoTarget = Math.max(1, Math.min(2, mult)); } catch (e) {}
    },
    setVolume: function (o) {
      try {
        o = o || {};
        ['master', 'bgm', 'se'].forEach(function (k) { if (typeof o[k] === 'number' && isFinite(o[k])) vol[k] = clamp01(o[k]); });
        save(); applyVolumes(G);
      } catch (e) {}
    },
    toggleMute: function () {
      muted = !muted; save();
      try { applyVolumes(G); } catch (e) {}
      return muted;
    },
    isMuted: function () { return muted; },

    // ---- 以下はテスト・確認用(ゲームからは使わない)
    _names: { bgm: BGM_NAMES.slice(), se: SE_NAMES.slice() },
    _current: function () { return current; },
    _errors: errors,
    _getVolume: function () { return { master: vol.master, bgm: vol.bgm, se: vol.se }; },
    _state: function () { return G ? G.ctx.state : (AC ? 'none' : 'unsupported'); },
    _tempo: function () { var p = players.filter(function (x) { return x.stopAt === Infinity; })[0]; return { target: tempoTarget, now: p ? p.mult : tempoTarget }; },
    _mute: function (ch, on) { chMute[ch] = !!on; },  // p1 p2 tr no dmc
    _songInfo: function (name) {
      var s = SONGS[name]; if (!s) return null;
      var c = compile(s), sec = 60 / (s.bpm * 4);
      return { bpm: s.bpm, key: s.key, bars: c.total / 16, loopBar: c.loopRow / 16, rows: c.total, seconds: c.total * sec, introSeconds: c.loopRow * sec, loopSeconds: (c.total - c.loopRow) * sec, warnings: c.warns.slice() };
    },
    // OfflineAudioContext で描き出してピークと RMS を返す(音量はすべて 1 で最悪の場合を測る)。opts.keep で AudioBuffer も返す
    _render: function (kind, name, seconds, opts) {
      var OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
      if (!OAC) return Promise.reject(new Error('no OfflineAudioContext'));
      opts = opts || {};
      var sr = opts.sampleRate || 44100, secs = seconds || 4;
      var ctx = new OAC(2, Math.ceil(sr * secs), sr);
      var g = buildGraph(ctx);
      g.out.gain.value = 1; g.bgmBus.gain.value = BGM_TRIM; g.seBus.gain.value = SE_TRIM;
      if (kind === 'bgm' || kind === 'stress') {
        var p = makePlayer(g, name, 0, 0);
        p.fixed = p.mult = opts.tempo || 1;
        schedule(g, p, secs);
        // stress: 1 秒目に全部の効果音を同時に鳴らす(最悪の重なり)
        if (kind === 'stress') SE_NAMES.forEach(function (n) { SE[n](g, 1, 1, g.seBus); });
      } else {
        SE[name](g, 0.01, 1, g.seBus);
      }
      return ctx.startRendering().then(function (buf) {
        var peak = 0, sum = 0, n = 0;
        for (var ch = 0; ch < buf.numberOfChannels; ch++) {
          var d = buf.getChannelData(ch);
          for (var i = 0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; n++; }
        }
        var r = { name: name, kind: kind, seconds: secs, peak: peak, peakDb: 20 * Math.log10(peak || 1e-9), rms: Math.sqrt(sum / n), rmsDb: 20 * Math.log10(Math.sqrt(sum / n) || 1e-9) };
        if (opts.keep) r.buffer = buf;
        return r;
      });
    }
  };
  SF.audio = api;

  // ゲーム側が unlock() を呼び忘れても、最初の操作で解錠する
  try {
    if (W.document && W.addEventListener) {
      var once = function () { api.unlock(); if (ready()) ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { W.removeEventListener(ev, once, true); }); };
      ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { W.addEventListener(ev, once, true); });
      // 裏のタブではタイマーが間引かれて BGM がとぎれるので、止めておいて戻ったら再開する
      var pausedByHide = false;
      W.document.addEventListener('visibilitychange', function () {
        try {
          if (!G) return;
          if (W.document.hidden) { if (G.ctx.state === 'running') { pausedByHide = true; G.ctx.suspend(); } }
          else if (pausedByHide) { pausedByHide = false; var pr = G.ctx.resume(); if (pr && pr.then) pr.then(function () { if (!timer && players.length) tick(); }, function () {}); }
        } catch (e) {}
      });
    }
  } catch (e) {}
})();
