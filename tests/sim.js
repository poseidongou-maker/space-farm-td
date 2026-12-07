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
  document: { getElementById: (id) => (els[id] = els[id] || el()), createElement: () => el(), querySelector: () => null, body: el(), documentElement: el(), addEventListener: noop } };
Object.assign(sb, { addEventListener: noop, innerWidth: 1280, innerHeight: 800 }); vm.createContext(sb); sb.window = sb;
const files = ['src/core.js', 'data/sprites.js', 'data/states.js', 'src/game-config.js', 'src/game.js', 'src/game-critters.js', 'src/game-fx.js', 'src/game-menu.js', 'src/game-dice.js', 'src/game-ui.js', 'src/game-help.js', 'src/game-breed.js', 'src/game-fusion.js'];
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
  const notFloor = C.buildMenu.filter((k) => C.buildings[k].kind !== 'floor'); // 床のワナ(道の上だけ)は「道に置く」理由
  ok(C.buildMenu.filter((k) => C.buildings[k].kind === 'floor').every((k) => /道/.test(G.check('build', 23, 9, k) || '')), '床のワナは畑には置けない(道の上だけ)');
  const errs = notFloor.map((k) => G.check('build', 23, 9, k));
  ok(errs.every((e) => /畑の上には建てられない/.test(e || '')), '耕した畑には何も建てられない: ' + errs[0]);
  ok(notFloor.every((k) => /畑の上/.test(G.check('build', 25, 8, k) || '')), '最初から耕してある畑(ふつう土)にも建てられない');
  A('plant', 23, 9, 'turnip'); ok(!!G.check('build', 23, 9, 'fence'), '作物のあるマスにも建てられない');
  ok(MN.subEntries('build', 23, 4, {}).every((s) => /畑の上|道/.test(s.err || '')), '建設のサブメニューは全部「畑の上」の理由つき');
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
    G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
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

