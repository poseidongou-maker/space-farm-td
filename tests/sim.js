// Node 上でゲームを数十日まわして JS エラーと流れを確認する
// 使い方: node tests/sim.js [query] [rich]
const fs = require('fs'), vm = require('vm');
const root = require('path').join(__dirname, '..') + '/';
const noop = () => {};
const ctxStub = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: (t, k, v) => ((t[k] = v), true) });
// DOM の要素の代わり(使うメソッドだけ)
function el() {
  return { style: { setProperty: noop, removeProperty: noop }, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, dataset: {}, children: [],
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
// ---- 収穫でタネが戻る・電力切れの説明(はじめての人がつまずかないように) ----
{
  const S0 = SF.game; S0.newRun(12);
  const t0 = S0.seeds.turnip;
  S0.act('plant', 23, 4, 'turnip'); S0.act('plant', 24, 4, 'turnip');
  S0.startNight(); S0.skipNight(); S0.setSpeed(16); for (let i = 0; i < 3000 && S0.phase === 'night'; i++) frame();
  S0.act('harvest', 23, 4);
  ok(S0.seeds.turnip === t0 - 2 + C.harvestSeeds, 'すぐ収穫してもタネが' + C.harvestSeeds + '戻る (' + S0.seeds.turnip + ')');
  S0.startNight(); S0.skipNight(); for (let i = 0; i < 3000 && S0.phase === 'night'; i++) frame();
  const t1 = S0.seeds.turnip;
  ok(S0.tile(24, 4).c.fsm.state === 'ripe' && S0.act('harvest', 24, 4) && S0.seeds.turnip === t1 + C.harvestSeeds + C.crops.turnip.ripeSeeds, '完熟ならさらにタネ (' + S0.seeds.turnip + ')');
  // 電力切れ: 夜にワナが止まると、朝にメモリが「ソーラーを増やす」と言う
  S0.money = 999; S0.ap = 20;
  for (const [x, y] of [[23, 8], [24, 8], [22, 6], [22, 5], [21, 6]]) S0.act('build', x, y, 'sprinkler');
  ok(S0.toastKind === 'warn' || S0.nightDemand() <= S0.power, '電力が足りないワナは建てた時に注意 ' + S0.toastMsg);
  S0.power = 1; S0.startNight();
  for (let i = 0; i < 20000 && S0.phase === 'night'; i++) S0.step(C.simStep);
  console.log('powerout morning:', S0.guide.text.slice(0, 120)); ok(S0.phase === 'day' && S0.guide.text.includes('ワナが') && S0.guide.text.includes('ソーラー') && S0.told.powerout, '電力切れの朝の説明: ' + S0.guide.text.slice(0, 80));
}
G.newRun();
A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('build', 23, 8, 'sprinkler');
console.log('day1 money', G.money, 'ap', G.ap, 'toast', G.toastMsg);

// ---- ルールの確認 ----
ok(G.apCost(26, 7) === 1 && G.apCost(5, 5) === 1 + C.rules.farExtraAp, 'ロボの範囲の外の AP');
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
ok(/畑の上/.test(menu(20, 12).entries.find((e) => e.id === 'build').err || ''), '耕した畑のメニューの建設は「畑の上には建てられない」');
run(20, 11, 'build', { id: 'build', arg: 'pipe' });
ok(G.tile(20, 11).b && G.tile(20, 11).b.type === 'pipe', 'メニューからパイプ');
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

// ---- 収穫は AP を使わない(遠い畑でも)----
{
  G.newRun(21); G.phase = 'day';
  const grow = (x, y, k) => { const t = G.tile(x, y); t.soil = 1; t.c = { crop: k, x, y, fsm: new SF.Fsm('crop', k), days: C.crops[k].days, soilAtPlant: 1, thirsty: false, dry: false }; G.syncCrop(t.c); return t.c; };
  grow(23, 4, 'turnip'); grow(2, 1, 'turnip');
  ok(G.isFar(2, 1), '(2,1) は遠い');
  const c0 = G.cost('harvest', 2, 1), ap0 = G.ap;
  ok(c0.ap === 0 && c0.free, '収穫のコストは AP 0 ' + JSON.stringify(c0));
  ok(A('harvest', 23, 4) && A('harvest', 2, 1) && G.ap === ap0, '収穫しても AP が減らない (' + ap0 + '→' + G.ap + ')');
  grow(23, 5, 'turnip'); G.ap = 0;
  ok(!G.check('harvest', 23, 5) && A('harvest', 23, 5) && G.storage.length === 3, 'AP 0 でも収穫できる');
  const me = MN.entriesFor(24, 4); // 空いた畑。収穫のメニュー行は AP なし
  grow(24, 4, 'turnip'); const h = MN.entriesFor(24, 4).entries.find((e) => e.id === 'harvest');
  ok(h && !h.err && h.cost.ap === 0, 'メニューの収穫も AP 0 ' + (h && h.err)); void me;
}

// ---- クローンはその場で完成(今日から働く)----
{
  G.newRun(22); G.phase = 'day';
  G.money = 300; G.power = 20;
  const ap0 = G.ap, apMax0 = G.apMax, n0 = G.robots.length, m0 = G.money, p0 = G.power;
  ok(G.makeClone() === true, 'クローン作成');
  ok(G.robots.length === n0 + 1 && G.robots[n0].variant === 'clone' && G.robots[n0].active, 'すぐにロボが増える');
  ok(G.ap === ap0 - 1 + C.apClone && G.apMax === apMax0 + C.apClone, '今日の AP がすぐ増える (' + ap0 + '→' + G.ap + ')');
  ok(G.money === m0 - C.clone.cost && G.power === p0 - C.clone.power, 'お金と電力はかかる');
  ok(!G.checkClone(), '続けてもう1体作れる(お金と電力があれば): ' + G.checkClone());
  for (let i = 0; i < 200; i++) frame();
  ok(G.clonerFsm.state === 'on', '複製機の演出が終わる: ' + G.clonerFsm.state);
  G.startNight(); G.skipNight(); G.setSpeed(16); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame(); for (let i = 0; i < 3; i++) frame();
  ok(G.day === 2 && G.robots.length === n0 + 1, '翌朝にさらに増えたりしない (robots ' + G.robots.length + ')');
}

// ---- 柵: 歩く敵は通れない・回り道・かじって壊す・カラスは飛びこえる ----
{
  // 道(列 14, 行 3〜10 と 行 3)の内側、(10,6) の作物
  const setup = (seed, fences) => {
    G.newRun(seed); G.phase = 'day'; G.money = 999; G.ap = 99;
    for (const [x, y] of fences) ok(A('build', x, y, 'fence'), '柵を建てる ' + x + ',' + y + ' ' + G.toastMsg);
    const t = G.tile(10, 6); t.soil = 1; t.c = { crop: 'corn', x: 10, y: 6, fsm: new SF.Fsm('crop', 'corn'), days: 2, soilAtPlant: 1, thirsty: false, dry: false }; G.syncCrop(t.c);
    for (const r of G.robots) r.jobs = [];
    for (const b of G.buildings()) b.pending = false;
  };
  const ring = [[9, 5], [10, 5], [11, 5], [9, 6], [11, 6], [9, 7], [10, 7], [11, 7]];
  // 1) つながり・メニュー
  setup(31, ring);
  ok(G.count('fence') === 8 && G.tile(9, 5).b.hp === C.buildings.fence.hp, '柵 8 個・耐久 ' + C.buildings.fence.hp);
  ok(!G.check('build', 3, 7, 'fence') === false && /通り道/.test(G.check('build', 3, 7, 'fence')), '道の上には置けない');
  ok(MN.subEntries('build', 12, 12, {}).some((s) => s.type === 'fence'), '建設メニューに柵');
  const fm = MN.entriesFor(9, 5); ok(fm.entries.some((e) => e.id === 'repair' && e.err) && fm.entries.some((e) => e.id === 'demolish' && !e.err), '柵のメニュー: 修理(傷んでいないので不可)・撤去 ' + ids(9, 5));
  // 2) 回り道の計算
  ok(!G.lineClear(10.5, 3.5, 10.5, 6.5) && G.lineClear(2.5, 5.5, 7.5, 5.5), 'まっすぐな道に柵があるか');
  const r1 = G.findRoute(10, 3, 10, 6); ok(r1 && r1.some(([x, y]) => G.fenceAt(x, y)), '囲まれていると柵をかじって通る道 ' + JSON.stringify(r1));
  G.tile(10, 7).b = null; G.updateWires(); // 下を開ける → 回り道
  const r2 = G.findRoute(10, 3, 10, 6); ok(r2 && !r2.some(([x, y]) => G.fenceAt(x, y)) && r2.length > 3, '開いている所があれば回り道 ' + JSON.stringify(r2));
  // 3) 夜: 囲まれた作物 → バッタが柵をかじって壊す。柵のマスに入らない
  const night = (queue, maxSteps) => {
    G.startNight(); G.diceWait = false; G.spawnQueue = queue.slice(); G.spawnT = 0;
    let chewed = 0, inside = 0, steps = 0;
    for (; steps < (maxSteps || 60 * 120) && G.phase === 'night'; steps++) {
      G.step(C.simStep);
      for (const e of G.enemies) if (e.hp > 0 && !e.d.fly) { if (e.mode === 'chew') chewed++; if (G.fenceAt(Math.floor(e.x), Math.floor(e.y))) inside++; }
    }
    return { chewed, inside, steps };
  };
  setup(32, ring);
  const k0 = G.fencesBroken || 0;
  const n1 = night(['bug']);
  const hurt = ring.map(([x, y]) => G.tile(x, y).b).filter((b) => !b || b.hp < b.maxHp).length;
  ok(n1.chewed > 0 && (G.fencesBroken || 0) > k0, '囲まれた作物: バッタが柵をかじって壊した (chew ' + n1.chewed + ' 壊れた ' + ((G.fencesBroken || 0) - k0) + ')');
  ok(n1.inside === 0, '歩く敵は柵のマスに入らない (' + n1.inside + ')');
  ok(hurt >= 1 && G.count('fence') === 7, 'こわれた柵はなくなる(残り ' + G.count('fence') + ')');
  ok(G.phase === 'day', '夜が終わる (' + n1.steps + ' steps)');
  // こわれた所から入って作物を食べた
  ok(!G.tile(10, 6).c || G.tile(10, 6).c.fsm.state === 'eaten', '柵がこわれたら作物まで来る');
  // 4) 開いている囲い(下が開いている)→ 回り道して柵はかじらない
  setup(33, ring.filter(([x, y]) => !(x === 10 && y === 7)));
  const n2 = night(['bug']);
  ok(n2.chewed === 0 && n2.inside === 0 && G.buildings().filter((b) => b.type === 'fence').every((b) => b.hp === b.maxHp), '回り道できるなら柵はかじらない');
  ok(!G.tile(10, 6).c, '回り道して作物を食べた');
  // 5) カラスは柵を飛びこえる
  setup(34, ring);
  G.tile(10, 6).c.claimedBy = null;
  const n3 = night(['crow']);
  ok(n3.chewed === 0 && G.buildings().filter((b) => b.type === 'fence').every((b) => b.hp === b.maxHp) && !G.tile(10, 6).c, 'カラスは柵を飛びこえて作物を食べる');
  // 6) 修理・撤去(昼)
  const f = G.tile(9, 5).b; f.hp = 7;
  const m0 = G.money, ap0 = G.ap;
  ok(!G.check('repair', 9, 5) && A('repair', 9, 5) && f.hp === f.maxHp && G.money === m0 - C.buildings.fence.repairCost && G.ap === ap0, '修理: 耐久が戻る・お金だけ(AP なし)');
  ok(A('demolish', 9, 5) && !G.tile(9, 5).b, '撤去');
  // 7) かじる速さ: ビートルはバッタより強くかじる
  ok(C.enemies.beetle.fenceDmg > C.enemies.bug.fenceDmg, 'ビートルはバッタより強くかじる');
  // 8) 決定性: 同じシード・同じ柵なら同じ結果
  const runOnce = () => { setup(35, ring); night(['bug', 'bug', 'bug']); return JSON.stringify(G.buildings().filter((b) => b.type === 'fence').map((b) => [b.x, b.y, b.hp])) + '|' + !!G.tile(10, 6).c; };
  ok(runOnce() === runOnce(), '柵の夜は同じシードで同じ結果');
  console.log('fence ok: broken', G.fencesBroken);
}
if (SF.errors.length) process.exitCode = 1;

// ---- 畑の上には建てられない(建物・ワナ・柵・電柱・パイプ)。最初から建っている施設はそのまま ----
{
  G.newRun(51); G.phase = 'day'; G.money = 9999; G.ap = 99; G.unlocked.push('tractor');
  ok(C.start.buildings.every(([k, x, y]) => G.tile(x, y).b && G.tile(x, y).b.type === k && G.tile(x, y).soil === 0), '最初からある施設は荒れ地の上(置ける)');
  ok(A('till', 23, 9), '耕す (23,9)');
  const errs = C.buildMenu.map((k) => G.check('build', 23, 9, k));
  ok(errs.every((e) => /畑の上には建てられない/.test(e || '')), '耕した畑には何も建てられない: ' + errs[0]);
  ok(C.buildMenu.every((k) => /畑の上/.test(G.check('build', 25, 8, k) || '')), '最初から耕してある畑(ふつう土)にも建てられない');
  A('plant', 23, 9, 'turnip'); ok(!!G.check('build', 23, 9, 'fence'), '作物のあるマスにも建てられない');
  ok(MN.subEntries('build', 23, 4, {}).every((s) => /畑の上/.test(s.err || '')), '建設のサブメニューは全部「畑の上」の理由つき');
  const t = G.tile(20, 9); t.soil = 3; ok(/畑の上/.test(G.check('build', 20, 9, 'sprinkler') || ''), '特上土でもだめ');
  ok(!G.check('build', 21, 9, 'sprinkler') && A('build', 21, 9, 'sprinkler'), '荒れ地には建てられる');
  console.log('no-build-on-field ok');
}

// ---- ロボの作業範囲: 範囲の中は AP 1、外は AP 2。持ち場は自由に動かせる(AP なし) ----
{
  G.newRun(52); G.phase = 'day';
  const r0 = G.robots[0], Rr = C.rules.robotRadius;
  ok(r0.home && !G.homeErr(r0.home.x, r0.home.y, r0), 'ロボの持ち場 ' + JSON.stringify(r0.home));
  const hx = r0.home.x, hy = r0.home.y;
  ok(G.apCost(hx - Rr, hy) === 1 && G.apCost(hx - Rr - 1, hy) === 2 && G.apCost(hx - Rr, hy - Rr) === 1 && G.apCost(hx - Rr - 1, hy - Rr) === 2, 'ななめも入る四角の範囲(中 AP1 / 外 AP2)');
  const far = [hx - Rr - 2, hy - 1], ap0 = G.ap;
  let heavy = 0; G.on((ty) => { if (ty === 'heavy') heavy++; });
  ok(G.cost('till', far[0], far[1]).ap === 2 && A('till', far[0], far[1]) && G.ap === ap0 - 2, '範囲の外の作業は AP 2 (' + ap0 + '→' + G.ap + ')');
  ok(heavy === 1 && G.heavy && G.heavy.ap === 2, 'AP 2 の作業で heavy イベント(演出)');
  let near = null; for (let y = hy - Rr; y <= hy + Rr && !near; y++) for (let x = hx - Rr; x <= hx + Rr && !near; x++) if (!G.check('till', x, y)) near = [x, y];
  const ap1 = G.ap;
  ok(A('till', near[0], near[1]) && G.ap === ap1 - 1 && heavy === 1, '範囲の中は AP 1');
  ok(/AP 1/.test(MN.entriesFor(near[0], near[1]).rows.map((r) => r.t).join()) && /範囲の外/.test(MN.entriesFor(far[0] - 1, far[1]).rows.map((r) => r.t).join()), '情報カードにどのロボの範囲か');
  // 持ち場を動かす(AP なし)。道・建物の上はだめ
  ok(/通り道/.test(G.check('home', 3, 7, 0)) && /ソーラー/.test(G.check('home', 26, 5, 0)), '持ち場は道・建物の上には置けない');
  const ap2 = G.ap;
  ok(A('home', 10, 5, 0) && r0.home.x === 10 && r0.home.y === 5 && G.ap === ap2, '持ち場を動かす(AP そのまま)');
  ok(G.apCost(12, 4) === 1 && G.apCost(hx, hy) === 2, '動かした先が AP 1、前の場所は AP 2');
  ok(MN.entriesFor(10, 5).entries.some((e) => e.id === 'move-home') && MN.subEntries('home', 12, 6, {}).length === G.robots.length, 'メニュー: 持ち場を動かす / ロボの持ち場をここに');
  for (let i = 0; i < 400; i++) frame();
  ok(Math.abs(r0.x - 10.5) < 0.1 && Math.abs(r0.y - 5.85) < 0.1, 'ロボが持ち場へ歩いて戻る (' + r0.x.toFixed(2) + ',' + r0.y.toFixed(2) + ')');
  // クローン: 自分の持ち場があり、範囲が広がる。範囲内の作業はそのロボが行く
  G.money = 999; G.power = 99; G.makeClone();
  const c1 = G.robots[1];
  ok(c1.home && (c1.home.x !== r0.home.x || c1.home.y !== r0.home.y), 'クローンの持ち場 ' + JSON.stringify(c1.home));
  ok(G.apCost(c1.home.x, c1.home.y) === 1, 'クローンの範囲も AP 1');
  for (let i = 0; i < 400; i++) frame();
  const tx = c1.home.x + 1, ty = c1.home.y + 1, cj = c1.jobs.length, rj = r0.jobs.length;
  if (!G.tile(tx, ty).b && G.tile(tx, ty).type === 'soil') { A('till', tx, ty); ok(c1.jobs.length === cj + 1 && r0.jobs.length === rj, '範囲内の作業はそのロボが行く'); }
  // 充電中のロボの範囲は使えない
  c1.active = false; ok(G.apCost(c1.home.x, c1.home.y) === 2 || G.inRange(r0, c1.home.x, c1.home.y), '充電中のロボの範囲は AP 2'); c1.active = true;
  console.log('robot range ok: homes', JSON.stringify(G.robots.map((r) => r.home)));
}

// ---- 見張りロボ(本体 + クローン)が同じ敵をなぐると、ダメージは足し算される ----
{
  const guardRun = (nBots, kind) => {
    G.newRun(53); G.phase = 'day'; G.money = 9999; G.power = 99;
    for (let i = 1; i < nBots; i++) G.makeClone();
    G.guardOn = true; G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
    const [hx, hy] = [C.house.x + 1, C.house.y + 1];
    const e = { kind, d: Object.assign({}, C.enemies[kind], { speed: 0 }), fsm: new SF.Fsm('enemy', kind), x: hx - 3, y: hy + 0.3, hp: 99999, maxHp: 99999, wp: 1, mode: 'path', target: null, eatT: 0, eats: 1, flip: false, slowT: 0, slow: 0, flashT: 0, kbx: 0, kby: 0 };
    G.enemies.push(e);
    const hits = new Map(); const on = (ty, d) => { if (ty === 'hit' && d.e === e) hits.set(G.nightT, (hits.get(G.nightT) || 0) + 1); };
    G.on(on);
    for (let i = 0; i < 60 * 12; i++) G.step(C.simStep);
    return { dmg: 99999 - e.hp, sameStep: [...hits.values()].some((n) => n >= 2) };
  };
  const one = guardRun(1, 'beetle'), three = guardRun(3, 'beetle'), bug1 = guardRun(1, 'bug'), bug3 = guardRun(3, 'bug');
  console.log('guard dmg in 12s: beetle 1 robot', one.dmg, '/ 3 robots', three.dmg, ' bug 1 robot', bug1.dmg, '/ 3 robots', bug3.dmg);
  ok(three.dmg >= one.dmg * 2.5 && bug3.dmg >= bug1.dmg * 2.5, '3体の見張りロボのダメージは1体の約3倍(足し算)');
  // 同じステップで2体がなぐっても両方入る
  const mk = (kind) => ({ kind, d: C.enemies[kind], fsm: new SF.Fsm('enemy', kind), x: 3, y: 7, hp: 999, maxHp: 999 });
  const e = mk('bug'); G.hurtEnemy(e, C.guard.dmg, { x: 2, y: 6 }); G.hurtEnemy(e, C.guard.dmg, { x: 4, y: 6 });
  ok(999 - e.hp === 2 * C.guard.dmg, '同時に2体なぐると 2倍 (' + (999 - e.hp) + ')');
}

// ---- 甲殻ビートルの弱点: かかし灯台の光でひっくり返る(装甲 0・ダメージ ×1.5、動けない) ----
{
  const F = C.beetleFlip;
  const mk = (kind, x, y) => ({ kind, d: C.enemies[kind], fsm: new SF.Fsm('enemy', kind), x, y, hp: 999, maxHp: 999, wp: 1, mode: 'path', target: null, eatT: 0, eats: 0, flip: false, slowT: 0, slow: 0, flashT: 0, kbx: 0, kby: 0 });
  G.newRun(54); G.phase = 'day'; G.money = 999; G.ap = 99;
  const spot = [24, 8]; ok(A('build', spot[0], spot[1], 'scarecrow'), 'かかし灯台を置く ' + G.toastMsg);
  ok(G.tile(spot[0], spot[1]).b.connected, 'かかし灯台に電線');
  G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
  const b = mk('beetle', 23.5, 7.5), bug = mk('bug', 24.5, 7.5);
  G.enemies.push(b, bug);
  let flipped = false, x0 = 0, y0 = 0;
  for (let i = 0; i < 60 * 3 && !flipped; i++) { G.step(C.simStep); if (b.fsm.state === 'flip') { flipped = true; x0 = b.x; y0 = b.y; } }
  ok(flipped && b.flipT > 0, 'かかし灯台の光でビートルがひっくり返る');
  ok(bug.fsm.state !== 'flip' && !(bug.flipT > 0), 'バッタはひっくり返らない');
  ok(G.told.beetleFlip, 'メモリが弱点を説明');
  // ダメージ: ふつうは 5 → 装甲3で 3、ひっくり返っていると装甲 0・×1.5 で 8
  const h0 = b.hp; G.hurtEnemy(b, 5, { type: 'sprinkler', x: 24, y: 8, kills: 0, dmgDone: 0 });
  const n = mk('beetle', 3, 7); G.hurtEnemy(n, 5, { type: 'sprinkler', x: 3, y: 6, kills: 0, dmgDone: 0 });
  ok(h0 - b.hp === Math.round(5 * F.dmgMult) && 999 - n.hp === 3, 'ひっくり返ると装甲0・ダメージ×' + F.dmgMult + ' (' + (h0 - b.hp) + ' / ふつう ' + (999 - n.hp) + ')');
  ok(b.fsm.state === 'flip', '被弾してもひっくり返ったまま');
  for (let i = 0; i < 60 * (F.time - 0.5); i++) G.step(C.simStep);
  ok(b.fsm.state === 'flip' && b.x === x0 && b.y === y0, 'ひっくり返っている間は動けない');
  for (let i = 0; i < 60 * 1; i++) G.step(C.simStep);
  ok(b.fsm.state !== 'flip' && b.flipCd > 0, F.time + '秒で起き上がる(しばらくはひっくり返らない)');
  let again = 0; for (let i = 0; i < 60 * (F.cooldown - 1.2); i++) { G.step(C.simStep); if (b.fsm.state === 'flip') again++; }
  ok(again === 0, '起き上がってから ' + F.cooldown + ' 秒はひっくり返らない');
  ok(SF.getAnim('beetle.flip') && SF.validate().length === 0, 'ひっくり返ったアニメ(beetle.flip)と状態の定義');
  console.log('beetle flip ok');
}
if (SF.errors.length) { console.log('errors', SF.errors.slice(0, 5)); process.exitCode = 1; }
