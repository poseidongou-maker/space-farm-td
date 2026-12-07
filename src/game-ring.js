// リングコマンド: マスを左クリック(タップ)した時のアクションメニューを、マスのまわりに丸く並べる。
//   ・前(上)のアイコンが大きくなり、名前・コスト・できない理由はリングの下(入らなければ上)の札に出る
//   ・回す: マウスホイール / ← → キー / アイコンにマウスを乗せる・クリック(そのアイコンが前に来るまで回る)
//   ・決定: 前のアイコンをクリック / Enter・スペース / ショートカットのキー。タッチはアイコンをタップするとすぐ実行
//   ・タネまき▶・建設▶ などは内側から2つ目のリングが開く(リングの中のリング)。Esc / 右クリック / 「もどる」で戻る
//   ・できないことは暗く表示し、理由を札に出す。【情報】でマスの情報カード(ワナはレーダーの情報パネル)
// 中身(できること・サブメニュー)は game-menu.js の SF.menu.entriesFor / subEntries をそのまま使う。
// CFG.ui.menuStyle が 'list'(または ?menu=list)の時は今までの一覧メニュー(game-menu.js)のまま。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, M = SF.menu;
  if (!M || typeof document === 'undefined') return;
  const $ = (id) => document.getElementById(id);
  const ui = () => SF.ui || {};
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sfx = (n, o) => G.sfx(n, o);
  const Q = new URLSearchParams(location.search);
  const RG = (SF.ring = {});
  RG.style = () => { const q = Q.get('menu'); if (q === 'list' || q === 'ring') return q; return (C.ui && C.ui.menuStyle) || 'ring'; };
  // 一覧メニューの関数(list のときと、ring が開いていない時はこちら)
  const L = { open: M.open, close: M.close, isOpen: M.isOpen, current: M.current, refresh: M.refresh, key: M.key, contains: M.contains, tip: M.tip };

  // ---------- 状態 ----------
  // st = { x, y, data, levels: [lv...], touch, showInfo }
  // lv = { kind, items, parent, rot, target, mode, k, el, geo }
  //   mode: open(はじめて開く)/ in(内側から出てくるサブ)/ back(戻ってきた親)/ live / out(親: 外へ広がって消える)/ drop(サブ: 内へ縮んで消える)
  let st = null, raf = 0, lastT = 0, tickT = 0, wheelAcc = 0, dwell = null, lastPtr = { x: -1, y: -1 }, lastPtrType = 'mouse';
  const box = () => $('ctx');
  const live = () => (st ? st.levels.filter((l) => l.mode !== 'out' && l.mode !== 'drop').slice(-1)[0] : null);
  const mod = (a, n) => ((a % n) + n) % n;
  const frontOf = (lv) => (lv && lv.items.length ? mod(Math.round(lv.target), lv.items.length) : -1);
  RG.isOpen = () => !!st;
  RG.front = () => { const lv = live(); return lv ? lv.items[frontOf(lv)] : null; };
  RG.level = () => { const lv = live(); return lv ? lv.kind : null; };

  // ---------- アイテム ----------
  function mainItems(data) {
    const items = data.entries.slice();
    // ワナ以外は【情報】をリングに足す(マスの情報カード。ワナには情報パネルを開く【情報】がもうある)
    if (!items.some((e) => e.id === 'info')) items.push({ id: 'rinfo', label: '情報', icon: 'info', key: 'I', ringInfo: true, note: 'このマスのくわしい情報', cost: null, err: null });
    return items;
  }
  function subItems(e) {
    const list = M.subEntries(e.sub, st.x, st.y, e).slice();
    list.push({ id: 'back', label: 'もどる', back: true, key: '', note: (e.label || '') + ' をやめて前のリングへ', cost: null, err: null });
    return list;
  }
  function iconHtml(e) {
    if (e.back) return '<i class="rback">↩</i>';
    return e.sprite ? M.sprite(e.sprite, 'big') : M.icon(e.icon || 'info', 'rbig');
  }

  // ---------- 大きさと位置 ----------
  function tScale() { const s = $('stage'); const f = s ? parseFloat(getComputedStyle(s).fontSize) : 11; return (f || 11) / 5.5; }
  function geometry(n) {
    const sr = $('stage').getBoundingClientRect(), W = sr.width;
    // メモリの吹き出し(盤面の下)にかぶらないよう、その上までを使う
    const talk = $('talk'), tt = talk && talk.offsetParent && talk.offsetTop > sr.height * 0.5 ? talk.offsetTop : sr.height, H = Math.max(sr.height * 0.6, tt - 2);
    const touch = !!ui().touch;
    let P = Math.max(touch ? 46 : 34, Math.min(64, Math.round(17 * (ui().S || tScale() / 1.15))));
    // 上の HUD にもかぶらないように
    const hud = $('hud'), top = Math.min(H * 0.25, hud && hud.offsetHeight ? hud.offsetTop + hud.offsetHeight : 0);
    const need = (P) => n * P * 1.24 + P * 0.5; // 台座が重ならない周の長さ
    let R = Math.max(P * (n <= 1 ? 1.5 : 1.8), need(P) / (2 * Math.PI)), Rx = R, Ry = R;
    const pad = P * 0.8 + 6, maxRy = (H - top) / 2 - pad, maxRx = W / 2 - pad;
    if (Ry > maxRy) { // 高さが足りない(スマホの横持ちなど): 横長のだ円にして周を確保する
      Ry = Math.max(P * 1.1, maxRy);
      while (Rx < maxRx && perim(Rx, Ry) < need(P)) Rx += 2;
      Rx = Math.min(Rx, maxRx);
      if (perim(Rx, Ry) < need(P)) P = Math.max(40, P * perim(Rx, Ry) / need(P)); // それでも足りない: 台座を少し小さく
    }
    const c = ui().tileClient ? ui().tileClient(st.x, st.y) : { x: sr.left + W / 2, y: sr.top + H / 2 };
    let cx = c.x - sr.left, cy = c.y - sr.top;
    cx = Math.max(Rx + pad, Math.min(W - Rx - pad, cx)); cy = Math.max(top + Ry + pad, Math.min(H - Ry - pad, cy));
    return { P, R: Ry, Rx, Ry, cx, cy, W, H, top, tab: arcTable(Rx, Ry) };
  }

  // だ円の周の長さ(ラマヌジャンの近似)と、周の長さで等間隔に置くための表(上から時計回り)
  function perim(a, b) { return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); }
  function arcTable(a, b) {
    const N = 256, pts = [], len = [0];
    for (let i = 0; i <= N; i++) { const t = -Math.PI / 2 + (i / N) * Math.PI * 2; pts.push([Math.cos(t) * a, Math.sin(t) * b]); if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
    return { pts, len, total: len[N] };
  }
  function ellAt(tab, u) { // u = 0〜1(周の割合)
    const L = mod(u, 1) * tab.total, len = tab.len;
    let lo = 0, hi = len.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= L) lo = m; else hi = m; }
    const k = (L - len[lo]) / Math.max(1e-6, len[hi] - len[lo]), p = tab.pts[lo], q = tab.pts[hi];
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  }
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ---------- DOM ----------
  let root = null;
  function ensureRoot() {
    const b = box();
    if (!root || root.parentNode !== b) {
      b.innerHTML = '';
      root = document.createElement('div'); root.className = 'rmenu';
      root.innerHTML = '<div class="rlabel"></div><div class="rcard hidden"></div>';
      b.append(root);
      root.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    b.className = 'ringmode';
    root.classList.toggle('touch', !!st.touch);
    return root;
  }
  function buildLevel(lv) {
    const el = document.createElement('div'); el.className = 'rlevel'; el.dataset.kind = lv.kind;
    const g = lv.geo;
    // 光る輪(SVG のだ円: 暗い帯 + ふちの光 + まん中の点線)。半径は draw() が毎フレーム決める
    let h = `<svg class="rglow" width="2" height="2" viewBox="-1 -1 2 2"><ellipse class="band"/><ellipse class="e1"/><ellipse class="e2"/><ellipse class="mid"/></svg><div class="rptr"></div>`;
    lv.items.forEach((e, i) => {
      const dis = !!e.err && !e.hint;
      const cls = ['ritem', dis ? 'dis' : '', e.hint ? 'hint' : '', e.sub ? 'hassub' : '', e.checked ? 'checked' : '', e.warn ? 'warn' : '', e.back ? 'back' : ''].join(' ');
      h += `<div class="${cls}" data-i="${i}" style="width:${g.P}px;height:${g.P}px"><span class="rplate">${iconHtml(e)}</span>` +
        (e.count != null ? `<span class="rcnt">×${e.count}</span>` : '') + (e.sub ? '<span class="rsub">▸</span>' : '') + (e.checked ? '<span class="rchk">●</span>' : '') +
        (e.key && !st.touch ? `<kbd>${esc(e.key)}</kbd>` : '') + '</div>';
    });
    el.innerHTML = h;
    el.style.left = g.cx + 'px'; el.style.top = g.cy + 'px'; el.style.setProperty('--p', g.P + 'px'); el.style.setProperty('--r', g.Ry + 'px');
    lv.el = el;
    root.insertBefore(el, root.querySelector('.rlabel'));
    el.querySelectorAll('.ritem').forEach((it) => wireItem(it, lv));
  }
  function wireItem(it, lv) {
    const i = +it.getAttribute('data-i');
    it.addEventListener('pointerdown', (e) => { lastPtrType = e.pointerType || 'mouse'; if (e.button === 2) e.preventDefault(); });
    it.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || lv !== live()) return;
      if (Math.abs(e.clientX - lastPtr.x) < 2 && Math.abs(e.clientY - lastPtr.y) < 2) return; // リングが回って下に来ただけ(マウスは動いていない)
      lastPtr = { x: e.clientX, y: e.clientY };
      if (frontOf(lv) === i) { clearTimeout(dwell); dwell = null; return; }
      clearTimeout(dwell); dwell = setTimeout(() => { dwell = null; if (st && lv === live()) spinTo(lv, i); }, 90);
    });
    // タッチの長押し(game-ui.js): そのアイコンを前に回して、名前と性能を見るだけ(実行しない)
    it._lpEnter = () => { if (st && lv === live()) spinTo(lv, i); };
    it._lpLeave = () => {};
    it.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!st || lv !== live()) return;
      if (performance.now() - st.openT < 350) return; // 開いたタップのあとの click(リングがずれて指の下にアイコンが来た時)は無視
      const touch = lastPtrType === 'touch' || (ui().touch && lastPtrType !== 'mouse');
      if (touch || frontOf(lv) === i) { if (frontOf(lv) !== i) spinTo(lv, i, true); runItem(i); }
      else spinTo(lv, i);
    });
  }

  // ---------- 開く・閉じる ----------
  function ringOpen(x, y) {
    const data = M.entriesFor(x, y); if (!data) return;
    if (M.selected && M.selected()) M.deselect(); // 情報パネルとリングを重ねない
    if (L.isOpen()) L.close(true);
    const had = !!st;
    st = { x, y, data, levels: [], touch: !!ui().touch, showInfo: false, openT: performance.now() };
    M.hideTip();
    ensureRoot();
    root.querySelectorAll('.rlevel').forEach((e) => e.remove());
    const items = mainItems(data);
    const lv = { kind: 'main', items, parent: null, rot: 0, target: 0, mode: 'open', k: 0 };
    // 最初に前に来るのは、できること(暗くないもの)の1つ目
    const first = items.findIndex((e) => !e.err && !e.ringInfo);
    lv.target = lv.rot = first >= 0 ? first : 0;
    st.showInfo = !data.entries.length; // 池など: できることがない時は情報カードを最初から
    lv.geo = geometry(items.length);
    st.levels.push(lv); buildLevel(lv);
    focusChanged(true);
    if (!had) sfx('ui_open');
    loop();
  }
  function ringClose(silent) {
    if (!st) return;
    st = null; clearTimeout(dwell); dwell = null;
    cancelAnimationFrame(raf); raf = 0;
    const b = box(); b.innerHTML = ''; b.className = 'hidden'; root = null;
    if (ui().setPreview) ui().setPreview(null);
    if (!silent) sfx('ui_close');
  }
  // サブのリングへ(内側から広がる。親は外へ広がって消える)
  function openSub(e) {
    const cur = live();
    const items = subItems(e);
    const lv = { kind: e.sub, items, parent: e, rot: 0, target: 0, mode: 'in', k: 0 };
    let first = items.findIndex((s) => !s.err && !s.back && (e.sub !== 'build' || s.type === ui().toolArg));
    if (first < 0) first = items.findIndex((s) => !s.err && !s.back);
    if (first < 0) first = 0;
    lv.target = first; lv.rot = first - 0.6; // 少し回りながら出てくる
    lv.geo = geometry(items.length);
    cur.mode = 'out'; cur.k = 0;
    st.levels.push(lv); buildLevel(lv);
    sfx('ui_open', { volume: 0.7, pitch: 1.25 });
    focusChanged(true);
  }
  // 1つ前のリングへ。もう一番外なら閉じる
  RG.back = function () {
    if (!st) return false;
    const cur = live();
    if (!cur || !cur.parent) { ringClose(); return true; }
    const idx = st.levels.indexOf(cur), prev = st.levels[idx - 1];
    cur.mode = 'drop'; cur.k = 0;
    // 親のリングは消えている途中か、もう消えている: もう一度作る
    if (prev.el) prev.el.remove();
    const pv = { kind: prev.kind, items: prev.kind === 'main' ? mainItems(st.data = M.entriesFor(st.x, st.y) || st.data) : prev.items, parent: prev.parent, rot: prev.target, target: prev.target, mode: 'back', k: 0 };
    pv.geo = geometry(pv.items.length);
    st.levels.splice(idx - 1, 1, pv); buildLevel(pv);
    sfx('ui_close', { volume: 0.5 });
    focusChanged(true);
    return true;
  };

  // ---------- 回す ----------
  function spinTo(lv, i, quiet) {
    const n = lv.items.length; if (!n) return;
    const curI = frontOf(lv);
    if (curI === i) return;
    let d = i - curI; if (d > n / 2) d -= n; if (d < -n / 2) d += n; // 近い方へ回る
    lv.target = Math.round(lv.target) + d;
    if (!quiet) focusChanged();
    else focusChanged();
  }
  RG.rotate = function (d) {
    const lv = live(); if (!lv || !lv.items.length) return;
    lv.target = Math.round(lv.target) + d;
    focusChanged();
  };

  // ---------- 実行 ----------
  function shake(i) { const lv = live(); const el = lv && lv.el && lv.el.querySelector(`.ritem[data-i="${i}"]`); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
  function runItem(i) {
    const lv = live(); if (!lv) return;
    const e = lv.items[i]; if (!e) return;
    if (e.back) { RG.back(); return; }
    if (e.ringInfo) { st.showInfo = !st.showInfo; sfx(st.showInfo ? 'ui_open' : 'ui_close', { volume: 0.5 }); renderLabel(); return; }
    if (e.sub) { if (e.err) { G.toast(e.err, 'err'); shake(i); return; } openSub(e); return; }
    if (e.hint) { G.toast(e.err || e.note || e.label); return; }
    if (e.err) { G.toast(e.err, 'err'); shake(i); return; }
    ringClose(true);
    if (e.run) e.run();
  }
  RG.runFront = () => { const lv = live(); if (lv) runItem(frontOf(lv)); };
  RG.runId = (id) => { const lv = live(); if (!lv) return false; const i = lv.items.findIndex((e) => e.id === id); if (i < 0) return false; spinTo(lv, i, true); runItem(i); return true; };

  // ---------- 前のアイコンが変わった時: 札・カード・プレビュー ----------
  function focusChanged() {
    const lv = live(); if (!lv) return;
    const i = frontOf(lv);
    lv.el && lv.el.querySelectorAll('.ritem').forEach((it) => it.classList.toggle('front', +it.getAttribute('data-i') === i));
    renderLabel();
    setPreviewFor(lv.items[i]);
  }
  function setPreviewFor(e) {
    if (!ui().setPreview || !st) return;
    if (!e) return ui().setPreview(null);
    if (e.type) ui().setPreview({ build: e.type, x: st.x, y: st.y });
    else if (e.robot != null) ui().setPreview({ home: e.robot, x: st.x, y: st.y });
    else if (e.sub === 'home' || e.id === 'move-home') ui().setPreview({ ranges: true });
    else if (e.id === 'plant' || live().kind === 'plant') ui().setPreview({ water: true });
    else if (e.sub === 'build' || live().kind === 'build') ui().setPreview({ water: false, power: true });
    else ui().setPreview(null);
  }
  function tileIcon(name) {
    const u = SF.frameCanvas && SF.frameCanvas('tile.' + name, 0);
    const url = u && u.toDataURL ? u.toDataURL() : null;
    return url ? `<i class="spr" style="background-image:url(${url})"></i>` : '';
  }
  function renderLabel() {
    if (!st || !root) return;
    const lv = live(), e = lv.items[frontOf(lv)], d = st.data, lab = root.querySelector('.rlabel');
    if (!e) { lab.innerHTML = ''; return; }
    const dis = !!e.err && !e.hint;
    const head = lv.parent ? `<span class="rpath">${esc(String(d.title).replace(/<[^>]+>/g, ''))} ▸ ${esc(lv.parent.label)}</span>` : `<span class="rpath">${d.sprite ? M.sprite(d.sprite) : d.tile ? tileIcon(d.tile) : ''}${d.title} <small>(${d.x}, ${d.y})</small></span>`;
    let name = e.back ? 'もどる' : (e.checked ? '● ' : '') + esc(e.ringInfo && st.showInfo ? '情報をとじる' : e.label);
    if (e.count != null) name += `<span class="cnt">×${e.count}</span>`;
    if (e.type && C.buildings[e.type]) { const bd = C.buildings[e.type]; name += bd.kind === 'trap' && !G.unlocked.includes(e.type) ? '<span class="lock">未解放</span>' : ''; }
    let sub = '';
    if (dis) sub = `<span class="why">${esc(e.err)}</span>`;
    else if (e.hint) sub = `<span class="hintw">${esc(e.err || '')}</span>`;
    else if (e.note) sub = `<span class="nt">${esc(e.note)}</span>`;
    const foot = st.touch ? 'タップで決定・長押しで見るだけ' : 'ホイール / ← → で回す・Enter / クリックで決定・Esc / 右クリックで' + (lv.parent ? 'もどる' : '閉じる');
    lab.className = 'rlabel' + (dis ? ' dis' : '') + (lv.mode === 'open' || lv.mode === 'in' || lv.mode === 'back' ? ' pop' : '');
    lab.innerHTML = `${head}<div class="rname"><b>${name}</b><span class="costs">${M.costHtml(e.cost)}</span>${e.sub ? '<span class="arr">▶ ひらく</span>' : ''}</div>${sub ? `<div class="rnote">${sub}</div>` : ''}<div class="rfoot">${foot}</div>`;
    renderCard(lv, e);
    placeLabel(lv);
  }
  // 横のカード: 【情報】を押した時はマスの情報、建設のリングでは前の建物の性能、強化ではレーダー(今 → 強化後)
  function renderCard(lv, e) {
    const card = root.querySelector('.rcard'), d = st.data;
    let h = '';
    if (lv.kind === 'build' && e && e.type) h = buildDetail(e.type, e);
    else if (lv.kind === 'main' && (st.showInfo || (e && e.preview && d.radar))) {
      h = `<div class="rch">${d.sprite ? M.sprite(d.sprite, 'big') : d.tile ? tileIcon(d.tile) : ''}<b>${d.title}</b></div>`;
      if (d.rows.length) h += '<div class="rows">' + d.rows.map((r) => `<div class="row ${r.cls || ''}">${M.icon(r.ic)}<span>${esc(r.t)}</span></div>`).join('') + '</div>';
      if (d.radar && d.radar.floor) h += `<div class="mrad">${M.radar(G.floorRadar(d.radar.floor), null, 124, { cls: 'small' })}</div>`;
      else if (d.radar) { const rv = G.radar(G.trapStats(d.radar.type, d.radar.lv)), nv = d.radar.next ? G.radar(G.trapStats(d.radar.type, d.radar.next)) : null; h += `<div class="mrad"><div class="rk">${M.rankBadge(rv, nv)}</div>${M.radar(rv, nv, 124, { cls: 'small' })}</div>`; }
    }
    const key = h ? lv.kind + '|' + (e && (e.type || e.id)) + '|' + st.showInfo : '';
    if (!h) { card.className = 'rcard hidden'; card.innerHTML = ''; card._key = ''; return; }
    if (card._key !== key) { card._key = key; card.innerHTML = h; card.className = 'rcard in' + (e && e.preview ? ' show-pv' : ''); M.animateRadars(card); }
  }
  function buildDetail(type, s) {
    const d = C.buildings[type];
    const rv = d.kind === 'trap' ? G.radar(G.trapStats(type, 1)) : d.kind === 'floor' ? G.floorRadar(type) : null;
    let h = `<div class="dt-h">${M.sprite(type)}<b>${d.name}</b>${rv && d.kind === 'trap' ? M.rankBadge(rv) : ''}<span class="cc mo">${M.icon('money')}${d.cost}</span></div><div class="dt-note">${esc(d.note || '')}</div>`;
    if (d.kind === 'trap') h += `<div class="dt-row">${M.radar(rv, null, 104, { cls: 'small' })}<div class="stats">${M.trapStatsHtml(type, 1)}</div></div>`;
    if (d.kind === 'floor') h += `<div class="dt-row">${M.radar(rv, null, 104, { cls: 'small' })}<div class="stats">${M.floorStatsHtml(type)}</div></div>`;
    if (s && s.err) h += `<div class="why">${esc(s.err)}</div>`;
    return h;
  }
  // 札はリングの下。入らなければ上、それも入らなければリングの横(広い方)、最後はリングの内側
  function placeLabel(lv) {
    const lab = root.querySelector('.rlabel'), card = root.querySelector('.rcard'), g = lv.geo;
    lab.style.maxWidth = '';
    let w = lab.offsetWidth || 200, h = lab.offsetHeight || 50;
    const out = g.Ry + g.P * 0.75 + 4, side = g.Rx + g.P * 0.8 + 8;
    const roomL = g.cx - side - 4, roomR = g.W - (g.cx + side) - 4;
    let x = g.cx - w / 2, y = g.cy + out, where = 'below';
    if (y + h > g.H - 4) { y = g.cy - out - h; where = 'above'; }
    if (y < 4) {
      if (Math.max(roomL, roomR) >= Math.min(w, 170)) { // 横
        where = roomR >= roomL ? 'right' : 'left';
        const room = Math.max(roomL, roomR); if (w > room) { lab.style.maxWidth = room + 'px'; w = lab.offsetWidth || room; h = lab.offsetHeight || h; }
        x = where === 'right' ? g.cx + side : g.cx - side - w; y = g.cy - h / 2;
      } else { // 内側(マスの下)
        where = 'hole';
        const hw = Math.max(120, 2 * (g.Rx - g.P * 0.75) * 0.9); lab.style.maxWidth = hw + 'px'; w = lab.offsetWidth || hw; h = lab.offsetHeight || h;
        x = g.cx - w / 2; y = g.cy - h / 2; // だ円の内側のまん中
      }
    }
    x = Math.max(4, Math.min(g.W - w - 4, x)); y = Math.max(4, Math.min(g.H - h - 4, y));
    lab.style.left = x + 'px'; lab.style.top = y + 'px';
    if (card.className.indexOf('hidden') < 0) {
      const cw = card.offsetWidth || 220, ch = card.offsetHeight || 160;
      let cx = g.cx + side, cy = Math.max(4, Math.min(g.H - ch - 4, g.cy - ch / 2));
      const fitsR = cx + cw <= g.W - 4 && where !== 'right', fitsL = g.cx - side - cw >= 4 && where !== 'left';
      if (!fitsR) cx = fitsL ? g.cx - side - cw : cx;
      if (!fitsR && !fitsL) {
        // 横に入らない(スマホ): 建物の性能はリングが隠れるので出さない(名前と値段は札に出る)。【情報】の時だけリングの上に重ねる
        if (!st.showInfo || lv.kind !== 'main') { card.className = 'rcard hidden'; card._key = ''; return; }
        cx = Math.max(4, Math.min(g.W - cw - 4, g.cx - cw / 2)); cy = Math.max(4, Math.min(g.H - ch - 4, g.cy - ch / 2));
      }
      card.style.left = Math.max(4, Math.min(g.W - cw - 4, cx)) + 'px'; card.style.top = Math.max(4, cy) + 'px';
    }
  }

  // ---------- アニメーション ----------
  const easeOutBack = (k) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const easeOut = (k) => 1 - Math.pow(1 - k, 3), easeIn = (k) => k * k;
  const DUR = { open: 0.26, in: 0.28, back: 0.24, out: 0.22, drop: 0.2 };
  function loop() {
    if (raf) return;
    lastT = performance.now();
    const step = (now) => {
      raf = 0;
      if (!st) return;
      const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      update(dt); draw();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function update(dt) {
    for (const lv of st.levels.slice()) {
      if (lv.mode !== 'live') { lv.k = Math.min(1, lv.k + dt / (DUR[lv.mode] || 0.25)); if (lv.k >= 1) {
        if (lv.mode === 'out' || lv.mode === 'drop') { if (lv.el) lv.el.style.display = 'none'; if (lv.mode === 'drop') { if (lv.el) lv.el.remove(); st.levels.splice(st.levels.indexOf(lv), 1); } }
        else { lv.mode = 'live'; if (root) root.querySelector('.rlabel').classList.remove('pop'); }
      } }
      const before = Math.round(lv.rot);
      lv.rot += (lv.target - lv.rot) * (1 - Math.exp(-dt * 15));
      if (Math.abs(lv.target - lv.rot) < 0.002) lv.rot = lv.target;
      if (Math.round(lv.rot) !== before && lv === live() && lv.mode !== 'in' && lv.mode !== 'open') { const now = performance.now(); if (now - tickT > 30) { tickT = now; sfx('ui_hover', { volume: 0.55, pitch: 1.35 }); } }
    }
  }
  function draw() {
    for (const lv of st.levels) {
      if (!lv.el || lv.el.style.display === 'none') continue;
      const g = lv.geo, n = lv.items.length, k = lv.k;
      let rf = 1, a = 1, spin = 0;
      if (lv.mode === 'open') { rf = Math.max(0, easeOutBack(k)); a = Math.min(1, k * 1.6); spin = (1 - easeOut(k)) * 0.9; }
      else if (lv.mode === 'in') { rf = 0.3 + 0.7 * easeOutBack(k); a = Math.min(1, k * 1.4); }
      else if (lv.mode === 'back') { rf = 1.5 - 0.5 * easeOut(k); a = k; }
      else if (lv.mode === 'out') { rf = 1 + 0.55 * easeIn(k); a = 1 - k; }
      else if (lv.mode === 'drop') { rf = 1 - 0.7 * easeIn(k); a = 1 - k; }
      lv.el.style.opacity = a.toFixed(3);
      lv.el.style.setProperty('--r', (g.Ry * rf).toFixed(1) + 'px');
      const sv = lv.el.firstChild;
      if (sv && sv.querySelectorAll) sv.querySelectorAll('ellipse').forEach((e) => {
        const d = e.classList.contains('e1') ? -g.P * 0.64 : e.classList.contains('e2') ? g.P * 0.64 : 0;
        e.setAttribute('rx', Math.max(0, g.Rx * rf + d).toFixed(1)); e.setAttribute('ry', Math.max(0, g.Ry * rf + d).toFixed(1));
        if (e.classList.contains('band')) e.setAttribute('stroke-width', (g.P * 1.24).toFixed(1));
      });
      lv.el.querySelectorAll('.ritem').forEach((it) => {
        const i = +it.getAttribute('data-i');
        let rel = i - lv.rot; rel = mod(rel + n / 2, n) - n / 2; // 前(上)からのずれ(アイテム数)
        const pt = ellAt(g.tab, rel / n + spin / (Math.PI * 2)), x = pt[0] * rf, y = pt[1] * rf;
        const f = Math.max(0, 1 - Math.abs(rel)), depth = (1 - Math.cos((rel / n) * Math.PI * 2)) / 2; // depth: 0 = 前、1 = いちばん奥(下)
        const s = st.touch ? (1 + 0.4 * f * f) * (1 - 0.03 * depth) : (0.9 + 0.5 * f * f) * (1 - 0.14 * depth); // タッチは奥のアイコンも指で押せる大きさのまま
        it.style.transform = `translate(${(x - g.P / 2).toFixed(1)}px, ${(y - g.P / 2).toFixed(1)}px) scale(${s.toFixed(3)})`;
        it.style.zIndex = String(100 + Math.round(f * 50) - Math.round(depth * 20));
        it.style.setProperty('--dep', depth.toFixed(2));
      });
    }
  }

  // ---------- キー・ホイール・右クリック ----------
  function ringKey(ev) {
    const k = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    if (k === 'ArrowRight' || k === 'ArrowDown') { RG.rotate(1); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowUp') { RG.rotate(-1); return true; }
    if (k === 'Enter' || k === ' ') { RG.runFront(); return true; }
    if (k === 'Escape' || k === 'Backspace') { RG.back(); return true; }
    const lv = live();
    if (lv) { const i = lv.items.findIndex((e) => e.key && e.key === k); if (i >= 0) { spinTo(lv, i, true); runItem(i); return true; } }
    return /^[A-Z0-9]$/.test(k); // リングが開いている間はほかのショートカットを止める
  }
  document.addEventListener('wheel', (e) => {
    if (!st) return;
    e.preventDefault();
    wheelAcc += Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (e.deltaMode === 1) wheelAcc += Math.sign(e.deltaY) * 40;
    while (Math.abs(wheelAcc) >= 40) { RG.rotate(wheelAcc > 0 ? 1 : -1); wheelAcc -= Math.sign(wheelAcc) * Math.max(40, Math.min(100, Math.abs(wheelAcc))); }
  }, { passive: false });
  // 右クリック = もどる(一番外なら閉じる)。そのあとの contextmenu で別のメニューを開かない
  let eatCtx = false;
  document.addEventListener('mousedown', (e) => {
    if (!st || e.button !== 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    eatCtx = true; RG.back();
  }, true);
  window.addEventListener('contextmenu', (e) => { if (eatCtx) { eatCtx = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('resize', () => { if (st) { for (const lv of st.levels) { lv.geo = geometry(lv.items.length); if (lv.el) { lv.el.style.left = lv.geo.cx + 'px'; lv.el.style.top = lv.geo.cy + 'px'; lv.el.style.setProperty('--p', lv.geo.P + 'px'); } } renderLabel(); } });

  // ---------- SF.menu の窓口をリングにつなぐ ----------
  M.open = function (x, y, cx, cy) { if (RG.style() === 'ring') return ringOpen(x, y); if (st) ringClose(true); return L.open(x, y, cx, cy); };
  M.close = function (silent) { if (st) return ringClose(silent); return L.close(silent); };
  M.isOpen = () => !!st || L.isOpen();
  M.current = function () {
    if (!st) return L.current();
    const lv = live();
    return { x: st.x, y: st.y, data: st.data, ring: true, level: lv ? lv.kind : null, items: lv ? lv.items : [], front: frontOf(lv), sub: null };
  };
  M.refresh = function () {
    if (!st) return L.refresh();
    const lv = live(); if (!lv || lv.mode !== 'live') return;
    const id = lv.items[frontOf(lv)] && lv.items[frontOf(lv)].id;
    st.data = M.entriesFor(st.x, st.y) || st.data;
    const items = lv.kind === 'main' ? mainItems(st.data) : subItems(lv.parent);
    if (items.length !== lv.items.length) return; // 並びが変わった時は作り直さない(開き直してもらう)
    lv.items = items; if (lv.el) lv.el.remove(); buildLevel(lv);
    const i = items.findIndex((e) => e.id === id); if (i >= 0) lv.target = lv.rot = i;
    draw(); focusChanged();
  };
  M.key = (ev) => (st ? ringKey(ev) : L.key(ev));
  M.contains = (el) => (st ? !!(root && el && root.contains(el) && el !== root && !(el.classList && el.classList.contains('rlevel'))) : L.contains(el));
  M.tip = function (dt, hover, mouse) { if (st) { M.hideTip(); return; } return L.tip.call(M, dt, hover, mouse); };
  M.back = () => (st ? RG.back() : false);
  M.ringFront = RG.front;
})();
