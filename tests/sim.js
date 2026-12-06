// Node 上でゲームを数十日まわして JS エラーと流れを確認する
// 使い方: node tests/sim.js [query] [rich]
const fs = require('fs'), vm = require('vm');
const root = require('path').join(__dirname, '..') + '/';
const noop = () => {};
const ctxStub = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: (t, k, v) => ((t[k] = v), true) });
// DOM の要素の代わり(使うメソッドだけ)
function el() {
  return { style: { setProperty: noop }, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, dataset: {}, children: [],
    append: noop, appendChild: noop, remove: noop, addEventListener: noop, removeEventListener: noop, setAttribute: noop, getAttribute: () => null,
    querySelector: () => el(), querySelectorAll: () => [], contains: () => false, closest: () => null,
    getContext: () => ctxStub, toDataURL: () => '', getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540, right: 960, bottom: 540 }),
    offsetWidth: 100, offsetHeight: 50, offsetTop: 0, innerHTML: '', textContent: '', className: '', value: '80', width: 0, height: 0 };
}
const els = {};
const sb = { console, Math, JSON, Object, Array, String, Map, Set, Number, Error, Promise, setInterval: noop, clearInterval: noop, setTimeout: noop,
  location: { search: process.argv[2] || '' }, URLSearchParams, performance: { now: () => 0 }, requestAnimationFrame: (f) => { sb._raf = f; },
  document: { getElementById: (id) => (els[id] = els[id] || el()), createElement: () => el(), body: el(), documentElement: el(), addEventListener: noop } };
Object.assign(sb, { addEventListener: noop, innerWidth: 1280, innerHeight: 800 }); vm.createContext(sb); sb.window = sb;
const files = ['src/core.js', 'data/sprites.js', 'data/states.js', 'src/game-config.js', 'src/game.js', 'src/game-fx.js', 'src/game-menu.js', 'src/game-dice.js', 'src/game-ui.js', 'src/game-help.js'];
for (const f of files) vm.runInContext(fs.readFileSync(root + f, 'utf8'), sb, { filename: f });
const SF = sb.SF, G = SF.game, C = SF.CFG, MN = SF.menu;
const fail = (m) => { console.log('FAIL: ' + m); process.exitCode = 1; };
const ok = (cond, m) => { if (!cond) fail(m); };
console.log('validate:', SF.validate().length, SF.validate().slice(0, 5));
let t = 0; const frame = () => { t += 16.7; sb._raf(t); };
const A = G.act;

// ---- 最初から建っている施設(母屋の近くのソーラー・ろ過装置。1日目の朝から動く) ----
{
  const S0 = SF.game; S0.newRun(11);
  const pre = C.start.buildings.map(([k, x, y]) => S0.tile(x, y));
  ok(pre.every((t, i) => t.b && t.b.type === C.start.buildings[i][0] && t.type === 'soil') && S0.count('solar') === 1 && S0.count('filter') === 1, '最初からソーラーとろ過装置');
  ok(pre.every((t) => S0.houseDist(t.x, t.y) <= 3 && !S0.isFar(t.x, t.y)), '母屋の近く');
  ok(S0.water === C.buildings.filter.water && S0.watered(23, 4) && S0.watered(25, 9) && S0.buildings().find((b) => b.type === 'filter').fsm.state !== 'off', '1日目から浄水・水やり (water ' + S0.water + ')');
  ok(S0.power === Math.min(C.housePowerCap, C.start.power + C.buildings.solar.gen) - C.robotPowerPerDay - C.buildings.filter.power, '1日目から発電 (power ' + S0.power + ')');
  ok(S0.powered(24, 8) && S0.powered(22, 5) && !S0.powered(20, 5), 'ソーラーから電線が届く');
  S0.act('plant', 23, 4, 'turnip'); S0.startNight(); S0.skipNight(); S0.setSpeed(16); for (let i = 0; i < 3000 && S0.phase === 'night'; i++) frame(); for (let i = 0; i < 3; i++) frame();
  ok(S0.day === 2 && S0.tile(23, 4).c && S0.tile(23, 4).c.fsm.state === 'grown', '1日目にまいたルナカブが2日目に育つ');
}
G.newRun();
A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('build', 23, 8, 'sprinkler');
console.log('day1 money', G.money, 'ap', G.ap, 'toast', G.toastMsg);

