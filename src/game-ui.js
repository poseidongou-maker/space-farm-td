// 描画・入力・HUD・ツールバー・ダイアログ・デバッグ・自動テスト。
// 右クリックメニュー/情報カード/レーダーは game-menu.js、粒子や空の色は game-fx.js。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, FX = SF.fx, MN = SF.menu;
  const T = C.TILE;
  const $ = (id) => document.getElementById(id);
  // 盤面は 480x270 の小さいキャンバス(low)に描き、毎フレーム #cv へ整数倍で拡大して写す。
  // #cv の表示サイズ(CSS)は小数倍でもよい: 整数倍の絵をなめらかに縮めるので、ドットの太さがそろい継ぎ目も出ない。
  const cv = $('cv'), vctx = cv.getContext('2d');
  const low = document.createElement('canvas'); low.width = C.W; low.height = C.H;
  const ctx = low.getContext('2d');
  const ui = $('ui'), uctx = ui.getContext('2d');
  const top = $('top'), tctx = top.getContext('2d');
  const Q = new URLSearchParams(location.search);
  let S = 2;                       // 拡大率(CSS px / ゲームの1ドット。小数もある)
  let dpr = 1, K = 2;              // 画面の devicePixelRatio、#cv の整数倍率
  let tool = null, toolArg = null; // 選択中の道具
  let hover = null;                // マウス下のマス
  let mouse = null;                // マウスの画面座標
  let preview = null;              // メニューから「置いたらどうなるか」を見せる { build, x, y } / { water } / { power }
  let nightHover = false;          // 「夜にする」にマウスが乗っている
  let showFsm = Q.has('debug') || Q.has('labels');
  let clock = 0;
  const errors = (SF.errors = []);
  window.addEventListener('error', (e) => { errors.push(String(e.message)); });
  const sfx = (n, o) => G.sfx(n, o);

  // ---------- タッチの画面(スマホ・タブレット) ----------
  // touchMode: 指で遊ぶ(キーの札を消す・✕ボタン・文言をタップ向けに)。指が画面に触れたら自動でオンになる。?touch=1 / ?touch=0 で強制。
  // mob: 横長の小さい画面のレイアウト(盤面を最大に、道具は左の列・コマンドは右の列)。タッチで短辺 700px 以下、または ?mobile=1。
  const TQ = Q.get('touch'), MQ = Q.get('mobile');
  let touchMode = TQ === '1' || MQ === '1' || (TQ !== '0' && !!(window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches));
  let lastTouchT = -1e9, mob = false;
  const html = document.documentElement;
  // マウス向けの文言 → タップ向け(画面に出す時に置きかえる)
  const TOUCH_WORDS = [
    [/Esc\s*\/\s*右クリックで(解除|やめる)/g, '✕ボタンで$1'], [/Esc\s*で解除/g, '✕ボタンで解除'], [/Esc\s*\/\s*右クリック/g, '✕ボタン'],
    [/クリック\s*\/\s*スペースで/g, 'タップで'], [/ダブルクリック/g, 'ダブルタップ'], [/[左右]クリック/g, 'タップ'], [/クリック/g, 'タップ'],
    [/建物にマウスを乗せると性能/g, '建物を長押しすると性能'], [/にマウスを乗せると/g, 'をタップすると'], [/にマウスを乗せて/g, 'をタップして'], [/にマウスを乗せる/g, 'をタップする'], [/マウスを乗せると/g, 'タップすると'], [/マウスを乗せて/g, 'タップして'], [/マウスを乗せる/g, 'タップする'],
    [/\s*M\s*で音。/g, ''],
    [/\s*[((]H\s*キー[))]/g, ''], [/\s*[((]H\s*キー\s*\/\s*/g, '('],
  ];
  function touchText(s) { if (!s || !/クリック|マウス|Esc|M で音|H\s*キー/.test(s)) return s; for (const [a, b] of TOUCH_WORDS) s = s.replace(a, b); return s; }
  // 画面のどこに出た文字も置きかえる(メニュー・情報カード・ヘルプ・チュートリアル・サイコロ)。タッチの時だけ
  let wordObs = null;
  function fixText(node) {
    if (node.nodeType === 3) { const v = node.nodeValue, w = touchText(v); if (w !== v) node.nodeValue = w; return; }
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) { const v = n.nodeValue, w = touchText(v); if (w !== v) n.nodeValue = w; }
  }
  function watchWords() {
    if (wordObs || !window.MutationObserver) return;
    fixText(document.body);
    wordObs = new MutationObserver((list) => { for (const m of list) { if (m.type === 'characterData') fixText(m.target); else m.addedNodes.forEach(fixText); } });
    wordObs.observe(document.body, { subtree: true, childList: true, characterData: true });
  }
  // ボタンの「マウスを乗せた時」: マウスでは今までどおり、タッチでは長押しで(タップのあとの互換 mouseenter では出さない)
  function hov(el, enter, leave) {
    el._lpEnter = enter; el._lpLeave = leave;
    el.onmouseenter = (e) => { if (!fromTouchT()) enter(e); };
    el.onmouseleave = (e) => { if (!fromTouchT()) leave(e); };
  }
  const fromTouchT = () => performance.now() - lastTouchT < 700;
  function setTouch(on) {
    if (touchMode === on && html.classList.contains('touch') === on) return;
    touchMode = on; html.classList.toggle('touch', on);
    if (on) watchWords();
    lastBar = ''; resize();
  }

  // ---------- 座標 ----------
  const px = (x) => Math.round(x * T);
  const py = (y) => Math.round(C.TOP + y * T + 7);

  // ---------- スプライトが無いときの代わりの絵 ----------
  const FB = {
    robot: '#e09a3c', clone: '#c8b04a', guide: '#80f0ff', turnip: '#efe6ff', corn: '#f0d040', tomato: '#ff5060', melon: '#80ffd0',
    bug: '#7cd04a', beetle: '#5a6aa8', crow: '#463a66', queen: '#c0ff40', sprinkler: '#4aa0ff', scarecrow: '#ffb040', tractor: '#d04a3a',
    rocket: '#e0e0f0', solar: '#3060c0', battery: '#50d080', filter: '#60c0e0', refinery: '#a07050', cloner: '#c070e0', house: '#d08860',
    generator: '#806040', pole: '#a0a0a0', pipe: '#5a8ab8',
  };
  function fallback(variant, state, t, x, y, flip) {
    let col = FB[variant] || '#f0f', w = 10, h = 11, dy = 0, alpha = 1;
    if (variant === 'house') { w = 28; h = 22; }
    if (variant === 'queen') { w = 22; h = 16; }
    if (variant === 'rocket') { w = 8; h = 26; }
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
    if (SF.getAnim(ref)) { SF.drawSprite(ctx, ref, clock, x + 8, y + 16); return; }
    ctx.fillStyle = TILE_FB[name]; ctx.fillRect(x, y, T, T);
    ctx.fillStyle = '#0000001a'; ctx.fillRect(x, y + 15, T, 1); ctx.fillRect(x + 15, y, 1, T);
    if (name === 'rich' || name === 'best') { ctx.fillStyle = name === 'best' ? '#d0a0ff' : '#a07a50'; ctx.fillRect(x + 4, y + 5, 1, 1); ctx.fillRect(x + 11, y + 10, 1, 1); }
    if (name === 'plain' || name === 'rich' || name === 'best') { ctx.fillStyle = '#00000022'; for (let i = 3; i < 16; i += 4) ctx.fillRect(x, y + i, T, 1); }
    if (name === 'waste') { ctx.fillStyle = '#6e4c63'; ctx.fillRect(x + 3, y + 4, 2, 1); ctx.fillRect(x + 10, y + 11, 3, 1); }
    if (name === 'water') { ctx.fillStyle = '#5a90d0'; ctx.fillRect(x + 3 + ((clock * 4) | 0) % 8, y + 6, 4, 1); }
  }
  // スプライトがあれば描いて true
  function spr(ref, x, y, flip) { if (!SF.getAnim(ref)) return false; SF.drawSprite(ctx, ref, clock, x, y, 1, flip); return true; }

  // ---------- 地面(オートタイル) ----------
  // RPGツクールの A2 タイルのように、マスを 8x8 の 4 つに分け、それぞれの角の「横・縦・ななめ」のとなりが
  // 同じ地形かどうかで 5 つのケース(0 中身 / 1 外の角 / 2 左右のふち / 3 上下のふち / 4 内の角)を選び、
  // tile.<地形>_auto のそのケースのフレームから同じ位置の 1/4 を写す(絵は tools/sprite-gen/autotile.py)。
  // 道・畑(土のランクがちがってもひとつの畑)・草・池がとなりとつながる。
  // 動かない地面はオフスクリーンに描きためて、マスの種類・土が変わった時だけ描き直す(池は波が動くので毎フレーム)。
  const ground = { cv: null, key: '' };
  const inB = (x, y) => x >= 0 && y >= 0 && x < C.COLS && y < C.ROWS;
  const isField = (x, y) => { const t = G.tile(x, y); return !!t && t.type === 'soil' && t.soil > 0; };
  const isRoad = (x, y) => { const t = G.tile(x, y); return !!t && (t.type === 'path' || t.type === 'house'); };
  const isWater = (x, y) => { const t = G.tile(x, y); return !!t && t.type === 'water'; };
  // 草: 荒れ地のうち、決まった模様(ゆるい波の重ね合わせ)で選んだかたまりと、池のまわり。耕すと消える
  const grassSpot = (x, y) => Math.sin(x * 0.83 + 1.7) * Math.cos(y * 0.97 - 0.6) + 0.55 * Math.sin((x - y) * 0.41 + 2.2) + 0.35 * Math.cos(x * 0.29 + y * 0.53);
  function isGrass(x, y) {
    if (G.isGrass) return G.isGrass(x, y); // 家畜を放す芝生と同じ(src/game-critters.js)
    const t = G.tile(x, y); if (!t) return false;
    if (t.type === 'water') return true;
    if (t.type !== 'soil' || t.soil > 0) return false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (isWater(x + i, y + j)) return true;
    if (!(grassSpot(x, y) > 0.95)) return false;
    // ひとつだけぽつんと離れたマスは草にしない(かたまりだけ)
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => { const u = G.tile(x + i, y + j); return u && u.type === 'soil' && u.soil === 0 && grassSpot(x + i, y + j) > 0.95; });
  }
  // 1マスを 4 つの 1/4 で描く。same(x, y) = つながる相手か。base = フレームの先頭(水の波の位相 * 5)
  function autoCell(g, ref, base, tx, ty, same) {
    const X = tx * T, Y = C.TOP + ty * T, h = T / 2;
    for (let q = 0; q < 4; q++) {
      const sx = q & 1 ? 1 : -1, sy = q & 2 ? 1 : -1;
      const H = same(tx + sx, ty) || !inB(tx + sx, ty), V = same(tx, ty + sy) || !inB(tx, ty + sy), D = same(tx + sx, ty + sy) || !inB(tx + sx, ty + sy);
      const k = !H && !V ? 1 : !H ? 2 : !V ? 3 : !D ? 4 : 0;
      const fc = SF.frameCanvas(ref, base + k); if (!fc) continue;
      const qx = sx > 0 ? h : 0, qy = sy > 0 ? h : 0;
      g.drawImage(fc, qx, qy, h, h, X + qx, Y + qy, h, h);
    }
  }
  function groundKey() {
    let k = '';
    for (const row of G.tiles) for (const t of row) k += t.type === 'soil' ? t.soil : t.type[0];
    return k;
  }
  function buildGround() {
    if (!ground.cv) { ground.cv = document.createElement('canvas'); ground.cv.width = C.W; ground.cv.height = C.H; }
    const g = ground.cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, C.W, C.H);
    const auto = SF.getAnim('tile.path_auto');
    for (const row of G.tiles) for (const t of row) {
      if (auto) { const fc = SF.frameCanvas('tile.waste', 0); if (fc) g.drawImage(fc, t.x * T, C.TOP + t.y * T); continue; }
      const name = t.type === 'path' ? 'path' : t.type === 'water' ? 'water' : t.type === 'house' ? 'plain' : C.soilTiles[t.soil];
      drawTileTo(g, name, t.x, t.y);
    }
    if (!auto) return;
    for (const row of G.tiles) for (const t of row) if (isGrass(t.x, t.y)) autoCell(g, 'tile.grass_auto', 0, t.x, t.y, isGrass);
    for (const row of G.tiles) for (const t of row) if (isField(t.x, t.y)) autoCell(g, 'tile.' + C.soilTiles[t.soil] + '_auto', 0, t.x, t.y, isField);
    for (const row of G.tiles) for (const t of row) if (isRoad(t.x, t.y)) autoCell(g, 'tile.path_auto', 0, t.x, t.y, isRoad);
  }
  function drawTileTo(g, name, tx, ty) {
    // 古い 1 マス描き(オートタイルの絵が無い時の代わり)
    const ref = 'tile.' + name;
    if (SF.getAnim(ref)) { SF.drawSprite(g, ref, 0, tx * T + 8, C.TOP + ty * T + 16); return; }
    g.fillStyle = TILE_FB[name]; g.fillRect(tx * T, C.TOP + ty * T, T, T);
  }
  function drawGround() {
    const key = groundKey();
    if (key !== ground.key || !ground.cv) { ground.key = key; buildGround(); }
    ctx.drawImage(ground.cv, 0, 0);
    // 池(波が動く)
    const wa = SF.getAnim('tile.water_auto');
    for (const row of G.tiles) for (const t of row) if (t.type === 'water') {
      if (wa) autoCell(ctx, 'tile.water_auto', SF.frameAt('tile.water', clock) * 5, t.x, t.y, isWater);
      else drawTile('water', t.x, t.y);
    }
  }

  // ---------- 影(光は左上から → 影は右下へ) ----------
  // スプライトの形(シルエット)を足元から右下へ倒して描く。夕方は長く、夜はうすく青っぽく。
  const silCache = new WeakMap();
  function silhouette(fc) {
    let s = silCache.get(fc);
    if (!s) {
      s = document.createElement('canvas'); s.width = fc.width; s.height = fc.height;
      const g = s.getContext('2d'); g.drawImage(fc, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#0c0618'; g.fillRect(0, 0, s.width, s.height);
      silCache.set(fc, s);
    }
    return s;
  }
  const shade = { a: 0.5, kx: 0.55, ky: 0.45 };
  function shadeSetup() {
    const cl = (v) => Math.max(0, Math.min(1, +v || 0));
    const n = cl(FX.night && FX.night()), du = cl(FX.dusk && FX.dusk());
    shade.a = 0.5 - 0.2 * n;                   // 夜はうすく
    shade.kx = 0.55 + 0.45 * du * (1 - n);    // 夕方は日が傾いて長い
    shade.ky = 0.45 + 0.12 * du * (1 - n);
  }
  // ref のアニメ(時刻 t)の影。lift = 浮いている高さ(px、影が離れる)
  function castShadow(ref, t, x, y, flip, sc) {
    const a = ref && SF.getAnim(ref); if (!a) return false;
    const fc = SF.frameCanvas(ref, SF.frameAt(ref, t)); if (!fc) return false;
    const [ox, oy] = a.sprite.origin || [a.sprite.size[0] / 2, a.sprite.size[1]];
    const sx = sc ? sc.sx : 1, sy = sc ? sc.sy : 1;
    ctx.save(); ctx.globalAlpha = shade.a;
    ctx.translate(Math.round(x), Math.round(y));
    // (u, v) → (u - v*kx, -v*ky): 高い所ほど右下へ。v<0 が上
    ctx.transform(flip ? -sx : sx, 0, -shade.kx * sy, -shade.ky * sy, 0, 0);
    ctx.drawImage(silhouette(fc), -ox, -oy);
    ctx.restore();
    return true;
  }
  // 足元の小さな丸い影(接地感)。dx, dy = 浮いている時のずれ
  const blobCache = {};
  function blob(x, y, w, alpha) {
    w = Math.max(3, Math.round(w)); const h = Math.max(2, Math.round(w * 0.4));
    const key = w + 'x' + h;
    let b = blobCache[key];
    if (!b) {
      b = blobCache[key] = document.createElement('canvas'); b.width = w; b.height = h;
      const g = b.getContext('2d');
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const u = (i + 0.5 - w / 2) / (w / 2), v = (j + 0.5 - h / 2) / (h / 2), r = u * u + v * v;
        if (r > 1) continue;
        g.fillStyle = r < 0.45 ? '#0c0618ff' : '#0c061880'; g.fillRect(i, j, 1, 1);
      }
    }
    ctx.globalAlpha = (alpha == null ? 1 : alpha) * shade.a * 1.6;
    ctx.drawImage(b, Math.round(x - w / 2), Math.round(y - h / 2));
    ctx.globalAlpha = 1;
  }

  // ---------- 範囲の表示(マスの塗り + 境界線) ----------
  function region(inside, fill, edge, dash) {
    ctx.fillStyle = fill;
    for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) if (inside(x, y)) ctx.fillRect(x * T, C.TOP + y * T, T, T);
    if (!edge) return;
    ctx.fillStyle = edge;
    const on = (x, y) => x >= 0 && y >= 0 && x < C.COLS && y < C.ROWS && inside(x, y);
    for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) {
      if (!inside(x, y)) continue;
      const X = x * T, Y = C.TOP + y * T;
      for (let i = 0; i < T; i += dash ? 3 : T) {
        const L = dash ? 2 : T;
        if (!on(x, y - 1)) ctx.fillRect(X + i, Y, L, 1);
        if (!on(x, y + 1)) ctx.fillRect(X + i, Y + T - 1, L, 1);
        if (!on(x - 1, y)) ctx.fillRect(X, Y + i, 1, L);
        if (!on(x + 1, y)) ctx.fillRect(X + T - 1, Y + i, 1, L);
      }
    }
  }
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  function waterCover(extra) {
    const nodes = (G.waterNodes || []).slice();
    if (extra) nodes.push(extra);
    return (x, y) => nodes.some((n) => dist(n.x, n.y, x, y) <= C.rules.waterReach + 0.01);
  }
  const isPowerB = (type) => !!(C.buildings[type] && (C.buildings[type].source || type === 'pole'));
  const reach = (bx, by) => (x, y) => dist(bx, by, x, y) <= C.wireRange + 0.01;
  // (bx, by) の設備から電気が届くワナ・電柱(範囲の中にあるもの + その電柱の先につながっているもの)
  let powerMarks = [];
  function powerFed(bx, by, self) {
    const inR = reach(bx, by), out = [];
    const via = (o) => { for (let n = o.wireFrom, i = 0; n && i < 50; n = n.wireFrom, i++) if (n === self) return true; return false; };
    for (const o of G.buildings()) {
      if (o === self) continue;
      const k = C.buildings[o.type].kind;
      if (k !== 'trap' && k !== 'pole') continue;
      if (inR(o.x, o.y) || (self && via(o))) out.push({ b: o, on: !!o.connected || !self });
    }
    return out;
  }
  // 電気が届くワナ・電柱の印(黄色い四隅のかぎと小さな稲妻)。建物より上に描く
  function drawPowerMarks() {
    if (!powerMarks.length) return;
    const k = Math.round(Math.sin(clock * 6) * 0.6 + 0.6);
    for (const { b, on } of powerMarks) {
      const X = b.x * T, Y = C.TOP + b.y * T, col = on ? '#ffe060' : '#b0b0c0', L = 4;
      ctx.fillStyle = col;
      for (const [cx, cy, sx, sy] of [[X - k, Y - k, 1, 1], [X + T - 1 + k, Y - k, -1, 1], [X - k, Y + T - 1 + k, 1, -1], [X + T - 1 + k, Y + T - 1 + k, -1, -1]]) {
        ctx.fillRect(sx > 0 ? cx : cx - L + 1, cy, L, 1); ctx.fillRect(cx, sy > 0 ? cy : cy - L + 1, 1, L);
      }
      // 稲妻(右上)
      const bx = X + T - 4, by = Y - 3;
      ctx.fillStyle = '#1a1028'; ctx.fillRect(bx - 1, by - 1, 5, 7);
      ctx.fillStyle = col; ctx.fillRect(bx + 1, by, 2, 1); ctx.fillRect(bx, by + 1, 2, 1); ctx.fillRect(bx, by + 2, 3, 1); ctx.fillRect(bx + 1, by + 3, 2, 1); ctx.fillRect(bx + 1, by + 4, 1, 1);
    }
  }
  function powerCover(extra) {
    const nodes = G.powerNodes();
    if (extra) nodes.push(extra);
    return (x, y) => nodes.some((n) => dist(n.x, n.y, x, y) <= C.wireRange + 0.01);
  }
  let smellCache = { key: '', grid: null };
  function smellCover() {
    const r = G.smellRadius(), key = G.day + '|' + r;
    if (smellCache.key !== key) {
      const grid = [];
      for (let y = 0; y < C.ROWS; y++) { const row = []; for (let x = 0; x < C.COLS; x++) row.push(G.tile(x, y).type !== 'path' && G.pathPts.some(([a, b]) => Math.hypot(a - x, b - y) <= r)); grid.push(row); }
      smellCache = { key, grid };
    }
    return (x, y) => smellCache.grid[y][x];
  }
  function rangeCircle(x, y, r, col, fill) {
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px(x), C.TOP + y * T, r * T, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.stroke();
  }
  // 今どの範囲を見せるか
  function overlays() {
    const day = G.phase === 'day';
    const b = tool === 'build' ? toolArg : preview && preview.build;
    const at = tool === 'build' ? hover : preview && preview.build ? { x: preview.x, y: preview.y } : null;
    const hb = hover && G.tile(hover.x, hover.y) && G.tile(hover.x, hover.y).b;
    const kind = b && C.buildings[b] && C.buildings[b].kind;
    const water = (day && (tool === 'plant' || b === 'filter' || b === 'pipe' || (preview && preview.water))) || (!tool && hb && (hb.type === 'filter' || hb.type === 'pipe'));
    const hbPow = !tool && hb && isPowerB(hb.type) ? hb : null; // マウスを乗せた電気の設備(ソーラー・蓄電池・発電機・電柱)
    const power = (day && (kind === 'trap' || (b && isPowerB(b)) || (preview && preview.power))) || !!hbPow;
    powerMarks = [];
    if (water) {
      let extra = null;
      if (at && (b === 'filter' || (b === 'pipe' && (G.waterNodes || []).some((n) => dist(n.x, n.y, at.x, at.y) <= C.rules.pipeLink + 0.01)))) extra = { x: at.x, y: at.y };
      const base = waterCover(null);
      region(base, 'rgba(80,170,255,0.20)', 'rgba(150,210,255,0.85)');
      if (extra) { const ex = waterCover(extra); region((x, y) => ex(x, y) && !base(x, y), 'rgba(120,220,255,0.30)', null); }
      if (b === 'pipe' && at && !extra) rangeCircle(at.x + 0.5, at.y + 0.5, C.rules.pipeLink, '#ff8080a0');
    }
    if (power) {
      const base = powerCover(null);
      if (hbPow) region(base, 'rgba(255,224,96,0.05)', 'rgba(255,224,96,0.3)', true); // 1つの設備を見ている時は、電線全体はうすく
      else region(base, 'rgba(255,224,96,0.13)', 'rgba(255,224,96,0.75)', true);
      // 置く前: 電源(ソーラー・蓄電池・発電機)はどこでも、電柱は電線が届く所なら、新しく届く範囲を明るく
      if (at && b && isPowerB(b) && (C.buildings[b].source || G.powered(at.x, at.y))) { const ex = powerCover({ x: at.x, y: at.y }); region((x, y) => ex(x, y) && !base(x, y), 'rgba(255,240,140,0.22)', null); }
      if (at && b && isPowerB(b)) { region(reach(at.x, at.y), 'rgba(255,224,96,0.10)', 'rgba(255,244,170,0.95)', true); powerMarks = powerFed(at.x, at.y, null); }
      // マウスを乗せた設備: その設備の電線が届く範囲(wireRange マス)を濃く + そこから電気をもらうワナ・電柱に印
      if (hbPow) {
        const live = hbPow.connected || C.buildings[hbPow.type].source;
        region(reach(hbPow.x, hbPow.y), live ? 'rgba(255,224,96,0.22)' : 'rgba(200,200,220,0.12)', live ? 'rgba(255,244,170,0.95)' : 'rgba(220,220,235,0.8)', true);
        if (live) powerMarks = powerFed(hbPow.x, hbPow.y, hbPow);
      }
    }
    // バッタのにおい(夕方・夜のはじめ・「夜にする」に乗せた時)
    const smell = (day && (G.ap === 0 || nightHover)) || (G.phase === 'night' && G.nightT < 8);
    if (smell) {
      const a = 0.5 + 0.5 * Math.sin(clock * 4);
      region(smellCover(), `rgba(255,50,70,${0.12 + 0.06 * a})`, `rgba(255,120,120,${0.6 + 0.35 * a})`, true);
    }
    // ロボの作業範囲(範囲の外は AP 2)
    robotRanges(day);
    // ワナの射程
    if (at && kind === 'trap') { const st = G.trapStats(b, 1); rangeCircle(at.x + 0.5, at.y + 0.5, st.range + 0.5, '#80ff80c0', 'rgba(128,255,128,0.08)'); }
    const sel = MN.selected();
    if (sel) { const st = G.trapStats(sel.type, sel.lv); rangeCircle(sel.x + 0.5, sel.y + 0.5, st.range + 0.5, '#ffe080', 'rgba(255,224,128,0.10)'); }
    if (hb && hb !== sel && hb.fsm && hb.fsm.entityId === 'trap') { const st = G.trapStats(hb.type, hb.lv); rangeCircle(hb.x + 0.5, hb.y + 0.5, st.range + 0.5, '#ffffffa0', 'rgba(255,255,255,0.06)'); }
  }
  // ロボの作業範囲(持ち場から robotRadius マスの四角。中は AP 1、外は AP 2)。
  // 道具を持っている時は全部のロボ、道具なしでロボ(か持ち場)にマウスを乗せた時はそのロボだけ。
  // 持ち場を動かす道具(tool 'home')・メニューのプレビューでは、マウスの位置に新しい範囲を点滅で重ねる
  const BOT_COL = [['255,170,60', '255,200,110'], ['120,220,255', '170,235,255'], ['200,150,255', '220,190,255'], ['120,255,160', '170,255,200']];
  function robotRanges(day) {
    if (!day || !G.robots.length) return;
    const hoverBots = !tool && hover ? MN.robotsAt(hover.x, hover.y) : [];
    const all = (tool && tool !== 'harvest') || (preview && preview.ranges);
    const homeBot = tool === 'home' ? G.robots[toolArg] : preview && preview.home != null ? G.robots[preview.home] : null;
    const homeAt = tool === 'home' ? hover : preview && preview.home != null ? preview : null;
    if (!all && !hoverBots.length && !homeBot) return;
    const Rr = C.rules.robotRadius;
    const sq = (hx, hy) => (x, y) => Math.max(Math.abs(x - hx), Math.abs(y - hy)) <= Rr;
    if (all) region((x, y) => G.isFar(x, y), 'rgba(16,0,24,0.16)', null); // 範囲の外(AP 2)はうすく暗く
    for (const r of all || homeBot ? G.robots : hoverBots) {
      if (!r.home) continue;
      const moving = homeBot === r && homeAt, [fill, edge] = BOT_COL[G.robots.indexOf(r) % BOT_COL.length], a = r.active ? 1 : 0.4;
      region(sq(r.home.x, r.home.y), `rgba(${fill},${(moving ? 0.04 : 0.11) * a})`, `rgba(${edge},${(moving ? 0.35 : 0.9) * a})`, true);
      homeMark(r.home.x, r.home.y, edge, moving ? 0.4 : a, G.robotNo(r));
    }
    if (homeBot && homeAt) {
      const [fill, edge] = BOT_COL[G.robots.indexOf(homeBot) % BOT_COL.length];
      region(sq(homeAt.x, homeAt.y), `rgba(${fill},0.17)`, `rgba(${edge},${0.6 + 0.4 * Math.sin(clock * 6)})`, true);
      homeMark(homeAt.x, homeAt.y, edge, 1, G.robotNo(homeBot));
    }
  }
  // 持ち場のしるし(足元の線と小さな旗)
  function homeMark(x, y, rgb, a, no) {
    const X = x * T + T / 2, Y = C.TOP + y * T + T - 3;
    ctx.globalAlpha = a;
    ctx.fillStyle = '#1a1028'; ctx.fillRect(X - 5, Y - 1, 10, 3); ctx.fillRect(X + 3, Y - 12, 1, 11);
    const w = no ? String(no).length * 4 + 1 : 4;
    ctx.fillRect(X + 4, Y - 13, w + 1, 9); // 旗のふち
    ctx.fillStyle = `rgb(${rgb})`; ctx.fillRect(X - 4, Y, 8, 1); ctx.fillRect(X + 4, Y - 12, w, 7);
    if (no) digits(no, X + 5, Y - 11, '#1a1028'); // 旗にロボの番号
    ctx.globalAlpha = 1;
  }
  // マスのカーソル(四隅のかぎ)
  function cursor(x, y, col) {
    const X = x * T, Y = C.TOP + y * T, k = Math.round(Math.sin(clock * 6) * 0.6 + 0.6), L = 4;
    ctx.fillStyle = col;
    for (const [cx, cy, sx, sy] of [[X - k, Y - k, 1, 1], [X + T - 1 + k, Y - k, -1, 1], [X - k, Y + T - 1 + k, 1, -1], [X + T - 1 + k, Y + T - 1 + k, -1, -1]]) {
      ctx.fillRect(sx > 0 ? cx : cx - L + 1, cy, L, 1); ctx.fillRect(cx, sy > 0 ? cy : cy - L + 1, 1, L);
    }
  }

  // ---------- 持っている道具(カーソルの右上にアイコン、建設は建物の影と名前の札)----------
  // 道具を持つと、黄色いカーソルの右上に道具のアイコンがふわふわ付いてくる(スマホは最後にタップしたマス)。
  // 建設は置こうとしている建物の影をマスに出す(置ける = 緑、置けない = 赤)。名前の札は高解像度の文字(toolLabel)
  const TOOL_ICON = { till: 'till', fert: 'fertilizer', plant: 'plant', harvest: 'harvest', build: 'build', home: 'clone', pasture: 'chicken' };
  const GHOST_REF = { solar: 'solar.on', battery: 'battery.on', filter: 'filter.on', refinery: 'refinery.on', generator: 'generator.on', pole: 'pole.on', pipe: 'pipe.on', fence: 'fence.m10s0', sprinkler: 'sprinkler.armed', scarecrow: 'scarecrow.armed', tractor: 'tractor.armed', arrow: 'arrow_w.idle', uturn: 'uturn.idle', mochi: 'mochi.idle' };
  const ghostC = document.createElement('canvas'); ghostC.width = 48; ghostC.height = 64;
  const gctx = ghostC.getContext('2d');
  function toolGhost(at, bad) {
    if (tool !== 'build' || !toolArg || !C.buildings[toolArg] || MN.isOpen()) return;
    const d = C.buildings[toolArg], tl = G.tile(at.x, at.y);
    if (d.kind === 'floor' && !bad) return; // 置ける床のワナは floorGhost が向きつきで描く
    const X = at.x * T, Y = C.TOP + at.y * T;
    ctx.fillStyle = bad ? 'rgba(255,70,70,0.22)' : 'rgba(110,255,130,0.2)'; ctx.fillRect(X, Y, T, T);
    if (bad && tl && (tl.b || tl.c || tl.type === 'water' || G.fixedAt(at.x, at.y))) return; // ふさがっているマスは色だけ(重ねると見にくい)
    const ref = d.kind === 'floor' ? (toolArg === 'arrow' ? 'arrow_' + 'nesw'[G.autoDir ? G.autoDir(at.x, at.y) : 3] + '.idle' : toolArg + '.idle') : GHOST_REF[toolArg] || toolArg + '.idle';
    if (!SF.getAnim(ref)) return;
    gctx.globalCompositeOperation = 'source-over'; gctx.clearRect(0, 0, 48, 64);
    SF.drawSprite(gctx, ref, clock, 24, 56);
    gctx.globalCompositeOperation = 'source-atop'; gctx.fillStyle = bad ? 'rgba(255,60,60,0.55)' : 'rgba(120,255,140,0.35)'; gctx.fillRect(0, 0, 48, 64);
    gctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.55 + 0.15 * Math.sin(clock * 6);
    ctx.drawImage(ghostC, px(at.x + 0.5) - 24, py(at.y + 0.5) - 56);
    ctx.globalAlpha = 1;
  }
  // アイコンの位置(マスの右上。右の端では左上)
  function toolIconPos() {
    if (!hover || G.phase !== 'day' || !tool || MN.isOpen() || !TOOL_ICON[tool]) return null;
    const right = hover.x < C.COLS - 1;
    return { x: right ? hover.x * T + T - 3 : hover.x * T - 5, y: C.TOP + hover.y * T + 1 + Math.round(Math.sin(clock * 4.5) * 1.2), right };
  }
  function toolIcon() {
    const p = toolIconPos(); if (!p) return;
    const bad = !!G.check(tool, hover.x, hover.y, toolArg);
    // 小さな丸い台座 + 8x8 のアイコン(ふわふわ上下)
    ctx.fillStyle = '#1a1028'; ctx.fillRect(p.x - 1, p.y - 8, 10, 10); ctx.fillRect(p.x - 2, p.y - 7, 12, 8);
    ctx.fillStyle = bad ? '#7a2a3a' : '#ffd27a'; ctx.fillRect(p.x, p.y - 7, 8, 8); ctx.fillRect(p.x - 1, p.y - 6, 10, 6);
    ctx.fillStyle = bad ? '#3a1a26' : '#3a2660'; ctx.fillRect(p.x, p.y - 6, 8, 6); ctx.fillRect(p.x + 1, p.y - 7, 6, 8);
    if (!spr('icons.' + (tool === 'pasture' && toolArg ? toolArg : TOOL_ICON[tool]), p.x + 4, p.y + 1)) { ctx.fillStyle = '#ffd27a'; ctx.fillRect(p.x + 2, p.y - 5, 4, 4); }
  }
  // 名前の札(建設 = 建物の名前と値段、タネまき = 作物の名前と残り)。高解像度のキャンバスに
  function toolLabel() {
    const p = toolIconPos(); if (!p || (tool !== 'build' && tool !== 'plant' && tool !== 'pasture') || !toolArg) return;
    const isB = tool === 'build', isA = tool === 'pasture', d = isB ? C.buildings[toolArg] : isA ? C.livestock.kinds[toolArg] : C.crops[toolArg]; if (!d) return;
    const name = isB ? d.name : isA ? d.name : cropNm(toolArg), sub = isB ? d.cost + 'C' : '×' + ((isA ? G.barn && G.barn[toolArg] : G.seeds[toolArg]) | 0);
    const ref = isB ? GHOST_REF[toolArg] || toolArg + '.idle' : isA ? toolArg + '.idle' : toolArg + '.grown';
    const fs = Math.max(11, Math.round(4.6 * S));
    uctx.font = `bold ${fs}px "BIZ UDPGothic", "Meiryo", "Yu Gothic UI", "Noto Sans JP", "Noto Sans CJK JP", sans-serif`;
    const tw = uctx.measureText(name).width, sw = uctx.measureText(' ' + sub).width;
    const ic = Math.round(fs * 1.35), pad = Math.round(fs * 0.35), w = ic + pad * 3 + tw + sw, h = Math.round(fs * 1.6);
    let x = (p.x + 11) * S, y = (p.y - 7) * S - h / 2 + 2 * S;
    if (!p.right || x + w > C.W * S - 4) x = (p.x - 3) * S - w;
    x = Math.max(4, x); y = Math.max(4, y);
    uctx.save();
    uctx.fillStyle = '#1a1028e8'; uctx.strokeStyle = G.check(tool, hover.x, hover.y, toolArg) ? '#ff7a7a' : '#ffd27a'; uctx.lineWidth = 2;
    uctx.beginPath(); if (uctx.roundRect) uctx.roundRect(x, y, w, h, h / 2); else uctx.rect(x, y, w, h); uctx.fill(); uctx.stroke();
    if (SF.getAnim(ref)) { const sc = Math.max(1, Math.round((ic / 16) * dpr)) / dpr; SF.drawSprite(uctx, ref, clock, x + pad + ic / 2, y + h / 2 + 8 * sc, sc); }
    uctx.textAlign = 'left'; uctx.textBaseline = 'middle';
    uctx.fillStyle = '#ffffff'; uctx.fillText(name, x + pad * 2 + ic, y + h / 2 + 1);
    uctx.fillStyle = isB && G.money < d.cost ? '#ff8a8a' : '#ffd27a'; uctx.fillText(' ' + sub, x + pad * 2 + ic + tw, y + h / 2 + 1);
    uctx.restore();
  }
  // 置けないマスをクリックした時の小さな ✕(エラーで止めずに、そのマスだけ飛ばす)
  const misses = [];
  function drawMisses() {
    for (let i = misses.length - 1; i >= 0; i--) {
      const m = misses[i], k = (clock - m.t0) / 0.6;
      if (k >= 1 || k < 0) { misses.splice(i, 1); continue; }
      const cx = m.x * T + 8, cy = C.TOP + m.y * T + 8 - Math.round(k * 4), r = k < 0.15 ? 2 + k / 0.15 * 3 : 5 - Math.min(1, (k - 0.15) * 2);
      ctx.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
      for (const [col, w] of [['#1a1028', 3], ['#ff5a6a', 1]]) {
        ctx.fillStyle = col;
        for (let j = -r; j <= r; j++) { ctx.fillRect(Math.round(cx + j - w / 2), Math.round(cy + j - w / 2), w, w); ctx.fillRect(Math.round(cx + j - w / 2), Math.round(cy - j - w / 2), w, w); }
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- 描画 ----------
  function render() {
    const off = FX.offset();
    // 毎フレーム全体を塗る(盤面の下の帯 y=248〜270 やゆれの端が消されずに、花粉やホタルの跡が線になって残っていた)
    ctx.fillStyle = '#120a22'; ctx.fillRect(0, 0, C.W, C.H);
    ctx.save(); ctx.translate(off.x, off.y);
    FX.drawSky(ctx, clock);
    // 地面(オートタイル。描きためたものを写す)
    drawGround();
    // 道の入口
    ctx.fillStyle = `rgba(255,96,96,${0.5 + 0.3 * Math.sin(clock * 5)})`; ctx.fillRect(0, C.TOP + C.path[0][1] * T + 5, 3, 6);
    // 水道管(地面の上)
    for (const b of G.buildings()) if (b.type === 'pipe' && b.wireFrom) {
      const x0 = px(b.x + 0.5), y0 = py(b.y + 0.5) - 4, x1 = px(b.wireFrom.x + 0.5), y1 = py(b.wireFrom.y + 0.5) - 4;
      ctx.strokeStyle = '#2a4a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#6aa8e0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0 - 0.5); ctx.lineTo(x1, y0 - 0.5); ctx.lineTo(x1, y1); ctx.stroke();
    }
    overlays();
    // 床のワナ(道の上のパネル)は地面と同じ高さ: 敵・建物より先に描く。置く前は向きつきの影を出す
    for (const b of G.buildings()) if (G.isFloor && G.isFloor(b)) drawBuilding(b);
    floorGhost();
    // 電線と「電気・水がどこへ流れるか」は盤面のいちばん上(drawFlowTop。建物・作物・ロボ・影より上、UI のパネルより下)
    // カーソル
    if (hover && G.phase === 'day' && tool) { const bad = G.check(tool, hover.x, hover.y, toolArg); toolGhost(hover, bad); cursor(hover.x, hover.y, bad ? '#ff6060' : '#ffd27a'); }
    else if (hover && G.phase !== 'title') cursor(hover.x, hover.y, '#ffffffc0');
    const mc = MN.current(); if (mc) cursor(mc.x, mc.y, '#ffd27a');
    // エンティティ(y順)
    // エンティティ: 先に影をまとめて地面に描き、そのあと足元の y の順に描く。
    // ロボ(本体・クローン)とメモリはいつも最前面(建物・作物・ワナ・敵のうしろに隠れない)。
    shadeSetup();
    drawShadows();
    const items = [];
    for (const b of G.buildings()) if (!(G.isFloor && G.isFloor(b))) items.push([py(b.y + 0.5), () => drawBuilding(b)]);
    for (const a of G.animals || []) items.push([py(a.ay), () => drawAnimal(a)]);
    for (const c of G.crops()) items.push([py(c.y + 0.5) - 0.5, () => drawCrop(c)]);
    items.push([py(C.house.y + 1.5), () => { drawFsm(G.houseFsm, px(C.house.x + 1), py(C.house.y + 1.5)); if (G.houseHitT > 0) { ctx.fillStyle = '#ff000060'; ctx.fillRect(C.house.x * T, C.TOP + C.house.y * T, 2 * T, 2 * T); } }]);
    items.push([py(C.cloner.y + 0.5), () => drawFsm(G.clonerFsm, px(C.cloner.x + 0.5), py(C.cloner.y + 0.5))]);
    items.push([py(C.rocketPad.y + 1.5), drawRocket]);
    for (const e of G.enemies) items.push([py(e.y + e.kby) + 0.25, () => drawEnemy(e)]);
    items.sort((a, b) => a[0] - b[0]);
    for (const [, fn] of items) fn();
    if (FX.drawPops) FX.drawPops(ctx); // まとめて収穫のポン!
    const bots = G.robots.slice().sort((a, b) => a.y - b.y);
    for (const r of bots) drawRobot(r);
    drawGuide();
    FX.drawProjs(ctx);
    // エフェクト(スプライト)
    for (const f of G.fx) {
      if (SF.getAnim(f.ref)) SF.drawSprite(ctx, f.ref, f.t, px(f.x), py(f.y));
      else { const r = 2 + f.t * 12; ctx.strokeStyle = f.ref === 'fx.coin' ? '#ffd040' : f.ref === 'fx.poison' ? '#c060ff' : f.ref === 'fx.splash' ? '#80c0ff' : '#fff080'; ctx.globalAlpha = Math.max(0, 1 - f.t * 1.5); ctx.strokeRect(px(f.x) - r / 2, py(f.y) - 6 - r / 2, r, r); ctx.globalAlpha = 1; }
    }
    FX.drawParts(ctx);
    FX.drawGrade(ctx);
    FX.drawLights(ctx, clock);
    FX.drawAmbient(ctx, clock);
    drawFlowTop();
    toolIcon(); drawMisses();
    FX.drawAlert(ctx, clock);
    ctx.restore();
    vctx.imageSmoothingEnabled = false;
    vctx.drawImage(low, 0, 0, cv.width, cv.height);
  }
  // 電線と、建物にマウスを乗せた時の「電気・水がどこへ流れるか」(game-help.js)。盤面のいちばん上に描く
  function drawFlowTop() {
    ctx.lineWidth = 1;
    for (const b of G.buildings()) if (b.wireFrom && b.type !== 'pipe') {
      const x0 = px(b.x + 0.5) + 0.5, y0 = py(b.y + 0.5) - 10, x1 = px(b.wireFrom.x + 0.5) + 0.5, y1 = py(b.wireFrom.y + 0.5) - 10;
      ctx.strokeStyle = '#2a1a1aa0'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 4, x1, y1); ctx.stroke();
    }
    drawPowerMarks();
    if (SF.help && SF.help.drawBoard) SF.help.drawBoard(ctx, clock, hover, tool);
  }
  // ロボ。AP 2 の作業(範囲の外)の間は、汗をかいて よろよろ・ぜえぜえ(game-fx.js が汗と「ふぅ…」を出す)
  // ロボの番号(本体 1、クローン 2, 3…): 胸の小さな画面に 3x5 のドットの数字。持ち場の旗にも同じ数字
  const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001011001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'];
  function digits(n, x, y, col) {
    const s = String(n);
    ctx.fillStyle = col;
    for (let i = 0; i < s.length; i++) { const g = DIGITS[+s[i]]; for (let j = 0; j < 15; j++) if (g[j] === '1') ctx.fillRect(x + i * 4 + (j % 3), y + Math.floor(j / 3), 1, 1); }
    return s.length * 4 - 1;
  }
  // 絵のフレームの首(kGGk)の位置 = 胸の上。フレームごとに覚えておく
  const neckCache = new Map();
  function neckOf(ref, f) {
    const key = ref + '#' + f; if (neckCache.has(key)) return neckCache.get(key);
    const a = SF.getAnim(ref), fr = a && a.anim.frames[f]; let out = null;
    if (fr) for (let y = 5; y < 14 && !out; y++) { const i = fr[y].indexOf('kGGk'); if (i >= 0) out = { x: i + 1, y, ox: a.sprite.origin[0], oy: a.sprite.origin[1] }; }
    neckCache.set(key, out); return out;
  }
  function chestNo(r, x, y) {
    const ref = r.fsm.anim, n = ref && neckOf(ref, SF.frameAt(ref, r.fsm.t)); if (!n) return;
    const no = G.robotNo(r), w = String(no).length * 4 - 1;
    const cc = r.flip ? x - (n.x - n.ox) - 0.5 : x + (n.x - n.ox) + 0.5; // 数字のまん中 = 首の左のドット(左右反転でも数字は反転しない)
    const left = Math.round(cc - w / 2), top = y - n.oy + n.y; // 首から胸(5行)
    ctx.fillStyle = '#1e1828'; ctx.fillRect(left - 1, top, w + 2, 5);
    digits(no, left, top, r.active ? '#80f0ff' : '#5a7a90');
  }
  function drawRobot(r) {
    let x = px(r.x), y = py(r.y);
    if (r.sweatT > 0) { const k = Math.min(1, r.sweatT); x += Math.round(Math.sin(clock * 17) * 1.2 * k); y += Math.round(Math.abs(Math.sin(clock * 9)) * 1.2 * k); }
    drawFsm(r.fsm, x, y, r.flip);
    chestNo(r, x, y);
    if (r.sweatT > 0) { // 顔が赤い・汗のしずく
      const k = Math.floor(clock * 6) % 2, sx = r.flip ? x - 6 : x + 5;
      ctx.fillStyle = '#ff7070a0'; ctx.fillRect(x - 3, y - 7, 2, 1); ctx.fillRect(x + 2, y - 7, 2, 1);
      ctx.fillStyle = '#e8f6ff'; ctx.fillRect(sx, y - 13 + k, 1, 1); ctx.fillStyle = '#6ac0ff'; ctx.fillRect(sx, y - 12 + k, 1, 2); ctx.fillRect(sx - 1, y - 11 + k, 1, 1);
    }
  }
  // 影のパス(地面の上、エンティティの前)
  // 柵: となりの柵とつながる形(N1 E2 S4 W8)と、こわれ具合(0〜2)
  const isFenceAt = (x, y) => { const t = G.tile(x, y); return !!(t && t.b && t.b.type === 'fence'); };
  function fenceRef(b) {
    const m = (isFenceAt(b.x, b.y - 1) ? 1 : 0) | (isFenceAt(b.x + 1, b.y) ? 2 : 0) | (isFenceAt(b.x, b.y + 1) ? 4 : 0) | (isFenceAt(b.x - 1, b.y) ? 8 : 0);
    const k = b.maxHp ? b.hp / b.maxHp : 1;
    return 'fence.m' + m + 's' + (k > 0.66 ? 0 : k > 0.33 ? 1 : 2);
  }
  function buildingRef(b) {
    if (b.type === 'fence') return fenceRef(b);
    if (b.type === 'pole') return SF.getAnim(b.connected ? 'pole.on' : 'pole.off') ? (b.connected ? 'pole.on' : 'pole.off') : 'pole.on';
    if (b.type === 'pipe') return SF.getAnim(b.connected ? 'pipe.on' : 'pipe.off') ? (b.connected ? 'pipe.on' : 'pipe.off') : 'pipe.on';
    return b.fsm && b.fsm.anim;
  }
  function drawShadows() {
    for (const b of G.buildings()) {
      if (b.pending || (G.isFloor && G.isFloor(b))) continue;
      const x = px(b.x + 0.5), y = py(b.y + 0.5), dp = FX.dropPose(b);
      if (dp) { blob(x + 1, y, Math.max(4, 12 + dp.dy / 4), Math.max(0.3, 1 + dp.dy / 60)); continue; }
      const ref = buildingRef(b);
      if (!castShadow(ref, b.type === 'pole' || b.type === 'pipe' || b.type === 'fence' ? clock : b.fsm.t, x, y, b.aimX != null && b.aimX < 0 && b.type === 'tractor')) blob(x + 1, y, 11);
    }
    for (const c of G.crops()) castShadow(c.fsm.anim, c.fsm.t, px(c.x + 0.5), py(c.y + 0.5), false);
    if (!castShadow(G.houseFsm.anim, G.houseFsm.t, px(C.house.x + 1), py(C.house.y + 1.5), false)) blob(px(C.house.x + 1) + 2, py(C.house.y + 1.5), 26);
    if (!castShadow(G.clonerFsm.anim, G.clonerFsm.t, px(C.cloner.x + 0.5), py(C.cloner.y + 0.5), false)) blob(px(C.cloner.x + 0.5) + 1, py(C.cloner.y + 0.5), 11);
    const ro = FX.rocketOffset(), rx = px(C.rocketPad.x + 0.5), ry = py(C.rocketPad.y + 1.5);
    if (!FX.rocket) { if (!ro.hide && !castShadow(G.rocket.fsm.anim, G.rocket.fsm.t, rx, ry, false)) blob(rx + 2, ry, 9); }
    else if (!ro.hide) blob(rx + 1, ry, 9, Math.max(0, 1 + (ro.dy || 0) / 90)); // 飛んでいく間は地面の影がうすれていく
    for (const e of G.enemies) {
      const x = px(e.x + e.kbx), y = py(e.y + e.kby);
      if (e.d.fly && e.fsm.state !== 'eat') {   // 飛んでいる: 高さのぶん右下に離れた丸い影(降りて食べている間は形の影)
        const bob = Math.sin(clock * 8 + e.x) * 1.5;
        if (e.hp > 0) blob(x + 5 + bob * 0.4, y + 5, (e.kind === 'queen' ? 16 : 8) - bob, 0.8);
        continue;
      }
      if (!castShadow(e.fsm.anim, e.fsm.t, x, y, e.flip) && e.hp > 0) blob(x + 1, y, e.kind === 'queen' ? 14 : 7);
    }
    for (const r of G.robots) { const x = px(r.x), y = py(r.y); blob(x, y, 8, 0.7); castShadow(r.fsm.anim, r.fsm.t, x, y, r.flip); }
    for (const a of G.animals || []) { const x = px(a.ax), y = py(a.ay); blob(x + 1, y, a.kind === 'cow' ? 11 : 7, 0.8); }
    const gd = G.guide, gb = Math.sin(clock * 2);   // メモリは浮いているので、離れた丸い影
    blob(px(gd.x) + 4, py(gd.y) + 4, 7 - gb, 0.75);
  }
  // 建物: 置いた直後(ロボが着く前)は設計図の影、着いたら上から落ちてきて弾む
  function drawBuilding(b) {
    const x = px(b.x + 0.5), y = py(b.y + 0.5);
    if (b.pending) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(clock * 6);
      ctx.fillStyle = '#80f0ff'; ctx.fillRect(x - 6, y - 1, 12, 1);
      ctx.strokeStyle = '#80f0ff'; ctx.setLineDash && ctx.setLineDash([2, 2]); ctx.strokeRect(x - 6.5, y - 13.5, 13, 13); ctx.setLineDash && ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      return;
    }
    const dp = FX.dropPose(b);
    if (dp) {
      ctx.save(); ctx.translate(x, y + Math.round(dp.dy)); ctx.scale(dp.sx, dp.sy); ctx.translate(-x, -y);
      drawBuildingBody(b, x, y);
      ctx.restore();
      return;
    }
    drawBuildingBody(b, x, y);
  }
  function drawBuildingBody(b, x, y) {
    if (b.type === 'fence') {
      const sh = b.hitT > 0 ? Math.round(Math.sin(b.hitT * 90)) : 0; // かじられるとゆれる
      if (!spr(fenceRef(b), x + sh, y)) { ctx.fillStyle = '#5a3a24'; ctx.fillRect(x - 8, y - 11, 16, 2); ctx.fillRect(x - 8, y - 6, 16, 2); ctx.fillStyle = '#a87a4a'; ctx.fillRect(x - 1, y - 13, 2, 12); }
      if (b.hp < b.maxHp) { // 傷んだら耐久のバー
        const w = 12, bx = x - w / 2, by = y - 17, k = Math.max(0, b.hp / b.maxHp);
        ctx.fillStyle = '#1a0808'; ctx.fillRect(bx - 1, by - 1, w + 2, 4);
        ctx.fillStyle = k > 0.66 ? '#8ad060' : k > 0.33 ? '#ffc040' : '#ff5040'; ctx.fillRect(bx, by, Math.ceil(w * k), 2);
        ctx.fillStyle = '#ffffff60'; ctx.fillRect(bx, by, Math.ceil(w * k), 1);
      }
      return;
    }
    if (b.type === 'pole') { if (!spr(b.connected ? 'pole.on' : 'pole.off', x, y) && !spr('pole.on', x, y)) fallback('pole', 'on', clock, x, y); return; }
    if (b.type === 'pipe') {
      if (spr(b.connected ? 'pipe.on' : 'pipe.off', x, y) || spr('pipe.on', x, y)) return;
      ctx.fillStyle = '#1e3450'; ctx.fillRect(x - 4, y - 8, 8, 7); ctx.fillStyle = b.connected ? '#5a9ad8' : '#6a7080'; ctx.fillRect(x - 3, y - 7, 6, 5);
      ctx.fillStyle = b.connected ? '#b0e0ff' : '#a0a0a8'; ctx.fillRect(x - 3, y - 7, 6, 1); ctx.fillRect(x - 1, y - 10, 2, 3);
      if (b.connected && Math.floor(clock * 2 + b.x) % 4 === 0) { ctx.fillStyle = '#c8ecff'; ctx.fillRect(x + 1, y - 9, 1, 1); }
      return;
    }
    if (!b.fsm) return;
    let ox = 0, oy = 0;
    if (b.recoilT > 0 && b.aimX != null) { const k = b.recoilT / 0.15, l = Math.hypot(b.aimX, b.aimY) || 1; ox = -Math.round((b.aimX / l) * k * 1.6); oy = -Math.round((b.aimY / l) * k * 1.2); }
    drawFsm(b.fsm, x + ox, y + oy, b.aimX != null && b.aimX < 0 && b.type === 'tractor');
    if (b.fsm.entityId === 'trap') {
      for (let i = 1; i < (b.lv || 1); i++) { ctx.fillStyle = '#2a1a10'; ctx.fillRect(x - 5 + i * 3, y + 1, 3, 3); ctx.fillStyle = '#ffd040'; ctx.fillRect(x - 4 + i * 3, y + 2, 1, 1); }
      if (b.fsm.state === 'off' && Math.floor(clock * 2) % 2) { ctx.fillStyle = '#ff4040'; ctx.fillRect(x + 3, y - 16, 2, 2); ctx.fillRect(x + 2, y - 14, 2, 2); ctx.fillRect(x + 3, y - 12, 2, 1); }
      if (MN.selected() === b) { ctx.fillStyle = '#ffd27a'; ctx.fillRect(x - 1, y - 19 + Math.round(Math.sin(clock * 6)), 3, 2); ctx.fillRect(x, y - 17 + Math.round(Math.sin(clock * 6)), 1, 1); }
    }
  }
  function drawCrop(c) {
    const x = px(c.x + 0.5), y = py(c.y + 0.5);
    const lk = SF.breed && c.tr ? SF.breed.look(c.tr) : null; // 品種改良: 大きさで拡大・縮小、味で色合い
    if (lk) { ctx.save(); ctx.translate(x, y); ctx.scale(lk.s, lk.s); ctx.translate(-x, -y); if (lk.filter) ctx.filter = lk.filter; drawFsm(c.fsm, x, y); ctx.restore(); }
    else drawFsm(c.fsm, x, y);
    if (c.dry && G.phase === 'day') { // 水が届かない
      ctx.fillStyle = '#ff6060'; ctx.fillRect(x + 3, y - 15, 3, 3); ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 4, y - 14, 1, 1);
    } else if (c.thirsty) { ctx.fillStyle = '#60b0ff'; ctx.fillRect(x + 4, y - 14, 2, 3); }
    if (c.fsm.state === 'ripe' && G.phase === 'day' && Math.floor(clock * 3 + c.x) % 6 === 0) { ctx.fillStyle = '#fff6b0'; ctx.fillRect(x - 4 + ((c.x * 7) % 8), y - 10, 1, 1); }
  }
  function drawEnemy(e) {
    const big = e.kind === 'queen';
    const fly = e.d.fly ? Math.round(Math.sin(clock * 8 + e.x) * 1.5) : 0;
    const hop = Math.round((e.pushZ || 0) * 12); // 1マス矢印でボヨーン(はねて押し戻される)
    const x = px(e.x + e.kbx), y = py(e.y + e.kby) + fly - hop;
    if (hop) { ctx.save(); ctx.translate(x, y); ctx.rotate((e.flip ? 1 : -1) * e.pushZ * 0.6); ctx.translate(-x, -y); drawFsm(e.fsm, x, y, e.flip); ctx.restore(); }
    else drawFsm(e.fsm, x, y, e.flip);
    if (e.mode === 'uturn' && e.hp > 0) { // 回れ右して戻っている: 頭の上でくるくる回る矢印
      const a = clock * 7, cx = x, cy = y - (big ? 34 : 19);
      ctx.fillStyle = '#ff9a3a'; for (let i = 0; i < 5; i++) { const q = a + i * 0.9; ctx.fillRect(Math.round(cx + Math.cos(q) * 3), Math.round(cy + Math.sin(q) * 1.6), 1, 1); }
      ctx.fillStyle = '#ffe080'; ctx.fillRect(Math.round(cx + Math.cos(a + 4.5) * 3), Math.round(cy + Math.sin(a + 4.5) * 1.6), 1, 1);
    }
    if (e.flashT > 0 && e.fsm.anim && SF.getAnim(e.fsm.anim)) FX.drawFlash(ctx, e.fsm.anim, e.fsm.t, x, y, e.flip, Math.min(1, e.flashT / 0.08));
    if (e.slowT > 0 && e.hp > 0) { ctx.fillStyle = '#ffd070'; const a = clock * 6; ctx.fillRect(Math.round(x + Math.cos(a) * 5), Math.round(y - 4 + Math.sin(a) * 2), 1, 1); ctx.fillRect(Math.round(x - Math.cos(a) * 5), Math.round(y - 4 - Math.sin(a) * 2), 1, 1); }
    if (e.hp > 0 && e.hp < e.maxHp) { const w = big ? 24 : 12, bx = px(e.x) - w / 2, by = py(e.y) - (big ? 30 : 16); ctx.fillStyle = '#1a0808'; ctx.fillRect(bx - 1, by - 1, w + 2, 4); ctx.fillStyle = '#ff4444'; ctx.fillRect(bx, by, Math.ceil(w * e.hp / e.maxHp), 2); ctx.fillStyle = '#ffa0a0'; ctx.fillRect(bx, by, Math.ceil(w * e.hp / e.maxHp), 1); }
  }
  // 家畜(芝生の上でのんびり。src/game-critters.js)
  function drawAnimal(a) { drawFsm(a.fsm, px(a.ax), py(a.ay), a.flip); }
  // 床のワナを置く前の影(1マス矢印は自動で決まる向き = 敵の進む向きの反対)
  function floorGhost() {
    if (G.phase !== 'day' || !G.isFloor) return;
    const type = tool === 'build' ? toolArg : preview && preview.build, at = tool === 'build' ? hover : preview && preview.build ? preview : null;
    const d = type && C.buildings[type]; if (!d || d.kind !== 'floor' || !at) return;
    const t = G.tile(at.x, at.y); if (!t || t.type !== 'path' || t.b) return;
    const ref = type === 'arrow' ? 'arrow_' + 'nesw'[G.autoDir(at.x, at.y)] + '.idle' : type + '.idle';
    ctx.globalAlpha = 0.55 + 0.2 * Math.sin(clock * 6);
    spr(ref, px(at.x + 0.5), py(at.y + 0.5));
    ctx.globalAlpha = 1;
  }
  function drawRocket() {
    const x = px(C.rocketPad.x + 0.5), y = py(C.rocketPad.y + 1.5);
    ctx.fillStyle = '#40384a'; ctx.fillRect(C.rocketPad.x * T + 2, y - 2, 12, 3);
    const o = FX.rocketOffset();
    if (!FX.rocket) { if (!o.hide) drawFsm(G.rocket.fsm, x, y); return; }
    // 飛んでいる間は HUD より上のキャンバスに描く(drawRocketTop)
  }
  // 飛んでいるロケット(高解像度のいちばん上のキャンバス。HUD の帯の上を通って画面の外へ)
  function drawRocketTop() {
    if (!FX.rocket) return;
    const o = FX.rocketOffset(); if (o.hide) return;
    const off = FX.offset();
    const rx = (px(C.rocketPad.x + 0.5) + (o.shakeX || 0) + off.x) * S, ry = (py(C.rocketPad.y + 1.5) + Math.round(o.dy) + off.y) * S;
    if (ry < -40 * S) return;
    tctx.imageSmoothingEnabled = false;
    if (o.flame) { const f = (3 + Math.floor(Math.random() * 4)) * S; tctx.fillStyle = '#ffd040'; tctx.fillRect(rx - 2 * S, ry, 4 * S, f); tctx.fillStyle = '#ff6020'; tctx.fillRect(rx - S, ry + f, 2 * S, 3 * S); tctx.fillStyle = '#ffffffc0'; tctx.fillRect(rx - S, ry, 2 * S, 2 * S); }
    if (SF.getAnim('rocket.idle')) SF.drawSprite(tctx, 'rocket.idle', clock, rx, ry, S);
    else { tctx.fillStyle = FB.rocket; tctx.fillRect(rx - 4 * S, ry - 26 * S, 8 * S, 26 * S); tctx.fillStyle = '#ff6060'; tctx.fillRect(rx - 2 * S, ry - 30 * S, 4 * S, 4 * S); }
  }
  // メモリ(ふわふわ浮く + しゃべっている時は吹き出し)
  function drawGuide() {
    const gd = G.guide, x = px(gd.x), y = py(gd.y) + Math.round(Math.sin(clock * 2) * 2);
    drawFsm(gd.fsm, x, y);
    if (gd.text) {
      const bx = x + 4, by = y - 24;
      ctx.fillStyle = gd.fsm.state === 'alarm' ? '#ff6060' : '#ffffff';
      ctx.fillRect(bx, by, 13, 8); ctx.fillRect(bx + 1, by - 1, 11, 10); ctx.fillRect(bx + 1, by + 9, 2, 2); ctx.fillRect(bx, by + 11, 1, 1);
      ctx.fillStyle = '#2a2232';
      if (gd.fsm.state === 'alarm') { ctx.fillRect(bx + 6, by + 1, 1, 4); ctx.fillRect(bx + 6, by + 6, 1, 1); }
      else for (let i = 0; i < 3; i++) { const on = Math.floor(clock * 4) % 4 > i; if (on) ctx.fillRect(bx + 3 + i * 3, by + 4, 1, 1); }
    }
  }

  // 高解像度の文字(ダメージ数値・FSMラベル)
  function renderUi() {
    uctx.setTransform(dpr, 0, 0, dpr, 0, 0); uctx.clearRect(0, 0, C.W * S, C.H * S);
    const off = FX.offset();
    uctx.save(); uctx.translate(off.x * S, off.y * S);
    uctx.textAlign = 'center'; uctx.textBaseline = 'bottom'; uctx.lineJoin = 'round';
    for (const f of G.floats) {
      const k = f.t / 1.2, rise = (1 - Math.pow(1 - Math.min(1, f.t / 0.8), 2)) * (f.pop ? 8 : 14);
      // 「ポン!」は小さく出てから大きく弾んで縮む
      const pop = f.pop ? (f.t < 0.1 ? 0.4 + f.t / 0.1 * 1.0 : 1.4 - Math.min(0.4, (f.t - 0.1) * 2.5)) : 1 + 0.6 * Math.max(0, 1 - f.t / 0.12);
      uctx.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2.2));
      uctx.font = `bold ${Math.round((f.big ? 7.5 : f.pop ? 6.2 : 5.5) * S * pop)}px "BIZ UDPGothic", "Meiryo", "Yu Gothic UI", "Noto Sans JP", "Noto Sans CJK JP", sans-serif`;
      const X = f.x * T * S, Y = (C.TOP + f.y * T - rise) * S;
      uctx.save(); uctx.translate(X, Y); if (f.pop) uctx.rotate(Math.sin(f.t * 30) * Math.max(0, 0.25 - f.t) * 0.8);
      uctx.lineWidth = Math.max(2, S * 1.6); uctx.strokeStyle = '#1a0d22'; uctx.strokeText(f.text, 0, 0);
      uctx.fillStyle = f.color; uctx.fillText(f.text, 0, 0);
      uctx.restore();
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
    uctx.restore();
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.clearRect(0, 0, C.W * S, C.H * S);
    drawRocketTop();
    FX.drawCoins(tctx, S);
    FX.drawBanners(tctx, S, clock);
    toolLabel();
  }

  // ---------- HUD ----------
  const I = (n) => MN.icon(n);
  const hudEl = $('hud');
  hudEl.innerHTML =
    `<div class="hrow">` +
    `<div class="chip day" data-k="day"><i class="sun"></i><b class="v">1日目</b><span class="sub"></span><span class="boss hidden">ボスの日</span></div>` +
    `<div class="chip" data-k="ap" title="行動ポイント。作業1回で1(ロボの作業範囲の外は2)">${I('ap')}<span class="pips"></span><b class="v">0</b><span class="u"></span></div>` +
    `<div class="chip" data-k="money" title="お金">${I('money')}<b class="v">0</b><span class="u">C</span></div>` +
    `<div class="chip" data-k="power" title="電力(蓄え/上限)">${I('power')}<b class="v">0</b><span class="u"></span><span class="bar"><i></i></span><small></small></div>` +
    `<div class="chip" data-k="water" title="浄水(植えたマスは毎朝1ずつ飲む)">${I('water')}<b class="v">0</b><small></small></div>` +
    `<div class="chip" data-k="fert" title="肥料">${I('fertilizer')}<b class="v">0</b></div>` +
    `<div class="chip" data-k="fuel" title="燃料">${I('fuel')}<b class="v">0</b></div>` +
    `<div class="chip hp" data-k="hp" title="母屋のHP">${I('hp')}<span class="bar"><i></i></span><b class="v">0</b></div>` +
    `<div class="snd" id="snd"><button id="sndBtn" title="ミュート (M)"></button><input id="vol" type="range" min="0" max="100" value="80" title="音量"></div>` +
    `</div><div class="hrow r2">` +
    Object.keys(C.crops).map((k) => `<div class="chip seed${C.crops[k].hybrid ? ' hyb hidden' : ''}${C.crops[k].gold ? ' gold' : ''}" data-k="seed_${k}" title="${C.crops[k].name}のタネ">${MN.sprite(k, 'mini')}<b class="v">0</b></div>`).join('') +
    `<div class="chip" data-k="storage" title="倉庫の野菜">${I('storage')}<span class="lbl">倉庫</span><b class="v">0</b></div>` +
    `<div class="chip" data-k="rocket">${I('rocket')}<span class="lbl v2"></span></div>` +
    `<div class="chip" data-k="kills">${I('kill')}<span class="lbl">撃破</span><b class="v">0</b></div>` +
    `<div class="chip farm hidden" data-k="farm" title="家畜(芝生に放した数/小屋もふくめた数)と、卵・牛乳(ロケットで売れる)">${I('chicken')}<b class="fc">0</b>${I('cow')}<b class="fw">0</b>${I('egg')}<b class="v">0</b>${I('milk')}<b class="fm">0</b></div>` +
    `<div class="chip night hidden" data-k="night">${I('night')}<span class="lbl v2"></span><b class="spd"></b></div>` +
    `</div>`;
  const chips = {};
  hudEl.querySelectorAll('.chip').forEach((c) => (chips[c.getAttribute('data-k')] = c));
  const prevVals = {};
  function setChip(k, val, opt) {
    const c = chips[k]; if (!c) return;
    const v = c.querySelector('.v');
    const txt = opt && opt.text != null ? opt.text : String(val);
    if (v && v.textContent !== txt) v.textContent = txt;
    if (typeof val === 'number' && prevVals[k] != null && prevVals[k] !== val && !(opt && opt.nopop)) {
      const d = val - prevVals[k];
      pulse(k, d);
    }
    prevVals[k] = val;
  }
  function pulse(k, d) {
    const c = chips[k]; if (!c) return;
    c.classList.remove('pop', 'up', 'down'); void c.offsetWidth; c.classList.add('pop', d > 0 ? 'up' : d < 0 ? 'down' : 'up');
    if (d) {
      const f = document.createElement('span'); f.className = 'delta ' + (d > 0 ? 'up' : 'down'); f.textContent = (d > 0 ? '+' : '') + (Math.round(d * 10) / 10);
      c.append(f); setTimeout(() => f.remove && f.remove(), 900);
    }
  }
  function hud() {
    if (!chips.day) return; // HUD の要素が無い(Node のテスト)
    const night = G.phase === 'night' || G.phase === 'reward';
    const dc = chips.day;
    dc.querySelector('.v').textContent = G.day + '日目';
    dc.querySelector('.sub').textContent = 'シーズン' + G.season();
    dc.querySelector('i').className = night ? 'moon' : G.ap === 0 && G.phase === 'day' ? 'dusk' : 'sun';
    dc.querySelector('.boss').classList.toggle('hidden', !G.isBossDay());
    // AP の丸
    const pips = chips.ap.querySelector('.pips'), n = Math.min(12, G.apMax);
    // AP 2 の作業(ロボの範囲の外): 減った2つの丸が赤くなって、重そうにずり落ちる(game.css の .pips i.hv)
    const hvq = G.heavy && G.heavy.seq;
    if (hvq && hud.hvSeq !== hvq) { hud.hvSeq = hvq; hud.hvT = clock; }
    const hv = hvq && G.phase === 'day' && clock - hud.hvT < 1.1 ? G.heavy : null;
    const hv0 = hv ? Math.min(hv.left, n - hv.ap) : -1, on = hv ? Math.min(G.ap, hv0) : G.ap; // 丸が12個を超える時も、最後の2つで見せる
    const ph = Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on' : hv && i >= hv0 && i < hv0 + hv.ap ? 'hv' : ''}"></i>`).join('');
    if (pips.innerHTML !== ph) pips.innerHTML = ph;
    chips.ap.classList.toggle('heavy', !!hv);
    setChip('ap', G.ap, { text: String(G.ap) }); chips.ap.querySelector('.u').textContent = '/' + G.apMax;
    chips.ap.classList.toggle('warn', G.phase === 'day' && G.ap === 0);
    setChip('money', G.money);
    const pw = Math.floor(G.power), cap = G.powerCap();
    setChip('power', pw); chips.power.querySelector('.u').textContent = '/' + cap;
    chips.power.querySelector('.bar i').style.width = Math.round((100 * Math.max(0, G.power)) / cap) + '%';
    const gen = G.count('solar') * C.buildings.solar.gen, use = G.robots.length * C.robotPowerPerDay + G.count('filter') * C.buildings.filter.power;
    chips.power.querySelector('small').textContent = G.phase === 'night' ? `ワナ -${G.nightDemand()}/夜` : `+${gen} -${use}/日`;
    chips.power.classList.toggle('warn', G.phase === 'night' && G.power < 2 && G.nightDemand() > 0);
    const planted = G.crops().length;
    setChip('water', G.water); chips.water.querySelector('small').textContent = '畑' + planted;
    chips.water.classList.toggle('warn', G.water < planted);
    setChip('fert', G.fert); setChip('fuel', G.fuel);
    chips.fuel.classList.toggle('warn', G.fuel < C.rocket.fuel);
    setChip('hp', G.houseHp); chips.hp.querySelector('.bar i').style.width = Math.round((100 * G.houseHp) / G.houseMax) + '%';
    chips.hp.classList.toggle('warn', G.houseHp < 8);
    for (const k of Object.keys(C.crops)) { setChip('seed_' + k, G.seeds[k]); chips['seed_' + k].classList.toggle('zero', G.seeds[k] < 1); if (C.crops[k].hybrid) chips['seed_' + k].classList.toggle('hidden', !(G.seeds[k] > 0)); } // かけあわせはタネがある時だけ
    setChip('storage', G.storage.length);
    const rk = G.rocket.fsm.state === 'idle' ? '発射台' : G.rocket.fsm.state === 'away' ? `${G.rocket.market.name} あと${G.rocket.daysLeft}日` : '…';
    chips.rocket.querySelector('.v2').textContent = rk;
    setChip('kills', G.kills, { nopop: G.phase !== 'night' });
    if (chips.farm && G.goods) { // 家畜と卵・牛乳(はじめて家畜になってから出す)
      const fc = chips.farm, on = !!(G.tamedTotal || G.animals.length || G.goodsCount());
      fc.classList.toggle('hidden', !on);
      if (on) {
        const cnt = (k) => G.animals.filter((a) => a.kind === k).length + '/' + G.animalCount(k);
        const set = (sel, v) => { const el = fc.querySelector(sel); if (el && el.textContent !== v) el.textContent = v; };
        set('.fc', cnt('chicken')); set('.fw', cnt('cow')); set('.fm', String(G.goods.milk || 0));
        setChip('farm', G.goods.egg || 0, { text: String(G.goods.egg || 0) });
      }
    }
    chips.night.classList.toggle('hidden', G.phase !== 'night');
    if (G.phase === 'night') {
      chips.night.querySelector('.v2').textContent = `残りの敵 ${G.spawnQueue.length + G.liveEnemies().length}`;
      const sp = chips.night.querySelector('.spd'), st = (G.speed > 1 ? '▶▶ ' : '▶ ') + G.speed + '倍';
      if (sp.textContent !== st) { sp.textContent = st; sp.className = 'spd s' + G.speed; }
    }
    // トースト
    const toast = $('toast');
    if (G.toastT > 0) {
      if (toast.dataset.seq !== String(G.toastSeq)) { toast.dataset.seq = String(G.toastSeq); toast.textContent = touchMode ? touchText(G.toastMsg) : G.toastMsg; toast.className = 'show ' + (G.toastKind || 'info'); void toast.offsetWidth; toast.classList.add('anim'); }
    } else if (toast.className.indexOf('show') >= 0) toast.className = '';
  }

  // ---------- メモリの吹き出し(1文字ずつ) ----------
  let typed = 0, talkSeq = -1, lastBlip = 0;
  const portrait = $('portrait'), pctx = portrait.getContext('2d');
  function talk() {
    const gd = G.guide, el = $('talk'), tt = $('talkText');
    if (gd.seq !== talkSeq) { talkSeq = gd.seq; typed = 0; lastBlip = 0; }
    const text = touchMode ? touchText(gd.text || '') : gd.text || '';
    const n = Math.min(text.length, Math.floor(typed));
    const shown = text ? text.slice(0, n) : '';
    if (tt.dataset.v !== shown) { tt.dataset.v = shown; tt.innerHTML = shown.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/【([^】]+)】/g, '<b>【$1】</b>') + (n < text.length ? '<span class="caret"></span>' : ''); }
    el.classList.toggle('alarm', !!text && gd.fsm.state === 'alarm'); // 話していない時は赤くしない
    el.classList.toggle('empty', !text);
    el.classList.toggle('more', !!text && n >= text.length && (gd.queue.length > 0 || !gd.sticky));
    // 顔
    pctx.clearRect(0, 0, 16, 16);
    const ref = gd.fsm.anim;
    if (ref && SF.getAnim(ref)) SF.drawSprite(pctx, ref, gd.fsm.t, 8, 15);
    else { pctx.fillStyle = '#80f0ff'; pctx.fillRect(3, 3, 10, 10); pctx.fillStyle = '#2a2232'; pctx.fillRect(9, 6, 2, 2); }
  }
  function talkTick(dt) {
    const gd = G.guide; if (!gd.text) return;
    const before = Math.floor(typed);
    typed += dt * C.juice.typeSpeed;
    if (before < gd.text.length && Math.floor(typed) > before && typed - lastBlip >= 3) { lastBlip = typed; sfx('memori_talk', { volume: 0.35, pitch: 0.9 + Math.random() * 0.3 }); }
  }

  // ---------- 音(ミュート・音量) ----------
  const sndBtn = $('sndBtn'), vol = $('vol');
  const SPK = (m) => `<svg viewBox="0 0 16 16" width="100%" height="100%"><path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>${m ? '<path d="M11 5l4 6M15 5l-4 6" stroke="#ff7a7a" stroke-width="1.6"/>' : '<path d="M11 5.5c1 1.2 1 3.8 0 5M13 4c2 2 2 6 0 8" stroke="currentColor" stroke-width="1.3" fill="none"/>'}</svg>`;
  function syncSnd() {
    const A = SF.audio, m = !A || (A.isMuted && A.isMuted());
    sndBtn.innerHTML = SPK(m); sndBtn.classList.toggle('muted', !!m);
    const gv = A && (A.getVolume || A._getVolume); if (gv) { try { vol.value = Math.round(gv.call(A).master * 100); } catch (e) { /* なし */ } }
    if (!A) sndBtn.title = '音: src/audio.js がありません';
  }
  function toggleMute() { if (SF.audio && SF.audio.toggleMute) { const m = SF.audio.toggleMute(); G.toast(m ? '音を消したメモ(M で戻す)' : '音を出すメモ'); } syncSnd(); }
  sndBtn.onclick = (e) => { e.stopPropagation(); toggleMute(); };
  vol.oninput = () => { if (SF.audio && SF.audio.setVolume) SF.audio.setVolume({ master: vol.value / 100 }); };
  syncSnd();
  // BGM: 場面ごとに切り替え
  let bgmNow = undefined;
  function bgm() {
    let want = null;
    if (G.phase === 'title') want = 'title';
    else if (G.phase === 'day') want = G.ap === 0 || nightHover ? 'dusk' : 'day';
    else if (G.phase === 'night') want = G.bossAlive ? 'boss' : 'night';
    else if (G.phase === 'reward') want = 'reward';
    else if (G.phase === 'over') want = 'gameover';
    if (want !== bgmNow) { bgmNow = want; try { if (SF.audio && SF.audio.bgm) SF.audio.bgm(want); } catch (e) { /* 音のエラーは無視 */ } }
  }
  let unlocked = false;
  function unlock() { if (unlocked) return; unlocked = true; try { if (SF.audio && SF.audio.unlock) SF.audio.unlock(); } catch (e) { /* なし */ } bgmNow = undefined; }
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  // ---------- ツールバー ----------
  const TOOLS = [['till', '耕す', 'Q', 'till'], ['fert', '肥料', 'W', 'fertilizer'], ['plant', 'タネまき', 'E', 'plant'], ['harvest', '収穫', 'R', 'harvest'], ['build', '建設', 'B', 'build']];
  // スマホの縦の列(.mob)では短い名前を出す(button の data-short → CSS の ::after)
  const SHORT = { till: '耕す', fert: '肥料', plant: 'タネ', harvest: '収穫', build: '建設', rocket: '出荷', refine: '精製', clone: 'クローン', buyfert: '肥料購入', bulk: 'まとめ収穫', night: '夜にする' };
  // まとめて収穫(bulk): 完熟の野菜をいっぺんに(AP 0)。G キー(Shift+G で育った野菜も全部)
  const CMDS = [['rocket', 'ロケット出荷', 'rocket'], ['refine', '精製', 'refine'], ['clone', 'クローン', 'clone'], ['buyfert', '肥料購入 ' + C.fertPrice + 'C', 'fertilizer'], ['bulk', 'まとめて収穫', 'harvest'], ['night', '夜にする', 'night']];
  let lastBar = '';
  const cropNm = (k) => (!C.crops[k] ? '' : SF.breed ? SF.breed.name(k) : C.crops[k].name); // 品種改良の名前(「やや大きいルナカブ」)
  function toolbar() {
    // 夜はお金(撃破の賞金で何度も変わる)をキーに入れない: 作り直すとクリック中のボタンが入れ替わり、速度ボタンのクリックが消える
    const ripeN = G.phase === 'day' ? G.bulkTargets(false).length : 0, grownN = G.phase === 'day' ? G.bulkTargets(true).length : 0;
    const key = [G.phase, tool, toolArg, G.speed, ripeN, grownN, G.phase === 'day' ? G.money : '', G.unlocked.join(), JSON.stringify(G.seeds), touchMode, JSON.stringify(G.breed || ''), JSON.stringify(G.barn || '')].join('|');
    if (key === lastBar) return; lastBar = key;
    MN.hideBuildPop();
    const day = G.phase === 'day';
    const tb = $('tools'); tb.innerHTML = '';
    for (const [id, name, k, ic] of TOOLS) { const b = btn(tb, `${I(ic)}<span class="tl">${name}</span><kbd>${k}</kbd>`, () => setTool(tool === id ? null : id), !day, tool === id); b.dataset.tool = id; b.dataset.short = SHORT[id]; }
    // タッチ: 右クリック / Esc の代わりに、道具をしまう ✕ ボタン
    if (touchMode) { const b = btn(tb, '<i class="ic xic">✕</i><span class="tl">しまう</span>', () => setTool(null), !day || !tool, false); b.dataset.cmd = 'cancel'; b.dataset.short = 'しまう'; b.classList.add('cancel'); if (tool) b.classList.add('armed'); }
    tb.append(Object.assign(document.createElement('span'), { className: 'gap' }));
    // 連続で置ける案内(下の段は建物のボタンでいっぱいなので、盤面の下に小さな札で出す)
    let ch = $('chainTip');
    if (!ch) { ch = Object.assign(document.createElement('div'), { id: 'chainTip' }); $('stage').append(ch); }
    const chain = day && CHAIN[tool];
    if (chain) { const nm = tool === 'plant' ? cropNm(toolArg) : tool === 'build' ? (C.buildings[toolArg] || {}).name : tool === 'pasture' ? animNm(toolArg) : CHAIN[tool][1]; ch.innerHTML = `${I(CHAIN[tool][0])}<b>${nm || ''}</b> ${CHAIN[tool][2]}・` + (touchMode ? '<b class="x">✕</b>で解除' : '<kbd>Esc</kbd>/<kbd>右クリック</kbd>で解除') + '<span class="miss"></span>'; }
    ch.className = chain ? 'chain show' : 'chain';
    for (const [id, name, ic] of CMDS) {
      if (id === 'bulk') { const g = btn(tb, `${I(ic)}<span class="tl">${name}</span>${ripeN ? `<b class="bulkn">${ripeN}</b>` : ''}<kbd>G</kbd>`, () => cmd(ripeN ? 'bulk' : 'bulkAll'), !day || !grownN, false); g.title = ripeN ? '完熟の野菜' + ripeN + 'つをいっぺんに収穫(AP 0)。Shift+G で育った野菜も全部' : grownN ? '完熟はまだ。押すと育った野菜' + grownN + 'つを全部収穫' : '収穫できる野菜がない'; g.dataset.cmd = 'bulk'; g.dataset.short = SHORT.bulk; if (ripeN) g.classList.add('ready'); continue; }
      const b = btn(tb, `${I(ic)}<span class="tl">${name}</span>${id === 'night' ? '<kbd>N</kbd>' : ''}`, () => cmd(id), !day);
      b.dataset.cmd = id; b.dataset.short = SHORT[id];
      if (id === 'night') { b.classList.add('night'); hov(b, () => (nightHover = true), () => (nightHover = false)); }
    }
    const sub = $('sub'); sub.innerHTML = '';
    if (G.phase === 'night') {
      sub.append(Object.assign(document.createElement('span'), { className: 'lbl', textContent: '夜の速度' }));
      C.nightSpeeds.forEach((sp, i) => { const b = btn(sub, `<b>${sp}倍</b><kbd>${i + 1}</kbd>`, () => { G.setSpeed(sp); lastBar = ''; }, false, G.speed === sp); b.classList.add('spd'); b.dataset.spd = sp; });
      sub.append(Object.assign(document.createElement('span'), { className: 'hint', textContent: touchMode ? 'ワナをタップで情報と優先ターゲット。' : 'キー 1〜4 で速度。ワナをクリックで情報と優先ターゲット。' }));
    } else if (tool === 'plant') {
      const BR = SF.breed;
      for (const k of G.cropKeys()) { const c = C.crops[k]; btn(sub, `${MN.sprite(k, 'mini')}${cropNm(k)}<b class="n">×${G.seeds[k]}</b><small>${BR ? BR.days(k) : c.days}日・${BR ? BR.basePrice(k) : c.price}C${BR && BR.bonusText(k) ? '(' + BR.bonusText(k) + ')' : ''}・${C.soilNames[c.soil]}</small>`, () => { toolArg = k; lastBar = ''; sfx('ui_select'); }, G.seeds[k] < 1, toolArg === k).dataset.crop = k; }
      if (BR) { const n = BR.total(), b = btn(sub, `${I('seed')}品種改良${n ? `<b class="n">●${n}</b>` : ''}<small>K</small>`, () => BR.open(toolArg), false, false); b.dataset.cmd = 'breed'; b.classList.add('brdbtn'); }
    } else if (tool === 'pasture') { // 家畜を放す(続けて芝生をクリック)
      for (const k of Object.keys(C.livestock.kinds)) btn(sub, `${MN.sprite(k + '.idle', 'mini')}${animNm(k)}<b class="n">×${(G.barn && G.barn[k]) | 0}</b><small>芝生に放す</small>`, () => { toolArg = k; lastBar = ''; sfx('ui_select'); }, !(G.barn && G.barn[k] > 0), toolArg === k).dataset.animal = k;
    } else if (tool === 'build') {
      for (const k of C.buildMenu) {
        const d = C.buildings[k], locked = d.kind === 'trap' && !G.unlocked.includes(k);
        const b = btn(sub, `${MN.sprite(k, 'mini')}${d.name}<small>${locked ? '未解放' : d.cost + 'C'}</small>`, () => { toolArg = k; lastBar = ''; sfx('ui_select'); }, locked || G.money < d.cost, toolArg === k);
        b.dataset.b = k; b.classList.add('bb'); // 値段は右上の札(1行に収める)
        hov(b, () => MN.buildPop(b, k), () => MN.hideBuildPop()); // タッチでは長押しで性能カード
      }
    } else if (day) sub.append(Object.assign(document.createElement('span'), { className: 'hint', textContent: tool === 'harvest' ? '育った作物を【ダブルクリック】で収穫。Esc で解除。' : tool === 'home' ? (G.robots[toolArg] ? G.robotName(G.robots[toolArg]) : 'ロボ') + 'の新しい持ち場をクリック(AP なし)。まわり' + C.rules.robotRadius + 'マスの作業が AP 1 になる。Esc で解除。' : tool ? '' : 'マスをクリックでできること一覧、道具を選ぶと続けて置ける。育った作物は【ダブルクリック】で収穫。Esc で解除。M で音。' }));
    if (mob) stripFollow(sub);
  }
  // スマホ: 選択肢の帯が横にはみ出す時は、選んでいるボタン(チュートリアル中は押してほしいボタン)が見える所までスクロール
  function stripFollow(sub) {
    if (sub.scrollWidth <= sub.clientWidth + 2) return;
    let el = sub.querySelector('button.on');
    const tu = SF.tut;
    if (tu && tu.active) { try { const st = tu.steps[tu.idx], tg = st && st.target && st.target(); const e = tg && tg.sel && sub.querySelector(tg.sel); if (e) el = e; } catch (err) { /* なし */ } }
    if (!el) return;
    const a = el.offsetLeft, w = el.offsetWidth;
    if (a < sub.scrollLeft + 4 || a + w > sub.scrollLeft + sub.clientWidth - 4) sub.scrollLeft = Math.max(0, a - (sub.clientWidth - w) / 2);
  }
  function btn(parent, html, fn, disabled, on) {
    const b = document.createElement('button'); b.innerHTML = html; b.disabled = !!disabled; if (on) b.classList.add('on');
    b.onclick = fn; parent.append(b); return b;
  }
  function setTool(t, arg) {
    if (t !== tool) sfx(t ? 'ui_select' : 'ui_close', { volume: 0.5 });
    // 'home' = ロボの持ち場を動かす(arg = ロボの番号。game-menu.js の【持ち場を動かす】から)
    tool = t; toolArg = t === 'plant' ? (G.cropKeys().find((k) => G.seeds[k] > 0) || null) : t === 'build' ? (toolArg && C.buildings[toolArg] ? toolArg : 'solar') : t === 'home' ? (arg | 0) : t === 'pasture' ? (arg || Object.keys(C.livestock.kinds).find((k) => G.barn && G.barn[k] > 0) || null) : null;
    lastBar = '';
  }
  // 連続で置く: タネまき・建設は置いたあとも同じ道具と種類のまま(続けてクリックで次のマスへ)。
  // タネ・AP・お金が足りなくなったら道具をしまう。Esc / 右クリックでも解除。
  // 続けて使える道具: [アイコン, 名前, 札の文]
  const CHAIN = { till: ['till', '耕す', '連続で耕せます'], fert: ['fertilizer', '肥料', '連続でまけます'], plant: ['plant', '', '連続で置けます'], build: ['build', '', '連続で置けます'], pasture: ['chicken', '', '芝生に連続で放せます'] };
  const animNm = (k) => (C.livestock.kinds[k] ? C.livestock.kinds[k].name : '');
  // 道具そのものが使えない(どのマスでも同じ)時は、今までどおりトーストで知らせる。それ以外(そのマスだけだめ)は ✕ を出して飛ばす
  function toolStuck() {
    if (G.ap < 1) return true;
    if (tool === 'fert' && G.fert < 1) return true;
    if (tool === 'plant' && !(G.seeds[toolArg] > 0)) return true;
    if (tool === 'pasture' && !(G.barn && G.barn[toolArg] > 0)) return true;
    const d = tool === 'build' && C.buildings[toolArg];
    return !!(d && (G.money < d.cost || (d.kind === 'trap' && !G.unlocked.includes(toolArg))));
  }
  let missT = 0;
  function miss(t, err) {
    misses.push({ x: t.x, y: t.y, t0: clock });
    sfx('ui_deny', { volume: 0.3 });
    const m = document.querySelector('#chainTip .miss');
    if (m) { m.textContent = '✕ ' + err.replace(/メモ[。!]?/g, '').replace(/。$/, ''); m.classList.remove('on'); void m.offsetWidth; m.classList.add('on'); clearTimeout(missT); missT = setTimeout(() => m.classList.remove('on'), 2600); }
  }
  function keepPlacing() {
    if (!CHAIN[tool]) return;
    let why = null;
    if (G.ap < 1) why = 'APがなくなったメモ。';
    else if (tool === 'fert' && G.fert < 1) why = '肥料がなくなったメモ。';
    else if (tool === 'plant' && !(G.seeds[toolArg] > 0)) why = cropNm(toolArg) + 'のタネがなくなったメモ。';
    else if (tool === 'pasture' && !(G.barn && G.barn[toolArg] > 0)) why = '小屋の' + animNm(toolArg) + 'がいなくなったメモ。';
    else if (tool === 'build' && C.buildings[toolArg] && G.money < C.buildings[toolArg].cost) why = 'お金が足りなくなったメモ。';
    if (!why) return;
    const warn = G.toastKind === 'warn' && G.toastT > 2.9 ? G.toastMsg : ''; // 今の作業で出た注意(電線が届かない など)は残す
    setTool(null); G.toast(why + '道具をしまったメモ。' + (warn ? ' ' + warn : ''), warn ? 'warn' : 'info');
  }
  // メニュー(右クリック)からまいた・建てた時も、そのまま同じものを続けて置けるように道具を持つ
  function hold(t, arg) {
    if (G.phase !== 'day' || !CHAIN[t]) return;
    const was = tool === t && toolArg === arg;
    tool = t; toolArg = arg; lastBar = '';
    keepPlacing();
    if (tool === t && !was && !(G.toastKind === 'warn' && G.toastT > 2.9)) G.toast((t === 'plant' ? (C.crops[arg] ? cropNm(arg) + 'をまいたメモ。' : '') : t === 'build' ? (C.buildings[arg] ? C.buildings[arg].name + 'を建てたメモ。' : '') : t === 'pasture' ? animNm(arg) + 'を放したメモ。' : t === 'till' ? '耕したメモ。' : '肥料をまいたメモ。') + (t === 'till' || t === 'fert' ? '道具を持ったままだから、続けてクリックで' + (t === 'till' ? '耕せる' : 'まける') + 'メモ(Esc / 右クリックで解除)' : '続けてクリックで同じものを置けるメモ(Esc / 右クリックで解除)'));
  }
  function cmd(id) {
    if (id === 'night') { setTool(null); MN.close(true); nightHover = false; G.startNight(); }
    if (id === 'refine') G.refine();
    if (id === 'clone') G.makeClone();
    if (id === 'buyfert') G.buyFert();
    if (id === 'bulk' || id === 'bulkAll') G.bulkHarvest(id === 'bulkAll');
    if (id === 'rocket') { const e = G.checkRocket(); if (e) G.toast(e, 'err'); else rocketModal(); }
    lastBar = '';
  }

  // ---------- ダイアログ ----------
  let modalKey = '';
  function modal(html, key) {
    const m = $('modal');
    if (!html) { if (modalKey) { m.classList.add('hidden'); modalKey = ''; } return; }
    if (modalKey === key) return; modalKey = key;
    m.innerHTML = '<div class="box">' + html + '</div>'; m.classList.remove('hidden');
    sfx('ui_open');
  }
  function onClick(sel, fn) { const el = $('modal').querySelectorAll(sel); el.forEach((e, i) => (e.onclick = () => fn(i))); }
  function rocketModal() {
    const { items, value } = G.rocketInfo();
    // 品種改良した野菜は名前ごとに数える。重さがふつう(1)でない野菜があれば「積める重さ」で出す
    const cnt = {}, BR = SF.breed; let odd = false;
    for (const it of items) { const nm = BR ? BR.itemName(it) : C.crops[it.crop].name, key = it.crop + '|' + nm; (cnt[key] = cnt[key] || { k: it.crop, nm, n: 0 }).n++; if (BR && BR.load(it.tr) !== 1) odd = true; }
    const w = BR ? Math.round(items.reduce((a, it) => a + BR.load(it.tr), 0) * 10) / 10 : items.length;
    modal(`<h2>${I('rocket')} ロケット出荷</h2><p>積む野菜: ${Object.values(cnt).map((o) => MN.sprite(o.k, 'mini') + o.nm + '×' + o.n).join('、')}(${odd ? '重さ ' + w + ' / ' + C.rocket.capacity : '最大' + C.rocket.capacity + '個'})</p>
      ${G.goodsCount && G.goodsCount() ? `<p>冷蔵コンテナ: ${MN.icon('egg')}${MN.icon('milk')}${G.goodsText()}(積める数は減らない・${G.goodsValue()}C〜)</p>` : ''}<p>燃料${C.rocket.fuel}・1AP を使います。どの市場へ?</p><div class="cards">` +
      C.rocket.markets.map((m) => `<button class="card mk"><b>${m.name}</b>往復${m.days}日<br>見込み <span class="big">${Math.round((value + (G.goodsValue ? G.goodsValue() : 0)) * m.mult)}C</span></button>`).join('') +
      `</div><button class="big cancel">やめる</button>`, 'rocket');
    G.modalOpen = 'rocket';
    onClick('.mk', (i) => { modal(null); G.modalOpen = null; G.launch(C.rocket.markets[i].id); });
    onClick('.cancel', () => { modal(null); G.modalOpen = null; });
  }
  function modals() {
    if (G.modalOpen === 'rocket') return;
    if (G.phase === 'title') {
      modal(`<div class="logo">SPACE FARM</div><h1>スペースファーム</h1><p>荒れた星で野菜を育て、ロケットで売り、夜は害獣から母屋を守る。</p>
        <p class="dim">作業ロボ「タガヤ1号」と解説ロボ「メモリ」の宇宙農場プロトタイプ</p><button class="big start">はじめる</button><button class="big howto">あそびかた</button>
        <p class="keys tkeys"><span><b>タップ</b> できること一覧</span> <span><b>ダブルタップ</b> 収穫</span> <span><b>長押し</b> マスの情報</span> <span><b>✕</b> 道具をしまう</span></p>
        <p class="keys mkeys"><kbd>クリック</kbd> できること一覧 <kbd>ダブルクリック</kbd> 収穫 <kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd><kbd>B</kbd> 道具 <kbd>N</kbd> 夜にする <kbd>H</kbd> 説明 <kbd>M</kbd> 音 <kbd>F1</kbd> デバッグ</p>`, 'title');
      onClick('.start', () => { modal(null); G.newRun(); lastBar = ''; if (SF.help) SF.help.onStart(); });
      onClick('.howto', () => { if (SF.help) SF.help.openIntro(); });
    } else if (G.phase === 'reward' && G.rewardT > 0) {
      modal(null); // 「シーズンクリア」のバナーを見せてから
    } else if (G.phase === 'reward') {
      modal(`<h2>シーズン${G.season()} クリア!報酬をひとつ選ぶメモ</h2><div class="cards">` +
        G.rewardChoices.map((r) => `<button class="card rw"><b>${r.name}</b>${r.desc}</button>`).join('') + '</div>', 'reward' + G.day);
      onClick('.rw', (i) => { modal(null); G.takeReward(G.rewardChoices[i]); lastBar = ''; });
    } else if (G.phase === 'over') {
      const r = G.result;
      modal(`<h2>母屋がこわれた…ゲームオーバー</h2><table>
        <tr><td>生き延びた日数</td><td>${r.days}日</td></tr><tr><td>売上の合計</td><td>${r.sales}C</td></tr>
        <tr><td>倒した敵</td><td>${r.kills}匹(ボス${r.bosses})</td></tr><tr><td>研究ポイント</td><td>${r.research}(日数+ボス×${C.researchPerBoss})</td></tr></table>
        <p class="dim">「研究ポイントで次のランを強化」は未実装メモ。</p><button class="big again">もう一度</button>`, 'over');
      onClick('.again', () => { modal(null); G.newRun(); lastBar = ''; if (SF.help) SF.help.onStart(); });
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
  const playing = () => G.phase === 'day' || G.phase === 'night';
  let swallow = false;
  // タッチのあとにブラウザが出すマウスの互換イベント(click / dblclick / contextmenu / mousemove)は、タッチの処理と二重にならないよう無視する
  const fromTouch = (e) => (e && e.pointerType === 'touch') || performance.now() - lastTouchT < 700;
  cv.addEventListener('mousemove', (e) => { if (fromTouch(e)) return; hover = tileAt(e); mouse = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('mouseleave', (e) => { if (fromTouch(e)) return; hover = null; mouse = null; });
  document.addEventListener('mousedown', (e) => {
    if (MN.isOpen() && !MN.contains(e.target)) { MN.close(); if (e.target === cv && e.button === 0) swallow = true; }
  }, true);
  $('stage').addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (fromTouch(e)) return; // スマホの長押しは情報カード(下のタッチの処理)
    if (G.phase === 'day' && tool) { setTool(null); return; } // 道具を持っている時の右クリックは「解除」(連続で置くのをやめる)
    const t = tileAt(e); if (!t || !playing() || G.modalOpen) return;
    MN.open(t.x, t.y, e.clientX, e.clientY);
  });
  // 収穫は【ダブルクリック】(道具なし・収穫の道具のとき)。1回のクリックでは収穫しない(うっかり収穫しないように)。
  // 作物を1回クリックすると、少し待ってから情報メニューを開く(そのあいだに2回目が来たら開かずに収穫)
  let clickWait = null, lastPlaced = null;
  const later = (fn) => { clearTimeout(clickWait); clickWait = setTimeout(() => { clickWait = null; fn(); }, laterMs); };
  let laterMs = 260; // タッチのダブルタップは少し長めに待つ(DBL_TAP_MS と同じ)
  const ripeAt = (tl) => !!(tl && tl.c && (tl.c.fsm.state === 'grown' || tl.c.fsm.state === 'ripe'));
  // マスを1回押した時(マウスの click / タッチのタップ)。detail = 何回目の連打か(2 = ダブル)
  function tapTile(t, cx, cy, detail) {
    if (!t || !playing()) return;
    const tl = G.tile(t.x, t.y);
    if (G.phase === 'day' && tool === 'harvest') {
      if (detail >= 2) return; // 2回目は dblclick で収穫
      if (ripeAt(tl)) later(() => { if (G.phase === 'day' && tool === 'harvest') G.toast('収穫は【ダブルクリック】メモ!'); });
      else { G.act('harvest', t.x, t.y); lastBar = ''; } // 収穫できない理由を出す
      return;
    }
    if (G.phase === 'day' && tool) {
      if (detail >= 2 && lastPlaced && lastPlaced.x === t.x && lastPlaced.y === t.y) return; // 同じマスをすばやく2回押しても「もう置いてある」と怒らない
      const err = CHAIN[tool] && G.check(tool, t.x, t.y, toolArg);
      if (err && !toolStuck()) { miss(t, err); lastPlaced = null; return; } // 置けないマスは ✕ を出して飛ばす(道具はそのまま)
      const done = G.act(tool, t.x, t.y, toolArg); lastBar = ''; lastPlaced = done ? t : null;
      if (done) keepPlacing();
      return;
    }
    // 道具を持っていない時は【左クリック】でそのマスのアクションメニューを開く(右クリックでも同じ)
    if (G.modalOpen) return;
    if (tl.b && tl.b.fsm && tl.b.fsm.entityId === 'trap') { if (MN.selected()) MN.deselect(); MN.open(t.x, t.y, cx, cy); return; } // 情報パネルはメニューの【情報】から(2枚重ねない)
    if (MN.selected()) MN.deselect();
    if (tl.c && G.phase === 'day') { if (detail < 2) later(() => { if (G.phase === 'day' && !tool && !MN.isOpen() && G.tile(t.x, t.y).c) MN.open(t.x, t.y, cx, cy); }); }
    else MN.open(t.x, t.y, cx, cy);
  }
  // ダブルクリック / ダブルタップ = 収穫
  function dblTile(t) {
    clearTimeout(clickWait); clickWait = null;
    if (!t || G.phase !== 'day' || G.modalOpen || (tool && tool !== 'harvest')) return;
    if (!G.tile(t.x, t.y).c) return;
    if (MN.isOpen()) MN.close();
    G.act('harvest', t.x, t.y); lastBar = '';
  }
  cv.addEventListener('click', (e) => {
    if (fromTouch(e)) return;
    if (swallow) { swallow = false; return; }
    tapTile(tileAt(e), e.clientX, e.clientY, e.detail);
  });
  cv.addEventListener('dblclick', (e) => { if (fromTouch(e)) return; dblTile(tileAt(e)); });

  // ---------- タッチ(スマホ・タブレット) ----------
  // タップ = 左クリック、ダブルタップ = 収穫(ダブルクリック)、長押し(LONG_MS)= マスの情報カード(マウスを乗せた時の代わり)。
  // 2本指は何もしない。押したマスは hover として残す(建物の電気・水の流れ、チュートリアルの「乗せる」もタップで見られる)。
  const LONG_MS = 450, DBL_TAP_MS = 330, MOVE_PX = 12;
  let tp = null, lastTap = null, lpTimer = 0;
  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* なし */ } };
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault(); // マウスの互換イベント(mousedown など)を出さない・文字選択しない
    lastTouchT = performance.now(); setTouch(true); mouse = null;
    if (tp) { tp.multi = true; clearTimeout(lpTimer); return; } // 2本目の指
    const t = tileAt(e);
    tp = { id: e.pointerId, x: e.clientX, y: e.clientY, clientX: e.clientX, clientY: e.clientY, moved: false, long: false, multi: false };
    if (t && !MN.isOpen()) hover = t;
    clearTimeout(lpTimer); lpTimer = setTimeout(longPress, LONG_MS);
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    if (!tp || e.pointerId !== tp.id) return;
    if (!tp.moved && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > MOVE_PX) { tp.moved = true; clearTimeout(lpTimer); }
    if (tp.moved && !tp.long && !MN.isOpen()) { const t = tileAt(e); if (t) hover = t; } // 指をすべらせるとカーソルがついてくる(離しても何もしない)
  });
  const endTouch = (e, cancel) => {
    if (!tp || e.pointerId !== tp.id) return;
    clearTimeout(lpTimer); lastTouchT = performance.now();
    const p = tp; tp = null;
    if (cancel || p.moved || p.long || p.multi) return;
    touchTap(p);
  };
  cv.addEventListener('pointerup', (e) => endTouch(e, false));
  cv.addEventListener('pointercancel', (e) => endTouch(e, true));
  function touchTap(p) {
    if (MN.isOpen()) { MN.close(); lastTap = null; return; } // メニューの外をタップ = 閉じるだけ(マウスと同じ)
    const t = tileAt(p); if (!t) return;
    hover = t;
    const now = performance.now();
    const dbl = !!(lastTap && now - lastTap.time < DBL_TAP_MS && lastTap.t.x === t.x && lastTap.t.y === t.y);
    lastTap = dbl ? null : { time: now, t };
    laterMs = DBL_TAP_MS;
    tapTile(t, p.x, p.y, dbl ? 2 : 1);
    if (dbl) dblTile(t);
    laterMs = 260;
  }
  // 長押し: マスの情報カードを指の上に出す(次にどこかを触るまで残る)
  function longPress() {
    const p = tp; if (!p || p.moved || p.multi) return;
    p.long = true;
    const t = tileAt(p); if (!t || G.phase === 'title') return;
    if (MN.isOpen()) MN.close(true);
    hover = t; buzz(12);
    mouse = { x: p.x, y: p.y - 70 };
    MN.tip(0.3, hover, mouse);
    const tip = $('tip'), st = $('stage').getBoundingClientRect();
    if (tip && tip.className !== 'hidden') { // 指でかくれないよう、指の上(入らなければ下)に置く
      const h = tip.offsetHeight || 80;
      mouse = { x: p.x, y: p.y - h - 46 >= st.top ? p.y - h - 46 : p.y + 30 };
      tip.style.top = Math.max(4, mouse.y - st.top + 18) + 'px';
    }
  }
  // 盤面の外のボタンなど: 長押しで「マウスを乗せた時」の表示(建設ボタンの性能カード・建設メニューのワナのレーダー・夜にする のにおい範囲)。
  // 長押しのあとの click は捨てる(建ててしまわない)。次にどこかを触ると「離れた」ことにする
  let lpEl = null, lpT = 0, lpAt = 0, lpStart = null;
  function hovTarget(el) {
    for (let i = 0; el && i < 6 && el !== document.body; i++, el = el.parentElement) if (el !== cv && (el._lpEnter || typeof el.onmouseenter === 'function')) return el;
    return null;
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    lastTouchT = performance.now(); setTouch(true);
    if (e.target !== cv) { mouse = null; }
    if (lpEl) { const el = lpEl, f = el._lpLeave || el.onmouseleave; lpEl = null; if (f) try { f.call(el, {}); } catch (err) { /* なし */ } }
    clearTimeout(lpT); lpStart = null;
    const el = e.target === cv ? null : hovTarget(e.target); if (!el) return;
    lpStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    lpT = setTimeout(() => { lpEl = el; lpAt = performance.now(); buzz(12); const f = el._lpEnter || el.onmouseenter; if (f) try { f.call(el, {}); } catch (err) { /* なし */ } }, LONG_MS);
  }, true);
  document.addEventListener('pointermove', (e) => { if (lpStart && e.pointerId === lpStart.id && Math.hypot(e.clientX - lpStart.x, e.clientY - lpStart.y) > MOVE_PX) { clearTimeout(lpT); lpStart = null; } }, true);
  const lpEnd = (e) => { if (e.pointerType !== 'touch') return; lastTouchT = performance.now(); clearTimeout(lpT); lpStart = null; };
  document.addEventListener('pointerup', lpEnd, true);
  document.addEventListener('pointercancel', lpEnd, true);
  document.addEventListener('click', (e) => { if (lpAt && performance.now() - lpAt < 1500 && fromTouch(e)) { lpAt = 0; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('contextmenu', (e) => { if (touchMode && fromTouch(e)) e.preventDefault(); }, true);
  $('talk').addEventListener('click', () => { const gd = G.guide; if (typed < (gd.text || '').length) typed = 9999; else if (!gd.sticky) gd.textT = 0; });
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('button')) sfx('ui_click', { volume: 0.5 }); }, true);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1') { e.preventDefault(); toggleDebug(); return; }
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
    if (MN.key(e)) { e.preventDefault(); return; }
    if (e.key === 'Escape') { if (G.modalOpen === 'rocket') { modal(null); G.modalOpen = null; return; } if (tool) { setTool(null); return; } MN.deselect(); return; }
    if (!playing()) return;
    if (MN.infoKey(e)) return;
    const k = e.key.toUpperCase();
    const t = TOOLS.find((x) => x[2] === k); if (t && G.phase === 'day') setTool(tool === t[0] ? null : t[0]);
    if (k === 'N' && G.phase === 'day') cmd('night');
    if (k === 'G' && G.phase === 'day') cmd(e.shiftKey ? 'bulkAll' : 'bulk');
    if (G.phase === 'night' && /^[1-4]$/.test(e.key)) { G.setSpeed(C.nightSpeeds[+e.key - 1]); lastBar = ''; }
  });
  const db = document.createElement('button'); db.id = 'dbgBtn'; db.textContent = 'デバッグ'; db.onclick = toggleDebug; document.body.append(db);

  // 画面いっぱいに広げる(小数倍)。下のツールバーは --u(= S/2)で一緒に大きくなるので、その高さ(S=2 の時 TB px)も含めて決める。
  const TB = 72, MARGIN = 8;
  // 画面の端のノッチ・ホームバーの分(viewport-fit=cover の時の env(safe-area-inset-*))
  let safeProbe = null;
  function safeInsets() {
    if (!safeProbe) { safeProbe = document.createElement('div'); safeProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(safeProbe); }
    const cs = getComputedStyle(safeProbe), n = (v) => parseFloat(v) || 0;
    return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
  }
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const W = window.innerWidth, H = window.innerHeight;
    const root = document.documentElement.style;
    mob = MQ === '1' || (MQ !== '0' && touchMode && Math.min(W, H) <= 700);
    html.classList.toggle('mob', mob); html.classList.toggle('touch', touchMode);
    html.classList.toggle('portrait', mob && H > W * 1.05);
    let s;
    if (mob) {
      // スマホ横持ち: 盤面は高さいっぱい、左右に道具・コマンドの列(--rail)。HUD・メモリ・下の選択肢は盤面に重ねる
      const ins = safeInsets(), w = W - ins.l - ins.r, h = H - ins.t - ins.b;
      const rail = Math.round(Math.max(58, Math.min(84, w * 0.088))), gap = 4;
      s = Math.min((w - rail * 2 - gap * 2 - 4) / C.W, (h - 4) / C.H);
      root.setProperty('--rail', rail + 'px'); root.setProperty('--gap', gap + 'px');
      s = Math.max(0.5, Math.floor(s * dpr * 30) / 30 / dpr);
    } else {
      s = Math.min((W - MARGIN * 2) / C.W, (H - MARGIN * 2) / (C.H + TB / 2));
      // 盤面の大きさが画面のピクセルちょうどになるように(480 と 270 の公約数 30 で丸める)
      s = Math.max(1, Math.floor(s * dpr * 30) / 30 / dpr);
    }
    S = s;
    root.setProperty('--s', S);
    // 文字: スマホでは盤面の倍率が小さい(1.2 前後)ので、文字とボタンは最低限の大きさ(本文 12〜13px)を守る
    if (mob) { root.setProperty('--u', Math.max(S / 2, 0.9)); root.setProperty('--t', Math.max(S * 1.15, 2.25)); }
    else { root.setProperty('--u', S / 2); root.removeProperty('--t'); }
    // #cv は整数倍(K)で持って、表示はぴったりならドットのまま、半端なら少しだけなめらかに縮める
    const real = S * dpr; K = Math.max(1, Math.min(8, Math.ceil(real - 0.01)));
    if (cv.width !== C.W * K) { cv.width = C.W * K; cv.height = C.H * K; }
    cv.style.imageRendering = Math.abs(real - K) < 0.01 ? 'pixelated' : 'auto';
    ui.width = Math.round(C.W * S * dpr); ui.height = Math.round(C.H * S * dpr); top.width = ui.width; top.height = ui.height;
    if (mob) placeStrip();
  }
  // 盤面の下に重ねる選択肢の帯(#sub: タネ・建物・夜の速度)の位置。#stage の画面上の位置から決める
  function placeStrip() {
    const st = $('stage').getBoundingClientRect(), root = document.documentElement.style;
    root.setProperty('--stL', Math.round(st.left) + 'px'); root.setProperty('--stW', Math.round(st.width) + 'px');
    root.setProperty('--stB', Math.round(window.innerHeight - st.bottom) + 'px');
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => { resize(); setTimeout(resize, 250); setTimeout(resize, 700); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => resize());

  // ---------- 全画面・横向き(スマホ) ----------
  const fsEl = document.documentElement;
  const canFs = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function goFull() {
    try {
      if (isFs()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      const p = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl, { navigationUI: 'hide' });
      const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => { /* できない端末もある */ }); } catch (e) { /* なし */ } };
      if (p && p.then) p.then(lock).catch(() => { /* なし */ }); else lock();
    } catch (e) { /* なし */ }
    setTimeout(resize, 300);
  }
  if (canFs) {
    const fb = document.createElement('button'); fb.id = 'fsBtn'; fb.title = '全画面'; fb.innerHTML = '<svg viewBox="0 0 16 16" width="100%" height="100%"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>';
    fb.onclick = (e) => { e.stopPropagation(); goFull(); };
    const row = hudEl.querySelector('.hrow'); if (row) row.append(fb);
    const rf = $('rotFs'); if (rf) { rf.classList.remove('hidden'); rf.onclick = goFull; }
    document.addEventListener('fullscreenchange', () => setTimeout(resize, 100));
  }
  // メモリの吹き出しを小さくする(スマホ)
  {
    const tb = document.createElement('button'); tb.id = 'talkMin'; tb.title = 'メモリの吹き出しを小さく / 大きく'; tb.textContent = '▾';
    tb.onclick = (e) => { e.stopPropagation(); const on = !html.classList.contains('talkmin'); html.classList.toggle('talkmin', on); tb.textContent = on ? '▴' : '▾'; };
    $('talk').append(tb);
  }
  // ページの拡大・スクロール・引っぱって更新を止める(タッチの時)。中身がスクロールする所(ヘルプ・メニューなど)はそのまま
  const SCROLLERS = '.gbody, .gpanel, #modal .box, .menu, .flyout, #info, #sub, #talk .tbody, #debug, .tpanel';
  document.addEventListener('touchmove', (e) => { if (!touchMode || e.touches.length > 1) { if (touchMode) e.preventDefault(); return; } const t = e.target; if (!(t && t.closest && t.closest(SCROLLERS))) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => { if (touchMode) e.preventDefault(); });
  document.addEventListener('dblclick', (e) => { if (touchMode && e.target !== cv) e.preventDefault(); });

  // ---------- 他のファイルから使う UI の窓口 ----------
  SF.ui = {
    get tool() { return tool; }, get toolArg() { return toolArg; }, get S() { return S; }, get hover() { return hover; },
    get touch() { return touchMode; }, get mobile() { return mob; }, setTouch, touchText,
    refresh: () => { lastBar = ''; },
    setTool, hold, cmd, openRocket: rocketModal,
    tap: (x, y) => tapTile({ x, y }, 0, 0, 1), // マスを1回クリックしたのと同じ(テスト用)
    setPreview: (p) => { preview = p; },
    pulse: (k) => pulse(k, 0),
    anchor(k) { const c = chips[k], st = $('stage').getBoundingClientRect(); if (!c || !c.getBoundingClientRect) return { x: 60, y: 10 }; const r = (c.querySelector('.ic') || c).getBoundingClientRect(); return { x: r.left - st.left + r.width / 2, y: r.top - st.top + r.height / 2 }; },
    // テスト用: マスの中心の画面座標
    tileClient(x, y) { const r = cv.getBoundingClientRect(), s = r.width / C.W; return { x: r.left + (x * T + 8) * s, y: r.top + (C.TOP + y * T + 8) * s }; },
  };

  // ---------- ループ ----------
  let last = performance.now();
  // ?step=1 のときは setTimeout の固定ステップで進める(ヘッドレスの virtual-time 用。画面は更新されないことがある)
  const fixedStep = Q.has('step') ? 1 / 30 : 0;
  const nextFrame = (f) => (fixedStep ? setTimeout(() => f(0), 1000 / 30) : requestAnimationFrame(f));
  function frame(now) {
    const dt = fixedStep || Math.min(0.1, (now - last) / 1000); last = now; clock += dt;
    try {
      G.update(dt);
      FX.update(dt, Math.min(0.1, dt) * (G.phase === 'night' ? Math.min(2, G.speed) * FX.timeScale() : 1));
      talkTick(dt);
      render(); renderUi(); hud(); talk(); toolbar(); modals(); bgm();
      MN.tip(dt, hover, mouse); MN.updateInfo();
      if (SF.help && SF.help.frame) SF.help.frame(dt); // チュートリアル・ヒント・まとめカード(game-help.js)
      if (MN.isOpen() && Math.floor(clock * 2) !== Math.floor((clock - dt) * 2)) { /* 値の変化に追従 */ }
    } catch (err) { errors.push(String(err && err.stack || err)); console.error(err); if (errors.length > 50) return; }
    if (Q.get('auto')) document.body.dataset.state = JSON.stringify({ phase: G.phase, day: G.day, hp: G.houseHp, kills: G.kills, money: G.money, enemies: G.enemies.length, nightT: G.nightT, clock, errors });
    nextFrame(frame);
  }

  // ---------- 自動テスト(?auto=day / night / boss / over / full) ----------
  // 例: index.html?auto=night&debug=1 → 建設・耕す・タネまき → 夜(4倍速)
  function autoPlay(mode) {
    G.newRun(Q.has('seed') ? +Q.get('seed') : undefined);
    const A = G.act;
    A('build', 22, 5, 'solar'); A('build', 21, 6, 'filter'); A('till', 23, 6); A('plant', 23, 4, 'turnip'); A('plant', 24, 4, 'turnip'); A('plant', 23, 6, 'corn');
    if (mode === 'day') { G.money += 200; G.ap += 6; A('build', 21, 8, 'sprinkler'); A('build', 18, 5, 'pole'); A('build', 15, 6, 'sprinkler'); A('build', 18, 9, 'scarecrow'); A('build', 20, 9, 'pipe'); A('upgrade', 21, 8); return; }
    G.money += 300;
    G.ap += 8;
    A('build', 21, 8, 'sprinkler'); A('build', 23, 8, 'sprinkler'); A('build', 18, 9, 'scarecrow'); A('build', 18, 5, 'pole'); A('build', 15, 6, 'sprinkler'); A('build', 15, 2, 'sprinkler');
    if (mode === 'night') { G.unlocked.push('tractor'); G.money += 300; A('build', 16, 8, 'tractor'); A('upgrade', 21, 8); G.startNight(); G.setSpeed(Q.has('speed') ? +Q.get('speed') : 4); return; }
    if (mode === 'reward') { G.day = 7; G.bosses = 1; G.phase = 'reward'; G.rewardChoices = G.rollRewards(); return; }
    if (mode === 'over') { G.day = 9; G.bosses = 1; G.totalSales = 640; G.kills = 57; G.gameOver(); return; }
    // 複数日を自動で進める
    const iv = setInterval(() => {
      if (G.phase === 'day') {
        for (const c of G.crops()) if (c.fsm.state === 'grown' || c.fsm.state === 'ripe') A('harvest', c.x, c.y);
        for (const [x, y] of C.startPlain) if (!G.tile(x, y).c && G.seeds.turnip > 0) A('plant', x, y, 'turnip');
        if (G.storage.length >= 3 && G.rocket.fsm.state === 'idle') G.launch('near');
        if (mode === 'boss' && G.day < 7) { G.day = 7; }
        if (mode === 'over') G.houseHp = 2;
        G.startNight(); G.setSpeed(Q.has('speed') ? +Q.get('speed') : 4);
      } else if (G.phase === 'reward') { if (mode !== 'boss') G.takeReward(G.rewardChoices[0]); else clearInterval(iv); }
      else if (G.phase === 'over') clearInterval(iv);
    }, 400);
  }

  if (touchMode) { html.classList.add('touch'); watchWords(); }
  resize();
  if (Q.get('auto')) autoPlay(Q.get('auto'));
  else { G.newRun(); G.phase = 'title'; }
  if (Q.has('debug')) toggleDebug();
  nextFrame(frame);
})();
