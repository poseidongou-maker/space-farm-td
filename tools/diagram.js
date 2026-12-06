// 状態遷移図のレイアウトと SVG 生成(左→右の階層レイアウト)
(function () {
  const SFT = (window.SFT = window.SFT || {});
  const NS = 'http://www.w3.org/2000/svg';

  const NODE_W = 164, NODE_MIN_H = 62, PORT_GAP = 17, ROW_GAP = 34, TRACK_GAP = 12, LANE_GAP = 18, MARGIN = 24;
  const THUMB = 40;

  let measureCtx = null;
  function textW(s, font) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font;
    return Math.ceil(measureCtx.measureText(s).width);
  }
  const LABEL_FONT = '600 11px Consolas, "Cascadia Mono", monospace';
  const labelW = (s) => textW(s, LABEL_FONT) + 10;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // 角を丸めた折れ線
  function roundedPath(pts, r) {
    let d = 'M' + pts[0][0] + ',' + pts[0][1];
    for (let i = 1; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      if (rr < 0.5) { d += ' L' + x1 + ',' + y1; continue; }
      const ax = x1 - ((x1 - x0) / l1) * rr, ay = y1 - ((y1 - y0) / l1) * rr;
      const bx = x1 + ((x2 - x1) / l2) * rr, by = y1 + ((y2 - y1) / l2) * rr;
      d += ' L' + ax + ',' + ay + ' Q' + x1 + ',' + y1 + ' ' + bx + ',' + by;
    }
    const p = pts[pts.length - 1];
    return d + ' L' + p[0] + ',' + p[1];
  }

  // def: SF.data.states[eid]
  SFT.layoutDiagram = function (def) {
    const states = def.states || {};
    const sids = Object.keys(states);
    const exists = (s) => Object.prototype.hasOwnProperty.call(states, s);

    // --- 辺(from,to,auto ごとにまとめる) ---
    const edgeMap = new Map();
    for (const sid of sids) {
      const on = states[sid].on || {};
      for (const ev of Object.keys(on)) {
        const to = on[ev];
        if (!exists(to)) continue;
        const isAuto = states[sid].auto === ev;
        const key = sid + '\u0000' + to + '\u0000' + isAuto;
        if (!edgeMap.has(key)) edgeMap.set(key, { from: sid, to, auto: isAuto, events: [] });
        edgeMap.get(key).events.push(ev);
      }
    }
    const edges = [...edgeMap.values()];
    for (const e of edges) e.label = e.events.join(' / ') + (e.auto ? ' ⏱' : '');

    // --- 層を決める: 最長路(DFS で後退辺を除く)と BFS(最短距離)の両方を計算し、コンパクトな方を使う ---
    const succ = (s) => edges.filter((e) => e.from === s);
    const roots = [];
    if (exists(def.initial)) roots.push(def.initial);
    for (const s of sids) if (!roots.includes(s)) roots.push(s);
    const discover = [];
    (function pre() {
      const v = new Set();
      function go(s) { if (v.has(s)) return; v.add(s); discover.push(s); for (const e of succ(s)) go(e.to); }
      for (const r of roots) go(r);
    })();
    function longestPath() {
      const order = [], visited = new Set(), onStack = new Set(), back = new Set();
      function dfs(s) {
        visited.add(s); onStack.add(s);
        for (const e of succ(s)) {
          if (e.to === s) continue;
          if (onStack.has(e.to)) back.add(e);
          else if (!visited.has(e.to)) dfs(e.to);
        }
        onStack.delete(s); order.push(s);
      }
      for (const r of roots) if (!visited.has(r)) dfs(r);
      const lay = {};
      for (const s of order.slice().reverse()) {
        lay[s] = lay[s] || 0;
        for (const e of succ(s)) if (!back.has(e) && e.to !== s) lay[e.to] = Math.max(lay[e.to] || 0, lay[s] + 1);
      }
      return lay;
    }
    function bfs() {
      const lay = {};
      for (const r of roots) {
        if (r in lay) continue;
        lay[r] = 0; const q = [r];
        while (q.length) { const s = q.shift(); for (const e of succ(s)) if (!(e.to in lay)) { lay[e.to] = lay[s] + 1; q.push(e.to); } }
      }
      return lay;
    }
    function score(lay) {
      let sc = (Math.max(0, ...sids.map((s) => lay[s])) + 1) * 3;
      for (const e of edges) { const d = lay[e.to] - lay[e.from]; if (e.from !== e.to && d !== 1 && d !== -1) sc += 1; }
      return sc;
    }
    const cand = [longestPath(), bfs()];
    const layer = score(cand[1]) < score(cand[0]) ? cand[1] : cand[0];
    const nCols = sids.length ? Math.max(...sids.map((s) => layer[s])) + 1 : 0;

    // --- 列の中の並び(発見順 → 前の列の重心で並べ替え) ---
    const cols = Array.from({ length: nCols }, () => []);
    for (const s of discover) cols[layer[s]].push(s);
    const rowIdx = {};
    cols.forEach((c) => c.forEach((s, i) => (rowIdx[s] = i)));
    for (let k = 1; k < nCols; k++) {
      const bary = {};
      cols[k].forEach((s) => {
        const preds = edges.filter((e) => e.to === s && layer[e.from] < k).map((e) => rowIdx[e.from] / Math.max(1, cols[layer[e.from]].length));
        bary[s] = preds.length ? preds.reduce((a, b) => a + b, 0) / preds.length : rowIdx[s] / cols[k].length;
      });
      cols[k].sort((a, b) => bary[a] - bary[b] || rowIdx[a] - rowIdx[b]);
      cols[k].forEach((s, i) => (rowIdx[s] = i));
    }

    // --- 辺の種類とポート ---
    const nodes = {};
    for (const s of sids) nodes[s] = { id: s, col: layer[s], ports: { L: [], R: [] } };
    let nTop = 0, nBottom = 0;
    const gapTracks = Array.from({ length: nCols + 1 }, () => 0); // gap g は列 g-1 と列 g の間
    for (const e of edges) {
      const a = layer[e.from], b = layer[e.to];
      if (e.from === e.to) { e.kind = 'self'; continue; }
      if (b === a + 1) { e.kind = 'fwd'; e.out = 'R'; e.in = 'L'; }
      else if (b > a + 1) { e.kind = 'fwdLong'; e.out = 'R'; e.in = 'L'; e.lane = nTop++; e.t1 = [a + 1, gapTracks[a + 1]++]; e.t2 = [b, gapTracks[b]++]; }
      else if (b === a) { e.kind = 'same'; e.out = 'R'; e.in = 'R'; e.t1 = [a + 1, gapTracks[a + 1]++]; }
      else if (b === a - 1) { e.kind = 'back'; e.out = 'L'; e.in = 'R'; e.t1 = [a, gapTracks[a]++]; }
      else { e.kind = 'backLong'; e.out = 'L'; e.in = 'R'; e.lane = nBottom++; e.t1 = [a, gapTracks[a]++]; e.t2 = [b + 1, gapTracks[b + 1]++]; }
      nodes[e.from].ports[e.out].push({ e, end: 'out' });
      nodes[e.to].ports[e.in].push({ e, end: 'in' });
    }
    // 長い辺はスパンの短いものを内側のレーンに
    const reLane = (list) => list.sort((x, y) => Math.abs(layer[x.to] - layer[x.from]) - Math.abs(layer[y.to] - layer[y.from])).forEach((e, i) => (e.lane = i));
    reLane(edges.filter((e) => e.kind === 'fwdLong'));
    reLane(edges.filter((e) => e.kind === 'backLong'));

    // --- 寸法 ---
    for (const s of sids) {
      const n = nodes[s];
      const np = Math.max(n.ports.L.length, n.ports.R.length);
      n.w = NODE_W; n.h = Math.max(NODE_MIN_H, (np + 1) * PORT_GAP);
    }
    // 列ごとのラベル幅(右へ出る辺のラベル / 左へ出る辺のラベル)
    const outR = new Array(nCols).fill(0), outL = new Array(nCols).fill(0);
    for (const e of edges) {
      if (e.kind === 'self') continue;
      const w = labelW(e.label);
      if (e.out === 'R') outR[layer[e.from]] = Math.max(outR[layer[e.from]], w);
      else outL[layer[e.from]] = Math.max(outL[layer[e.from]], w);
    }
    const colX = [];
    const gapX = []; // gap g の track 領域の左端
    let x = MARGIN;
    for (let g = 0; g <= nCols; g++) {
      const lw = g > 0 ? outR[g - 1] + 8 : 0;
      const rw = g < nCols ? outL[g] + 8 : 0;
      const tw = gapTracks[g] ? gapTracks[g] * TRACK_GAP + 16 : (g > 0 && g < nCols ? 44 : 0);
      x += lw; gapX[g] = x; x += tw + rw;
      if (g < nCols) { colX[g] = x; x += NODE_W; }
    }
    const width = x + MARGIN;
    const trackX = (t) => gapX[t[0]] + 8 + t[1] * TRACK_GAP + (gapTracks[t[0]] ? 0 : 14);

    const topArea = nTop ? nTop * LANE_GAP + 14 : 0;
    const hasSelf = edges.some((e) => e.kind === 'self');
    const top0 = MARGIN + 18 + topArea + (hasSelf ? 22 : 0);
    const colH = cols.map((c) => c.reduce((a, s) => a + nodes[s].h, 0) + ROW_GAP * Math.max(0, c.length - 1) + (hasSelf ? 22 * c.length : 0));
    const maxH = Math.max(0, ...colH);
    cols.forEach((c, k) => {
      let y = top0 + (maxH - colH[k]) / 2;
      for (const s of c) {
        const n = nodes[s];
        n.x = colX[k]; n.y = y;
        y += n.h + ROW_GAP + (hasSelf ? 22 : 0);
      }
    });
    const nodesBottom = top0 + maxH;
    const laneTopY = (i) => top0 - 16 - (hasSelf ? 22 : 0) - i * LANE_GAP;
    const laneBotY = (i) => nodesBottom + 16 + i * LANE_GAP;
    const height = nodesBottom + (nBottom ? nBottom * LANE_GAP + 16 : 0) + MARGIN;

    // --- ポート位置(相手の y で並べて交差を減らす) ---
    const otherY = (p) => {
      const e = p.e;
      if (e.kind === 'fwdLong') return -1e6 + e.lane;
      if (e.kind === 'backLong') return 1e6 - e.lane;
      const o = nodes[p.end === 'out' ? e.to : e.from];
      return o.y + o.h / 2;
    };
    for (const s of sids) {
      const n = nodes[s];
      for (const side of ['L', 'R']) {
        const ps = n.ports[side];
        ps.sort((a, b) => otherY(a) - otherY(b));
        const step = n.h / (ps.length + 1);
        ps.forEach((p, i) => {
          const pt = [side === 'L' ? n.x : n.x + n.w, Math.round(n.y + step * (i + 1))];
          if (p.end === 'out') p.e.p1 = pt; else p.e.p2 = pt;
        });
      }
    }

    // --- 経路 ---
    for (const e of edges) {
      const A = nodes[e.from];
      if (e.kind === 'self') {
        const x1 = A.x + A.w - 46, x2 = A.x + A.w - 16, y = A.y;
        e.d = `M${x1},${y} C${x1},${y - 34} ${x2},${y - 34} ${x2},${y}`;
        e.lx = (x1 + x2) / 2 + 12; e.ly = y - 30; e.anchor = 'start';
        continue;
      }
      const [sx, sy] = e.p1, [tx, ty] = e.p2;
      e.ly = sy - 4;
      if (e.out === 'R') { e.lx = sx + 5; e.anchor = 'start'; } else { e.lx = sx - 5; e.anchor = 'end'; }
      if (e.kind === 'fwd') {
        const x1 = sx + outR[A.col] + 4, x2 = tx - outL[nodes[e.to].col] - 4;
        const dx = Math.max(20, (x2 - x1) * 0.5);
        e.d = `M${sx},${sy} L${x1},${sy} C${x1 + dx},${sy} ${x2 - dx},${ty} ${x2},${ty} L${tx},${ty}`;
      } else if (e.kind === 'fwdLong') {
        const a = trackX(e.t1), b = trackX(e.t2), ly = laneTopY(e.lane);
        e.d = roundedPath([[sx, sy], [a, sy], [a, ly], [b, ly], [b, ty], [tx, ty]], 8);
      } else if (e.kind === 'back' || e.kind === 'same') {
        const a = trackX(e.t1);
        e.d = roundedPath([[sx, sy], [a, sy], [a, ty], [tx, ty]], 8);
      } else {
        const a = trackX(e.t1), b = trackX(e.t2), ly = laneBotY(e.lane);
        e.d = roundedPath([[sx, sy], [a, sy], [a, ly], [b, ly], [b, ty], [tx, ty]], 8);
      }
    }
    return { nodes, edges, width, height, sids };
  };

  // SVG を組み立てる。opts: { current, selected, variant, onNodeClick, lastEdge }
  // 戻り値: { svg, thumbs: [{canvas, ref}] }
  SFT.renderDiagram = function (def, opts) {
    const L = SFT.layoutDiagram(def);
    const svg = el('svg', { xmlns: NS, viewBox: `0 0 ${L.width} ${L.height}`, class: 'diagram-svg' });
    svg.dataset.w = L.width; svg.dataset.h = L.height;
    const defs = el('defs', {}, svg);
    for (const [id, col] of [['arr', '#8b93ad'], ['arrAuto', '#f0a04b'], ['arrHot', '#ffd54a']]) {
      const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', fill: col }, m);
    }
    const gEdges = el('g', { class: 'edges' }, svg);
    const gNodes = el('g', { class: 'nodes' }, svg);
    const gLabels = el('g', { class: 'labels' }, svg);

    for (const e of L.edges) {
      const hot = opts.lastEdge && opts.lastEdge.from === e.from && opts.lastEdge.to === e.to && e.events.includes(opts.lastEdge.ev);
      const g = el('g', { class: 'edge' + (e.auto ? ' auto' : '') + (hot ? ' hot' : '') }, gEdges);
      const t = el('title', {}, g); t.textContent = `${e.from} —${e.events.join(' / ')}→ ${e.to}` + (e.auto ? '(アニメ終了で自動)' : '');
      el('path', { d: e.d, class: 'edge-hit' }, g);
      el('path', { d: e.d, class: 'edge-line', 'marker-end': `url(#${hot ? 'arrHot' : e.auto ? 'arrAuto' : 'arr'})` }, g);
      const lw = labelW(e.label);
      const lg = el('g', { class: 'edge-label' + (e.auto ? ' auto' : '') + (hot ? ' hot' : '') }, gLabels);
      const rx = e.anchor === 'start' ? e.lx - 3 : e.lx - lw + 3;
      el('rect', { x: rx, y: e.ly - 11, width: lw - 4, height: 14, rx: 3 }, lg);
      const tx = el('text', { x: e.lx, y: e.ly, 'text-anchor': e.anchor }, lg);
      tx.textContent = e.label;
    }

    const thumbs = [];
    for (const sid of L.sids) {
      const n = L.nodes[sid], s = def.states[sid];
      const cls = ['node'];
      if (sid === opts.current) cls.push('current');
      if (sid === opts.selected) cls.push('selected');
      if (sid === def.initial) cls.push('initial');
      const g = el('g', { class: cls.join(' '), 'data-state': sid }, gNodes);
      const tt = el('title', {}, g); tt.textContent = sid + (s.note ? '\n' + s.note : '') + '\nanim: ' + (s.anim == null ? 'null' : s.anim);
      el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 8, class: 'node-box' }, g);
      const ty = n.y + (n.h - THUMB) / 2;
      el('rect', { x: n.x + 8, y: ty, width: THUMB, height: THUMB, rx: 4, class: 'thumb-bg' }, g);
      const fo = el('foreignObject', { x: n.x + 8, y: ty, width: THUMB, height: THUMB }, g);
      const ref = SF.resolveAnim(s.anim, opts.variant);
      if (s.anim == null) {
        const tx = el('text', { x: n.x + 8 + THUMB / 2, y: ty + THUMB / 2 + 4, 'text-anchor': 'middle', class: 'thumb-none' }, g);
        tx.textContent = 'なし';
      } else {
        const c = document.createElement('canvas');
        c.width = THUMB; c.height = THUMB; c.className = 'thumb';
        fo.appendChild(c);
        thumbs.push({ canvas: c, ref });
      }
      const tx0 = n.x + 8 + THUMB + 8, maxW = n.w - (THUMB + 24);
      const cy = n.y + n.h / 2;
      const name = el('text', { x: tx0, y: cy - 8, class: 'node-name' }, g);
      name.textContent = fit(sid, maxW, '700 13px sans-serif');
      const note = el('text', { x: tx0, y: cy + 7, class: 'node-note' }, g);
      note.textContent = fit(s.note || '', maxW, '11px sans-serif');
      const an = el('text', { x: tx0, y: cy + 21, class: 'node-anim' + (ref && !SF.getAnim(ref) ? ' missing' : '') }, g);
      an.textContent = fit(s.anim == null ? '(アニメなし)' : ref, maxW, '10px monospace');
      if (sid === def.initial) {
        const bg = el('g', { class: 'initial-badge' }, g);
        el('rect', { x: n.x, y: n.y - 17, width: 40, height: 15, rx: 4 }, bg);
        const bt = el('text', { x: n.x + 20, y: n.y - 6, 'text-anchor': 'middle' }, bg);
        bt.textContent = '▶ 初期';
      }
      g.addEventListener('click', (ev) => { ev.stopPropagation(); opts.onNodeClick && opts.onNodeClick(sid); });
    }
    return { svg, thumbs, width: L.width, height: L.height };
  };

  function fit(s, maxW, font) {
    if (textW(s, font) <= maxW) return s;
    let t = s;
    while (t.length > 1 && textW(t + '…', font) > maxW) t = t.slice(0, -1);
    return t + '…';
  }
})();