// ---- ルールの確認 ----
ok(G.apCost(26, 7) === 1 && G.apCost(5, 5) === 1 + C.rules.farExtraAp, '遠い場所の AP');
ok(G.watered(23, 4) && !G.watered(5, 5), '水やりの範囲');
ok(G.smellRadius(1) === 3.5 && G.smellRadius(30) === C.rules.smellMax, 'においの距離');
const r1 = G.radar(G.trapStats('sprinkler', 1)), r3 = G.radar(G.trapStats('sprinkler', 3));
ok(Object.values(r1).every((v) => v >= 0 && v <= 5) && r3.dmg > r1.dmg && r3.rate > r1.rate && r3.range > r1.range, 'レーダーの評価値');
ok(G.trapStats('tractor', 1).antiAir === 0.5 && G.trapStats('sprinkler', 1).antiAir === 1.5 && G.trapStats('tractor', 1).air === true, '対空の倍率');
ok(Object.keys(r1).length === 8 && ['S', 'A', 'B', 'C'].includes(G.radarRank(r1).rank), 'レーダー8軸とランク');
console.log('rank', ['sprinkler', 'scarecrow', 'tractor'].map((k) => k + ' Lv1 ' + G.radarRank(G.radar(G.trapStats(k, 1))).rank + ' Lv3 ' + G.radarRank(G.radar(G.trapStats(k, 3))).rank).join(' / '));
{ // 対空と貫通のダメージ
  const mk = (kind) => ({ kind, d: C.enemies[kind], fsm: new SF.Fsm('enemy', kind), x: 3, y: 7, hp: 999, maxHp: 999 });
  const hit = (kind, trap) => { const e = mk(kind); G.hurtEnemy(e, G.trapStats(trap, 1).dmg, { type: trap, x: 3, y: 6, kills: 0, dmgDone: 0 }); return 999 - e.hp; };
  const k0 = G.kills;
  ok(hit('crow', 'tractor') === 10 && hit('crow', 'sprinkler') === 8 && hit('bug', 'sprinkler') === 5, '対空: トラクター×0.5 / ジョウロ×1.5 ' + [hit('crow', 'tractor'), hit('crow', 'sprinkler')]);
  ok(hit('beetle', 'tractor') === 19 && hit('beetle', 'sprinkler') === 3, '貫通: トラクターは装甲を2無視 ' + [hit('beetle', 'tractor'), hit('beetle', 'sprinkler')]);
  ok(G.kills === k0, 'テストの敵は倒れない');
}
console.log('radar sprinkler Lv1', JSON.stringify(r1), 'Lv3', JSON.stringify(r3));

