// Node 上でゲームを数十日まわして JS エラーと流れを確認する
const fs = require('fs'), vm = require('vm');
const root = require('path').join(__dirname, '..') + '/';
const noop = () => {};
const ctxStub = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: (t, k, v) => ((t[k] = v), true) });
function el() { return { style: { setProperty: noop }, classList: { add: noop, remove: noop, toggle: noop }, dataset: {}, append: noop, addEventListener: noop, querySelectorAll: () => [], getContext: () => ctxStub, getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }), innerHTML: '', textContent: '' }; }
const els = {};
const win = { addEventListener: noop, innerWidth: 1280, innerHeight: 800 };
const sb = { window: win, console, Math, JSON, Object, Array, String, Map, Number, Error, setInterval: noop, clearInterval: noop,
  location: { search: process.argv[2] || '' }, URLSearchParams, performance: { now: () => 0 }, requestAnimationFrame: (f) => { sb._raf = f; },
  document: { getElementById: (id) => (els[id] = els[id] || el()), createElement: () => el(), body: el(), documentElement: el(), addEventListener: noop } };
Object.assign(sb, { addEventListener: noop, innerWidth: 1280, innerHeight: 800 }); vm.createContext(sb); sb.window = sb;
for (const f of ['src/core.js', 'data/sprites.js', 'data/states.js', 'src/game-config.js', 'src/game.js', 'src/audio.js', 'src/fx.js', 'src/menu.js', 'src/game-ui.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), sb, { filename: f });
const SF = sb.SF, G = SF.game, C = SF.CFG;
console.log('validate:', SF.validate().length, SF.validate().slice(0, 5));
let t = 0; const frame = () => { t += 16.7; sb._raf(t); };
G.newRun();
const A = G.act;
A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('build', 23, 8, 'sprinkler');
console.log('day1 money', G.money, 'ap', G.ap, 'toast', G.toastMsg);
const log = [];
for (let n = 0; n < 200000 && G.phase !== 'over'; n++) {
  if (G.phase === 'day') { if (process.argv[3] === 'rich') { G.money += 150; G.ap += 6; G.power = Math.max(G.power, 25); }
    if (G.day > 30) break;
    for (const c of G.crops()) if (c.fsm.state === 'grown' || c.fsm.state === 'ripe') A('harvest', c.x, c.y);
    const spots = [[17, 4], [13, 2], [7, 6], [5, 8], [23, 8], [26, 8], [21, 8], [21, 9], [23, 11], [21, 6], [20, 9], [18, 5], [15, 6], [18, 9], [13, 9], [15, 11]];
    for (const [x, y] of spots) { if (G.ap < 2 || G.money < 50) break; if (!G.check('build', x, y, 'sprinkler')) A('build', x, y, x === 18 && y === 5 ? 'pole' : 'sprinkler'); }
    const farm = C.startPlain.concat([[23,6],[24,6],[25,5],[25,4],[24,3],[23,3]]);
    for (const [x, y] of farm) { const tl = G.tile(x, y); if (tl.soil === 0 && G.ap > 3 && !tl.b) A('till', x, y); if (!tl.c && tl.soil && G.water > G.crops().length) { const k = G.seeds.corn > 0 && G.day % 2 ? 'corn' : 'turnip'; if (G.seeds[k] > 0) A('plant', x, y, k); } }
    if (G.money >= 60 && G.count('battery') < 2) for (const [x, y] of [[21, 4], [20, 4]]) if (!G.check('build', x, y, 'battery')) { A('build', x, y, 'battery'); break; }
    if (G.storage.length >= 3 && !G.checkRocket()) G.launch('near');
    if (G.money >= 100 && G.count('refinery') === 0) A('build', 20, 5, 'refinery');
    if (G.fuel < 3 && G.storage.length) G.refine();
    if (G.day === 4 && G.money >= 100 && G.power >= 10) G.makeClone();
    log.push(`D${G.day} hp${G.houseHp} $${G.money} pw${Math.floor(G.power)}/${G.powerCap()} w${G.water} ap${G.ap}/${G.apMax} rob${G.robots.length} crops${G.crops().length} st${G.storage.length} fuel${G.fuel} kills${G.kills} sales${G.totalSales} traps${G.buildings().filter(b=>b.fsm&&b.fsm.entityId==='trap').length} wave${C.wave(G.day).length}`);
    G.startNight(); G.speed = 4;
  } else if (G.phase === 'reward') { log.push('REWARD ' + G.rewardChoices.map((r) => r.name).join(' / ')); G.takeReward(G.rewardChoices[0]); }
  const hp0 = G.houseHp, en0 = G.enemies.map(e=>e);
  frame();
  if (G.houseHp < hp0) { const gone = en0.filter(e=>e.gone); log.push('  house hit by ' + gone.map(e=>e.kind+'('+e.mode+')').join(',')); }
}
console.log(log.join('\n'));
console.log('end phase', G.phase, G.result, 'errors', SF.errors);
