// 演出(ジュース): 粒子・画面のゆれ・空の色・ロケットの打ち上げ・HUD へ飛ぶコイン・被弾の白フラッシュ。
// ゲームのルールには影響しない。game.js の G.emit() を受け取って動く。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, T = C.TILE;
  const J = C.juice;
  const FX = (SF.fx = {});
  const has = (ref) => !!SF.getAnim(ref);
  const px = (x) => x * T, py = (y) => C.TOP + y * T + 7;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  let parts = [];      // 盤面の粒子(ピクセル座標)
  let coins = [];      // HUD へ飛ぶコイン(画面の座標)
  let shakeA = 0, shakeT = 0;
  FX.sky = 0;          // 0=昼 0.35=夕方 1=夜
  FX.rocket = null;    // { mode: 'up' | 'down', t }
  let stars = [];
  for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * C.W, y: Math.random() * (C.TOP - 2), p: Math.random() * 6, b: Math.random() });

  // ---------- 粒子 ----------
  function part(o) { parts.push(Object.assign({ vx: 0, vy: 0, g: 0, t: 0, life: 0.6, size: 1, col: '#fff', drag: 0, add: false, kind: 'px' }, o)); }
  function burst(x, y, n, cols, o) {
    for (let i = 0; i < n; i++) {
      const a = rand(o.a0 != null ? o.a0 : 0, o.a1 != null ? o.a1 : Math.PI * 2), sp = rand(o.s0 || 10, o.s1 || 40);
      part(Object.assign({ x: x + rand(-2, 2), y: y + rand(-2, 2), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, col: pick(cols), life: rand(o.l0 || 0.3, o.l1 || 0.7) }, o.extra || {}));
    }
  }
  // スプライトのエフェクト(あれば)。無ければ false
  function spriteFx(ref, x, y, o) {
    if (!has(ref)) return false;
    part(Object.assign({ kind: 'sprite', ref, x, y, life: 2 }, o || {}));
    return true;
  }
  FX.shake = function (a, dur) { shakeA = Math.max(shakeA, a); shakeT = Math.max(shakeT, dur || 0.3); };
  FX.offset = function () {
    if (shakeT <= 0) return { x: 0, y: 0 };
    const k = Math.min(1, shakeT / 0.3) * shakeA;
    return { x: Math.round(rand(-k, k)), y: Math.round(rand(-k, k)) };
  };
  // コインを HUD のお金の所へ飛ばす(x, y は盤面のマス座標)
  FX.coinsTo = function (x, y, n, delay) {
    for (let i = 0; i < n; i++) coins.push({ x: px(x) + rand(-4, 4), y: py(y) - 8 + rand(-4, 4), t: -(delay || 0) - i * 0.06, dur: rand(0.55, 0.8), arc: rand(-30, 30) });
  };

  // ---------- ゲームのイベント → 演出 ----------
  G.on(function (type, d) {
    switch (type) {
      case 'newRun': parts = []; coins = []; FX.rocket = null; break;
      case 'work': {
        const x = px(d.x + 0.5), y = py(d.y + 0.5);
        if (d.tool === 'till') { burst(x, y - 2, 14, ['#8a5a3a', '#6e4630', '#a5764e', '#c09068'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 20, s1: 55, extra: { g: 160 } }); spriteFx('fx.dust', x, y); }
        else if (d.tool === 'fert') burst(x, y - 3, 12, ['#b0ff80', '#e0a0ff', '#fff3a0'], { a0: Math.PI * 1.2, a1: Math.PI * 1.8, s0: 8, s1: 25, extra: { g: -10, add: true } });
        else if (d.tool === 'plant') { burst(x, y - 2, 6, ['#5a3a22', '#7a5030', '#9adf60'], { a0: Math.PI * 1.2, a1: Math.PI * 1.8, s0: 15, s1: 35, extra: { g: 140 } }); }
        else if (d.tool === 'harvest') {
          burst(x, y - 6, 12, ['#5ad040', '#8af060', '#3a9a30', '#c8ff80'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 25, s1: 60, extra: { g: 70, kind: 'leaf', life: 1.0 } });
          if (!spriteFx('fx.harvest_pop', x, y)) part({ kind: 'ring', x, y: y - 6, col: '#fff3a0', life: 0.35, size: 10, add: true });
          if (d.ripe) burst(x, y - 8, 8, ['#ffe070', '#fff'], { s0: 10, s1: 30, extra: { add: true, g: -20 } });
        } else if (d.tool === 'build') {
          if (!spriteFx('fx.dust', x, y)) burst(x, y, 12, ['#c8b8d8', '#a898b8', '#e8dcf0'], { a0: Math.PI, a1: Math.PI * 2, s0: 15, s1: 35, extra: { drag: 3, life: 0.6 } });
          burst(x, y - 4, 6, ['#ffffff', '#ffe080'], { s0: 20, s1: 40, extra: { add: true } });
        } else if (d.tool === 'demolish') {
          spriteFx('fx.smoke', x, y);
          burst(x, y - 4, 16, ['#6a6070', '#8a8090', '#5a4a3a', '#a09080'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 25, s1: 60, extra: { g: 150 } });
          FX.coinsTo(d.x + 0.5, d.y + 0.5, 3);
        } else if (d.tool === 'upgrade') {
          if (!spriteFx('fx.levelup', x, y)) part({ kind: 'ring', x, y: y - 6, col: '#ffe060', life: 0.5, size: 14, add: true });
          burst(x, y - 6, 16, ['#ffe060', '#fff', '#80f0ff'], { a0: Math.PI * 1.25, a1: Math.PI * 1.75, s0: 20, s1: 50, extra: { add: true, g: -10, life: 0.9 } });
          const b = G.tile(d.x, d.y) && G.tile(d.x, d.y).b;
          G.floatText('Lv' + (b ? b.lv : '') + '!', d.x + 0.5, d.y - 0.6, '#ffe060', true);
        } else if (d.tool === 'refine') burst(x, y - 8, 8, ['#a0a0a0', '#707070'], { a0: Math.PI * 1.3, a1: Math.PI * 1.7, s0: 8, s1: 20, extra: { g: -15, life: 1.2, size: 2 } });
        else if (d.tool === 'clone') burst(x, y - 8, 14, ['#e0a0ff', '#80f0ff', '#fff'], { s0: 10, s1: 35, extra: { add: true } });
        break;
      }
      case 'watered':
        for (const c of G.crops()) if (!c.dry && !c.thirsty) burst(px(c.x + 0.5), py(c.y + 0.5) - 4, 3, ['#80c8ff', '#c0e8ff'], { a0: Math.PI * 1.3, a1: Math.PI * 1.7, s0: 6, s1: 15, extra: { g: 40, life: 0.8 } });
        break;
      case 'fire': {
        const b = d.b, x = px(b.x + 0.5), y = py(b.y + 0.5) - 10;
        if (!spriteFx('fx.muzzle', x, y + 6, { life: 0.3 })) part({ kind: 'flash', x, y, col: b.type === 'scarecrow' ? '#ffd070' : '#ffffff', life: 0.08, size: 4, add: true });
        break;
      }
      case 'pulse': part({ kind: 'ring', x: px(d.b.x + 0.5), y: py(d.b.y + 0.5) - 4, col: '#ffd070', life: 0.55, size: d.r * T, add: true, fill: true }); break;
      case 'splash': burst(px(d.x), py(d.y) - 6, 7, ['#80c8ff', '#c0e8ff', '#4a90e0'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 15, s1: 40, extra: { g: 140 } }); break;
      case 'hit': {
        const e = d.e, x = px(e.x), y = py(e.y) - 6;
        burst(x, y, 4, ['#fff6a0', '#ffffff', '#ffb040'], { s0: 25, s1: 60, extra: { add: true, life: 0.2 } });
        break;
      }
      case 'kill': {
        const e = d.e, x = px(e.x), y = py(e.y) - 5;
        if (e.kind === 'queen') { if (!spriteFx('fx_big.boss_die', x, y + 10)) bigBoom(x, y, 2); FX.shake(J.shakeBoss, 0.8); }
        else if (!spriteFx('fx.smoke', x, y + 5)) burst(x, y, 8, ['#d0c0e0', '#a090b0'], { s0: 5, s1: 20, extra: { g: -20, life: 0.6, size: 2, drag: 2 } });
        burst(x, y, 6, ['#7cd04a', '#5a9a30', '#c0ff80'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 20, s1: 50, extra: { g: 160 } });
        FX.coinsTo(e.x, e.y, Math.min(8, Math.max(1, Math.round(d.reward / 3))), 0.15);
        break;
      }
      case 'explode': { const x = px(d.x), y = py(d.y) - 4; if (!spriteFx('fx_big.explosion', x, y + 12)) bigBoom(x, y, d.r); FX.shake(J.shakeExplosion, 0.25); break; }
      case 'houseHit': FX.shake(J.shakeHouse, 0.35); burst(px(C.house.x + 1), py(C.house.y + 0.5), 10, ['#ff6040', '#ffb070', '#806050'], { a0: Math.PI, a1: Math.PI * 2, s0: 20, s1: 50, extra: { g: 140 } }); break;
      case 'boss': FX.shake(J.shakeBoss, 1.0); break;
      case 'eaten': burst(px(d.c.x + 0.5), py(d.c.y + 0.5) - 4, 8, ['#5ad040', '#8a6a40'], { s0: 10, s1: 30, extra: { g: 100 } }); break;
      case 'rocketLaunch': FX.rocket = { mode: 'up', t: 0 }; break;
      case 'rocketLand': FX.rocket = { mode: 'down', t: 0, amount: d.amount || 0 }; break;
    }
  });
  function bigBoom(x, y, r) {
    const n = Math.round(14 * (r || 1));
    burst(x, y, n, ['#fff6a0', '#ffb040', '#ff6020', '#ffffff'], { s0: 20, s1: 70 * (r || 1), extra: { add: true, drag: 3, life: 0.45, size: 2 } });
    burst(x, y, 8, ['#504858', '#706878'], { s0: 5, s1: 25, extra: { g: -25, life: 0.9, size: 3, drag: 2 } });
    part({ kind: 'ring', x, y, col: '#ffc060', life: 0.35, size: (r || 1) * T + 4, add: true });
  }

  // ---------- 毎フレーム ----------
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  FX.update = function (dt, gdt) {
    // 空の色(昼 → 夕方 → 夜)。昼は AP を使うほど日が傾く
    let target = 0;
    if (G.phase === 'day') target = G.apMax ? 0.35 * (1 - G.ap / G.apMax) : 0;
    else if (G.phase === 'night' || G.phase === 'reward') target = 1;
    else if (G.phase === 'over') target = 0.85; else if (G.phase === 'title') target = 0.2;
    const sp = Math.abs(target - FX.sky) > 0.4 ? 0.7 : 0.5;
    FX.sky += Math.max(-sp * dt, Math.min(sp * dt, target - FX.sky));
    if (shakeT > 0) shakeT -= dt;
    for (const p of parts) {
      p.t += gdt;
      p.vy += p.g * gdt;
      if (p.drag) { p.vx *= Math.max(0, 1 - p.drag * gdt); p.vy *= Math.max(0, 1 - p.drag * gdt); }
      if (p.kind === 'leaf') p.vx += Math.sin(p.t * 9 + p.x) * 60 * gdt;
      p.x += p.vx * gdt; p.y += p.vy * gdt;
      if (p.kind === 'sprite' && SF.animDone(p.ref, p.t)) p.t = p.life;
    }
    parts = parts.filter((p) => p.t < p.life);
    if (parts.length > 600) parts.splice(0, parts.length - 600);
    for (const c of coins) {
      const before = c.t; c.t += dt;
      if (before < c.dur && c.t >= c.dur) { G.sfx('coin', { volume: 0.4 }); if (SF.ui && SF.ui.pulse) SF.ui.pulse('money'); }
    }
    coins = coins.filter((c) => c.t < c.dur + 0.05);
    // ロケット
    const rk = FX.rocket;
    if (rk) {
      rk.t += dt;
      const off = FX.rocketOffset();
      if (off.flame) for (let i = 0; i < 2; i++) part({ x: px(C.rocketPad.x + 0.5) + rand(-2, 2), y: py(C.rocketPad.y + 1.5) + off.dy + 1, vx: rand(-12, 12), vy: rand(5, 25), col: pick(['#e8e0f0', '#c8c0d0', '#a8a0b8']), life: rand(0.8, 1.6), size: pick([2, 3]), drag: 1.5, g: -6, kind: 'smoke' });
      if (rk.mode === 'up' && rk.t > 3.2) FX.rocket = null;
      if (rk.mode === 'down' && rk.t > 2.2) {
        if (rk.amount) FX.coinsTo(C.rocketPad.x + 0.5, C.rocketPad.y + 1, Math.min(14, 3 + Math.round(rk.amount / 30)));
        if (rk.amount) G.sfx('sale');
        burst(px(C.rocketPad.x + 0.5), py(C.rocketPad.y + 1.5), 14, ['#e8e0f0', '#c8c0d0'], { a0: Math.PI * 0.9, a1: Math.PI * 2.1, s0: 15, s1: 45, extra: { drag: 3, life: 0.9, size: 2 } });
        FX.rocket = null;
      }
    }
  };
  // ロケットの位置(発射台からのずれ)と、炎を出すか
  FX.rocketOffset = function () {
    const rk = FX.rocket, st = G.rocket && G.rocket.fsm.state;
    if (!rk) return { dy: 0, flame: false, hide: st === 'away' };
    if (rk.mode === 'up') {
      const t = Math.max(0, rk.t - 0.5); // 0.5 秒ためてから上がる
      return { dy: -(t * t * 70), flame: true, shakeX: rk.t < 0.6 ? Math.round(rand(-1, 1)) : 0, hide: false };
    }
    const p = Math.min(1, rk.t / 2.0);
    return { dy: -(1 - easeOut(p)) * 260, flame: p < 1, hide: false };
  };

  // ---------- 描画 ----------
  const lerp = (a, b, k) => a + (b - a) * k;
  function mixHex(a, b, k) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round(lerp(pa >> 16, pb >> 16, k)), g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, k)), bl = Math.round(lerp(pa & 255, pb & 255, k));
    return `rgb(${r},${g},${bl})`;
  }
  FX.dusk = () => { const k = FX.sky; return k < 0.35 ? k / 0.35 : Math.max(0, 1 - (k - 0.35) / 0.5); };
  FX.night = () => Math.max(0, Math.min(1, (FX.sky - 0.3) / 0.7));
  // 盤面の上(HUD の後ろ)の空
  FX.drawSky = function (ctx, clock) {
    const k = FX.sky;
    const tops = ['#5a6ad0', '#3a1a6a', '#070418'], bots = ['#e0a0c0', '#ff8040', '#2a1648'];
    const seg = k < 0.35 ? [0, k / 0.35] : [1, Math.min(1, (k - 0.35) / 0.65)];
    const g = ctx.createLinearGradient(0, 0, 0, C.TOP);
    g.addColorStop(0, mixHex(tops[seg[0]], tops[seg[0] + 1], seg[1]));
    g.addColorStop(1, mixHex(bots[seg[0]], bots[seg[0] + 1], seg[1]));
    ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.TOP);
    // 星
    const n = FX.night();
    if (n > 0.02) for (const s of stars) { const tw = 0.5 + 0.5 * Math.sin(clock * 2 + s.p); ctx.globalAlpha = n * (0.35 + 0.65 * tw) * (0.5 + s.b * 0.5); ctx.fillStyle = s.b > 0.8 ? '#ffe8b0' : '#ffffff'; ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
    ctx.globalAlpha = 1;
    // 輪っかのある惑星(昼は白っぽく、夜は明るく)
    const X = 404, Y = 11;
    ctx.fillStyle = mixHex('#f0d0e0', '#c0a0ff', n); ctx.beginPath(); ctx.arc(X, Y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.arc(X + 2, Y + 1, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = mixHex('#ffffff', '#e0c0ff', n); ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(X, Y, 11, 2.5, -0.25, 0, Math.PI * 2); ctx.stroke();
  };
  // 盤面全体の色(夕焼け・夜)
  FX.drawGrade = function (ctx) {
    const du = FX.dusk(), n = FX.night();
    if (du > 0.01) { ctx.fillStyle = `rgba(255,110,50,${0.16 * du})`; ctx.fillRect(0, C.TOP, C.W, C.H); ctx.fillStyle = `rgba(80,20,90,${0.12 * du})`; ctx.fillRect(0, C.TOP, C.W, C.H); }
    if (n > 0.01) {
      const g = ctx.createLinearGradient(0, C.TOP, 0, C.H);
      g.addColorStop(0, `rgba(6,4,32,${0.68 * n})`); g.addColorStop(1, `rgba(14,8,48,${0.55 * n})`);
      ctx.fillStyle = g; ctx.fillRect(0, C.TOP, C.W, C.H);
    }
  };
  function glow(ctx, x, y, r, rgb, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.5, `rgba(${rgb},${a * 0.35})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  FX.glow = glow;
  // 夜の灯り(加算合成)
  FX.drawLights = function (ctx, clock) {
    const n = FX.night(); if (n < 0.02) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const b of G.traps()) if (b.fsm.state !== 'off') {
      const fl = 1 + Math.sin(clock * 7 + b.x * 3) * 0.06 + (b.fsm.state === 'fire' ? 0.35 : 0);
      const rgb = b.type === 'scarecrow' ? '255,190,80' : b.type === 'tractor' ? '255,110,70' : '90,170,255';
      glow(ctx, px(b.x + 0.5), py(b.y + 0.5) - 8, (16 + b.lv * 3) * fl, rgb, 0.5 * n);
    }
    for (const b of G.buildings()) if (b.type === 'solar' || b.type === 'battery' || b.type === 'filter' || b.type === 'refinery' || b.type === 'generator') glow(ctx, px(b.x + 0.5), py(b.y + 0.5) - 6, 8, '160,255,200', 0.25 * n);
    glow(ctx, px(C.house.x + 1), py(C.house.y + 1) - 8, 30, '255,200,120', 0.55 * n);
    glow(ctx, px(G.guide.x), py(G.guide.y) - 6, 12, '120,240,255', 0.5 * n);
    for (const r of G.robots) glow(ctx, px(r.x), py(r.y) - 8, 10, '255,220,150', 0.35 * n);
    for (const p of G.projs) glow(ctx, px(p.x), py(p.y) - 6 - p.z * T, 8, p.kind === 'shell' ? '255,150,60' : '120,200,255', 0.6 * n);
    ctx.globalCompositeOperation = 'source-over';
    // 敵の光る目
    for (const e of G.enemies) if (e.hp > 0) { ctx.globalAlpha = n; ctx.fillStyle = '#ff3040'; const x = px(e.x) + (e.flip ? -3 : 1), y = py(e.y) - (e.kind === 'queen' ? 14 : 8); ctx.fillRect(Math.round(x), Math.round(y), 1, 1); ctx.fillRect(Math.round(x) + 2, Math.round(y), 1, 1); }
    ctx.globalAlpha = 1;
  };
  // 弾(ジョウロの水滴・トラクターの砲弾)
  FX.drawProjs = function (ctx) {
    for (const p of G.projs) {
      const x = Math.round(px(p.x)), y = Math.round(py(p.y) - 6 - p.z * T);
      ctx.fillStyle = '#00000040'; ctx.fillRect(Math.round(px(p.x)) - 1, Math.round(py(p.y)) - 1, 3, 1);
      if (p.kind === 'shell') { ctx.fillStyle = '#302830'; ctx.fillRect(x - 2, y - 2, 4, 4); ctx.fillStyle = '#ff9040'; ctx.fillRect(x - 1, y - 1, 2, 2); }
      else { ctx.fillStyle = '#c8ecff'; ctx.fillRect(x - 1, y - 1, 2, 3); ctx.fillStyle = '#4aa0ff'; ctx.fillRect(x - 1, y + 1, 2, 1); ctx.fillStyle = '#80c8ff80'; ctx.fillRect(x - 1, y - 3, 1, 2); }
    }
  };
  FX.drawParts = function (ctx) {
    for (const p of parts) {
      const k = p.t / p.life, a = Math.max(0, 1 - k);
      if (p.kind === 'sprite') { SF.drawSprite(ctx, p.ref, p.t, p.x, p.y); continue; }
      if (p.add) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.kind === 'smoke' ? a * 0.7 : Math.min(1, a * 1.4);
      ctx.fillStyle = p.col; ctx.strokeStyle = p.col;
      if (p.kind === 'ring') {
        const r = 2 + easeOut(k) * p.size;
        ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
        if (p.fill) { ctx.globalAlpha = a * 0.15; ctx.fill(); }
      } else if (p.kind === 'flash') { ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill(); }
      else if (p.kind === 'smoke') { const s = Math.round(p.size + k * 3); ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s); }
      else if (p.kind === 'leaf') ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.sin(p.t * 12) > 0 ? 2 : 1, Math.sin(p.t * 12) > 0 ? 1 : 2);
      else ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  };
  // HUD へ飛ぶコイン(高解像度のいちばん上のキャンバス)
  FX.drawCoins = function (tctx, S) {
    const to = SF.ui && SF.ui.anchor ? SF.ui.anchor('money') : { x: 60, y: 10 };
    const fr = has('fx.coin') ? SF.frameCanvas('fx.coin', 0) : null;
    for (const c of coins) {
      if (c.t < 0) continue;
      const k = Math.min(1, c.t / c.dur), e = k * k * (3 - 2 * k);
      const sx = c.x * S, sy = c.y * S;
      const mx = (sx + to.x) / 2 + c.arc * S, my = Math.min(sy, to.y) - 40 * S * 0.6;
      const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * mx + e * e * to.x, y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * my + e * e * to.y;
      const sc = (1 - k * 0.4) * S;
      if (fr) { tctx.imageSmoothingEnabled = false; tctx.drawImage(fr, x - fr.width * sc / 2, y - fr.height * sc / 2, fr.width * sc, fr.height * sc); }
      else {
        const w = Math.abs(Math.cos(c.t * 14)) * 3 * sc + sc;
        tctx.fillStyle = '#7a4a10'; tctx.fillRect(x - w / 2 - sc / 2, y - 3 * sc, w + sc, 6 * sc);
        tctx.fillStyle = '#ffd040'; tctx.fillRect(x - w / 2, y - 2.5 * sc, w, 5 * sc);
        tctx.fillStyle = '#fff6b0'; tctx.fillRect(x - w / 2, y - 2.5 * sc, Math.max(1, w / 3), 2 * sc);
      }
    }
  };
  FX.counts = () => ({ parts: parts.length, coins: coins.length });

  // ---------- スプライトの白フラッシュ(被弾) ----------
  const fc = document.createElement('canvas'); fc.width = 64; fc.height = 64;
  const fctx = fc.getContext('2d');
  FX.drawFlash = function (ctx, ref, t, x, y, flip, alpha) {
    const a = SF.getAnim(ref); if (!a) return;
    const [w, h] = a.sprite.size, [ox, oy] = a.sprite.origin || [w / 2, h];
    fctx.globalCompositeOperation = 'source-over'; fctx.clearRect(0, 0, 64, 64);
    SF.drawSprite(fctx, ref, t, ox, oy, 1, flip);
    fctx.globalCompositeOperation = 'source-atop'; fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 0, 64, 64);
    ctx.globalAlpha = alpha; ctx.drawImage(fc, 0, 0, w, h, Math.round(x) - ox, Math.round(y) - oy, w, h); ctx.globalAlpha = 1;
  };
})();