// ---- 右クリックメニューの中身と実行 ----
const menu = (x, y) => MN.entriesFor(x, y);
const ids = (x, y) => menu(x, y).entries.map((e) => e.id + (e.err ? '(x)' : '')).join(',');
function run(x, y, id, sub) {
  const d = menu(x, y), e = d.entries.find((q) => q.id === id);
  if (!e) return fail(`menu (${x},${y}) に ${id} がない: ` + ids(x, y));
  if (sub) {
    const s = MN.subEntries(e.sub, x, y, e).find((q) => q.id === sub.id && (!sub.arg || q.type === sub.arg || q.sprite === sub.arg));
    if (!s) return fail('sub ' + JSON.stringify(sub)); if (s.err) return fail('sub err ' + s.err); return s.run();
  }
  if (e.err) return fail(`${id} err ${e.err}`);
  return e.run();
}
G.money += 500; G.ap += 20;
A('build', 23, 8, 'sprinkler'); run(25, 5, 'till');
console.log('waste menu:', ids(20, 12));
run(20, 12, 'till');
console.log('soil menu:', ids(20, 12));
run(20, 12, 'build', { id: 'build', arg: 'pipe' });
ok(G.tile(20, 12).b && G.tile(20, 12).b.type === 'pipe', 'メニューからパイプ');
run(25, 5, 'plant', { id: 'plant', arg: 'corn' });
ok(G.tile(25, 5).c && G.tile(25, 5).c.crop === 'corn', 'メニューからタネまき');
console.log('crop menu:', ids(25, 5), '|', menu(25, 5).rows.map((r) => r.t).join(' / '));
console.log('trap menu:', ids(23, 8), '|', menu(23, 8).rows.map((r) => r.t).join(' / '));
run(23, 8, 'upgrade'); run(23, 8, 'upgrade');
ok(G.tile(23, 8).b.lv === 3, '強化 Lv3'); ok(!!menu(23, 8).entries.find((e) => e.id === 'upgrade').err, 'Lv3 で強化不可');
run(23, 8, 'prio', { id: 'prio-strong' }); ok(G.tile(23, 8).b.priority === 'strong', '優先ターゲット');
console.log('house menu:', ids(27, 6), ' rocket:', ids(28, 2), ' cloner:', ids(26, 2));
console.log('path menu:', menu(3, 7).title, '|', menu(3, 7).rows.map((r) => r.t).join(' / '));
A('build', 19, 12, 'sprinkler'); const m0 = G.money; run(19, 12, 'demolish');
ok(!G.tile(19, 12).b && G.money === m0 + Math.floor(50 * C.demolishRefund), '撤去と払い戻し');
MN.select(G.tile(23, 8).b); MN.updateInfo(); MN.deselect();
for (let i = 0; i < 1500; i++) frame(); // ロボの移動と演出
ok(G.robots[0].jobs.length === 0, 'ロボが仕事を終える');

// ---- 何日もまわす ----
const log = [];
let upgrades = 0;
for (let n = 0; n < 200000 && G.phase !== 'over'; n++) {
  if (G.phase === 'day') {
    if (process.argv[3] === 'rich') { G.money += 150; G.ap += 6; G.power = Math.max(G.power, 25); }
    if (G.day > 30) break;
    for (const c of G.crops()) if (c.fsm.state === 'grown' || c.fsm.state === 'ripe') A('harvest', c.x, c.y);
    const spots = [[17, 4], [13, 2], [7, 6], [5, 8], [23, 8], [26, 8], [21, 8], [21, 9], [23, 11], [21, 6], [20, 9], [18, 5], [15, 6], [18, 9], [13, 9], [15, 11]];
    for (const [x, y] of spots) { if (G.ap < 2 || G.money < 50) break; if (!G.check('build', x, y, 'sprinkler')) A('build', x, y, x === 18 && y === 5 ? 'pole' : 'sprinkler'); }
    for (const b of G.traps()) if (G.ap > 2 && G.money > 150 && !G.check('upgrade', b.x, b.y)) { A('upgrade', b.x, b.y); upgrades++; }
    const farm = C.startPlain.concat([[23, 6], [24, 6], [25, 5], [25, 4], [24, 3], [23, 3]]);
    for (const [x, y] of farm) { const tl = G.tile(x, y); if (tl.soil === 0 && G.ap > 3 && !tl.b) A('till', x, y); if (!tl.c && tl.soil && G.water > G.crops().length) { const k = G.seeds.corn > 0 && G.day % 2 ? 'corn' : 'turnip'; if (G.seeds[k] > 0) A('plant', x, y, k); } }
    if (G.money >= 60 && G.count('battery') < 2) for (const [x, y] of [[21, 4], [20, 4]]) if (!G.check('build', x, y, 'battery')) { A('build', x, y, 'battery'); break; }
    if (G.storage.length >= 3 && !G.checkRocket()) G.launch('near');
    if (G.money >= 100 && G.count('refinery') === 0) A('build', 20, 5, 'refinery');
    if (G.fuel < 3 && G.storage.length) G.refine();
    if (G.day === 4 && G.money >= 100 && G.power >= 10) G.makeClone();
    for (let i = 0; i < 30; i++) frame();
    const dry = G.crops().filter((c) => c.dry).length;
    log.push(`D${G.day} hp${G.houseHp} $${G.money} pw${Math.floor(G.power)}/${G.powerCap()} w${G.water} ap${G.ap}/${G.apMax} rob${G.robots.length} crops${G.crops().length}(dry${dry}) st${G.storage.length} fuel${G.fuel} kills${G.kills} sales${G.totalSales} traps${G.traps().length} lv${G.traps().map((b) => b.lv).join('')} smell${G.smellRadius()} wave${C.wave(G.day).length}`);
    G.startNight(); G.setSpeed(16);
  } else if (G.phase === 'reward') { log.push('REWARD ' + G.rewardChoices.map((r) => r.name).join(' / ')); G.takeReward(G.rewardChoices[0]); }
  const hp0 = G.houseHp, en0 = G.enemies.slice();
  frame();
  if (G.houseHp < hp0) log.push('  house hit by ' + en0.filter((e) => e.gone).map((e) => e.kind + '(' + e.mode + ')').join(','));
}
console.log(log.join('\n'));
console.log('trap kills', G.traps().map((b) => b.type + ':' + b.kills).join(' '), 'upgrades', upgrades, 'fx', JSON.stringify(SF.fx.counts()));
console.log('end phase', G.phase, G.result, 'errors', SF.errors);

