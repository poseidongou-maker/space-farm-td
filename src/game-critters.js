// 床のワナ(1マス矢印・Uターン矢印・トリモチ)と、宇宙ニワトリ・宇宙ウシの家畜化・家畜(芝生・卵・牛乳)。
// game.js の後に読み込む。game.js からは G.floorStep(敵の1ステップ)・G.tryTame(倒した時)・G.critterTick(毎ステップ)を呼ぶ。
// 数値は game-config.js の buildings.arrow / uturn / mochi、floor、enemies.chicken / cow、livestock。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, F = C.floor, L = C.livestock;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];      // 0 上 / 1 右 / 2 下 / 3 左(時計回り)
  const DN = ['n', 'e', 's', 'w'];
  G.DIR_NAMES = ['上', '右', '下', '左'];
  G.DIR_ARROWS = ['↑', '→', '↓', '←'];
  const live = (e) => e.hp > 0 && e.fsm.state !== 'die' && e.fsm.state !== 'dead';
  const isFloor = (b) => !!(b && C.buildings[b.type] && C.buildings[b.type].kind === 'floor');
  G.isFloor = isFloor;
  const panX = (x) => ({ pan: Math.max(-1, Math.min(1, (x / C.COLS) * 2 - 1)) * 0.6 });
  const slowTalk = () => G.speed < 8;   // 速い夜は文字を出しすぎない

  // =====================================================================
  // 芝生(緑のマス)。荒れ地のうち、決まった模様のかたまりと池のまわり。耕すと消える。家畜はここに放せる
  // (地面の描画 game-ui.js もこれを使う。池のマスも「つながる相手」として true)
  // =====================================================================
  const grassSpot = (x, y) => Math.sin(x * 0.83 + 1.7) * Math.cos(y * 0.97 - 0.6) + 0.55 * Math.sin((x - y) * 0.41 + 2.2) + 0.35 * Math.cos(x * 0.29 + y * 0.53);
  const isWater = (x, y) => { const t = G.tile(x, y); return !!t && t.type === 'water'; };
  G.isGrass = function (x, y) {
    const t = G.tile(x, y); if (!t) return false;
    if (t.type === 'water') return true;
    if (t.type !== 'soil' || t.soil > 0) return false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (isWater(x + i, y + j)) return true;
    if (!(grassSpot(x, y) > 0.95)) return false;
    // ひとつだけぽつんと離れたマスは草にしない(かたまりだけ)
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => { const u = G.tile(x + i, y + j); return u && u.type === 'soil' && u.soil === 0 && grassSpot(x + i, y + j) > 0.95; });
  };
  // 家畜を放せる芝生のマス(池そのものはだめ)
  G.isPasture = (x, y) => { const t = G.tile(x, y); return !!t && t.type === 'soil' && t.soil === 0 && G.isGrass(x, y); };

  // =====================================================================
  // 道の向き: 道のマスごとに「何本目の区間か」と「敵が進む向き」(曲がり角は入ってくる区間)
  // =====================================================================
  let road = null, roadOf = null;
  function roadMap() {
    if (road && roadOf === G.pathPts) return road;
    road = new Map(); roadOf = G.pathPts;
    for (let s = 0; s < C.path.length - 1; s++) {
      let [x0, y0] = C.path[s]; const [x1, y1] = C.path[s + 1];
      const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0), d = DIRS.findIndex(([a, b]) => a === dx && b === dy);
      while (true) {
        const k = x0 + ',' + y0;
        if (!road.has(k)) road.set(k, { seg: s, dir: d });
        if (x0 === x1 && y0 === y1) break; x0 += dx; y0 += dy;
      }
    }
    return road;
  }
  G.roadAt = (x, y) => roadMap().get(x + ',' + y) || null;
  // 置いた時の矢印の向き: 敵の進む向きの反対(=押し戻す向き)
  G.autoDir = function (x, y) { const r = G.roadAt(x, y); return r ? (r.dir + 2) % 4 : 3; };

  // =====================================================================
  // 床のワナ(道の上のパネル)
  // =====================================================================
  G.floorVariant = (b) => (b.type === 'arrow' ? 'arrow_' + DN[b.dir || 0] : b.type);
  // 置く時のチェック(G.check('build') から)。道の上だけ
  G.floorCheck = function (t, type) {
    const d = C.buildings[type];
    if (!t) return '盤面の外だメモ。';
    if (t.type !== 'path') return d.name + 'は【道】(敵の通り道)の上に置く床のワナだメモ。';
    if (t.b) return 'そこには' + C.buildings[t.b.type].name + 'があるメモ。';
    if (G.money < d.cost) return 'お金が足りないメモ(' + d.cost + 'C 必要)。';
    return null;
  };
  // 建てた時の準備(G.act('build') / G.placeBuilding から)
  G.initFloor = function (b) {
    const d = C.buildings[b.type];
    b.dir = b.type === 'arrow' ? (b.dir != null ? b.dir : G.autoDir(b.x, b.y)) : null;
    b.uses = 0; b.charges = d.charges || 0;
    b.fsm = new SF.Fsm('floor', G.floorVariant(b));
    watchSpend(b);
    return b;
  };
  function watchSpend(b) {
    // トリモチ: 発動のアニメが終わって、もう回数がなければ「使い切った」
    b.fsm.onChange((p, n) => { if (n === 'armed' && b.type === 'mochi' && b.charges <= 0) b.fsm.send('spend'); });
  }
  G.floorMsg = function (b) {
    if (b.type === 'arrow') return '1マス矢印を置いたメモ(' + G.DIR_ARROWS[b.dir] + ')。のった敵を矢印の向きへ1マス押し戻すメモ。向きはクリック →【向きを変える】。';
    if (b.type === 'uturn') return 'Uターン矢印を置いたメモ。のった敵は回れ右して、前の曲がり角まで戻るメモ。';
    return 'トリモチを置いたメモ。のった敵がくっついてジタバタ(' + C.buildings.mochi.time + '秒)。一晩' + C.buildings.mochi.charges + '回まで、朝に張り直すメモ。';
  };
  // 矢印の向きを変える(昼・AP なし)
  G.checkTurn = function (x, y, dir) {
    if (G.phase !== 'day') return '向きを変えるのは昼だけだメモ。';
    const t = G.tile(x, y);
    if (!t || !t.b || t.b.type !== 'arrow') return '向きを変えられるのは1マス矢印だけだメモ。';
    if (t.b.dir === dir) return 'もう' + G.DIR_NAMES[dir] + '向きだメモ。';
    return null;
  };
  G.turnFloor = function (x, y, dir) {
    const e = G.checkTurn(x, y, dir); if (e) { G.toast(e, 'err'); return false; }
    const b = G.tile(x, y).b, st = b.fsm.state;
    b.dir = ((dir % 4) + 4) % 4;
    b.fsm = new SF.Fsm('floor', G.floorVariant(b)); if (st === 'spent') b.fsm.force('spent');
    watchSpend(b);
    const nx = x + DIRS[b.dir][0], ny = y + DIRS[b.dir][1], nt = G.tile(nx, ny);
    G.sfx('ui_select');
    G.emit('floorTurn', { b });
    if (!nt || nt.type !== 'path') G.toast('向きを' + G.DIR_ARROWS[b.dir] + 'にしたメモ。…でもその先は道じゃないから、押し戻せないメモ!', 'warn');
    else if (G.roadAt(x, y) && b.dir === G.roadAt(x, y).dir) G.toast('向きを' + G.DIR_ARROWS[b.dir] + 'にしたメモ。…それだと敵を母屋の方へ押しちゃうメモ!', 'warn');
    else G.toast('向きを' + G.DIR_ARROWS[b.dir] + 'にしたメモ。');
    return true;
  };
  // レーダーチャートの評価値(床のワナ。攻撃はしないので「足止め」が中心)
  G.floorRadar = function (type) {
    const r = C.buildings[type].radar || {};
    return { dmg: 0, rate: 0, range: 0, area: r.area || 0, slow: r.slow || 0, air: 0, pierce: 0, power: 5 };
  };

  // 道のマス (x, y) に押された敵の次の行き先(G.waypoints の番号)
  const wpAfter = (x, y) => { const r = G.roadAt(x, y); return r ? r.seg + 2 : null; };
  function fire(b) { if (b.fsm.state === 'fire') b.fsm.force('armed'); b.fsm.send('fire'); b.uses = (b.uses || 0) + 1; }
  // 「動かすワナ」(矢印・Uターン)が効かない時のひとこと
  // この敵をこのパネルで動かした(e.moved は「どれかで動かされた」印。e.movedBy = 動かしたパネルの集合)
  function markMoved(e, b) { e.moved = true; (e.movedBy || (e.movedBy = new Set())).add(b); }
  function shrug(e, text) { if (e.shrug === text) return; e.shrug = text; if (slowTalk()) G.floatText(text, e.x, e.y - 1.1, '#c0c0d0'); }
  function trigger(e, b) {
    const d = C.buildings[b.type], boss = F.noMove.includes(e.kind);
    if (d.effect === 'stick') {
      if (e.stickCd > 0 || b.charges <= 0 || !e.fsm.can('stick')) return false;
      e.stuckT = d.time * (e.d.boss ? d.bossMult : 1); e.eatT = 0;
      e.x = b.x + 0.5 + (e.x - b.x - 0.5) * 0.4; e.y = b.y + 0.5 + (e.y - b.y - 0.5) * 0.4;
      e.fsm.send('stick'); b.charges--; fire(b); e.sticks = (e.sticks || 0) + 1;
      if (slowTalk() || e.d.boss) G.floatText(e.d.boss ? 'ぺたっ…(すぐちぎる)' : 'ぺたっ!', e.x, e.y - 1.1, '#fff4f0', true);
      G.sfx('enemy_hit', Object.assign({ volume: 0.5, pitch: 0.6 }, panX(e.x)));
      G.emit('floorStick', { e, b });
      G.explain('mochi', 'トリモチにくっついたメモ!ジタバタしている' + d.time + '秒のあいだは動けないから、ワナのいい的メモ。一晩' + d.charges + '回まで(朝に自動で張り直す)。同じ敵は' + d.recatch + '秒あけないとくっつかないメモ。');
      return true;
    }
    // ここから「動かすワナ」(1マス矢印・Uターン矢印): 1つのパネルは同じ敵に一晩に1回だけ(パネルが複数あれば、それぞれ1回ずつ)。
    // パネルの数は有限なので、矢印どうしで押し合っても必ず終わる(1体が動かされる回数 ≦ 動かすワナの数)
    if (e.mode !== 'path') return false;
    if (boss) { shrug(e, 'びくともしない!'); G.explain('floorBoss', '女王イナゴは重すぎて、矢印のバネがへこむだけメモ…。トリモチなら少しだけ止まるメモ。'); return false; }
    if (e.movedBy && e.movedBy.has(b)) { shrug(e, 'もう効かない'); G.explain('floorOnce', '矢印のパネル1つで動かせるのは、同じ敵には一晩に1回だけメモ(そうしないと母屋まで来られなくなっちゃう)。べつのパネルなら、もう1回効くメモ!'); return false; }
    if (d.effect === 'push') {
      const [dx, dy] = DIRS[b.dir || 0], nx = b.x + dx, ny = b.y + dy, nt = G.tile(nx, ny);
      if (!nt || nt.type !== 'path') { shrug(e, '?'); return false; }
      markMoved(e, b); e.pushes = (e.pushes || 0) + 1;
      e.push = { fx: e.x, fy: e.y, tx: nx + 0.5, ty: ny + 0.5 + (e.y - b.y - 0.5) * 0.5, t: 0, dur: F.pushTime, wp: wpAfter(nx, ny) || e.wp };
      fire(b);
      G.floatText('ボヨーン!', e.x, e.y - 1.2, '#ffe070', true);
      G.sfx('enemy_hit', Object.assign({ volume: 0.7, pitch: 1.6 }, panX(e.x)));
      G.emit('floorPush', { e, b });
      G.explain('arrow', '1マス矢印で押し戻したメモ!ボヨーン!動かすワナ(矢印・Uターン)は、パネル1つにつき同じ敵に一晩1回だけ効くメモ。');
      return true;
    }
    if (d.effect === 'uturn') {
      // 来た道を前の曲がり角(G.waypoints)まで戻る。今その角にいるなら、もう1つ前の角まで
      let w = Math.max(0, e.wp - 1);
      if (w > 0 && dist(e.x, e.y, G.waypoints[w][0], G.waypoints[w][1]) < 0.6) w--;
      markMoved(e, b); e.turns = (e.turns || 0) + 1;
      e.mode = 'uturn'; e.uturnWp = w; e.uturnFrom = [e.x, e.y];
      fire(b);
      G.floatText('くるっ!回れ右!', e.x, e.y - 1.2, '#ffb060', true);
      G.sfx('enemy_hit', Object.assign({ volume: 0.6, pitch: 1.3 }, panX(e.x)));
      G.emit('floorUturn', { e, b });
      G.explain('uturn', 'Uターン矢印で回れ右メモ!敵は前の曲がり角まで戻ってから、また母屋へ向かうメモ。その間もワナが撃てるメモ!');
      return true;
    }
    return false;
  }
  function moveTo(e, tx, ty, sp) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d <= sp) { e.x = tx; e.y = ty; return true; }
    e.x += (dx / d) * sp; e.y += (dy / d) * sp; if (Math.abs(dx) > 0.01) e.flip = dx < 0; return false;
  }
  // 敵の1ステップ(game.js の updateEnemy から。ひっくり返りの後)。true なら、この敵の今のステップはここで終わり
  G.floorStep = function (e, dt) {
    if (e.stickCd > 0) e.stickCd -= dt;
    if (e.stuckT > 0) { // トリモチでジタバタ
      e.stuckT -= dt;
      if (e.stuckT <= 0) { e.stuckT = 0; e.stickCd = C.buildings.mochi.recatch; if (e.fsm.state === 'stuck') e.fsm.send('unstick'); G.emit('floorFree', { e }); }
      return true;
    }
    if (e.push) { // ボヨーン(はねながら押し戻される)
      const p = e.push; p.t += dt;
      const k = Math.min(1, p.t / p.dur), q = 1 - Math.pow(1 - k, 2);
      e.x = p.fx + (p.tx - p.fx) * q; e.y = p.fy + (p.ty - p.fy) * q; e.pushZ = Math.sin(Math.PI * k) * 0.8;
      if (k >= 1) { e.push = null; e.pushZ = 0; e.wp = p.wp; e.mode = 'path'; }
      return true;
    }
    if (e.fsm.state !== 'walk' || e.d.fly) return false;
    if (e.mode === 'uturn') { // 回れ右して、前の曲がり角まで戻る
      let sp = e.d.speed * dt; if (e.slowT > 0) sp *= 1 - e.slow;
      const w = G.waypoints[e.uturnWp];
      if (moveTo(e, w[0], w[1], sp)) { e.mode = 'path'; e.wp = e.uturnWp + 1; if (slowTalk()) G.floatText('はっ!', e.x, e.y - 1.1, '#ffd0a0'); G.emit('floorTurnBack', { e }); }
      return true;
    }
    if (e.mode === 'eating' || e.mode === 'house' || e.mode === 'chew') return false;
    // パネルにのった?(マスの中心のそば)
    const tx = Math.floor(e.x), ty = Math.floor(e.y), t = G.tile(tx, ty), b = t && t.b;
    if (!isFloor(b) || b.pending || dist(e.x, e.y, tx + 0.5, ty + 0.5) > F.trigger) { e.onFloor = null; return false; }
    if (e.onFloor === b) return false;     // 同じパネルの上にいる間は1回だけ
    e.onFloor = b;
    return trigger(e, b);
  };

  // =====================================================================
  // 家畜化(宇宙ニワトリ・宇宙ウシを倒した時、確率で家畜になる)
  // =====================================================================
  G.tameChance = (kind) => { const p = C.enemies[kind] && C.enemies[kind].tame; return p ? Math.min(L.tameMax, p * (G.tameMult || 1)) : 0; };
  // game.js の hurtEnemy から(HP 0 になった時)。家畜になったら true(倒れるアニメのかわりに、ハートを出して小屋へ)
  G.tryTame = function (e) {
    const p = G.tameChance(e.kind); if (!p) return false;
    if (!(G.rand() < p)) return false;
    e.tamed = true; e.gone = true;
    G.barn[e.kind] = (G.barn[e.kind] || 0) + 1; G.tamedTotal = (G.tamedTotal || 0) + 1;
    const nm = L.kinds[e.kind].name;
    G.floatText(nm + 'が家畜になった!', e.x, e.y - 1.4, '#ffa0d0', true);
    G.sfx('reward_pick', Object.assign({ volume: 0.6 }, panX(e.x)));
    G.emit('tame', { e, kind: e.kind });
    if (!G.explain('tame', 'やったメモ!' + C.enemies[e.kind].name + 'がなついて【家畜】になったメモ(運しだい。サイコロのぞろ目「家畜の勘」でチャンス2倍)。昼に【緑の芝生】のマスをクリック →【家畜を放す】で、毎朝 卵・牛乳をくれるメモ!')) {
      if (G.phase === 'night' && !G.told['tame_' + e.kind]) G.explain('tame_' + e.kind, C.enemies[e.kind].name + 'も家畜になったメモ!' + nm + 'は毎朝' + C.livestock.goods[L.kinds[e.kind].good].name + 'をくれるメモ。');
    }
    return true;
  };

  // =====================================================================
  // 家畜(芝生に放す・毎朝 卵/牛乳)
  // =====================================================================
  function resetFarm() { G.barn = { chicken: 0, cow: 0 }; G.animals = []; G.goods = { egg: 0, milk: 0 }; G.tamedTotal = 0; G.tameMult = 1; G.produced = { egg: 0, milk: 0 }; }
  resetFarm();
  G.animalAt = (x, y) => { const t = G.tile(x, y); return (t && t.a) || null; };
  G.animalCount = (kind) => (G.barn[kind] || 0) + G.animals.filter((a) => a.kind === kind).length;
  G.checkRelease = function (x, y, kind) {
    if (G.phase !== 'day') return '家畜を放すのは昼だけだメモ。';
    const t = G.tile(x, y);
    if (!t) return '盤面の外だメモ。';
    if (!L.kinds[kind]) return '家畜を選ぶメモ。';
    if (!(G.barn[kind] > 0)) return '小屋に' + L.kinds[kind].name + 'がいないメモ。夜に' + C.enemies[kind].name + 'を倒すと、運がよければ家畜になるメモ。';
    if (!G.isPasture(x, y)) return '家畜は【緑の芝生】のマスにだけ放せるメモ。';
    if (t.a) return 'そこにはもう' + L.kinds[t.a.kind].name + 'がいるメモ。';
    if (t.b) return 'そこには' + C.buildings[t.b.type].name + 'があるメモ。';
    if (t.c) return 'そこには作物が植わっているメモ。';
    const ap = G.apCost(x, y);
    if (G.ap < ap) return ap > 1 ? 'APが足りないメモ(ロボの範囲の外なので' + ap + 'AP必要)。' : 'APが足りないメモ。';
    return null;
  };
  function newAnimal(kind, x, y) {
    const a = { kind, x, y, ax: x + 0.5, ay: y + 0.55, fsm: new SF.Fsm('livestock', kind), flip: Math.random() < 0.5, t: 1 + Math.random() * 2, mv: null };
    return a;
  }
  G.releaseAnimal = function (x, y, kind) {
    const err = G.checkRelease(x, y, kind); if (err) { G.toast(err, 'err'); return false; }
    const t = G.tile(x, y), ap = G.apCost(x, y);
    G.ap -= ap; G.barn[kind]--;
    const a = newAnimal(kind, x, y); t.a = a; G.animals.push(a); a.fsm.send('happy');
    const job = { tool: 'pasture', sfx: 'plant', kind, heavy: ap > 1 };
    const r = G.sendRobot(x, y, job);
    if (ap > 1) { G.heavy = { seq: ((G.heavy && G.heavy.seq) || 0) + 1, ap, left: G.ap, x, y }; G.emit('heavy', { robot: r, x, y, ap }); }
    const gd = L.goods[L.kinds[kind].good];
    G.toast(L.kinds[kind].name + 'を芝生に放したメモ。毎朝' + gd.name + 'を1つくれるメモ(ロケットで' + gd.price + 'C)。');
    G.emit('release', { a, x, y });
    G.explain('pasture', '芝生の家畜は毎朝【卵】【牛乳】をくれるメモ。倉庫の野菜と一緒に【ロケット出荷】で売れるメモ(卵' + L.goods.egg.price + 'C・牛乳' + L.goods.milk.price + 'C)。小屋にもどすのはただ(AP 0)メモ。');
    return true;
  };
  G.checkStable = function (x, y) {
    if (G.phase !== 'day') return '昼だけだメモ。';
    return G.animalAt(x, y) ? null : 'そこには家畜がいないメモ。';
  };
  // 小屋にもどす(AP なし)。べつの芝生へ移したい時に
  G.stableAnimal = function (x, y) {
    const err = G.checkStable(x, y); if (err) { G.toast(err, 'err'); return false; }
    const t = G.tile(x, y), a = t.a;
    t.a = null; G.animals.splice(G.animals.indexOf(a), 1); G.barn[a.kind]++;
    G.sfx('ui_select');
    G.toast(L.kinds[a.kind].name + 'を小屋にもどしたメモ。');
    G.emit('stable', { a, x, y });
    return true;
  };
  // 卵・牛乳(ロケットで売る)
  G.goodsCount = () => (G.goods.egg || 0) + (G.goods.milk || 0);
  G.goodsPrice = (k) => Math.round(L.goods[k].price * (1 + G.relics.price));
  G.goodsValue = () => Object.keys(L.goods).reduce((a, k) => a + (G.goods[k] || 0) * G.goodsPrice(k), 0);
  // ロケットに積む(G.launch から)。積んだ分を返す
  G.loadGoods = function () { const g = Object.assign({}, G.goods); for (const k of Object.keys(G.goods)) G.goods[k] = 0; return g; };
  // ロケットが帰ってきた時の売上(G.startDay から)
  G.goodsSale = function (rk) {
    const g = rk.goods; rk.goods = null; if (!g) return 0;
    return Object.keys(g).reduce((a, k) => a + Math.round((g[k] || 0) * G.goodsPrice(k) * rk.market.mult), 0);
  };
  G.goodsText = (g) => Object.keys(L.goods).filter((k) => (g || G.goods)[k] > 0).map((k) => L.goods[k].name + '×' + (g || G.goods)[k]).join('、');

  // 毎ステップ(game.js の G.step から): 家畜がのんびり動く(見た目だけ。乱数はゲームの判定に使わない Math.random)
  G.critterTick = function (dt) {
    const night = G.phase === 'night' || G.phase === 'reward';
    for (const a of G.animals) {
      G.tickFsm(a.fsm, dt);
      const s = a.fsm.state;
      if (night) { if (s !== 'sleep') { a.mv = null; if (s !== 'idle') a.fsm.force('idle'); a.fsm.send('sleep'); } continue; }
      if (s === 'sleep') { a.fsm.send('wake'); continue; }
      if (s === 'stroll' && a.mv) {
        const m = a.mv, d = dist(a.ax, a.ay, m.x, m.y), sp = (a.kind === 'chicken' ? 0.9 : 0.45) * dt;
        if (d <= sp) { a.ax = m.x; a.ay = m.y; a.mv = null; a.fsm.send('arrive'); a.t = 1 + Math.random() * 3; }
        else { a.ax += ((m.x - a.ax) / d) * sp; a.ay += ((m.y - a.ay) / d) * sp; }
        continue;
      }
      if (s === 'graze') { a.t -= dt; if (a.t <= 0) { a.fsm.send('done'); a.t = 1 + Math.random() * 2; } continue; }
      if (s !== 'idle') continue;
      a.t -= dt;
      if (a.t > 0) continue;
      const r = Math.random();
      if (r < 0.45) { a.fsm.send('graze'); a.t = 1.5 + Math.random() * 2.5; }
      else {
        const m = { x: a.x + 0.22 + Math.random() * 0.56, y: a.y + 0.4 + Math.random() * 0.4 };
        if (Math.abs(m.x - a.ax) > 0.05) a.flip = m.x < a.ax;
        a.mv = m; a.fsm.send('stroll');
      }
    }
  };

  // ---- 朝・夜 ----
  G.on(function (type, d) {
    if (type === 'morning') {
      G.tameMult = 1;
      if (d.first) { resetFarm(); return; }
      // トリモチを張り直す
      for (const b of G.buildings()) if (b.type === 'mochi') { b.charges = C.buildings.mochi.charges; if (b.fsm.state === 'spent') b.fsm.send('reset'); }
      // 家畜が卵・牛乳を作る
      const got = { egg: 0, milk: 0 };
      for (const a of G.animals) {
        const g = L.kinds[a.kind].good; got[g]++; G.goods[g]++; G.produced[g] = (G.produced[g] || 0) + 1;
        a.mv = null; if (a.fsm.state === 'sleep') a.fsm.send('wake'); if (a.fsm.state !== 'idle') a.fsm.force('idle'); a.fsm.send('lay');
        G.emit('produce', { a, good: g });
      }
      if (got.egg + got.milk) {
        const txt = Object.keys(got).filter((k) => got[k]).map((k) => L.goods[k].name + got[k]).join('・');
        G.guide.queue.unshift('家畜が' + txt + 'をくれたメモ!【ロケット出荷】で野菜と一緒に売れるメモ(今 ' + G.goodsText() + ')。');
        G.explain('goods', '卵は' + L.goods.egg.price + 'C、牛乳は' + L.goods.milk.price + 'C。ロケットに積むと、野菜とは別の冷蔵コンテナで運ぶから、積める数は減らないメモ!');
      }
      if (C.wave(G.day).includes('chicken')) G.explain('chicken', '今夜から【宇宙ニワトリ】が来るメモ。すばしこくて作物をつつくけど、倒すとたまに(' + Math.round(C.enemies.chicken.tame * 100) + '%)なついて家畜になるメモ!家畜は芝生で毎朝【卵】をくれるメモ。');
      if (C.wave(G.day).includes('cow')) G.explain('cow', '今夜から【宇宙ウシ】が来るメモ。のっそり母屋へ向かう力持ち。倒すとたまに(' + Math.round(C.enemies.cow.tame * 100) + '%)家畜になって、毎朝【牛乳】をくれるメモ!');
      if (G.day === 3) G.explain('floorTraps', 'ヒント: 道の上には【床のワナ】が置けるメモ。【1マス矢印】で押し戻し、【Uターン矢印】で回れ右、【トリモチ】でジタバタ足止め!道のマスをクリック →【建設】メモ。');
    }
  });
})();
