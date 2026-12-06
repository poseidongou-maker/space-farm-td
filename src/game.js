// ゲーム本体のロジック(盤面・昼の行動・夜の戦闘)。描画と入力は game-ui.js。
(function () {
  const SF = window.SF, C = SF.CFG;
  const G = (SF.game = {});
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const rnd = (n) => Math.floor(Math.random() * n);

  // ---- エンティティ共通: FSM の更新。アニメが無い場合でも auto を進める(スプライト未作成でも遊べるように) ----
  G.FALLBACK_AUTO = 0.35; // 秒
  function tickFsm(fsm, dt) {
    if (!fsm) return;
    fsm.update(dt);
    const n = fsm.node;
    if (n && n.auto && fsm.anim && !SF.getAnim(fsm.anim) && fsm.t >= G.FALLBACK_AUTO) fsm.send(n.auto);
  }
  G.tickFsm = tickFsm;

  // ---- イベント: 演出(fx.js)と音(audio.js)はここから受け取る。ロジックは音や絵を直接さわらない ----
  const listeners = {};
  G.on = function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); };
  G.emit = function (ev, data) { for (const fn of listeners[ev] || []) { try { fn(data || {}); } catch (e) { (SF.errors || []).push('emit ' + ev + ': ' + e.message); } } };

  // ---- 状態の初期化 ----
  G.newRun = function () {
    const s = C.start;
    Object.assign(G, {
      phase: 'day',          // day / night / reward / over / title
      day: 1, ap: 0, apMax: 0,
      money: s.money, power: s.power, water: s.water, fert: s.fert, fuel: s.fuel,
      houseHp: s.houseHp, houseMax: s.houseHp,
      seeds: Object.assign({}, s.seeds),
      unlocked: s.unlockedTraps.slice(),
      relics: { price: 0, ap: 0, range: 0 },
      storage: [],           // 倉庫の野菜 {crop, mult}
      kills: 0, totalSales: 0, bosses: 0,
      tilled: 0, planted: 0, // チュートリアル判定用
      robots: [], enemies: [], fx: [], floats: [], spawnQueue: [], shots: [],
      spawnT: 0, nightT: 0, speed: 1, guardOn: true, bossAlive: false, bossKilledTonight: false,
      cloning: false, log: [], tutCur: null, modalOpen: null,
    });
    // 盤面
    G.tiles = [];
    for (let y = 0; y < C.ROWS; y++) { const row = []; for (let x = 0; x < C.COLS; x++) row.push({ x, y, soil: 0, type: 'soil', b: null, c: null }); G.tiles.push(row); }
    G.pathPts = [];
    for (let i = 0; i < C.path.length - 1; i++) {
      let [x0, y0] = C.path[i]; const [x1, y1] = C.path[i + 1];
      const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
      while (true) { G.tiles[y0][x0].type = 'path'; if (x0 === x1 && y0 === y1) break; x0 += dx; y0 += dy; }
    }
    G.waypoints = [[-1, C.path[0][1]]].concat(C.path).map(([x, y]) => [x + 0.5, y + 0.5]);
    G.waypoints.push([C.house.x + 0.6, C.house.y + 1.5]);
    for (const [x, y] of C.water) G.tiles[y][x].type = 'water';
    for (const [x, y] of C.startPlain) G.tiles[y][x].soil = 1;
    const H = C.house;
    for (let y = H.y; y < H.y + 2; y++) for (let x = H.x; x < H.x + 2; x++) G.tiles[y][x].type = 'house';
    G.tiles[C.rocketPad.y][C.rocketPad.x].type = 'house'; G.tiles[C.rocketPad.y + 1][C.rocketPad.x].type = 'house';
    G.tiles[C.cloner.y][C.cloner.x].type = 'house';
    G.houseFsm = new SF.Fsm('facility', 'house'); G.houseFsm.send('start');
    G.clonerFsm = new SF.Fsm('facility', 'cloner'); G.clonerFsm.send('start');
    G.rocket = { fsm: new SF.Fsm('rocket', 'rocket'), daysLeft: 0, cargo: [], market: null };
    G.guide = { fsm: new SF.Fsm('guide', 'guide'), x: C.guide.x, y: C.guide.y, text: '', textT: 0, sticky: false, queue: [] };
    G.addRobot('robot');
    G.startDay(true);
    G.emit('newRun');
  };

  G.addRobot = function (variant) {
    const r = { variant, fsm: new SF.Fsm('robot', variant), x: C.house.x - 0.5 - G.robots.length * 0.8, y: C.house.y + 2.5, tx: null, ty: null, pend: null, active: true, cd: 0, flip: false, target: null };
    G.robots.push(r); return r;
  };

  G.tile = (x, y) => (G.tiles[y] && G.tiles[y][x]) || null;
  G.buildings = () => { const out = []; for (const row of G.tiles) for (const t of row) if (t.b) out.push(t.b); return out; };
  G.crops = () => { const out = []; for (const row of G.tiles) for (const t of row) if (t.c) out.push(t.c); return out; };
  G.count = (type) => G.buildings().filter((b) => b.type === type).length;
  G.powerCap = () => C.housePowerCap + G.count('battery') * C.buildings.battery.cap;
  G.isBossDay = () => G.day % C.bossEvery === 0;
  G.season = () => Math.floor((G.day - 1) / C.bossEvery) + 1;
  G.price = (item) => Math.round(C.crops[item.crop].price * item.mult * (1 + G.relics.price));

  // ---- メッセージ ----
  G.toast = function (msg) { G.toastMsg = msg; G.toastT = 3; };
  G.fail = function (msg) { G.toast(msg); G.emit('error', { msg }); };
  G.say = function (text, mood, sticky) {
    const gd = G.guide; gd.text = text; gd.textT = Math.max(6, text.length * 0.15); gd.sticky = !!sticky;
    if (mood === 'alarm') { gd.fsm.send('alarm'); }
    else if (mood === 'cheer') { if (gd.fsm.state !== 'float') gd.fsm.send('quiet'); gd.fsm.send('cheer'); }
    else { if (gd.fsm.state === 'alarm') gd.fsm.send('quiet'); gd.fsm.send('talk'); }
    G.emit('talk', { text, mood });
  };

  // ---- 電線: 電源(母屋・ソーラー・蓄電池・発電機)から4マス以内、電柱で延長 ----
  G.updateWires = function () {
    const blds = G.buildings();
    const nodes = [{ x: C.house.x + 1, y: C.house.y + 1, src: true }];
    for (const b of blds) { b.connected = false; b.links = []; if (C.buildings[b.type].source) { b.connected = true; nodes.push(b); } }
    const R = C.wireRange + 0.01;
    const poles = blds.filter((b) => b.type === 'pole');
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of poles) if (!p.connected) {
        const n = nodes.find((n) => dist(n.x, n.y, p.x, p.y) <= R);
        if (n) { p.connected = true; p.wireFrom = n; nodes.push(p); grew = true; }
      }
    }
    for (const b of blds) if (C.buildings[b.type].kind === 'trap') {
      const n = nodes.find((n) => dist(n.x, n.y, b.x, b.y) <= R);
      b.connected = !!n; b.wireFrom = n || null;
    }
    G.syncTraps();
  };
  // ワナの on/off を FSM に反映(power / nopower)
  G.syncTraps = function () {
    for (const b of G.buildings()) if (b.fsm && b.fsm.entityId === 'trap') {
      const want = b.connected && !b.shut;
      if (want && b.fsm.state === 'off') b.fsm.send('power');
      if (!want && b.fsm.state !== 'off') { b.fsm.send('nopower'); if (G.phase === 'night' && b.shut) G.emit('powerOut', { b }); }
    }
  };

  // ---- 朝 ----
  G.startDay = function (first) {
    G.phase = 'day';
    const lines = [];
    if (!first) G.day++;
    for (const b of G.buildings()) b.shut = false;
    // 夜明け: 見張りをやめる
    for (const r of G.robots) { if (r.fsm.state === 'guard' || r.fsm.state === 'punch') { r.fsm.force('guard'); r.fsm.send('dawn'); } r.x = Math.max(0.5, Math.min(C.COLS - 0.5, r.x)); }
    // クローン完成
    if (G.cloning) { G.cloning = false; G.clonerFsm.send('done'); G.emit('cloneDone', { r: G.addRobot('clone') }); lines.push('クローンが完成したメモ!AP+' + C.apClone); }
    // ロケット帰還
    const rk = G.rocket;
    if (rk.fsm.state === 'away' && --rk.daysLeft <= 0) {
      const sum = rk.cargo.reduce((a, it) => a + Math.round(G.price(it) * rk.market.mult), 0);
      G.money += sum; G.totalSales += sum; rk.cargo = []; rk.fsm.send('return'); G.emit('land', { sum });
      lines.push(`ロケットが${rk.market.name}から帰還!売上 ${sum}C`);
    }
    // 発電
    const cap = G.powerCap(), solar = G.count('solar') * C.buildings.solar.gen;
    G.power = Math.min(cap, G.power + solar);
    // ロボの電力
    G.apMax = 0;
    let tired = 0;
    for (const r of G.robots) {
      if (G.power >= C.robotPowerPerDay) { G.power -= C.robotPowerPerDay; r.active = true; if (r.fsm.state === 'charge') r.fsm.send('power'); G.apMax += r.variant === 'robot' ? C.apFirst : C.apClone; }
      else { r.active = false; if (r.fsm.state !== 'charge') { r.fsm.force('idle'); r.fsm.send('nopower'); } tired++; }
    }
    G.apMax += G.relics.ap;
    if (tired) lines.push(`電力不足でロボ${tired}体が充電待ちメモ…`);
    // 施設
    let filtered = 0;
    for (const b of G.buildings()) {
      if (b.type === 'filter') {
        if (G.power >= C.buildings.filter.power) { G.power -= C.buildings.filter.power; G.water = Math.min(C.waterCap, G.water + C.buildings.filter.water); filtered++; if (b.fsm.state === 'off') b.fsm.send('start'); }
        else { b.fsm.send('stop'); lines.push('ろ過装置の電力が足りないメモ!'); }
      } else if (b.type === 'solar') { if (b.fsm.state === 'off') b.fsm.send('start'); }
      else if (b.type === 'battery') { if (G.power > 0 && b.fsm.state === 'off') b.fsm.send('start'); }
    }
    // 作物の成長(1マス浄水1)
    let thirsty = 0;
    for (const c of G.crops()) {
      if (c.fsm.state === 'picked' || c.fsm.state === 'eaten') continue;
      if (G.water >= 1) { G.water--; c.days++; c.thirsty = false; const before = c.fsm.state; G.syncCrop(c); if (c.fsm.state !== before) G.emit('grow', { c }); } else { c.thirsty = true; thirsty++; }
    }
    if (thirsty) lines.push(`浄水が足りず${thirsty}マスが育たなかったメモ。ろ過装置を増やすメモ!`);
    G.ap = G.apMax;
    G.updateWires();
    G.emit('dayStart', { day: G.day, first: !!first });
    if (G.day === 1) G.tutorial();
    else {
      const ripe = G.crops().filter((c) => c.fsm.state === 'grown' || c.fsm.state === 'ripe').length;
      if (ripe) lines.push(`収穫できる作物が${ripe}マスあるメモ。`);
      if (G.isBossDay()) lines.push('今夜は…女王イナゴが来る気がするメモ。ワナを増やすメモ!');
      const greet = ['おはようメモ!', '朝だメモ。今日も土がきれいメモ。', 'おはようメモ。宇宙の朝日はまぶしいメモ。'][rnd(3)];
      G.say(greet + ' ' + (lines.join(' ') || '今日も畑をがんばるメモ。'));
      if (G.day === 2) G.guide.queue.push('ヒント: ワナ(ジョウロ砲)は電源から4マス以内に置くメモ。遠いなら電柱でつなぐメモ。', '育った作物は【収穫】→【ロケット出荷】でお金になるメモ。燃料3を使うメモ。');
    }
  };

  // 作物: 経過日数 → 目標の段階まで grow を送る
  G.syncCrop = function (c) {
    const n = C.crops[c.crop].days;
    const target = c.days === 0 ? 'seed' : c.days < n ? 'sprout' : c.days === n ? 'grown' : 'ripe';
    for (let i = 0; i < 4 && c.fsm.state !== target; i++) if (!c.fsm.send('grow')) break;
  };

  // ---- チュートリアル(1日目) ----
  G.tutSteps = [
    { done: () => G.count('solar') > 0, text: 'ワタシは解説ロボのメモリだメモ。まずは【建設】→ソーラー発電所を建てるメモ!電気がないと始まらないメモ。' },
    { done: () => G.count('filter') > 0, text: 'ナイスだメモ!次は【建設】→水ろ過装置。植えたマスは毎朝 浄水1 を飲むメモ。' },
    { done: () => G.tilled > 0, text: '【耕す】で荒れ地をふつう土にするメモ。家の近くは最初から耕してあるメモ。' },
    { done: () => G.planted > 0, text: '【タネまき】でルナカブを植えるメモ。1日で育つ優等生メモ。' },
    { done: () => false, text: 'いい感じだメモ!APが尽きたら【夜にする】。夜は虫が来るけど、タガヤ1号が見張るメモ!' },
  ];
  G.tutorial = function () {
    if (G.day !== 1 || G.phase !== 'day') return;
    const st = G.tutSteps.find((s) => !s.done());
    if (st && G.tutCur !== st) { G.tutCur = st; G.say(st.text, 'talk', true); }
  };

  // ---- 昼の行動 ----
  // 戻り値: エラーメッセージ(日本語)または null
  function needAp() { return G.ap < 1 ? 'APが足りないメモ。【夜にする】で次の日へ。' : null; }
  function freeTile(t) {
    if (!t) return '盤面の外だメモ。';
    if (t.type === 'path') return 'そこは敵の通り道だメモ。';
    if (t.type === 'water') return 'そこは池だメモ。';
    if (t.type === 'house') return 'そこは母屋の敷地だメモ。';
    if (t.b) return 'そこには' + C.buildings[t.b.type].name + 'があるメモ。';
    if (t.c) return 'そこには作物が植わっているメモ。';
    return null;
  }
  G.check = function (tool, x, y, arg) {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    const t = G.tile(x, y);
    const e = needAp(); if (e) return e;
    switch (tool) {
      case 'till': { const f = freeTile(t); if (f) return f; if (t.soil > 0) return 'もう耕してあるメモ(' + C.soilNames[t.soil] + ')。'; return null; }
      case 'fert': {
        if (!t || t.type !== 'soil' || t.b) return '肥料は畑にまくメモ。';
        if (t.soil === 0) return '先に耕すメモ。';
        if (t.soil >= 3) return 'もう特上土だメモ!';
        if (G.fert < 1) return '肥料がないメモ。【肥料購入】(' + C.fertPrice + 'C)か、敵を倒して肥しを拾うメモ。';
        return null;
      }
      case 'plant': {
        const f = freeTile(t); if (f) return f;
        if (t.soil === 0) return '荒れ地には植えられないメモ。先に【耕す】メモ。';
        if (!arg || !C.crops[arg]) return '作物を選ぶメモ。';
        if (G.seeds[arg] < 1) return C.crops[arg].name + 'のタネがないメモ。';
        return null;
      }
      case 'harvest': {
        if (!t || !t.c) return '作物がないメモ。';
        const s = t.c.fsm.state;
        if (s !== 'grown' && s !== 'ripe') return 'まだ育っていないメモ(あと' + Math.max(1, C.crops[t.c.crop].days - t.c.days) + '日)。';
        return null;
      }
      case 'build': {
        const f = freeTile(t); if (f) return f;
        const d = C.buildings[arg]; if (!d) return '建てる物を選ぶメモ。';
        if (d.kind === 'trap' && !G.unlocked.includes(arg)) return d.name + 'はまだ設計図がないメモ(シーズン報酬で解放)。';
        if (G.money < d.cost) return 'お金が足りないメモ(' + d.cost + 'C 必要)。';
        return null;
      }
    }
    return '?';
  };

  G.act = function (tool, x, y, arg) {
    const err = G.check(tool, x, y, arg);
    if (err) { G.fail(err); return false; }
    const t = G.tile(x, y);
    G.ap--;
    G.sendRobot(x, y);
    switch (tool) {
      case 'till': t.soil = 1; G.tilled++; G.fxAt('fx.spark', x, y); G.emit('till', { x, y }); break;
      case 'fert': t.soil++; G.fert--; G.fxAt('fx.spark', x, y); G.emit('fert', { x, y, soil: t.soil }); break;
      case 'plant': {
        G.seeds[arg]--; G.planted++;
        t.c = { crop: arg, x, y, fsm: new SF.Fsm('crop', arg), days: 0, soilAtPlant: t.soil, thirsty: false };
        G.emit('plant', { x, y, c: t.c });
        break;
      }
      case 'harvest': {
        const c = t.c, ripe = c.fsm.state === 'ripe', cd = C.crops[c.crop];
        c.fsm.send('harvest');
        G.storage.push({ crop: c.crop, mult: c.soilAtPlant >= cd.soil ? 1 : C.poorSoilMult });
        if (ripe) G.seeds[c.crop] += cd.ripeSeeds;
        t.c = null; t.soil = Math.max(C.harvestSoilMin, t.soil - 1);
        G.fxAt('fx.coin', x, y);
        G.emit('harvest', { x, y, crop: c.crop, ripe, seeds: ripe ? cd.ripeSeeds : 0 });
        G.toast(cd.name + 'を収穫!' + (ripe ? ' 完熟なのでタネ+' + cd.ripeSeeds : '') + (c.soilAtPlant < cd.soil ? '(土が合わず品質70%)' : ''));
        break;
      }
      case 'build': {
        const d = C.buildings[arg];
        G.money -= d.cost;
        const b = { type: arg, x, y, cd: 0, connected: false, shut: false, dealt: 0, kills: 0, shots: 0, builtDay: G.day };
        if (d.kind === 'trap') b.fsm = new SF.Fsm('trap', arg);
        else if (d.kind === 'facility') { b.fsm = new SF.Fsm('facility', arg); if (arg !== 'filter') b.fsm.send('start'); }
        t.b = b;
        G.updateWires();
        G.emit('build', { x, y, b });
        if (d.kind === 'trap' && !b.connected) G.toast(d.name + 'は電線が届いていないメモ!電源か電柱の4マス以内に置くメモ。');
        else G.toast(d.name + 'を建てたメモ。' + (arg === 'filter' ? '明日の朝から浄水を作るメモ。' : arg === 'solar' ? '明日の朝から発電するメモ。' : ''));
        break;
      }
    }
    G.tutorial();
    return true;
  };

  // 建物を撤去(1AP、建設費の半分が戻る)
  G.checkDemolish = function (x, y) {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    const t = G.tile(x, y); if (!t || !t.b) return '撤去する建物がないメモ。';
    return needAp();
  };
  G.demolish = function (x, y) {
    const e = G.checkDemolish(x, y); if (e) { G.fail(e); return false; }
    const t = G.tile(x, y), b = t.b, d = C.buildings[b.type], back = Math.floor(d.cost * C.demolishRefund);
    t.b = null; G.money += back; G.ap--;
    G.sendRobot(x, y); G.updateWires();
    G.emit('demolish', { x, y, b, back });
    G.toast(d.name + 'を撤去して' + back + 'C 戻ったメモ。');
    G.tutorial();
    return true;
  };

  // ワナの性能(射程は遺物込み)。レーダーチャートと戦闘の両方で使う
  G.trapStats = function (type) {
    const d = C.buildings[type];
    if (!d || d.kind !== 'trap') return null;
    const range = d.range + G.relics.range;
    return { dmg: d.dmg, rate: 1 / d.interval, range, splash: d.splash || 0, slow: d.slow || 0, antiAir: d.antiAir == null ? 1 : d.antiAir,
      pierce: d.pierce || 0, nightPower: d.nightPower, cost: d.cost, dps: d.dmg / d.interval };
  };
  // 0〜5 のスコア(レーダーチャートの軸)。基準値は SF.CFG.radar
  G.trapScore = function (type) {
    const s = G.trapStats(type); if (!s) return null;
    const R = C.radar, cl = (v) => Math.max(0, Math.min(5, v));
    const axes = [
      ['攻撃力', cl(s.dmg / R.dmg * 5)],
      ['連射力', cl(s.rate / R.rate * 5)],
      ['射程', cl(s.range / R.range * 5)],
      ['範囲', cl(s.splash ? 1 + s.splash / R.splash * 4 : 1)],
      ['足止め', cl(s.slow / R.slow * 5)],
      ['対空', cl(s.dmg || s.slow ? s.antiAir / R.antiAir * 5 : 0)],
      ['貫通', cl(s.pierce / R.pierce * 5)],
      ['省電力', cl(5 - (s.nightPower - 1) * 2)],
    ];
    const avg = axes.reduce((a, x) => a + x[1], 0) / axes.length;
    const rank = avg >= 3.6 ? 'S' : avg >= 3 ? 'A' : avg >= 2.4 ? 'B' : 'C';
    return { axes, avg, rank, stats: s };
  };

  // 道具を使わない行動
  G.buyFert = function () {
    if (G.phase !== 'day') return G.fail('市場は昼だけだメモ。');
    if (G.money < C.fertPrice) return G.fail('お金が足りないメモ。');
    G.money -= C.fertPrice; G.fert++; G.toast('肥料を買ったメモ(' + C.fertPrice + 'C)。'); G.emit('buy', {});
  };
  G.rocketInfo = function () {
    const items = G.storage.slice().sort((a, b) => G.price(b) - G.price(a)).slice(0, C.rocket.capacity);
    return { items, value: items.reduce((a, it) => a + G.price(it), 0) };
  };
  G.checkRocket = function () {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    if (G.rocket.fsm.state !== 'idle') return 'ロケットは今いないメモ(あと' + G.rocket.daysLeft + '日)。';
    if (!G.storage.length) return '倉庫に野菜がないメモ。先に【収穫】メモ。';
    if (G.fuel < C.rocket.fuel) return '燃料が足りないメモ(' + C.rocket.fuel + '必要)。【精製】で野菜を燃料にできるメモ。';
    return needAp();
  };
  G.launch = function (marketId) {
    const e = G.checkRocket(); if (e) { G.fail(e); return false; }
    const m = C.rocket.markets.find((m) => m.id === marketId) || C.rocket.markets[0];
    const { items, value } = G.rocketInfo();
    for (const it of items) G.storage.splice(G.storage.indexOf(it), 1);
    G.ap--; G.fuel -= C.rocket.fuel;
    G.rocket.cargo = items; G.rocket.market = m; G.rocket.daysLeft = m.days;
    G.rocket.fsm.send('launch'); G.emit('launch', { market: m, n: items.length });
    G.sendRobot(C.rocketPad.x, C.rocketPad.y + 2);
    G.say(`野菜${items.length}個を${m.name}へ発射メモ!${m.days}日後に約${Math.round(value * m.mult)}Cになって帰ってくるメモ。`);
    return true;
  };
  G.refine = function () {
    if (G.phase !== 'day') return G.fail('今は昼じゃないメモ。');
    const rf = G.buildings().find((b) => b.type === 'refinery');
    if (!rf) return G.fail('先に【建設】→精製機(100C)を建てるメモ。');
    if (!G.storage.length) return G.fail('倉庫に野菜がないメモ。');
    const e = needAp(); if (e) return G.fail(e);
    const items = G.storage.slice().sort((a, b) => G.price(a) - G.price(b)).slice(0, C.refine.maxItems);
    const value = items.reduce((a, it) => a + G.price(it), 0), fuel = Math.max(1, Math.floor(value / C.refine.valuePerFuel));
    for (const it of items) G.storage.splice(G.storage.indexOf(it), 1);
    G.ap--; G.fuel += fuel;
    rf.fsm.send('busy'); rf.busyT = 1.5; G.emit('refine', { b: rf, fuel });
    G.sendRobot(rf.x, rf.y);
    G.toast(`野菜${items.length}個を精製して燃料+${fuel}メモ。`);
  };
  G.makeClone = function () {
    if (G.phase !== 'day') return G.fail('今は昼じゃないメモ。');
    if (G.cloning) return G.fail('もう複製中だメモ。明日の朝に完成するメモ。');
    if (G.money < C.clone.cost) return G.fail(`お金が足りないメモ(${C.clone.cost}C)。`);
    if (G.power < C.clone.power) return G.fail(`電力が足りないメモ(${C.clone.power}必要)。蓄電池で貯めるメモ。`);
    const e = needAp(); if (e) return G.fail(e);
    G.money -= C.clone.cost; G.power -= C.clone.power; G.ap--; G.cloning = true;
    G.clonerFsm.send('busy'); G.emit('clone', {});
    G.sendRobot(C.cloner.x, C.cloner.y + 1);
    G.say('タガヤ1号をコピー中メモ…明日の朝にはもう1体メモ!');
  };

  // ロボを目的地へ歩かせる(演出。行動の結果はすぐ反映済み)
  G.sendRobot = function (x, y) {
    const act = G.robots.filter((r) => r.active);
    if (!act.length) return;
    const r = act.find((r) => r.fsm.state === 'idle') || act.reduce((a, b) => (a.pend ? b : a));
    const tgt = { x: x + 0.5, y: y + 0.5 };
    if (r.fsm.state === 'idle') { r.tx = tgt.x; r.ty = tgt.y; r.fsm.send('move'); }
    else if (r.fsm.state === 'walk') { r.tx = tgt.x; r.ty = tgt.y; }
    else r.pend = tgt;
  };

  G.fxAt = function (ref, x, y) { G.fx.push({ ref, x: x + 0.5, y: y + 0.5, t: 0 }); };
  G.floatText = function (text, x, y, color) { G.floats.push({ text, x, y, t: 0, color: color || '#fff' }); };

  // ---- 夜 ----
  G.nightDemand = () => G.buildings().filter((b) => b.fsm && b.fsm.entityId === 'trap' && b.connected && !b.shut).reduce((a, b) => a + C.buildings[b.type].nightPower, 0);
  G.startNight = function () {
    if (G.phase !== 'day') return;
    G.phase = 'night'; G.nightT = 0; G.spawnT = 0.5; G.bossKilledTonight = false; G.nightKills = 0;
    G.spawnQueue = C.wave(G.day);
    G.bossAlive = G.spawnQueue.includes('queen');
    for (const b of G.buildings()) if (b.type === 'solar') b.fsm.send('stop');
    G.updateWires();
    // 燃料発電機: 夜のワナの電力が足りなければ燃料を燃やす
    let burned = 0;
    for (const gen of G.buildings().filter((b) => b.type === 'generator')) {
      for (let i = 0; i < C.buildings.generator.maxFuelPerNight && G.power < G.nightDemand() && G.fuel > 0; i++) { G.fuel--; G.power += C.buildings.generator.fuelToPower; burned++; }
    }
    // ロボ: 見張り
    for (const r of G.robots) {
      r.tx = null; r.pend = null;
      if (r.fsm.state === 'walk' || r.fsm.state === 'work') r.fsm.force('idle');
      if (G.guardOn && r.active) { r.fsm.send('guard'); r.cd = 0; const i = G.robots.indexOf(r); r.postX = C.house.x - 0.5 - (i % 3) * 0.9; r.postY = C.house.y + 1.5 + Math.floor(i / 3) * 0.9; }
    }
    const cnt = {};
    for (const k of G.spawnQueue) cnt[k] = (cnt[k] || 0) + 1;
    const desc = Object.entries(cnt).map(([k, n]) => C.enemies[k].name + n + '匹').join('、');
    G.emit('nightStart', { boss: G.bossAlive, day: G.day });
    G.say(`夜だメモ!${desc}が来るメモ!` + (burned ? `(発電機で燃料${burned}を燃やしたメモ)` : '') + (G.nightDemand() === 0 ? ' …ワナが1つも動いてないメモ!?' : ''), 'alarm');
  };

  function spawn(kind) {
    const d = C.enemies[kind], mult = 1 + C.hpPerDay * (G.day - 1);
    const hp = Math.round(d.hp * mult);
    const [sx, sy] = G.waypoints[0];
    const e = { kind, d, fsm: new SF.Fsm('enemy', kind), x: sx, y: sy + (Math.random() - 0.5) * 0.3, hp, maxHp: hp, wp: 1, mode: d.fly ? 'fly' : 'path', target: null, eatT: 0, eats: 0, flip: false };
    G.enemies.push(e);
    G.emit('spawn', { e });
    if (d.boss) G.emit('bossSpawn', { e });
  }
  // src: 撃ったワナ(戦績の集計と貫通・対空の計算)。ロボのパンチは null
  G.hurtEnemy = function (e, dmg, src) {
    if (e.hp <= 0) return;
    const d = src && C.buildings[src.type];
    if (d && e.d.fly) dmg = Math.round(dmg * (d.antiAir == null ? 1 : d.antiAir));
    const armor = Math.max(0, e.d.armor - ((d && d.pierce) || 0));
    const real = dmg > 0 ? Math.max(1, Math.ceil(dmg * C.armorMinRatio), dmg - armor) : 0;
    e.hp -= real;
    if (src) src.dealt = (src.dealt || 0) + Math.min(real, real + e.hp);
    if (real) G.floatText(String(real), e.x, e.y - 0.8, real >= 15 ? '#ff9a4a' : '#ffe28a');
    G.emit('hit', { e, dmg: real, src });
    if (e.hp <= 0) {
      if (src) src.kills = (src.kills || 0) + 1;
      e.fsm.send('kill');
      G.emit('kill', { e, src });
      if (e.target && e.target.claimedBy === e) e.target.claimedBy = null;
      G.money += e.d.reward; G.kills++; G.nightKills++;
      G.floatText('+' + e.d.reward + 'C', e.x, e.y - 1.2, '#9fffa0');
      if (G.kills % C.fertPerKills === 0) { G.fert++; G.floatText('肥し+1', e.x, e.y - 1.8, '#d9a7ff'); G.emit('fertDrop', { x: e.x, y: e.y }); }
      if (e.kind === 'queen') { G.bosses++; G.bossKilledTonight = true; G.bossAlive = false; G.emit('bossKill', { e }); G.say('女王イナゴを倒したメモ!!やったメモーー!', 'cheer'); }
    } else if (e.fsm.can('hurt')) e.fsm.send('hurt');
  };
  const live = (e) => e.hp > 0 && e.fsm.state !== 'die' && e.fsm.state !== 'dead';
  G.liveEnemies = () => G.enemies.filter(live);
  function nearestCrop(x, y, maxD) {
    let best = null, bd = maxD;
    for (const c of G.crops()) {
      if (c.fsm.state === 'eaten' || c.fsm.state === 'picked' || (c.claimedBy && c.claimedBy !== null && live(c.claimedBy))) continue;
      const d = dist(x, y, c.x + 0.5, c.y + 0.5); if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function moveTo(e, tx, ty, sp) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d <= sp) { e.x = tx; e.y = ty; return true; }
    e.x += (dx / d) * sp; e.y += (dy / d) * sp; if (Math.abs(dx) > 0.01) e.flip = dx < 0; return false;
  }
  const houseC = () => [C.house.x + 1, C.house.y + 1];

  function updateEnemy(e, dt) {
    tickFsm(e.fsm, dt);
    if (!live(e)) return;
    // 作物を食べている/母屋をかじっている
    if (e.mode === 'eating' || e.mode === 'house') {
      if (e.fsm.state === 'walk') e.fsm.send('reach');
      if (e.fsm.state !== 'eat') return;
      e.eatT += dt;
      if (e.mode === 'eating') {
        const c = e.target;
        if (!c || c.fsm.state === 'eaten' || c.fsm.state === 'picked' || !G.tile(c.x, c.y).c) { e.fsm.send('full'); e.mode = e.d.fly ? 'fly' : 'back'; e.target = null; return; }
        if (e.eatT >= C.eatTime) {
          c.fsm.send('eat'); G.fxAt('fx.poison', c.x, c.y); e.eats++; G.emit('eat', { c, e });
          G.floatText(C.crops[c.crop].name + 'が食べられた!', c.x + 0.5, c.y - 0.3, '#ff8a8a');
          e.fsm.send('full'); e.target = null; e.mode = e.d.fly ? 'fly' : 'back';
        }
      } else if (e.eatT >= (e.d.boss ? C.houseHitTime * 2 : C.houseHitTime)) {
        G.houseHp = Math.max(0, G.houseHp - e.d.dmg); G.houseHitT = 0.4; G.emit('houseHit', { dmg: e.d.dmg, e });
        G.floatText('-' + e.d.dmg, houseC()[0], houseC()[1] - 1.5, '#ff5050');
        G.fxAt('fx.spark', C.house.x, C.house.y + 1);
        e.gone = true;
        if (e.kind === 'queen') { G.bossAlive = false; G.say('女王イナゴが母屋をかじって帰っていったメモ…', 'alarm'); }
      }
      return;
    }
    if (e.fsm.state !== 'walk') return; // 被弾中は止まる
    let sp = e.d.speed * dt;
    for (const b of G.buildings()) if (b.type === 'scarecrow' && b.fsm.state !== 'off' && dist(b.x + 0.5, b.y + 0.5, e.x, e.y) <= C.buildings.scarecrow.range + G.relics.range + 0.5) { sp *= 1 - C.buildings.scarecrow.slow; break; }
    const [hx, hy] = houseC();
    if (e.mode === 'fly') {
      if (!e.target && e.eats < C.crowMaxEats) { e.target = nearestCrop(e.x, e.y, 99); if (e.target) e.target.claimedBy = e; }
      if (e.target) { if (moveTo(e, e.target.x + 0.5, e.target.y + 0.5, sp)) { e.mode = 'eating'; e.eatT = 0; e.fsm.send('reach'); } }
      else if (moveTo(e, hx, hy, sp) || dist(e.x, e.y, hx, hy) < 1) { e.mode = 'house'; e.eatT = 0; e.fsm.send('reach'); }
      return;
    }
    if (e.mode === 'tocrop') {
      const c = e.target;
      if (!c || c.fsm.state === 'eaten' || c.fsm.state === 'picked') { e.mode = 'back'; e.target = null; return; }
      if (moveTo(e, c.x + 0.5, c.y + 0.5, sp)) { e.mode = 'eating'; e.eatT = 0; e.fsm.send('reach'); }
      return;
    }
    if (e.mode === 'back') { if (moveTo(e, e.ret[0], e.ret[1], sp)) e.mode = 'path'; return; }
    // 道を進む
    if (e.d.target === 'crop' && e.eats === 0 && e.x > 0) {
      const c = nearestCrop(e.x, e.y, C.bugSmell);
      if (c) { e.target = c; c.claimedBy = e; e.ret = [e.x, e.y]; e.mode = 'tocrop'; return; }
    }
    const wp = G.waypoints[e.wp];
    if (moveTo(e, wp[0], wp[1], sp)) {
      e.wp++;
      if (e.wp >= G.waypoints.length) { e.mode = 'house'; e.eatT = 0; e.fsm.send('reach'); }
    }
  }

  function updateTraps(dt) {
    for (const b of G.buildings()) {
      if (!b.fsm || b.fsm.entityId !== 'trap') continue;
      b.cd = Math.max(0, b.cd - dt);
      if (b.fsm.state === 'off' || b.cd > 0) continue;
      const d = C.buildings[b.type], R = d.range + G.relics.range + 0.5;
      let tgt = null, bd = R;
      for (const e of G.enemies) if (live(e)) { const dd = dist(b.x + 0.5, b.y + 0.5, e.x, e.y); if (dd <= bd) { bd = dd; tgt = e; } }
      if (!tgt) continue;
      b.cd = d.interval; b.shots = (b.shots || 0) + 1;
      if (b.fsm.can('fire')) b.fsm.send('fire');
      b.aim = Math.atan2(tgt.y - (b.y + 0.5), tgt.x - (b.x + 0.5));
      // 弾: 飛んでいって当たった瞬間にダメージ(弾速 0 = 即着弾)
      const sx = b.x + 0.5, sy = b.y + 0.3, sp = d.shotSpeed || 0;
      const dur = sp ? Math.max(0.06, dist(sx, sy, tgt.x, tgt.y) / sp) : 0;
      const sh = { b, d, tgt, x0: sx, y0: sy, x1: tgt.x, y1: tgt.y, t: 0, dur, arc: d.arc || 0 };
      G.emit('shoot', { b, tgt, shot: sh });
      if (dur) G.shots.push(sh); else impact(sh);
    }
  }
  function impact(sh) {
    const { b, d } = sh;
    if (sh.tgt && live(sh.tgt)) { sh.x1 = sh.tgt.x; sh.y1 = sh.tgt.y; }
    G.fx.push({ ref: d.fx, x: sh.x1, y: sh.y1, t: 0 });
    G.emit('impact', { b, x: sh.x1, y: sh.y1, d });
    if (!d.dmg) return;
    if (d.splash) { for (const e of G.enemies) if (live(e) && dist(e.x, e.y, sh.x1, sh.y1) <= d.splash + 0.01) G.hurtEnemy(e, d.dmg, b); }
    else if (sh.tgt && live(sh.tgt)) G.hurtEnemy(sh.tgt, d.dmg, b);
  }
  function updateShots(dt) {
    for (const sh of G.shots) {
      sh.t += dt;
      if (sh.tgt && live(sh.tgt)) { sh.x1 = sh.tgt.x; sh.y1 = sh.tgt.y; } // 追尾(当たり判定をやさしく)
      if (sh.t >= sh.dur) { sh.done = true; impact(sh); }
    }
    G.shots = G.shots.filter((s) => !s.done);
  }
  // 夜の電力消費。尽きたら母屋から遠い順にワナを止める
  function drainPower(dt) {
    const demand = G.nightDemand();
    if (!demand) return;
    G.power -= (demand / C.trapPowerPeriod) * dt;
    if (G.power <= 0) {
      G.power = 0;
      const [hx, hy] = houseC();
      const on = G.buildings().filter((b) => b.fsm && b.fsm.entityId === 'trap' && b.connected && !b.shut).sort((a, b) => dist(b.x, b.y, hx, hy) - dist(a.x, a.y, hx, hy));
      if (on.length) { on[0].shut = true; G.syncTraps(); G.toast('電力切れ!' + C.buildings[on[0].type].name + 'が止まったメモ!'); }
    }
  }
  function updateGuards(dt) {
    for (const r of G.robots) {
      if (r.fsm.state !== 'guard' && r.fsm.state !== 'punch') continue;
      r.cd = Math.max(0, r.cd - dt);
      // 母屋から chase マス以内の敵だけを追う。いなければ持ち場(母屋の前)へ戻る
      const [hx, hy] = houseC();
      let tgt = null, bd = 99;
      for (const e of G.enemies) if (live(e) && dist(hx, hy, e.x, e.y) <= C.guard.chase) { const d = dist(r.x, r.y, e.x, e.y); if (d < bd) { bd = d; tgt = e; } }
      if (!tgt) { if (r.fsm.state === 'guard') moveTo(r, r.postX, r.postY, C.guard.speed * dt); continue; }
      if (bd > C.guard.reach) { if (r.fsm.state === 'guard') { const dx = tgt.x - r.x; r.flip = dx < 0; moveTo(r, tgt.x, tgt.y, C.guard.speed * dt); } }
      else if (r.cd <= 0 && r.fsm.state === 'guard') { r.fsm.send('attack'); r.cd = C.guard.interval; G.emit('punch', { r, e: tgt }); G.hurtEnemy(tgt, C.guard.dmg); G.fx.push({ ref: 'fx.spark', x: tgt.x, y: tgt.y, t: 0 }); }
    }
  }

  // ---- 毎フレーム ----
  G.update = function (rawDt) {
    if (G.phase === 'title') return;
    const dt = Math.min(0.1, rawDt) * (G.phase === 'night' ? G.speed : 1);
    // 共通: FSM とエフェクト
    tickFsm(G.houseFsm, dt); tickFsm(G.clonerFsm, dt); tickFsm(G.rocket.fsm, dt); tickFsm(G.guide.fsm, dt);
    for (const b of G.buildings()) {
      tickFsm(b.fsm, dt);
      if (b.busyT && (b.busyT -= dt) <= 0) { b.busyT = 0; b.fsm.send('done'); }
      if (b.shot && (b.shot.t -= dt) <= 0) b.shot = null;
      if (b.type === 'battery') { if (G.power <= 0 && b.fsm.state !== 'off') b.fsm.send('stop'); if (G.power > 0 && b.fsm.state === 'off') b.fsm.send('start'); }
    }
    for (const row of G.tiles) for (const t of row) if (t.c) { tickFsm(t.c.fsm, dt); if (t.c.fsm.state === 'picked') t.c = null; }
    for (const f of G.fx) f.t += dt;
    G.fx = G.fx.filter((f) => f.t < 0.8 && !(SF.getAnim(f.ref) && SF.animDone(f.ref, f.t)));
    for (const f of G.floats) f.t += dt;
    G.floats = G.floats.filter((f) => f.t < 1.2);
    if (G.toastT > 0) G.toastT -= rawDt;
    if (G.houseHitT > 0) G.houseHitT -= dt;
    // メモリのセリフ
    const gd = G.guide;
    if (gd.text && !gd.sticky) { gd.textT -= rawDt; if (gd.textT <= 0) { gd.text = ''; if (gd.queue.length) G.say(gd.queue.shift()); else if (gd.fsm.state === 'talk' || gd.fsm.state === 'alarm') gd.fsm.send('quiet'); } }
    // ロボ
    for (const r of G.robots) {
      tickFsm(r.fsm, dt);
      if (r.fsm.state === 'walk' && r.tx != null) {
        if (Math.abs(r.tx - r.x) > 0.01) r.flip = r.tx < r.x;
        if (moveTo(r, r.tx, r.ty + 0.01, C.robotSpeed * dt)) { r.tx = null; r.fsm.send('arrive'); r.fsm.send('work'); }
      } else if (r.fsm.state === 'idle' && r.pend) { r.tx = r.pend.x; r.ty = r.pend.y; r.pend = null; r.fsm.send('move'); }
    }
    if (G.phase !== 'night') return;
    // 夜
    G.nightT += dt;
    if (G.spawnQueue.length) { G.spawnT -= dt; if (G.spawnT <= 0) { spawn(G.spawnQueue.shift()); G.spawnT = C.spawnInterval; } }
    for (const e of G.enemies) updateEnemy(e, dt);
    updateTraps(dt);
    updateShots(dt);
    updateGuards(dt);
    drainPower(dt);
    G.enemies = G.enemies.filter((e) => !e.gone && e.fsm.state !== 'dead');
    if (G.houseHp <= 0) return G.gameOver();
    if (!G.spawnQueue.length && !G.enemies.length && !G.shots.length) G.endNight();
  };

  G.endNight = function () {
    G.enemies = []; G.spawnQueue = []; G.shots = [];
    G.emit('nightEnd', { kills: G.nightKills });
    if (G.bossKilledTonight) { G.phase = 'reward'; G.rewardChoices = G.rollRewards(); G.emit('rewardOpen', {}); return; }
    G.startDay();
  };
  G.skipNight = function () { for (const e of G.enemies) if (live(e)) { e.hp = 1; G.hurtEnemy(e, 999); } G.spawnQueue = []; };

  // ---- シーズン報酬 ----
  G.rollRewards = function () {
    const pool = C.rewards.filter((r) => !(r.kind === 'trap' && G.unlocked.includes(r.trap)) && !(r.once && G.relics[r.relic]));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(rnd(pool.length), 1)[0]);
    return out;
  };
  G.takeReward = function (r) {
    if (r.kind === 'seed') G.seeds[r.crop] += r.n;
    if (r.kind === 'trap') G.unlocked.push(r.trap);
    if (r.kind === 'relic') G.relics[r.relic] += r.v;
    if (r.kind === 'item') G.fert += r.fert;
    G.emit('reward', { r });
    G.startDay();
    G.say('「' + r.name + '」をゲットしたメモ!シーズン' + G.season() + 'の始まりメモ!');
  };

  G.gameOver = function () {
    G.phase = 'over'; G.emit('gameOver', {});
    G.result = { days: G.day, sales: G.totalSales, research: G.day + G.bosses * C.researchPerBoss, bosses: G.bosses, kills: G.kills };
  };
})();