// ---- 道ばたの肥えた土: 敵が倒れた近くの畑が良くなる ----
{
  G.newRun(7);
  const tl = G.tile(5, 6); tl.soil = 1; // 道 (5,7) のとなり
  const far = G.tile(5, 4); far.soil = 1; // 2マス離れている → 変わらない
  const waste = G.tile(4, 6); // 荒れ地 → 変わらない
  const killAt = (x, y) => { const e = { kind: 'bug', d: C.enemies.bug, fsm: new SF.Fsm('enemy', 'bug'), x, y, hp: 1, maxHp: 1 }; G.enemies.push(e); G.hurtEnemy(e, 99); };
  for (let i = 0; i < C.rules.fertileDeaths - 1; i++) killAt(5.5, 7.5);
  ok(tl.soil === 1 && tl.fertile === C.rules.fertileDeaths - 1, '肥えた土: まだ');
  killAt(5.4, 7.6);
  ok(tl.soil === 2 && far.soil === 1 && waste.soil === 0 && G.told.fertile, '肥えた土: ' + C.rules.fertileDeaths + '体でふつう土→栄養土 (' + tl.soil + ',' + far.soil + ',' + waste.soil + ')');
  for (let i = 0; i < C.rules.fertileDeaths * 3; i++) killAt(5.5, 7.5);
  ok(tl.soil === 3, '肥えた土: 特上土まで');
  console.log('fertile ok: soil', tl.soil, 'explained', !!G.told.fertile);
}

