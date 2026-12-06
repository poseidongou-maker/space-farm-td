// 音(BGM と効果音)。すべて Web Audio で合成する。音声ファイルなし、file:// で動く。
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

  // ---------------------------------------------------------------- 音名
  var NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  function midi(name) { // "c5" "f#4" "bb3" → MIDI 番号
    var m = /^([a-g])(#|b)?(-?\d)$/.exec(name);
    if (!m) return null;
    return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
  }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function chordTones(name) { // "Am" "G7" "Fmaj7" "Bb" "Esus" → 根音からの半音 [R,3,5,7?]
    var m = /^([A-G])(#|b)?(m(?!aj))?(maj7|7|sus)?$/.exec(name);
    if (!m) return { root: 0, iv: [0, 4, 7] };
    var root = NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    var iv = [0, m[3] ? 3 : m[4] === 'sus' ? 5 : 4, 7];
    if (m[4] === 'maj7') iv.push(11); else if (m[4] === '7') iv.push(10);
    return { root: (root + 12) % 12, iv: iv };
  }

  // ---------------------------------------------------------------- 曲データ
  // melody: "音名:長さ" を空白区切り(長さは16分音符の数、r は休符)。chords: 1小節に1つ。
  // bass/arp/drums はパターン文字列(1文字=16分、長さは16の倍数ならいくつでも)。
  //   bass: R=根音 3 5 7 O=1オクターブ上 .=休み   arp: 0..5=和音の構成音(下から)   drums: x=強 o=弱
  var SONGS = {
    title: {
      bpm: 88, lead: 'tri', leadVol: 0.2, leadOct: 0, echo: 0.45, pad: 1.0, padCut: 1400,
      chords: 'C G Am F C G F G',
      melody: 'e5:4 g5:4 c6:8  b5:4 d6:4 g5:8  c6:4 e6:4 a5:4 b5:4  c6:12 a5:4 ' +
              'e5:4 g5:4 c6:4 e6:4  d6:8 b5:4 g5:4  a5:4 c6:4 f6:4 e6:4  d6:12 r:4',
      bass: 'R.......5.......', bassOct: 2, bassWave: 'tri', bassVol: 0.3, bassGate: 1.0,
      arp: '0123423101234231', arpOct: 5, arpWave: 'pulse12', arpVol: 0.055, arpGate: 0.7,
      drums: { k: 'x...............', h: '....o.......o...' }
    },
    day: {
      bpm: 104, lead: 'pulse25', leadVol: 0.15, echo: 0.22, pad: 0.6, padCut: 1100,
      chords: 'C Am F G C Am Dm G F G Em Am F G C C',
      melody: 'e5:2 g5:2 c6:4 b5:2 g5:2 e5:4  a5:2 c6:2 e5:4 d5:2 c5:2 a4:4  f5:2 a5:2 c6:2 a5:2 g5:4 f5:4  g5:6 r:2 d5:2 e5:2 f5:2 d5:2 ' +
              'e5:2 g5:2 c6:4 b5:2 g5:2 e5:4  a5:2 c6:2 e6:4 d6:2 c6:2 a5:4  f5:2 e5:2 d5:2 f5:2 a5:4 g5:4  d5:4 g5:4 b4:4 r:4 ' +
              'a5:4 r:2 a5:2 g5:2 a5:2 c6:4  b5:4 r:2 b5:2 a5:2 b5:2 d6:4  e6:2 d6:2 b5:2 g5:2 e5:4 g5:4  a5:6 g5:2 e5:4 c5:4 ' +
              'f5:2 a5:2 c6:2 f6:2 e6:2 c6:2 a5:4  g5:2 b5:2 d6:2 g6:2 f6:2 d6:2 b5:4  c6:4 g5:2 e5:2 c5:4 e5:2 g5:2  c6:8 r:8',
      bass: 'R...5.R.R...5.O.', bassOct: 2, bassWave: 'tri', bassVol: 0.34, bassGate: 0.55,
      arp: '..2...1...2...1.', arpOct: 4, arpWave: 'tri', arpVol: 0.07, arpGate: 0.5,
      drums: { k: 'x.......x.......', s: '....o.......o...', h: '..o...o...o...o.' },
      fill: { every: 8, s: '....o.......o.oo' }
    },
    dusk: {
      bpm: 96, lead: 'pulse25', leadVol: 0.13, echo: 0.4, pad: 0.8, padCut: 800,
      chords: 'Am F Dm E Am F Dm E',
      melody: 'c5:2 e5:2 a5:4 r:8  a5:2 f5:2 c5:4 r:8  d5:2 f5:2 a5:4 r:4 g5:4  e5:4 g#4:4 b4:8 ' +
              'c5:2 e5:2 a5:4 g5:2 e5:2 c5:4  a5:2 c6:2 f5:4 r:8  f5:4 e5:4 d5:4 c5:4  b4:8 g#4:4 r:4',
      bass: 'R.......R.....5.', bassOct: 2, bassWave: 'tri', bassVol: 0.34, bassGate: 0.9,
      drums: { k: 'x...............', t: 'x.o.x.o.x.o.x.o.' }
    },
    night: {
      bpm: 132, lead: 'square', leadVol: 0.11, leadCut: 2600, echo: 0.2, pad: 0.5, padCut: 900,
      chords: 'Dm Dm Bb C Dm Dm Bb A Gm Gm Dm Dm Bb C A A',
      melody: 'd5:3 d5:3 f5:2 a5:4 g5:2 f5:2  e5:3 f5:3 e5:2 d5:4 a4:4  d5:3 d5:3 f5:2 bb5:4 a5:2 g5:2  a5:6 g5:2 e5:4 c5:4 ' +
              'd5:3 d5:3 f5:2 a5:4 c6:2 bb5:2  a5:3 g5:3 f5:2 e5:4 f5:4  d5:3 f5:3 bb5:2 d6:4 c6:2 bb5:2  a5:8 c#6:4 e6:4 ' +
              'g5:2 r:2 g5:2 bb5:2 d6:4 c6:2 bb5:2  a5:2 r:2 a5:2 g5:2 f5:4 g5:4  f5:2 r:2 f5:2 a5:2 d6:4 c6:2 a5:2  c6:4 a5:4 f5:4 d5:4 ' +
              'bb5:2 a5:2 bb5:2 d6:2 f6:4 d6:4  e6:2 d6:2 c6:2 e6:2 g6:4 e6:4  c#6:4 e6:4 a6:4 g6:2 e6:2  a5:2 r:2 a5:2 r:2 a5:2 c#6:2 e6:2 r:2',
      bass: 'R.R.R.R.R.R.O.R.R.R.R.R.R.R.5.O.', bassOct: 2, bassWave: 'saw', bassVol: 0.26, bassCut: 700, bassGate: 0.7,
      arp: '0.1.2.1.0.1.2.1.', arpOct: 4, arpWave: 'pulse12', arpVol: 0.04, arpGate: 0.4,
      drums: { k: 'x.....x.x...x...', s: '....x.......x...', h: 'o.x.o.x.o.x.o.x.' },
      fill: { every: 4, s: '....x.......x.xx', k: 'x.....x.x...x.x.' }
    },
    boss: {
      bpm: 152, lead: 'square', leadVol: 0.11, leadCut: 3000, echo: 0.18, pad: 0.7, padCut: 1000,
      chords: 'Em Em C D Em Em C B Am Am Em Em C D B B',
      melody: 'e5:4 b5:4 g5:2 f#5:2 e5:4  d5:2 e5:2 f#5:2 g5:2 f#5:4 b4:4  e5:4 c6:4 b5:2 a5:2 g5:4  f#5:4 d6:4 c6:2 a5:2 f#5:4 ' +
              'e5:4 b5:4 g5:2 f#5:2 e5:4  g5:2 a5:2 b5:2 d6:2 e6:4 d6:2 b5:2  c6:4 b5:2 a5:2 g5:4 e5:4  d#6:8 f#5:4 b5:4 ' +
              'a5:6 c6:2 e6:4 a6:4  g6:2 f#6:2 e6:2 c6:2 a5:8  b5:6 e6:2 g6:4 b6:4  a6:2 g6:2 f#6:2 d6:2 e6:8 ' +
              'e6:2 r:2 e6:2 g6:2 c6:4 e6:4  f#6:2 r:2 f#6:2 a6:2 d6:4 f#6:4  d#6:4 f#6:4 b6:4 a6:2 f#6:2  d#6:2 r:2 d#6:2 r:2 f#6:2 r:2 b6:4',
      bass: 'R.RRR.RRR.RRR.RO', bassOct: 1, bassWave: 'saw', bassVol: 0.24, bassCut: 650, bassGate: 0.8,
      arp: '0121012101210121', arpOct: 4, arpWave: 'pulse12', arpVol: 0.035, arpGate: 0.35,
      drums: { k: 'x.x...x.x.x...x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', c: 'x...............................................................' },
      fill: { every: 4, s: '....x.......xxxx', k: 'x.x...x.x.x.x.x.' }
    },
    reward: {
      bpm: 120, lead: 'square', leadVol: 0.12, leadCut: 3200, echo: 0.3, pad: 0.8, padCut: 1500,
      chords: 'C F G C',
      melody: 'g4:2 c5:2 e5:2 g5:6 e5:2 g5:2  a5:4 f5:2 a5:2 c6:8  b5:2 a5:2 g5:2 f5:2 d5:2 b4:2 g5:4  c6:2 g5:2 e5:2 g5:2 c6:8',
      bass: 'R...R...5...5...', bassOct: 2, bassWave: 'tri', bassVol: 0.32, bassGate: 0.6,
      arp: '0.1.2.3.0.1.2.3.', arpOct: 5, arpWave: 'tri', arpVol: 0.05, arpGate: 0.5,
      drums: { k: 'x.......x.......', s: '..o...o.o.o.ooo.' }
    },
    gameover: {
      bpm: 72, lead: 'tri', leadVol: 0.2, echo: 0.4, pad: 1.0, padCut: 700,
      chords: 'Am F Dm E',
      melody: 'e5:4 d5:4 c5:4 b4:4  a4:8 c5:8  f5:4 e5:4 d5:4 c5:4  b4:4 g#4:4 e4:8',
      bass: 'R...............', bassOct: 2, bassWave: 'tri', bassVol: 0.3, bassGate: 1.0
    }
  };
  var BGM_NAMES = Object.keys(SONGS);

  // 曲を「ステップごとのイベント一覧」に変換(最初に使うときに1回だけ)
  function compile(s) {
    if (s._c) return s._c;
    var chords = s.chords.split(/\s+/).filter(Boolean).map(chordTones);
    var bars = chords.length, total = bars * 16;
    var ev = []; for (var i = 0; i < total; i++) ev.push([]);
    // メロディ
    var pos = 0;
    s.melody.split(/\s+/).filter(Boolean).forEach(function (tok) {
      var p = tok.split(':'), len = +(p[1] || 1);
      var m = p[0] === 'r' ? null : midi(p[0]);
      if (m != null && pos < total) ev[pos].push({ i: 'lead', m: m + 12 * (s.leadOct || 0), d: len, v: 1 });
      pos += len;
    });
    s._melodyLen = pos;
    // 和音(パッド)とベース・アルペジオ
    function tone(ch, idx, oct) { // idx 番目の構成音(足りなければ上のオクターブ)
      var n = ch.iv.length, o = Math.floor(idx / n);
      return ch.root + ch.iv[idx % n] + 12 * (oct + 1 + o);
    }
    function pattern(str, gate, fn) {
      if (!str) return;
      for (var st = 0; st < total; st++) {
        var c = str[st % str.length];
        if (c === '.') continue;
        var len = 1; while (len < 16 && str[(st + len) % str.length] === '.') len++;
        var r = fn(c, chords[Math.floor(st / 16)]);
        if (r != null) ev[st].push(r(len * gate));
      }
    }
    for (var b = 0; b < bars; b++) if (s.pad) ev[b * 16].push({ i: 'pad', ch: chords[b], d: 16, v: s.pad });
    pattern(s.bass, s.bassGate || 0.8, function (c, ch) {
      var semi = c === 'R' ? 0 : c === '3' ? ch.iv[1] : c === '5' ? 7 : c === '7' ? (ch.iv[3] || 10) : c === 'O' ? 12 : null;
      if (semi == null) return null;
      var m = ch.root + semi + 12 * (s.bassOct + 1);
      return function (d) { return { i: 'bass', m: m, d: d, v: 1 }; };
    });
    pattern(s.arp, s.arpGate || 0.5, function (c, ch) {
      var m = tone(ch, +c, s.arpOct);
      return function (d) { return { i: 'arp', m: m, d: d, v: 1 }; };
    });
    // ドラム(fill は every 小節ごとの最後の小節で差し替え)
    var dr = s.drums || {}, fill = s.fill || {};
    for (var st2 = 0; st2 < total; st2++) {
      var bar = Math.floor(st2 / 16), isFill = fill.every && (bar % fill.every === fill.every - 1);
      for (var k in dr) {
        var pat = (isFill && fill[k]) || dr[k];
        var ch2 = pat[st2 % pat.length];
        if (ch2 === 'x' || ch2 === 'o') ev[st2].push({ i: 'drum', k: k, v: ch2 === 'x' ? 1 : 0.55, alt: (st2 >> 1) & 1 });
      }
    }
    s._c = { ev: ev, total: total, bars: bars };
    return s._c;
  }

  // ---------------------------------------------------------------- 音のグラフ
  // g = { ctx, out(マスター), comp, bgmBus, seBus, echoIn, noise, waves }
  function buildGraph(ctx) {
    var g = { ctx: ctx, waves: {} };
    g.out = ctx.createGain();
    g.comp = ctx.createDynamicsCompressor();
    try {
      g.comp.threshold.value = -12; g.comp.knee.value = 8; g.comp.ratio.value = 12;
      g.comp.attack.value = 0.003; g.comp.release.value = 0.2;
    } catch (e) {}
    // 最後の安全装置: 0.8 までは素通し、それ以上はなめらかに 0.99 で頭打ち(音割れ防止)
    g.limit = ctx.createGain(); g.limit.gain.value = 0.9 * 0.5; // シェーパーの入力は ±2 を ±1 に詰めて渡す
    g.out.connect(g.comp); g.comp.connect(g.limit);
    try {
      var sh = ctx.createWaveShaper(), N = 4096, curve = new Float32Array(N);
      for (var ci = 0; ci < N; ci++) {
        var x = (ci / (N - 1)) * 4 - 2, ax = Math.abs(x);
        var y = ax <= 0.8 ? ax : 0.8 + 0.19 * Math.tanh((ax - 0.8) / 0.19);
        curve[ci] = x < 0 ? -y : y;
      }
      sh.curve = curve; sh.oversample = '2x';
      g.limit.connect(sh); sh.connect(ctx.destination);
    } catch (e) { g.limit.gain.value = 0.9; g.limit.connect(ctx.destination); }
    g.bgmBus = ctx.createGain(); g.bgmBus.connect(g.out);
    g.seBus = ctx.createGain(); g.seBus.connect(g.out);
    // エコー(ディレイ + フィードバック + ローパス)。BGM 用
    g.echoIn = ctx.createGain();
    g.delay = ctx.createDelay(1.5); g.delay.delayTime.value = 0.34;
    var fb = ctx.createGain(); fb.gain.value = 0.32;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    var wet = ctx.createGain(); wet.gain.value = 0.5;
    g.echoIn.connect(g.delay); g.delay.connect(lp); lp.connect(fb); fb.connect(g.delay); lp.connect(wet); wet.connect(g.bgmBus);
    // ホワイトノイズ 2 秒
    var len = Math.floor(ctx.sampleRate * 2);
    g.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = g.noise.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return g;
  }
  function applyVolumes(g) {
    if (!g) return;
    var t = g.ctx.currentTime;
    setP(g.out.gain, muted ? 0 : vol.master, t, 0.03);
    setP(g.bgmBus.gain, vol.bgm * BGM_TRIM, t, 0.03);
    setP(g.seBus.gain, vol.se, t, 0.03);
  }
  function setP(param, v, t, tc) {
    try { if (param.cancelScheduledValues) param.cancelScheduledValues(t); param.setTargetAtTime(v, t, tc); } catch (e) { try { param.value = v; } catch (e2) {} }
  }
  function wave(g, kind) { // パルス波(デューティ比 12.5% / 25%)
    if (g.waves[kind]) return g.waves[kind];
    var duty = kind === 'pulse12' ? 0.125 : 0.25, n = 32;
    var re = new Float32Array(n), im = new Float32Array(n);
    for (var k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    g.waves[kind] = g.ctx.createPeriodicWave(re, im);
    return g.waves[kind];
  }
  function setType(g, o, type) {
    if (type === 'pulse12' || type === 'pulse25') o.setPeriodicWave(wave(g, type));
    else o.type = type === 'tri' ? 'triangle' : type === 'saw' ? 'sawtooth' : type || 'sine';
  }

  // 汎用の音素片 ---------------------------------------------------------
  // osc: 波形1つ。o = { type, f, f1(終わりの周波数), sweep(秒), dur, v, a(立ち上がり), lp, hp, bp, q, out, detune, vib:[速さ,深さHz] }
  function osc(g, t, o) {
    var ctx = g.ctx, s = ctx.createOscillator(), e = ctx.createGain();
    setType(g, s, o.type);
    var f0 = Math.max(10, o.f), dur = o.dur || 0.1, a = o.a || 0.004, v = o.v == null ? 0.3 : o.v;
    s.frequency.setValueAtTime(f0, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t + (o.sweep || dur));
    if (o.detune) s.detune.value = o.detune;
    var lfo;
    if (o.vib) {
      lfo = ctx.createOscillator(); var lg = ctx.createGain();
      lfo.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      lfo.connect(lg); lg.connect(s.frequency); lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(v, t + a);
    if (o.hold) e.gain.setValueAtTime(v, t + a + o.hold);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var node = filt(g, s, o, t, dur);
    node.connect(e); e.connect(o.out);
    s.start(t); s.stop(t + dur + 0.05);
    return s;
  }
  // nz: ノイズ。o = { dur, v, a, lp, hp, bp, q, f1(フィルタ終わり), out, rate }
  function nz(g, t, o) {
    var ctx = g.ctx, s = ctx.createBufferSource(), e = ctx.createGain();
    s.buffer = g.noise; if (o.rate) s.playbackRate.value = o.rate;
    var dur = o.dur || 0.1, a = o.a || 0.002, v = o.v == null ? 0.3 : o.v;
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(v, t + a);
    if (o.hold) e.gain.setValueAtTime(v, t + a + o.hold);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var node = filt(g, s, o, t, dur);
    node.connect(e); e.connect(o.out);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return s;
  }
  function filt(g, node, o, t, dur) {
    ['lp', 'hp', 'bp'].forEach(function (k) {
      if (!o[k]) return;
      var f = g.ctx.createBiquadFilter();
      f.type = k === 'lp' ? 'lowpass' : k === 'hp' ? 'highpass' : 'bandpass';
      f.frequency.value = o[k]; if (o.q) f.Q.value = o.q;
      if (o.ff && t != null) { f.frequency.setValueAtTime(o[k], t); f.frequency.exponentialRampToValueAtTime(o.ff, t + (o.fsweep || dur)); }
      node.connect(f); node = f;
    });
    return node;
  }

  // ---------------------------------------------------------------- BGM の楽器
  function playEvent(g, p, ev, t, sd) {
    var s = p.song, out = p.dry, ctx = g.ctx;
    if (ev.i === 'lead') {
      var dur = ev.d * sd;
      var o = { type: s.lead, f: hz(ev.m), dur: dur * 0.95 + 0.08, v: s.leadVol, a: 0.012, hold: Math.max(0, dur * 0.6 - 0.02), lp: s.leadCut || 3600, out: out };
      if (dur > 0.35) o.vib = [5.5, hz(ev.m) * 0.006];
      osc(g, t, o);
      if (s.echo) { o.out = p.wet; o.v = s.leadVol * s.echo; o.vib = null; osc(g, t, o); }
    } else if (ev.i === 'bass') {
      var bd = Math.max(0.06, ev.d * sd);
      osc(g, t, { type: s.bassWave, f: hz(ev.m), dur: bd + 0.04, v: s.bassVol, a: 0.006, hold: bd * 0.5, lp: s.bassCut, q: s.bassCut ? 4 : 0, out: out });
    } else if (ev.i === 'arp') {
      var ad = Math.max(0.05, ev.d * sd);
      osc(g, t, { type: s.arpWave, f: hz(ev.m), dur: ad + 0.03, v: s.arpVol, a: 0.003, lp: 3000, out: out });
      if (s.echo) osc(g, t, { type: s.arpWave, f: hz(ev.m), dur: ad + 0.03, v: s.arpVol * s.echo * 0.8, a: 0.003, lp: 3000, out: p.wet });
    } else if (ev.i === 'pad') {
      // デチューンしたノコギリ波2本 × 構成音3つ → ローパス
      var pd = ev.d * sd, ch = ev.ch, f = ctx.createBiquadFilter(), e = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = s.padCut || 1000; f.Q.value = 0.5;
      var pv = 0.035 * ev.v;
      e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(pv, t + Math.min(0.35, pd * 0.3));
      e.gain.setValueAtTime(pv, t + pd * 0.8); e.gain.linearRampToValueAtTime(0.0001, t + pd + 0.25);
      f.connect(e); e.connect(out);
      for (var n = 0; n < 3; n++) {
        var m = ch.root + ch.iv[n] + 48; if (m < 52) m += 12;
        for (var dd = -1; dd <= 1; dd += 2) {
          var so = ctx.createOscillator(); so.type = 'sawtooth'; so.frequency.value = hz(m); so.detune.value = dd * 9;
          so.connect(f); so.start(t); so.stop(t + pd + 0.3);
        }
      }
    } else if (ev.i === 'drum') drum(g, ev.k, t, ev.v, out, ev.alt);
  }
  function drum(g, k, t, v, out, alt) {
    if (k === 'k') { // キック
      osc(g, t, { type: 'sine', f: 140, f1: 42, sweep: 0.12, dur: 0.28, v: 0.55 * v, a: 0.002, out: out });
      nz(g, t, { dur: 0.02, v: 0.12 * v, lp: 1500, out: out });
    } else if (k === 's') { // スネア
      nz(g, t, { dur: 0.16, v: 0.22 * v, bp: 1900, q: 0.7, out: out });
      osc(g, t, { type: 'tri', f: 200, f1: 150, dur: 0.09, v: 0.18 * v, out: out });
    } else if (k === 'h') { // ハイハット
      nz(g, t, { dur: v > 0.8 ? 0.06 : 0.035, v: 0.08 * v, hp: 7000, out: out });
    } else if (k === 't') { // 時計のチクタク
      osc(g, t, { type: 'square', f: alt ? 1500 : 2000, dur: 0.025, v: 0.05 * v, a: 0.001, hp: 900, out: out });
    } else if (k === 'c') { // クラッシュ
      nz(g, t, { dur: 1.4, v: 0.13 * v, hp: 4500, out: out });
    }
  }

  // ---------------------------------------------------------------- 効果音
  // 各関数: (g, t, p(ピッチ倍率), out) → 鳴る長さ(秒)
  function notes(g, t, out, list, o) { // 音符列 [[MIDI, 開始秒, 長さ], ...]
    var end = 0;
    list.forEach(function (n) {
      var q = {}; for (var k in o) q[k] = o[k];
      q.f = hz(n[0]) * (o.p || 1); q.dur = n[2]; q.out = out;
      osc(g, t + n[1], q); end = Math.max(end, n[1] + n[2]);
    });
    return end;
  }
  var SE = {
    // UI
    ui_click: function (g, t, p, out) { osc(g, t, { type: 'square', f: 1100 * p, f1: 900 * p, dur: 0.035, v: 0.2, lp: 4000, out: out }); return 0.05; },
    ui_hover: function (g, t, p, out) { osc(g, t, { type: 'sine', f: 1800 * p, dur: 0.02, v: 0.05, out: out }); return 0.03; },
    ui_open: function (g, t, p, out) { osc(g, t, { type: 'tri', f: 500 * p, f1: 1000 * p, dur: 0.1, v: 0.25, out: out }); osc(g, t + 0.05, { type: 'sine', f: 1500 * p, dur: 0.06, v: 0.1, out: out }); return 0.12; },
    ui_close: function (g, t, p, out) { osc(g, t, { type: 'tri', f: 1000 * p, f1: 450 * p, dur: 0.1, v: 0.25, out: out }); return 0.11; },
    ui_deny: function (g, t, p, out) {
      for (var i = 0; i < 2; i++) {
        osc(g, t + i * 0.12, { type: 'square', f: 110 * p, dur: 0.1, v: 0.16, hold: 0.06, lp: 1400, out: out });
        osc(g, t + i * 0.12, { type: 'saw', f: 117 * p, dur: 0.1, v: 0.12, hold: 0.06, lp: 1400, out: out });
      }
      return 0.24;
    },
    ui_select: function (g, t, p, out) { return notes(g, t, out, [[81, 0, 0.07], [88, 0.05, 0.14]], { type: 'pulse25', v: 0.14, lp: 5000, p: p }); },
    // 作業
    till: function (g, t, p, out) {
      nz(g, t, { dur: 0.16, v: 0.45, lp: 1100 * p, ff: 250, out: out });
      nz(g, t + 0.04, { dur: 0.08, v: 0.25, bp: 2500 * p, q: 1.5, out: out });
      osc(g, t, { type: 'sine', f: 110 * p, f1: 50, dur: 0.12, v: 0.4, out: out });
      return 0.18;
    },
    fertilize: function (g, t, p, out) {
      nz(g, t, { dur: 0.22, v: 0.35, bp: 600 * p, ff: 200, q: 2, out: out });
      osc(g, t, { type: 'sine', f: 260 * p, f1: 90 * p, dur: 0.18, v: 0.3, out: out });
      osc(g, t + 0.08, { type: 'sine', f: 180 * p, f1: 70 * p, dur: 0.12, v: 0.2, out: out });
      return 0.24;
    },
    plant: function (g, t, p, out) {
      osc(g, t, { type: 'sine', f: 300 * p, f1: 950 * p, sweep: 0.05, dur: 0.09, v: 0.35, out: out });
      nz(g, t, { dur: 0.05, v: 0.12, lp: 1200, out: out });
      return 0.1;
    },
    harvest: function (g, t, p, out) { return notes(g, t, out, [[72, 0, 0.12], [76, 0.05, 0.12], [79, 0.1, 0.2]], { type: 'pulse25', v: 0.15, lp: 5000, p: p }); },
    harvest_ripe: function (g, t, p, out) {
      var e = notes(g, t, out, [[72, 0, 0.12], [76, 0.05, 0.12], [79, 0.1, 0.12], [84, 0.15, 0.35]], { type: 'pulse25', v: 0.15, lp: 6000, p: p });
      notes(g, t + 0.2, out, [[96, 0, 0.1], [100, 0.06, 0.1], [103, 0.12, 0.2]], { type: 'sine', v: 0.08, p: p });
      return Math.max(e, 0.52);
    },
    water: function (g, t, p, out) {
      nz(g, t, { dur: 0.35, v: 0.12, a: 0.05, bp: 3000, q: 0.8, out: out });
      for (var i = 0; i < 4; i++) {
        var f = (700 + Math.random() * 900) * p, s = t + i * 0.06 + Math.random() * 0.03;
        osc(g, s, { type: 'sine', f: f, f1: f * 1.8, dur: 0.05, v: 0.15, out: out });
      }
      return 0.4;
    },
    build: function (g, t, p, out) {
      for (var i = 0; i < 3; i++) {
        var s = t + i * 0.11;
        nz(g, s, { dur: 0.06, v: 0.35, bp: 1800 * p, q: 1.2, out: out });
        osc(g, s, { type: 'square', f: (i === 2 ? 220 : 180) * p, f1: 90 * p, dur: 0.06, v: 0.14, lp: 1500, out: out });
      }
      return 0.32;
    },
    demolish: function (g, t, p, out) {
      nz(g, t, { dur: 0.5, v: 0.45, lp: 2500 * p, ff: 150, out: out });
      osc(g, t, { type: 'saw', f: 160 * p, f1: 40, dur: 0.4, v: 0.18, lp: 600, out: out });
      for (var i = 1; i < 4; i++) nz(g, t + i * 0.08, { dur: 0.05, v: 0.2, bp: 900 + i * 300, q: 2, out: out });
      return 0.52;
    },
    upgrade: function (g, t, p, out) {
      var e = notes(g, t, out, [[72, 0, 0.08], [76, 0.06, 0.08], [79, 0.12, 0.08], [84, 0.18, 0.3]], { type: 'square', v: 0.1, lp: 4000, p: p });
      osc(g, t + 0.18, { type: 'sine', f: 2093 * p, f1: 4186 * p, dur: 0.3, v: 0.05, out: out });
      return Math.max(e, 0.5);
    },
    power_on: function (g, t, p, out) {
      osc(g, t, { type: 'sine', f: 180 * p, f1: 900 * p, sweep: 0.25, dur: 0.3, v: 0.25, a: 0.02, out: out });
      osc(g, t + 0.2, { type: 'saw', f: 120 * p, dur: 0.25, v: 0.07, a: 0.02, lp: 500, out: out });
      return 0.47;
    },
    power_off: function (g, t, p, out) { osc(g, t, { type: 'sine', f: 900 * p, f1: 80 * p, dur: 0.45, v: 0.25, out: out }); return 0.47; },
    refine: function (g, t, p, out) {
      for (var i = 0; i < 6; i++) {
        var f = (250 + Math.random() * 350) * p;
        osc(g, t + i * 0.07 + Math.random() * 0.02, { type: 'sine', f: f, f1: f * 2.2, dur: 0.07, v: 0.2, out: out });
      }
      nz(g, t, { dur: 0.5, v: 0.06, a: 0.1, lp: 800, out: out });
      return 0.52;
    },
    clone_start: function (g, t, p, out) { osc(g, t, { type: 'square', f: 300 * p, f1: 1200 * p, dur: 0.6, v: 0.2, lp: 2500, vib: [18, 80], out: out }); return 0.62; },
    clone_done: function (g, t, p, out) {
      var e = notes(g, t, out, [[88, 0, 0.5], [95, 0.1, 0.6]], { type: 'sine', v: 0.2, p: p });
      notes(g, t, out, [[100, 0, 0.3], [107, 0.1, 0.4]], { type: 'sine', v: 0.05, p: p });
      return e;
    },
    // ロケット・お金
    rocket_launch: function (g, t, p, out) {
      nz(g, t, { dur: 1.6, v: 0.4, a: 0.5, hold: 0.6, bp: 250 * p, ff: 2500 * p, fsweep: 1.5, q: 0.8, out: out });
      osc(g, t, { type: 'saw', f: 45 * p, f1: 120 * p, dur: 1.5, v: 0.2, a: 0.4, hold: 0.5, lp: 400, out: out });
      return 1.62;
    },
    rocket_land: function (g, t, p, out) {
      nz(g, t, { dur: 0.9, v: 0.35, a: 0.2, bp: 2200 * p, ff: 200, q: 0.8, out: out });
      osc(g, t + 0.85, { type: 'sine', f: 120 * p, f1: 40, dur: 0.3, v: 0.5, out: out });
      nz(g, t + 0.85, { dur: 0.3, v: 0.3, lp: 600, out: out });
      return 1.17;
    },
    coin: function (g, t, p, out) {
      osc(g, t, { type: 'square', f: 988 * p, dur: 0.08, v: 0.12, hold: 0.06, lp: 6000, out: out });
      osc(g, t + 0.07, { type: 'square', f: 1319 * p, dur: 0.35, v: 0.12, hold: 0.05, lp: 6000, out: out });
      return 0.43;
    },
    sale: function (g, t, p, out) {
      nz(g, t, { dur: 0.05, v: 0.3, hp: 3000, out: out });
      osc(g, t + 0.04, { type: 'sine', f: 1568 * p, dur: 0.5, v: 0.2, out: out });
      osc(g, t + 0.1, { type: 'sine', f: 2093 * p, dur: 0.7, v: 0.2, out: out });
      osc(g, t + 0.1, { type: 'sine', f: 4186 * p, dur: 0.3, v: 0.04, out: out });
      return 0.82;
    },
    // ワナ
    fire_sprinkler: function (g, t, p, out) {
      nz(g, t, { dur: 0.13, v: 0.5, bp: 2500 * p, ff: 4500 * p, q: 1.5, out: out });
      osc(g, t, { type: 'sine', f: 600 * p, f1: 1400 * p, dur: 0.06, v: 0.2, out: out });
      return 0.15;
    },
    fire_scarecrow: function (g, t, p, out) { osc(g, t, { type: 'sine', f: 900 * p, f1: 1800 * p, dur: 0.22, v: 0.26, vib: [30, 120], out: out }); return 0.24; },
    fire_tractor: function (g, t, p, out) {
      osc(g, t, { type: 'square', f: 180 * p, f1: 45, dur: 0.22, v: 0.25, lp: 1200, out: out });
      nz(g, t, { dur: 0.18, v: 0.4, lp: 2000 * p, ff: 300, out: out });
      return 0.25;
    },
    explosion: function (g, t, p, out) {
      nz(g, t, { dur: 0.9, v: 0.7, lp: 1500 * p, ff: 80, out: out });
      osc(g, t, { type: 'sine', f: 90 * p, f1: 30, dur: 0.6, v: 0.6, out: out });
      return 0.92;
    },
    // 敵
    enemy_spawn: function (g, t, p, out) { osc(g, t, { type: 'tri', f: 250 * p, f1: 700 * p, dur: 0.15, v: 0.32, vib: [25, 40], out: out }); return 0.17; },
    enemy_hit: function (g, t, p, out) { osc(g, t, { type: 'square', f: 650 * p, f1: 300 * p, dur: 0.05, v: 0.24, lp: 3000, out: out }); return 0.06; },
    enemy_die: function (g, t, p, out) {
      osc(g, t, { type: 'saw', f: 600 * p, f1: 70 * p, dur: 0.28, v: 0.3, lp: 2500, ff: 300, out: out });
      osc(g, t, { type: 'square', f: 300 * p, f1: 60 * p, dur: 0.22, v: 0.08, lp: 1200, vib: [35, 40], out: out });
      return 0.3;
    },
    enemy_eat: function (g, t, p, out) {
      for (var i = 0; i < 3; i++) nz(g, t + i * 0.09, { dur: 0.06, v: 0.3, lp: 1600 * p, q: 3, out: out });
      return 0.26;
    },
    crow_caw: function (g, t, p, out) {
      for (var i = 0; i < 2; i++) {
        var s = t + i * 0.22;
        osc(g, s, { type: 'saw', f: 780 * p, f1: 520 * p, dur: 0.16, v: 0.34, a: 0.01, bp: 1300, q: 3, vib: [40, 60], out: out });
        nz(g, s, { dur: 0.14, v: 0.08, bp: 1800, q: 2, out: out });
      }
      return 0.4;
    },
    house_hit: function (g, t, p, out) {
      osc(g, t, { type: 'sine', f: 130 * p, f1: 45, dur: 0.25, v: 0.55, out: out });
      nz(g, t, { dur: 0.2, v: 0.35, lp: 900, out: out });
      osc(g, t + 0.02, { type: 'square', f: 95 * p, dur: 0.18, v: 0.1, lp: 800, out: out });
      return 0.27;
    },
    boss_appear: function (g, t, p, out) {
      osc(g, t, { type: 'saw', f: 50 * p, f1: 100 * p, dur: 1.6, v: 0.3, a: 0.3, hold: 0.8, lp: 500, out: out });
      osc(g, t, { type: 'saw', f: 52 * p, f1: 104 * p, dur: 1.6, v: 0.25, a: 0.3, hold: 0.8, lp: 500, out: out });
      nz(g, t, { dur: 1.6, v: 0.15, a: 0.6, bp: 300, ff: 1200, q: 1, out: out });
      osc(g, t + 1.2, { type: 'sine', f: 70 * p, f1: 35, dur: 0.6, v: 0.5, out: out });
      return 1.82;
    },
    boss_roar: function (g, t, p, out) {
      osc(g, t, { type: 'saw', f: 95 * p, f1: 55 * p, dur: 1.0, v: 0.35, a: 0.08, hold: 0.4, lp: 700, vib: [28, 18], out: out });
      osc(g, t, { type: 'square', f: 48 * p, f1: 35 * p, dur: 1.0, v: 0.15, a: 0.08, hold: 0.4, lp: 400, out: out });
      nz(g, t, { dur: 0.9, v: 0.25, a: 0.08, bp: 500, q: 1.5, out: out });
      return 1.05;
    },
    boss_die: function (g, t, p, out) {
      osc(g, t, { type: 'saw', f: 400 * p, f1: 30, dur: 1.6, v: 0.25, lp: 1500, vib: [12, 30], out: out });
      for (var i = 0; i < 3; i++) {
        nz(g, t + i * 0.35, { dur: 0.9, v: 0.45, lp: 1500, ff: 80, out: out });
        osc(g, t + i * 0.35, { type: 'sine', f: 80, f1: 30, dur: 0.5, v: 0.4, out: out });
      }
      return 1.95;
    },
    // 進行
    night_start: function (g, t, p, out) {
      osc(g, t, { type: 'saw', f: 110 * p, dur: 1.3, v: 0.18, a: 0.05, hold: 0.4, lp: 900, out: out });
      osc(g, t, { type: 'saw', f: 110 * p, dur: 1.3, v: 0.18, a: 0.05, hold: 0.4, lp: 900, detune: 14, out: out });
      osc(g, t + 0.45, { type: 'saw', f: 73.4 * p, dur: 1.4, v: 0.2, a: 0.05, hold: 0.5, lp: 700, out: out });
      osc(g, t + 0.45, { type: 'sine', f: 146.8 * p, dur: 1.4, v: 0.15, out: out });
      return 1.9;
    },
    morning: function (g, t, p, out) { return notes(g, t, out, [[72, 0, 0.4], [76, 0.12, 0.4], [79, 0.24, 0.4], [84, 0.36, 0.8]], { type: 'tri', v: 0.2, a: 0.01, p: p }); },
    season_clear: function (g, t, p, out) {
      var e = notes(g, t, out, [[72, 0, 0.1], [72, 0.12, 0.1], [72, 0.24, 0.1], [79, 0.36, 0.25], [84, 0.62, 0.8]], { type: 'square', v: 0.1, lp: 4000, hold: 0.04, p: p });
      notes(g, t, out, [[64, 0, 0.1], [64, 0.12, 0.1], [64, 0.24, 0.1], [71, 0.36, 0.25], [76, 0.62, 0.8]], { type: 'pulse25', v: 0.08, lp: 3000, hold: 0.04, p: p });
      notes(g, t + 0.62, out, [[48, 0, 0.8]], { type: 'tri', v: 0.25, p: p });
      return e;
    },
    reward_pick: function (g, t, p, out) {
      var e = notes(g, t, out, [[84, 0, 0.1], [88, 0.04, 0.1], [91, 0.08, 0.1], [96, 0.12, 0.35]], { type: 'sine', v: 0.18, p: p });
      osc(g, t + 0.12, { type: 'tri', f: 2000 * p, f1: 6000 * p, dur: 0.3, v: 0.05, out: out });
      return e;
    },
    gameover: function (g, t, p, out) { return notes(g, t, out, [[67, 0, 0.35], [66, 0.35, 0.35], [65, 0.7, 0.35], [64, 1.05, 1.0]], { type: 'tri', v: 0.25, hold: 0.15, vib: [5, 4], p: p }); },
    memori_talk: function (g, t, p, out) {
      var n = 3 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) osc(g, t + i * 0.055, { type: 'square', f: (700 + Math.random() * 700) * p, dur: 0.04, v: 0.11, lp: 3500, out: out });
      return n * 0.055 + 0.02;
    },
    memori_alarm: function (g, t, p, out) {
      for (var i = 0; i < 6; i++) osc(g, t + i * 0.13, { type: 'square', f: (i % 2 ? 660 : 880) * p, dur: 0.11, v: 0.1, hold: 0.07, lp: 3500, out: out });
      return 0.8;
    }
  };
  var SE_NAMES = Object.keys(SE);
  var SE_JITTER = { enemy_hit: 1, enemy_die: 1, till: 1, plant: 1, fire_sprinkler: 1, fire_tractor: 1, explosion: 1, house_hit: 1, enemy_eat: 1, coin: 1, ui_hover: 1, ui_click: 1, fertilize: 1, water: 1, build: 1, enemy_spawn: 1, crow_caw: 1, fire_scarecrow: 1 };

  // ---------------------------------------------------------------- 実行時の状態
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

  function makePlayer(g, name, t0, fadeIn) {
    var s = SONGS[name], c = compile(s), ctx = g.ctx;
    var fade = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    var wetSend = ctx.createGain(); wetSend.gain.value = 1;
    dry.connect(fade); fade.connect(g.bgmBus);
    wet.connect(wetSend); wetSend.connect(g.echoIn); // エコーへの送り(フェードと一緒に下げる)
    if (fadeIn) { fade.gain.setValueAtTime(0.0001, t0); fade.gain.linearRampToValueAtTime(1, t0 + fadeIn); wetSend.gain.setValueAtTime(0.0001, t0); wetSend.gain.linearRampToValueAtTime(1, t0 + fadeIn); }
    else fade.gain.value = 1;
    // ディレイを付点8分に合わせる
    try { g.delay.delayTime.setValueAtTime(Math.min(1.4, 60 / s.bpm * 0.75), t0); } catch (e) {}
    return { name: name, song: s, c: c, step: 0, next: t0, sd: 60 / s.bpm / 4, fade: fade, wetSend: wetSend, dry: dry, wet: wet, stopAt: Infinity };
  }
  function schedule(g, p, until) {
    while (p.next < until && p.next < p.stopAt) {
      var evs = p.c.ev[p.step];
      for (var i = 0; i < evs.length; i++) { try { playEvent(g, p, evs[i], p.next, p.sd); } catch (e) { note(e); } }
      p.step = (p.step + 1) % p.c.total;
      p.next += p.sd;
    }
  }
  function fadeOut(g, p, t) {
    if (p.stopAt !== Infinity) return;
    p.stopAt = t + FADE;
    [p.fade.gain, p.wetSend.gain].forEach(function (pr) {
      try { pr.cancelScheduledValues(t); pr.setValueAtTime(pr.value, t); pr.linearRampToValueAtTime(0.0001, t + FADE); } catch (e) {}
    });
  }
  function tick() {
    timer = null;
    if (!G) return;
    var now = G.ctx.currentTime;
    players = players.filter(function (p) {
      if (now > p.stopAt + 0.5) { try { p.fade.disconnect(); p.wetSend.disconnect(); } catch (e) {} return false; }
      return true;
    });
    if (G.ctx.state === 'running') players.forEach(function (p) { schedule(G, p, now + LOOKAHEAD); });
    if (players.length) timer = setTimeout(tick, TICK_MS);
  }
  function startWanted() {
    if (!ready()) return;
    if (wanted === current && players.some(function (p) { return p.name === current && p.stopAt === Infinity; })) return;
    var t = G.ctx.currentTime + 0.05;
    players.forEach(function (p) { fadeOut(G, p, t); });
    current = wanted;
    if (wanted && SONGS[wanted]) players.push(makePlayer(G, wanted, t, players.length ? FADE : 0.3));
    if (!timer) tick();
  }

  // ---------------------------------------------------------------- 公開 API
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
        var voice = ctx.createGain(); voice.gain.value = v;
        var out = voice;
        if (opts.pan && ctx.createStereoPanner) {
          var pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, +opts.pan || 0));
          voice.connect(pan); pan.connect(g.seBus);
        } else voice.connect(g.seBus);
        var dur = SE[name](g, now + 0.005, p, out) || 0.5;
        voices.push(now + dur);
        setTimeout(function () { try { voice.disconnect(); if (pan) pan.disconnect(); } catch (e) {} }, (dur + 0.3) * 1000);
      } catch (e) { note(e); }
    },
    bgm: function (name) {
      try {
        if (name != null && !SONGS[name]) return; // 存在しない名前は無視
        wanted = name || null;
        if (ready()) startWanted();
      } catch (e) {}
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
    _songInfo: function (name) { var s = SONGS[name]; if (!s) return null; var c = compile(s); return { bpm: s.bpm, bars: c.bars, steps: c.total, melodySteps: s._melodyLen, seconds: c.total * 60 / s.bpm / 4 }; },
    // OfflineAudioContext で描き出してピークと RMS を返す(音量はすべて 1 で最悪の場合を測る)
    _render: function (kind, name, seconds) {
      var OAC = W.OfflineAudioContext || W.webkitOfflineAudioContext;
      if (!OAC) return Promise.reject(new Error('no OfflineAudioContext'));
      var sr = 44100, secs = seconds || 4;
      var ctx = new OAC(2, Math.ceil(sr * secs), sr);
      var g = buildGraph(ctx);
      g.out.gain.value = 1; g.bgmBus.gain.value = BGM_TRIM; g.seBus.gain.value = 1;
      if (kind === 'bgm' || kind === 'stress') {
        var p = makePlayer(g, name, 0, 0);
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
        return { name: name, kind: kind, seconds: secs, peak: peak, peakDb: 20 * Math.log10(peak || 1e-9), rms: Math.sqrt(sum / n), rmsDb: 20 * Math.log10(Math.sqrt(sum / n) || 1e-9) };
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
