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
const files = ['src/core.js', 'data/sprites.js', 'data/states.js', 'src/game-config.js', 'src/game.js', 'src/game-fx.js', 'src/game-menu.js', 'src/game-ui.js'];
for (const f of files) vm.runInContext(fs.readFileSync(root + f, 'utf8'), sb, { filename: f });
const SF = sb.SF, G = SF.game, C = SF.CFG, MN = SF.menu;
const fail = (m) => { console.log('FAIL: ' + m); process.exitCode = 1; };
const ok = (cond, m) => { if (!cond) fail(m); };
console.log('validate:', SF.validate().length, SF.validate().slice(0, 5));
let t = 0; const frame = () => { t += 16.7; sb._raf(t); };
G.newRun();
const A = G.act;
A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('build', 23, 8, 'sprinkler');
console.log('day1 money', G.money, 'ap', G.ap, 'toast', G.toastMsg);

// ---- ルールの確認 ----
ok(G.apCost(26, 7) === 1 && G.apCost(5, 5) === 1 + C.rules.farExtraAp, '遠い場所の AP');
ok(G.watered(23, 4) && !G.watered(5, 5), '水やりの範囲');
ok(G.smellRadius(1) === 3.5 && G.smellRadius(30) === C.rules.smellMax, 'においの距離');
const r1 = G.radar(G.trapStats('sprinkler', 1)), r3 = G.radar(G.trapStats('sprinkler', 3));
ok(Object.values(r1).every((v) => v >= 0 && v <= 5) && r3.dmg > r1.dmg && r3.rate > r1.rate && r3.range > r1.range, 'レーダーの評価値');
ok(G.trapStats('tractor', 1).air === false && G.trapStats('sprinkler', 1).air === true, '対空');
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
    G.startNight(); G.speed = 4;
  } else if (G.phase === 'reward') { log.push('REWARD ' + G.rewardChoices.map((r) => r.name).join(' / ')); G.takeReward(G.rewardChoices[0]); }
  const hp0 = G.houseHp, en0 = G.enemies.slice();
  frame();
  if (G.houseHp < hp0) log.push('  house hit by ' + en0.filter((e) => e.gone).map((e) => e.kind + '(' + e.mode + ')').join(','));
}
console.log(log.join('\n'));
console.log('trap kills', G.traps().map((b) => b.type + ':' + b.kills).join(' '), 'upgrades', upgrades, 'fx', JSON.stringify(SF.fx.counts()));
console.log('end phase', G.phase, G.result, 'errors', SF.errors);
if (SF.errors.length) process.exitCode = 1;