// ---- 夜の速度: 同じシードなら 1倍 と 16倍 で同じ結果になる ----
function nightRun(speed, seed, fps) {
  G.newRun(seed); G.day = 6; G.money += 600; G.ap += 30; G.unlocked.push('tractor');
  A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('build', 20, 4, 'battery'); G.power = 30;
  for (const [x, y] of [[23, 4], [24, 4], [23, 5], [24, 5], [25, 8], [25, 9]]) A('plant', x, y, 'turnip');
  A('build', 21, 8, 'sprinkler'); A('build', 15, 6, 'sprinkler'); A('build', 18, 5, 'pole'); A('build', 16, 8, 'tractor'); A('build', 18, 9, 'scarecrow'); A('build', 23, 8, 'sprinkler');
  for (let i = 0; i < 60; i++) frame();
  G.startNight(); G.setSpeed(speed);
  const step = 1000 / (fps || 60);
  let frames = 0;
  while (G.phase === 'night' && frames < 200000) { t += step; sb._raf(t); frames++; }
  return { frames, phase: G.phase, day: G.day, hp: G.houseHp, kills: G.kills, money: G.money, fert: G.fert, power: Math.round(G.power * 1000) / 1000,
    traps: G.traps().map((b) => b.type + ':' + b.kills + '/' + b.shots + '/' + Math.round(b.dmgDone)).join(' '),
    crops: G.crops().map((c) => c.fsm.state).join(','), soil: G.tiles.map((r) => r.map((q) => q.soil).join('')).join('') };
}
{
  const a = nightRun(1, 12345), b = nightRun(16, 12345), c = nightRun(8, 12345, 20), d = nightRun(4, 12345, 144);
  console.log('night 1x  frames', a.frames, JSON.stringify(Object.assign({}, a, { soil: undefined })));
  console.log('night 16x frames', b.frames, 'night 8x@20fps frames', c.frames, 'night 4x@144fps frames', d.frames);
  for (const k of ['phase', 'day', 'hp', 'kills', 'money', 'fert', 'traps', 'crops', 'soil']) for (const [n, o] of [['16x', b], ['8x@20fps', c], ['4x@144fps', d]]) ok(a[k] === o[k], `速度の決定性 ${k}: 1x=${a[k]} ${n}=${o[k]}`);
  for (const [n, o] of [['16x', b], ['8x@20fps', c], ['4x@144fps', d]]) ok(Math.abs(a.power - o.power) < 0.01, `速度の決定性 power ${n}`);
  ok(a.kills > 5 && b.frames * 10 < a.frames, '16倍は1倍より10倍以上速く終わる');
  ok(SF.errors.length === 0, 'エラーなし');
}