// ---- 床のワナ(1マス矢印・Uターン矢印・トリモチ)と家畜(宇宙ニワトリ・宇宙ウシ) ----
{
  const mk = (kind, x, y) => { const e = { kind, d: C.enemies[kind], fsm: new SF.Fsm('enemy', kind), x, y, hp: 999, maxHp: 999, wp: (G.roadAt(Math.floor(x), Math.floor(y)) || { seg: 0 }).seg + 2, mode: C.enemies[kind].fly ? 'fly' : 'path', target: null, eatT: 0, eats: 1, flip: false, slowT: 0, slow: 0, flashT: 0, kbx: 0, kby: 0 }; return e; };
  const setup = (seed, floors) => {
    G.newRun(seed); G.phase = 'day'; G.money = 9999; G.ap = 99;
    for (const [x, y, k, dir] of floors) { ok(A('build', x, y, k), k + ' を道 (' + x + ',' + y + ') に置く: ' + G.toastMsg); if (dir != null) G.turnFloor(x, y, dir); }
    for (let i = 0; i < 300; i++) frame(); // ロボが着いてパネルが落ちてくる
    G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
  };
  const ev = {}; G.on((ty) => { ev[ty] = (ev[ty] || 0) + 1; });
  const steps = (n, fn) => { for (let i = 0; i < n; i++) { G.step(C.simStep); if (fn) fn(i); } };
  // 置ける場所: 道の上だけ。道はふさがない
  G.newRun(60); G.phase = 'day'; G.money = 999; G.ap = 99;
  ok(/道/.test(G.check('build', 12, 6, 'arrow') || '') && !G.check('build', 10, 3, 'arrow') && !G.check('build', 10, 3, 'mochi'), '床のワナは道の上だけ: ' + G.check('build', 12, 6, 'arrow'));
  ok(/通り道/.test(G.check('build', 10, 3, 'sprinkler') || ''), 'ふつうのワナは今までどおり道に置けない');
  ok(G.autoDir(10, 3) === 3 && G.autoDir(14, 6) === 0 && G.autoDir(18, 10) === 3, '矢印の向きは自動で「敵の進む向きの反対」 ' + [G.autoDir(10, 3), G.autoDir(14, 6), G.autoDir(18, 10)]);
  ok(MN.entriesFor(10, 3).entries.some((e) => e.id === 'build') && MN.subEntries('build', 10, 3, {}).every((s) => C.buildings[s.type].kind === 'floor'), '道のメニュー: 床のワナだけ建てられる');
  // 1) 1マス矢印: 1マス押し戻す。同じ敵には一晩1回
  setup(61, [[10, 3, 'arrow']]);
  ok(G.tile(10, 3).b.dir === 3 && G.tile(10, 3).b.fsm.variant === 'arrow_w', '矢印は西向き(押し戻す)');
  let e = mk('beetle', 7.5, 3.5); G.enemies.push(e);
  const p0 = ev.floorPush || 0; let minX = 99, pushedAt = null;
  steps(60 * 6, () => { if (e.push && !pushedAt) pushedAt = e.x; if ((ev.floorPush || 0) > p0) minX = Math.min(minX, e.x); });
  ok((ev.floorPush || 0) === p0 + 1 && e.moved && Math.abs(minX - 9.5) < 0.05 && pushedAt > 10.2, '1マス矢印で1マス押し戻す (押された位置 ' + (pushedAt || 0).toFixed(2) + ' → ' + minX.toFixed(2) + ')');
  steps(60 * 8);
  ok((ev.floorPush || 0) === p0 + 1 && e.x > 12 && e.movedBy.size === 1, '同じパネルは同じ敵を二度押さない(一晩1回)・道は進める x=' + e.x.toFixed(2));
  ok(G.tile(10, 3).b.uses === 1, '発動の回数');
  // 矢印の先が道でなければ何も起きない / 女王は重くて動かない / カラスは飛んでいるので効かない
  setup(62, [[10, 3, 'arrow', 0]]);
  e = mk('beetle', 8.5, 3.5); const q = mk('queen', 7.0, 3.5), cr = mk('crow', 7.0, 3.5); cr.eats = 9; G.enemies.push(e, q, cr);
  const p1 = ev.floorPush || 0; steps(60 * 8);
  ok((ev.floorPush || 0) === p1 && !e.moved && !q.moved && e.x > 11, '先が道じゃない向き・女王・カラスには効かない');
  // 2) Uターン矢印: 回れ右して前の曲がり角まで戻る → また進む。Uターンはもう効かないが、べつの矢印は1回効く
  setup(63, [[10, 3, 'uturn'], [12, 3, 'arrow']]);
  e = mk('beetle', 8.5, 3.5); e.d = Object.assign({}, C.enemies.beetle, { speed: 1 }); G.enemies.push(e);
  let turnX = 99, back = false, u0 = ev.floorUturn || 0, pz = ev.floorPush || 0;
  steps(60 * 25, () => { if (e.mode === 'uturn') turnX = Math.min(turnX, e.x); if (e.mode === 'path' && turnX < 99 && !back) back = true; });
  ok((ev.floorUturn || 0) === u0 + 1 && Math.abs(turnX - 6.5) < 0.05 && back, 'Uターン: 曲がり角 (6,3) まで戻った (' + turnX.toFixed(2) + ')');
  ok(e.x > 13 || e.y > 4 || e.mode === 'house', 'Uターンのあと、もう一度パネルを通っても回らずに進む (' + e.x.toFixed(1) + ',' + e.y.toFixed(1) + ' ' + e.mode + ')');
  ok((ev.floorPush || 0) === pz + 1 && (ev.floorUturn || 0) === u0 + 1 && e.movedBy.size === 2, 'パネルごとに1回: Uターンのあと、べつの矢印は1回だけ効く (押し ' + ((ev.floorPush || 0) - pz) + ' 回)');
  // 2b) 矢印を2つ並べる: それぞれが同じ敵を1回ずつ押す(合計2回)
  setup(66, [[10, 3, 'arrow'], [12, 3, 'arrow']]);
  e = mk('beetle', 8.5, 3.5); G.enemies.push(e);
  let pa = ev.floorPush || 0; steps(60 * 20);
  ok((ev.floorPush || 0) === pa + 2 && G.tile(10, 3).b.uses === 1 && G.tile(12, 3).b.uses === 1 && e.x > 13, '矢印2つ: それぞれ1回ずつ効く (押し ' + ((ev.floorPush || 0) - pa) + ' 回・x=' + e.x.toFixed(1) + ')');
  // べつの敵にはまた効く
  const e2 = mk('bug', 8.5, 3.5); e2.d = Object.assign({}, C.enemies.bug, { target: 'house' }); G.enemies.push(e2);
  pa = ev.floorPush || 0; steps(60 * 20);
  ok((ev.floorPush || 0) === pa + 2, 'べつの敵にもそれぞれ1回ずつ効く (' + ((ev.floorPush || 0) - pa) + ' 回)');
  // 2c) 向かい合わせの矢印(→ ←)で押し合っても、それぞれ1回で終わる(無限ループにならない)
  setup(67, [[10, 3, 'arrow', 1], [11, 3, 'arrow', 3]]);
  e = mk('beetle', 8.5, 3.5); G.enemies.push(e);
  pa = ev.floorPush || 0; steps(60 * 25);
  ok((ev.floorPush || 0) === pa + 2 && e.x > 12.5 && !e.push, '向かい合わせの矢印: 押し合いは2回で終わって先へ進む (押し ' + ((ev.floorPush || 0) - pa) + ' 回・x=' + e.x.toFixed(1) + ')');
  // 3) トリモチ: 1.5秒ジタバタ。一晩3回まで。同じ敵は4秒あけないとくっつかない
  setup(64, [[9, 3, 'mochi'], [10, 3, 'mochi']]);
  const M = C.buildings.mochi;
  e = mk('beetle', 7.5, 3.5); e.d = Object.assign({}, C.enemies.beetle, { speed: 1 }); G.enemies.push(e);
  let stuckSteps = 0, sx = null, still = true;
  steps(60 * 5, () => { if (e.fsm.state === 'stuck') { stuckSteps++; if (sx == null) sx = e.x; else if (e.x !== sx) still = false; } });
  ok(Math.abs(stuckSteps / 60 - M.time) < 0.1 && still, 'トリモチで ' + M.time + ' 秒止まる (' + (stuckSteps / 60).toFixed(2) + ' 秒・動かない)');
  ok(e.sticks === 1 && G.tile(9, 3).b.charges === M.charges - 1 && G.tile(10, 3).b.charges === M.charges, 'となりのトリモチには ' + M.recatch + ' 秒くっつかない');
  ok(SF.getAnim('beetle.stuck') && SF.getAnim('chicken.stuck') && SF.getAnim('queen.stuck'), 'ジタバタのアニメ');
  // 回数: 3回で使い切り → 朝に張り直す
  setup(65, [[10, 3, 'mochi']]);
  for (let i = 0; i < 5; i++) { const b = mk('bug', 6.5 - i * 1.2, 3.5); b.d = Object.assign({}, C.enemies.bug, { target: 'house' }); G.enemies.push(b); }
  steps(60 * 20);
  const mo = G.tile(10, 3).b;
  ok(mo.charges === 0 && mo.fsm.state === 'spent' && mo.uses === M.charges, 'トリモチは一晩 ' + M.charges + ' 回で使い切り (' + mo.fsm.state + ')');
  G.enemies = []; for (let i = 0; i < 60 * 5 && G.phase === 'night'; i++) G.step(C.simStep);
  ok(G.phase === 'day' && mo.charges === M.charges && mo.fsm.state === 'armed', '朝に張り直す');
  // 4) 矢印の向きを変える(昼・AP なし)
  const ap0 = G.ap - G.cost('build', 18, 10, 'arrow').ap + 1; ok(A('build', 18, 10, 'arrow') && G.turnFloor(18, 10, 1) === true && G.tile(18, 10).b.dir === 1 && G.tile(18, 10).b.fsm.variant === 'arrow_e', '向きを変える');
  ok(G.ap === ap0 - 1 && MN.entriesFor(18, 10).entries.some((x) => x.id === 'dir'), '向きを変えるのは AP なし・メニューに【向きを変える】');
  // 5) 決定性(床のワナがあっても同じシードで同じ結果)
  const runOnce = () => { setup(66, [[10, 3, 'uturn'], [16, 10, 'mochi'], [21, 10, 'arrow']]); G.spawnQueue = ['bug', 'cow', 'chicken', 'beetle', 'bug']; const e0 = Object.assign({}, ev); for (let i = 0; i < 60 * 40 && G.phase === 'night'; i++) G.step(C.simStep); return [G.houseHp, G.kills, G.tamedTotal].concat(['floorPush', 'floorUturn', 'floorStick'].map((k) => (ev[k] || 0) - (e0[k] || 0))).join(','); };
  const r1 = runOnce(), r2 = runOnce(); ok(r1 === r2, '床のワナの夜は同じシードで同じ結果 ' + r1 + ' / ' + r2);
  console.log('floor traps ok');
}
{
  // 6) 家畜化の確率(宇宙ニワトリ 25%・宇宙ウシ 15%、サイコロの「家畜の勘」で ×2)
  const mk = (kind) => ({ kind, d: C.enemies[kind], fsm: new SF.Fsm('enemy', kind), x: 3, y: 7, hp: 5, maxHp: 5 });
  G.newRun(70); G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
  const rate = (kind, n) => { let t = 0; for (let i = 0; i < n; i++) { const e = mk(kind); G.hurtEnemy(e, 999); if (e.tamed) t++; } return t / n; };
  const N = 4000, rc = rate('chicken', N), rw = rate('cow', N), rb = rate('bug', 300);
  ok(Math.abs(rc - C.enemies.chicken.tame) < 0.03 && Math.abs(rw - C.enemies.cow.tame) < 0.03 && rb === 0, '家畜化の確率 ニワトリ ' + rc.toFixed(3) + ' ウシ ' + rw.toFixed(3) + ' バッタ ' + rb);
  G.tameMult = 2; const rc2 = rate('chicken', N); G.tameMult = 1;
  ok(Math.abs(rc2 - Math.min(C.livestock.tameMax, C.enemies.chicken.tame * 2)) < 0.03, '家畜の勘で ×2: ' + rc2.toFixed(3));
  ok(G.barn.chicken > 0 && G.barn.cow > 0 && G.tamedTotal === G.barn.chicken + G.barn.cow, '家畜は小屋に入る ' + JSON.stringify(G.barn));
  ok(C.dice.bonuses.some((b) => b.tame), 'サイコロの特典「家畜の勘」');
  ok(!C.wave(2).includes('chicken') && C.wave(3).includes('chicken') && !C.wave(3).includes('cow') && C.wave(4).includes('cow'), 'ニワトリは3日目・ウシは4日目から');
  // 7) 芝生に放す → 毎朝 卵・牛乳 → ロケットで売れる
  G.newRun(71); G.phase = 'day'; G.ap = 20; G.barn.chicken = 1; G.barn.cow = 1;
  const grass = []; for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) if (G.isPasture(x, y)) grass.push([x, y]);
  ok(grass.length >= 20, '芝生のマス ' + grass.length);
  const near = grass.filter(([x, y]) => !G.isFar(x, y));
  ok(near.length >= 2, '母屋の近くにも芝生 ' + JSON.stringify(near));
  ok(/芝生/.test(G.checkRelease(23, 4, 'chicken') || '') && /選ぶ/.test(G.checkRelease(near[0][0], near[0][1], 'melon') || ''), '芝生じゃないと放せない');
  const ap0 = G.ap;
  ok(G.releaseAnimal(near[0][0], near[0][1], 'chicken') && G.releaseAnimal(near[1][0], near[1][1], 'cow') && G.ap === ap0 - 2 && G.animals.length === 2 && G.barn.chicken === 0, '芝生に放す(AP 1ずつ)');
  ok(/家畜/.test(G.check('till', near[0][0], near[0][1]) || '') && /家畜/.test(G.check('build', near[0][0], near[0][1], 'fence') || ''), '家畜のいるマスは耕せない・建てられない');
  ok(/小屋/.test(G.checkRelease(near[2] ? near[2][0] : 0, near[2] ? near[2][1] : 0, 'chicken') || ''), '小屋にいない家畜は放せない');
  ok(MN.entriesFor(near[0][0], near[0][1]).entries.some((x) => x.id === 'stable'), '家畜のメニュー【小屋にもどす】');
  for (let i = 0; i < 120; i++) frame();
  G.startNight(); G.skipNight(); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame();
  ok(G.animals.every((a) => a.fsm.state !== 'sleep'), '朝に起きる');
  ok(G.phase === 'day' && G.goods.egg === 1 && G.goods.milk === 1, '毎朝 卵1・牛乳1 ' + JSON.stringify(G.goods));
  ok(!G.checkRocket() || G.storage.length > 0 || !/野菜がない/.test(G.checkRocket()), '卵・牛乳だけでもロケットを出せる: ' + G.checkRocket());
  const m0 = G.money, val = G.goodsValue();
  ok(G.launch('near') && G.goodsCount() === 0, '卵・牛乳をロケットに積む');
  for (let i = 0; i < 400; i++) frame(); // 打ち上げのアニメ
  G.startNight(); G.skipNight(); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame();
  ok(G.money - m0 >= val, 'ロケットが帰ると卵・牛乳の売上 (+' + (G.money - m0) + ' ≥ ' + val + ')');
  ok(G.stableAnimal(near[0][0], near[0][1]) && G.barn.chicken === 1 && !G.animalAt(near[0][0], near[0][1]), '小屋にもどす(AP なし)');
  ok(SF.validate().length === 0, 'SF.validate() 空');
  console.log('livestock ok: grass', grass.length, 'goods', JSON.stringify(G.goods));
}
// ---- 品種改良(game-breed.js): 収穫で熟練度 → ポイント → 性質と名前が変わる ----
{
  const B = SF.breed, BC = C.breed;
  G.newRun(77); G.phase = 'day';
  ok(B && B.points('turnip') === 0 && B.st('turnip').xp === 0, '品種改良: 最初はポイント0');
  // しきい値
  const st = B.st('corn');
  st.xp = BC.thresholds[0] - 1; ok(B.earned('corn') === 0, 'しきい値の手前は0');
  st.xp = BC.thresholds[0]; ok(B.earned('corn') === 1 && B.points('corn') === 1, 'しきい値でポイント1');
  st.xp = BC.thresholds[2]; ok(B.earned('corn') === 3 && B.next('corn') === BC.thresholds[3], '3つめのしきい値でポイント3・次 ' + B.next('corn'));
  st.xp = 0;
  // 本当に収穫して熟練度(育った=1、完熟=1+1)
  G.ap = 99; A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('plant', 23, 5, 'turnip');
  G.startNight(); G.skipNight(); G.setSpeed(16); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame();
  A('harvest', 23, 4);
  ok(B.st('turnip').xp === BC.xpHarvest, '収穫で熟練度+' + BC.xpHarvest + ' (' + B.st('turnip').xp + ') ' + G.toastMsg);
  ok(G.toastMsg.includes('熟練度+'), '収穫のトーストに熟練度 ' + G.toastMsg);
  G.startNight(); G.skipNight(); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame();
  ok(G.tile(24, 4).c.fsm.state === 'ripe', 'ripe');
  A('harvest', 24, 4); A('harvest', 23, 5);
  ok(B.st('turnip').xp === BC.xpHarvest * 3 + BC.xpRipe * 2 && B.points('turnip') === 1, '完熟は熟練度+' + (BC.xpHarvest + BC.xpRipe) + ' → しきい値' + BC.thresholds[0] + 'でポイント1 (xp ' + B.st('turnip').xp + ')');
  ok(G.told.breed, 'はじめてのポイントでメモリが説明');
  // ポイントを使う(AP は使わない)
  const ap0 = G.ap, d1 = Object.assign(B.zero(), { size: 1 });
  ok(B.cost('turnip', d1) === 1 && B.apply('turnip', d1) && B.points('turnip') === 0 && G.ap === ap0, '1ポイントで大きい+1(AP 0)');
  ok(!B.apply('turnip', Object.assign(B.zero(), { size: 2 })), 'ポイントが足りないと変えられない');
  ok(!B.apply('turnip', Object.assign(B.zero(), { size: 1 })), '変えるところがない');
  B.st('turnip').xp = BC.thresholds[3]; // ポイント +3
  ok(B.points('turnip') === 3 && !B.apply('turnip', Object.assign(B.zero(), { size: 5 })), '3段階より先はだめ');
  ok(B.cost('turnip', Object.assign(B.zero(), { size: -1 })) === 2, '反対側へ動かすのも1段階1ポイント');
  // 名前
  const N = (o) => B.name('turnip', Object.assign(B.zero(), o));
  const names = [N({}), N({ size: 1 }), N({ size: 2 }), N({ size: 3 }), N({ size: -1 }), N({ weight: -2 }), N({ taste: 2, size: 2 }), N({ size: 1, taste: 3 }), N({ size: 1, taste: 2, weight: 1, astr: 1 }), N({ astr: -3, weight: 2 })];
  console.log('breed names:', names.join(' / '));
  ok(names[0] === 'ルナカブ' && names[1] === 'やや大きいルナカブ' && names[2] === '大きいルナカブ' && names[3] === 'とても大きいルナカブ' && names[4] === 'やや小さいルナカブ' && names[5] === '軽いルナカブ', '名前(1つ): ' + names.slice(0, 6));
  ok(names[6] === '大きくて甘いルナカブ' && names[7] === 'とても甘くてやや大きいルナカブ' && names[8] === '甘くてやや大きいルナカブ' && names[9] === 'とても渋くて重いルナカブ', '名前(2つ、強い順・連用形): ' + names.slice(6));
  ok(B.name('melon', Object.assign(B.zero(), { taste: -1 })) === 'やや辛いクリスタルメロン', '辛い');
  ok(BC.axes.map((a) => a.a + '⇔' + a.b).join(' / ') === '小さい⇔大きい / 軽い⇔重い / 辛い⇔甘い / 渋い⇔淡い', '軸の順と向き(左 = ◀ = マイナス): ' + BC.axes.map((a) => a.a + '⇔' + a.b).join(' / '));
  ok(N({ size: 1, weight: 1 }) === 'やや大きくてやや重いルナカブ' && N({ weight: 1, taste: 1 }) === 'やや重くてやや甘いルナカブ', '同じ強さなら 大きさ → 重さ → 味 の順: ' + N({ size: 1, weight: 1 }) + ' / ' + N({ weight: 1, taste: 1 }));
  // 効果
  const T = (o) => Object.assign(B.zero(), o);
  ok(B.look(T({ size: 2 })).s > 1 && B.look(T({ size: -2 })).s < 1, '見た目: 大きい(+)は大きく、小さい(−)は小さく描く');
  ok(Math.abs(B.priceMult(T({ size: 2 })) - (1 + 2 * BC.effects.size.b.price)) < 1e-9 && B.priceMult(T({ size: -2 })) < 1, '大きいは売値アップ・小さいは売値ダウン');
  ok(B.days('melon', T({ size: -3 })) < C.crops.melon.days && B.days('turnip', T({ size: -3 })) === 1, '小さいは早く育つ(最低1日): メロン ' + B.days('melon', T({ size: -3 })) + '日');
  ok(B.smell(T({ taste: 2 })) === 2 * BC.effects.taste.b.smell && B.smell(T({ taste: -1 })) < 0, '甘いはにおう・辛いはにおわない');
  ok(B.eatMult(T({ weight: 2 })) > 1 && B.load(T({ weight: 2 })) > 1 && B.load(T({ weight: -3 })) < 1, '重い: 食べる時間+・ロケット重い / 軽い: ロケット軽い');
  ok(B.crow(T({ astr: -3 })) === Infinity && B.crow(T({ astr: -1 })) > 0 && B.crow(T({ astr: 2 })) < 0, '渋い+3はカラスが来ない');
  ok(B.poorMult(T({ astr: 3 })) > C.poorSoilMult && B.poorMult(T({ astr: 3 })) <= 1, '淡い: 合わない土でも売値が下がりにくい');
  ok(B.lines(B.mods(T({ size: 1 }))).length === 2 && B.sideLines('weight', 2).every((l) => l.t), '効果の説明');
  // 植えた時の性質が作物に残る(あとで変えても植わっている作物はそのまま)
  ok(B.apply('turnip', T({ size: 2, taste: 2 })), '大きい+2・甘い+2');
  G.ap = 99; A('plant', 23, 4, 'turnip');
  const c = G.tile(23, 4).c;
  ok(c.tr && c.tr.size === 2 && c.tr.taste === 2 && G.cropName(c) === '大きくて甘いルナカブ', '植えた作物の名前 ' + G.cropName(c));
  B.st('turnip').tr.size = 0;
  ok(c.tr.size === 2, '植えた後に変えても作物の性質はそのまま');
  const it = { crop: 'turnip', mult: 1, tr: c.tr };
  ok(G.price(it) === Math.round(C.crops.turnip.price * (1 + G.relics.price) * B.priceMult(c.tr)) && G.price(it) > G.price({ crop: 'turnip', mult: 1 }), '売値に品種改良 ' + G.price(it));
  const menu = MN.entriesFor(23, 4);
  ok(menu.title === '大きくて甘いルナカブ' && menu.entries.some((e) => e.id === 'breed') && menu.rows.some((r) => String(r.t).includes('品種')), '作物のメニュー: 名前・品種改良・性質');
  ok(MN.subEntries('plant', 24, 5)[0].label === B.name('turnip'), 'タネまきのメニューは今の品種の名前');
  // 小さい: 育つ日数が植えた時に決まる
  B.st('melon').tr.size = -3; G.seeds.melon = 1; G.tile(25, 8).soil = 3; A('plant', 25, 8, 'melon');
  ok(G.tile(25, 8).c.need === B.days('melon', B.st('melon').tr) && G.cropDays(G.tile(25, 8).c) < C.crops.melon.days, '小さいメロンは早く育つ ' + G.tile(25, 8).c.need + '日');
  // ロケット: 軽い野菜はたくさん積める
  G.storage = []; for (let i = 0; i < 40; i++) G.storage.push({ crop: 'turnip', mult: 1, tr: T({ weight: -3 }) });
  const ri = G.rocketInfo();
  ok(ri.items.length > C.rocket.capacity && ri.items.length === Math.floor(C.rocket.capacity / B.load(T({ weight: -3 })) + 1e-6), '軽い野菜はロケットに' + ri.items.length + '個');
  G.storage = []; for (let i = 0; i < 30; i++) G.storage.push({ crop: 'turnip', mult: 1 });
  ok(G.rocketInfo().items.length === C.rocket.capacity, 'ふつうの野菜は' + C.rocket.capacity + '個');
  // 重い作物は食べるのに時間がかかる(夜に確かめる)
  G.storage = [];
  const eatAt = (tr) => {
    G.newRun(78); G.phase = 'day'; G.ap = 99; B.st('turnip').tr = Object.assign(B.zero(), tr); A('plant', 23, 4, 'turnip');
    G.startNight(); G.diceWait = false; G.spawnQueue = []; G.enemies = [];
    const cr = G.tile(23, 4).c, e = { kind: 'bug', d: C.enemies.bug, fsm: new SF.Fsm('enemy', 'bug'), x: 23.5, y: 4.5, hp: 999, maxHp: 999, wp: 1, mode: 'eating', target: cr, eatT: 0, eats: 0, flip: false, slowT: 0, slow: 0, flashT: 0, kbx: 0, kby: 0 };
    cr.claimedBy = e; G.enemies.push(e); e.fsm.send('reach');
    let n = 0; while (n < 60 * 20 && cr.fsm.state !== 'eaten') { G.step(C.simStep); n++; }
    return n / 60;
  };
  const t0 = eatAt({}), t3 = eatAt({ weight: 3 });
  console.log('eat time normal', t0.toFixed(2), 'heavy+3', t3.toFixed(2));
  ok(t3 > t0 * 1.5, '重い作物は食べるのに時間がかかる ' + t0.toFixed(2) + ' → ' + t3.toFixed(2));
  G.newRun(79);
  ok(B.st('turnip').xp === 0 && B.st('turnip').tr.size === 0, '新しいランでリセット');
  console.log('breed ok');
}

