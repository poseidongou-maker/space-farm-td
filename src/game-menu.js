// 右クリックメニュー・マスの情報カード・ワナのレーダーチャート・ワナの情報パネル・アイコン。
// DOM で描く(文字とチャートをくっきり見せるため)。ゲームの状態は SF.game、道具などの UI 状態は SF.ui。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game;
  const M = (SF.menu = {});
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const ui = () => SF.ui || {};
  const fmt = (v) => (Math.round(v * 100) / 100).toString();

  // ---------- アイコン(icons.* の 8x8 スプライト。無ければ文字の代わりアイコン) ----------
  const urlCache = {};
  function spriteUrl(ref) {
    if (urlCache[ref]) return urlCache[ref];
    if (!SF.getAnim(ref)) return null;
    try { const c = SF.frameCanvas(ref, 0); const u = c && c.toDataURL && c.toDataURL(); if (u) urlCache[ref] = u; return u || null; } catch (e) { return null; }
  }
  const ICON_FB = {
    ap: ['A', '#ffd27a'], money: ['C', '#ffcf3a'], power: ['電', '#ffe060'], water: ['水', '#6ab8ff'], fertilizer: ['肥', '#c890ff'], fuel: ['燃', '#ff9a4a'],
    seed: ['種', '#9ce070'], hp: ['♥', '#ff6a7a'], attack: ['攻', '#ff8a6a'], rate: ['速', '#ffd27a'], range: ['射', '#80f0ff'], area: ['範', '#ffb060'],
    slow: ['遅', '#b0a0ff'], eco: ['省', '#90f0a0'], air: ['空', '#a0d0ff'], pierce: ['貫', '#ffa0d0'], fire: ['発', '#ffb080'], dmgdone: ['与', '#ff9a6a'], till: ['耕', '#c08a5a'], plant: ['種', '#9ce070'], harvest: ['収', '#ffd060'],
    build: ['建', '#a0b0ff'], repair: ['修', '#ffd27a'], fence: ['柵', '#c89a6a'], rocket: ['船', '#e0e0f0'], refine: ['精', '#d09060'], clone: ['複', '#e0a0ff'], demolish: ['撤', '#ff7a7a'], upgrade: ['強', '#ffe060'],
    egg: ['卵', '#fff4e0'], milk: ['乳', '#e8f4ff'], chicken: ['鶏', '#ffffff'], cow: ['牛', '#e0e0ff'], arrow: ['→', '#ffd860'], uturn: ['U', '#ff9a4a'], mochi: ['餅', '#fff0f0'],
    info: ['i', '#80f0ff'], target: ['狙', '#ff9ac0'], night: ['夜', '#8090ff'], kill: ['撃', '#ff8a8a'], storage: ['倉', '#d0b080'], wait: ['待', '#a0a0c0'],
  };
  M.icon = function (name, cls) {
    const u = spriteUrl('icons.' + name);
    if (u) return `<i class="ic ${cls || ''}" style="background-image:url(${u})"></i>`;
    const fb = ICON_FB[name] || ['?', '#888'];
    return `<i class="ic fb ${cls || ''}" style="--c:${fb[1]}">${fb[0]}</i>`;
  };
  // 建物・作物のスプライト(16x16)を小さな画像に
  const BUILD_REF = { solar: 'solar.on', battery: 'battery.on', filter: 'filter.on', refinery: 'refinery.on', cloner: 'cloner.on', generator: 'generator.on', pole: 'pole.on', pipe: 'pipe.on', fence: 'fence.m10s0', sprinkler: 'sprinkler.armed', scarecrow: 'scarecrow.armed', tractor: 'tractor.armed', house: 'house.on', rocket: 'rocket.idle', arrow: 'arrow_w.idle', uturn: 'uturn.idle', mochi: 'mochi.idle' };
  const FBCOL = { solar: '#3060c0', battery: '#50d080', filter: '#60c0e0', refinery: '#a07050', generator: '#806040', pole: '#a0a0a0', pipe: '#5a8ab8', fence: '#a87a4a', sprinkler: '#4aa0ff', scarecrow: '#ffb040', tractor: '#d04a3a', turnip: '#efe6ff', corn: '#f0d040', tomato: '#ff5060', melon: '#80ffd0', house: '#d08860', rocket: '#e0e0f0', cloner: '#c070e0' };
  M.sprite = function (key, cls) {
    const ref = BUILD_REF[key] || (C.crops[key] ? key + '.grown' : key);
    const u = spriteUrl(ref);
    if (u) return `<i class="spr ${cls || ''}" style="background-image:url(${u})"></i>`;
    return `<i class="spr fb ${cls || ''}" style="--c:${FBCOL[key] || '#888'}"></i>`;
  };

  // ---------- レーダーチャート ----------
  const AXES = [['dmg', '攻撃力', 'attack'], ['rate', '連射力', 'rate'], ['range', '射程', 'range'], ['area', '範囲', 'area'], ['slow', '足止め', 'slow'], ['air', '対空', 'air'], ['pierce', '貫通', 'pierce'], ['power', '省電力', 'eco']];
  M.AXES = AXES;
  function pts(vals, r) {
    return AXES.map(([k], i) => { const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length, v = (vals[k] / 5) * r; return [Math.cos(a) * v, Math.sin(a) * v]; });
  }
  const ptsStr = (p, k) => p.map(([x, y]) => (x * k).toFixed(1) + ',' + (y * k).toFixed(1)).join(' ');
  // vals: 今の評価値、next: 強化後の評価値(あれば薄く重ねる)
  M.radar = function (vals, next, size, opts) {
    size = size || 150; opts = opts || {};
    const W = Math.round(size * 1.62), r = size * 0.31;
    let g = '';
    const all = (lv) => { const o = {}; for (const [k] of AXES) o[k] = lv; return o; };
    for (let lv = 1; lv <= 5; lv++) g += `<polygon class="grid${lv === 5 ? ' outer' : ''}" points="${ptsStr(pts(all(lv), r), 1)}"/>`;
    AXES.forEach((_, i) => { const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length; g += `<line class="axis" x1="0" y1="0" x2="${(Math.cos(a) * r).toFixed(1)}" y2="${(Math.sin(a) * r).toFixed(1)}"/>`; });
    let lab = '';
    AXES.forEach(([k, name], i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length, cx = Math.cos(a), cy = Math.sin(a);
      const up = next && next[k] > vals[k] + 0.05;
      const val = `<tspan class="v">${vals[k].toFixed(1)}</tspan>` + (up ? `<tspan class="nx">→${next[k].toFixed(1)}</tspan>` : '');
      const hot = vals[k] >= 4 ? ' hot' : vals[k] <= 0.05 ? ' zero' : '';
      if (Math.abs(cx) < 0.1) { // 上と下: 1行
        const y = cy < 0 ? -r - 5 : r + 13;
        lab += `<text class="lab${hot}" x="0" y="${y.toFixed(1)}" text-anchor="middle">${name} ${val}</text>`;
      } else { // 左右・ななめ: 名前と値の2行
        const x = cx * (r + 5), y = cy * (r + 3) + (Math.abs(cy) > 0.1 ? cy * 3 : 0), anc = cx > 0 ? 'start' : 'end';
        lab += `<text class="lab${hot}" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${anc}">${name}</text><text class="lab" x="${x.toFixed(1)}" y="${(y + 9).toFixed(1)}" text-anchor="${anc}">${val}</text>`;
      }
    });
    const p0 = pts(vals, r), p1 = next ? pts(next, r) : null;
    const z = Math.max(1, ((SF.ui && SF.ui.S) || 2) * 1.15 / 2); // 画面の倍率に合わせて大きくする(文字の倍率 --t と同じ)
    return `<svg class="radar${opts.cls ? ' ' + opts.cls : ''}" width="${Math.round(W * z)}" height="${Math.round(size * z)}" viewBox="${-W / 2} ${-size / 2} ${W} ${size}">${g}` +
      (p1 ? `<polygon class="pv" data-pts='${JSON.stringify(p1)}' points="${ptsStr(p1, 1)}"/>` : '') +
      `<polygon class="cur" data-pts='${JSON.stringify(p0)}' points="${ptsStr(p0, 0.01)}"/>` +
      p0.map(() => '<circle class="dot" cx="0" cy="0" r="1.8"/>').join('') + lab + '</svg>';
  };
  // 総合ランク(S/A/B/C)のバッジ。next があれば強化後のランクも
  M.rankBadge = function (vals, next) {
    const a = G.radarRank(vals), b = next ? G.radarRank(next) : null;
    return `<span class="rank r${a.rank}" title="8項目の平均 ${a.avg.toFixed(2)} / 5">${a.rank}</span>` + (b && b.rank !== a.rank ? `<span class="rank-nx">→<span class="rank r${b.rank}">${b.rank}</span></span>` : '');
  };
  M.rankLine = function (vals) { const a = G.radarRank(vals); return `<div class="rankline">${M.rankBadge(vals)}<span class="rl">総合ランク<small>8項目の平均 ${a.avg.toFixed(1)} / 5</small></span></div>`; };
  // 広がるアニメ(SVG の transform は環境で差が出るので点を直接動かす)
  M.animateRadars = function (root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('svg.radar').forEach((svg) => {
      const cur = svg.querySelector('polygon.cur'), pv = svg.querySelector('polygon.pv'), dots = svg.querySelectorAll('circle.dot');
      if (!cur) return;
      const p0 = JSON.parse(cur.getAttribute('data-pts')), p1 = pv ? JSON.parse(pv.getAttribute('data-pts')) : null;
      const t0 = performance.now(), D = 380;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3), over = e + Math.sin(k * Math.PI) * 0.06;
        cur.setAttribute('points', ptsStr(p0, over));
        dots.forEach((d, i) => { d.setAttribute('cx', (p0[i][0] * over).toFixed(1)); d.setAttribute('cy', (p0[i][1] * over).toFixed(1)); });
        if (p1) pv.setAttribute('points', ptsStr(p1, Math.max(0, (k - 0.3) / 0.7) > 0 ? 1 - Math.pow(1 - Math.max(0, (k - 0.3) / 0.7), 3) : 0.01));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  };
  // ワナの数値の表(next があれば「→」で強化後)
  M.trapStatsHtml = function (type, lv, next, b) {
    const s = G.trapStats(type, lv), n = next ? G.trapStats(type, next) : null;
    const row = (ic, name, a, bv, unit) => `<div class="st">${M.icon(ic)}<span>${name}</span><b>${a}${unit || ''}${n && bv !== a ? ` <em>→ ${bv}${unit || ''}</em>` : ''}</b></div>`;
    let h = row('attack', '攻撃', fmt(s.dmg), n && fmt(n.dmg)) + row('rate', '連射', fmt(s.rate), n && fmt(n.rate), '/秒') + row('range', '射程', fmt(s.range), n && fmt(n.range), 'マス');
    if (s.splash) h += row('area', '範囲', fmt(s.splash), n && fmt(n.splash), 'マス');
    if (s.slow) h += row('slow', '減速', Math.round(s.slow * 100), n && Math.round(n.slow * 100), '%');
    h += row('attack', 'DPS', fmt(s.dps), n && fmt(n.dps));
    const airTxt = !s.air ? '× 当たらない' : s.dmg ? '×' + s.antiAir : '○ 遅くする';
    h += `<div class="st">${M.icon('air')}<span>対空</span><b class="${s.antiAir > 1 ? 'ok' : s.antiAir < 1 ? 'ng' : ''}">${airTxt}</b></div>`;
    if (s.pierce) h += `<div class="st">${M.icon('pierce')}<span>貫通</span><b class="ok">装甲-${s.pierce}</b></div>`;
    if (C.buildings[type].flip) h += `<div class="st flip">${M.sprite('beetle.flip')}<span>弱点</span><b class="ok">ビートルをひっくり返す(${C.beetleFlip.time}秒 装甲0・×${C.beetleFlip.dmgMult})</b></div>`;
    h += `<div class="st">${M.icon('power')}<span>夜の電力</span><b>${s.nightPower}</b></div>`;
    if (b) h += `<div class="st">${M.icon('money')}<span>価格</span><b>${C.buildings[type].cost}C<small>(投資 ${b.invested}C)</small></b></div>`;
    else h += `<div class="st">${M.icon('money')}<span>価格</span><b>${C.buildings[type].cost}C</b></div>`;
    return h;
  };

  // ワナの戦績(与ダメ・撃破数・発射数)
  M.recordHtml = function (b) {
    return `<div class="rec"><span>戦績</span><b>${M.icon('dmgdone')}与ダメ ${Math.round(b.dmgDone || 0)}</b><b>${M.icon('kill')}撃破 ${b.kills || 0}</b><b>${M.icon('fire')}発射 ${b.shots || 0}</b></div>`;
  };

  // ---------- コスト表示 ----------
  function costHtml(c, err) {
    if (!c) return '';
    let h = '';
    // AP 2(ロボの範囲の外): 赤い AP を2つ重ねて、汗のしずく(大変!)
    if (c.ap > 1) h += `<span class="cc ap far heavy" title="ロボの作業範囲の外: AP ${c.ap}(大変!)"><span class="ap2">${M.icon('ap')}${M.icon('ap')}</span>${c.ap}<i class="sweat"></i></span>`;
    else if (c.ap) h += `<span class="cc ap">${M.icon('ap')}${c.ap}</span>`;
    else if (c.free) h += `<span class="cc ap free" title="AP を使わない">${M.icon('ap')}0</span>`;
    if (c.money) h += `<span class="cc mo${G.money < c.money ? ' lack' : ''}">${M.icon('money')}${c.money}</span>`;
    if (c.refund) h += `<span class="cc rf">${M.icon('money')}+${c.refund}</span>`;
    if (c.fert) h += `<span class="cc${G.fert < c.fert ? ' lack' : ''}">${M.icon('fertilizer')}${c.fert}</span>`;
    return h;
  }
  M.costHtml = costHtml; // リングコマンド(game-ring.js)でも使う

  // ---------- そのマスでできること ----------
  function E(o) { return Object.assign({ id: '', label: '', icon: 'info', key: '', cost: null, err: null, run: null, sub: null, note: '' }, o); }
  function actE(tool, x, y, arg, label, icon, key, extra) {
    return E(Object.assign({ id: tool, label, icon, key, cost: G.cost(tool, x, y, arg), err: G.check(tool, x, y, arg), run: () => { const done = G.act(tool, x, y, arg); if (done && ui().hold) ui().hold(tool, arg); return done; } }, extra || {}));
  }
  const soilMatch = (soil, crop) => soil >= C.crops[crop].soil;
  function cropInfo(c) {
    const cd = C.crops[c.crop], need = G.cropDays ? G.cropDays(c) : cd.days, left = need - c.days, rows = [];
    const st = c.fsm.state;
    if (st === 'ripe') rows.push({ ic: 'harvest', t: '完熟!収穫でタネ+' + ((C.harvestSeeds || 0) + cd.ripeSeeds), cls: 'good' });
    else if (st === 'grown') rows.push({ ic: 'harvest', t: '収穫できる(あと1日で完熟)', cls: 'good' });
    else rows.push({ ic: 'wait', t: `あと${left}日で収穫(${c.days}/${need}日)` });
    if (c.dry || !G.watered(c.x, c.y)) rows.push({ ic: 'water', t: '水が届かない → 育たない', cls: 'bad' });
    else if (c.thirsty) rows.push({ ic: 'water', t: '浄水不足で育たなかった', cls: 'bad' });
    else rows.push({ ic: 'water', t: '水やりOK' });
    const BR = SF.breed, poor = BR ? BR.poorMult(c.tr) : C.poorSoilMult;
    rows.push(c.soilAtPlant >= cd.soil ? { ic: 'fertilizer', t: '土が合う(' + C.soilNames[c.soilAtPlant] + ')' } : { ic: 'fertilizer', t: `土が合わない → 売値${Math.round(poor * 100)}%(好み: ${C.soilNames[cd.soil]})`, cls: 'bad' });
    rows.push({ ic: 'money', t: `売値 ${G.price({ crop: c.crop, mult: c.soilAtPlant >= cd.soil ? 1 : poor, tr: c.tr })}C` });
    if (BR && c.tr && BR.adjs(c.tr).length) rows.push({ ic: 'seed', t: '品種: ' + BR.summary(c.tr) + '(' + BR.lines(BR.mods(c.tr)).map((l) => l.t).join('・') + ')', cls: 'good' });
    return rows;
  }
  // 道ばたの肥えた土: あと何体で土が良くなるか
  function fertileRow(t) {
    if (t.soil < 1 || t.soil >= 3) return null;
    const nearPath = G.pathPts.some(([a, b]) => Math.max(Math.abs(a - t.x), Math.abs(b - t.y)) <= C.rules.fertileRadius);
    if (!nearPath && !t.fertile) return null;
    return { ic: 'fertilizer', t: `道ばたの土: 近くで敵があと${C.rules.fertileDeaths - (t.fertile || 0)}体倒れると${C.soilNames[t.soil + 1]}に`, cls: 'good' };
  }
  function inSmell(x, y) { const r = G.smellRadius(); return G.pathPts.some(([px, py]) => Math.hypot(px - x, py - y) <= r); }
  M.inSmell = inSmell;
  function trapState(b) { return !b.connected ? { t: '電線なし(動かない)', cls: 'bad' } : b.shut ? { t: '電力切れで停止中', cls: 'bad' } : { t: '通電中', cls: 'good' }; }

  // { title, sprite, rows:[{ic,t,cls}], radar:{type,lv,next}, entries:[...] }
  M.entriesFor = function (x, y) {
    const t = G.tile(x, y); if (!t) return null;
    const fixed = G.fixedAt(x, y), day = G.phase === 'day';
    const out = { x, y, title: '', sprite: null, rows: [], entries: [] };
    if (fixed === 'house') {
      out.title = '母屋'; out.sprite = 'house';
      out.rows.push({ ic: 'hp', t: `HP ${G.houseHp}/${G.houseMax}`, cls: G.houseHp < 8 ? 'bad' : '' });
      out.entries.push(E({ id: 'night', label: '夜にする', icon: 'night', key: 'N', err: day ? null : '今は昼じゃないメモ。', run: () => ui().cmd && ui().cmd('night') }));
      out.rows.push({ ic: 'attack', t: '夜はロボが母屋の前で見張る(いつも)' });
      return out;
    }
    if (fixed === 'rocket') {
      const rk = G.rocket;
      out.title = '出荷ロケット'; out.sprite = 'rocket';
      out.rows.push({ ic: 'rocket', t: rk.fsm.state === 'idle' ? '発射台で待機中' : `${rk.market ? rk.market.name : '市場'}へ(あと${rk.daysLeft}日)` });
      out.rows.push({ ic: 'storage', t: `倉庫の野菜 ${G.storage.length}個(見込み ${G.rocketInfo().value}C〜)` });
      out.entries.push(E({ id: 'rocket', label: '出荷', icon: 'rocket', key: 'L', cost: { ap: 1 }, note: '燃料' + C.rocket.fuel, err: G.checkRocket(), run: () => ui().openRocket && ui().openRocket() }));
      return out;
    }
    if (fixed === 'cloner') {
      out.title = '複製機'; out.sprite = 'cloner';
      out.rows.push({ ic: 'clone', t: `ロボ ${G.robots.length}体(作るとすぐ働く)` });
      out.entries.push(E({ id: 'clone', label: 'クローン作成', icon: 'clone', key: 'C', cost: { ap: 1, money: C.clone.cost }, note: '電力' + C.clone.power + '・すぐに今日からAP+' + C.apClone, err: G.checkClone(), run: () => G.makeClone() }));
      return out;
    }
    if (t.type === 'path') {
      if (t.b && G.isFloor && G.isFloor(t.b)) { rangeRows(x, y, out); return floorEntries(t.b, x, y, out); }
      out.title = '敵の通り道';
      out.rows.push({ ic: 'info', t: '置けるのは床のワナ(矢印・トリモチ)だけメモ。夜は敵がここを通る。' });
      const rd = G.roadAt && G.roadAt(x, y); if (rd) out.rows.push({ ic: 'arrow', t: '敵はここを ' + G.DIR_ARROWS[rd.dir] + ' へ進む' });
      out.rows.push({ ic: 'slow', t: `今夜のバッタのにおい範囲: ${G.smellRadius()}マス`, cls: 'bad' });
      if (G.isFloor) out.entries.push(E({ id: 'build', label: '建設(床のワナ)', icon: 'build', key: 'B', sub: 'build', cost: { ap: G.apCost(x, y) }, err: day ? null : '今は昼じゃないメモ。夜は作業できないメモ。' }));
      return out;
    }
    if (t.type === 'water') { out.title = '池'; out.rows.push({ ic: 'water', t: 'きれいな池。ここには何も置けないメモ。' }); return out; }
    rangeRows(x, y, out);
    if (t.b) {
      const b = t.b, d = C.buildings[b.type];
      out.title = d.name; out.sprite = b.type;
      if (d.kind === 'trap') {
        out.title += ` <span class="lv">Lv${b.lv}</span>`;
        const ts = trapState(b); out.rows.unshift({ ic: 'power', t: ts.t, cls: ts.cls });
        out.rows.push({ ic: 'kill', t: `与ダメ ${Math.round(b.dmgDone || 0)} ・ 撃破 ${b.kills} ・ 発射 ${b.shots || 0}` });
        out.radar = { type: b.type, lv: b.lv, next: b.lv < C.trapLevels.length ? b.lv + 1 : null };
        out.entries.push(E({ id: 'info', label: '情報', icon: 'info', key: 'I', run: () => M.select(b), keep: false }));
        const nx = b.lv < C.trapLevels.length ? G.trapStats(b.type, b.lv + 1) : null, cur = G.trapStats(b.type, b.lv);
        out.entries.push(actE('upgrade', x, y, null, nx ? `強化 Lv${b.lv}→${b.lv + 1}` : '強化(最大)', 'upgrade', 'U',
          { note: nx ? `攻撃 ${fmt(cur.dmg)}→${fmt(nx.dmg)}・連射 ${fmt(cur.rate)}→${fmt(nx.rate)}・射程 ${fmt(cur.range)}→${fmt(nx.range)}` + (cur.slow ? `・減速 ${Math.round(cur.slow * 100)}→${Math.round(nx.slow * 100)}%` : '') : '', preview: true }));
        out.entries.push(E({ id: 'prio', label: '優先ターゲット', icon: 'target', key: 'T', note: C.priorities.find((p) => p[0] === b.priority)[1], sub: 'prio', b }));
        out.entries.push(actE('demolish', x, y, null, '撤去', 'demolish', 'X'));
      } else {
        if (d.kind === 'pole') { out.rows.push(b.connected ? { ic: 'power', t: '電線につながっている', cls: 'good' } : { ic: 'power', t: '電線が届いていない', cls: 'bad' }); out.rows.push({ ic: 'range', t: `電線を${C.wireRange}マス延ばす` }); }
        else if (d.kind === 'fence') {
          const k = b.hp / b.maxHp;
          out.rows.push({ ic: 'hp', t: `耐久 ${Math.ceil(b.hp)}/${b.maxHp}` + (k >= 1 ? '' : k > 0.66 ? '(少し傷んでいる)' : k > 0.33 ? '(ひびが入っている)' : '(こわれそう!)'), cls: k > 0.66 ? (k >= 1 ? 'good' : '') : 'bad' });
          out.rows.push({ ic: 'info', t: '歩く敵は通れない(よけるか、かじって壊す)。カラスは飛びこえる' });
          out.entries.push(actE('repair', x, y, null, '修理', 'repair', 'F', { note: '耐久を' + b.maxHp + 'まで回復' }));
        }
        else if (d.kind === 'pipe') { out.rows.push(b.connected ? { ic: 'water', t: 'ろ過装置につながっている', cls: 'good' } : { ic: 'water', t: 'ろ過装置につながっていない', cls: 'bad' }); out.rows.push({ ic: 'range', t: `${C.rules.waterReach}マス以内の畑に水やり` }); }
        else out.rows.push({ ic: 'info', t: d.note });
        if (b.type === 'filter') out.rows.push({ ic: 'water', t: `浄水 ${G.water} / 水やり範囲 ${C.rules.waterReach}マス` });
        if (b.type === 'refinery') out.entries.push(E({ id: 'refine', label: '精製', icon: 'refine', key: 'F', cost: { ap: 1 }, note: '安い野菜' + C.refine.maxItems + '個まで → 燃料', err: G.checkRefine(), run: () => G.refine() }));
        out.entries.push(actE('demolish', x, y, null, '撤去', 'demolish', 'X'));
      }
      homeEntries(x, y, out);
      return out;
    }
    if (t.c) {
      const c = t.c, cd = C.crops[c.crop], st = c.fsm.state;
      out.title = G.cropName ? G.cropName(c) : cd.name; out.sprite = c.crop;
      out.rows = cropInfo(c).concat(out.rows);
      const fr = fertileRow(t); if (fr) out.rows.push(fr);
      if (st === 'grown' || st === 'ripe') out.entries.push(actE('harvest', x, y, null, st === 'ripe' ? '収穫(完熟)' : '収穫', 'harvest', 'R', { note: 'タネ+' + ((C.harvestSeeds || 0) + (st === 'ripe' ? cd.ripeSeeds : 0)) }));
      if (st === 'grown') out.entries.push(E({ id: 'wait', label: '完熟まで待つ', icon: 'wait', note: 'あと1日待つとタネがさらに+' + cd.ripeSeeds + '(食べられるかも)', err: '明日の朝に完熟するメモ。', hint: true }));
      if (st === 'seed' || st === 'sprout' || st === 'grown') out.entries.push(actE('fert', x, y, null, '肥料', 'fertilizer', 'W', { note: c.soilAtPlant < cd.soil ? '土を良くして品質アップ' : '土を1段階良くする' }));
      bulkEntries(out);
      if (SF.breed) { const bp = SF.breed.points(c.crop); out.entries.push(E({ id: 'breed', label: '品種改良', icon: 'seed', key: 'K', cost: { ap: 0, free: true }, note: cd.name + 'の熟練度 ' + SF.breed.st(c.crop).xp + (bp > 0 ? '・ポイント' + bp + 'あり!' : ''), run: () => SF.breed.open(c.crop) })); }
      homeEntries(x, y, out);
      return out;
    }
    if (t.a) return animalEntries(t.a, x, y, out);
    // 空き地
    out.title = C.soilNames[t.soil]; out.tile = C.soilTiles[t.soil];
    if (G.isPasture && G.isPasture(x, y)) pastureEntries(x, y, out);
    out.rows.unshift({ ic: 'water', t: G.watered(x, y) ? '水やりが届く' : '水やりが届かない(植えても育たない)', cls: G.watered(x, y) ? 'good' : 'warn' });
    if (inSmell(x, y)) out.rows.push({ ic: 'slow', t: 'バッタのにおい範囲(今夜' + G.smellRadius() + 'マス)', cls: 'warn' });
    const fr = fertileRow(t); if (fr) out.rows.push(fr);
    if (t.soil === 0) out.entries.push(actE('till', x, y, null, '耕す', 'till', 'Q', { note: '荒れ地 → ふつう土' }));
    else {
      out.entries.push(E({ id: 'plant', label: 'タネまき', icon: 'plant', key: 'E', sub: 'plant', cost: { ap: G.apCost(x, y) }, err: G.phase !== 'day' ? '今は昼じゃないメモ。夜は作業できないメモ。' : null }));
      out.entries.push(actE('fert', x, y, null, '肥料', 'fertilizer', 'W', { note: t.soil < 3 ? C.soilNames[t.soil] + ' → ' + C.soilNames[t.soil + 1] : '' }));
      out.entries.push(E({ id: 'untill', label: '更地に戻す', icon: 'demolish', key: 'Z', cost: G.cost('untill', x, y), err: G.check('untill', x, y), note: C.soilNames[t.soil] + ' → 荒れ地(肥料の分も消える)。建物を置けるようになる', run: () => G.act('untill', x, y) }));
    }
    out.entries.push(E({ id: 'build', label: '建設', icon: 'build', key: 'B', sub: 'build', cost: { ap: G.apCost(x, y) }, err: G.phase !== 'day' ? '今は昼じゃないメモ。夜は作業できないメモ。' : t.soil > 0 ? '畑の上には建てられないメモ。' : null }));
    if (t.soil > 0) out.rows.push({ ic: 'build', t: '畑の上には建てられないメモ(建物・ワナ・柵・電柱は荒れ地に)', cls: 'warn' });
    homeEntries(x, y, out);
    return out;
  };
  // まとめて収穫(作物のマス。AP 0): 完熟だけ / 育った野菜も全部
  function bulkEntries(out) {
    const ripe = G.bulkTargets(false).length, all = G.bulkTargets(true).length;
    out.entries.push(E({ id: 'bulk', label: 'まとめて収穫(完熟' + ripe + ')', icon: 'harvest', key: 'G', cost: { ap: 0, free: true }, note: '完熟の野菜を全部いっぺんに', err: G.checkBulk(false), run: () => G.bulkHarvest(false) }));
    if (all > ripe) out.entries.push(E({ id: 'bulkAll', label: '育った野菜も全部(' + all + ')', icon: 'harvest', key: 'Y', cost: { ap: 0, free: true }, note: '完熟していない(育った)野菜もとる。タネは少なめ', err: G.checkBulk(true), run: () => G.bulkHarvest(true) }));
  }
  // ---- 床のワナ(道の上のパネル)・芝生・家畜(src/game-critters.js) ----
  // 床のワナの性能(建設メニュー・カード)
  M.floorStatsHtml = function (type, b) {
    const d = C.buildings[type], row = (ic, name, v, cls) => `<div class="st">${M.icon(ic)}<span>${name}</span><b class="${cls || ''}">${v}</b></div>`;
    let h = row(type, '効果', d.effect === 'push' ? '1マス押し戻す' : d.effect === 'uturn' ? '回れ右→前の角へ' : d.time + '秒ジタバタ', 'ok');
    h += d.effect === 'stick' ? row('slow', '回数', '一晩' + d.charges + '回') : row('slow', '回数', '同じ敵に一晩1回');
    h += row('air', '対空', '× 効かない', 'ng');
    h += row('hp', 'ボス', d.effect === 'stick' ? '女王は' + Math.round(d.time * d.bossMult * 10) / 10 + '秒だけ' : '女王は動かない', d.effect === 'stick' ? '' : 'ng');
    h += row('power', '夜の電力', '0(バネ)', 'ok');
    h += row('money', '価格', d.cost + 'C' + (b ? `<small>(発動 ${b.uses || 0}回)</small>` : ''));
    return h;
  };
  function floorEntries(b, x, y, out) {
    const d = C.buildings[b.type], day = G.phase === 'day';
    out.title = d.name; out.sprite = b.type === 'arrow' ? G.floorVariant(b) + '.idle' : b.type;
    if (b.type === 'arrow') {
      const nt = G.tile(x + [0, 1, 0, -1][b.dir], y + [-1, 0, 1, 0][b.dir]), rd = G.roadAt(x, y);
      out.title += ' ' + G.DIR_ARROWS[b.dir];
      if (!nt || nt.type !== 'path') out.rows.unshift({ ic: 'arrow', t: '向き ' + G.DIR_ARROWS[b.dir] + ': その先は道じゃないので効かない!', cls: 'bad' });
      else if (rd && rd.dir === b.dir) out.rows.unshift({ ic: 'arrow', t: '向き ' + G.DIR_ARROWS[b.dir] + ': 敵を母屋の方へ押してしまう!', cls: 'bad' });
      else out.rows.unshift({ ic: 'arrow', t: '向き ' + G.DIR_ARROWS[b.dir] + ': のった敵を1マス押し戻す', cls: 'good' });
    } else if (b.type === 'uturn') out.rows.unshift({ ic: 'uturn', t: 'のった敵は回れ右して、前の曲がり角まで戻る', cls: 'good' });
    else out.rows.unshift({ ic: 'mochi', t: `今夜あと ${b.charges}/${d.charges} 回くっつく(朝に張り直す)` + (b.charges ? '' : '・使い切った'), cls: b.charges ? 'good' : 'bad' });
    out.rows.push({ ic: 'info', t: d.effect === 'stick' ? 'のった敵が' + d.time + '秒ジタバタ。カラスには効かない' : 'このパネルは同じ敵に一晩1回(ほかの矢印はそれぞれ別に1回効く)。女王・カラスには効かない' });
    out.rows.push({ ic: 'kill', t: `発動 ${b.uses || 0}回` });
    out.radar = { floor: b.type };
    if (b.type === 'arrow') out.entries.push(E({ id: 'dir', label: '向きを変える', icon: 'arrow', key: 'D', sub: 'dir', b, cost: { ap: 0, free: true }, note: '今は ' + G.DIR_ARROWS[b.dir] + '(AP なし)', err: day ? null : '昼だけ変えられるメモ。' }));
    out.entries.push(actE('demolish', x, y, null, '撤去', 'demolish', 'X'));
    return out;
  }
  function pastureEntries(x, y, out) {
    const L = C.livestock, n = Object.keys(L.kinds).reduce((a, k) => a + (G.barn[k] || 0), 0);
    out.title = '緑の芝生'; out.rows.push({ ic: 'chicken', t: '家畜を放せる芝生(毎朝 卵・牛乳)。耕すと芝生は消える', cls: 'good' });
    out.entries.push(E({ id: 'pasture', label: '家畜を放す', icon: 'chicken', key: 'A', sub: 'pasture', cost: { ap: G.apCost(x, y) }, note: '小屋: ' + Object.keys(L.kinds).map((k) => L.kinds[k].name + (G.barn[k] || 0)).join('・'),
      err: G.phase !== 'day' ? '今は昼じゃないメモ。夜は作業できないメモ。' : n ? null : 'まだ家畜がいないメモ。夜に宇宙ニワトリ・宇宙ウシを倒すと、運がよければ家畜になるメモ。' }));
  }
  function animalEntries(a, x, y, out) {
    const L = C.livestock, k = L.kinds[a.kind], gd = L.goods[k.good];
    out.title = k.name + '(家畜)'; out.sprite = a.kind + '.idle';
    out.rows.push({ ic: k.good, t: `毎朝 ${gd.name}を1つ(ロケットで ${G.goodsPrice(k.good)}C)`, cls: 'good' });
    out.rows.push({ ic: 'storage', t: '今ある: ' + (G.goodsText() || 'なし') });
    if (a.fsm.state === 'sleep') out.rows.push({ ic: 'night', t: 'すやすや眠っている' });
    out.entries.push(E({ id: 'stable', label: '小屋にもどす', icon: a.kind, key: 'S', cost: { ap: 0, free: true }, note: 'べつの芝生へ移す時に(AP なし)', err: G.checkStable(x, y), run: () => G.stableAnimal(x, y) }));
    homeEntries(x, y, out);
    return out;
  }
  // ---- ロボの作業範囲 ----
  // そのマスはどのロボの範囲か(情報カード・メニューの行)
  function rangeRows(x, y, out) {
    const bots = G.robots.filter((r) => G.inRange(r, x, y));
    const act = bots.filter((r) => r.active);
    if (act.length) out.rows.push({ ic: 'ap', t: `${act.map((r) => G.robotName(r)).join('・')}の範囲: 作業は AP 1`, cls: 'good' });
    else out.rows.push({ ic: 'ap', t: `ロボの範囲の外: 作業は AP ${1 + C.rules.farExtraAp}(大変!収穫は AP 0)` + (bots.length ? '・' + bots.map(G.robotName).join('・') + 'は充電中' : ''), cls: 'warn heavy' });
    const here = G.robots.filter((r) => (r.home && r.home.x === x && r.home.y === y) || robotAt(r, x, y));
    for (const r of here) out.rows.unshift({ ic: 'clone', t: `${G.robotFull(r)}` + (r.home && r.home.x === x && r.home.y === y ? 'の持ち場(まわり' + C.rules.robotRadius + 'マスが AP 1)' : 'がいる') + (r.active ? '' : '・充電中'), cls: 'robot' });
  }
  const robotAt = (r, x, y) => Math.floor(r.x) === x && Math.floor(r.y - 0.35) === y;
  M.robotsAt = (x, y) => G.robots.filter((r) => robotAt(r, x, y) || (r.home && r.home.x === x && r.home.y === y));
  // ロボの持ち場を動かす(ロボのいるマス: 【持ち場を動かす】、空いているマス: 【ロボの持ち場をここに ▶】)
  function homeEntries(x, y, out) {
    const day = G.phase === 'day';
    for (const r of M.robotsAt(x, y)) {
      const i = G.robots.indexOf(r);
      out.entries.push(E({ id: 'move-home', label: G.robotName(r) + 'の持ち場を動かす', icon: 'clone', key: 'P', cost: { ap: 0, free: true }, note: '次にクリックしたマスが持ち場(まわり' + C.rules.robotRadius + 'マスが AP 1)', err: day ? null : '昼だけ動かせるメモ。', run: () => ui().setTool && ui().setTool('home', i) }));
    }
    if (!G.homeErr(x, y, null) && G.robots.length) out.entries.push(E({ id: 'home', label: 'ロボの持ち場をここに', icon: 'clone', key: 'O', sub: 'home', cost: { ap: 0, free: true }, err: day ? null : '昼だけ動かせるメモ。' }));
  }
  M.subEntries = function (kind, x, y, parent) {
    if (kind === 'plant') return G.cropKeys().map((k, i) => {
      const c = C.crops[k], ok = soilMatch(G.tile(x, y).soil, k);
      const BR = SF.breed, bt = BR ? BR.bonusText(k) : '';
      return actE('plant', x, y, k, BR ? BR.name(k) : c.name, 'seed', i < 9 ? String(i + 1) : '', { sprite: k, count: G.seeds[k], note: `${BR ? BR.days(k) : c.days}日・${BR ? BR.basePrice(k) : c.price}C${bt ? '(' + bt + ')' : ''}・${C.soilNames[c.soil]}${ok ? '' : '(土が合わない)'}`, warn: !ok });
    });
    if (kind === 'build') { // 道の上は床のワナだけ
      const onPath = G.tile(x, y) && G.tile(x, y).type === 'path', list = onPath ? C.buildMenu.filter((k) => C.buildings[k].kind === 'floor') : C.buildMenu;
      return list.map((k, i) => actE('build', x, y, k, C.buildings[k].name, 'build', i < 9 ? String(i + 1) : i === 9 ? '0' : '-', { sprite: k, type: k }));
    }
    if (kind === 'dir') return [0, 1, 2, 3].map((i) => { const nt = G.tile(x + [0, 1, 0, -1][i], y + [-1, 0, 1, 0][i]), rd = G.roadAt(x, y); return E({ id: 'dir-' + i, label: G.DIR_ARROWS[i] + ' ' + G.DIR_NAMES[i] + 'へ押す', icon: 'arrow', key: String(i + 1), checked: parent.b.dir === i, cost: { ap: 0, free: true }, note: !nt || nt.type !== 'path' ? 'その先は道じゃない(効かない)' : rd && rd.dir === i ? '母屋の方へ押してしまう' : rd && (rd.dir + 2) % 4 === i ? 'おすすめ: 来た道へ押し戻す' : '道のとなりへ', warn: !nt || nt.type !== 'path' || (rd && rd.dir === i), err: parent.b.dir === i ? null : G.checkTurn(x, y, i), run: () => { if (parent.b.dir !== i) G.turnFloor(x, y, i); } }); });
    if (kind === 'pasture') return Object.keys(C.livestock.kinds).map((k, i) => { const L = C.livestock, gd = L.goods[L.kinds[k].good]; return E({ id: 'rel-' + k, label: L.kinds[k].name, sprite: k + '.idle', key: String(i + 1), count: G.barn[k] || 0, cost: { ap: G.apCost(x, y) }, note: '毎朝 ' + gd.name + '(' + gd.price + 'C)', err: G.checkRelease(x, y, k), run: () => { const done = G.releaseAnimal(x, y, k); if (done && ui().hold) ui().hold('pasture', k); return done; } }); });
    if (kind === 'home') return G.robots.map((r, i) => actE('home', x, y, i, G.robotName(r), 'clone', String(i + 1), { note: r.home ? `今の持ち場 (${r.home.x}, ${r.home.y})` + (r.active ? '' : '・充電中') : '', robot: i }));
    if (kind === 'prio') return C.priorities.map(([p, name], i) => E({ id: 'prio-' + p, label: name, icon: 'target', key: String(i + 1), checked: parent.b.priority === p, note: { first: '母屋に一番近い敵', strong: 'HPが一番多い敵', near: 'ワナに一番近い敵' }[p], run: () => G.setPriority(parent.b, p) }));
    return [];
  };

  // ---------- 右クリックメニュー(DOM) ----------
  let cur = null;   // { x, y, data, sub, subKind, subData, hoverType }
  const box = () => $('ctx');
  M.isOpen = () => !!cur;
  M.current = () => cur;
  function stageXY(cx, cy) { const r = $('stage').getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top, w: r.width, h: r.height }; }
  M.open = function (x, y, clientX, clientY) {
    const data = M.entriesFor(x, y); if (!data) return;
    if (sel) M.deselect(); // 情報パネルとメニューを重ねない
    const had = !!cur;
    cancelPend();
    cur = { x, y, data, cx: clientX, cy: clientY, sub: null };
    M.hideTip();
    renderMenu(true);
    if (!had) G.sfx('ui_open');
  };
  M.close = function (silent) {
    if (!cur) return;
    cancelPend();
    cur = null; const b = box(); b.innerHTML = ''; b.className = 'hidden';
    if (ui().setPreview) ui().setPreview(null);
    if (!silent) G.sfx('ui_close');
  };
  M.refresh = function () { if (cur) { cur.data = M.entriesFor(cur.x, cur.y); renderMenu(false); } };
  function entryHtml(e, i, isSub) {
    const dis = !!e.err && !e.hint;
    const cls = ['mi', dis ? 'dis' : '', e.hint ? 'hint' : '', e.sub ? 'has-sub' : '', e.checked ? 'checked' : '', e.warn ? 'warnrow' : '', cur && cur.sub === i && !isSub ? 'open' : '', cur && (isSub ? cur.subFocus === i : cur.focus === i) ? 'kf' : ''].join(' ');
    const ic = e.sprite ? M.sprite(e.sprite) : M.icon(e.icon);
    const count = e.count != null ? `<span class="cnt">×${e.count}</span>` : '';
    return `<div class="${cls}" data-i="${i}">${ic}<span class="lb"><span class="nm">${e.checked ? '● ' : ''}${esc(e.label)}${count}</span>${e.note ? `<small class="nt">${esc(e.note)}</small>` : ''}${dis || e.hint ? `<small class="why">${esc(e.err)}</small>` : ''}</span>` +
      `<span class="costs">${costHtml(e.cost)}</span>${e.key ? `<kbd>${e.key}</kbd>` : ''}${e.sub ? '<span class="arr">▶</span>' : ''}</div>`;
  }
  function renderMenu(fresh) {
    const b = box(), d = cur.data;
    let h = `<div class="menu${fresh ? ' anim' : ''}"><div class="mh">${d.sprite ? M.sprite(d.sprite, 'big') : d.tile ? tileIcon(d.tile) : ''}<div class="mt"><b>${d.title}</b><span class="xy">(${d.x}, ${d.y})</span></div></div>`;
    if (d.rows.length) h += '<div class="rows">' + d.rows.map((r) => `<div class="row ${r.cls || ''}">${M.icon(r.ic)}<span>${esc(r.t)}</span></div>`).join('') + '</div>';
    if (d.radar && d.radar.floor) h += `<div class="mrad">${M.radar(G.floorRadar(d.radar.floor), null, 124, { cls: 'small' })}</div>`;
    else if (d.radar) { const rv = G.radar(G.trapStats(d.radar.type, d.radar.lv)), nv = d.radar.next ? G.radar(G.trapStats(d.radar.type, d.radar.next)) : null; h += `<div class="mrad"><div class="rk">${M.rankBadge(rv, nv)}</div>${M.radar(rv, nv, 124, { cls: 'small' })}</div>`; }
    if (d.entries.length) h += '<div class="items">' + d.entries.map((e, i) => entryHtml(e, i)).join('') + '</div>';
    else if (!d.rows.length) h += '<div class="empty">ここでできることはないメモ。</div>';
    h += '<div class="mf">↑↓ 選ぶ  Enter 決定  →← サブメニュー  Esc 閉じる</div></div>';
    if (cur.sub != null) h += subHtml();
    b.innerHTML = h; b.className = '';
    // 位置: カーソルの右下。はみ出すなら反対側へ
    const m = b.querySelector('.menu'), st = stageXY(cur.cx, cur.cy);
    const mw = m.offsetWidth || 240, mh = m.offsetHeight || 200;
    let x = st.x + 4, y = st.y + 4, ox = 'left', oy = 'top';
    if (x + mw > st.w - 4) { x = st.x - mw - 4; ox = 'right'; }
    if (y + mh > st.h - 4) { y = Math.max(4, st.h - mh - 4); oy = 'bottom'; }
    x = Math.max(4, x);
    m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.transformOrigin = ox + ' ' + oy;
    cur.mx = x; cur.my = y; cur.mw = mw;
    const f = b.querySelector('.flyout');
    if (f) placeFlyout(f, m);
    wire(b);
    if (fresh) M.animateRadars(m);
  }
  function tileIcon(name) {
    const u = spriteUrl('tile.' + name);
    return u ? `<i class="spr big" style="background-image:url(${u})"></i>` : `<i class="spr big fb" style="--c:${({ waste: '#5a3d50', plain: '#7a4f38', rich: '#5a3a2c', best: '#3c2a40' })[name]}"></i>`;
  }
  function placeFlyout(f, m) {
    const st = $('stage').getBoundingClientRect();
    const item = m.querySelector(`.mi[data-i="${cur.sub}"]`);
    const fw = f.offsetWidth || 300, fh = f.offsetHeight || 200;
    let x = cur.mx + cur.mw - 2;
    if (x + fw > st.width - 4) x = cur.mx - fw + 2;
    let y = cur.my + (item ? item.offsetTop : 0) - 6;
    if (y + fh > st.height - 4) y = Math.max(4, st.height - fh - 4);
    f.style.left = Math.max(4, x) + 'px'; f.style.top = y + 'px';
  }
  function subHtml() {
    const e = cur.data.entries[cur.sub];
    cur.subData = M.subEntries(e.sub, cur.x, cur.y, e);
    const anim = cur.subAnim ? ' anim' : ''; cur.subAnim = false;
    if (e.sub === 'build') {
      const cards = cur.subData.map((s, i) => `<div class="bc mi${s.err ? ' dis' : ''}${cur.hoverType === s.type ? ' hov' : ''}${cur.subFocus === i ? ' kf' : ''}" data-s="${i}">${M.sprite(s.type, 'big')}<span class="nm">${esc(s.label)}</span><span class="pr">${C.buildings[s.type].kind === 'trap' && !G.unlocked.includes(s.type) ? '未解放' : C.buildings[s.type].cost + 'C'}</span><kbd>${s.key}</kbd></div>`).join('');
      return `<div class="flyout build${anim}"><div class="grid">${cards}</div><div class="detail">${buildDetail(cur.hoverType)}</div></div>`;
    }
    return `<div class="flyout${anim}">${cur.subData.map((s, i) => entryHtml(s, i, true).replace('data-i=', 'data-s=')).join('')}</div>`;
  }
  // 建物の詳細(ワナならレーダーチャート)
  function buildDetail(type) {
    if (!type) return '<div class="hintline">建物にマウスを乗せると性能が出るメモ</div>';
    const d = C.buildings[type], s = cur.subData.find((q) => q.type === type);
    const rv = d.kind === 'trap' ? G.radar(G.trapStats(type, 1)) : d.kind === 'floor' ? G.floorRadar(type) : null;
    let h = `<div class="dt-h">${M.sprite(type)}<b>${d.name}</b>${rv && d.kind === 'trap' ? M.rankBadge(rv) : ''}<span class="cc mo">${M.icon('money')}${d.cost}</span></div><div class="dt-note">${esc(d.note || '')}</div>`;
    if (d.kind === 'trap') h += `<div class="dt-row">${M.radar(rv, null, 112, { cls: 'small' })}<div class="stats">${M.trapStatsHtml(type, 1)}</div></div>`;
    if (d.kind === 'floor') h += `<div class="dt-row">${M.radar(rv, null, 112, { cls: 'small' })}<div class="stats">${M.floorStatsHtml(type)}</div></div>`;
    if (s && s.err) h += `<div class="why">${esc(s.err)}</div>`;
    return h;
  }
  // 親メニューの行にマウスが来たとき(フォーカス・プレビュー・音)。サブメニューの開け閉めは hoverIntent() で決める
  function focusRow(i) {
    const b = box(), e = cur.data.entries[i]; if (!e) return;
    if (cur.hoverRow === i) return;
    cur.hoverRow = i;
    G.sfx('ui_hover', { volume: 0.4 });
    cur.focus = i; b.querySelectorAll('.menu .mi.kf').forEach((q) => q.classList.remove('kf'));
    const m = b.querySelector('.menu');
    if (m) m.classList.toggle('show-pv', !!e.preview);
    if (cur.sub == null || cur.sub === i) setPreviewFor(e);
  }
  // サブメニューを i の行に切り替える(i の行にサブメニューがなければ閉じる)
  function activate(i) {
    cancelPend();
    if (!cur) return;
    const e = cur.data.entries[i]; if (!e) return;
    if (e.sub && cur.sub !== i) { cur.sub = i; cur.hoverType = null; cur.subFocus = null; cur.subAnim = true; renderMenu(false); }
    else if (!e.sub && cur.sub != null) { cur.sub = null; cur.subFocus = null; renderMenu(false); }
    setPreviewFor(e);
  }
  // ---- サブメニューの「ホバーの意図」 ----
  // 開いているサブメニューへ斜めに動かす途中で、ほかの親の行(肥料・建設など)を通ってもすぐには切り替えない。
  // ・サブメニューの方へ動いている(マウスの少し前の位置を頂点に、サブメニューの手前のふちへの三角形の中)なら INTENT_MS 待つ
  // ・そうでなくても DWELL_MS はその行にとどまった時だけ切り替える(さっと通りすぎただけでは変わらない)
  // ・サブメニューの上にいる間・開いた親の行の上にいる間は、待っている切り替えを取り消す。メニューの外に出ても閉じない
  const INTENT_MS = 320, DWELL_MS = 140;
  let pend = null; const trail = [];
  function cancelPend() { if (pend) { clearTimeout(pend.timer); pend = null; } }
  function armPend(i, ms) {
    if (pend && pend.i === i && pend.ms <= ms && ms === DWELL_MS) return; // 同じ行で短い待ちはそのまま
    cancelPend();
    pend = { i, ms, timer: setTimeout(() => { const p = pend; pend = null; if (cur && p && cur.hoverRow === p.i && !cur.overFly) activate(p.i); }, ms) };
  }
  function towardFly(x, y) {
    const f = box().querySelector('.flyout'); if (!f || trail.length < 2) return false;
    const r = f.getBoundingClientRect(), [ax, ay] = trail[0];
    const ex = (r.left + r.right) / 2 < ax ? r.right : r.left; // サブメニューの手前のふち
    if (Math.abs(x - ax) < 0.5 && Math.abs(y - ay) < 0.5) return !!(pend && pend.ms === INTENT_MS);
    if ((ex - ax) * (x - ax) <= 0) return false;                // サブメニューと反対へ動いた
    const by = r.top - 24, cy = r.bottom + 24;                    // 三角形 A(少し前の位置) / B(ふちの上) / C(ふちの下)
    const s = (bx, byy, cx, cyy) => (x - cx) * (byy - cyy) - (bx - cx) * (y - cyy);
    const d1 = s(ax, ay, ex, by), d2 = s(ex, by, ex, cy), d3 = s(ex, cy, ax, ay);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }
  function hoverIntent(ev) {
    if (!cur) { trail.length = 0; return; }
    const now = performance.now();
    trail.push([ev.clientX, ev.clientY, now]);
    while (trail.length > 2 && now - trail[1][2] > 90) trail.shift();
    const tg = ev.target, inFly = !!(tg && tg.closest && tg.closest('#ctx .flyout'));
    const row = !inFly && tg && tg.closest ? tg.closest('#ctx .menu .mi') : null;
    cur.overFly = inFly;
    if (inFly) { cancelPend(); return; }
    if (!row) { cur.hoverRow = null; cancelPend(); return; }       // 親メニューの見出し・すき間・メニューの外: 今のまま
    const i = +row.getAttribute('data-i'), e = cur.data.entries[i];
    focusRow(i);
    if (cur.sub === i) { cancelPend(); return; }                  // 開いている親の行
    if (cur.sub == null) { if (e.sub) activate(i); return; }      // まだ何も開いていない: すぐ開く
    armPend(i, towardFly(ev.clientX, ev.clientY) ? INTENT_MS : DWELL_MS);
  }
  document.addEventListener('mousemove', hoverIntent, true);
  function wire(b) {
    b.querySelectorAll('.menu .mi').forEach((el) => {
      const i = +el.getAttribute('data-i'), e = cur.data.entries[i];
      el.onclick = (ev) => { ev.stopPropagation(); cancelPend(); runEntry(e, i); };
    });
    b.querySelectorAll('.flyout .mi').forEach((el) => {
      const i = +el.getAttribute('data-s'), s = cur.subData[i];
      el.onmouseenter = () => {
        G.sfx('ui_hover', { volume: 0.3 });
        if (s.type && cur.hoverType !== s.type) {
          cur.hoverType = s.type;
          b.querySelectorAll('.flyout .bc').forEach((c) => c.classList.toggle('hov', c === el));
          const det = b.querySelector('.flyout .detail'); det.innerHTML = buildDetail(s.type); M.animateRadars(det); placeFlyout(b.querySelector('.flyout'), b.querySelector('.menu'));
        }
        setPreviewFor(s);
      };
      el.onclick = (ev) => { ev.stopPropagation(); runSub(s); };
    });
  }
  function setPreviewFor(e) {
    if (!ui().setPreview) return;
    if (e.type) ui().setPreview({ build: e.type, x: cur.x, y: cur.y });
    else if (e.robot != null) ui().setPreview({ home: e.robot, x: cur.x, y: cur.y });
    else if (e.sub === 'home' || e.id === 'move-home') ui().setPreview({ ranges: true });
    else if (e.id === 'plant' || (e.id === 'build' && false)) ui().setPreview({ water: true });
    else if (e.sub === 'build') ui().setPreview({ water: false, power: true });
    else ui().setPreview(null);
  }
  function runEntry(e, i) {
    if (e.sub) { if (e.err) { G.toast(e.err, 'err'); return; } if (cur.sub !== i) { cur.sub = i; cur.hoverType = null; cur.subFocus = null; cur.subAnim = true; renderMenu(false); } return; }
    if (e.hint) return;
    if (e.err) { G.toast(e.err, 'err'); shakeItem(i); return; }
    M.close(true);
    if (e.run) e.run();
  }
  function runSub(s) {
    if (s.err) { G.toast(s.err, 'err'); return; }
    M.close(true);
    if (s.run) s.run();
  }
  function shakeItem(i) { const el = box().querySelector(`.menu .mi[data-i="${i}"]`); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
  // キー操作(メニューが開いている時)。使ったら true
  // ↑↓ で選ぶ、Enter で実行、→ でサブメニューを開く、← で戻る
  function focusMain(i) {
    const n = cur.data.entries.length; if (!n) return;
    cur.focus = (i + n) % n; cur.subFocus = null;
    const e = cur.data.entries[cur.focus];
    if (cur.sub != null && cur.sub !== cur.focus) cur.sub = null;
    renderMenu(false); setPreviewFor(e);
    G.sfx('ui_hover', { volume: 0.4 });
  }
  function focusSub(i) {
    const n = (cur.subData || []).length; if (!n) return;
    cur.subFocus = (i + n) % n;
    const s = cur.subData[cur.subFocus];
    if (s.type) cur.hoverType = s.type;
    renderMenu(false); setPreviewFor(s);
    G.sfx('ui_hover', { volume: 0.3 });
  }
  function openSubByKey() {
    const e = cur.data.entries[cur.focus]; if (!e || !e.sub) return false;
    if (e.err) { G.toast(e.err, 'err'); return true; }
    cur.sub = cur.focus; cur.hoverType = null; cur.subAnim = true; renderMenu(false); focusSub(0); return true;
  }
  M.key = function (ev) {
    if (!cur) return false;
    const k = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    const inSub = cur.sub != null && cur.subFocus != null && cur.subData;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      const d = k === 'ArrowDown' ? 1 : -1;
      if (inSub) focusSub(cur.subFocus + d); else focusMain(cur.focus == null ? (d > 0 ? 0 : -1) : cur.focus + d);
      return true;
    }
    if (k === 'ArrowRight') { if (!inSub) { if (cur.focus == null) focusMain(0); else openSubByKey(); } return true; }
    if (k === 'ArrowLeft') { if (cur.sub != null) { cur.sub = null; cur.subFocus = null; cur.hoverType = null; renderMenu(false); G.sfx('ui_close', { volume: 0.4 }); } return true; }
    if (k === 'Enter' || k === ' ') {
      if (inSub) runSub(cur.subData[cur.subFocus]);
      else if (cur.focus != null) { const e = cur.data.entries[cur.focus]; if (e.sub) openSubByKey(); else runEntry(e, cur.focus); }
      return true;
    }
    if (k === 'Escape') { if (cur.sub != null) { cur.sub = null; cur.subFocus = null; renderMenu(false); } else M.close(); return true; }
    if (cur.sub != null && cur.subData) { const s = cur.subData.find((q) => q.key === k); if (s) { runSub(s); return true; } }
    const i = cur.data.entries.findIndex((e) => e.key === k);
    if (i >= 0) { runEntry(cur.data.entries[i], i); return true; }
    return /^[A-Z0-9]$/.test(k); // メニュー中はほかのショートカットを止める
  };
  M.contains = (el) => { const b = box(); return !!(b && el && b.contains && b.contains(el)); };

  // ---------- マスの情報カード(ツールチップ) ----------
  let tipKey = '', tipT = 0;
  M.hideTip = function () { const t = $('tip'); if (t) t.className = 'hidden'; tipKey = ''; };
  M.tip = function (dt, hover, mouse) {
    const tip = $('tip');
    if (!hover || cur || !mouse || G.phase === 'title' || G.phase === 'over' || G.phase === 'reward' || G.modalOpen) { M.hideTip(); tipT = 0; return; }
    const tool = ui().tool, arg = ui().toolArg;
    const key = hover.x + ',' + hover.y + '|' + tool + '|' + arg;
    if (key !== tipKey) { tipKey = key; tipT = 0; tip.className = 'hidden'; }
    tipT += dt;
    if (tipT < 0.25) return;
    // 0.25 秒ごとに中身を更新
    if (tip.className === 'hidden' || Math.floor(tipT * 4) !== Math.floor((tipT - dt) * 4)) {
      const d = M.entriesFor(hover.x, hover.y); if (!d) return;
      let h = `<div class="th">${d.sprite ? M.sprite(d.sprite) : ''}<b>${d.title}</b></div>`;
      h += d.rows.slice(0, 6).map((r) => `<div class="row ${r.cls || ''}">${M.icon(r.ic)}<span>${esc(r.t)}</span></div>`).join('');
      if (tool && G.phase === 'day') {
        const err = G.check(tool, hover.x, hover.y, arg), cost = G.cost(tool, hover.x, hover.y, arg);
        h += `<div class="tact ${err ? 'bad' : 'good'}">${err ? esc(err) : tool === 'harvest' ? 'ダブルクリックで収穫' : tool === 'home' ? 'クリックで' + esc(G.robotName(G.robots[arg | 0] || {})) + 'の持ち場をここに(AP なし)' : tool === 'plant' || tool === 'build' || tool === 'till' || tool === 'fert' || tool === 'pasture' ? '左クリックで実行(連続で使えます・Esc/右クリックで解除)' : '左クリックで実行'} <span class="costs">${err ? '' : costHtml(cost)}</span></div>`;
        if (!err && cost.ap > 1) h += `<div class="tact heavy"><i class="sweat"></i>ロボの範囲の外: 遠くまで歩くので <b>AP ${cost.ap}</b>(大変!)</div>`;
      } else if (d.entries.length) {
        if (G.phase === 'day' && !G.check('harvest', hover.x, hover.y)) h += `<div class="tact good">ダブルクリックで収穫</div>`; // 育った作物
        h += `<div class="tfoot">クリックで ${d.entries.filter((e) => !e.err).map((e) => e.label.replace(/<[^>]+>/g, '')).slice(0, 3).join('・') || 'メニュー'}</div>`;
      }
      tip.innerHTML = h;
      const wasHidden = tip.className === 'hidden';
      tip.className = wasHidden ? 'in' : '';
      const st = stageXY(mouse.x, mouse.y), w = tip.offsetWidth || 180, hh = tip.offsetHeight || 80;
      let x = st.x + 16, y = st.y + 18;
      if (x + w > st.w - 4) x = st.x - w - 12;
      if (y + hh > st.h - 4) y = st.y - hh - 10;
      tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px';
    }
  };

  // 持ち場を動かしたら道具をしまう(続けて置く道具ではない)
  G.on((type) => { if (type === 'robotHome' && ui().tool === 'home' && ui().setTool) ui().setTool(null); });

  // ---------- ワナの情報パネル ----------
  let sel = null, selKey = '', selRadarKey = '';
  M.selected = () => sel;
  M.select = function (b) { sel = b; selKey = ''; selRadarKey = ''; G.sfx('ui_open'); M.updateInfo(true); };
  M.deselect = function () { if (!sel) return; sel = null; const p = $('info'); p.className = 'hidden'; p.innerHTML = ''; G.sfx('ui_close'); };
  M.updateInfo = function () {
    const p = $('info');
    if (sel && (!G.tile(sel.x, sel.y) || G.tile(sel.x, sel.y).b !== sel || G.phase === 'title' || G.phase === 'over')) { sel = null; p.className = 'hidden'; return; }
    if (!sel) return;
    const b = sel, d = C.buildings[b.type], maxLv = C.trapLevels.length;
    const upErr = G.check('upgrade', b.x, b.y), dmErr = G.check('demolish', b.x, b.y), uc = G.upgradeCost(b);
    const key = [b.lv, b.kills, b.shots, Math.round(b.dmgDone || 0), b.priority, b.connected, b.shut, G.money, G.ap, G.phase, upErr, dmErr].join('|');
    if (key === selKey) return; selKey = key;
    const rk = b.type + b.lv;
    const ts = trapState(b);
    const stars = '★'.repeat(b.lv) + '☆'.repeat(maxLv - b.lv);
    const prio = C.priorities.map(([q, name]) => `<button class="seg${b.priority === q ? ' on' : ''}" data-p="${q}">${name}</button>`).join('');
    const head = `<div class="ih">${M.sprite(b.type, 'big')}<div><b>${d.name}</b><span class="stars">${stars}</span><div class="row ${ts.cls}">${M.icon('power')}<span>${ts.t}</span></div></div><button class="x" title="閉じる (Esc)">×</button></div>`;
    const rv = G.radar(G.trapStats(b.type, b.lv)), nv = b.lv < maxLv ? G.radar(G.trapStats(b.type, b.lv + 1)) : null;
    const body = `<div class="ibody">${M.rankLine(rv)}<div class="irad"></div><div class="stats">${M.trapStatsHtml(b.type, b.lv, null, b)}</div>${M.recordHtml(b)}</div>` +
      `<div class="prio"><span>${M.icon('target')}優先ターゲット</span><div class="segs">${prio}</div></div>` +
      `<div class="ibtn"><button class="up${upErr ? ' dis' : ''}" title="${esc(upErr || '')}">${M.icon('upgrade')}${b.lv < maxLv ? `強化 Lv${b.lv + 1} <span class="cc mo">${M.icon('money')}${uc}</span>` : '最大レベル'}<kbd>U</kbd></button>` +
      `<button class="dm${dmErr ? ' dis' : ''}" title="${esc(dmErr || '')}">${M.icon('demolish')}撤去 <span class="cc rf">+${G.refund(b)}C</span><kbd>X</kbd></button></div>` +
      (upErr && b.lv < maxLv ? `<div class="why">${esc(upErr)}</div>` : '');
    const oldRad = p.querySelector('.irad');
    const keepRad = selRadarKey === rk && oldRad ? oldRad.innerHTML : null;
    p.innerHTML = head + body; p.className = keepRad ? '' : 'in';
    const rad = p.querySelector('.irad');
    if (keepRad) rad.innerHTML = keepRad;
    else { selRadarKey = rk; rad.innerHTML = M.radar(rv, nv, 136); M.animateRadars(rad); }
    p.querySelector('.x').onclick = () => M.deselect();
    p.querySelectorAll('.seg').forEach((s) => (s.onclick = () => { G.setPriority(b, s.getAttribute('data-p')); selKey = ''; M.updateInfo(); }));
    const up = p.querySelector('.up');
    up.onmouseenter = () => p.classList.add('show-pv'); up.onmouseleave = () => p.classList.remove('show-pv');
    up.onclick = () => { if (upErr) G.toast(upErr, 'err'); else { G.act('upgrade', b.x, b.y); selKey = ''; M.updateInfo(); } };
    p.querySelector('.dm').onclick = () => { if (dmErr) G.toast(dmErr, 'err'); else { G.act('demolish', b.x, b.y); M.deselect(); } };
  };
  M.infoKey = function (ev) {
    if (!sel) return false;
    const k = ev.key.toUpperCase();
    if (ev.key === 'Escape') { M.deselect(); return true; }
    if (k === 'U') { if (!G.act('upgrade', sel.x, sel.y)) return true; selKey = ''; M.updateInfo(); return true; }
    if (k === 'X') { if (G.act('demolish', sel.x, sel.y)) M.deselect(); return true; }
    if (k === 'T') { const ps = C.priorities.map((p) => p[0]); G.setPriority(sel, ps[(ps.indexOf(sel.priority) + 1) % ps.length]); selKey = ''; M.updateInfo(); return true; }
    return false;
  };

  // ---------- 建設ボタンにマウスを乗せた時の性能カード ----------
  M.buildPop = function (btn, type) {
    const p = $('bpop'); if (!p) return;
    const d = C.buildings[type];
    const rv = d.kind === 'trap' ? G.radar(G.trapStats(type, 1)) : null, nv = rv ? G.radar(G.trapStats(type, 3)) : null;
    let h = `<div class="dt-h">${M.sprite(type)}<b>${d.name}</b>${rv ? `<span class="rkl">総合</span>${M.rankBadge(rv, nv)}` : ''}<span class="cc mo">${M.icon('money')}${d.cost}</span></div><div class="dt-note">${esc(d.note || '')}</div>`;
    if (d.kind === 'trap') { h += `<div class="dt-row"><div class="radw">${M.radar(rv, nv, 120)}</div><div class="stats">${M.trapStatsHtml(type, 1)}<div class="st lvnote"><span>点線 = Lv3まで強化した時</span></div></div></div>`; }
    if (d.kind === 'floor') h += `<div class="dt-row"><div class="radw">${M.radar(G.floorRadar(type), null, 120)}</div><div class="stats">${M.floorStatsHtml(type)}<div class="st lvnote"><span>道の上に置く床のワナ</span></div></div></div>`;
    if (d.kind === 'trap' && !G.unlocked.includes(type)) h += '<div class="why">未解放: シーズン報酬で設計図がもらえるメモ</div>';
    p.innerHTML = h; p.className = 'in show-pv';
    const st = $('stage').getBoundingClientRect(), r = btn.getBoundingClientRect();
    const w = p.offsetWidth || 300;
    p.style.left = Math.max(4, Math.min(st.width - w - 4, r.left - st.left + r.width / 2 - w / 2)) + 'px';
    p.style.top = 'auto';
    // メモリの吹き出し(画面の下)にかぶらないよう、その上に出す
    const talk = $('talk'), talkTop = talk && talk.offsetTop ? talk.offsetTop : st.height;
    p.style.bottom = Math.max(st.height - talkTop + 4, st.height - (r.top - st.top) + 8) + 'px';
    M.animateRadars(p);
  };
  M.hideBuildPop = function () { const p = $('bpop'); if (p) { p.className = 'hidden'; p.innerHTML = ''; } };
})();