// ---- 運命のサイコロ(game-dice.js): シードで決まる・敵の数の倍率・ぞろ目の特典 ----
{
  const DC = C.dice, DX = SF.dice;
  ok(DX.instant, 'Node ではサイコロは画面なしで即決');
  // 同じシード・同じ日なら同じ出目。ゲームの行動(G.rand の消費)では変わらない
  G.newRun(4242); const p1 = DX.preroll(3); for (let i = 0; i < 50; i++) G.rand(); const p2 = DX.preroll(3);
  G.newRun(4242); const p3 = DX.preroll(3);
  ok(p1.a === p2.a && p1.b === p2.b && p1.a === p3.a && p1.b === p3.b && p1.sum === p1.a + p1.b, 'サイコロの決定性 ' + [p1.a, p1.b, p3.a, p3.b]);
  // 分布(だいたい): 合計 2〜12、ぞろ目は約 1/6
  const hist = {}; let dbl = 0, N = 3000;
  for (let s = 1; s <= N; s++) { G.setSeed(s); const r = DX.preroll(1 + (s % 9)); hist[r.sum] = (hist[r.sum] || 0) + 1; if (r.doubles) dbl++; }
  ok(Object.keys(hist).every((k) => k >= 2 && k <= 12) && hist[7] > hist[2] * 3 && Math.abs(dbl / N - 1 / 6) < 0.03, 'サイコロの分布 ' + JSON.stringify(hist) + ' doubles ' + (dbl / N).toFixed(3));
  // 倍率: 出目を固定して夜を始める
  const nightWith = (a, b, day, seed) => { G.newRun(seed || 77); G.day = day || 4; DX.setForce(a, b); const base = C.wave(G.day); G.startNight(); DX.setForce(null); return { base, q: G.spawnQueue.slice(), r: G.dice }; };
  const nonBoss = (q) => q.filter((k) => !C.enemies[k].boss).length;
  for (const [a, b] of [[1, 2], [3, 4], [5, 6]]) {
    const { base, q, r } = nightWith(a, b, 5);
    const t = DC.table.find((x) => a + b >= x.min && a + b <= x.max);
    ok(r.tier === t && nonBoss(q) === Math.max(1, Math.round(nonBoss(base) * t.mult)) && G.rewardMult === t.reward && !G.diceWait,
      `サイコロ ${a}+${b}: 敵 ${nonBoss(base)}→${nonBoss(q)}(×${t.mult})賞金×${G.rewardMult}`);
  }
  { // 「多い」夜は賞金も増える
    nightWith(5, 6, 4); const m0 = G.money; const e = { kind: 'beetle', d: C.enemies.beetle, fsm: new SF.Fsm('enemy', 'beetle'), x: 3, y: 7, hp: 1, maxHp: 1 };
    G.enemies.push(e); G.hurtEnemy(e, 999); ok(G.money - m0 === Math.round(C.enemies.beetle.reward * 1.25), '多い夜の賞金 ×1.25: +' + (G.money - m0));
  }
  { // ボスの夜: サイコロが小さくても女王イナゴはかならず来る
    const { q, r } = nightWith(1, 2, 7); ok(q.includes('queen') && q[q.length - 1] === 'queen' && r.boss && G.bossAlive, 'ボスの夜も女王イナゴは来る');
  }
  { // ぞろ目(2〜5): 特典が1つ入る
    G.newRun(5); G.money += 300; G.ap += 5; G.act('build', 23, 8, 'sprinkler');
    const before = { money: G.money, fert: G.fert, water: G.water, seeds: JSON.stringify(G.seeds), lv: G.tile(23, 8).b.lv, bonusAp: G.bonusAp };
    DX.setForce(4, 4); G.startNight(); DX.setForce(null);
    const r = G.dice, B = r.bonus;
    ok(r.doubles && DC.bonuses.includes(B) && r.bonusApplied && r.gains.length > 0, 'ぞろ目の特典: ' + (B && B.id) + ' ' + r.gains.join('/'));
    const changed = G.money > before.money || G.fert > before.fert || G.water > before.water || JSON.stringify(G.seeds) !== before.seeds || G.tile(23, 8).b.lv > before.lv || G.bonusAp > before.bonusAp;
    ok(changed, 'ぞろ目の特典がゲームに反映された');
    // 6つの特典がどれも使える(シードを変えて全部出るか)
    const seen = new Set(); for (let s = 1; s < 400 && seen.size < DC.bonuses.length; s++) { G.setSeed(s); DX.setForce(2, 2); seen.add(DX.preroll(2).bonus.id); } DX.setForce(null);
    ok(seen.size === DC.bonuses.length, 'ぞろ目の特典は全部出る ' + [...seen]);
  }
  { // 6-6 大当たり: お金・明日の AP・肥料・ワナ強化
    G.newRun(6); G.money += 300; G.ap += 5; G.act('build', 23, 8, 'sprinkler'); const m0 = G.money, f0 = G.fert, ap0 = G.apMax;
    DX.setForce(6, 6); G.startNight(); DX.setForce(null);
    const J = DC.jackpot;
    ok(G.dice.bonus === J && G.money === m0 + J.money + J.moneyPerDay * G.day && G.fert === f0 + J.fert && G.bonusAp === J.ap && G.tile(23, 8).b.lv === 2 && G.dice.tier.id === 'many', '6-6 大当たり ' + G.dice.gains.join('/'));
    G.skipNight(); G.setSpeed(16); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame(); for (let i = 0; i < 3; i++) frame();
    ok(G.phase === 'day' && G.apMax === ap0 + J.ap && G.bonusAp === 0, '翌朝 AP +' + J.ap + ' (apMax ' + G.apMax + ')');
  }
  { // 1-1 ピンゾロ: なぐさめ
    G.newRun(8); const t0 = G.seeds.turnip, f0 = G.fert; DX.setForce(1, 1); G.startNight(); DX.setForce(null);
    ok(G.dice.bonus === DC.pinzoro && G.seeds.turnip === t0 + 3 && G.fert === f0 + 1 && G.dice.tier.id === 'few', '1-1 ピンゾロのなぐさめ');
  }
  { // サイコロを振っている間(G.diceWait)は夜が進まない
    G.newRun(9); G.startNight(); G.diceWait = true; const nt = G.nightT, sq = G.spawnQueue.length; for (let i = 0; i < 60; i++) frame();
    ok(G.nightT === nt && G.spawnQueue.length === sq && G.enemies.length === 0, 'サイコロ中は夜が止まる'); G.diceWait = false;
  }
  { // 同じシードの夜は、出目も結果も同じ(サイコロ込みの決定性)。出目は日ごとに変わる
    const a = nightRun(1, 999), b = nightRun(16, 999);
    for (const k of ['hp', 'kills', 'money', 'fert', 'traps', 'crops']) ok(a[k] === b[k], `サイコロ込みの決定性 ${k}: ${a[k]} / ${b[k]}`);
    const days = new Set(); for (let d = 1; d <= 12; d++) { G.setSeed(999); const r = DX.preroll(d); days.add(r.a * 10 + r.b); }
    ok(days.size >= 5, '出目は日ごとに変わる ' + [...days]);
  }
  console.log('dice ok: log', JSON.stringify(G.diceLog));
}