// ---- 品種改良のごほうび: ポイントを使うたびに売値 +priceBonus(どの軸・どちら側でも) ----
{
  const B = SF.breed, BC = C.breed;
  G.newRun(81); G.phase = 'day';
  B.st('turnip').xp = 200;
  const p0 = B.basePrice('turnip');
  ok(p0 === C.crops.turnip.price, '改良前はもとの売値 ' + p0);
  ok(B.apply('turnip', Object.assign(B.zero(), { size: -1 })), '小さい側へ1段階');
  const p1 = B.basePrice('turnip');
  ok(p1 >= p0, '「売値 −」の側でも ごほうびで ±0 以上 (' + p0 + ' → ' + p1 + ')');
  ok(B.apply('turnip', Object.assign(B.zero(), { size: -1, taste: 1 })), '甘い側へ1段階');
  const p2 = B.basePrice('turnip'), want = Math.round(C.crops.turnip.price * (1 + BC.effects.size.a.price + BC.effects.taste.b.price + 2 * BC.priceBonus));
  ok(p2 === want && p2 > p1, '2ポイントで ごほうび +' + Math.round(2 * BC.priceBonus * 100) + '% (' + p2 + ' = ' + want + ')');
  ok(B.bonusText('turnip') === '改良+10%', '表示: ' + B.bonusText('turnip'));
  ok(MN.subEntries('plant', 24, 5)[0].note.includes(p2 + 'C') && MN.subEntries('plant', 24, 5)[0].note.includes('改良+10%'), 'タネまきのメニューに新しい売値: ' + MN.subEntries('plant', 24, 5)[0].note);
  // 植えた時のごほうびで売れる
  G.ap = 99; A('plant', 23, 4, 'turnip');
  ok(G.tile(23, 4).c.tr.pb === 2, '植えたタネにごほうびが入る');
  G.tile(23, 4).c.days = 1; G.syncCrop(G.tile(23, 4).c); A('harvest', 23, 4);
  const it = G.storage[G.storage.length - 1];
  ok(G.price(it) === p2, '収穫した野菜の売値も ' + G.price(it));
  // 一覧の「軽い」(売値の効果なし)でも上がる
  B.st('corn').xp = 200; const c0 = B.basePrice('corn'); B.apply('corn', Object.assign(B.zero(), { weight: -1 }));
  ok(B.basePrice('corn') === Math.round(C.crops.corn.price * (1 + BC.priceBonus)) && B.basePrice('corn') > c0, '軽いスターコーンも +5% (' + c0 + ' → ' + B.basePrice('corn') + ')');
  console.log('breed price bonus ok:', p0, p1, p2);
}

