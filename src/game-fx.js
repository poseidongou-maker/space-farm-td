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
  let amb = [];        // 環境の粒子(昼は花粉、夜はホタル)。夜の暗さの上に描く
  let banners = [];    // 画面中央の大きな文字 { text, sub, col, t, life, warn }
  let puffs = [];      // ロボのセリフの吹き出し「ふぅ…」「よいしょ!」 { text, robot, x, y, t, life }
  let budget = 9999;   // 1フレームに出せる粒子の数(夜を速くした時に増えすぎないように)
  let ambT = 0, killTextT = 0;
  FX.slowT = 0;        // スローモーション(実時間の残り秒)
  FX.warnT = 0;        // ボス出現の赤い点滅(実時間の残り秒)
  let coins = [];      // HUD へ飛ぶコイン(画面の座標)
  let pops = [];       // まとめて収穫の「ポン!」の順番待ち { h: 収穫したもの, t(マイナスの間は待つ), i, n }
  let shakeA = 0, shakeT = 0;
  FX.sky = 0;          // 0=昼 0.35=夕方 1=夜
  FX.rocket = null;    // { mode: 'up' | 'down', t }
  let stars = [];
  for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * C.W, y: Math.random() * (C.TOP - 2), p: Math.random() * 6, b: Math.random() });

  // ---------- 粒子 ----------
  function part(o) { if (budget <= 0 && !o.keep) return; budget--; parts.push(Object.assign({ vx: 0, vy: 0, g: 0, t: 0, life: 0.6, size: 1, col: '#fff', drag: 0, add: false, kind: 'px' }, o)); }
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
  // 画面中央のバナー。新しいものが来たら古いものは早めに消す
  function banner(text, sub, col, life, o) {
    for (const b of banners) b.t = Math.max(b.t, b.life - 0.3);
    banners.push(Object.assign({ text, sub: sub || '', col: col || '#ffd27a', t: 0, life: life || 2.2 }, o || {}));
  }
  FX.banner = banner;
  FX.banners = () => banners;
  // 女王イナゴを倒した時などのスローモーション(ゲームの時間の進み方。G.update が使う)
  FX.timeScale = () => (FX.slowT > 0 ? J.slowMoScale : 1);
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
      case 'newRun': pops = []; parts = []; coins = []; amb = []; banners = []; puffs = []; FX.rocket = null; FX.slowT = 0; FX.warnT = 0; morningBanner(); break;
      case 'morning': if (!d.first) morningBanner(); break;
      case 'night': {
        const boss = G.bossAlive;
        banner('夜がくる', boss ? '女王イナゴの気配…!' : G.diceWait ? G.day + '日目の夜 ・ 運命のサイコロで敵の数が決まる…' : G.day + '日目の夜 ・ 敵 ' + G.spawnQueue.length + '匹', boss ? '#ff7090' : '#a8b8ff', 2.2);
        break;
      }
      case 'seasonClear': banner('シーズンクリア', 'シーズン' + d.season + ' 女王イナゴを倒したメモ!', '#ffe060', J.rewardDelay, { gold: true }); break;
      case 'fertile': {
        const x = px(d.x + 0.5), y = py(d.y + 0.5);
        burst(x, y - 3, 10, ['#b0ff80', '#ffe080', '#8a5a3a', '#d0a070'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 10, s1: 30, extra: { g: 40, keep: true } });
        part({ kind: 'ring', x, y: y - 4, col: '#c8ff80', life: 0.5, size: 9, add: true, keep: true });
        G.floatText('土+1', d.x + 0.5, d.y - 0.2, '#c8ff80');
        break;
      }
      // AP 2 の作業(ロボの範囲の外): 「大変だねぇ」。ロボが汗をかいて よろよろ歩き、「ふぅ…」、着いたら「よいしょ!」
      case 'heavy': {
        const r = d.robot;
        FX.shake(1.4, 0.18);
        if (r) {
          r.sweatT = 2.6;
          say(r, pick(['ふぅ…', 'ひぃ…遠いメモ…', 'よっこら…', 'ぜぇ…ぜぇ…']), 1.6);
          burst(px(r.x), py(r.y) - 12, 5, ['#e8f6ff', '#6ac0ff', '#a8dcf4'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 15, s1: 35, extra: { g: 120, life: 0.6 } });
        }
        G.sfx('ui_deny', { volume: 0.25 });
        break;
      }
      case 'flip': { // 甲殻ビートルがひっくり返った: 目がまわる星と光の輪
        const e = d.e, x = px(e.x), y = py(e.y) - 8;
        burst(x, y, 10, ['#fff0a0', '#ffd86a', '#ff8a2a', '#ffffff'], { s0: 20, s1: 45, extra: { add: true, life: 0.6, drag: 2 } });
        part({ kind: 'ring', x, y, col: '#ffe080', life: 0.45, size: 10, add: true });
        FX.shake(1, 0.12);
        break;
      }
      case 'work': {
        const x = px(d.x + 0.5), y = py(d.y + 0.5);
        if (d.heavy && d.robot) {
          d.robot.sweatT = Math.max(d.robot.sweatT || 0, 1.2);
          say(d.robot, pick(['よいしょ!', 'どっこいしょ!', 'ふんっ!']), 1.1);
          burst(px(d.robot.x), py(d.robot.y) - 13, 6, ['#e8f6ff', '#6ac0ff'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 20, s1: 45, extra: { g: 140, life: 0.6 } });
          FX.shake(1.2, 0.12);
        }
        if (d.tool === 'till') { burst(x, y - 2, 14, ['#8a5a3a', '#6e4630', '#a5764e', '#c09068'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 20, s1: 55, extra: { g: 160 } }); spriteFx('fx.dust', x, y); }
        else if (d.tool === 'fert') burst(x, y - 3, 12, ['#b0ff80', '#e0a0ff', '#fff3a0'], { a0: Math.PI * 1.2, a1: Math.PI * 1.8, s0: 8, s1: 25, extra: { g: -10, add: true } });
        else if (d.tool === 'plant') { burst(x, y - 2, 6, ['#5a3a22', '#7a5030', '#9adf60'], { a0: Math.PI * 1.2, a1: Math.PI * 1.8, s0: 15, s1: 35, extra: { g: 140 } }); }
        else if (d.tool === 'harvest') {
          burst(x, y - 6, 12, ['#5ad040', '#8af060', '#3a9a30', '#c8ff80'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 25, s1: 60, extra: { g: 70, kind: 'leaf', life: 1.0 } });
          if (!spriteFx('fx.harvest_pop', x, y)) part({ kind: 'ring', x, y: y - 6, col: '#fff3a0', life: 0.35, size: 10, add: true });
          if (d.ripe) burst(x, y - 8, 8, ['#ffe070', '#fff'], { s0: 10, s1: 30, extra: { add: true, g: -20 } });
        } else if (d.tool === 'build') {
          // 上から落ちてきて弾む(着地で砂ぼこり → FX.update)
          const b = d.b || (G.tile(d.x, d.y) && G.tile(d.x, d.y).b);
          if (b) { b.dropT = 0; b.dropDust = true; }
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
      // ---- 床のワナ・家畜(src/game-critters.js) ----
      case 'floorPush': { // 1マス矢印: ボヨーン!バネの星と砂ぼこり
        const b = d.b, x = px(b.x + 0.5), y = py(b.y + 0.5) - 6;
        burst(x, y, 9, ['#ffe070', '#fff6b0', '#ffffff', '#ffb040'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 25, s1: 60, extra: { add: true, life: 0.45, drag: 2 } });
        part({ kind: 'ring', x, y: y + 2, col: '#ffe080', life: 0.35, size: 9, add: true });
        FX.shake(0.8, 0.1);
        break;
      }
      case 'floorUturn': { // Uターン矢印: くるっと回る光の輪
        const b = d.b, x = px(b.x + 0.5), y = py(b.y + 0.5) - 6;
        part({ kind: 'ring', x, y, col: '#ff9a3a', life: 0.5, size: 10, add: true });
        burst(x, y, 8, ['#ff9a3a', '#ffe080', '#c070ff'], { s0: 15, s1: 40, extra: { add: true, life: 0.5, drag: 2 } });
        break;
      }
      case 'floorStick': { // トリモチ: ぺたっ!白いモチが飛び散る
        const e = d.e, x = px(e.x), y = py(e.y) - 2;
        burst(x, y, 10, ['#ffffff', '#f2eee0', '#d8c8a0', '#ffc8e0'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 15, s1: 45, extra: { g: 140, life: 0.5, size: 2 } });
        FX.shake(0.6, 0.08);
        break;
      }
      case 'floorFree': { const e = d.e; burst(px(e.x), py(e.y) - 2, 5, ['#ffffff', '#d8c8a0'], { a0: Math.PI * 1.2, a1: Math.PI * 1.8, s0: 10, s1: 30, extra: { g: 150, life: 0.4 } }); break; } // ちぎって抜け出す
      case 'tame': { // 家畜になった: ハートが飛んで、はねて喜ぶ
        const e = d.e, x = px(e.x), y = py(e.y);
        if (!spriteFx('fx_heart.pop', x, y - 8, { keep: true })) part({ kind: 'ring', x, y: y - 8, col: '#ff7ab8', life: 0.5, size: 8, add: true, keep: true });
        spriteFx(d.kind + '.happy', x, y, { keep: true, life: 0.9 });
        burst(x, y - 8, 12, ['#ff7ab8', '#ffb0d8', '#ffffff', '#fff0a0'], { s0: 15, s1: 45, extra: { add: true, g: -25, life: 0.9, drag: 1.5, keep: true } });
        if (!FX.tameSeen) FX.tameSeen = {};
        if (!FX.tameSeen[d.kind + G.day]) FX.tameSeen[d.kind + G.day] = 1, banner(C.livestock.kinds[d.kind].name + 'が家畜になった!', '昼に緑の芝生へ放すと、毎朝' + C.livestock.goods[C.livestock.kinds[d.kind].good].name + 'をくれるメモ', '#ff9ad0', 1.8);
        break;
      }
      case 'release': { const x = px(d.x + 0.5), y = py(d.y + 0.5); spriteFx('fx_heart.pop', x, y - 10); burst(x, y - 4, 8, ['#8af060', '#c8ff80', '#ffffff'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 15, s1: 35, extra: { g: 100, kind: 'leaf', life: 0.8 } }); break; }
      case 'produce': { // 朝: 卵・牛乳
        const a = d.a, x = px(a.ax), y = py(a.ay);
        G.floatText((d.good === 'egg' ? '卵' : '牛乳') + '+1', a.ax, a.ay - 1.2, d.good === 'egg' ? '#fff4d0' : '#e0f4ff', true);
        burst(x, y - 8, 6, ['#ffffff', '#fff0a0'], { s0: 10, s1: 25, extra: { add: true, g: -20, life: 0.7 } });
        break;
      }
      case 'fenceHit': { // 柵をかじる: 木くず
        const x = px(d.b.x + 0.5), y = py(d.b.y + 0.5) - 7;
        if (G.speed < 16) burst(x, y, 3, ['#d8c8a0', '#8a5a36', '#a89878'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 12, s1: 30, extra: { g: 120, life: 0.5 } });
        break;
      }
      case 'fenceBreak': { // 柵がこわれる: 板が飛び散る
        const x = px(d.b.x + 0.5), y = py(d.b.y + 0.5) - 6;
        burst(x, y, 14, ['#d8c8a0', '#8a5a36', '#5e3a24', '#a89878'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 25, s1: 70, extra: { g: 170, size: 2 } });
        spriteFx('fx.dust', x, y + 6);
        FX.shake(1.2, 0.15);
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
        if (e.tamed) { FX.coinsTo(e.x, e.y, Math.min(8, Math.max(1, Math.round(d.reward / 3))), 0.15); break; } // 家畜になった: 煙のかわりにハート(下の 'tame')
        if (e.kind === 'queen') {
          if (!spriteFx('fx_big.boss_die', x, y + 10)) bigBoom(x, y, 2); FX.shake(J.shakeBoss, 0.8);
          FX.slowT = J.bossSlowMo; FX.flashT = 0.25;
          banner('女王イナゴ 撃破!', 'やったメモーー!', '#ffe060', 1.8);
        } else if (clockNow - killTextT > (G.speed >= 8 ? 0.12 : 0.03)) {
          // 「ポン!」「キュー」
          killTextT = clockNow;
          G.floatText(pick(['ポン!', 'キュー', 'ペチッ', 'ぷしゅ', 'ポン!']), e.x + 0.35, e.y - 0.2, pick(['#ffffff', '#fff6b0', '#d0f0ff']), false);
          const f = G.floats[G.floats.length - 1]; if (f) f.pop = true;
        }
        else if (!spriteFx('fx.smoke', x, y + 5)) burst(x, y, 8, ['#d0c0e0', '#a090b0'], { s0: 5, s1: 20, extra: { g: -20, life: 0.6, size: 2, drag: 2 } });
        burst(x, y, 6, ['#7cd04a', '#5a9a30', '#c0ff80'], { a0: Math.PI * 1.1, a1: Math.PI * 1.9, s0: 20, s1: 50, extra: { g: 160 } });
        FX.coinsTo(e.x, e.y, Math.min(8, Math.max(1, Math.round(d.reward / 3))), 0.15);
        break;
      }
      case 'explode': { const x = px(d.x), y = py(d.y) - 4; if (!spriteFx('fx_big.explosion', x, y + 12)) bigBoom(x, y, d.r); FX.shake(J.shakeExplosion, 0.25); break; }
      case 'houseHit': FX.shake(J.shakeHouse, 0.35); burst(px(C.house.x + 1), py(C.house.y + 0.5), 10, ['#ff6040', '#ffb070', '#806050'], { a0: Math.PI, a1: Math.PI * 2, s0: 20, s1: 50, extra: { g: 140 } }); break;
      case 'boss': FX.shake(J.shakeBoss, 1.0); FX.warnT = 2.8; banner('WARNING!!', '女王イナゴ 出現', '#ff3050', 2.8, { warn: true }); break;
      case 'eaten': burst(px(d.c.x + 0.5), py(d.c.y + 0.5) - 4, 8, ['#5ad040', '#8a6a40'], { s0: 10, s1: 30, extra: { g: 100 } }); break;
      case 'rocketLaunch': FX.rocket = { mode: 'up', t: 0 }; break;
      case 'bulkHarvest': { // まとめて収穫: 1つずつ、すばやくポンポンと飛び出す(ゲームの中身はもう収穫済み。これは見た目だけ)
        const n = d.list.length, gap = Math.max(0.045, Math.min(0.11, 1.4 / Math.max(1, n)));
        d.list.forEach((h, i) => pops.push({ h, t: -i * gap, i, n, done: false }));
        banner('まとめて収穫!', n + '個 ・ タネ+' + d.seeds + (d.value ? ' ・ 約' + d.value + 'C' : ''), '#9aff7a', 1.6 + n * gap, { gold: false });
        break;
      }

      case 'rocketLand': FX.rocket = { mode: 'down', t: 0, amount: d.amount || 0 }; break;
    }
  });
  // ロボのセリフの吹き出し(同じロボの古い吹き出しは消す)
  function say(robot, text, life) { puffs = puffs.filter((p) => p.robot !== robot); puffs.push({ text, robot, x: robot.x, y: robot.y, t: 0, life: life || 1.4 }); }
  FX.say = say;
  function morningBanner() {
    if (G.phase !== 'day' && G.phase !== 'title') return;
    banner(G.day + '日目の朝', G.isBossDay() ? '今夜は女王イナゴが来るかも…' : 'シーズン' + G.season() + ' ・ 今日も畑をがんばるメモ', '#ffd27a', 2.0);
  }
  function bigBoom(x, y, r) {
    const n = Math.round(14 * (r || 1));
    burst(x, y, n, ['#fff6a0', '#ffb040', '#ff6020', '#ffffff'], { s0: 20, s1: 70 * (r || 1), extra: { add: true, drag: 3, life: 0.45, size: 2 } });
    burst(x, y, 8, ['#504858', '#706878'], { s0: 5, s1: 25, extra: { g: -25, life: 0.9, size: 3, drag: 2 } });
    part({ kind: 'ring', x, y, col: '#ffc060', life: 0.35, size: (r || 1) * T + 4, add: true });
  }

  // ---------- 毎フレーム ----------
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  let clockNow = 0;
  FX.update = function (dt, gdt) {
    clockNow += dt;
    // まとめて収穫: 順番が来たら「ポン!」(葉っぱ・光・音。だんだん高い音に)
    for (const p of pops) {
      const before = p.t; p.t += dt;
      if (before < 0 && p.t >= 0) {
        const h = p.h, x = px(h.x + 0.5), y = py(h.y + 0.5);
        burst(x, y - 6, 9, ['#5ad040', '#8af060', '#3a9a30', '#c8ff80'], { a0: Math.PI * 1.05, a1: Math.PI * 1.95, s0: 25, s1: 60, extra: { g: 70, kind: 'leaf', life: 0.9, keep: true } });
        if (!spriteFx('fx.harvest_pop', x, y, { keep: true })) part({ kind: 'ring', x, y: y - 6, col: '#fff3a0', life: 0.35, size: 10, add: true, keep: true });
        if (h.ripe) burst(x, y - 8, 6, ['#ffe070', '#fff'], { s0: 10, s1: 30, extra: { add: true, g: -20, keep: true } });
        G.floatText('+' + h.back, h.x + 0.5, h.y - 0.4, h.ripe ? '#ffe070' : '#c8ff80');
        G.sfx(h.ripe ? 'harvest_ripe' : 'harvest', { volume: 0.55, pitch: Math.min(1.8, 0.9 + p.i * 0.06), pan: Math.max(-1, Math.min(1, (h.x / C.COLS) * 2 - 1)) * 0.6 });
        if (p.i === p.n - 1) { FX.coinsTo(h.x + 0.5, h.y + 0.5, Math.min(8, 2 + p.n)); FX.shake(0.8, 0.12); }
      }
    }
    pops = pops.filter((p) => p.t < 0.5);
    budget = G.phase !== 'night' || G.speed <= 1 ? 400 : G.speed <= 4 ? 120 : G.speed <= 8 ? 70 : 45;
    if (FX.slowT > 0) FX.slowT -= dt;
    if (FX.warnT > 0) FX.warnT -= dt;
    if (FX.flashT > 0) FX.flashT -= dt;
    for (const b of banners) b.t += dt;
    banners = banners.filter((b) => b.t < b.life);
    for (const p of puffs) p.t += dt;
    puffs = puffs.filter((p) => p.t < p.life);
    // 汗をかいているロボ(AP 2 の作業): しずくが飛ぶ
    for (const r of G.robots) if (r.sweatT > 0) {
      r.sweatT -= dt;
      if (Math.random() < dt * 7) part({ x: px(r.x) + rand(-5, 5), y: py(r.y) - 13, vx: rand(-25, 25), vy: rand(-35, -15), g: 160, col: pick(['#e8f6ff', '#6ac0ff', '#a8dcf4']), life: 0.5 });
      if (G.phase !== 'day') r.sweatT = 0;
    }
    // 建物が落ちてくる(着地で砂ぼこり)
    for (const b of G.buildings()) if (b.dropT != null && b.dropT < DROP) {
      const before = b.dropT; b.dropT += dt;
      if (before < DROP_FALL && b.dropT >= DROP_FALL && b.dropDust) {
        const x = px(b.x + 0.5), y = py(b.y + 0.5);
        if (!spriteFx('fx.dust', x, y, { keep: true })) burst(x, y, 12, ['#c8b8d8', '#a898b8', '#e8dcf0', '#d8c0a8'], { a0: Math.PI * 0.95, a1: Math.PI * 2.05, s0: 18, s1: 45, extra: { drag: 3, life: 0.6, size: 2, keep: true } });
        burst(x, y - 4, 5, ['#ffffff', '#ffe080'], { s0: 20, s1: 40, extra: { add: true, keep: true } });
        FX.shake(1, 0.1);
      }
    }
    // 環境の粒子: 昼は花粉、夜は畑の上のホタル
    ambT -= dt;
    if (ambT <= 0 && G.phase !== 'title' && amb.length < 40) {
      const n = FX.night();
      if (n < 0.5) { ambT = 0.16; amb.push({ kind: 'pollen', x: rand(-10, C.W), y: rand(C.TOP + 4, C.H - 10), vx: rand(4, 10), vy: rand(-3, 1), t: 0, life: rand(3, 5), ph: rand(0, 6), col: pick(['#fff0c8', '#ffd8e8', '#f8ffd0']) }); }
      else {
        ambT = 0.2;
        const spots = []; for (const c of G.crops()) spots.push(c);
        if (!spots.length) for (const row of G.tiles) for (const t of row) if (t.type === 'soil' && t.soil > 0 && !t.b) spots.push(t);
        if (spots.length) { const c = pick(spots); amb.push({ kind: 'firefly', x: px(c.x + 0.5) + rand(-7, 7), y: py(c.y + 0.5) - rand(2, 10), vx: rand(-4, 4), vy: rand(-4, 2), t: 0, life: rand(2.5, 4), ph: rand(0, 6), col: pick(['#d8ff80', '#c0ff60', '#fff090']) }); }
      }
    }
    for (const a of amb) { a.t += dt; a.x += (a.vx + Math.sin(a.t * 1.7 + a.ph) * (a.kind === 'firefly' ? 6 : 4)) * dt; a.y += (a.vy + Math.cos(a.t * 1.3 + a.ph) * 3) * dt; }
    amb = amb.filter((a) => a.t < a.life);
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
    if (coins.length > 40) coins.splice(0, coins.length - 40);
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
    for (const e of G.enemies) if (e.flipT > 0 && e.hp > 0) glow(ctx, px(e.x), py(e.y) - 4, 12 + Math.sin(clock * 9) * 2, '255,225,120', 0.3 * n); // ひっくり返ったビートル(目がくらんでいる)
    ctx.globalCompositeOperation = 'source-over';
    // 敵の光る目
    for (const e of G.enemies) if (e.hp > 0 && !(e.flipT > 0)) { ctx.globalAlpha = n; ctx.fillStyle = '#ff3040'; const x = px(e.x) + (e.flip ? -3 : 1), y = py(e.y) - (e.kind === 'queen' ? 14 : 8); ctx.fillRect(Math.round(x), Math.round(y), 1, 1); ctx.fillRect(Math.round(x) + 2, Math.round(y), 1, 1); }
    ctx.globalAlpha = 1;
  };
  // 弾(ジョウロの水滴・トラクターの砲弾)
  // まとめて収穫の作物: 順番が来るまでは畑にそのまま、来たらぴょんと飛び上がって小さくなって消える
  FX.drawPops = function (ctx) {
    for (const p of pops) {
      const h = p.h, x = px(h.x + 0.5), y = py(h.y + 0.5);
      if (!h.ref || !SF.getAnim(h.ref)) continue;
      const lk = SF.breed && h.tr ? SF.breed.look(h.tr) : null;
      let sc = lk ? lk.s : 1, dy = 0, a = 1;
      if (p.t >= 0) { const k = Math.min(1, p.t / 0.5); dy = -Math.round(Math.sin(k * Math.PI * 0.6) * 12 + k * 4); sc *= k < 0.25 ? 1 + k * 1.2 : 1.3 - (k - 0.25) * 1.2; a = 1 - Math.max(0, (k - 0.5) * 2); }
      ctx.save(); ctx.globalAlpha = Math.max(0, a);
      ctx.translate(x, y + dy); ctx.scale(sc, sc); ctx.translate(-x, -y);
      if (lk && lk.filter) ctx.filter = lk.filter;
      SF.drawSprite(ctx, h.ref, p.t < 0 ? clockNow : 0, x, y);
      ctx.restore();
    }
  };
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
  FX.counts = () => ({ parts: parts.length, coins: coins.length, amb: amb.length, banners: banners.length });

  // ---------- 建物の着地(上から落ちてきて弾む) ----------
  const DROP_FALL = 0.22, DROP = 0.5;
  // 戻り値 { dy, sx, sy } (ピクセル)
  FX.dropPose = function (b) {
    if (b.dropT == null || b.dropT >= DROP) return null;
    const t = b.dropT;
    if (t < DROP_FALL) { const k = t / DROP_FALL; return { dy: -(1 - k * k) * 40, sx: 0.9, sy: 1.12 }; }
    const k = (t - DROP_FALL) / (DROP - DROP_FALL), s = Math.sin(k * Math.PI * 2) * (1 - k) * 0.28;
    return { dy: -Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * 3, sx: 1 + s, sy: 1 - s };
  };

  // ---------- 環境の粒子(夜の暗さの上に描く) ----------
  FX.drawAmbient = function (ctx, clock) {
    for (const a of amb) {
      const fade = Math.min(1, a.t * 2, (a.life - a.t) * 2);
      const x = Math.round(a.x), y = Math.round(a.y);
      if (a.kind === 'pollen') { ctx.globalAlpha = 0.55 * fade * (1 - FX.night()); ctx.fillStyle = a.col; ctx.fillRect(x, y, 1, 1); continue; }
      const on = 0.35 + 0.65 * Math.max(0, Math.sin(clock * 4 + a.ph));
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x + 0.5, y + 0.5, 4, '200,255,120', 0.35 * on * fade);
      ctx.globalAlpha = fade * on; ctx.fillStyle = a.col; ctx.fillRect(x, y, 1, 1);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  };
  // ボス出現の赤い点滅・撃破の白いフラッシュ(盤面のキャンバス)
  FX.drawAlert = function (ctx, clock) {
    if (FX.warnT > 0) {
      const on = Math.floor(clock * 6) % 2 === 0, k = Math.min(1, FX.warnT / 0.5);
      ctx.fillStyle = `rgba(255,20,50,${(on ? 0.22 : 0.08) * k})`; ctx.fillRect(0, 0, C.W, C.H);
      if (on) { ctx.strokeStyle = `rgba(255,60,80,${0.9 * k})`; ctx.lineWidth = 4; ctx.strokeRect(2, 2, C.W - 4, C.H - 4); ctx.lineWidth = 1; }
    }
    if (FX.flashT > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, FX.flashT * 3)})`; ctx.fillRect(0, 0, C.W, C.H); }
  };
  // 画面中央のバナー(高解像度のいちばん上のキャンバス)
  const JFONT = '"BIZ UDPGothic", "Meiryo", "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", sans-serif';
  FX.drawBanners = function (u, S, clock) {
    drawPuffs(u, S);
    for (const b of banners) {
      const inK = Math.min(1, b.t / 0.3), outK = Math.max(0, (b.t - (b.life - 0.35)) / 0.35);
      const e = 1 - Math.pow(1 - inK, 3);
      const X = (C.W / 2) * S + (1 - e) * -C.W * 0.5 * S + outK * outK * C.W * 0.6 * S, Y = C.H * 0.42 * S;
      const h = 34 * S;
      u.save();
      u.globalAlpha = Math.min(1, inK * 1.5) * (1 - outK);
      const g = u.createLinearGradient(0, Y - h / 2, 0, Y + h / 2);
      const bg = b.warn ? '60,0,12' : b.gold ? '50,30,0' : '20,10,40';
      g.addColorStop(0, `rgba(${bg},0)`); g.addColorStop(0.25, `rgba(${bg},0.82)`); g.addColorStop(0.75, `rgba(${bg},0.82)`); g.addColorStop(1, `rgba(${bg},0)`);
      u.fillStyle = g; u.fillRect(0, Y - h / 2, C.W * S, h);
      // 上下の細い線
      u.fillStyle = b.warn ? '#ff3050' : b.col; u.globalAlpha *= 0.8;
      const lw = Math.max(1, Math.round(S * 0.6)), lx = (C.W * S) * (1 - e) * 0.5;
      u.fillRect(lx, Y - h * 0.36, C.W * S - lx * 2, lw); u.fillRect(lx, Y + h * 0.36, C.W * S - lx * 2, lw);
      u.globalAlpha = Math.min(1, inK * 1.5) * (1 - outK);
      u.textAlign = 'center'; u.textBaseline = 'middle'; u.lineJoin = 'round';
      const pop = 1 + Math.max(0, 1 - b.t / 0.18) * 0.35;
      u.font = `bold ${Math.round((b.warn ? 17 : 14) * S * pop)}px ${JFONT}`;
      const col = b.warn ? (Math.floor(clock * 8) % 2 ? '#ffffff' : '#ff3050') : b.col;
      u.lineWidth = 3.2 * S; u.strokeStyle = b.warn ? '#3a0010' : '#1a1028'; u.strokeText(b.text, X, Y - 3.5 * S);
      u.fillStyle = col; u.fillText(b.text, X, Y - 3.5 * S);
      if (b.sub) {
        u.font = `bold ${Math.round(5.6 * S)}px ${JFONT}`;
        u.lineWidth = 2 * S; u.strokeStyle = '#1a1028'; u.strokeText(b.sub, X, Y + 9 * S);
        u.fillStyle = '#f2e9ff'; u.fillText(b.sub, X, Y + 9 * S);
      }
      u.restore();
    }
  };

  // ロボのセリフの吹き出し(高解像度のいちばん上のキャンバス。ロボについていく)
  function drawPuffs(u, S) {
    if (!puffs.length) return;
    const off = FX.offset();
    u.save();
    u.textAlign = 'center'; u.textBaseline = 'middle';
    for (const p of puffs) {
      const r = p.robot, rx = r ? r.x : p.x, ry = r ? r.y : p.y;
      const inK = Math.min(1, p.t / 0.12), outK = Math.max(0, (p.t - (p.life - 0.25)) / 0.25);
      const pop = inK < 1 ? 0.6 + inK * 0.55 : 1.15 - Math.min(0.15, (p.t - 0.12) * 1.5);
      const X = (px(rx) + off.x) * S, Y = (py(ry) - 24 + off.y - Math.min(4, p.t * 6)) * S;
      u.globalAlpha = 1 - outK;
      u.font = `bold ${Math.round(5.4 * S * pop)}px ${JFONT}`;
      const w = u.measureText(p.text).width + 6 * S, h = 9 * S * pop;
      u.fillStyle = '#1a1028'; roundRect(u, X - w / 2 - S * 0.7, Y - h / 2 - S * 0.7, w + S * 1.4, h + S * 1.4, h / 2 + S);
      u.beginPath(); u.moveTo(X - 2 * S, Y + h / 2); u.lineTo(X + 1 * S, Y + h / 2 + 4 * S); u.lineTo(X + 3 * S, Y + h / 2); u.fill();
      u.fillStyle = '#ffffff'; roundRect(u, X - w / 2, Y - h / 2, w, h, h / 2);
      u.beginPath(); u.moveTo(X - 1.2 * S, Y + h / 2 - S * 0.5); u.lineTo(X + 0.9 * S, Y + h / 2 + 2.6 * S); u.lineTo(X + 2.2 * S, Y + h / 2 - S * 0.5); u.fill();
      u.fillStyle = '#2a2040'; u.fillText(p.text, X, Y + S * 0.3);
    }
    u.restore();
  }
  function roundRect(u, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    u.beginPath(); u.moveTo(x + r, y); u.arcTo(x + w, y, x + w, y + h, r); u.arcTo(x + w, y + h, x, y + h, r); u.arcTo(x, y + h, x, y, r); u.arcTo(x, y, x + w, y, r); u.closePath(); u.fill();
  }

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
