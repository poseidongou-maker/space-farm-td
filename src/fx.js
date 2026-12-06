// 演出(パーティクル・画面の揺れ・バナー・昼夜の移り変わり・効果音のきっかけ)。
// ゲームのロジック(game.js)が G.emit で出すイベントを受け取って、見た目と音だけを足す。数値には一切さわらない。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game;
  const T = C.TILE;
  const FX = (SF.fx = { parts: [], banners: [], shakeT: 0, shakeMag: 0, night: 0, slowT: 0, flashT: 0, flashCol: '255,255,255', redT: 0, ambT: 0 });
  const px = (x) => x * T, py = (y) => C.TOP + y * T + 7;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const snd = (name, o) => { if (SF.audio) SF.audio.play(name, o); };
  const laters = []; // 少し後でやる演出(setTimeout を使わず、ゲームの時間で進める)
  const later = (t, fn) => laters.push({ t, fn });

  // ---------- パーティクル ----------
  // kind: sq(四角) / star(十字のきらめき) / ring(広がる輪) / smoke(ふくらむ煙) / sprite(スプライトの1コマ) / text / coin(HUD へ飛ぶ)
  function add(p) { FX.parts.push(Object.assign({ t: 0, life: 0.6, vx: 0, vy: 0, g: 0, drag: 0, size: 1, col: '#fff', kind: 'sq' }, p)); }
  FX.add = add;
  function burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + rand(-o.spread, o.spread) : rand(0, Math.PI * 2), sp = rand(o.speed * 0.4, o.speed);
      add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), g: o.g || 0, drag: o.drag || 2, life: rand(o.life * 0.6, o.life),
        size: o.size || 1, col: Array.isArray(o.col) ? pick(o.col) : o.col, kind: o.kind || 'sq' });
    }
  }
  FX.burst = burst;
  function ring(x, y, r, col, life) { add({ x, y, kind: 'ring', r, col, life: life || 0.35 }); }
  function shake(mag, t) { FX.shakeMag = Math.max(FX.shakeMag, mag); FX.shakeT = Math.max(FX.shakeT, t || 0.25); }
  FX.shake = shake;
  function banner(text, sub, col, life) { FX.banners.push({ text, sub: sub || '', col: col || '#ffd27a', t: 0, life: life || 2.2 }); }
  FX.banner = banner;
  // お金が HUD へ飛んでいく(HUD の「お金」の位置は game-ui が FX.hudMoney に入れる)
  function coins(x, y, n) { for (let i = 0; i < Math.min(n, 8); i++) add({ x, y, kind: 'coin', vx: rand(-30, 30), vy: rand(-60, -30), g: 120, life: 0.9 + i * 0.04, delay: i * 0.03 }); }

  const ENEMY_COL = { bug: ['#7cd04a', '#b6ff6a', '#3e7a2a'], beetle: ['#5a6aa8', '#9aa8ff', '#2a3058'], crow: ['#463a66', '#8a70c0', '#ff6080'], queen: ['#c0ff40', '#ffe060', '#ff60a0', '#ffffff'] };
  const CROP_COL = { turnip: ['#efe6ff', '#b080ff'], corn: ['#f0d040', '#80c040'], tomato: ['#ff5060', '#60c040'], melon: ['#80ffd0', '#c0fff0'] };

  // ---------- イベント → 演出と音 ----------
  const on = (ev, fn) => G.on(ev, fn);
  on('till', ({ x, y }) => { burst(px(x + 0.5), py(y + 0.5) - 2, 10, { speed: 50, up: 30, g: 200, life: 0.5, col: ['#7a4f38', '#a0704c', '#5a3a2c'], size: 2 }); snd('till'); });
  on('fert', ({ x, y }) => { burst(px(x + 0.5), py(y + 0.5) - 4, 12, { speed: 25, up: 25, g: -20, life: 0.9, col: ['#d9a7ff', '#fff', '#b080ff'], kind: 'star' }); snd('fert'); });
  on('plant', ({ x, y, c }) => { c.popT = 0.35; burst(px(x + 0.5), py(y + 0.5) - 2, 6, { speed: 30, up: 20, g: 150, life: 0.4, col: ['#6ad040', '#5a3a22'], size: 1 }); snd('plant'); });
  on('grow', ({ c }) => { c.popT = 0.45; c.popDelay = Math.random() * 0.6; });
  on('harvest', ({ x, y, crop, ripe }) => {
    const X = px(x + 0.5), Y = py(y + 0.5);
    add({ x: X, y: Y - 6, kind: 'sprite', ref: crop + '.grown', vx: rand(-10, 10), vy: -70, g: 160, life: 0.75, spin: rand(-6, 6) });
    burst(X, Y - 6, ripe ? 16 : 8, { speed: 45, up: 20, g: 60, life: 0.6, col: CROP_COL[crop] || '#fff', kind: 'star' });
    if (ripe) add({ x: X, y: Y - 18, kind: 'text', text: 'タネ!', col: '#b6ff6a', vy: -18, life: 0.9 });
    snd('harvest');
  });
  on('build', ({ x, y, b }) => { b.popT = 0.5; FX.pendingDust = FX.pendingDust || []; FX.pendingDust.push({ x: px(x + 0.5), y: py(y + 0.5), t: 0.22 }); snd('build'); });
  on('demolish', ({ x, y, b }) => {
    burst(px(x + 0.5), py(y + 0.5) - 6, 18, { speed: 60, up: 40, g: 220, life: 0.6, col: ['#9a8a9a', '#5a4a5a', '#d0c0a0'], size: 2 });
    for (let i = 0; i < 5; i++) add({ x: px(x + 0.5) + rand(-6, 6), y: py(y + 0.5) - rand(2, 10), kind: 'smoke', vy: -12, life: 0.9, r: rand(2, 4), col: '#c8b8c8' });
    shake(1.5, 0.15); snd('demolish');
  });
  on('buy', () => snd('coin'));
  on('error', () => { snd('error'); FX.errT = 0.3; });
  on('launch', () => { FX.launchT = 1.6; shake(2, 0.9); snd('rocket_launch'); });
  on('land', ({ sum }) => {
    FX.landT = 1.0; snd('rocket_land');
    const X = px(C.rocketPad.x + 0.5), Y = py(C.rocketPad.y + 1.5);
    later(0.9, () => { coins(X, Y - 20, Math.ceil(sum / 40)); add({ x: X, y: Y - 34, kind: 'text', text: '+' + sum + 'C', col: '#9fffa0', vy: -14, life: 1.6, big: true }); snd('coin'); });
  });
  on('refine', ({ b }) => { for (let i = 0; i < 6; i++) add({ x: px(b.x + 0.5) + rand(-3, 3), y: py(b.y + 0.5) - 12, kind: 'smoke', vy: -16, vx: rand(-4, 4), life: 1.1, r: rand(2, 3), col: '#a08070', delay: i * 0.12 }); snd('refine'); });
  on('clone', () => { snd('clone'); FX.cloneT = 1.2; });
  on('cloneDone', ({ r }) => { r.popT = 0.6; burst(px(r.x), py(r.y) - 6, 20, { speed: 50, life: 0.8, col: ['#80f0ff', '#fff', '#ffd27a'], kind: 'star' }); snd('clone_done'); });
  on('dayStart', ({ day, first }) => {
    if (!first || day === 1) banner(day + '日目の朝', G.isBossDay() ? '今夜は女王イナゴが来るかも…' : pick(['今日も畑をたがやそう', 'いい天気メモ', '宇宙日和']), '#ffd27a', 2.0);
    snd('day_start');
  });
  on('nightStart', ({ boss, day }) => { banner('夜がくる', boss ? '女王イナゴの気配…!' : day + '日目の夜', boss ? '#ff6080' : '#a0b0ff', 2.0); snd('night_start'); });
  on('bossSpawn', () => { banner('WARNING!!', '女王イナゴ 出現', '#ff4060', 2.6); FX.warnT = 2.6; shake(3, 0.8); snd('boss_appear'); });
  on('shoot', ({ b, shot }) => {
    b.recoilT = 0.18;
    const X = px(b.x + 0.5), Y = py(b.y + 0.5) - 8;
    if (b.type === 'sprinkler') { burst(X, Y, 4, { angle: b.aim, spread: 0.4, speed: 40, life: 0.25, col: ['#a0e0ff', '#ffffff'] }); snd('shoot_sprinkler'); }
    else if (b.type === 'tractor') { for (let i = 0; i < 3; i++) add({ x: X, y: Y, kind: 'smoke', vx: Math.cos(b.aim) * 15 + rand(-5, 5), vy: -8, life: 0.7, r: 2, col: '#8a7a8a' }); shake(0.8, 0.08); snd('shoot_tractor'); }
    else if (b.type === 'scarecrow') { ring(X, Y + 4, (C.buildings.scarecrow.range + G.relics.range + 0.5) * T, '#ffd070', 0.5); snd('shoot_scarecrow'); }
    shot.trail = [];
  });
  on('impact', ({ b, x, y, d }) => {
    const X = px(x), Y = py(y) - 6;
    if (b.type === 'sprinkler') burst(X, Y, 7, { speed: 40, up: 20, g: 160, life: 0.35, col: ['#80c0ff', '#e0f4ff'] });
    if (b.type === 'tractor') {
      ring(X, Y, (d.splash + 0.3) * T, '#ffb060', 0.3);
      burst(X, Y, 16, { speed: 70, up: 20, g: 120, life: 0.5, col: ['#ffb060', '#ff6040', '#ffe080'], kind: 'star' });
      for (let i = 0; i < 4; i++) add({ x: X + rand(-4, 4), y: Y + rand(-3, 3), kind: 'smoke', vy: -10, life: 0.8, r: rand(3, 5), col: '#6a5a6a' });
      shake(2, 0.2); FX.flash('255,190,120', 0.08);
    }
  });
  on('hit', ({ e, dmg, src }) => {
    e.flashT = 0.1; if (dmg) snd('hit', { vol: 0.5 });
    if (src) { const a = Math.atan2(e.y - (src.y + 0.5), e.x - (src.x + 0.5)); e.kx = Math.cos(a) * 2.5; e.ky = Math.sin(a) * 1.5; }
  });
  on('kill', ({ e }) => {
    const X = px(e.x), Y = py(e.y) - 6, big = e.kind === 'queen';
    burst(X, Y, big ? 50 : 14, { speed: big ? 110 : 60, up: 30, g: 140, life: big ? 1.1 : 0.6, col: ENEMY_COL[e.kind] || '#fff', size: big ? 2 : 1 });
    burst(X, Y, big ? 14 : 5, { speed: 30, up: 10, life: 0.8, col: '#ffffa0', kind: 'star' });
    ring(X, Y, big ? 30 : 10, '#ffffff', 0.3);
    coins(X, Y, big ? 8 : 1);
    if (!big) add({ x: X, y: Y - 8, kind: 'text', text: pick(['ポン!', 'ぷしゅ', 'キュー', 'ペチッ']), col: '#ffffff', vy: -20, life: 0.6 });
    snd(big ? 'boss_die' : 'enemy_die');
  });
  on('bossKill', () => { FX.slowT = 1.0; shake(4, 0.8); FX.flash('255,255,255', 0.25); banner('女王イナゴ 撃破!', 'シーズンクリア', '#ffe060', 2.6); });
  on('fertDrop', ({ x, y }) => add({ x: px(x), y: py(y) - 10, kind: 'sprite', ref: 'fx.coin', vy: -40, g: 90, life: 0.8 }));
  on('eat', ({ c }) => { burst(px(c.x + 0.5), py(c.y + 0.5) - 4, 10, { speed: 35, up: 30, g: 150, life: 0.5, col: CROP_COL[c.crop] || '#fff' }); add({ x: px(c.x + 0.5), y: py(c.y + 0.5) - 14, kind: 'text', text: 'もぐもぐ', col: '#ff9a9a', vy: -15, life: 0.8 }); snd('eat'); });
  on('houseHit', ({ dmg }) => { shake(Math.min(4, 1.5 + dmg * 0.3), 0.35); FX.redT = 0.4; burst(px(C.house.x + 1), py(C.house.y + 0.5) - 8, 12, { speed: 60, up: 30, g: 200, life: 0.6, col: ['#d08860', '#7a4f38', '#ffd0a0'], size: 2 }); snd('house_hit'); });
  on('punch', ({ e }) => { burst(px(e.x), py(e.y) - 6, 6, { speed: 40, life: 0.3, col: ['#fff', '#ffe080'], kind: 'star' }); snd('punch'); });
  on('powerOut', ({ b }) => { burst(px(b.x + 0.5), py(b.y + 0.5) - 10, 10, { speed: 40, up: 10, g: 80, life: 0.5, col: ['#ffff80', '#80c0ff'], kind: 'star' }); add({ x: px(b.x + 0.5), y: py(b.y + 0.5) - 18, kind: 'text', text: 'ブツッ', col: '#ffff80', vy: -12, life: 0.9 }); snd('power_out'); });
  on('reward', () => snd('reward'));
  on('rewardOpen', () => snd('reward'));
  on('gameOver', () => { shake(3, 0.6); snd('gameover'); });
  let lastTalk = 0;
  on('talk', () => { const now = performance.now(); if (now - lastTalk > 120) { lastTalk = now; snd('talk', { vol: 0.6 }); } });
  on('newRun', () => { FX.parts = []; FX.banners = []; });

  FX.flash = (rgb, t) => { FX.flashCol = rgb; FX.flashT = Math.max(FX.flashT, t); FX.flashMax = Math.max(FX.flashT, t); };
  FX.timeScale = () => (FX.slowT > 0 ? 0.3 : 1);

  // ---------- 毎フレーム ----------
  FX.update = function (dt) {
    for (let i = laters.length - 1; i >= 0; i--) if ((laters[i].t -= dt) <= 0) laters.splice(i, 1)[0].fn();
    FX.slowT = Math.max(0, FX.slowT - dt);
    const target = G.phase === 'night' || G.phase === 'reward' ? 1 : 0;
    FX.night += (target - FX.night) * Math.min(1, dt * 1.6);
    if (FX.shakeT > 0) { FX.shakeT -= dt; if (FX.shakeT <= 0) FX.shakeMag = 0; }
    for (const k of ['flashT', 'redT', 'launchT', 'landT', 'warnT', 'errT', 'cloneT']) if (FX[k] > 0) FX[k] = Math.max(0, FX[k] - dt);
    // 建設の着地で砂ぼこり
    if (FX.pendingDust) FX.pendingDust = FX.pendingDust.filter((d) => {
      d.t -= dt; if (d.t > 0) return true;
      for (let i = 0; i < 8; i++) add({ x: d.x + rand(-7, 7), y: d.y - 1, kind: 'smoke', vx: rand(-14, 14), vy: rand(-6, -2), life: 0.6, r: rand(1.5, 3), col: '#c0a090' });
      shake(1, 0.1); return false;
    });
    // ロケットの噴射
    if (FX.launchT > 0) {
      const X = px(C.rocketPad.x + 0.5), base = py(C.rocketPad.y + 1.5), k = 1.6 - FX.launchT, rise = Math.max(0, k - 0.3) * k * 60;
      for (let i = 0; i < 3; i++) add({ x: X + rand(-2, 2), y: base - rise, vx: rand(-8, 8), vy: rand(30, 60), life: 0.35, col: pick(['#ffe080', '#ff9040', '#ff5030']), size: 2 });
      if (Math.random() < 0.5) add({ x: X + rand(-5, 5), y: base, kind: 'smoke', vx: rand(-25, 25), vy: -4, life: 1.2, r: rand(2, 4), col: '#d8c8d8' });
    }
    if (FX.landT > 0 && FX.landT < 0.5 && Math.random() < 0.6) add({ x: px(C.rocketPad.x + 0.5) + rand(-6, 6), y: py(C.rocketPad.y + 1.5), kind: 'smoke', vx: rand(-30, 30), vy: -3, life: 0.8, r: rand(2, 4), col: '#d8c8d8' });
    if (FX.cloneT > 0 && Math.random() < 0.5) add({ x: px(C.cloner.x + 0.5) + rand(-5, 5), y: py(C.cloner.y + 0.5) - rand(0, 12), kind: 'star', vy: -20, life: 0.5, col: pick(['#c070e0', '#80f0ff']) });
    // 環境: 昼は花粉、夜はホタル
    FX.ambT -= dt;
    if (FX.ambT <= 0 && G.phase !== 'title') {
      FX.ambT = 0.18;
      if (FX.night < 0.5) add({ x: rand(0, C.W), y: rand(C.TOP, C.H), kind: 'sq', vx: rand(4, 10), vy: rand(-3, 1), life: 4, col: pick(['#ffe8c0', '#ffd0e0']), amb: true, a: 0.5 });
      else { const cs = G.crops(); if (cs.length && Math.random() < 0.6) { const c = pick(cs); add({ x: px(c.x + 0.5) + rand(-8, 8), y: py(c.y) + rand(-4, 4), kind: 'firefly', vx: rand(-4, 4), vy: rand(-4, 2), life: 3, col: '#d0ff80', amb: true, ph: rand(0, 6) }); } }
    }
    // 弾の軌跡
    for (const sh of G.shots || []) if (sh.trail) { sh.trail.push(shotPos(sh)); if (sh.trail.length > 6) sh.trail.shift(); }
    for (const p of FX.parts) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt;
      if (p.kind === 'coin') {
        // 少し跳ねてから HUD の「お金」へ吸い込まれる
        if (p.t < 0.35) { p.vy += 120 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
        else { const hx = FX.hudMoney ? FX.hudMoney[0] : 120, hy = FX.hudMoney ? FX.hudMoney[1] : 4, k = Math.min(1, dt * 7); p.x += (hx - p.x) * k; p.y += (hy - p.y) * k; if (Math.hypot(hx - p.x, hy - p.y) < 4) { p.t = p.life; FX.moneyBump = 0.25; snd('coin', { vol: 0.25 }); } }
        continue;
      }
      p.vy += p.g * dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    FX.parts = FX.parts.filter((p) => p.t < p.life);
    if (FX.parts.length > 900) FX.parts.splice(0, FX.parts.length - 900);
    for (const b of FX.banners) b.t += dt;
    FX.banners = FX.banners.filter((b) => b.t < b.life);
    if (FX.moneyBump > 0) FX.moneyBump -= dt;
  };
  function shotPos(sh) {
    const k = Math.min(1, sh.t / (sh.dur || 1));
    return [px(sh.x0 + (sh.x1 - sh.x0) * k), py(sh.y0 + (sh.y1 - sh.y0) * k) - 8 - Math.sin(k * Math.PI) * (sh.arc || 0) + k * 2];
  }
  FX.shotPos = shotPos;

  FX.offset = function () {
    if (FX.shakeT <= 0) return [0, 0];
    const m = FX.shakeMag * Math.min(1, FX.shakeT * 4);
    return [Math.round(rand(-m, m)), Math.round(rand(-m, m))];
  };

  // エンティティの伸び縮み・点滅など(game-ui の描画が使う)。戻り値 { sx, sy, dx, dy, rot, flash, alpha }
  FX.pose = function (kind, o, dt, clock) {
    const p = { sx: 1, sy: 1, dx: 0, dy: 0, rot: 0, flash: 0, alpha: 1 };
    if (o.popDelay > 0) { o.popDelay -= dt; }
    else if (o.popT > 0) {
      o.popT = Math.max(0, o.popT - dt);
      const k = o.popT;
      if (kind === 'building') { // 上から落ちてきて弾む
        const t = 0.5 - k; p.dy = t < 0.22 ? -(1 - t / 0.22) * 26 : 0;
        if (t >= 0.22) { const s = Math.sin((t - 0.22) / 0.28 * Math.PI) * 0.25; p.sx = 1 + s; p.sy = 1 - s; }
      } else { const s = Math.sin(k * 14) * k * 1.4; p.sx = 1 - s * 0.6; p.sy = 1 + s; }
    }
    if (kind === 'enemy') {
      if (o.flashT > 0) { o.flashT -= dt; p.flash = 1; }
      if (o.kx || o.ky) { p.dx = o.kx; p.dy += o.ky; o.kx *= Math.max(0, 1 - dt * 12); o.ky *= Math.max(0, 1 - dt * 12); if (Math.abs(o.kx) + Math.abs(o.ky) < 0.1) o.kx = o.ky = 0; }
      if (o.fsm.state === 'walk') { const w = Math.sin(clock * (o.d.fly ? 14 : 11) + o.x * 3); p.sy *= 1 + w * 0.06; p.sx *= 1 - w * 0.04; if (o.d.fly) p.dy -= 4 + Math.sin(clock * 5 + o.y) * 2; }
      if (o.fsm.state === 'eat') { const w = Math.abs(Math.sin(clock * 16)); p.sy *= 1 - w * 0.12; p.sx *= 1 + w * 0.08; }
      if (o.fsm.state === 'die') { p.rot = o.fsm.t * 8 * (o.flip ? -1 : 1); p.dy -= Math.sin(Math.min(1, o.fsm.t * 2) * Math.PI) * 8; }
      if (!o.bornT) o.bornT = clock;
      const age = clock - o.bornT; if (age < 0.3) { p.alpha = age / 0.3; p.sy *= 0.6 + age / 0.3 * 0.4; }
    }
    if (kind === 'trap' && o.recoilT > 0) { o.recoilT -= dt; const k = o.recoilT / 0.18; p.sy *= 1 - k * 0.22; p.sx *= 1 + k * 0.18; }
    if (kind === 'trap' && o.fsm && o.fsm.state === 'armed') { p.sy *= 1 + Math.sin(clock * 3 + o.x) * 0.03; }
    if (kind === 'crop' && o.fsm.state !== 'seed') p.rot += Math.sin(clock * 1.7 + o.x * 0.9 + o.y * 0.4) * 0.06;
    if (kind === 'robot') {
      const st = o.fsm.state;
      if (st === 'walk') { const w = Math.abs(Math.sin(clock * 16)); p.dy -= w * 2; p.sy *= 1 + w * 0.05; if (Math.random() < 0.15) add({ x: px(o.x) + rand(-2, 2), y: py(o.y), kind: 'smoke', vx: rand(-8, 8), vy: -4, life: 0.4, r: 1.2, col: '#d0b8a8' }); }
      if (st === 'work') { const w = Math.sin(o.fsm.t * 30); p.sy *= 1 - w * 0.12; p.sx *= 1 + w * 0.1; }
      if (st === 'idle') p.sy *= 1 + Math.sin(clock * 3 + o.x) * 0.03;
      if (st === 'punch') p.sx *= 1.15;
    }
    if (kind === 'house' && G.houseHitT > 0) { p.dx = Math.round(rand(-1.5, 1.5)); p.sx = 1.05; p.sy = 0.95; }
    if (kind === 'guide') {
      const st = o.fsm.state;
      if (st === 'talk') { const w = Math.abs(Math.sin(clock * 12)); p.sy *= 1 + w * 0.06; }
      if (st === 'happy') p.rot = Math.sin(o.fsm.t * 14) * 0.4;
      if (st === 'alarm') p.dx = Math.round(Math.sin(clock * 40));
    }
    return p;
  };

  // ---------- 描画(内部解像度 480x270 のキャンバス) ----------
  FX.drawShots = function (ctx) {
    for (const sh of G.shots || []) {
      const [x, y] = shotPos(sh);
      if (sh.b.type === 'sprinkler') {
        (sh.trail || []).forEach(([tx, ty], i) => { ctx.globalAlpha = (i + 1) / 8; ctx.fillStyle = '#a0e0ff'; ctx.fillRect(Math.round(tx), Math.round(ty), 1, 1); });
        ctx.globalAlpha = 1; ctx.fillStyle = '#e8f8ff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); ctx.fillStyle = '#4aa0ff'; ctx.fillRect(Math.round(x), Math.round(y) + 1, 2, 1);
      } else if (sh.b.type === 'tractor') {
        (sh.trail || []).forEach(([tx, ty], i) => { ctx.globalAlpha = (i + 1) / 10; ctx.fillStyle = '#8a7a8a'; ctx.fillRect(Math.round(tx) - 1, Math.round(ty) - 1, 2, 2); });
        ctx.globalAlpha = 1; ctx.fillStyle = '#2a2232'; ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4); ctx.fillStyle = '#ffb060'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 2, 1, 1);
        ctx.fillStyle = '#0005'; const k = Math.min(1, sh.t / sh.dur); ctx.fillRect(Math.round(px(sh.x0 + (sh.x1 - sh.x0) * k)) - 2, Math.round(py(sh.y0 + (sh.y1 - sh.y0) * k)) - 1, 4, 2);
      }
    }
    ctx.globalAlpha = 1;
  };
  FX.drawParts = function (ctx, clock) {
    for (const p of FX.parts) {
      if (p.delay > 0) continue;
      const k = p.t / p.life, a = (p.a || 1) * (p.amb ? Math.min(1, p.t * 2, (p.life - p.t) * 2) : 1 - k * k);
      ctx.globalAlpha = Math.max(0, a);
      const x = Math.round(p.x), y = Math.round(p.y);
      switch (p.kind) {
        case 'sq': ctx.fillStyle = p.col; ctx.fillRect(x, y, p.size, p.size); break;
        case 'star': ctx.fillStyle = p.col; ctx.fillRect(x, y, 1, 1); if (k < 0.6) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); } break;
        case 'ring': { ctx.strokeStyle = p.col; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.r * (0.2 + 0.8 * Math.sqrt(k))), 0, Math.PI * 2); ctx.stroke(); break; }
        case 'smoke': { ctx.fillStyle = p.col; const r = Math.round(p.r * (0.6 + k)); ctx.globalAlpha = Math.max(0, 0.6 * (1 - k)); ctx.fillRect(x - r, y - r, r * 2, r * 2); break; }
        case 'firefly': { const on = 0.5 + 0.5 * Math.sin(clock * 5 + p.ph); ctx.globalAlpha *= on; ctx.fillStyle = p.col; ctx.fillRect(x, y, 1, 1); ctx.globalAlpha *= 0.35; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); break; }
        case 'coin': { ctx.globalAlpha = 1; ctx.fillStyle = '#ffd040'; const w = Math.abs(Math.cos(p.t * 14)) * 3 + 1; ctx.fillRect(Math.round(x - w / 2), y - 2, Math.round(w), 4); ctx.fillStyle = '#fff6b0'; ctx.fillRect(x, y - 2, 1, 1); break; }
        case 'sprite': { const c = SF.frameCanvas(p.ref, 0); if (!c) break; ctx.save(); ctx.translate(x, y); ctx.rotate((p.spin || 0) * p.t); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore(); break; }
      }
    }
    ctx.globalAlpha = 1;
  };
  // 夜の暗さ・赤いフラッシュ・警告のふち
  FX.drawOverlay = function (ctx, clock) {
    if (FX.redT > 0) { ctx.fillStyle = `rgba(255,30,40,${FX.redT * 0.45})`; ctx.fillRect(0, 0, C.W, C.H); }
    if (FX.warnT > 0 && Math.floor(clock * 6) % 2) { ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, C.W - 4, C.H - 4); ctx.lineWidth = 1; }
    if (FX.flashT > 0) { ctx.fillStyle = `rgba(${FX.flashCol},${Math.min(0.7, FX.flashT * 3)})`; ctx.fillRect(0, 0, C.W, C.H); }
  };
  // 高解像度のキャンバスに文字のパーティクルとバナー
  FX.drawUi = function (u, S) {
    u.textAlign = 'center'; u.textBaseline = 'middle';
    for (const p of FX.parts) if (p.kind === 'text' && !(p.delay > 0)) {
      const k = p.t / p.life, pop = k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 1.5);
      u.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4);
      u.font = `bold ${Math.round((p.big ? 8 : 5) * S * pop)}px "Yu Gothic UI", "Meiryo", sans-serif`;
      u.lineWidth = Math.max(2, S * 1.2); u.strokeStyle = '#1a1028'; u.strokeText(p.text, p.x * S, p.y * S); u.fillStyle = p.col; u.fillText(p.text, p.x * S, p.y * S);
    }
    u.globalAlpha = 1;
    for (const b of FX.banners) {
      const k = b.t / b.life, inK = Math.min(1, b.t / 0.35), outK = Math.max(0, (b.t - (b.life - 0.4)) / 0.4);
      const ease = 1 - Math.pow(1 - inK, 3), X = (C.W / 2) * S + (1 - ease) * -C.W * 0.6 * S + outK * C.W * 0.6 * S, Y = (C.H * 0.42) * S;
      u.globalAlpha = 1 - outK;
      const h = 30 * S;
      const g = u.createLinearGradient(0, Y - h / 2, 0, Y + h / 2); g.addColorStop(0, 'rgba(20,10,40,0)'); g.addColorStop(0.5, 'rgba(20,10,40,0.78)'); g.addColorStop(1, 'rgba(20,10,40,0)');
      u.fillStyle = g; u.fillRect(0, Y - h / 2, C.W * S, h);
      u.font = `bold ${Math.round(13 * S)}px "Yu Gothic UI", "Meiryo", sans-serif`;
      u.lineWidth = 3 * S; u.strokeStyle = '#1a1028'; u.strokeText(b.text, X, Y - 3 * S);
      u.fillStyle = b.col; u.fillText(b.text, X, Y - 3 * S);
      if (b.sub) { u.font = `${Math.round(5.5 * S)}px "Yu Gothic UI", "Meiryo", sans-serif`; u.fillStyle = '#f2e9ff'; u.fillText(b.sub, X, Y + 8 * S); }
      void k;
    }
    u.globalAlpha = 1;
  };
})();