// ---- 品種合成: サイコロ2つ・出目はシードで決まる・ぞろ目の特典・かけあわせが育って売れる ----
{
  const F = SF.fusion, FC = C.fusion;
  ok(!!F && F.instant, '合成は Node ではすぐ決まる');
  // 確率(36通りを数える)
  for (const r of FC.recipes) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if ((a === b && a > 1) || (a !== b && a + b >= r.target)) n++; ok(Math.abs(F.odds(r) - n / 36) < 1e-9, r.id + ' 成功 ' + Math.round(n / 36 * 100) + '%'); }
  ok(F.odds(F.recipeOf('kabucorn')) > F.odds(F.recipeOf('tomamelon')), 'むずかしいレシピは確率が低い');
  ok(Object.keys(C.crops).filter((k) => C.crops[k].hybrid && !C.crops[k].gold).length === 6 && FC.recipes.every((r) => C.crops[r.id + '_g'] && C.crops[r.id + '_g'].price === Math.round(C.crops[r.id].price * FC.goldMult)), 'かけあわせ6種と黄金の品種');
  // 4種類の組み合わせ6通りがぜんぶレシピにある
  const bs = F.bases(); let pairs = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (F.recipe(bs[i], bs[j]) && F.recipe(bs[j], bs[i]) === F.recipe(bs[i], bs[j])) pairs++;
  ok(bs.length === 4 && pairs === 6, '4種類の組み合わせ6通り');
  // 決定性: 同じシードなら同じ出目の並び
  const seq = (seed) => { G.newRun(seed); return [0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const r = F.preroll(n); return r.a + '' + r.b + (r.bonus || ''); }).join(','); };
  ok(seq(91) === seq(91) && seq(91) !== seq(92), '出目はシードと回数で決まる ' + seq(91));
  // 確率の分布(たくさん振って、計算の確率に近い)
  G.newRun(93); const rk = F.recipeOf('tomacorn'); let win = 0; const N = 3000;
  for (let n = 0; n < N; n++) { const r = F.preroll(n); if (F.success(rk, r.a, r.b)) win++; }
  ok(Math.abs(win / N - F.odds(rk)) < 0.04, 'たくさん振ると成功率が ' + Math.round(F.odds(rk) * 100) + '% に近い (' + Math.round(win / N * 100) + '%)');
  // できない時
  G.newRun(94); G.phase = 'day';
  ok(F.check('turnip', 'turnip') && F.check('turnip', null) && F.check('tomato', 'melon'), 'できない: 同じタネ・1つだけ・タネがない (' + F.check('tomato', 'melon') + ')');
  G.phase = 'night'; ok(F.check('turnip', 'corn'), '夜はできない'); G.phase = 'day';
  const ap0 = G.ap;
  // 失敗(合計が足りない): タネは半分戻る・しなびたタネ・3つで肥料
  F.setForce(1, 2);
  const s0 = Object.assign({}, G.seeds), m0 = G.money, fe0 = G.fert;
  const r1 = F.start('turnip', 'corn');
  ok(r1 && !r1.success && G.seeds.turnip === s0.turnip - 2 + 1 && G.seeds.corn === s0.corn - 2 + 1 && G.money === m0 - F.recipeOf('kabucorn').money && G.duds === 1, '失敗: タネ半分戻る・お金は使う・しなびたタネ (' + G.seeds.turnip + ')');
  ok(G.ap === ap0, '合成は AP 0');
  F.start('turnip', 'corn'); F.start('turnip', 'corn');
  ok(G.duds === 3 && G.fert === fe0 + 1, 'しなびたタネ3つで肥料+1');
  ok(!G.cropKnown('kabucorn') && !MN.subEntries('plant', 24, 5).some((e) => e.id === 'plant' && e.sprite === 'kabucorn'), '見つける前はメニューに出ない');
  // 1-1: ずっこけ。タネは全部戻る
  const s1 = Object.assign({}, G.seeds); F.setForce(1, 1);
  const r2 = F.start('turnip', 'corn');
  ok(r2.doubles && !r2.success && r2.bonus === 'pinzoro' && G.seeds.turnip === s1.turnip && G.seeds.corn === s1.corn && G.duds === 3, '1-1: 失敗だけどタネは全部もどる');
  // ふつうの成功
  F.setForce(3, 4);
  const r3 = F.start('turnip', 'corn');
  ok(r3.success && !r3.doubles && G.seeds.kabucorn === FC.yield && F.found('kabucorn') && r3.first, '合計7 ≥ 5 で成功: カブコーンのタネ +' + FC.yield);
  ok(G.cropKeys().includes('kabucorn') && MN.subEntries('plant', 24, 5).some((e) => e.sprite === 'kabucorn'), '見つけたらタネまきのメニューに出る');
  // ぞろ目(2-2〜5-5): 必ず成功 + 特典。目標 9 のトマメロンでも 2-2 で成功
  G.seeds.tomato = 10; G.seeds.melon = 10; G.money = 9999;
  F.setForce(2, 2);
  const r4 = F.start('tomato', 'melon');
  ok(r4.success && r4.sum < r4.target && (r4.bonus === 'gold' ? G.seeds.tomamelon_g === FC.yield : G.seeds.tomamelon === FC.yield + FC.bonusSeeds), 'ぞろ目 2-2 は合計4でも成功 + 特典 ' + r4.bonus);
  // 6-6: 黄金 + タネ+2
  const g0 = G.seeds.melocorn_g | 0; G.seeds.corn = 10; F.setForce(6, 6);
  const r5 = F.start('corn', 'melon');
  ok(r5.success && r5.bonus === 'jackpot' && G.seeds.melocorn_g === g0 + FC.yield + FC.bonusSeeds && F.found('melocorn') && F.found('melocorn_g'), '6-6 大当たり: 黄金のメロコーン +' + (FC.yield + FC.bonusSeeds));
  // 特典の種類(force なし)がシードで決まる: 2〜5 のぞろ目が両方の特典を出す
  F.setForce(null);
  G.newRun(95); const kinds = new Set(); for (let n = 0; n < 400; n++) { const r = F.preroll(n); if (r.doubles) kinds.add(r.bonus); }
  ok(kinds.has('gold') && kinds.has('seeds') && kinds.has('jackpot') && kinds.has('pinzoro'), 'ぞろ目の特典: ' + [...kinds].join(','));
  // かけあわせが育って売れる・品種改良できる・完熟でタネ
  G.newRun(96); G.phase = 'day'; G.ap = 99; G.money = 999; F.setForce(5, 6);
  F.start('turnip', 'corn'); F.setForce(6, 6); G.seeds.tomato = 5; F.start('turnip', 'tomato'); F.setForce(null);
  ok(G.seeds.kabucorn === FC.yield && G.seeds.tomakabu_g === FC.yield + FC.bonusSeeds, 'カブコーン・黄金のトマカブのタネ');
  A('plant', 23, 4, 'kabucorn'); A('plant', 24, 4, 'tomakabu_g');
  const kc = G.tile(23, 4).c, tg = G.tile(24, 4).c;
  ok(kc && kc.fsm.variant === 'kabucorn' && tg && tg.fsm.variant === 'tomakabu_g', 'かけあわせを植えられる(絵もある)');
  for (let d = 0; d < 3; d++) { G.startNight(); G.skipNight(); G.setSpeed(16); for (let i = 0; i < 3000 && G.phase === 'night'; i++) frame(); if (G.phase === 'reward') G.takeReward(G.rewardChoices[0]); }
  ok(G.tile(23, 4).c && G.tile(23, 4).c.fsm.state === 'ripe' && G.tile(24, 4).c && G.tile(24, 4).c.fsm.state === 'ripe', 'かけあわせが育って完熟 (' + (G.tile(23, 4).c && G.tile(23, 4).c.fsm.state) + ')');
  const sk = G.seeds.kabucorn, xk = SF.breed.st('kabucorn').xp; G.storage = [];
  A('harvest', 23, 4); A('harvest', 24, 4);
  ok(G.seeds.kabucorn === sk + C.harvestSeeds + C.crops.kabucorn.ripeSeeds && SF.breed.st('kabucorn').xp > xk, '完熟でタネが増える・熟練度がたまる');
  const pk = G.price(G.storage.find((i) => i.crop === 'kabucorn')), pg = G.price(G.storage.find((i) => i.crop === 'tomakabu_g'));
  ok(pk === C.crops.kabucorn.price && pg === Math.round(C.crops.tomakabu.price * FC.goldMult), '売値 カブコーン ' + pk + 'C・黄金のトマカブ ' + pg + 'C');
  SF.breed.st('kabucorn').xp = 50; ok(SF.breed.apply('kabucorn', Object.assign(SF.breed.zero(), { size: 1 })) && SF.breed.name('kabucorn') === 'やや大きいカブコーン', 'かけあわせも品種改良できる: ' + SF.breed.name('kabucorn'));
  ok(SF.validate().length === 0, 'SF.validate() 空');
  G.newRun(97); ok(!F.found('kabucorn') && G.seeds.kabucorn === 0 && G.duds === 0, '新しいランで図鑑もリセット');
  console.log('fusion ok');
}

