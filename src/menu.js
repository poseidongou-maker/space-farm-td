// 右クリックのその場メニューと、ワナの性能レーダーチャート。
// メニューの中身は「そのマスで今できること」だけを並べ、できない行動は理由つきで薄く表示する。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game;
  const M = (SF.menu = { preview: null });
  const $ = (id) => document.getElementById(id);
  const snd = (n, o) => SF.audio && SF.audio.play(n, o);
  let root = null, subEl = null, cardEl = null, openAt = null;

  // ---------- アイコン(スプライトの1コマを画像にする) ----------
  const iconCache = {};
  function icon(ref) {
    if (!ref) return '';
    if (!/^[a-z]/.test(ref)) return `<span class="ic emo">${ref}</span>`;
    if (!(ref in iconCache)) { const c = SF.frameCanvas(ref, 0); iconCache[ref] = c && c.toDataURL ? c.toDataURL() : ''; }
    return iconCache[ref] ? `<img class="ic" src="${iconCache[ref]}">` : '<span class="ic"></span>';
  }
  const bIcon = (type) => { const d = C.buildings[type]; return d.kind === 'trap' ? type + '.armed' : d.kind === 'facility' ? type + '.on' : '🗼'; };

  // ---------- レーダーチャート ----------
  // score: G.trapScore() の戻り値。compare があれば点線で重ねる(今のワナとの比較)
  M.radar = function (canvas, score, compare) {
    const dpr = 2, W = 168, H = 150;
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const g = canvas.getContext('2d'); if (!g || !g.setTransform) return;
    const cx = W / 2, cy = H / 2 + 4, R = 52, n = score.axes.length;
    const pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * v / 5, cy + Math.sin(a) * R * v / 5]; };
    let t0 = null;
    const draw = (now) => {
      if (t0 == null) t0 = now;
      const k = Math.min(1, (now - t0) / 380), ease = 1 - Math.pow(1 - k, 3);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      // 目盛りの多角形
      for (let r = 1; r <= 5; r++) {
        g.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = pt(i % n, r); i ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.strokeStyle = r === 5 ? 'rgba(200,170,255,.55)' : 'rgba(200,170,255,.16)'; g.lineWidth = 1; g.stroke();
      }
      for (let i = 0; i < n; i++) { const [x, y] = pt(i, 5); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.strokeStyle = 'rgba(200,170,255,.18)'; g.stroke(); }
      if (compare) {
        g.beginPath(); compare.axes.forEach((a, i) => { const [x, y] = pt(i, a[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
        g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.stroke(); g.setLineDash([]);
      }
      // 本体
      g.beginPath(); score.axes.forEach((a, i) => { const [x, y] = pt(i, a[1] * ease); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, 'rgba(255,210,122,.25)'); gr.addColorStop(1, 'rgba(255,120,170,.55)');
      g.fillStyle = gr; g.fill(); g.strokeStyle = '#ffd27a'; g.lineWidth = 1.5; g.stroke();
      score.axes.forEach((a, i) => { const [x, y] = pt(i, a[1] * ease); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 1.8, 0, Math.PI * 2); g.fill(); });
      // ラベル
      g.font = '10px "Yu Gothic UI", "Meiryo", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      score.axes.forEach((a, i) => {
        const [x, y] = pt(i, 6.5);
        g.fillStyle = a[1] >= 4 ? '#ffd27a' : a[1] <= 0.5 ? 'rgba(242,233,255,.4)' : '#e8dcff';
        g.fillText(a[0], x, y - 5); g.font = 'bold 9px sans-serif'; g.fillText(a[1].toFixed(1), x, y + 6); g.font = '10px "Yu Gothic UI", "Meiryo", sans-serif';
      });
      if (k < 1 && canvas.isConnected) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  };

  // ワナの性能カード(レーダー + 数値 + 戦績)
  function trapCard(type, b, inMenu) {
    const sc = G.trapScore(type), s = sc.stats, d = C.buildings[type];
    const rows = [
      ['DPS', s.dps ? s.dps.toFixed(1) : '—'], ['射程', s.range + 'マス'], ['夜の電力', s.nightPower],
      ['範囲', s.splash ? '半径' + s.splash : '単体'], ['対空', s.dmg ? '×' + s.antiAir : '—'], ['貫通', s.pierce ? '装甲-' + s.pierce : '—'],
    ];
    if (s.slow) rows.push(['減速', Math.round(s.slow * 100) + '%']);
    let rec = '';
    if (b) rec = `<div class="rec"><span>戦績</span> 与ダメ <b>${Math.round(b.dealt || 0)}</b> ・ 撃破 <b>${b.kills || 0}</b> ・ 発射 <b>${b.shots || 0}</b>${b.connected ? '' : ' ・ <em>電線なし</em>'}</div>`;
    const head = inMenu ? `<div class="thead"><div><small>${d.note || ''}</small><small>総合スコア ${sc.avg.toFixed(1)} / 5</small></div><span class="rank r${sc.rank}">${sc.rank}</span></div>`
      : `<div class="thead">${icon(bIcon(type))}<div><b>${d.name}</b><small>${d.note || ''}</small></div><span class="rank r${sc.rank}">${sc.rank}</span></div>`;
    return `<div class="tcard">${head}
      <canvas class="radar" data-type="${type}"></canvas>
      <div class="stats">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>${rec}</div>`;
  }
  function facilityCard(type, b) {
    const d = C.buildings[type];
    const st = b ? (b.fsm ? ({ off: '停止中', on: '稼働中', busy: '作業中' })[b.fsm.state] || '' : (b.connected ? '通電' : '電線なし')) : '';
    return `<div class="tcard"><div class="thead">${icon(bIcon(type))}<div><b>${d.name}</b><small>${d.note || ''}</small></div>${st ? `<span class="pill">${st}</span>` : ''}</div></div>`;
  }
  function paintRadars(el) {
    el.querySelectorAll('canvas.radar').forEach((c) => M.radar(c, G.trapScore(c.dataset.type)));
  }

  // ---------- そのマスで今できること ----------
  const ap1 = '1AP';
  function act(tool, x, y, arg) { return { fn: () => { G.act(tool, x, y, arg); }, reason: G.check(tool, x, y, arg) }; }
  function build(x, y) {
    const out = [];
    for (const k of C.buildMenu) {
      const d = C.buildings[k], locked = d.kind === 'trap' && !G.unlocked.includes(k);
      const a = act('build', x, y, k);
      out.push({ icon: bIcon(k), label: d.name, right: locked ? '🔒' : d.cost + 'C', reason: a.reason, fn: a.fn, preview: { x, y, build: k }, card: d.kind === 'trap' ? () => trapCard(k) : () => facilityCard(k), group: d.kind === 'trap' ? 'ワナ' : '施設' });
    }
    return out;
  }
  function plantRows(x, y) {
    return Object.keys(C.crops).map((k) => { const c = C.crops[k], a = act('plant', x, y, k);
      return { icon: k + '.grown', label: `${c.name}`, right: `×${G.seeds[k]}`, hint: `${c.days}日 ・ ${c.price}C ・ ${C.soilNames[c.soil]}好き`, reason: a.reason, fn: a.fn };
    });
  }
  function isAt(px0, py0, w, h, x, y) { return x >= px0 && x < px0 + w && y >= py0 && y < py0 + h; }

  M.items = function (x, y) {
    const t = G.tile(x, y), day = G.phase === 'day';
    const head = { title: '', sub: '', icon: '', card: '' }, rows = [];
    if (!t) return null;
    const soil = C.soilNames[t.soil];
    if (isAt(C.rocketPad.x, C.rocketPad.y, 1, 2, x, y)) {
      const rk = G.rocket; Object.assign(head, { title: '出荷ロケット', icon: 'rocket.idle', sub: rk.fsm.state === 'away' ? `${rk.market.name}へ飛行中(あと${rk.daysLeft}日)` : `倉庫の野菜 ${G.storage.length}個 ・ 燃料 ${G.fuel}/${C.rocket.fuel}` });
      if (day) rows.push({ icon: 'rocket.idle', label: 'ロケット出荷', right: ap1 + ' 燃料' + C.rocket.fuel, reason: G.checkRocket(), fn: () => SF.ui.cmd('rocket') });
    } else if (isAt(C.cloner.x, C.cloner.y, 1, 1, x, y)) {
      Object.assign(head, { title: '複製機', icon: 'cloner.on', sub: G.cloning ? '複製中…明日の朝に完成' : `ロボ ${G.robots.length}体 ・ 電力 ${Math.floor(G.power)}` });
      if (day) rows.push({ icon: 'clone.idle', label: 'クローン作成', right: `${C.clone.cost}C 電力${C.clone.power} ${ap1}`,
        reason: G.cloning ? 'もう複製中だメモ。' : G.money < C.clone.cost ? 'お金が足りないメモ。' : G.power < C.clone.power ? '電力が足りないメモ。' : G.ap < 1 ? 'APが足りないメモ。' : null, fn: () => G.makeClone() });
    } else if (t.type === 'house') {
      Object.assign(head, { title: '母屋', icon: 'house.on', sub: `HP ${G.houseHp}/${G.houseMax} ・ 電線の起点(${C.wireRange}マス)` });
      head.range = C.wireRange;
      if (day) {
        rows.push({ icon: 'fx.coin', label: '肥料を買う', right: C.fertPrice + 'C', reason: G.money < C.fertPrice ? 'お金が足りないメモ。' : null, fn: () => G.buyFert() });
        rows.push({ icon: '🌙', label: '夜にする', right: 'N', fn: () => SF.ui.cmd('night'), night: true });
      }
    } else if (t.b) {
      const b = t.b, d = C.buildings[b.type];
      Object.assign(head, { title: d.name, icon: bIcon(b.type), sub: d.kind === 'trap' ? (b.connected ? (b.shut ? '電力切れで停止中' : '通電中') : '電線が届いていない') : d.note || '' });
      head.card = d.kind === 'trap' ? trapCard(b.type, b, true) : '';
      if (d.kind === 'trap') head.range = d.range + G.relics.range + 0.5;
      if (d.source || b.type === 'pole') head.range = C.wireRange;
      if (day) {
        if (b.type === 'refinery') rows.push({ icon: 'refinery.busy', label: '野菜を精製', right: ap1, hint: `売値${C.refine.valuePerFuel}Cぶんで燃料1`, reason: !G.storage.length ? '倉庫に野菜がないメモ。' : G.ap < 1 ? 'APが足りないメモ。' : null, fn: () => G.refine() });
        const back = Math.floor(d.cost * C.demolishRefund);
        rows.push({ icon: '🔨', label: '撤去する', right: `+${back}C ${ap1}`, reason: G.checkDemolish(x, y), fn: () => G.demolish(x, y), danger: true });
      }
    } else if (t.c) {
      const c = t.c, cd = C.crops[c.crop], st = c.fsm.state;
      const left = Math.max(0, cd.days - c.days);
      Object.assign(head, { title: cd.name, icon: c.crop + (st === 'seed' ? '.seed' : st === 'sprout' ? '.sprout' : '.grown'),
        sub: st === 'ripe' ? '完熟!収穫でタネが増える' : st === 'grown' ? '収穫できる(もう1日で完熟)' : `あと${left}日 ・ ${soil}${c.soilAtPlant < cd.soil ? '(土が合わず品質70%)' : ''}${c.thirsty ? ' ・ 水不足!' : ''}`,
        progress: Math.min(1, c.days / (cd.days + 1)) });
      if (day) { const a = act('harvest', x, y); rows.push({ icon: c.crop + '.grown', label: st === 'ripe' ? '収穫(タネ+' + cd.ripeSeeds + ')' : '収穫', right: ap1, reason: a.reason, fn: a.fn }); }
    } else if (t.type === 'path' || t.type === 'water') {
      Object.assign(head, { title: t.type === 'path' ? '敵の通り道' : '池', icon: 'tile.' + t.type, sub: t.type === 'path' ? '何も置けない。敵はここを通って母屋へ' : '何も置けない' });
    } else {
      Object.assign(head, { title: soil, icon: 'tile.' + C.soilTiles[t.soil], sub: t.soil === 0 ? '耕すと畑になる' : `植えられる ・ 肥料で土が良くなる` });
      if (day) {
        if (t.soil === 0) { const a = act('till', x, y); rows.push({ icon: 'tile.plain', label: '耕す', right: ap1, key: 'Q', reason: a.reason, fn: a.fn }); }
        else {
          rows.push({ icon: 'turnip.sprout', label: 'タネをまく', right: '▸', children: plantRows(x, y), reason: G.ap < 1 ? 'APが足りないメモ。' : null });
          if (t.soil < 3) { const a = act('fert', x, y); rows.push({ icon: 'fx.spark', label: `肥料をまく → ${C.soilNames[t.soil + 1]}`, right: `${ap1} 肥料${G.fert}`, key: 'W', reason: a.reason, fn: a.fn }); }
        }
        rows.push({ icon: 'solar.on', label: '建てる', right: '▸', children: build(x, y), reason: G.ap < 1 ? 'APが足りないメモ。' : null });
      }
    }
    if (!day && G.phase === 'night' && !rows.length) head.note = '夜は見るだけ。昼に行動できるメモ';
    return { head, rows };
  };

  // ---------- 表示 ----------
  function ensure() {
    if (root) return;
    root = document.createElement('div'); root.id = 'ctx'; root.className = 'ctx hidden';
    subEl = document.createElement('div'); subEl.className = 'ctx sub hidden';
    cardEl = document.createElement('div'); cardEl.className = 'ctx card hidden';
    const st = $('stage'); st.append(root); st.append(subEl); st.append(cardEl);
    document.addEventListener('mousedown', (e) => { if (root.classList.contains('hidden')) return; if (!e.target.closest || !e.target.closest('.ctx')) M.close(); });
  }
  M.isOpen = () => !!root && !root.classList.contains('hidden');
  function rowHtml(r, i) {
    const dis = !!r.reason;
    return `<div class="row${dis ? ' dis' : ''}${r.danger ? ' danger' : ''}${r.night ? ' nightrow' : ''}${r.children ? ' parent' : ''}" data-i="${i}">
      ${icon(r.icon)}<div class="lab">${r.label}${r.hint ? `<small>${r.hint}</small>` : ''}${dis && !r.children ? `<small class="why">${r.reason}</small>` : ''}</div>
      <span class="rt">${r.right || ''}</span>${r.key ? `<kbd>${r.key}</kbd>` : ''}</div>`;
  }
  function place(el, x, y, st) {
    el.style.left = '0px'; el.style.top = '0px';
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(4, Math.min(st.clientWidth - w - 4, x)) + 'px';
    el.style.top = Math.max(4, Math.min(st.clientHeight - h - 4, y)) + 'px';
  }
  function bindRows(el, rows, onHover) {
    el.querySelectorAll('.row').forEach((rEl) => {
      const r = rows[+rEl.dataset.i];
      rEl.onmouseenter = () => { snd('hover', { vol: 0.4 }); onHover(r, rEl); };
      rEl.onclick = (e) => {
        e.stopPropagation();
        if (r.children) { onHover(r, rEl); return; }
        if (r.reason) { G.fail(r.reason); rEl.classList.remove('shake'); void rEl.offsetWidth; rEl.classList.add('shake'); return; }
        M.close(true); r.fn(); SF.ui && SF.ui.refresh();
      };
    });
  }
  function showCard(html, anchorEl) {
    if (!html) { cardEl.classList.add('hidden'); return; }
    cardEl.innerHTML = html; cardEl.classList.remove('hidden');
    // 開いているメニュー全体(本体+サブ)の外側に置く。右に入らなければ左へ
    const st = $('stage'), a = anchorEl.getBoundingClientRect(), s = st.getBoundingClientRect(), w = cardEl.offsetWidth;
    const boxes = [root, subEl].filter((e) => !e.classList.contains('hidden'));
    const R = Math.max(...boxes.map((b) => b.offsetLeft + b.offsetWidth)) + 6, L = Math.min(...boxes.map((b) => b.offsetLeft)) - w - 6;
    place(cardEl, R + w <= st.clientWidth ? R : L >= 0 ? L : R, a.top - s.top - 10, st);
    paintRadars(cardEl);
  }
  function openSub(r, rEl) {
    const st = $('stage');
    let html = '', grp = null;
    r.children.forEach((c, i) => { if (c.group && c.group !== grp) { grp = c.group; html += `<div class="grp">${grp}</div>`; } html += rowHtml(c, i); });
    subEl.innerHTML = html; subEl.classList.remove('hidden'); subEl.classList.remove('pop'); void subEl.offsetWidth; subEl.classList.add('pop');
    // 位置はアニメ中の拡大縮小に左右されないよう offsetLeft/offsetWidth で測る
    const a = rEl.getBoundingClientRect(), s = st.getBoundingClientRect();
    let x = root.offsetLeft + root.offsetWidth + 4; if (x + subEl.offsetWidth > st.clientWidth) x = root.offsetLeft - subEl.offsetWidth - 4;
    place(subEl, x, a.top - s.top - 6, st);
    bindRows(subEl, r.children, (c, cEl) => { M.preview = c.preview || { x: openAt.x, y: openAt.y }; showCard(c.card ? c.card() : '', cEl); });
  }
  M.open = function (x, y, clientX, clientY) {
    ensure();
    const it = M.items(x, y); if (!it) return;
    openAt = { x, y };
    const { head, rows } = it;
    const prog = head.progress != null ? `<div class="bar"><i style="width:${Math.round(head.progress * 100)}%"></i></div>` : '';
    root.innerHTML = `<div class="head">${icon(head.icon)}<div><b>${head.title}</b><small>${head.sub || ''}</small>${prog}</div><span class="ap">AP ${G.ap}/${G.apMax}</span></div>` +
      (head.card || '') + (rows.length ? `<div class="rows">${rows.map(rowHtml).join('')}</div>` : `<div class="empty">${head.note || 'ここでできることはないメモ'}</div>`) +
      `<div class="foot">右クリック: メニュー ・ Esc: 閉じる</div>`;
    root.classList.remove('hidden', 'pop'); void root.offsetWidth; root.classList.add('pop');
    subEl.classList.add('hidden'); cardEl.classList.add('hidden');
    const st = $('stage'), s = st.getBoundingClientRect();
    place(root, clientX - s.left + 8, clientY - s.top - 10, st);
    paintRadars(root);
    M.preview = { x, y, range: head.range };
    bindRows(root, rows, (r, rEl) => {
      M.preview = r.preview || { x, y, range: head.range };
      if (r.children && !r.reason) openSub(r, rEl); else { subEl.classList.add('hidden'); cardEl.classList.add('hidden'); }
    });
    snd('menu_open');
  };
  M.close = function (quiet) {
    if (!root || root.classList.contains('hidden')) return;
    root.classList.add('hidden'); subEl.classList.add('hidden'); cardEl.classList.add('hidden');
    M.preview = null; if (!quiet) snd('menu_close');
  };

  M.hideCard = () => { if (cardEl && !M.isOpen()) cardEl.classList.add('hidden'); };
  // ツールバーのボタンにマウスを乗せたときの性能カード
  M.hoverCard = function (btnEl, type) {
    ensure();
    btnEl.addEventListener('mouseenter', () => {
      const d = C.buildings[type]; const html = d.kind === 'trap' ? trapCard(type) : facilityCard(type);
      cardEl.innerHTML = html; cardEl.classList.remove('hidden');
      const st = $('stage'), a = btnEl.getBoundingClientRect(), s = st.getBoundingClientRect();
      place(cardEl, a.left - s.left, st.clientHeight - cardEl.offsetHeight - 4, st);
      paintRadars(cardEl);
    });
    btnEl.addEventListener('mouseleave', () => { if (!M.isOpen()) cardEl.classList.add('hidden'); });
  };
})();
