// ゲーム本体のロジック(盤面・昼の行動・夜の戦闘)。描画と入力は game-ui.js / game-menu.js、演出は game-fx.js。
(function () {
  const SF = window.SF, C = SF.CFG;
  const G = (SF.game = {});
  const R = C.rules;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  // ---- 乱数(シード付き)。ゲームの判定に使う乱数はすべてこれ。夜を何倍速で進めても同じ結果になるように ----
  G.setSeed = function (seed) { G.seed = (seed >>> 0) || 1; G._rs = G.seed; };
  G.rand = function () {
    let t = (G._rs = (G._rs + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  G.setSeed(Date.now());
  const rnd = (n) => Math.floor(G.rand() * n);

  // ---- 音(src/audio.js が無くても動くように) ----
  G.sfx = function (name, opts) { try { if (SF.audio && SF.audio.play) SF.audio.play(name, opts); } catch (e) { /* 音のエラーでゲームを止めない */ } };
  const panX = (x) => ({ pan: Math.max(-1, Math.min(1, (x / C.COLS) * 2 - 1)) * 0.6 });
  // ---- 演出用のイベント(game-fx.js が受け取る) ----
  const handlers = [];
  G.on = (fn) => handlers.push(fn);
  G.emit = function (type, data) { for (const h of handlers) { try { h(type, data || {}); } catch (e) { (SF.errors || []).push(String(e)); } } };

  // ---- エンティティ共通: FSM の更新。アニメが無い場合でも auto を進める(スプライト未作成でも遊べるように) ----
  G.FALLBACK_AUTO = 0.35; // 秒
  function tickFsm(fsm, dt) {
    if (!fsm) return;
    fsm.update(dt);
    const n = fsm.node;
    if (n && n.auto && fsm.anim && !SF.getAnim(fsm.anim) && fsm.t >= G.FALLBACK_AUTO) fsm.send(n.auto);
  }
  G.tickFsm = tickFsm;

  // ---- 状態の初期化 ----
  G.newRun = function (seed) {
    const s = C.start;
    G.setSeed(seed != null ? seed : (Date.now() ^ (Math.random() * 1e9)));
    Object.assign(G, {
      phase: 'day',          // day / night / reward / over / title
      day: 1, ap: 0, apMax: 0,
      money: s.money, power: s.power, water: s.water, fert: s.fert, fuel: s.fuel,
      houseHp: s.houseHp, houseMax: s.houseHp,
      seeds: Object.assign(Object.fromEntries(Object.keys(C.crops).map((k) => [k, 0])), s.seeds), // かけあわせ(品種合成)の分も 0 で
      unlocked: s.unlockedTraps.slice(),
      relics: { price: 0, ap: 0, range: 0 },
      storage: [],           // 倉庫の野菜 {crop, mult}
      kills: 0, totalSales: 0, bosses: 0,
      tilled: 0, planted: 0, // チュートリアル判定用
      robots: [], enemies: [], fx: [], floats: [], projs: [], spawnQueue: [],
      spawnT: 0, nightT: 0, speed: 1, acc: 0, rewardT: 0, bossAlive: false, bossKilledTonight: false,
      log: [], modalOpen: null, told: {}, bossSE: null,
      dice: null, diceWait: false, bonusAp: 0, rewardMult: 1, diceLog: [], // 運命のサイコロ(game-dice.js)
    });
    // 盤面
    G.tiles = [];
    for (let y = 0; y < C.ROWS; y++) { const row = []; for (let x = 0; x < C.COLS; x++) row.push({ x, y, soil: 0, type: 'soil', b: null, c: null }); G.tiles.push(row); }
    G.bver = (G.bver || 0) + 1;
    G.pathPts = [];
    for (let i = 0; i < C.path.length - 1; i++) {
      let [x0, y0] = C.path[i]; const [x1, y1] = C.path[i + 1];
      const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
      while (true) { G.tiles[y0][x0].type = 'path'; G.pathPts.push([x0, y0]); if (x0 === x1 && y0 === y1) break; x0 += dx; y0 += dy; }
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
    G.guide = { fsm: new SF.Fsm('guide', 'guide'), x: C.guide.x, y: C.guide.y, text: '', textT: 0, sticky: false, queue: [], seq: 0 };
    G.addRobot('robot');
    // 最初から建っている施設(母屋の近くのソーラー・ろ過装置)。1日目の朝から発電・浄水する
    for (const [type, x, y] of s.buildings || []) G.placeBuilding(type, x, y);
    G.startDay(true);
    G.emit('newRun');
  };

  // 建物をただで置く(最初からある施設用。ロボは使わず、落ちてくる演出もしない)
  G.placeBuilding = function (type, x, y) {
    const t = G.tile(x, y), d = C.buildings[type];
    if (!t || !d || t.type !== 'soil' || t.b || t.c) return null;
    const b = { type, x, y, cd: 0, connected: false, shut: false, lv: 1, kills: 0, invested: d.cost, priority: C.defaultPriority, dmgDone: 0, preset: true };
    if (d.kind === 'fence') b.hp = b.maxHp = d.hp;
    if (d.kind === 'trap') b.fsm = new SF.Fsm('trap', type);
    else if (d.kind === 'floor') G.initFloor(b);
    else if (d.kind === 'facility') { b.fsm = new SF.Fsm('facility', type); if (type !== 'filter') b.fsm.send('start'); }
    t.b = b;
    G.updateWires();
    return b;
  };

  G.addRobot = function (variant) {
    const r = { variant, fsm: new SF.Fsm('robot', variant), x: C.house.x - 0.5 - G.robots.length * 0.8, y: C.house.y + 2.5, jobs: [], mv: null, active: true, cd: 0, flip: false, target: null, idleT: 0 };
    r.no = G.robots.length;
    r.home = defaultHome(r.no);
    G.robots.push(r); return r;
  };
  // ---- ロボの作業範囲(持ち場から R.robotRadius マス以内。たて・よこ・ななめの四角) ----
  // ロボの番号: 本体が 1、クローンは作った順に 2, 3…(胸と持ち場の旗にも書く。game-ui.js)
  G.robotNo = (r) => ((r && r.no) | 0) + 1;
  G.robotName = (r) => 'ロボ' + G.robotNo(r);
  G.robotFull = (r) => G.robotName(r) + (r && r.variant === 'robot' ? '(タガヤ1号)' : '(クローン)');
  // 持ち場にできるマス(道・池・母屋の敷地・建物の上はだめ。畑や作物の上はよい)。r: 動かすロボ(ほかのロボの持ち場とは重ねない)
  G.homeErr = function (x, y, r) {
    const t = G.tile(x, y);
    if (!t) return '盤面の外だメモ。';
    if (t.type === 'path') return 'そこは敵の通り道だメモ。ロボは道の上では待てないメモ。';
    if (t.type === 'water') return 'そこは池だメモ。';
    if (t.type === 'house') return 'そこは母屋の敷地だメモ。';
    if (t.b) return 'そこには' + C.buildings[t.b.type].name + 'があるメモ。';
    const o = G.robots.find((q) => q !== r && q.home && q.home.x === x && q.home.y === y);
    if (o) return 'そこは' + G.robotName(o) + 'の持ち場だメモ。';
    return null;
  };
  function defaultHome(i) {
    const homes = R.robotHomes || [[C.house.x - 2, C.house.y]];
    const [hx, hy] = homes[i % homes.length];
    let best = null, bd = Infinity;
    for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) {
      if (!G.tiles || G.homeErr(x, y, null)) continue;
      const d = Math.abs(x - hx) + Math.abs(y - hy);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best || { x: hx, y: hy };
  }
  G.inRange = (r, x, y) => !!(r && r.home && Math.max(Math.abs(x - r.home.x), Math.abs(y - r.home.y)) <= R.robotRadius);
  // そのマスを受け持てるロボ(電力があって動けるロボだけ)
  G.coverBots = (x, y) => G.robots.filter((r) => r.active && G.inRange(r, x, y));

  G.tile = (x, y) => (G.tiles[y] && G.tiles[y][x]) || null;
  // 建物の一覧(建設・撤去で G.bver が変わるまでキャッシュ。夜は毎ステップ何度も呼ぶので)
  let bcache = null, bcacheVer = -1;
  G.buildings = () => {
    if (bcache && bcacheVer === G.bver) return bcache.slice();
    const out = []; for (const row of G.tiles) for (const t of row) if (t.b) out.push(t.b);
    bcache = out; bcacheVer = G.bver; return out.slice();
  };
  G.traps = () => G.buildings().filter((b) => b.fsm && b.fsm.entityId === 'trap');
  G.crops = () => { const out = []; for (const row of G.tiles) for (const t of row) if (t.c) out.push(t.c); return out; };
  G.count = (type) => G.buildings().filter((b) => b.type === type).length;
  G.powerCap = () => C.housePowerCap + G.count('battery') * C.buildings.battery.cap;
  G.isBossDay = () => G.day % C.bossEvery === 0;
  G.season = () => Math.floor((G.day - 1) / C.bossEvery) + 1;
  // 品種改良(src/game-breed.js)。無くても動くように。tr = 植えた時の性質
  const BR = () => SF.breed;
  G.price = (item) => Math.round(C.crops[item.crop].price * item.mult * (1 + G.relics.price) * (item.tr && BR() ? BR().priceMult(item.tr) : 1));
  G.cropName = (c) => (BR() ? BR().cropName(c) : C.crops[c.crop].name);
  // 今見せる作物(元の4種類 + 合成で見つけた・タネを持っているかけあわせ)。タネまきのメニュー・HUD・品種改良の一覧
  G.cropKnown = (k) => !!C.crops[k] && (!C.crops[k].hybrid || G.seeds[k] > 0 || !!(G.found && G.found[k]) || G.crops().some((c) => c.crop === k));
  G.cropKeys = () => Object.keys(C.crops).filter(G.cropKnown);
  G.cropDays = (c) => c.need || C.crops[c.crop].days; // 育つ日数(品種改良の「小さい」で短くなる。植えた時に決まる)
  // 母屋・ロケット・複製機(固定の施設)のマス
  G.fixedAt = function (x, y) {
    if (x >= C.house.x && x < C.house.x + 2 && y >= C.house.y && y < C.house.y + 2) return 'house';
    if (x === C.rocketPad.x && (y === C.rocketPad.y || y === C.rocketPad.y + 1)) return 'rocket';
    if (x === C.cloner.x && y === C.cloner.y) return 'cloner';
    return null;
  };

  // ---- 遠い畑のルール ----
  // 母屋(2x2)からの縦横距離
  G.houseDist = function (x, y) {
    const H = C.house;
    const dx = Math.max(H.x - x, 0, x - (H.x + 1)), dy = Math.max(H.y - y, 0, y - (H.y + 1));
    return dx + dy;
  };
  // どのロボの作業範囲にも入っていない(=作業は AP 2)
  G.isFar = (x, y) => !G.coverBots(x, y).length;
  G.apCost = (x, y) => 1 + (x != null && G.isFar(x, y) ? R.farExtraAp : 0);
  // 行動ごとの AP。収穫は AP を使わない(ロボの範囲の外でも 0)
  G.toolAp = (tool, x, y) => (C.freeAp.includes(tool) ? 0 : G.apCost(x, y));
  G.smellRadius = (day) => Math.min(R.smellMax, R.smellBase + R.smellPerDay * (day || G.day));

  // ---- ワナの能力値 ----
  G.trapStats = function (type, lv) {
    const d = C.buildings[type], L = C.trapLevels[Math.max(0, Math.min(C.trapLevels.length, lv || 1) - 1)];
    const interval = d.interval / L.rate;
    const st = {
      lv: L.lv, dmg: Math.round(d.dmg * L.dmg * 10) / 10, interval, rate: 1 / interval,
      range: d.range + L.range + G.relics.range, splash: d.splash ? d.splash + L.splash : 0,
      slow: d.slow ? Math.min(0.8, d.slow + L.slow) : 0, slowTime: d.slowTime || 0,
      nightPower: d.nightPower, cost: d.cost,
      antiAir: d.antiAir == null ? 1 : d.antiAir, pierce: d.pierce || 0,
    };
    st.air = st.antiAir > 0;
    st.dps = st.dmg * st.rate;
    return st;
  };
  // レーダーチャートの評価値(0〜5)
  // 8軸: 攻撃力 dmg / 連射力 rate / 射程 range / 範囲 area / 足止め slow / 対空 air / 貫通 pierce / 省電力 power
  G.radar = function (st) {
    const M = C.radarMax, cl = (v) => Math.round(Math.max(0, Math.min(5, v)) * 100) / 100;
    const acts = st.dmg > 0 || st.slow > 0;
    return {
      dmg: cl((st.dmg / M.dmg) * 5), rate: cl((acts ? st.rate / M.rate : 0) * 5), range: cl((st.range / M.range) * 5),
      area: cl((st.splash / M.area) * 5) || (st.slow ? cl((st.range / M.range) * 5 * 0.7) : 0), slow: cl((st.slow / M.slow) * 5),
      air: cl(acts ? (st.antiAir / M.air) * 5 : 0), pierce: cl((st.pierce / M.pierce) * 5), power: cl((1 - st.nightPower / M.power) * 5),
    };
  };
  // 総合ランク(8軸の平均から S / A / B / C)
  G.radarRank = function (vals) {
    const ks = Object.keys(vals), avg = ks.reduce((a, k) => a + vals[k], 0) / ks.length;
    const r = C.radarRank.find(([, v]) => avg >= v);
    return { rank: r ? r[0] : 'C', avg };
  };
  G.upgradeCost = (b) => (b.lv >= C.trapLevels.length ? null : Math.round(C.buildings[b.type].cost * C.trapLevels[b.lv].costMul));
  G.refund = (b) => Math.floor((b.invested || C.buildings[b.type].cost) * C.demolishRefund);
  G.setPriority = function (b, p) { if (b && C.priorities.some((q) => q[0] === p)) { b.priority = p; G.sfx('ui_select'); } };

  // ---- メッセージ ----
  G.toast = function (msg, kind) { G.toastMsg = msg; G.toastT = 3; G.toastKind = kind || 'info'; G.toastSeq = (G.toastSeq || 0) + 1; if (kind === 'err') G.sfx('ui_deny'); };
  G.say = function (text, mood, sticky) {
    const gd = G.guide; gd.text = text; gd.textT = Math.max(6, text.length * 0.15); gd.sticky = !!sticky; gd.seq++;
    if (mood === 'alarm') { gd.fsm.send('alarm'); G.sfx('memori_alarm'); }
    else if (mood === 'cheer') { if (gd.fsm.state !== 'float') gd.fsm.send('quiet'); gd.fsm.send('cheer'); }
    else { if (gd.fsm.state === 'alarm') gd.fsm.send('quiet'); gd.fsm.send('talk'); }
  };
  // 新しいルールを一度だけ説明する
  G.explain = function (id, text) {
    if (G.told[id]) return false;
    G.told[id] = true;
    const gd = G.guide;
    if (!gd.text || gd.sticky) G.say(text); else gd.queue.push(text);
    return true;
  };

  // ---- 電線: 電源(母屋・ソーラー・蓄電池・発電機)から4マス以内、電柱で延長 ----
  G.powerNodes = function () {
    const nodes = [{ x: C.house.x + 0.5, y: C.house.y + 0.5, src: true }];
    for (const b of G.buildings()) if ((C.buildings[b.type].source || (b.type === 'pole' && b.connected))) nodes.push(b);
    return nodes;
  };
  G.updateWires = function () {
    G.bver = (G.bver || 0) + 1;
    const blds = G.buildings();
    const nodes = [{ x: C.house.x + 0.5, y: C.house.y + 0.5, src: true }];
    for (const b of blds) { b.connected = false; b.links = []; if (C.buildings[b.type].source) { b.connected = true; nodes.push(b); } }
    const Rw = C.wireRange + 0.01;
    const poles = blds.filter((b) => b.type === 'pole');
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of poles) if (!p.connected) {
        const n = nodes.find((n) => dist(n.x, n.y, p.x, p.y) <= Rw);
        if (n) { p.connected = true; p.wireFrom = n; nodes.push(p); grew = true; }
      }
    }
    for (const b of blds) if (C.buildings[b.type].kind === 'trap') {
      const n = nodes.find((n) => dist(n.x, n.y, b.x, b.y) <= Rw);
      b.connected = !!n; b.wireFrom = n || null;
    }
    G.updateWater();
    G.syncTraps();
  };
  // 電線が届くか(置く前の確認用)
  G.powered = (x, y) => G.powerNodes().some((n) => dist(n.x, n.y, x, y) <= C.wireRange + 0.01);
  // 水道: ろ過装置からパイプでつなぎ、ろ過装置・パイプから waterReach マス以内の畑に水やり
  G.updateWater = function () {
    const blds = G.buildings();
    const nodes = blds.filter((b) => b.type === 'filter');
    const pipes = blds.filter((b) => b.type === 'pipe');
    for (const p of pipes) { p.connected = false; p.wireFrom = null; }
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of pipes) if (!p.connected) {
        const n = nodes.find((n) => dist(n.x, n.y, p.x, p.y) <= R.pipeLink + 0.01);
        if (n) { p.connected = true; p.wireFrom = n; nodes.push(p); grew = true; }
      }
    }
    G.waterNodes = nodes;
    G.waterGrid = [];
    for (let y = 0; y < C.ROWS; y++) { const row = []; for (let x = 0; x < C.COLS; x++) row.push(nodes.some((n) => dist(n.x, n.y, x, y) <= R.waterReach + 0.01)); G.waterGrid.push(row); }
  };
  G.watered = (x, y) => !!(G.waterGrid && G.waterGrid[y] && G.waterGrid[y][x]);
  // ワナの on/off を FSM に反映(power / nopower)
  G.syncTraps = function () {
    let on = 0, off = 0;
    for (const b of G.traps()) {
      const want = b.connected && !b.shut;
      if (want && b.fsm.state === 'off') { b.fsm.send('power'); on++; }
      if (!want && b.fsm.state !== 'off') { b.fsm.send('nopower'); off++; }
    }
    if (on && G.phase === 'day') G.sfx('power_on');
    if (off) G.sfx('power_off');
  };
  // 何個のワナがそのマスを守っているか(カラスの狙い用)
  G.coverage = function (x, y) {
    let n = 0;
    for (const b of G.traps()) if (b.fsm.state !== 'off' && dist(b.x + 0.5, b.y + 0.5, x + 0.5, y + 0.5) <= G.trapStats(b.type, b.lv).range + 0.5) n++;
    return n;
  };

  // ---- 夜の速度(1倍 / 4倍 / 8倍 / 16倍)。BGM のテンポも少し上げる ----
  G.setTempo = function (m) { try { SF.audio && SF.audio.setTempo && SF.audio.setTempo(m); } catch (e) { /* 音のエラーでゲームを止めない */ } };
  G.setSpeed = function (sp) {
    const i = C.nightSpeeds.indexOf(sp); if (i < 0) return;
    G.speed = sp;
    if (G.phase === 'night') G.setTempo(C.nightTempo[i]);
  };

  // ---- 朝 ----
  G.startDay = function (first) {
    G.phase = 'day';
    G.setTempo(1.0);
    const lines = [];
    if (!first) { G.day++; G.sfx('morning'); }
    const shutN = first ? 0 : G.nightShut || 0; G.nightShut = 0; // ゆうべ電力切れで止まったワナの数
    for (const b of G.buildings()) { b.shut = false; b.pending = false; }
    G.projs = [];
    // 夜明け: 見張りをやめる
    for (const r of G.robots) { if (r.fsm.state === 'guard' || r.fsm.state === 'punch') { r.fsm.force('guard'); r.fsm.send('dawn'); } r.x = Math.max(0.5, Math.min(C.COLS - 0.5, r.x)); }
    // ロケット帰還
    const rk = G.rocket;
    if (rk.fsm.state === 'away' && --rk.daysLeft <= 0) {
      const sum = rk.cargo.reduce((a, it) => a + Math.round(G.price(it) * rk.market.mult), 0) + (G.goodsSale ? G.goodsSale(rk) : 0); // 卵・牛乳も(src/game-critters.js)
      G.money += sum; G.totalSales += sum; rk.cargo = []; rk.fsm.send('return');
      lines.push(`ロケットが${rk.market.name}から帰還!売上 ${sum}C`);
      G.sfx('rocket_land'); G.emit('rocketLand', { amount: sum });
    }
    // 発電
    const cap = G.powerCap(), solar = G.count('solar') * C.buildings.solar.gen;
    G.power = Math.min(cap, G.power + solar);
    // ロボの電力
    G.apMax = 0;
    let tired = 0;
    for (const r of G.robots) {
      r.jobs = []; r.mv = null;
      if (G.power >= C.robotPowerPerDay) { G.power -= C.robotPowerPerDay; r.active = true; if (r.fsm.state === 'charge') r.fsm.send('power'); G.apMax += r.variant === 'robot' ? C.apFirst : C.apClone; }
      else { r.active = false; if (r.fsm.state !== 'charge') { r.fsm.force('idle'); r.fsm.send('nopower'); } tired++; }
    }
    G.apMax += G.relics.ap;
    if (G.bonusAp) { G.apMax += G.bonusAp; lines.push('サイコロの特典で AP+' + G.bonusAp + 'メモ!'); G.bonusAp = 0; } // 運命のサイコロ
    if (tired) lines.push(`電力不足でロボ${tired}体が充電待ちメモ…`);
    if (shutN) lines.push(`ゆうべは電力が足りず、ワナが${shutN}個止まったメモ!電気を作るのは【ソーラー発電所】(1つで毎朝+${C.buildings.solar.gen})。【蓄電池】は貯められる量を増やすだけメモ。`);
    // 施設
    for (const b of G.buildings()) {
      if (b.type === 'filter') {
        if (G.power >= C.buildings.filter.power) { G.power -= C.buildings.filter.power; G.water = Math.min(C.waterCap, G.water + C.buildings.filter.water); if (b.fsm.state === 'off') b.fsm.send('start'); }
        else { b.fsm.send('stop'); lines.push('ろ過装置の電力が足りないメモ!'); }
      } else if (b.type === 'solar') { if (b.fsm.state === 'off') b.fsm.send('start'); }
      else if (b.type === 'battery') { if (G.power > 0 && b.fsm.state === 'off') b.fsm.send('start'); }
    }
    G.updateWires();
    // 作物の成長(1マス浄水1。ろ過装置・パイプから届かないマスは水がもらえない)
    let thirsty = 0, dry = 0, watered = 0;
    for (const c of G.crops()) {
      if (c.fsm.state === 'picked' || c.fsm.state === 'eaten') continue;
      c.dry = !G.watered(c.x, c.y);
      if (c.dry) { dry++; c.thirsty = false; continue; }
      if (G.water >= 1) { G.water--; c.days++; c.thirsty = false; watered++; G.syncCrop(c); } else { c.thirsty = true; thirsty++; }
    }
    if (watered && !first) { G.sfx('water'); G.emit('watered'); }
    if (thirsty) lines.push(`浄水が足りず${thirsty}マスが育たなかったメモ。ろ過装置を増やすメモ!`);
    if (dry) lines.push(`水が届かない畑が${dry}マスあるメモ。ろ過装置かパイプを近くに置くメモ。`);
    G.ap = G.apMax;
    if (G.day === 1) G.tutorial();
    else {
      const ripe = G.crops().filter((c) => c.fsm.state === 'grown' || c.fsm.state === 'ripe').length;
      if (ripe) lines.push(`収穫できる作物が${ripe}マスあるメモ。`);
      if (G.isBossDay()) lines.push('今夜は…女王イナゴが来る気がするメモ。ワナを増やすメモ!');
      const greet = ['おはようメモ!', '朝だメモ。今日も土がきれいメモ。', 'おはようメモ。宇宙の朝日はまぶしいメモ。'][rnd(3)];
      G.say(greet + ' ' + (lines.join(' ') || '今日も畑をがんばるメモ。'));
      if (G.day === 2) G.guide.queue.push('ヒント: マスを【クリック】すると、そこでできることが全部出るメモ。ワナの強化もそこからメモ!', '育った作物は【ダブルクリック】で収穫 →【ロケット出荷】でお金になるメモ。燃料3を使うメモ。');
      if (dry) G.explain('water', '作物はろ過装置か【パイプ】から' + R.waterReach + 'マス以内じゃないと水がもらえず、育たないメモ。パイプは' + C.buildings.pipe.cost + 'Cでつなげて延ばせるメモ。');
      if (C.wave(G.day).includes('beetle')) G.explain('beetle', '今夜から甲殻ビートルが来るメモ。かたい装甲で母屋をねらうけど…弱点は【かかし灯台】の光!目がくらんでひっくり返って、' + C.beetleFlip.time + '秒のあいだ装甲0・ダメージ×' + C.beetleFlip.dmgMult + 'になるメモ。母屋への道ぞいに置くといいメモ!');
      if (C.wave(G.day).includes('crow')) G.explain('crow', '今夜からメテオカラスが来るメモ。カラスは【ワナに守られていない作物】をねらって一直線に飛ぶメモ。ジョウロ砲は空に強い(対空×1.5)けど、トラクター砲の砲弾は空だと当たりにくい(対空×0.5)メモ!');
    }
    G.emit('morning', { first });
    if (SF.dice && !first) SF.dice.onMorning(); // when: 'day' のときだけ朝に振る
  };

  // 作物: 経過日数 → 目標の段階まで grow を送る
  G.syncCrop = function (c) {
    const n = G.cropDays(c);
    const target = c.days === 0 ? 'seed' : c.days < n ? 'sprout' : c.days === n ? 'grown' : 'ripe';
    for (let i = 0; i < 4 && c.fsm.state !== target; i++) if (!c.fsm.send('grow')) break;
  };
  G.cropValue = (c) => C.crops[c.crop].price * (c.tr && BR() ? BR().priceMult(c.tr) : 1) * (c.fsm.state === 'ripe' ? 1.2 : c.fsm.state === 'grown' ? 1 : c.fsm.state === 'sprout' ? 0.7 : 0.4);

  // ---- チュートリアル(1日目) ----
  // 手順・ハイライト・進み方は src/game-help.js(SF.tut)。ここは「チュートリアルが動いていない時」の1日目のあいさつだけ。
  G.tutorial = function () {
    if (SF.tut && SF.tut.active) return SF.tut.check();
    if (G.day === 1 && G.phase === 'day' && !G.told.day1) {
      G.told.day1 = true;
      G.say('1日目だメモ!母屋のそばにソーラーと水ろ過装置はもう建ってるメモ。畑にタネをまいて、道のそばにワナを置くメモ。わからなくなったら右上の【?】(H キー)メモ。');
    }
  };

  // ---- 昼の行動 ----
  // 戻り値: エラーメッセージ(日本語)または null
  function needAp(n) { n = n || 1; return G.ap < n ? (n > 1 ? `APが足りないメモ(ロボの範囲の外なので${n}AP必要)。` : 'APが足りないメモ。【夜にする】で次の日へ。') : null; }
  function freeTile(t) {
    if (!t) return '盤面の外だメモ。';
    if (t.type === 'path') return 'そこは敵の通り道だメモ。';
    if (t.type === 'water') return 'そこは池だメモ。';
    if (t.type === 'house') return 'そこは母屋の敷地だメモ。';
    if (t.b) return 'そこには' + C.buildings[t.b.type].name + 'があるメモ。';
    if (t.c) return 'そこには作物が植わっているメモ。';
    if (t.a) return 'そこには家畜(' + C.livestock.kinds[t.a.kind].name + ')がいるメモ。';
    return null;
  }
  // 行動に必要なもの(表示用)。{ ap, money, fert, seed }
  G.cost = function (tool, x, y, arg) {
    const t = G.tile(x, y), ap = G.toolAp(tool, x, y);
    switch (tool) {
      case 'till': return { ap };
      case 'untill': return { ap: 0, free: true };
      case 'fert': return { ap, fert: 1 };
      case 'plant': return { ap, seed: arg };
      case 'harvest': return { ap: 0, free: true };
      case 'build': return { ap, money: C.buildings[arg] ? C.buildings[arg].cost : 0 };
      case 'pasture': return { ap };
      case 'upgrade': return { ap, money: t && t.b ? G.upgradeCost(t.b) : 0 };
      case 'demolish': return { ap, refund: t && t.b ? G.refund(t.b) : 0 };
      case 'repair': return { ap: 0, free: true, money: C.buildings.fence.repairCost };
      case 'home': return { ap: 0, free: true };
    }
    return {};
  };
  G.check = function (tool, x, y, arg) {
    if (G.phase !== 'day') return '今は昼じゃないメモ。夜は作業できないメモ。';
    const t = G.tile(x, y);
    if (!t) return '盤面の外だメモ。';
    const apc = G.toolAp(tool, x, y);
    const e = apc ? needAp(apc) : null; if (e) return e;
    switch (tool) {
      case 'untill': { const f = freeTile(t); if (f) return f; if (t.type !== 'soil' || t.soil === 0) return 'もう荒れ地だメモ。'; return null; }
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
        if (s !== 'grown' && s !== 'ripe') return 'まだ育っていないメモ(あと' + Math.max(1, G.cropDays(t.c) - t.c.days) + '日)。';
        return null;
      }
      case 'build': {
        if (C.buildings[arg] && C.buildings[arg].kind === 'floor') return G.floorCheck(t, arg); // 床のワナは道の上だけ(src/game-critters.js)
        const f = freeTile(t); if (f) return f;
        if (t.soil > 0) return '畑の上には建てられないメモ。耕していない荒れ地に建てるメモ。';
        const d = C.buildings[arg]; if (!d) return '建てる物を選ぶメモ。';
        if (d.kind === 'trap' && !G.unlocked.includes(arg)) return d.name + 'はまだ設計図がないメモ(シーズン報酬で解放)。';
        if (G.money < d.cost) return 'お金が足りないメモ(' + d.cost + 'C 必要)。';
        return null;
      }
      case 'upgrade': {
        if (!t.b || C.buildings[t.b.type].kind !== 'trap') return '強化できるのはワナだけだメモ。';
        if (t.b.lv >= C.trapLevels.length) return 'もう最大レベル(Lv' + C.trapLevels.length + ')だメモ!';
        const c = G.upgradeCost(t.b);
        if (G.money < c) return 'お金が足りないメモ(' + c + 'C 必要)。';
        return null;
      }
      case 'demolish': {
        if (!t.b) return '撤去できる物がないメモ。';
        return null;
      }
      case 'home': {
        const r = G.robots[arg | 0]; if (!r) return 'ロボを選ぶメモ。';
        if (r.home && r.home.x === x && r.home.y === y) return 'もう' + G.robotName(r) + 'の持ち場だメモ。';
        return G.homeErr(x, y, r);
      }
      case 'pasture': return G.checkRelease ? G.checkRelease(x, y, arg) : '?'; // 家畜を放す(src/game-critters.js。連続で置ける道具)
      case 'repair': {
        if (!t.b || t.b.type !== 'fence') return '修理できるのは柵だけだメモ。';
        if (t.b.hp >= t.b.maxHp) return 'まだ傷んでいないメモ。';
        if (G.money < C.buildings.fence.repairCost) return 'お金が足りないメモ(' + C.buildings.fence.repairCost + 'C 必要)。';
        return null;
      }
    }
    return '?';
  };

  G.act = function (tool, x, y, arg) {
    if (tool === 'pasture') return G.releaseAnimal(x, y, arg); // 家畜を放す(src/game-critters.js)
    const err = G.check(tool, x, y, arg);
    if (err) { G.toast(err, 'err'); return false; }
    const t = G.tile(x, y), apc = G.toolAp(tool, x, y);
    G.ap -= apc;
    if (apc > 1) G.explain('far', 'ロボの作業範囲(点線の四角)の外は、遠くまで歩くので【AP' + apc + '】かかるメモ。大変メモ…。ロボのメニューの【持ち場を動かす】で、よく使う畑の近くに置くと AP 1 で済むメモ!');
    let job = { tool, x, y, arg, heavy: apc > 1 };
    switch (tool) {
      case 'till': t.soil = 1; G.tilled++; job.sfx = 'till'; break;
      case 'untill': t.soil = 0; t.fertile = 0; job.tool = 'till'; job.sfx = 'till'; break; // 更地に戻す(AP 0。土の良さも消える)
      case 'fert': t.soil++; G.fert--; if (t.c) t.c.soilAtPlant = Math.max(t.c.soilAtPlant, t.soil); job.sfx = 'fertilize'; break;
      case 'plant': {
        G.seeds[arg]--; G.planted++;
        t.c = { crop: arg, x, y, fsm: new SF.Fsm('crop', arg), days: 0, soilAtPlant: t.soil, thirsty: false, dry: !G.watered(x, y) };
        if (BR()) { t.c.tr = BR().traits(arg); t.c.need = BR().days(arg, t.c.tr); } // 品種改良: 今の性質で育つ
        job.sfx = 'plant';
        if (t.c.dry) G.explain('water', 'そのマスは水が届かないメモ!作物はろ過装置か【パイプ】(' + C.buildings.pipe.cost + 'C)から' + R.waterReach + 'マス以内じゃないと育たないメモ。');
        break;
      }
      case 'harvest': {
        const h = harvestAt(t, x, y);
        job.sfx = h.ripe ? 'harvest_ripe' : 'harvest'; job.crop = h.crop; job.ripe = h.ripe;
        if (!(G.toastT > 2.9 && String(G.toastMsg).includes('品種改良ポイント'))) G.toast(h.name + 'を収穫!' + (h.back ? ' タネ+' + h.back + (h.ripe ? '(完熟)' : '') : '') + (h.xp ? ' 熟練度+' + h.xp : '') + (h.poor ? '(土が合わず品質' + Math.round(h.poor * 100) + '%)' : ''));
        break;
      }
      case 'build': {
        const d = C.buildings[arg];
        G.money -= d.cost;
        const b = { type: arg, x, y, cd: 0, connected: false, shut: false, lv: 1, kills: 0, invested: d.cost, priority: C.defaultPriority, dmgDone: 0 };
        if (d.kind === 'trap') b.fsm = new SF.Fsm('trap', arg);
        else if (d.kind === 'floor') G.initFloor(b);
        else if (d.kind === 'facility') { b.fsm = new SF.Fsm('facility', arg); if (arg !== 'filter') b.fsm.send('start'); }
        else if (d.kind === 'fence') b.hp = b.maxHp = d.hp;
        t.b = b;
        b.pending = true; // ロボが着いたら上から落ちてくる(演出)
        G.updateWires();
        job.sfx = 'build'; job.b = b;
        if (d.kind === 'trap' && !b.connected) G.toast(d.name + 'は電線が届いていないメモ!電源か電柱の4マス以内に置くメモ。', 'warn');
        else if (d.kind === 'trap' && G.nightDemand() > G.power) G.toast(`${d.name}を建てたメモ。でも今夜の電力${Math.floor(G.power)} < ワナが使う${G.nightDemand()}。足りない分のワナは夜に止まるメモ!【ソーラー発電所】を増やすメモ。`, 'warn');
        else if (d.kind === 'floor') G.toast(G.floorMsg(b));
        else if (d.kind === 'fence') G.toast('柵を建てたメモ。歩く敵はここを通れないメモ(耐久' + d.hp + ')。');
        else if (d.kind === 'pipe' && !b.connected) G.toast('パイプがろ過装置につながっていないメモ!ろ過装置か他のパイプの' + R.pipeLink + 'マス以内に置くメモ。', 'warn');
        else G.toast(d.name + 'を建てたメモ。' + (arg === 'filter' ? '明日の朝から浄水を作るメモ。' : arg === 'solar' ? '明日の朝から発電するメモ。' : ''));
        if (d.kind === 'fence') G.explain('fence', '柵は【歩く敵が通れない壁】メモ。バッタは柵をよけて回り道するか、かじって壊すメモ(耐久' + d.hp + '、0で壊れる)。畑を囲むと食べられにくいメモ!カラスは飛びこえるから気をつけるメモ。傷んだ柵は昼に【修理】(' + d.repairCost + 'C)。');
        if (arg === 'filter') G.explain('pipe', 'ろ過装置の水は' + R.waterReach + 'マスまで届くメモ(青い範囲)。遠くに畑を作るなら【パイプ】(' + C.buildings.pipe.cost + 'C)でつなぐメモ。');
        break;
      }
      case 'upgrade': {
        const b = t.b, c = G.upgradeCost(b);
        G.money -= c; b.invested += c; b.lv++;
        job.sfx = 'upgrade';
        G.toast(C.buildings[b.type].name + 'を Lv' + b.lv + ' に強化したメモ!');
        G.emit('upgrade', { b });
        break;
      }
      case 'repair': {
        const b = t.b, cost = C.buildings.fence.repairCost;
        G.money -= cost; b.hp = b.maxHp;
        job.sfx = 'build';
        G.toast('柵を修理したメモ(耐久 ' + b.maxHp + '/' + b.maxHp + ')。');
        break;
      }
      case 'home': {
        const r = G.robots[arg | 0];
        r.home = { x, y };
        r.jobs = r.jobs.filter((j) => j.tool !== 'home');
        r.jobs.push(Object.assign(job, { tx: x + 0.5, ty: y + 0.5, sfx: 'ui_select' }));
        G.toast(G.robotName(r) + 'の持ち場をここにしたメモ。まわり' + R.robotRadius + 'マス(点線の四角)の作業は AP 1 メモ。');
        G.emit('robotHome', { robot: r, x, y });
        G.tutorial();
        return true;
      }
      case 'demolish': {
        const b = t.b, back = G.refund(b);
        G.money += back; t.b = null;
        G.updateWires();
        job.sfx = 'demolish'; job.type = b.type;
        G.toast(C.buildings[b.type].name + 'を撤去したメモ(' + back + 'C 戻ったメモ)。');
        break;
      }
    }
    const r = G.sendRobot(x, y, job);
    if (apc > 1) { G.heavy = { seq: ((G.heavy && G.heavy.seq) || 0) + 1, ap: apc, left: G.ap, x, y }; G.emit('heavy', { robot: r, x, y, ap: apc }); }
    G.tutorial();
    return true;
  };

  // 1マス収穫する(倉庫へ・タネが戻る・熟練度・土がやせる)。収穫(G.act)とまとめて収穫で使う
  function harvestAt(t, x, y) {
    const c = t.c, ripe = c.fsm.state === 'ripe', cd = C.crops[c.crop], ref = c.fsm.anim;
    c.fsm.send('harvest');
    const poor = c.soilAtPlant >= cd.soil ? 0 : BR() ? BR().poorMult(c.tr) : C.poorSoilMult;
    G.storage.push({ crop: c.crop, mult: poor || 1, tr: c.tr });
    const xp = BR() ? BR().onHarvest(c.crop, ripe, x, y) : 0; // 品種改良の熟練度
    const back = (C.harvestSeeds || 0) + (ripe ? cd.ripeSeeds : 0); // 収穫でタネが戻る(完熟ならさらに +ripeSeeds)
    G.seeds[c.crop] += back;
    t.c = null; t.soil = Math.max(C.harvestSoilMin, t.soil - 1);
    return { crop: c.crop, name: G.cropName(c), ripe, back, xp, poor, x, y, ref, tr: c.tr, price: G.price({ crop: c.crop, mult: poor || 1, tr: c.tr }) };
  }
  // ---- まとめて収穫(AP 0・昼だけ)。all = false: 完熟だけ / true: 育った(grown)野菜も全部 ----
  G.bulkTargets = (all) => G.crops().filter((c) => c.fsm.state === 'ripe' || (all && c.fsm.state === 'grown'));
  G.checkBulk = function (all) {
    if (G.phase !== 'day') return '収穫は昼だけだメモ。';
    if (G.bulkTargets(all).length) return null;
    const grown = G.bulkTargets(true).length;
    return all ? '収穫できる野菜がないメモ。' : grown ? '完熟の野菜がないメモ(育った野菜は' + grown + 'つ。【育った野菜も全部】ならとれるメモ)。' : '完熟の野菜がないメモ。完熟は育ってから1日待つとなるメモ。';
  };
  G.bulkHarvest = function (all) {
    const err = G.checkBulk(all); if (err) { G.toast(err, 'err'); return null; }
    // 母屋に近い順に(演出もこの順にポンポン)
    const list = G.bulkTargets(all).sort((a, b) => G.houseDist(a.x, a.y) - G.houseDist(b.x, b.y) || a.y - b.y || a.x - b.x);
    const out = [], cnt = {};
    let seeds = 0, xp = 0, ripeN = 0, value = 0;
    for (const c of list) {
      const h = harvestAt(G.tile(c.x, c.y), c.x, c.y);
      out.push(h); seeds += h.back; xp += h.xp; value += h.price; if (h.ripe) ripeN++;
      cnt[h.name] = (cnt[h.name] || 0) + 1;
    }
    G.bulkCount = (G.bulkCount || 0) + 1;
    const names = Object.entries(cnt).map(([n, k]) => n + '×' + k).join('・');
    const msg = 'まとめて収穫!' + names + '(' + out.length + '個' + (ripeN ? '・完熟' + ripeN : '') + ')タネ+' + seeds + (xp ? ' 熟練度+' + xp : '') + ' 倉庫の見込み +' + value + 'C';
    if (!(G.toastT > 2.9 && String(G.toastMsg).includes('品種改良ポイント'))) G.toast(msg); else G.guide.queue.push(msg);
    const r = G.robots.find((q) => q.active);
    if (r && out.length) { r.jobs.push({ tool: 'bulk', x: out[0].x, y: out[0].y, tx: out[0].x + 0.5, ty: out[0].y + 0.5 }); }
    G.emit('bulkHarvest', { list: out, all: !!all, seeds, xp, value });
    G.explain('bulk', '【まとめて収穫】は完熟の野菜を一気にとるメモ!AP はいらないメモ。育ったばかりの野菜もとりたい時は【育った野菜も全部】メモ。');
    G.tutorial();
    return out;
  };

  // 道具を使わない行動
  G.buyFert = function () {
    if (G.phase !== 'day') return G.toast('市場は昼だけだメモ。', 'err');
    if (G.money < C.fertPrice) return G.toast('お金が足りないメモ。', 'err');
    G.money -= C.fertPrice; G.fert++; G.toast('肥料を買ったメモ(' + C.fertPrice + 'C)。'); G.sfx('coin');
  };
  G.rocketInfo = function () {
    // 積めるのは重さの合計 capacity まで(ふつうの野菜は1。品種改良の「重い/軽い」で変わる)。高い順に、入る物を積む
    const items = []; let w = 0;
    for (const it of G.storage.slice().sort((a, b) => G.price(b) - G.price(a))) { const l = it.tr && BR() ? BR().load(it.tr) : 1; if (w + l > C.rocket.capacity + 1e-6) continue; w += l; items.push(it); }
    return { items, value: items.reduce((a, it) => a + G.price(it), 0) };
  };
  G.checkRocket = function () {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    if (G.rocket.fsm.state !== 'idle') return 'ロケットは今いないメモ(あと' + G.rocket.daysLeft + '日)。';
    if (!G.storage.length && !(G.goodsCount && G.goodsCount())) return '倉庫に野菜がないメモ。先に【収穫】メモ。';
    if (G.fuel < C.rocket.fuel) return '燃料が足りないメモ(' + C.rocket.fuel + '必要)。【精製】で野菜を燃料にできるメモ。';
    return needAp();
  };
  G.launch = function (marketId) {
    const e = G.checkRocket(); if (e) { G.toast(e, 'err'); return false; }
    const m = C.rocket.markets.find((m) => m.id === marketId) || C.rocket.markets[0];
    const { items, value } = G.rocketInfo();
    for (const it of items) G.storage.splice(G.storage.indexOf(it), 1);
    G.ap--; G.fuel -= C.rocket.fuel;
    G.rocket.cargo = items; G.rocket.market = m; G.rocket.daysLeft = m.days;
    const gt = G.goodsText ? G.goodsText() : '', gv = G.goodsValue ? G.goodsValue() : 0; // 卵・牛乳(冷蔵コンテナ。積める数は減らない)
    G.rocket.goods = G.loadGoods ? G.loadGoods() : null;
    G.rocket.fsm.send('launch');
    G.sfx('rocket_launch'); G.emit('rocketLaunch');
    G.sendRobot(C.rocketPad.x, C.rocketPad.y + 2, { tool: 'rocket' });
    G.say(`野菜${items.length}個${gt ? '・' + gt : ''}を${m.name}へ発射メモ!${m.days}日後に約${Math.round((value + gv) * m.mult)}Cになって帰ってくるメモ。`);
    return true;
  };
  G.checkRefine = function () {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    if (!G.buildings().some((b) => b.type === 'refinery')) return '先に【建設】→精製機(100C)を建てるメモ。';
    if (!G.storage.length) return '倉庫に野菜がないメモ。';
    return needAp();
  };
  G.refine = function () {
    const e = G.checkRefine(); if (e) return G.toast(e, 'err');
    const rf = G.buildings().find((b) => b.type === 'refinery');
    const items = G.storage.slice().sort((a, b) => G.price(a) - G.price(b)).slice(0, C.refine.maxItems);
    const value = items.reduce((a, it) => a + G.price(it), 0), fuel = Math.max(1, Math.floor(value / C.refine.valuePerFuel));
    for (const it of items) G.storage.splice(G.storage.indexOf(it), 1);
    G.ap--; G.fuel += fuel;
    rf.fsm.send('busy'); rf.busyT = 1.5;
    G.sendRobot(rf.x, rf.y, { tool: 'refine', sfx: 'refine', x: rf.x, y: rf.y });
    G.toast(`野菜${items.length}個を精製して燃料+${fuel}メモ。`);
    return true;
  };
  G.checkClone = function () {
    if (G.phase !== 'day') return '今は昼じゃないメモ。';
    if (G.money < C.clone.cost) return `お金が足りないメモ(${C.clone.cost}C)。`;
    if (G.power < C.clone.power) return `電力が足りないメモ(${C.clone.power}必要)。蓄電池で貯めるメモ。`;
    return needAp();
  };
  G.makeClone = function () {
    const e = G.checkClone(); if (e) return G.toast(e, 'err');
    G.money -= C.clone.cost; G.power -= C.clone.power; G.ap--;
    // その場で完成: 新しいロボは今日から働き、AP がすぐ増える(複製機の「作業中」は演出だけ)
    const r = G.addRobot('clone');
    r.x = C.cloner.x + 0.5; r.y = C.cloner.y + 1.3;
    G.ap += C.apClone; G.apMax += C.apClone;
    G.clonerFsm.send('busy'); G.clonerFsm.cloneT = 1.2;
    G.sfx('clone_start'); G.sfx('clone_done');
    G.sendRobot(C.cloner.x, C.cloner.y + 1, { tool: 'clone' });
    G.emit('clone');
    G.say('クローンが完成したメモ!今日からさっそく働くメモ。AP+' + C.apClone + '!' + (G.nightDemand() > G.power ? ` …でも電力を${C.clone.power}使ったので、今夜のワナの電力が足りない(${Math.floor(G.power)} < ${G.nightDemand()})メモ!` : ''));
    return true;
  };

  // ロボを目的地へ歩かせる。着いたら作業の演出(音・粒子)を出す。行動の結果はすぐ反映済み
  G.sendRobot = function (x, y, job) {
    job = Object.assign({ x, y }, job || {}, { tx: x + 0.5, ty: y + 0.5 });
    const act = G.robots.filter((r) => r.active);
    if (!act.length) { finishJob(null, job); return null; }
    // そのマスを受け持つロボ(範囲内)を優先。いなければ持ち場がいちばん近いロボ。同じならひまなロボ
    const busy = (r) => r.jobs.length + (r.fsm.state === 'idle' ? 0 : 0.5);
    const far = (r) => (r.home ? Math.max(Math.abs(x - r.home.x), Math.abs(y - r.home.y)) : 99);
    const score = (r) => (G.inRange(r, x, y) ? 0 : 1000 + far(r) * 10) + busy(r) * 2 + far(r) * 0.01;
    const r = act.slice().sort((a, b) => score(a) - score(b))[0];
    r.jobs.push(job);
    return r;
  };
  function finishJob(r, job) {
    if (job.b) job.b.pending = false;
    if (job.sfx) G.sfx(job.sfx, panX(job.x));
    G.emit('work', Object.assign({ robot: r }, job));
  }
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  function updateRobot(r, dt) {
    tickFsm(r.fsm, dt);
    if (G.phase !== 'day') return;
    r.idleT = r.fsm.state === 'idle' && !r.jobs.length ? (r.idleT || 0) + dt : 0;
    if (r.fsm.state === 'walk' && r.mv && r.mv.home && r.jobs.length) { r.mv = null; r.fsm.send('arrive'); } // 持ち場へ戻る途中で仕事が来たら、そっちへ
    if (r.fsm.state === 'idle' && r.jobs.length && r.active) {
      const j = r.jobs[0], tx = j.tx, ty = j.ty + 0.35;
      const d = dist(r.x, r.y, tx, ty);
      r.mv = { fx: r.x, fy: r.y, tx, ty, t: 0, dur: Math.max(0.18, (d / C.robotSpeed) * 1.5) * (j.heavy ? 1.35 : 1) };
      if (Math.abs(tx - r.x) > 0.01) r.flip = tx < r.x;
      r.fsm.send('move');
    } else if (r.fsm.state === 'idle' && r.active && r.home && r.idleT > 0.6) {
      // 仕事がなければ持ち場へ戻る
      const tx = r.home.x + 0.5, ty = r.home.y + 0.85, d = dist(r.x, r.y, tx, ty);
      if (d > 0.05) { r.mv = { fx: r.x, fy: r.y, tx, ty, t: 0, dur: Math.max(0.25, (d / C.robotSpeed) * 2), home: true }; if (Math.abs(tx - r.x) > 0.01) r.flip = tx < r.x; r.fsm.send('move'); }
    }
    if (r.fsm.state === 'walk' && r.mv) {
      const m = r.mv; m.t += dt;
      const p = Math.min(1, m.t / m.dur), k = ease(p);
      r.x = m.fx + (m.tx - m.fx) * k; r.y = m.fy + (m.ty - m.fy) * k;
      if (p >= 1) {
        r.mv = null; r.fsm.send('arrive');
        if (m.home) return;
        const j = r.jobs.shift();
        if (j && j.tool === 'home') { finishJob(r, j); return; }
        r.fsm.send('work'); if (j) finishJob(r, j);
      }
    }
  }

  G.fxAt = function (ref, x, y) { G.fx.push({ ref, x: x + 0.5, y: y + 0.5, t: 0 }); };
  G.floatText = function (text, x, y, color, big) { G.floats.push({ text, x, y, t: 0, color: color || '#fff', big: !!big }); };

  // ---- 夜 ----
  G.nightDemand = () => G.traps().filter((b) => b.connected && !b.shut).reduce((a, b) => a + C.buildings[b.type].nightPower, 0);
  G.startNight = function () {
    if (G.phase !== 'day') return;
    G.phase = 'night'; G.nightT = 0; G.nightUsed = 0; G.nightShut = 0; G.spawnT = 0.5; G.bossKilledTonight = false; G.nightKills = 0; G.acc = 0; G.rewardMult = 1;
    for (const b of G.buildings()) b.pending = false;
    G.setSpeed(C.nightSpeeds.includes(G.speed) ? G.speed : 1);
    G.spawnQueue = C.wave(G.day);
    G.bossAlive = G.spawnQueue.includes('queen');
    for (const b of G.buildings()) if (b.type === 'solar') b.fsm.send('stop');
    G.updateWires();
    // 燃料発電機: 夜のワナの電力が足りなければ燃料を燃やす
    let burned = 0;
    for (const gen of G.buildings().filter((b) => b.type === 'generator')) {
      for (let i = 0; i < C.buildings.generator.maxFuelPerNight && G.power < G.nightDemand() && G.fuel > 0; i++) { G.fuel--; G.power += C.buildings.generator.fuelToPower; burned++; }
      if (gen.fsm && burned) gen.fsm.send('start');
    }
    // ロボ: 見張り(動けるロボはいつも見張る)
    for (const r of G.robots) {
      r.jobs = []; r.mv = null;
      if (r.fsm.state === 'walk' || r.fsm.state === 'work') r.fsm.force('idle');
      if (r.active) { r.fsm.send('guard'); r.cd = 0; const i = G.robots.indexOf(r); r.postX = C.house.x - 0.5 - (i % 3) * 0.9; r.postY = C.house.y + 1.5 + Math.floor(i / 3) * 0.9; }
    }
    G.sfx('night_start');
    G.burnedTonight = burned;
    // 運命のサイコロ: 出目はここで決まる。画面で振る間は G.diceWait で夜を止め、終わったら G.nightAnnounce()
    if (SF.dice) SF.dice.onNight();
    if (!G.diceWait) G.nightAnnounce();
    G.emit('night');
  };
  // 夜の敵の数をメモリが言う(サイコロのあと)
  G.nightAnnounce = function () {
    const cnt = {};
    for (const k of G.spawnQueue) cnt[k] = (cnt[k] || 0) + 1;
    const desc = Object.entries(cnt).map(([k, n]) => C.enemies[k].name + n + '匹').join('、');
    const burned = G.burnedTonight;
    G.say(`夜だメモ!${desc}が来るメモ!` + (burned ? `(発電機で燃料${burned}を燃やしたメモ)` : '') + (G.nightDemand() === 0 ? ' …ワナが1つも動いてないメモ!?' : ''), 'alarm');
    G.explain('smell', 'バッタは作物のにおいをかぎつけて、道から寄り道するメモ。においの届く距離は日ごとにのびて、今夜は' + G.smellRadius() + 'マス(赤い範囲)。高い作物ほどねらわれるメモ!');
  };

  // 敵の HP 倍率: 1 + hpPerDay×(日−1)。1シーズン目(ボスの日まで)はこれだけ。
  // そのあとは ×(1 + hpLate×n + hpLate2×n²)(n = ボスの日から何日目か)で、2シーズン目から だんだん手ごわく
  G.enemyHpMult = (day) => {
    day = day || G.day;
    const n = Math.max(0, day - C.bossEvery);
    return (1 + C.hpPerDay * (day - 1)) * (1 + (C.hpLate || 0) * n + (C.hpLate2 || 0) * n * n);
  };
  function spawn(kind) {
    const d = C.enemies[kind], mult = G.enemyHpMult();
    const hp = Math.round(d.hp * mult);
    const [sx, sy] = G.waypoints[0];
    const e = { kind, d, fsm: new SF.Fsm('enemy', kind), x: sx, y: sy + (G.rand() - 0.5) * 0.3, hp, maxHp: hp, wp: 1, mode: d.fly ? 'fly' : 'path', target: null, eatT: 0, eats: 0, flip: false, slowT: 0, slow: 0, flashT: 0, kbx: 0, kby: 0 };
    G.enemies.push(e);
    G.emit('spawn', { e });
    G.sfx(kind === 'queen' ? 'boss_appear' : kind === 'crow' ? 'crow_caw' : 'enemy_spawn', { pan: -0.8, volume: kind === 'bug' ? 0.5 : 1 });
    if (kind === 'queen') G.emit('boss', { e });
  }
  // src: 撃ったワナ(対空・貫通・戦績)またはロボ
  G.hurtEnemy = function (e, dmg, src) {
    if (e.hp <= 0) return;
    const sd = src && src.type && C.buildings[src.type];
    if (sd && e.d.fly && dmg > 0) dmg *= sd.antiAir == null ? 1 : sd.antiAir;   // 対空の倍率
    const flipped = e.flipT > 0;                                                // ひっくり返ったビートル: 装甲 0・ダメージ ×dmgMult
    if (flipped && dmg > 0) dmg *= C.beetleFlip.dmgMult;
    const armor = flipped ? 0 : Math.max(0, e.d.armor - ((sd && sd.pierce) || 0)); // 貫通: 装甲を無視
    const real = dmg > 0 ? Math.max(1, Math.ceil(dmg * C.armorMinRatio), Math.round(dmg - armor)) : 0;
    e.hp -= real;
    if (!real) return;
    if (src && src.x != null) { const dx = e.x - (src.x + 0.5), dy = e.y - (src.y + 0.5), l = Math.hypot(dx, dy) || 1; e.kbx = (dx / l) * 0.18; e.kby = (dy / l) * 0.18; }
    e.flashT = 0.12;
    if (src && src.dmgDone != null) src.dmgDone += real;
    // ダメージ数字: 速い時は大きい数字だけ(数字が画面を埋めないように)
    if (G.speed < 8 || real >= 20 || flipped) G.floatText(String(real), e.x, e.y - 0.8, flipped ? '#ff9040' : real >= 20 ? '#ffb040' : '#ffe28a', real >= 20 || flipped);
    G.emit('hit', { e, dmg: real });
    if (e.hp <= 0) {
      if (!(G.tryTame && G.tryTame(e))) e.fsm.send('kill'); // 宇宙ニワトリ・ウシは確率で家畜になる(src/game-critters.js)
      if (e.target && e.target.claimedBy === e) e.target.claimedBy = null;
      const reward = Math.round(e.d.reward * (G.rewardMult || 1)); // サイコロで「多い」夜は賞金も増える
      G.money += reward; G.kills++; G.nightKills++;
      if (src && src.kills != null) src.kills++;
      if (G.speed < 16 || reward >= 10) G.floatText('+' + reward + 'C', e.x, e.y - 1.2, '#9fffa0');
      fertileDeath(e.x, e.y);
      if (G.kills % C.fertPerKills === 0) { G.fert++; G.floatText('肥し+1', e.x, e.y - 1.8, '#d9a7ff'); }
      G.sfx(e.kind === 'queen' ? 'boss_die' : 'enemy_die', panX(e.x));
      G.emit('kill', { e, reward });
      if (e.kind === 'queen') { G.bosses++; G.bossKilledTonight = true; G.bossAlive = false; G.say('女王イナゴを倒したメモ!!やったメモーー!', 'cheer'); }
    } else { G.sfx('enemy_hit', Object.assign({ volume: 0.6 }, panX(e.x))); if (e.fsm.can('hurt')) e.fsm.send('hurt'); }
  };
  // 甲殻ビートルの弱点: かかし灯台の光で目がくらんでひっくり返る(C.beetleFlip.time 秒、装甲 0・ダメージ ×dmgMult)。
  // 起き上がってから cooldown 秒はひっくり返らない。戻り値: ひっくり返ったら true
  G.flipEnemy = function (e, src) {
    if (!live(e) || e.kind !== 'beetle' || e.flipT > 0 || e.flipCd > 0 || !e.fsm.can('dazzle')) return false;
    const F = C.beetleFlip;
    e.flipT = F.time; e.eatT = 0; e.flips = (e.flips || 0) + 1;
    e.fsm.send('dazzle');
    G.floatText('ひっくり返った!', e.x, e.y - 1.3, '#ffd070', true);
    G.sfx('enemy_hit', Object.assign({ volume: 0.9 }, panX(e.x)));
    G.emit('flip', { e, src });
    G.explain('beetleFlip', '甲殻ビートルがひっくり返ったメモ!かかし灯台の光で目がくらむのが弱点メモ。' + F.time + '秒のあいだ装甲0でダメージ×' + F.dmgMult + '!今のうちにやっつけるメモ!');
    return true;
  };
  // 道ばたの肥えた土: 倒れた場所の近くのふつう土・栄養土が、何体か倒れるごとに1段階よくなる
  function fertileDeath(ex, ey) {
    const cx = Math.floor(ex), cy = Math.floor(ey), r = R.fertileRadius;
    let up = 0;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      const t = G.tile(x, y);
      if (!t || t.type !== 'soil' || t.b || t.soil < 1 || t.soil >= 3) continue;
      t.fertile = (t.fertile || 0) + 1;
      if (t.fertile >= R.fertileDeaths) {
        t.fertile = 0; t.soil++; up++;
        if (t.c) t.c.soilAtPlant = Math.max(t.c.soilAtPlant, t.soil);
        G.emit('fertile', { x, y, soil: t.soil });
      }
    }
    if (up) G.explain('fertile', '敵が倒れた近く(' + R.fertileRadius + 'マス)の畑は、' + R.fertileDeaths + '体ぶん倒れるごとに土が1段階よくなるメモ!道ばたの畑は危ないけど、そのぶん肥えるメモ。');
  }
  const live = (e) => e.hp > 0 && e.fsm.state !== 'die' && e.fsm.state !== 'dead';
  G.liveEnemies = () => G.enemies.filter(live);
  const cropOk = (c) => !(c.fsm.state === 'eaten' || c.fsm.state === 'picked' || (c.claimedBy && live(c.claimedBy)));
  // バッタ: においの届く範囲で一番おいしい(高い)作物
  function smellCrop(x, y, maxD) {
    let best = null, bv = -1;
    for (const c of G.crops()) {
      if (!cropOk(c)) continue;
      const d = dist(x, y, c.x + 0.5, c.y + 0.5); if (d > maxD + (c.tr && BR() ? BR().smell(c.tr) : 0)) continue; // 品種改良: 甘い・大きいは遠くからにおう
      const v = G.cropValue(c) - d * 0.01;
      if (v > bv) { bv = v; best = c; }
    }
    return best;
  }
  // カラス: ワナに守られていない作物(守るワナが少ない順、同じなら近い順)
  function crowCrop(x, y) {
    let best = null, bs = Infinity;
    for (const c of G.crops()) {
      if (!cropOk(c)) continue;
      const cr = c.tr && BR() ? BR().crow(c.tr) : 0; if (cr === Infinity) continue; // 品種改良: 渋い作物はカラスがきらう
      const s = (G.coverage(c.x, c.y) + cr) * 1000 + dist(x, y, c.x + 0.5, c.y + 0.5);
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }
  // ---- 柵と回り道 ----
  // 歩く敵は柵のマスを通れない。まっすぐ行けなければ、マス目の上で回り道を探す(ダイクストラ)。
  // 柵のマスは「C.fenceDetour + 残りHP/10」マスぶん遠いとみなすので、回り道が長すぎる・囲まれている時は、
  // 道の途中の柵の前で止まってかじる(C.fenceChewTime 秒ごとに fenceDmg)。HP 0 で壊れて通れるようになる。
  G.fenceAt = (x, y) => { const t = G.tile(x, y); return t && t.b && t.b.type === 'fence' && t.b.hp > 0 ? t.b : null; };
  // (x0,y0)→(x1,y1) のまっすぐな道に柵がないか(体の幅 ±0.3 マスも見る)
  G.lineClear = function (x0, y0, x1, y1) {
    const n = Math.max(1, Math.ceil(dist(x0, y0, x1, y1) / 0.1)), r = 0.3;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (G.fenceAt(Math.floor(x - r), Math.floor(y - r)) || G.fenceAt(Math.floor(x + r), Math.floor(y - r)) || G.fenceAt(Math.floor(x - r), Math.floor(y + r)) || G.fenceAt(Math.floor(x + r), Math.floor(y + r))) return false;
    }
    return true;
  };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  // マス (sx,sy) から (gx,gy) への道(通るマスの列。最初のマスは含まない)。柵のマスも高いコストで通れる(=かじって通る)
  G.findRoute = function (sx, sy, gx, gy) {
    const W = C.COLS, H = C.ROWS, cl = (v, m) => Math.max(0, Math.min(m - 1, v));
    sx = cl(sx, W); sy = cl(sy, H); gx = cl(gx, W); gy = cl(gy, H);
    const D = new Float64Array(W * H).fill(1e9), P = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
    const s = sy * W + sx, g = gy * W + gx, open = [s];
    D[s] = 0;
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (D[open[i]] < D[open[bi]]) bi = i;
      const u = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (done[u]) continue; done[u] = 1;
      if (u === g) break;
      const ux = u % W, uy = (u / W) | 0;
      for (const [dx, dy] of DIRS) {
        const vx = ux + dx, vy = uy + dy; if (vx < 0 || vy < 0 || vx >= W || vy >= H) continue;
        const f = G.fenceAt(vx, vy);
        if (dx && dy && (f || G.fenceAt(ux + dx, uy) || G.fenceAt(ux, uy + dy))) continue; // 柵の角はななめにすり抜けない
        const v = vy * W + vx, c = (dx && dy ? 1.414 : 1) + (f ? C.fenceDetour + f.hp / 10 : 0);
        if (D[u] + c < D[v] - 1e-9) { D[v] = D[u] + c; P[v] = u; open.push(v); }
      }
    }
    if (g !== s && P[g] < 0) return null;
    const out = []; for (let v = g; v !== s; v = P[v]) out.push([v % W, (v / W) | 0]);
    return out.reverse();
  };
  // 歩く敵の移動(柵があれば回り道・かじる)。着いたら true
  function walkTo(e, tx, ty, sp) {
    if (e.d.fly || !G.count('fence')) { e.route = null; return moveTo(e, tx, ty, sp); }
    const key = G.bver + ':' + tx + ',' + ty;
    if (e.rkey !== key) { e.rkey = key; e.ri = 0; e.route = G.lineClear(e.x, e.y, tx, ty) ? null : G.findRoute(Math.floor(e.x), Math.floor(e.y), Math.floor(tx), Math.floor(ty)); }
    if (!e.route || e.ri >= e.route.length) return moveTo(e, tx, ty, sp);
    const [nx, ny] = e.route[e.ri], f = G.fenceAt(nx, ny);
    if (f) { // 柵の手前まで来たら、かじる
      if (dist(e.x, e.y, nx + 0.5, ny + 0.5) <= 0.75) { startChew(e, f); return false; }
      moveTo(e, nx + 0.5, ny + 0.5, sp); return false;
    }
    if (moveTo(e, nx + 0.5, ny + 0.5, sp)) { e.ri++; if (G.lineClear(e.x, e.y, tx, ty)) e.route = null; } // 先がまっすぐ行けるなら近道
    return false;
  }
  function startChew(e, f) {
    e.chewPrev = e.mode; e.mode = 'chew'; e.fence = f; e.eatT = 0;
    if (Math.abs(f.x + 0.5 - e.x) > 0.05) e.flip = f.x + 0.5 < e.x;
    if (e.fsm.state === 'walk') e.fsm.send('reach');
    G.explain('fenceChew', 'バッタが柵をかじってるメモ!止まっている間はワナのいい的メモ。柵の耐久が0になると壊れて通られるメモ。');
  }
  // 柵へのダメージ。0 で壊れてなくなる(通れるようになる)
  G.hurtFence = function (f, dmg, e) {
    if (!(f.hp > 0)) return;
    f.hp = Math.max(0, f.hp - dmg); f.hitT = 0.18;
    G.sfx('enemy_eat', Object.assign({ volume: 0.35 }, panX(f.x)));
    G.emit('fenceHit', { b: f, e, dmg });
    if (f.hp > 0) return;
    const t = G.tile(f.x, f.y); if (t && t.b === f) t.b = null;
    G.fencesBroken = (G.fencesBroken || 0) + 1;
    G.updateWires();
    G.fxAt('fx.smoke', f.x, f.y);
    G.floatText('柵がこわれた!', f.x + 0.5, f.y - 0.3, '#ffb080');
    G.sfx('demolish', panX(f.x));
    G.emit('fenceBreak', { b: f, e });
    G.explain('fenceBreak', '柵がこわれたメモ!こわれた柵はなくなるから、昼にまた建てるメモ。傷んだだけの柵は【修理】(' + C.buildings.fence.repairCost + 'C)で元どおりメモ。');
  };
  function moveTo(e, tx, ty, sp) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d <= sp) { e.x = tx; e.y = ty; return true; }
    e.x += (dx / d) * sp; e.y += (dy / d) * sp; if (Math.abs(dx) > 0.01) e.flip = dx < 0; return false;
  }
  const houseC = () => [C.house.x + 1, C.house.y + 1];

  function updateEnemy(e, dt) {
    tickFsm(e.fsm, dt);
    e.flashT = Math.max(0, e.flashT - dt); e.kbx *= Math.max(0, 1 - dt * 12); e.kby *= Math.max(0, 1 - dt * 12);
    if (!live(e)) return;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.flipCd > 0) e.flipCd -= dt;
    if (e.flipT > 0) { // ひっくり返ってジタバタ中(動けない)
      e.flipT -= dt;
      if (e.flipT <= 0) { e.flipT = 0; e.flipCd = C.beetleFlip.cooldown; e.fsm.send('recover'); }
      return;
    }
    if (G.floorStep && G.floorStep(e, dt)) return; // 床のワナ: トリモチでジタバタ・押し戻し・Uターン(src/game-critters.js)
    // 柵をかじっている
    if (e.mode === 'chew') {
      const f = e.fence;
      if (!f || !(f.hp > 0) || !G.tile(f.x, f.y) || G.tile(f.x, f.y).b !== f) { e.fence = null; e.mode = e.chewPrev || 'back'; e.rkey = null; if (e.fsm.state === 'eat') e.fsm.send('full'); return; }
      if (e.fsm.state === 'walk') e.fsm.send('reach');
      if (e.fsm.state !== 'eat') return;
      e.eatT += dt;
      if (e.eatT >= C.fenceChewTime) { e.eatT = 0; G.hurtFence(f, e.d.fenceDmg || 3, e); }
      return;
    }
    // 作物を食べている/母屋をかじっている
    if (e.mode === 'eating' || e.mode === 'house') {
      if (e.fsm.state === 'walk') e.fsm.send('reach');
      if (e.fsm.state !== 'eat') return;
      e.eatT += dt;
      if (e.mode === 'eating') {
        const c = e.target;
        if (!c || c.fsm.state === 'eaten' || c.fsm.state === 'picked' || !G.tile(c.x, c.y).c) { e.fsm.send('full'); e.mode = e.d.fly ? 'fly' : 'back'; e.target = null; return; }
        if (e.eatT >= C.eatTime * (c.tr && BR() ? BR().eatMult(c.tr) : 1)) { // 品種改良: 重いと食べるのに時間がかかる
          c.fsm.send('eat'); G.fxAt('fx.poison', c.x, c.y); e.eats++;
          G.floatText(G.cropName(c) + 'が食べられた!', c.x + 0.5, c.y - 0.3, '#ff8a8a');
          G.sfx('enemy_eat', panX(c.x)); G.emit('eaten', { c });
          e.fsm.send('full'); e.target = null; e.mode = e.d.fly ? 'fly' : 'back';
        }
      } else if (e.eatT >= (e.d.boss ? C.houseHitTime * 2 : C.houseHitTime)) {
        G.houseHp = Math.max(0, G.houseHp - e.d.dmg); G.houseHitT = 0.4;
        G.floatText('-' + e.d.dmg, houseC()[0], houseC()[1] - 1.5, '#ff5050', true);
        G.fxAt('fx.spark', C.house.x, C.house.y + 1);
        G.sfx('house_hit'); G.emit('houseHit', { dmg: e.d.dmg });
        e.gone = true;
        if (e.kind === 'queen') { G.bossAlive = false; G.say('女王イナゴが母屋をかじって帰っていったメモ…', 'alarm'); }
      }
      return;
    }
    if (e.fsm.state !== 'walk') return; // 被弾中は止まる
    let sp = e.d.speed * dt;
    if (e.slowT > 0) sp *= 1 - e.slow;
    const [hx, hy] = houseC();
    if (e.mode === 'fly') {
      if (!e.target && e.eats < C.crowMaxEats) { e.target = crowCrop(e.x, e.y); if (e.target) e.target.claimedBy = e; }
      if (e.target && !cropOkFor(e, e.target)) { e.target = null; return; }
      if (e.target) { if (moveTo(e, e.target.x + 0.5, e.target.y + 0.5, sp)) { e.mode = 'eating'; e.eatT = 0; e.fsm.send('reach'); } }
      else if (moveTo(e, hx, hy, sp) || dist(e.x, e.y, hx, hy) < 1) { e.mode = 'house'; e.eatT = 0; e.fsm.send('reach'); }
      return;
    }
    if (e.mode === 'tocrop') {
      const c = e.target;
      if (!c || c.fsm.state === 'eaten' || c.fsm.state === 'picked') { e.mode = 'back'; e.target = null; return; }
      if (walkTo(e, c.x + 0.5, c.y + 0.5, sp)) { e.mode = 'eating'; e.eatT = 0; e.fsm.send('reach'); }
      return;
    }
    if (e.mode === 'back') { if (walkTo(e, e.ret[0], e.ret[1], sp)) e.mode = 'path'; return; }
    // 道を進む(においのする作物があれば寄り道)
    if (e.d.target === 'crop' && e.eats === 0 && e.x > 0) {
      const c = smellCrop(e.x, e.y, G.smellRadius());
      if (c) { e.target = c; c.claimedBy = e; e.ret = [e.x, e.y]; e.mode = 'tocrop'; return; }
    }
    const wp = G.waypoints[e.wp];
    if (moveTo(e, wp[0], wp[1], sp)) {
      e.wp++;
      if (e.wp >= G.waypoints.length) { e.mode = 'house'; e.eatT = 0; e.fsm.send('reach'); }
    }
  }
  const cropOkFor = (e, c) => !(c.fsm.state === 'eaten' || c.fsm.state === 'picked' || !G.tile(c.x, c.y).c || (c.claimedBy && c.claimedBy !== e && live(c.claimedBy)));

  // 優先ターゲットでえらぶ
  function pickTarget(b, st) {
    const cx = b.x + 0.5, cy = b.y + 0.5, Rr = st.range + 0.5, [hx, hy] = houseC();
    let best = null, bs = Infinity;
    for (const e of G.enemies) {
      if (!live(e) || (e.d.fly && !st.air)) continue;
      const d = dist(cx, cy, e.x, e.y); if (d > Rr) continue;
      const s = b.priority === 'strong' ? -e.hp : b.priority === 'near' ? d : dist(e.x, e.y, hx, hy) - e.wp * 0.001;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  function updateTraps(dt) {
    for (const b of G.traps()) {
      b.cd = Math.max(0, b.cd - dt);
      if (b.recoilT > 0) b.recoilT -= dt;
      if (b.fsm.state === 'off' || b.cd > 0) continue;
      const d = C.buildings[b.type], st = G.trapStats(b.type, b.lv);
      const tgt = pickTarget(b, st);
      if (!tgt) continue;
      b.cd = st.interval; b.shots = (b.shots || 0) + 1;
      if (b.fsm.can('fire')) b.fsm.send('fire');
      b.aimX = tgt.x - (b.x + 0.5); b.aimY = tgt.y - (b.y + 0.5); b.recoilT = 0.15;
      b.shot = { x: tgt.x, y: tgt.y, t: 0.15 };
      G.sfx('fire_' + b.type, Object.assign({ volume: 0.7 }, panX(b.x)));
      G.emit('fire', { b, tgt });
      if (d.proj === 'pulse') {
        // かかし灯台: 範囲内の敵をまとめて減速
        for (const e of G.enemies) if (live(e) && (!e.d.fly || st.air) && dist(b.x + 0.5, b.y + 0.5, e.x, e.y) <= st.range + 0.5) { e.slow = Math.max(e.slowT > 0 ? e.slow : 0, st.slow); e.slowT = st.slowTime; if (d.flip && G.flipEnemy(e, b)) b.flips = (b.flips || 0) + 1; if (st.dmg) G.hurtEnemy(e, st.dmg, b); }
        G.fx.push({ ref: d.fx, x: b.x + 0.5, y: b.y + 0.5, t: 0 });
        G.emit('pulse', { b, r: st.range + 0.5 });
      } else {
        G.projs.push({ kind: d.proj, b, tgt, sx: b.x + 0.5, sy: b.y + 0.5, x: b.x + 0.5, y: b.y + 0.5, z: 0, lx: tgt.x, ly: tgt.y, t: 0, dur: d.projTime || 0.3, dmg: st.dmg, splash: st.splash, air: st.air, fx: d.fx });
      }
    }
  }
  function updateProjs(dt) {
    for (const p of G.projs) {
      p.t += dt;
      if (live(p.tgt)) { p.lx = p.tgt.x; p.ly = p.tgt.y; }
      const k = Math.min(1, p.t / p.dur);
      p.x = p.sx + (p.lx - p.sx) * k; p.y = p.sy + (p.ly - p.sy) * k;
      p.z = Math.sin(Math.PI * k) * (p.kind === 'shell' ? 1.3 : 0.5);
      if (k >= 1) {
        p.done = true;
        if (p.splash) {
          for (const e of G.enemies) if (live(e) && (!e.d.fly || p.air) && dist(e.x, e.y, p.lx, p.ly) <= p.splash + 0.01) G.hurtEnemy(e, p.dmg, p.b);
          G.fx.push({ ref: p.fx, x: p.lx, y: p.ly, t: 0 });
          G.sfx('explosion', panX(p.lx)); G.emit('explode', { x: p.lx, y: p.ly, r: p.splash });
        } else {
          if (live(p.tgt)) G.hurtEnemy(p.tgt, p.dmg, p.b);
          G.fx.push({ ref: p.fx, x: p.lx, y: p.ly, t: 0 });
          G.emit('splash', { x: p.lx, y: p.ly });
        }
      }
    }
    G.projs = G.projs.filter((p) => !p.done);
  }
  // 夜の電力消費。尽きたら母屋から遠い順にワナを止める
  function drainPower(dt) {
    const demand = G.nightDemand();
    if (!demand) return;
    // 1晩で使うのは「夜の電力」の合計まで(長い夜でも表の値より多くは使わない。HUD の「ワナ -N/夜」のとおり)
    const left = demand - (G.nightUsed || 0);
    if (left <= 0) return;
    const use = Math.min(left, (demand / C.trapPowerPeriod) * dt);
    G.power -= use; G.nightUsed = (G.nightUsed || 0) + use;
    if (G.power < 1e-9 && G.nightUsed >= demand - 1e-9) { G.power = Math.max(0, G.power); return; } // 今夜の分はちょうど払い終わった(電力 = 需要の時に、最後の一瞬でワナを止めない)
    if (G.power <= 0) {
      G.power = 0;
      const [hx, hy] = houseC();
      const on = G.traps().filter((b) => b.connected && !b.shut).sort((a, b) => dist(b.x, b.y, hx, hy) - dist(a.x, a.y, hx, hy));
      if (on.length) {
        on[0].shut = true; G.nightShut = (G.nightShut || 0) + 1; G.syncTraps(); G.toast('電力切れ!' + C.buildings[on[0].type].name + 'が止まったメモ!', 'warn');
        G.explain('powerout', '電力切れメモ!ワナは母屋から遠い順に止まるメモ。夜に使える電力 = 朝の発電(ソーラー1つで+' + C.buildings.solar.gen + ')の残り。【ソーラー発電所】を増やして、貯めきれない時は【蓄電池】メモ!');
      }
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
      else if (r.cd <= 0 && r.fsm.state === 'guard') { r.fsm.send('attack'); r.cd = C.guard.interval; G.hurtEnemy(tgt, C.guard.dmg, { x: r.x - 0.5, y: r.y - 0.5 }); G.fx.push({ ref: 'fx.spark', x: tgt.x, y: tgt.y, t: 0 }); }
    }
  }

  // 女王イナゴの気配の音(演出なので実時間で数える。ゲームの時間で数えると早送りの夜に鳴りっぱなしになる)
  //   歩いている間: 小さな「ズシン」(boss_step)を 1.2 秒に1回まで(8倍以上は 2.4 秒に1回)。4歩に1回かすかな羽音(boss_rustle、8倍以上は鳴らさない)。
  //   早送りほど小さく(×4 0.75 / ×8 0.5 / ×16 0.35)。母屋に近づいた時だけ、うなり声(boss_roar)を1回。食べている・かじっている・トリモチの間は鳴らさない
  function bossSound(rawDt) {
    if (G.phase !== 'night' || G.diceWait) return;
    const q = G.enemies.find((e) => e.kind === 'queen' && live(e)); if (!q) return;
    const B = G.bossSE || (G.bossSE = { t: 0.8, n: 0 }), [hx, hy] = houseC(), pan = panX(q.x).pan;
    const duck = G.speed >= 16 ? 0.35 : G.speed >= 8 ? 0.5 : G.speed >= 4 ? 0.75 : 1, near = dist(q.x, q.y, hx, hy) < 5;
    if (near && !q.roared) { q.roared = true; B.t = 1.6; G.sfx('boss_roar', { volume: 0.55 * Math.max(0.6, duck), pan }); return; }
    if ((B.t -= rawDt) > 0 || q.fsm.state !== 'walk' || q.stuckT > 0 || q.push) return;
    B.t = G.speed >= 8 ? 2.4 : 1.2; B.n++;
    G.sfx('boss_step', { volume: (near ? 0.5 : 0.38) * duck, pan });
    if (B.n % 4 === 2 && G.speed < 8) G.sfx('boss_rustle', { volume: 0.4 * duck, pan });
  }
  // ---- 毎フレーム ----
  // ゲームの時間は固定ステップ(C.simStep)で進める。夜の速度を上げると1フレームのステップ数が増えるだけなので、
  // 1倍でも16倍でも同じ順番で同じ計算をする(=同じ結果)。演出だけのもの(数字・エフェクト・セリフ)は実時間で進める。
  G.update = function (rawDt) {
    if (G.phase === 'title' || G.paused) return; // G.paused: 説明画面を開いている間は止める(game-help.js)
    if (G.diceWait) G.acc = 0; // 運命のサイコロを振っている間は夜の時間を進めない(下の固定ステップを回さない)
    rawDt = Math.min(0.1, Math.max(0, rawDt));
    // 演出(実時間)
    const fdt = rawDt * Math.min(2, G.phase === 'night' ? G.speed : 1);
    for (const f of G.fx) f.t += fdt;
    G.fx = G.fx.filter((f) => f.t < 0.8 && !(SF.getAnim(f.ref) && SF.animDone(f.ref, f.t)));
    if (G.fx.length > 40) G.fx.splice(0, G.fx.length - 40);
    for (const f of G.floats) f.t += rawDt;
    G.floats = G.floats.filter((f) => f.t < 1.2);
    if (G.floats.length > 36) G.floats.splice(0, G.floats.length - 36);
    if (G.toastT > 0) G.toastT -= rawDt;
    if (G.rewardT > 0) G.rewardT -= rawDt;
    bossSound(rawDt);
    // メモリのセリフ
    const gd = G.guide;
    if (gd.text && !gd.sticky) {
      gd.textT -= rawDt;
      if (gd.textT <= 0) {
        gd.text = '';
        if (gd.queue.length) G.say(gd.queue.shift());
        else { if (gd.fsm.state === 'talk' || gd.fsm.state === 'alarm') gd.fsm.send('quiet'); if (G.phase === 'day') G.tutorial(); }
      }
    }
    // ゲームの時間(固定ステップ)
    const ts = SF.fx && SF.fx.timeScale ? SF.fx.timeScale() : 1;
    G.acc += rawDt * ts * (G.phase === 'night' ? G.speed : 1);
    const STEP = C.simStep, ph = G.phase;
    let n = 0;
    while (!G.diceWait && G.acc >= STEP - 1e-9 && n < C.maxStepsPerFrame) {
      G.acc -= STEP; n++;
      G.step(STEP);
      if (G.phase !== ph) { G.acc = 0; break; } // 朝になった・ゲームオーバー: 残りは捨てる
    }
    if (n >= C.maxStepsPerFrame) G.acc = 0; // 追いつけない分は捨てる(処理落ち対策)
    G.stepsLastFrame = n;
  };
  // 1ステップ(dt 秒)
  G.step = function (dt) {
    tickFsm(G.houseFsm, dt); tickFsm(G.clonerFsm, dt);
    if (G.clonerFsm.cloneT > 0 && (G.clonerFsm.cloneT -= dt) <= 0) { G.clonerFsm.cloneT = 0; G.clonerFsm.send('done'); } tickFsm(G.rocket.fsm, dt); tickFsm(G.guide.fsm, dt);
    for (const b of G.buildings()) {
      tickFsm(b.fsm, dt);
      if (b.busyT && (b.busyT -= dt) <= 0) { b.busyT = 0; b.fsm.send('done'); }
      if (b.shot && (b.shot.t -= dt) <= 0) b.shot = null;
      if (b.hitT > 0) b.hitT -= dt;
      if (b.type === 'battery') { if (G.power <= 0 && b.fsm.state !== 'off') b.fsm.send('stop'); if (G.power > 0 && b.fsm.state === 'off') b.fsm.send('start'); }
    }
    for (const row of G.tiles) for (const t of row) if (t.c) { tickFsm(t.c.fsm, dt); if (t.c.fsm.state === 'picked') t.c = null; }
    if (G.houseHitT > 0) G.houseHitT -= dt;
    for (const r of G.robots) updateRobot(r, dt);
    if (G.critterTick) G.critterTick(dt); // 家畜(src/game-critters.js)
    if (G.phase !== 'night') return;
    // 夜
    G.nightT += dt;
    if (G.spawnQueue.length) { G.spawnT -= dt; if (G.spawnT <= 0) { spawn(G.spawnQueue.shift()); G.spawnT = C.spawnInterval; } }
    for (const e of G.enemies) updateEnemy(e, dt);
    updateTraps(dt);
    updateProjs(dt);
    updateGuards(dt);
    drainPower(dt);
    G.enemies = G.enemies.filter((e) => !e.gone && e.fsm.state !== 'dead');
    if (G.houseHp <= 0) return G.gameOver();
    if (!G.spawnQueue.length && !G.enemies.length && !G.projs.length) G.endNight();
  };

  G.endNight = function () {
    G.enemies = []; G.spawnQueue = []; G.projs = [];
    if (G.bossKilledTonight) { G.phase = 'reward'; G.rewardT = C.juice.rewardDelay; G.rewardChoices = G.rollRewards(); G.setTempo(1.0); G.sfx('season_clear'); G.emit('seasonClear', { season: G.season() }); return; }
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
    G.sfx('reward_pick');
    G.startDay();
    G.say('「' + r.name + '」をゲットしたメモ!シーズン' + G.season() + 'の始まりメモ!');
  };

  G.gameOver = function () {
    G.phase = 'over';
    G.setTempo(1.0);
    G.sfx('gameover');
    G.result = { days: G.day, sales: G.totalSales, research: G.day + G.bosses * C.researchPerBoss, bosses: G.bosses, kills: G.kills };
  };
})();