// ---- まとめて収穫(完熟だけ / 育った野菜も全部)・AP 0 ----
{
  G.newRun(101); G.phase = 'day'; G.ap = 99;
  const spots = [[23, 4], [24, 4], [23, 5], [24, 5], [25, 8]];
  for (const [x, y] of spots) A('plant', x, y, 'turnip');
  ok(G.checkBulk(false), '完熟がない時はできない: ' + G.checkBulk(false));
  for (const [x, y] of spots.slice(0, 3)) { G.tile(x, y).c.days = 2; G.syncCrop(G.tile(x, y).c); }
  for (const [x, y] of spots.slice(3)) { G.tile(x, y).c.days = 1; G.syncCrop(G.tile(x, y).c); }
  ok(G.bulkTargets(false).length === 3 && G.bulkTargets(true).length === 5, '完熟3・育った2');
  const ap = G.ap, st = G.storage.length, sd = G.seeds.turnip; let ev = null; G.on((t, d) => { if (t === 'bulkHarvest') ev = d; });
  const out = G.bulkHarvest(false);
  ok(out && out.length === 3 && G.storage.length === st + 3 && G.ap === ap, 'まとめて収穫: 完熟3つ・AP 0');
  ok(G.seeds.turnip === sd + 3 * (C.harvestSeeds + C.crops.turnip.ripeSeeds) && spots.slice(0, 3).every(([x, y]) => !G.tile(x, y).c) && spots.slice(3).every(([x, y]) => G.tile(x, y).c), '完熟だけとって、育ったのは残る');
  ok(ev && ev.list.length === 3 && ev.seeds === 9 && String(G.toastMsg).includes('まとめて収穫'), '演出のイベントとトースト: ' + G.toastMsg);
  ok(G.checkBulk(false) && !G.checkBulk(true), '残りは「育った野菜も全部」で');
  const out2 = G.bulkHarvest(true);
  ok(out2 && out2.length === 2 && !G.crops().length, '育った野菜も全部');
  ok(MN.entriesFor(23, 4) && SF.ui.cmd, 'メニュー');
  A('plant', 23, 4, 'turnip'); G.tile(23, 4).c.days = 2; G.syncCrop(G.tile(23, 4).c);
  const me = MN.entriesFor(23, 4).entries.find((e) => e.id === 'bulk');
  ok(me && !me.err && me.cost.ap === 0, '作物のメニュー(リング)に【まとめて収穫】');
  me.run(); ok(!G.tile(23, 4).c, 'メニューから まとめて収穫');
  G.phase = 'night'; ok(G.checkBulk(true), '夜はできない'); G.phase = 'day';
  console.log('bulk harvest ok');
}

