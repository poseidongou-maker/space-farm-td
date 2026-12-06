// 描画・入力・HUD・ダイアログ・デバッグ・自動テスト。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game;
  const T = C.TILE;
  const $ = (id) => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  const ui = $('ui'), uctx = ui.getContext('2d');
  const Q = new URLSearchParams(location.search);
  let S = 2;                       // 拡大率
  let tool = null, toolArg = null; // 選択中の道具
  let hover = null;                // マウス下のマス
  let showFsm = Q.has('debug') || Q.has('labels');
  let clock = 0;
  const errors = (SF.errors = []);
  window.addEventListener('error', (e) => { errors.push(String(e.message)); });

  // ---------- 座標 ----------
  const px = (x) => Math.round(x * T);
  const py = (y) => Math.round(C.TOP + y * T + 7);

  // ---------- スプライトが無いときの代わりの絵 ----------
  const FB = {
    robot: '#e09a3c', clone: '#c8b04a', guide: '#80f0ff', turnip: '#efe6ff', corn: '#f0d040', tomato: '#ff5060', melon: '#80ffd0',
    bug: '#7cd04a', beetle: '#5a6aa8', crow: '#463a66', queen: '#c0ff40', sprinkler: '#4aa0ff', scarecrow: '#ffb040', tractor: '#d04a3a',
    rocket: '#e0e0f0', solar: '#3060c0', battery: '#50d080', filter: '#60c0e0', refinery: '#a07050', cloner: '#c070e0', house: '#d08860',
    generator: '#806040', pole: '#a0a0a0',
  };
  function fallback(variant, state, t, x, y, flip) {
    let col = FB[variant] || '#f0f', w = 10, h = 11, dy = 0, alpha = 1;
    if (variant === 'house') { w = 28; h = 22; }
    if (variant === 'queen') { w = 22; h = 16; }
    if (variant === 'rocket') { w = 8; h = 26; if (state === 'launch') dy = -t * 60; if (state === 'land') dy = -Math.max(0, 1 - t) * 60; }
    if (variant === 'pole') { w = 3; h = 14; }
    if (['turnip', 'corn', 'tomato', 'melon'].includes(variant)) {
      [w, h] = ({ seed: [4, 2], sprout: [4, 5], grown: [9, 9], ripe: [11, 11], eaten: [8, 3] })[state] || [w, h];
      if (state === 'seed') col = '#5a3a22'; if (state === 'sprout') col = '#6ad040'; if (state === 'eaten') col = '#6a5a40';
    }
    if (state === 'off' || state === 'charge') alpha = 0.55;
    if (state === 'hit' || (state === 'fire' && t < 0.15)) col = '#ffffff';
    if (state === 'die') { alpha = Math.max(0.1, 1 - t * 2); h = Math.max(2, h * (1 - t * 2)); }
    if (state === 'walk' || state === 'float') dy = Math.round(Math.sin(t * 10) * 1);
    if (state === 'eat' || state === 'work' || state === 'punch') dy = Math.round(Math.sin(t * 25) * 1.5);
    if (state === 'happy') dy = -Math.abs(Math.sin(t * 8)) * 5;
    if (state === 'busy') dy = Math.round(Math.sin(t * 30));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#0006'; ctx.fillRect(x - w / 2, y - 2, w, 2);
    ctx.fillStyle = col; ctx.fillRect(Math.round(x - w / 2), Math.round(y - h + dy), w, h);
    // 目(生き物)
    if (['robot', 'clone', 'guide', 'bug', 'beetle', 'crow', 'queen'].includes(variant) && state !== 'die') {
      ctx.fillStyle = variant === 'robot' || variant === 'clone' || variant === 'guide' ? '#2a2232' : '#ff3030';
      const ex = flip ? x - w / 2 + 2 : x + w / 2 - 4;
      ctx.fillRect(Math.round(ex), Math.round(y - h + dy + 3), 2, 2);
    }
    if (state === 'charge' && Math.floor(t * 3) % 2) { ctx.fillStyle = '#80c0ff'; ctx.fillRect(x - 1, y - h - 5, 3, 4); }
    if (state === 'alarm' && Math.floor(t * 6) % 2) { ctx.fillStyle = '#ff4040'; ctx.fillRect(x - 1, y - h - 6, 3, 4); }
    if (state === 'armed') { ctx.fillStyle = '#ffff80'; ctx.fillRect(x - 1, y - h - 2, 2, 2); }
    ctx.globalAlpha = 1;
  }
  // FSM のアニメを描く。アニメが無い場合は代わりの絵。anim が null なら描かない。
  function drawFsm(fsm, x, y, flip) {
    const ref = fsm.anim;
    if (!ref) return;
    if (SF.getAnim(ref)) SF.drawSprite(ctx, ref, fsm.t, x, y, 1, flip);
    else fallback(fsm.variant, fsm.state, fsm.t, x, y, flip);
  }
  const TILE_FB = { waste: '#5a3d50', plain: '#7a4f38', rich: '#5a3a2c', best: '#3c2a40', path: '#b09078', water: '#305e98' };
  function drawTile(name, tx, ty) {
    const ref = 'tile.' + name, x = tx * T, y = C.TOP + ty * T;
    if (SF.getAnim(ref)) { SF.drawSprite(ctx, ref, 0, x + 8, y + 16); return; }
    ctx.fillStyle = TILE_FB[name]; ctx.fillRect(x, y, T, T);
    ctx.fillStyle = '#0000001a'; ctx.fillRect(x, y + 15, T, 1); ctx.fillRect(x + 15, y, 1, T);
    if (name === 'rich' || name === 'best') { ctx.fillStyle = name === 'best' ? '#d0a0ff' : '#a07a50'; ctx.fillRect(x + 4, y + 5, 1, 1); ctx.fillRect(x + 11, y + 10, 1, 1); }
    if (name === 'plain' || name === 'rich' || name === 'best') { ctx.fillStyle = '#00000022'; for (let i = 3; i < 16; i += 4) ctx.fillRect(x, y + i, T, 1); }
    if (name === 'waste') { ctx.fillStyle = '#6e4c63'; ctx.fillRect(x + 3, y + 4, 2, 1); ctx.fillRect(x + 10, y + 11, 3, 1); }
    if (name === 'water') { ctx.fillStyle = '#5a90d0'; ctx.fillRect(x + 3 + ((clock * 4) | 0) % 8, y + 6, 4, 1); }
  }

  // ---------- 描画 ----------
  function render() {
    const night = G.phase === 'night' || (G.phase === 'reward');
    // 背景(夕暮れの異星)
    const g = ctx.createLinearGradient(0, 0, 0, C.H);
    g.addColorStop(0, '#2a1a4a'); g.addColorStop(0.5, '#6a2f5a'); g.addColorStop(1, '#d0705a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
    // 地面
    for (const row of G.tiles) for (const t of row) {
      const name = t.type === 'path' ? 'path' : t.type === 'water' ? 'water' : t.type === 'house' ? 'plain' : C.soilTiles[t.soil];
      drawTile(name, t.x, t.y);
    }
    // 道の方向(左端の入口)
    ctx.fillStyle = '#ff606088'; ctx.fillRect(0, C.TOP + C.path[0][1] * T + 6, 3, 4);
    // 電線
    ctx.lineWidth = 1;
    for (const b of G.buildings()) {
      if (b.wireFrom) { ctx.strokeStyle = night ? '#ffe08080' : '#ffe080a0'; ctx.beginPath(); ctx.moveTo(px(b.x + 0.5) + 0.5, py(b.y + 0.5) - 10); ctx.lineTo(px(b.wireFrom.x + 0.5) + 0.5, py(b.wireFrom.y + 0.5) - 10); ctx.stroke(); }
    }
    // 選択中の道具のプレビュー
    if (hover && G.phase === 'day' && tool) {
      const ok = !G.check(tool, hover.x, hover.y, toolArg);
      ctx.strokeStyle = ok ? '#80ff80' : '#ff6060'; ctx.strokeRect(hover.x * T + 0.5, C.TOP + hover.y * T + 0.5, T - 1, T - 1);
      const d = tool === 'build' && C.buildings[toolArg];
      if (d && d.kind === 'trap') circle(hover.x + 0.5, hover.y + 0.5, d.range + G.relics.range + 0.5, '#80ff8060');
      if (d && (d.kind === 'trap' || d.kind === 'pole')) {
        // 電線の届く範囲を表示
        for (const b of G.buildings()) if (C.buildings[b.type].source || (b.type === 'pole' && b.connected)) circle(b.x + 0.5, b.y + 0.5, C.wireRange, '#ffe08040');
        circle(C.house.x + 1, C.house.y + 1, C.wireRange, '#ffe08040');
      }
    } else if (hover) { ctx.strokeStyle = '#ffffff60'; ctx.strokeRect(hover.x * T + 0.5, C.TOP + hover.y * T + 0.5, T - 1, T - 1); }
    // エンティティ(y順)
    const items = [];
    for (const b of G.buildings()) items.push([b.y + 0.9, () => { if (b.fsm) drawFsm(b.fsm, px(b.x + 0.5), py(b.y + 0.5)); else fallback('pole', 'on', clock, px(b.x + 0.5), py(b.y + 0.5)); }]);
    for (const c of G.crops()) items.push([c.y + 0.5, () => { drawFsm(c.fsm, px(c.x + 0.5), py(c.y + 0.5)); if (c.thirsty) { ctx.fillStyle = '#60b0ff'; ctx.fillRect(px(c.x + 0.5) + 4, py(c.y + 0.5) - 14, 2, 3); } }]);
    items.push([C.house.y + 1.9, () => { drawFsm(G.houseFsm, px(C.house.x + 1), py(C.house.y + 1.5)); if (G.houseHitT > 0) { ctx.fillStyle = '#ff000060'; ctx.fillRect(C.house.x * T, C.TOP + C.house.y * T, 2 * T, 2 * T); } }]);
    items.push([C.cloner.y + 0.9, () => drawFsm(G.clonerFsm, px(C.cloner.x + 0.5), py(C.cloner.y + 0.5))]);
    items.push([C.rocketPad.y + 1.9, () => { ctx.fillStyle = '#40384a'; ctx.fillRect(C.rocketPad.x * T + 2, py(C.rocketPad.y + 1.5) - 2, 12, 3); drawFsm(G.rocket.fsm, px(C.rocketPad.x + 0.5), py(C.rocketPad.y + 1.5)); }]);
    for (const r of G.robots) items.push([r.y, () => drawFsm(r.fsm, px(r.x), py(r.y), r.flip)]);
    for (const e of G.enemies) items.push([e.y + (e.d.fly ? 5 : 0), () => {
      const big = e.kind === 'queen';
      drawFsm(e.fsm, px(e.x), py(e.y), e.flip);
      if (e.hp > 0 && e.hp < e.maxHp) { const w = big ? 24 : 12, x = px(e.x) - w / 2, y = py(e.y) - (big ? 30 : 16); ctx.fillStyle = '#300'; ctx.fillRect(x, y, w, 2); ctx.fillStyle = '#f44'; ctx.fillRect(x, y, Math.ceil(w * e.hp / e.maxHp), 2); }
    }]);
    items.push([99, () => drawFsm(G.guide.fsm, px(G.guide.x), py(G.guide.y) + Math.round(Math.sin(clock * 2) * 2))]);
    items.sort((a, b) => a[0] - b[0]);
    for (const [, fn] of items) fn();
    // 射撃の線
    for (const b of G.buildings()) if (b.shot) { ctx.strokeStyle = '#a0e0ff'; ctx.beginPath(); ctx.moveTo(px(b.x + 0.5), py(b.y + 0.5) - 10); ctx.lineTo(px(b.shot.x), py(b.shot.y) - 6); ctx.stroke(); }
    // エフェクト
    for (const f of G.fx) {
      if (SF.getAnim(f.ref)) SF.drawSprite(ctx, f.ref, f.t, px(f.x), py(f.y));
      else { const r = 2 + f.t * 12; ctx.strokeStyle = f.ref === 'fx.coin' ? '#ffd040' : f.ref === 'fx.poison' ? '#c060ff' : f.ref === 'fx.splash' ? '#80c0ff' : '#fff080'; ctx.globalAlpha = Math.max(0, 1 - f.t * 1.5); ctx.strokeRect(px(f.x) - r / 2, py(f.y) - 6 - r / 2, r, r); ctx.globalAlpha = 1; }
    }
    // 夜の暗さとワナ・目の光
    if (night) {
      ctx.fillStyle = 'rgba(8, 4, 40, 0.6)'; ctx.fillRect(0, 0, C.W, C.H);
      ctx.globalCompositeOperation = 'lighter';
      for (const b of G.buildings()) if (b.fsm && b.fsm.entityId === 'trap' && b.fsm.state !== 'off') glow(px(b.x + 0.5), py(b.y + 0.5) - 6, 14 + (b.fsm.state === 'fire' ? 6 : 0), b.type === 'scarecrow' ? '255,180,60' : b.type === 'tractor' ? '255,90,60' : '90,170,255');
      glow(px(C.house.x + 1), py(C.house.y + 1) - 8, 22, '255,200,120');
      glow(px(G.guide.x), py(G.guide.y) - 6, 10, '120,240,255');
      ctx.globalCompositeOperation = 'source-over';
      for (const e of G.enemies) if (e.hp > 0) { ctx.fillStyle = '#ff3040'; const x = px(e.x) + (e.flip ? -3 : 1), y = py(e.y) - (e.kind === 'queen' ? 14 : 8); ctx.fillRect(x, y, 1, 1); ctx.fillRect(x + 2, y, 1, 1); }
      for (const b of G.buildings()) if (b.fsm && b.fsm.entityId === 'trap' && b.fsm.state !== 'off') { ctx.fillStyle = '#ffff90'; ctx.fillRect(px(b.x + 0.5), py(b.y + 0.5) - 13, 1, 1); }
    }
  }
  function circle(x, y, r, col) { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(px(x), C.TOP + y * T, r * T, 0, Math.PI * 2); ctx.stroke(); }
  function glow(x, y, r, rgb) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},0.55)`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 高解像度の文字(ダメージ数値・FSMラベル)
  function renderUi() {
    uctx.clearRect(0, 0, ui.width, ui.height);
    uctx.textAlign = 'center'; uctx.textBaseline = 'bottom';
    uctx.font = `bold ${Math.round(5.5 * S)}px sans-serif`;
    for (const f of G.floats) {
      uctx.globalAlpha = Math.max(0, 1 - f.t / 1.2);
      uctx.lineWidth = 3; uctx.strokeStyle = '#000'; uctx.strokeText(f.text, f.x * T * S, (C.TOP + f.y * T - f.t * 10) * S);
      uctx.fillStyle = f.color; uctx.fillText(f.text, f.x * T * S, (C.TOP + f.y * T - f.t * 10) * S);
    }
    uctx.globalAlpha = 1;
    if (showFsm) {
      uctx.font = `${Math.max(9, Math.round(3.6 * S))}px monospace`;
      const lab = (fsm, x, y) => {
        if (!fsm) return;
        const miss = fsm.anim && !SF.getAnim(fsm.anim);
        const s = fsm.state + (fsm.anim ? ' [' + fsm.anim + ']' : ' [null]');
        const X = x * T * S, Y = (C.TOP + y * T) * S;
        uctx.fillStyle = '#000a'; const w = uctx.measureText(s).width; uctx.fillRect(X - w / 2 - 2, Y - 12, w + 4, 12);
        uctx.fillStyle = miss ? '#ff8080' : '#a0ffa0'; uctx.fillText(s, X, Y);
      };
      for (const b of G.buildings()) lab(b.fsm, b.x + 0.5, b.y - 0.1);
      for (const c of G.crops()) lab(c.fsm, c.x + 0.5, c.y + 0.1);
      for (const r of G.robots) lab(r.fsm, r.x, r.y - 0.7);
      for (const e of G.enemies) lab(e.fsm, e.x, e.y - 0.9);
      lab(G.houseFsm, C.house.x + 1, C.house.y - 0.3); lab(G.clonerFsm, C.cloner.x + 0.5, C.cloner.y - 0.1);
      lab(G.rocket.fsm, C.rocketPad.x + 0.5, C.rocketPad.y - 0.6); lab(G.guide.fsm, G.guide.x, G.guide.y - 0.9);
    }
    // マスの情報
    if (hover && G.phase === 'day' && !tool) {
      const t = G.tile(hover.x, hover.y); if (!t) return;
      let s = t.type === 'path' ? '敵の通り道' : t.type === 'water' ? '池' : t.type === 'house' ? '母屋の敷地' : C.soilNames[t.soil];
      if (t.b) s += ' / ' + C.buildings[t.b.type].name + (C.buildings[t.b.type].kind === 'trap' ? (t.b.connected ? '(通電)' : '(電線なし)') : '');
      if (t.c) { const cd = C.crops[t.c.crop]; s += ' / ' + cd.name + ' ' + t.c.days + '/' + cd.days + '日' + (t.c.thirsty ? '(水不足)' : ''); }
      uctx.font = `${Math.round(5 * S)}px sans-serif`; const w = uctx.measureText(s).width;
      let X = (hover.x * T + 8) * S, Y = (C.TOP + hover.y * T - 2) * S; X = Math.max(w / 2 + 4, Math.min(ui.width - w / 2 - 4, X)); if (Y < 30 * S) Y += 22 * S;
      uctx.fillStyle = '#000c'; uctx.fillRect(X - w / 2 - 4, Y - 6 * S, w + 8, 6.5 * S); uctx.fillStyle = '#fff'; uctx.fillText(s, X, Y);
    }
  }

  // ---------- HUD ----------
  let lastHud = '';
  function hud() {
    const sep = '<span class="sep">|</span>';
    const phase = G.phase === 'night' ? '夜' : '昼';
    const gen = G.count('solar') * C.buildings.solar.gen, use = G.robots.length * C.robotPowerPerDay + G.count('filter') * C.buildings.filter.power;
    const plantedN = G.crops().length;
    const rk = G.rocket.fsm.state === 'idle' ? '待機' : G.rocket.fsm.state === 'away' ? `${G.rocket.market.name}へ(あと${G.rocket.daysLeft}日)` : '…';
    const seeds = Object.keys(C.crops).map((k) => C.crops[k].name.replace(/(ルナ|スター|ネビュラ|クリスタル)/, '') + '<b>' + G.seeds[k] + '</b>').join(' ');
    const l1 = `<b>${G.day}日目</b> シーズン${G.season()}(${phase})${G.isBossDay() ? ' <span class="warn">ボスの日</span>' : ''}${sep}AP <b>${G.ap}/${G.apMax}</b>${sep}お金 <b>${G.money}C</b>${sep}電力 <b>${Math.floor(G.power)}/${G.powerCap()}</b>(発電+${gen}/日 使用${use}/日${G.phase === 'night' ? ' 夜のワナ' + G.nightDemand() + '/' + C.trapPowerPeriod + '秒' : ''})${sep}浄水 <b${G.water < plantedN ? ' class="warn"' : ''}>${G.water}</b>(畑${plantedN})${sep}肥料 <b>${G.fert}</b>${sep}燃料 <b>${G.fuel}</b>${sep}母屋HP <b${G.houseHp < 8 ? ' class="warn"' : ''}>${G.houseHp}/${G.houseMax}</b>`;
    const l2 = `タネ: ${seeds}${sep}倉庫の野菜 <b>${G.storage.length}</b>${sep}ロケット: ${rk}${sep}撃破 <b>${G.kills}</b>${G.phase === 'night' ? sep + '残りの敵 <b>' + (G.spawnQueue.length + G.liveEnemies().length) + '</b> 速度 x' + G.speed : ''}`;
    const h = l1 + '<br>' + l2;
    if (h !== lastHud) { $('hud').innerHTML = h; lastHud = h; }
    const toast = $('toast');
    if (G.toastT > 0) { toast.style.display = 'block'; if (toast.textContent !== G.toastMsg) toast.textContent = G.toastMsg; } else toast.style.display = 'none';
    const talk = $('talk'), tt = $('talkText');
    if (tt.textContent !== (G.guide.text || '…')) tt.textContent = G.guide.text || '…';
    talk.classList.toggle('alarm', G.guide.fsm.state === 'alarm');
    talk.classList.toggle('empty', !G.guide.text);
  }

  // ---------- ツールバー ----------
  const TOOLS = [
    ['till', '耕す', 'Q'], ['fert', '肥料', 'W'], ['plant', 'タネまき', 'E'], ['harvest', '収穫', 'R'], ['build', '建設', 'B'],
  ];
  const CMDS = [
    ['rocket', 'ロケット出荷'], ['refine', '精製'], ['clone', 'クローン作成'], ['buyfert', '肥料購入 ' + C.fertPrice + 'C'], ['guard', ''], ['night', '夜にする'],
  ];
  let lastBar = '';
  function toolbar() {
    const key = [G.phase, tool, toolArg, G.speed, G.guardOn, G.money, G.unlocked.join(), JSON.stringify(G.seeds)].join('|');
    if (key === lastBar) return; lastBar = key;
    const day = G.phase === 'day';
    const tb = $('tools'); tb.innerHTML = '';
    for (const [id, name, k] of TOOLS) btn(tb, `${name}<small>${k}</small>`, () => setTool(tool === id ? null : id), !day, tool === id);
    for (const [id, name] of CMDS) {
      if (id === 'guard') { btn(tb, 'ロボ見張り: ' + (G.guardOn ? 'ON' : 'OFF'), () => { G.guardOn = !G.guardOn; lastBar = ''; }, G.phase !== 'day'); continue; }
      const b = btn(tb, name, () => cmd(id), !day);
      if (id === 'night') b.classList.add('night');
    }
    const sub = $('sub'); sub.innerHTML = '';
    if (G.phase === 'night') {
      sub.append('夜の速度: ');
      for (const sp of [1, 2, 4]) btn(sub, 'x' + sp, () => { G.speed = sp; lastBar = ''; }, false, G.speed === sp);
      sub.append(' 敵は左端から道を通って母屋へ。ワナは自動で攻撃します。');
    } else if (tool === 'plant') {
      for (const k of Object.keys(C.crops)) { const c = C.crops[k]; btn(sub, `${c.name}(${G.seeds[k]})<small>${c.days}日 ${c.price}C ${C.soilNames[c.soil]}</small>`, () => { toolArg = k; lastBar = ''; }, G.seeds[k] < 1, toolArg === k); }
    } else if (tool === 'build') {
      for (const k of C.buildMenu) {
        const d = C.buildings[k], locked = d.kind === 'trap' && !G.unlocked.includes(k);
        const b = btn(sub, `${d.name}<small>${locked ? '未解放' : d.cost + 'C'}</small>`, () => { toolArg = k; lastBar = ''; }, locked || G.money < d.cost, toolArg === k);
        b.title = d.kind === 'trap' ? `ダメージ${d.dmg} 間隔${d.interval || '-'}秒 射程${d.range} 夜の電力${d.nightPower}${d.slow ? ' 減速30%' : ''}` : d.note;
      }
    } else if (day) sub.append(tool ? '' : '道具を選んでマスをクリック。右クリック/Escで解除。各行動 1AP。');
  }
  function btn(parent, html, fn, disabled, on) {
    const b = document.createElement('button'); b.innerHTML = html; b.disabled = !!disabled; if (on) b.classList.add('on');
    b.onclick = fn; parent.append(b); return b;
  }
  function setTool(t) {
    tool = t; toolArg = t === 'plant' ? (Object.keys(C.crops).find((k) => G.seeds[k] > 0) || null) : t === 'build' ? (toolArg && C.buildings[toolArg] ? toolArg : 'solar') : null;
    lastBar = '';
  }
  function cmd(id) {
    if (id === 'night') { setTool(null); G.startNight(); }
    if (id === 'refine') G.refine();
    if (id === 'clone') G.makeClone();
    if (id === 'buyfert') G.buyFert();
    if (id === 'rocket') { const e = G.checkRocket(); if (e) G.toast(e); else rocketModal(); }
    lastBar = '';
  }

  // ---------- ダイアログ ----------
  let modalKey = '';
  function modal(html, key) {
    const m = $('modal');
    if (!html) { m.classList.add('hidden'); modalKey = ''; return; }
    if (modalKey === key) return; modalKey = key;
    m.innerHTML = '<div class="box">' + html + '</div>'; m.classList.remove('hidden');
  }
  function onClick(sel, fn) { const el = $('modal').querySelectorAll(sel); el.forEach((e, i) => (e.onclick = () => fn(i))); }
  function rocketModal() {
    const { items, value } = G.rocketInfo();
    const cnt = {}; for (const it of items) cnt[it.crop] = (cnt[it.crop] || 0) + 1;
    modal(`<h2>ロケット出荷</h2><p>積む野菜: ${Object.entries(cnt).map(([k, n]) => C.crops[k].name + '×' + n).join('、')}(最大${C.rocket.capacity}個)</p>
      <p>燃料${C.rocket.fuel}・1AP を使います。どの市場へ?</p><div class="cards">` +
      C.rocket.markets.map((m) => `<button class="card mk"><b>${m.name}</b>往復${m.days}日<br>見込み ${Math.round(value * m.mult)}C</button>`).join('') +
      `</div><button class="big cancel">やめる</button>`, 'rocket');
    G.modalOpen = 'rocket';
    onClick('.mk', (i) => { modal(null); G.modalOpen = null; G.launch(C.rocket.markets[i].id); });
    onClick('.cancel', () => { modal(null); G.modalOpen = null; });
  }
  function modals() {
    if (G.modalOpen === 'rocket') return;
    if (G.phase === 'title') {
      modal(`<h1>スペースファーム</h1><p>荒れた星で野菜を育て、ロケットで売り、夜は害獣から母屋を守る。</p>
        <p>作業ロボ「タガヤ1号」と解説ロボ「メモリ」の宇宙農場プロトタイプ</p><button class="big start">はじめる</button>
        <p style="opacity:.6;font-size:12px">F1 / 右下ボタン: デバッグ  |  Q W E R B: 道具  |  N: 夜にする</p>`, 'title');
      onClick('.start', () => { modal(null); G.newRun(); lastBar = ''; });
    } else if (G.phase === 'reward') {
      modal(`<h2>シーズン${G.season()} クリア!報酬をひとつ選ぶメモ</h2><div class="cards">` +
        G.rewardChoices.map((r) => `<button class="card rw"><b>${r.name}</b>${r.desc}</button>`).join('') + '</div>', 'reward' + G.day);
      onClick('.rw', (i) => { modal(null); G.takeReward(G.rewardChoices[i]); lastBar = ''; });
    } else if (G.phase === 'over') {
      const r = G.result;
      modal(`<h2>母屋がこわれた…ゲームオーバー</h2><table>
        <tr><td>生き延びた日数</td><td>${r.days}日</td></tr><tr><td>売上の合計</td><td>${r.sales}C</td></tr>
        <tr><td>倒した敵</td><td>${r.kills}匹(ボス${r.bosses})</td></tr><tr><td>研究ポイント</td><td>${r.research}(日数+ボス×${C.researchPerBoss})</td></tr></table>
        <p style="opacity:.7">「研究ポイントで次のランを強化」は未実装メモ。</p><button class="big again">もう一度</button>`, 'over');
      onClick('.again', () => { modal(null); G.newRun(); lastBar = ''; });
    } else modal(null);
  }

  // ---------- デバッグ ----------
  const dbg = $('debug');
  function toggleDebug() { dbg.classList.toggle('hidden'); buildDebug(); }
  function buildDebug() {
    dbg.innerHTML = '<b>デバッグ</b><br>';
    const add = (label, fn) => btn(dbg, label, () => { fn(); lastBar = ''; buildDebug(); });
    add('お金 +100', () => (G.money += 100));
    add('AP +5', () => (G.ap += 5));
    add('夜へスキップ', () => G.startNight());
    add('昼をスキップ(夜なし)', () => { if (G.phase === 'day') G.startDay(); });
    add('敵を全滅', () => G.skipNight());
    add('ボスの日へ', () => { if (G.phase === 'day') { G.day = Math.ceil(G.day / C.bossEvery) * C.bossEvery; } });
    add('タネ・肥料 +5', () => { for (const k in G.seeds) G.seeds[k] += 5; G.fert += 5; });
    add('全ワナ解放', () => { G.unlocked = Object.keys(C.buildings).filter((k) => C.buildings[k].kind === 'trap'); });
    add('母屋HP 1', () => (G.houseHp = 1));
    add('FSMラベル: ' + (showFsm ? 'ON' : 'OFF'), () => (showFsm = !showFsm));
    const v = SF.validate(), miss = Object.keys(SF.data.sprites || {}).length;
    const pre = document.createElement('pre');
    pre.textContent = `スプライト数: ${miss}\nSF.validate(): ${v.length}件\n` + v.slice(0, 30).join('\n') + (errors.length ? '\nJSエラー:\n' + errors.join('\n') : '');
    dbg.append(pre);
  }

  // ---------- 入力 ----------
  function tileAt(ev) {
    const r = cv.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * C.W, y = ((ev.clientY - r.top) / r.height) * C.H;
    const tx = Math.floor(x / T), ty = Math.floor((y - C.TOP) / T);
    return tx >= 0 && ty >= 0 && tx < C.COLS && ty < C.ROWS ? { x: tx, y: ty } : null;
  }
  cv.addEventListener('mousemove', (e) => (hover = tileAt(e)));
  cv.addEventListener('mouseleave', () => (hover = null));
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); setTool(null); });
  cv.addEventListener('click', (e) => {
    const t = tileAt(e); if (!t || G.phase !== 'day') return;
    if (!tool) { const tl = G.tile(t.x, t.y); if (tl.c && (tl.c.fsm.state === 'grown' || tl.c.fsm.state === 'ripe')) G.act('harvest', t.x, t.y); return; }
    G.act(tool, t.x, t.y, toolArg); lastBar = '';
  });
  $('talk').addEventListener('click', () => { if (!G.guide.sticky) G.guide.textT = 0; });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1') { e.preventDefault(); toggleDebug(); return; }
    if (e.key === 'Escape') setTool(null);
    if (G.phase !== 'day' && G.phase !== 'night') return;
    const k = e.key.toUpperCase();
    const t = TOOLS.find((x) => x[2] === k); if (t && G.phase === 'day') setTool(tool === t[0] ? null : t[0]);
    if (k === 'N') cmd('night');
    if (G.phase === 'night' && '124'.includes(e.key)) { G.speed = +e.key; lastBar = ''; }
  });
  const db = document.createElement('button'); db.id = 'dbgBtn'; db.textContent = 'デバッグ'; db.onclick = toggleDebug; document.body.append(db);

  function resize() {
    const tbH = 80;
    S = Math.max(1, Math.floor(Math.min(window.innerWidth / C.W, (window.innerHeight - tbH) / C.H)));
    document.documentElement.style.setProperty('--s', S);
    ui.width = C.W * S; ui.height = C.H * S;
  }
  window.addEventListener('resize', resize);

  // ---------- ループ ----------
  let last = performance.now();
  // ?step=1 のときは setTimeout の固定ステップで進める(ヘッドレスの virtual-time 用。画面は更新されないことがある)
  const fixedStep = Q.has('step') ? 1 / 30 : 0;
  const nextFrame = (f) => (fixedStep ? setTimeout(() => f(0), 1000 / 30) : requestAnimationFrame(f));
  function frame(now) {
    const dt = fixedStep || Math.min(0.1, (now - last) / 1000); last = now; clock += dt;
    try {
      G.update(dt);
      render(); renderUi(); hud(); toolbar(); modals();
    } catch (err) { errors.push(String(err && err.stack || err)); console.error(err); if (errors.length > 50) return; }
    if (Q.get('auto')) document.body.dataset.state = JSON.stringify({ phase: G.phase, day: G.day, hp: G.houseHp, kills: G.kills, money: G.money, enemies: G.enemies.length, nightT: G.nightT, clock, errors });
    nextFrame(frame);
  }

  // ---------- 自動テスト(?auto=day / night / boss / over / full) ----------
  // 例: index.html?auto=night&debug=1 → 建設・耕す・タネまき → 夜(4倍速)
  function autoPlay(mode) {
    G.newRun();
    const A = G.act;
    A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('plant', 23, 6, 'corn');
    if (mode === 'day') { G.money += 200; G.ap += 4; A('build', 21, 8, 'sprinkler'); A('build', 18, 5, 'pole'); A('build', 15, 6, 'sprinkler'); A('build', 18, 9, 'scarecrow'); return; }
    G.money += 300;
    G.ap += 6;
    A('build', 21, 8, 'sprinkler'); A('build', 23, 8, 'sprinkler'); A('build', 18, 9, 'scarecrow'); A('build', 18, 5, 'pole'); A('build', 15, 6, 'sprinkler'); A('build', 15, 2, 'sprinkler');
    if (mode === 'night') { G.startNight(); G.speed = 2; return; }
    if (mode === 'reward') { G.day = 7; G.bosses = 1; G.phase = 'reward'; G.rewardChoices = G.rollRewards(); return; }
    if (mode === 'over') { G.day = 9; G.bosses = 1; G.totalSales = 640; G.kills = 57; G.gameOver(); return; }
    // 複数日を自動で進める
    let step = 0;
    const iv = setInterval(() => {
      if (G.phase === 'day') {
        step++;
        for (const c of G.crops()) if (c.fsm.state === 'grown' || c.fsm.state === 'ripe') A('harvest', c.x, c.y);
        for (const [x, y] of C.startPlain) if (!G.tile(x, y).c && G.seeds.turnip > 0) A('plant', x, y, 'turnip');
        if (G.storage.length >= 3 && G.rocket.fsm.state === 'idle') G.launch('near');
        if (mode === 'boss' && G.day < 7) { G.day = 7; }
        if (mode === 'over') G.houseHp = 2;
        G.startNight(); G.speed = 4;
      } else if (G.phase === 'reward') { if (mode !== 'boss') G.takeReward(G.rewardChoices[0]); else clearInterval(iv); }
      else if (G.phase === 'over') clearInterval(iv);
    }, 400);
  }

  resize();
  if (Q.get('auto')) autoPlay(Q.get('auto'));
  else { G.newRun(); G.phase = 'title'; }
  if (Q.has('debug')) toggleDebug();
  nextFrame(frame);
})();
