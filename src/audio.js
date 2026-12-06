// サウンド: Web Audio で全部その場で合成する(音声ファイルなし)。SF.audio を公開。
// AudioContext が無い環境(Node のテスト等)や unlock 前は全関数が静かに何もしない。
(function () {
  const SF = (window.SF = window.SF || {});
  const AC = typeof window.AudioContext === 'function' ? window.AudioContext
    : (typeof window.webkitAudioContext === 'function' ? window.webkitAudioContext : null);
  const KEY = 'sf.audio';
  const MAX_VOICES = 24, MIN_GAP_MS = 45, FADE = 0.6;
  const JITTER = new Set(['hit', 'shoot_sprinkler', 'shoot_scarecrow', 'shoot_tractor', 'eat', 'talk', 'hover', 'click']);

  // 設定の読み書き(localStorage が無くても動く)
  const cfg = { muted: false, bgm: 0.35, sfx: 0.6 };
  function store() { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } }
  try {
    const s = store(), raw = s && s.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (typeof o.muted === 'boolean') cfg.muted = o.muted;
      if (typeof o.bgm === 'number') cfg.bgm = clamp(o.bgm, 0, 1);
      if (typeof o.sfx === 'number') cfg.sfx = clamp(o.sfx, 0, 1);
    }
  } catch (e) { /* 壊れた設定は無視 */ }
  function save() { try { const s = store(); if (s) s.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* 無視 */ } }

  function clamp(v, a, b) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : a; }
  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const mf = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Hz
  const rnd = (a, b) => a + Math.random() * (b - a);

  let ctx = null, master = null, bgmBus = null, sfxBus = null, noiseBuf = null;
  let voices = [];          // 再生中 SFX の終了時刻
  const lastPlay = {};      // 名前ごとの最終再生時刻(ms)
  const running = () => !!ctx && ctx.state === 'running';

  function build() {
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = cfg.muted ? 0 : 0.9;
    bgmBus = ctx.createGain(); bgmBus.gain.value = cfg.bgm;
    sfxBus = ctx.createGain(); sfxBus.gain.value = cfg.sfx;
    bgmBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    // 1秒ぶんのホワイトノイズを使い回す
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // ---- 発音の部品: tone(オシレータ) と noise(フィルタ付きノイズ) ----
  // V.tone(開始秒, 周波数, 長さ, {w:波形, v:音量, a:アタック, to:終点周波数, pts:[[秒,Hz]..], vib:[速さ,深さ], lp, lp2, q})
  // V.noise(開始秒, 長さ, {f:フィルタ種, fq, fq2, q, v, a})
  function mkVoice(dest, t0, r) {
    const V = { end: t0, n: 0, onDone: null };
    const done = () => { if (--V.n <= 0 && V.onDone) V.onDone(); };
    const track = (src, end) => { V.n++; if (end > V.end) V.end = end; src.onended = done; };
    function env(g, t, d, v, a) {
      a = Math.min(a || 0.005, d * 0.5);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    }
    V.tone = (st, f, d, o) => {
      o = o || {};
      const t = t0 + st, osc = ctx.createOscillator(), g = ctx.createGain(), fr = osc.frequency;
      osc.type = o.w || 'square';
      if (o.pts) {
        fr.setValueAtTime(o.pts[0][1] * r, t);
        for (const [pt, pf] of o.pts) fr.linearRampToValueAtTime(pf * r, t + pt);
      } else {
        fr.setValueAtTime(f * r, t);
        if (o.to) fr.exponentialRampToValueAtTime(o.to * r, t + d);
      }
      let node = osc;
      if (o.lp) { // わうわう用ローパス
        const fl = ctx.createBiquadFilter();
        fl.type = 'lowpass'; fl.Q.value = o.q || 4;
        fl.frequency.setValueAtTime(o.lp, t);
        if (o.lp2) { fl.frequency.exponentialRampToValueAtTime(o.lp2, t + d * 0.35); fl.frequency.exponentialRampToValueAtTime(o.lp, t + d); }
        osc.connect(fl); node = fl;
      }
      node.connect(g); g.connect(dest);
      env(g, t, d, o.v == null ? 0.2 : o.v, o.a);
      if (o.vib) {
        const l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1] * r;
        l.connect(lg); lg.connect(fr); l.start(t); l.stop(t + d + 0.05);
      }
      osc.start(t); osc.stop(t + d + 0.03); track(osc, t + d + 0.03);
    };
    V.noise = (st, d, o) => {
      o = o || {};
      const t = t0 + st, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true;
      fl.type = o.f || 'bandpass'; fl.Q.value = o.q || 1;
      fl.frequency.setValueAtTime((o.fq || 1000) * r, t);
      if (o.fq2) fl.frequency.exponentialRampToValueAtTime(o.fq2 * r, t + d);
      s.connect(fl); fl.connect(g); g.connect(dest);
      env(g, t, d, o.v == null ? 0.2 : o.v, o.a);
      s.start(t, Math.random() * 0.5); s.stop(t + d + 0.03); track(s, t + d + 0.03);
    };
    return V;
  }

  // ---- 効果音の定義(V を受け取って鳴らす) ----
  const SFX = {
    click: (V) => V.tone(0, 1200, 0.04, { v: 0.12, to: 800 }),
    hover: (V) => V.tone(0, 2200, 0.02, { w: 'sine', v: 0.035 }),
    select: (V) => { V.tone(0, 660, 0.06, { v: 0.12 }); V.tone(0.05, 990, 0.09, { v: 0.12 }); },
    error: (V) => { V.tone(0, 260, 0.11, { w: 'triangle', v: 0.35 }); V.tone(0.14, 196, 0.18, { w: 'triangle', v: 0.35 }); },
    till: (V) => {
      V.noise(0, 0.12, { f: 'lowpass', fq: 900, v: 0.5 });
      V.noise(0.07, 0.1, { fq: 400, q: 2, v: 0.4 });
      V.tone(0, 120, 0.08, { w: 'triangle', to: 60, v: 0.3 });
    },
    fert: (V) => {
      for (let i = 0; i < 6; i++) V.tone(i * 0.045, rnd(1800, 3200), 0.14, { w: 'sine', v: 0.08 });
      V.noise(0, 0.35, { f: 'highpass', fq: 6000, v: 0.08, a: 0.1 });
    },
    plant: (V) => { V.tone(0, 300, 0.1, { w: 'sine', to: 900, v: 0.35 }); V.tone(0.07, 1300, 0.05, { w: 'triangle', v: 0.1 }); },
    grow: (V) => { [84, 88, 91].forEach((n, i) => V.tone(i * 0.06, mf(n), 0.1 + i * 0.03, { w: 'triangle', v: 0.1 })); },
    harvest: (V) => {
      V.tone(0, 400, 0.12, { w: 'triangle', to: 800, v: 0.35 });
      V.tone(0.06, 600, 0.1, { v: 0.08, to: 1200 });
      [2100, 2650, 3150].forEach((f, i) => V.tone(0.12 + i * 0.04, f, 0.12, { w: 'sine', v: 0.07 }));
    },
    coin: (V) => { V.tone(0, mf(83), 0.07, { v: 0.13 }); V.tone(0.07, mf(88), 0.28, { v: 0.13 }); },
    build: (V) => {
      V.tone(0, 150, 0.16, { w: 'triangle', to: 50, v: 0.55 });
      V.noise(0, 0.08, { f: 'lowpass', fq: 600, v: 0.4 });
      for (let i = 0; i < 4; i++) V.noise(0.09 + i * 0.045, 0.03, { fq: 2500, q: 3, v: 0.25 });
    },
    demolish: (V) => {
      V.noise(0, 0.5, { f: 'lowpass', fq: 1500, fq2: 200, v: 0.5 });
      for (let i = 0; i < 5; i++) V.noise(i * 0.07 + rnd(0, 0.03), 0.06, { fq: rnd(300, 900), q: 2, v: 0.3 });
      V.tone(0, 90, 0.3, { w: 'triangle', to: 40, v: 0.35 });
    },
    rocket_launch: (V) => {
      V.noise(0, 1.5, { fq: 300, fq2: 3000, q: 0.8, v: 0.4, a: 0.4 });
      V.tone(0, 40, 1.4, { w: 'triangle', to: 75, v: 0.4, a: 0.2 });
      V.tone(0.3, 200, 1.1, { to: 1200, v: 0.04, a: 0.3 });
    },
    rocket_land: (V) => {
      V.noise(0, 0.8, { fq: 3000, fq2: 300, q: 0.8, v: 0.35, a: 0.1 });
      V.tone(0.75, 140, 0.35, { w: 'sine', to: 40, v: 0.6 });
      V.noise(0.75, 0.25, { f: 'lowpass', fq: 500, v: 0.5 });
    },
    refine: (V) => {
      for (let i = 0; i < 6; i++) { const f = rnd(200, 450); V.tone(i * 0.07, f, 0.06, { w: 'sine', to: f * 2.2, v: 0.25 }); }
    },
    clone: (V) => {
      V.tone(0, 400, 0.6, { w: 'sine', to: 800, v: 0.15, vib: [12, 40] });
      V.tone(0, 600, 0.6, { w: 'triangle', to: 300, v: 0.08, vib: [7, 30] });
    },
    clone_done: (V) => {
      [72, 76, 79].forEach((n, i) => {
        const d = i === 2 ? 0.4 : 0.1;
        V.tone(i * 0.1, mf(n), d, { v: 0.1 }); V.tone(i * 0.1, mf(n - 12), d, { w: 'triangle', v: 0.15 });
      });
    },
    day_start: (V) => {
      [84, 88, 91, 96].forEach((n, i) => V.tone(i * 0.06, mf(n), 0.1, { w: 'triangle', v: 0.12 }));
      V.tone(0.3, 700, 0.08, { to: 1100, v: 0.08 });
      V.tone(0.41, 900, 0.08, { to: 1300, v: 0.08 });
      V.tone(0.52, 1000, 0.45, { pts: [[0, 1000], [0.1, 1500], [0.45, 1100]], vib: [9, 25], v: 0.08 });
    },
    night_start: (V) => {
      [64, 60, 57].forEach((n, i) => V.tone(i * 0.22, mf(n), 0.25, { w: 'triangle', v: 0.3 }));
      V.tone(0.66, mf(51), 0.7, { w: 'sine', v: 0.3, vib: [6, 8] });
      V.tone(0.66, mf(63), 0.7, { w: 'triangle', v: 0.06, vib: [5, 10] });
    },
    shoot_sprinkler: (V) => { V.noise(0, 0.15, { fq: 2500, fq2: 1200, q: 2, v: 0.3 }); V.tone(0, 900, 0.06, { w: 'sine', to: 1500, v: 0.1 }); },
    shoot_scarecrow: (V) => { V.tone(0, 1800, 0.1, { to: 300, v: 0.08 }); V.tone(0, 2400, 0.08, { w: 'sawtooth', to: 600, v: 0.04 }); },
    shoot_tractor: (V) => { V.tone(0, 160, 0.25, { w: 'triangle', to: 40, v: 0.6 }); V.noise(0, 0.2, { f: 'lowpass', fq: 1200, fq2: 200, v: 0.5 }); },
    hit: (V) => V.tone(0, 1000, 0.03, { to: 600, v: 0.07 }),
    enemy_die: (V) => { V.tone(0, 1400, 0.25, { to: 200, v: 0.1 }); V.tone(0.02, 1800, 0.2, { w: 'triangle', to: 300, v: 0.08 }); },
    boss_appear: (V) => {
      const pts = [[0, 500], [0.3, 900], [0.6, 500], [0.9, 900], [1.2, 500]];
      V.tone(0, 0, 1.25, { w: 'sawtooth', pts, v: 0.1, lp: 2500, a: 0.02 });
      V.tone(0, 0, 1.25, { pts: pts.map(([t, f]) => [t, f / 2]), v: 0.05, a: 0.02 });
    },
    boss_die: (V) => {
      V.noise(0, 1.2, { f: 'lowpass', fq: 3000, fq2: 100, v: 0.6 });
      V.tone(0, 200, 1, { w: 'triangle', to: 30, v: 0.55 });
      [72, 76, 79, 84].forEach((n, i) => V.tone(1 + i * 0.08, mf(n), i === 3 ? 0.4 : 0.09, { v: 0.1 }));
    },
    house_hit: (V) => { V.tone(0, 110, 0.2, { w: 'triangle', to: 45, v: 0.5 }); V.noise(0, 0.15, { fq: 800, q: 1.5, v: 0.45 }); },
    eat: (V) => {
      for (let i = 0; i < 3; i++) { V.noise(i * 0.11, 0.06, { fq: 1200, q: 3, v: 0.35 }); V.tone(i * 0.11, 300, 0.05, { to: 200, v: 0.06 }); }
    },
    power_out: (V) => { V.tone(0, 900, 0.9, { w: 'sawtooth', to: 60, v: 0.1 }); V.tone(0, 450, 0.9, { to: 30, v: 0.05 }); },
    reward: (V) => {
      [72, 76, 79, 84, 88, 91].forEach((n, i) => { V.tone(i * 0.06, mf(n), 0.14, { w: 'triangle', v: 0.14 }); V.tone(i * 0.06, mf(n), 0.08, { v: 0.04 }); });
      V.noise(0.3, 0.3, { f: 'highpass', fq: 7000, v: 0.06 });
    },
    gameover: (V) => { // わっわっわっわ〜ん
      [64, 63, 62].forEach((n, i) => V.tone(i * 0.42, mf(n), 0.38, { w: 'sawtooth', v: 0.16, lp: 400, lp2: 1800 }));
      V.tone(1.26, mf(61), 1.2, { w: 'sawtooth', v: 0.16, lp: 400, lp2: 1600, vib: [5, 6] });
    },
    talk: (V) => V.tone(0, 750, 0.03, { to: 650, v: 0.035 }),
    punch: (V) => {
      V.tone(0, 250, 0.1, { w: 'triangle', to: 80, v: 0.5 });
      V.noise(0, 0.05, { f: 'lowpass', fq: 2000, v: 0.4 });
      V.tone(0.02, 700, 0.07, { w: 'sine', to: 500, v: 0.15 });
    },
    menu_open: (V) => { V.noise(0, 0.15, { fq: 600, fq2: 2500, q: 1.5, v: 0.18, a: 0.05 }); V.tone(0, 400, 0.12, { w: 'sine', to: 800, v: 0.07 }); },
    menu_close: (V) => { V.noise(0, 0.15, { fq: 2500, fq2: 600, q: 1.5, v: 0.18, a: 0.02 }); V.tone(0, 800, 0.12, { w: 'sine', to: 400, v: 0.07 }); },
  };

  // ---- BGM: 16分ステップのシーケンサ ----
  // chords: 1小節1コード / lead: 数字=コード構成音の段(0=根音,1=3度,2=5度,3=1oct上…) / bass: r根音 t3度 f5度 o1oct上
  // k,s,h: キック・スネア・ハット / c: コード刻み
  const TRACKS = {
    title: {
      bpm: 110, swing: 0, chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'],
      lead: ['3.4.5.3.4...2...', '5.4.3.4.5.5.5...', '3.3.4.5.6.5.4.3.', '4.3.2.1.2...3...'],
      lw: 'square', ll: 1.6, lv: 0.06, bass: ['r.o.r.o.r.o.f.o.'], bw: 'triangle', bv: 0.22,
      k: 'k...k...k...k...', s: '....s.......s...', h: '..h...h...h...h.', c: '..c...c...c...c.', dv: 1,
    },
    day: {
      bpm: 100, swing: 0.18, chords: ['C', 'F', 'C', 'G', 'C', 'F', 'G', 'C'],
      lead: ['3..4..5.3.......', '5.4.3...4.3.2...', '3..4..5.6.5.4...', '2.3.4.2.3.......'],
      lw: 'triangle', ll: 1.2, lv: 0.13, bass: ['r...f...o...f...'], bw: 'triangle', bv: 0.22,
      k: 'k.......k.......', s: '....s.......s...', h: '..h...h...h...h.', c: '....c.......c...', dv: 0.6,
    },
    night: {
      bpm: 128, swing: 0, chords: ['Am', 'Am', 'F', 'G', 'Am', 'Dm', 'E', 'Am'],
      lead: ['3.3.4.3.5...4.3.', '3...2...3.4.5...', '5.5.4.4.3.3.2...', '3.4.5.6.5.4.3...'],
      lw: 'square', ll: 1, lv: 0.05, bass: ['r.r.r.r.o.r.r.r.', 'r.r.r.r.o.r.f.o.'], bw: 'square', bv: 0.07,
      k: 'k...k...k...k...', s: '....s.......s..s', h: 'h.h.h.h.h.h.h.h.', c: '', dv: 0.9,
    },
    boss: {
      bpm: 150, swing: 0, chords: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Gm', 'A', 'A'],
      lead: ['3.5.3.6.3.5.4.2.', '6.5.4.3.4.5.6...', '3.3.6.3.5.5.4.4.', '7.6.5.4.3.4.5.6.'],
      lw: 'square', ll: 1, lv: 0.05, bass: ['rorororororofofo'], bw: 'sawtooth', bv: 0.05,
      k: 'k..k..k.k..k..k.', s: '....s.......s.ss', h: 'hhhhhhhhhhhhhhhh', c: '', dv: 1,
    },
    over: {
      bpm: 70, swing: 0, chords: ['Am', 'F', 'Dm', 'E'],
      lead: ['4.......3...2...', '3.......2...1...', '3...2...1.......', '2...1...0.......'],
      lw: 'triangle', ll: 3.5, lv: 0.12, bass: ['r.......f.......'], bw: 'triangle', bv: 0.2,
      k: '', s: '', h: '', c: 'c.......c.......', cl: 7, dv: 0,
    },
  };
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function chord(name) {
    let pc = PC[name[0]], i = 1;
    if (name[1] === 'b') { pc--; i++; } else if (name[1] === '#') { pc++; i++; }
    return { pc: (pc + 12) % 12, iv: name[i] === 'm' ? [0, 3, 7] : [0, 4, 7] };
  }
  for (const k in TRACKS) TRACKS[k].ch = TRACKS[k].chords.map(chord);
  const BASS = { r: 0, t: -1, f: 7, o: 12 };

  let tempoMul = 1, players = [], timer = null, want = null, playing = null;

  function stepDur(d, i) { // スウィングは偶数ステップを長く
    const base = 60 / (d.bpm * tempoMul) / 4;
    return d.swing ? base * (i % 2 ? 1 - d.swing : 1 + d.swing) : base;
  }
  function playStep(P, i, t) {
    const d = P.def, s = i % 16, bar = Math.floor(i / 16) % d.ch.length, c = d.ch[bar];
    const sd = 60 / (d.bpm * tempoMul) / 4, V = mkVoice(P.g, t, 1), pick = (a) => a[bar % a.length];
    const ln = pick(d.lead)[s];
    if (ln >= '0' && ln <= '9') {
      const k = +ln, n = 60 + c.pc + c.iv[k % 3] + 12 * Math.floor(k / 3);
      V.tone(0, mf(n > 84 ? n - 12 : n), sd * d.ll, { w: d.lw, v: d.lv });
    }
    const bn = pick(d.bass)[s];
    if (BASS[bn] != null) {
      const off = bn === 't' ? c.iv[1] : BASS[bn];
      V.tone(0, mf(36 + c.pc + off), sd * 1.7, { w: d.bw, v: d.bv, lp: d.bw === 'triangle' ? 0 : 900 });
    }
    if (d.c && d.c[s] === 'c') c.iv.forEach((iv) => V.tone(0, mf(60 + c.pc + iv), sd * (d.cl || 1.2), { w: 'triangle', v: 0.035 }));
    const dv = d.dv;
    if (d.k && d.k[s] === 'k') V.tone(0, 150, 0.14, { w: 'sine', to: 40, v: 0.5 * dv });
    if (d.s && d.s[s] === 's') { V.noise(0, 0.12, { fq: 1800, q: 0.8, v: 0.22 * dv }); V.tone(0, 220, 0.06, { w: 'triangle', to: 150, v: 0.12 * dv }); }
    if (d.h && d.h[s] === 'h') V.noise(0, 0.03, { f: 'highpass', fq: 7000, v: 0.1 * dv });
  }
  function tick() {
    try {
      const now = ctx.currentTime;
      players = players.filter((P) => {
        if (P.stopAt && now > P.stopAt) { try { P.g.disconnect(); } catch (e) { /* 無視 */ } return false; }
        return true;
      });
      for (const P of players) {
        if (P.next < now - 0.2) P.next = now + 0.05; // タブ復帰などで遅れたら合わせ直す
        while (P.next < now + 0.1 && (!P.stopAt || P.next < P.stopAt)) {
          playStep(P, P.step, P.next);
          P.next += stepDur(P.def, P.step); P.step++;
        }
      }
      if (!players.length) { clearInterval(timer); timer = null; }
    } catch (e) { /* 鳴らせなくてもゲームは止めない */ }
  }
  function applyMusic() {
    if (!running() || want === playing) return;
    const now = ctx.currentTime;
    for (const P of players) if (!P.stopAt) { // 旧曲をフェードアウト
      P.g.gain.cancelScheduledValues(now);
      P.g.gain.setValueAtTime(P.g.gain.value, now);
      P.g.gain.linearRampToValueAtTime(0, now + FADE);
      P.stopAt = now + FADE + 0.05;
    }
    playing = want;
    if (want) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + FADE);
      g.connect(bgmBus);
      players.push({ def: TRACKS[want], g, step: 0, next: now + 0.05, stopAt: 0 });
    }
    if (!timer && players.length) timer = setInterval(tick, 25);
    tick();
  }
  function setGain(node, v) { try { node.gain.setTargetAtTime(v, ctx.currentTime, 0.03); } catch (e) { /* 無視 */ } }

  const api = {
    unlock() {
      try {
        if (!AC) return;
        if (!ctx) build();
        if (ctx.state === 'suspended') {
          const p = ctx.resume();
          if (p && p.then) p.then(applyMusic, () => {});
        }
        applyMusic();
      } catch (e) { /* 無視 */ }
    },
    play(name, opts) {
      try {
        if (!running()) return;
        const fn = SFX[name]; if (!fn) return;
        const ms = nowMs();
        if (ms - (lastPlay[name] || -1e9) < MIN_GAP_MS) return;
        const ct = ctx.currentTime;
        voices = voices.filter((e) => e > ct);
        if (voices.length >= MAX_VOICES) return;
        lastPlay[name] = ms;
        const o = opts || {};
        let st = Number(o.pitch) || 0;
        if (JITTER.has(name)) st += rnd(-1, 1);
        const out = ctx.createGain();
        out.gain.value = o.vol == null ? 1 : clamp(o.vol, 0, 1);
        let tail = out;
        if (o.pan && ctx.createStereoPanner) {
          tail = ctx.createStereoPanner(); tail.pan.value = clamp(o.pan, -1, 1); out.connect(tail);
        }
        tail.connect(sfxBus);
        const V = mkVoice(out, ct + 0.005, Math.pow(2, st / 12));
        fn(V);
        V.onDone = () => { try { tail.disconnect(); out.disconnect(); } catch (e) { /* 無視 */ } };
        voices.push(V.end);
      } catch (e) { /* 無視 */ }
    },
    music(track) {
      try {
        const t = track && TRACKS[track] ? track : null;
        if (t === want) return;
        want = t;
        applyMusic();
      } catch (e) { /* 無視 */ }
    },
    setMuted(b) {
      cfg.muted = !!b; save();
      if (ctx) setGain(master, cfg.muted ? 0 : 0.9);
    },
    get muted() { return cfg.muted; },
    setVolume(kind, v) {
      if (kind !== 'bgm' && kind !== 'sfx') return;
      cfg[kind] = clamp(v, 0, 1); save();
      if (ctx) setGain(kind === 'bgm' ? bgmBus : sfxBus, cfg[kind]);
    },
    getVolume(kind) { return kind === 'bgm' || kind === 'sfx' ? cfg[kind] : 0; },
    speed(mult) { // 夜の早送り: テンポは控えめに上げる(最大1.25倍)
      const m = Number(mult) || 1;
      tempoMul = Math.min(1.25, Math.max(1, 1 + (m - 1) * 0.08));
    },
    // テスト・デバッグ用
    sfxNames: Object.keys(SFX),
    trackNames: Object.keys(TRACKS),
    get state() { return ctx ? ctx.state : 'none'; },
    get current() { return want; },
  };
  SF.audio = api;

  // 保険: 最初のユーザー操作で自動 unlock
  if (AC && typeof document !== 'undefined' && document.addEventListener) {
    const u = () => api.unlock();
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, u, { capture: true, passive: true }));
  }
})();