// ---- チュートリアル(game-help.js): 行動するとステップが進み、夜を越すと終わる ----
{
  const TUT = SF.tut, HP = SF.help;
  G.newRun(3); G.phase = 'day';
  ok(!TUT.active, 'チュートリアルは自動では始まらない(Node / auto)');
  TUT.start(true);
  const at = () => TUT.steps[TUT.idx] && TUT.steps[TUT.idx].id;
  ok(TUT.active && at() === 'solar' && G.guide.sticky, 'チュートリアル開始: ' + at());
  // ソーラーとろ過装置は最初から建っている → 「見る」ステップ(マウスを乗せる。Node ではとばす)
  const pre = (k) => { const b = G.buildings().find((q) => q.type === k); return b ? [b.x, b.y] : [-1, -1]; };
  const fs = HP.flowsFor(...pre('solar')); ok(fs && fs.some((f) => f.kind === 'power'), 'ソーラーの流れ');
  TUT.skipStep(); ok(at() === 'filter', 'ソーラーを見る → ' + at());
  TUT.skipStep(); ok(at() === 'till', 'ろ過装置を見る → ' + at());
  A('till', 23, 6); ok(at() === 'plant', '耕す → ' + at());
  A('plant', 23, 6, 'turnip'); ok(at() === 'trap', 'タネまき → ' + at());
  const fl = HP.flowsFor(...pre('filter')); ok(fl && fl.some((f) => f.kind === 'water') && fl.some((f) => f.kind === 'power'), 'ろ過装置の流れ(水・電気): ' + (fl || []).map((f) => f.kind));
  A('build', 24, 8, 'sprinkler'); if (!G.tile(24, 8).b) console.log('trap build failed:', G.toastMsg, G.money, G.ap);
  ok(at() === 'night', 'ワナ → ' + at() + ' connected=' + G.tile(24, 8).b.connected);
  const ft = HP.flowsFor(24, 8); ok(ft && ft.some((f) => f.kind === 'power'), 'ワナへの電線の流れ');
  G.startNight(); G.tutorial(); ok(at() === 'defend', '夜 → ' + at());
  G.paused = true; const nt = G.nightT; for (let i = 0; i < 30; i++) frame(); ok(G.nightT === nt, '説明を開いている間は止まる'); G.paused = false;
  G.setSpeed(16);
  for (let i = 0; i < 20000 && G.phase === 'night'; i++) frame();
  for (let i = 0; i < 5; i++) frame();
  ok(!TUT.active, '朝になったらチュートリアル終了 (phase ' + G.phase + ' day ' + G.day + ')');
  console.log('tutorial ok: day', G.day, 'phase', G.phase);
}
if (SF.errors.length) process.exitCode = 1;