// ---- 見張りはいつも ON(切り替えなし) ----
{
  G.newRun(102); G.phase = 'day'; G.money = 999; G.power = 99; G.makeClone();
  ok(G.guardOn === undefined && !MN.entriesFor(C.house.x, C.house.y).entries.some((e) => e.id === 'guard'), '見張りの切り替えはない');
  G.startNight(); G.diceWait = false;
  ok(G.robots.every((r) => r.fsm.state === 'guard'), '夜はロボ全員が見張る');
  ok(G.robotName(G.robots[0]) === 'ロボ1' && G.robotName(G.robots[1]) === 'ロボ2' && G.robotNo(G.robots[1]) === 2, 'ロボの番号: ロボ1・ロボ2');
}

// ---- 家畜を連続で放す(道具を持ったまま、いなくなるまで / ✕ で飛ばす) ----
{
  G.newRun(103); G.phase = 'day'; G.ap = 99; G.barn.chicken = 3;
  const grass = []; for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) if (G.isPasture(x, y)) grass.push([x, y]);
  const pas = MN.subEntries('pasture', grass[0][0], grass[0][1]).find((e) => e.id === 'rel-chicken');
  pas.run();
  ok(SF.ui.tool === 'pasture' && SF.ui.toolArg === 'chicken' && G.barn.chicken === 2, 'メニューから放すと道具を持ったまま');
  SF.ui.tap(grass[0][0], grass[0][1]); // 同じマス(もういる) → ✕ で飛ばす
  ok(SF.ui.tool === 'pasture' && G.barn.chicken === 2, 'いるマスは ✕(道具はそのまま)');
  SF.ui.tap(23, 4); // 畑(芝生じゃない)
  ok(SF.ui.tool === 'pasture' && G.barn.chicken === 2, '芝生でないマスも ✕');
  SF.ui.tap(grass[1][0], grass[1][1]);
  ok(G.barn.chicken === 1 && G.animalAt(grass[1][0], grass[1][1]) && SF.ui.tool === 'pasture', '続けてクリックで放せる');
  SF.ui.tap(grass[2][0], grass[2][1]);
  ok(G.barn.chicken === 0 && G.animals.length === 3 && !SF.ui.tool, 'いなくなったら道具をしまう (' + G.toastMsg + ')');
  SF.ui.setTool('pasture', 'cow'); ok(SF.ui.tool === 'pasture', 'ウシの道具'); SF.ui.setTool(null);
  console.log('continuous livestock ok');
}
if (SF.errors.length) { console.log('errors', SF.errors.slice(0, 5)); process.exitCode = 1; }
