// 品種改良(熟練度)。作物の品種ごとに「収穫した数」で熟練度がたまり、しきい値ごとにポイントがもらえる。
// ポイント1つで 4つの軸(小さい⇔大きい・軽い⇔重い・辛い⇔甘い・渋い⇔淡い)のどれかを1段階どちらかへ動かせる(AP は使わない)。
// 次にまくタネから性質(売値・育つ日数・虫やカラス・ロケットの重さ)と名前(「やや大きいルナカブ」など)が変わる。
// 数値はすべて CFG.breed。ゲームの計算(game.js)からは SF.breed.* を呼ぶだけ。ランごとにリセット(G.breed)。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, BC = C.breed;
  const B = (SF.breed = {});
  const AX = BC.axes, MAXL = BC.maxLevel;
  const $ = (id) => document.getElementById(id);
  const sfx = (n, o) => G.sfx(n, o);

  // =====================================================================
  // 状態(G.breed[作物] = { xp, spent, tr: { size, taste, weight, astr } })
  // tr の値は -MAXL〜+MAXL。マイナス = 軸の a = パネルの左・◀(小さい・軽い・辛い・渋い)、プラス = b = 右・▶(大きい・重い・甘い・淡い)
  // =====================================================================
  const zero = () => { const o = {}; for (const a of AX) o[a.id] = 0; return o; };
  B.zero = zero;
  B.st = function (k) {
    if (!G.breed) G.breed = {};
    return G.breed[k] || (G.breed[k] = { xp: 0, spent: 0, tr: zero() });
  };
  B.reset = () => { G.breed = {}; };
  G.on((type) => { if (type === 'newRun') B.reset(); });
  // 植えた時の写し。pb = 今までに使ったポイント(品種改良のごほうび: 1つにつき売値 +BC.priceBonus)
  B.traits = (k) => Object.assign(zero(), B.st(k).tr, { pb: B.st(k).spent | 0 });
  B.bonus = (tr) => (tr ? (tr.pb | 0) * (BC.priceBonus || 0) : 0);
  B.earned = (k) => { const xp = B.st(k).xp; return BC.thresholds.filter((t) => xp >= t).length; };
  B.points = (k) => B.earned(k) - B.st(k).spent;
  B.next = (k) => { const xp = B.st(k).xp; const t = BC.thresholds.find((v) => v > xp); return t == null ? null : t; };
  B.prevAt = (k) => { const xp = B.st(k).xp; let p = 0; for (const t of BC.thresholds) if (t <= xp) p = t; return p; };
  const keys = () => (G.cropKeys ? G.cropKeys() : Object.keys(C.crops)); // 一覧に出す品種(合成で見つけたかけあわせも)
  B.total = () => Object.keys(C.crops).reduce((a, k) => a + Math.max(0, B.points(k)), 0);

  // =====================================================================
  // 効果(段階ぶん足し算)。同じ性質の組み合わせは何度も計算しないように覚えておく(夜は毎ステップ呼ばれる)
  // =====================================================================
  const KEYS = ['price', 'grow', 'smell', 'eat', 'load', 'crow', 'soil'];
  const cache = new Map();
  const keyOf = (tr) => AX.map((a) => (tr && tr[a.id]) | 0).join(',');
  B.mods = function (tr) {
    const key = keyOf(tr);
    let m = cache.get(key);
    if (m) return m;
    m = {}; for (const k of KEYS) m[k] = 0;
    for (const a of AX) {
      const lv = (tr && tr[a.id]) | 0; if (!lv) continue;
      const e = BC.effects[a.id][lv < 0 ? 'a' : 'b'], n = Math.abs(lv);
      for (const k in e) m[k] += e[k] * n;
    }
    for (const k of KEYS) m[k] = Math.round(m[k] * 1000) / 1000;
    cache.set(key, m);
    return m;
  };
  B.priceMult = (tr) => (tr ? Math.max(0.2, 1 + B.mods(tr).price + B.bonus(tr)) : 1); // 軸の効果 + 改良のごほうび
  B.eatMult = (tr) => (tr ? Math.max(0.3, 1 + B.mods(tr).eat) : 1);
  B.load = (tr) => (tr ? Math.max(0.3, 1 + B.mods(tr).load) : 1);
  B.smell = (tr) => (tr ? B.mods(tr).smell : 0);
  B.crow = (tr) => { if (!tr) return 0; const v = B.mods(tr).crow; return v >= BC.crowIgnore ? Infinity : v; };
  B.poorMult = (tr) => Math.min(1, C.poorSoilMult + (tr ? B.mods(tr).soil : 0));
  B.days = (k, tr) => { const d = C.crops[k].days; return Math.max(1, Math.round(d * (1 - B.mods(tr || B.st(k).tr).grow))); };
  B.basePrice = (k, tr) => Math.round(C.crops[k].price * B.priceMult(tr || B.traits(k)));
  // 「+10%」(改良のごほうびの表示。なければ '')
  B.bonusText = (k) => { const b = B.bonus(B.traits(k)); return b ? '改良+' + Math.round(b * 100) + '%' : ''; };

  // =====================================================================
  // 名前: 強い順に2つまで。「やや大きい」「大きい」「とても大きい」、2つなら1つ目を「〜くて」でつなぐ
  //   例: 大きくて甘いルナカブ / とても重くてやや渋いネビュラトマト(同じ強さなら 大きさ → 重さ → 味 → 渋さ)
  // =====================================================================
  const renyo = (w) => (w.endsWith('い') ? w.slice(0, -1) + 'くて' : w + 'で');
  B.word = (axis, lv) => { const a = AX.find((x) => x.id === axis); return lv < 0 ? a.a : a.b; };
  B.adjs = function (tr) {
    const out = [];
    AX.forEach((a, i) => { const lv = (tr && tr[a.id]) | 0; if (lv) out.push({ axis: a.id, lv, n: Math.abs(lv), i, word: lv < 0 ? a.a : a.b }); });
    out.sort((p, q) => q.n - p.n || p.i - q.i);
    return out;
  };
  B.prefix = function (tr) {
    const top = B.adjs(tr).slice(0, BC.nameMax);
    return top.map((d, j) => (BC.degree[d.n] || '') + (j < top.length - 1 ? renyo(d.word) : d.word)).join('');
  };
  B.name = (k, tr) => (C.crops[k] ? B.prefix(tr || B.st(k).tr) + C.crops[k].name : k);
  B.cropName = (c) => B.name(c.crop, c.tr || zero());
  B.itemName = (it) => B.name(it.crop, it.tr || zero());
  // 「大きい+2・甘い+1」(表示用)
  B.summary = (tr) => B.adjs(tr).map((d) => d.word + '+' + d.n).join('・') + (B.bonus(tr) ? '・改良ごほうび 売値+' + Math.round(B.bonus(tr) * 100) + '%' : '');

  // 効果の説明(1行ずつ)。good = 得なこと
  const pct = (v) => Math.round(Math.abs(v) * 100) + '%';
  const sgn = (v) => (v > 0 ? '+' : '−');
  const LINES = {
    price: (v) => ({ t: '売値 ' + sgn(v) + pct(v), good: v > 0 }),
    grow: (v) => ({ t: '育つ日数 ' + sgn(-v) + pct(v), good: v > 0 }),
    smell: (v) => ({ t: 'バッタのにおい ' + sgn(v) + Math.abs(v) + 'マス', good: v < 0 }),
    eat: (v) => ({ t: '虫が食べる時間 ' + sgn(v) + pct(v), good: v > 0 }),
    load: (v) => ({ t: 'ロケットの重さ ' + sgn(v) + pct(v), good: v < 0 }),
    crow: (v) => ({ t: v >= BC.crowIgnore ? 'カラスが来ない' : v > 0 ? 'カラスがきらう' : 'カラスに好かれる', good: v > 0 }),
    soil: (v) => ({ t: '合わない土でも売値 ' + Math.round(Math.min(1, C.poorSoilMult + v) * 100) + '%', good: v > 0 }),
  };
  B.lines = function (m) { const out = []; for (const k of KEYS) if (m[k]) out.push(Object.assign({ k }, LINES[k](m[k]))); return out; };
  // 軸の片側・段階の効果
  B.sideLines = function (axis, lv) {
    if (!lv) return [];
    const e = BC.effects[axis][lv < 0 ? 'a' : 'b'], m = {}; for (const k of KEYS) m[k] = 0;
    for (const k in e) m[k] = Math.round(e[k] * Math.abs(lv) * 1000) / 1000;
    return B.lines(m);
  };

  // 見た目: 大きさで少し拡大・縮小、味・渋さで色合い(game-ui.js の drawCrop と、パネルの絵)
  B.look = function (tr) {
    if (!tr) return null;
    const s = 1 + ((tr.size | 0) * BC.look.size), f = []; // 大きい(+)は大きく描く
    const ta = tr.taste | 0, as = tr.astr | 0;
    if (ta > 0) f.push(`saturate(${1 + 0.15 * ta}) brightness(${1 + 0.04 * ta})`); // 甘い: あざやか
    if (ta < 0) f.push(`hue-rotate(${-8 * -ta}deg) saturate(${1 + 0.2 * -ta})`); // 辛い: 赤っぽく
    if (as < 0) f.push(`sepia(${0.15 * -as})`); // 渋い: くすんだ茶色
    if (as > 0) f.push(`saturate(${1 - 0.15 * as}) brightness(${1 + 0.05 * as})`); // 淡い: うすい色
    if (s === 1 && !f.length) return null;
    return { s, filter: f.join(' ') };
  };

  // =====================================================================
  // 収穫で熟練度(game.js の収穫から呼ぶ)
  // =====================================================================
  B.onHarvest = function (k, ripe, x, y) {
    if (!C.crops[k]) return 0;
    const st = B.st(k), before = B.earned(k);
    const gain = (BC.xpHarvest || 0) + (ripe ? BC.xpRipe || 0 : 0);
    st.xp += gain;
    const got = B.earned(k) - before;
    if (got > 0) {
      G.floatText('品種改良ポイント+' + got + '!', (x || 0) + 0.5, (y || 0) - 0.6, '#ffd27a', true);
      G.emit('breedPoint', { crop: k, x, y, n: got });
      const told = G.explain('breed', C.crops[k].name + 'をたくさん収穫して【熟練度】がたまったから、【品種改良ポイント】がもらえたメモ!上の【品種】ボタン(K)で ' +
        AX.map((a) => a.a + '⇔' + a.b).join('・') + ' のどれかに振れるメモ。AP はいらないメモ。次にまくタネから性質が変わって、名前も「やや' + AX[0].b + C.crops[k].name + '」みたいに変わるメモ!');
      if (!told) G.toast(C.crops[k].name + 'の品種改良ポイント+' + got + '!【品種】(K)で使えるメモ。');
      nudge();
    }
    return gain;
  };

  // =====================================================================
  // ポイントを使う。draft = 新しい性質。コスト = 動かした段階の合計(戻すのも1段階1ポイント)
  // =====================================================================
  B.cost = (k, draft) => AX.reduce((a, ax) => a + Math.abs(((draft[ax.id] | 0)) - (B.st(k).tr[ax.id] | 0)), 0);
  B.checkApply = function (k, draft) {
    if (!C.crops[k]) return '作物を選ぶメモ。';
    if (G.phase === 'title' || G.phase === 'over') return '今は品種改良できないメモ。';
    for (const a of AX) if (Math.abs(draft[a.id] | 0) > MAXL) return 'それ以上は変えられないメモ(' + MAXL + '段階まで)。';
    const c = B.cost(k, draft);
    if (c < 1) return '変えるところがないメモ。';
    if (c > B.points(k)) return 'ポイントが足りないメモ(' + c + '必要、今' + B.points(k) + ')。';
    return null;
  };
  B.apply = function (k, draft) {
    const e = B.checkApply(k, draft); if (e) { G.toast(e, 'err'); return false; }
    const st = B.st(k), c = B.cost(k, draft), from = B.name(k);
    st.spent += c;
    for (const a of AX) st.tr[a.id] = draft[a.id] | 0;
    const to = B.name(k);
    sfx('reward_pick');
    const bt = '売値は ' + B.basePrice(k) + 'C(改良のごほうび +' + Math.round(B.bonus(B.traits(k)) * 100) + '%)';
    G.say(from === to ? C.crops[k].name + 'の品種改良をしたメモ!' + bt + 'メモ。' : '品種改良した!「' + from + '」が「' + to + '」になったメモ!' + bt + '。次にまくタネから変わるメモ。');
    G.emit('breed', { crop: k });
    return true;
  };

  // =====================================================================
  // 画面: 品種改良パネル(HUD の【品種】ボタン / K キー / 作物のメニュー / タネまきの帯)
  // =====================================================================
  const stage = $('stage');
  const MN = SF.menu;
  function el(tag, cls, parent, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  const box = stage ? el('div', 'brd hidden', stage) : null;
  let open = false, sel = Object.keys(C.crops)[0], draft = null, pausedBefore = false, tab = 'breed';
  B.isOpen = () => open;
  B.tab = () => tab;
  // タブ: 'breed' = 品種改良 / 'fuse' = 品種合成(src/game-fusion.js が中身を作る)
  B.setTab = function (t) { if (t !== 'fuse' || SF.fusion) tab = t; if (open) render(); };
  B.render = () => render();
  B.selected = () => sel;
  B.draft = () => draft;
  B.open = function (k, t) {
    if (!box || G.phase === 'title' || G.phase === 'over') return false;
    if (k && C.crops[k]) sel = k;
    tab = t === 'fuse' && SF.fusion ? 'fuse' : 'breed';
    draft = B.traits(sel);
    if (!open) { pausedBefore = !!G.paused; G.paused = true; sfx('ui_open'); }
    open = true; render();
    return true;
  };
  B.close = function () {
    if (!open) return;
    open = false; box.className = 'brd hidden'; box.innerHTML = '';
    G.paused = pausedBefore || !!(SF.help && SF.help.isOpen && SF.help.isOpen());
    sfx('ui_close', { volume: 0.6 });
  };
  B.toggle = (k, t) => (open && (!t || t === tab) ? B.close() : B.open(k, t));
  function pick(k) { sel = k; draft = B.traits(k); render(); sfx('ui_select', { volume: 0.5 }); }
  // 軸を1段階動かす(d = -1: a 側へ / +1: b 側へ)。決めるまではただの下書き
  B.step = function (axis, d) {
    if (!draft) draft = B.traits(sel);
    const nv = (draft[axis] | 0) + d;
    if (Math.abs(nv) > MAXL) return false;
    const trial = Object.assign({}, draft, { [axis]: nv });
    if (B.cost(sel, trial) > B.cost(sel, draft) && B.cost(sel, trial) > B.points(sel)) { G.toast('ポイントが足りないメモ。もっと収穫して熟練度をためるメモ!', 'err'); shake(); return false; }
    draft = trial; render(); sfx('ui_select', { volume: 0.5 });
    return true;
  };
  function shake() { const p = box && box.querySelector('.bpts'); if (p) { p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); } }
  const SP = (k, cls, style) => `<span class="bwrap ${cls}" style="${style || ''}">${MN.sprite(k, 'bspr')}</span>`;
  function lookStyle(tr) {
    const lk = B.look(tr); if (!lk) return '';
    return `transform:scale(${lk.s.toFixed(2)});` + (lk.filter ? `filter:${lk.filter};` : '');
  }
  function bar(k) {
    const st = B.st(k), nx = B.next(k), pv = B.prevAt(k);
    const f = nx == null ? 1 : (st.xp - pv) / (nx - pv);
    return `<span class="bxpbar"><i style="width:${Math.round(f * 100)}%"></i></span>`;
  }
  // パネルの上のタブ
  function tabsHtml() {
    if (!SF.fusion) return `<b class="bt">${MN.icon('seed')} 品種改良</b>`;
    return `<span class="btabs"><button class="btab ${tab === 'breed' ? 'on' : ''}" data-tab="breed">${MN.icon('seed')} 品種改良</button>` +
      `<button class="btab ${tab === 'fuse' ? 'on' : ''}" data-tab="fuse">🎲 品種合成${SF.fusion.badge ? SF.fusion.badge() : ''}</button></span>`;
  }
  function render() {
    if (!open || !box) return;
    if (tab === 'fuse' && SF.fusion) {
      box.className = 'brd';
      box.innerHTML = `<div class="bpanel fuse"><div class="bhead">${tabsHtml()}<span class="bsub">ちがうタネ2つを合わせて、新しい品種を生む(サイコロ2つ・AP 0・昼だけ)</span><button class="x" title="とじる (Esc / K)">×</button></div>` + SF.fusion.html() + '</div>';
      return;
    }
    const k = sel, st = B.st(k), pts = B.points(k), cost = B.cost(k, draft), nx = B.next(k);
    const dtr = Object.assign({}, draft, { pb: (st.spent | 0) + cost }); // 決めたら使うポイントも入れた売値
    const cur = B.name(k), nw = B.name(k, draft), changed = cost > 0;
    const list = keys().map((c, i) => {
      const p = B.points(c);
      return `<button class="bcrop ${c === k ? 'on' : ''}" data-k="${c}">${SP(c, 'bsm', lookStyle(B.st(c).tr))}<span class="bcn"><b>${C.crops[c].name}</b><small>熟練度 ${B.st(c).xp}</small>${bar(c)}</span>` +
        (p > 0 ? `<span class="bdot">${p}</span>` : '') + (i < 9 ? `<kbd>${i + 1}</kbd>` : '') + `</button>`;
    }).join('');
    const rows = AX.map((a) => {
      const lv = draft[a.id] | 0, cv = st.tr[a.id] | 0;
      const cells = [];
      for (let v = -MAXL; v <= MAXL; v++) {
        const fill = (lv < 0 && v >= lv && v < 0) || (lv > 0 && v <= lv && v > 0);
        cells.push(`<i class="${v === 0 ? 'z ' : ''}${fill ? (v < 0 ? 'fa' : 'fb') : ''}${v === cv && cv !== 0 ? ' cur' : ''}${v === lv ? ' at' : ''}"></i>`);
      }
      const canA = lv > -MAXL, canB = lv < MAXL;
      const eff = B.sideLines(a.id, lv).map((l) => `<span class="${l.good ? 'g' : 'b'}">${l.good ? '▲' : '▼'}${l.t}</span>`).join('');
      const lab = lv ? (BC.degree[Math.abs(lv)] || '') + (lv < 0 ? a.a : a.b) : 'ふつう';
      return `<div class="bax" data-a="${a.id}"><button class="bm" data-a="${a.id}" data-d="-1" ${canA ? '' : 'disabled'} title="${a.a}へ">◀</button>` +
        `<span class="bla ${lv < 0 ? 'on' : ''}">${a.a}</span><span class="bseg">${cells.join('')}</span><span class="blb ${lv > 0 ? 'on' : ''}">${a.b}</span>` +
        `<button class="bp" data-a="${a.id}" data-d="1" ${canB ? '' : 'disabled'} title="${a.b}へ">▶</button>` +
        `<span class="bae"><b>${lab}</b>${eff || '<span class="n">効果なし</span>'}</span></div>`;
    }).join('');
    const m = B.mods(draft), tot = B.lines(m);
    const d0 = C.crops[k].days, dd = B.days(k, draft);
    const bon = B.bonus(dtr), bon0 = B.bonus(B.traits(k));
    const sum = `<span class="bprice">売値 <b>${B.basePrice(k, dtr)}C</b><small>(元 ${C.crops[k].price}C${changed && B.basePrice(k, dtr) !== B.basePrice(k) ? '・今 ' + B.basePrice(k) + 'C' : ''})</small></span>` +
      `<span class="bbonus ${bon > bon0 ? 'up' : ''}">改良のごほうび <b>+${Math.round(bon * 100)}%</b><small>(1ポイント +${Math.round((BC.priceBonus || 0) * 100)}%)</small></span>`;
    const sum2 = `<span>育つ <b>${dd}日</b><small>(元 ${d0}日)</small></span>` +
      (m.smell ? `<span>におい <b>${m.smell > 0 ? '+' : ''}${m.smell}マス</b></span>` : '') + (m.eat ? `<span>食べる時間 <b>×${B.eatMult(draft).toFixed(2)}</b></span>` : '') +
      (m.load ? `<span>ロケット <b>1回 約${Math.floor(C.rocket.capacity / B.load(draft) + 1e-9)}個</b></span>` : '') +
      (m.crow ? `<span>カラス <b>${LINES.crow(m.crow).t}</b></span>` : '') + (m.soil ? `<span><b>${LINES.soil(m.soil).t}</b></span>` : '');
    const sumAll = sum + sum2;
    const err = changed ? B.checkApply(k, draft) : null;
    box.className = 'brd';
    box.innerHTML = `<div class="bpanel"><div class="bhead">${tabsHtml()}<span class="bsub">収穫するほど熟練度がたまり、ポイントで性質を変えられる(AP 0・次にまくタネから)</span><button class="x" title="とじる (Esc / K)">×</button></div>` +
      `<div class="bmain"><div class="bside"><div class="blist">${list}</div>` +
      `<div class="bnav"><button class="bok next" ${changed && !err ? '' : 'disabled'} title="${err || ''}">${changed ? '品種改良する<small>ポイント −' + cost + '</small>' : '◀ ▶ で性質を選ぶ'}</button><button class="breset" ${changed ? '' : 'disabled'}>元に戻す</button></div></div><div class="bdet">` +
      `<div class="btop"><div class="bpic">${SP(k, 'bbig', lookStyle(draft))}</div><div class="binfo">` +
      `<div class="bname">${changed ? `<span class="old">${cur}</span><span class="arr">→</span>` : ''}<b>${nw}</b></div>` +
      `<div class="bxp">熟練度 <b>${st.xp}</b> ${bar(k)} ${nx == null ? '最大!' : '次のポイントまで あと<b>' + (nx - st.xp) + '</b><span class="hint">(収穫1・完熟+1)</span>'}</div>` +
      `<div class="bpts">使えるポイント <b class="pn">${pts}</b>${changed ? ` <span class="use">この変更で −${cost}</span>` : ''}</div></div></div>` +
      `<div class="baxes">${rows}</div>` +
      `<div class="bsum">${sumAll}${tot.length || bon ? '' : '<span class="n">まだ ふつうの品種メモ</span>'}</div>` +
      `</div></div></div>`;
  }
  if (box) {
    box.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t) { if (e.target === box) B.close(); return; }
      if (t.classList.contains('x')) return B.close();
      if (t.dataset.tab) { B.setTab(t.dataset.tab); sfx('ui_select', { volume: 0.5 }); return; }
      if (tab === 'fuse' && SF.fusion) return SF.fusion.click(t);
      if (t.classList.contains('bcrop')) return pick(t.dataset.k);
      if (t.dataset.a) return B.step(t.dataset.a, +t.dataset.d);
      if (t.classList.contains('breset')) { draft = B.traits(sel); render(); return; }
      if (t.classList.contains('bok')) { if (B.apply(sel, draft)) { draft = B.traits(sel); render(); } }
    });
  }

  // HUD の【品種】ボタン(使えるポイントがあれば数字の札と光る)
  let hbtn = null;
  const anchor = $('helpBtn') || $('snd');
  if (anchor && anchor.parentNode && anchor.parentNode.insertBefore) {
    hbtn = document.createElement('button');
    hbtn.id = 'breedBtn'; hbtn.className = 'breedq'; hbtn.title = '品種改良 (K)';
    hbtn.innerHTML = '<span class="bq">品種</span><b class="bn hidden">0</b>';
    hbtn.onclick = (e) => { e.stopPropagation(); B.toggle(); };
    anchor.parentNode.insertBefore(hbtn, anchor);
  }
  let lastN = -1;
  function badge() {
    if (!hbtn || !hbtn.querySelector) return;
    const n = G.breed ? B.total() : 0;
    if (n === lastN) return; lastN = n;
    const b = hbtn.querySelector('.bn'); if (b) { b.textContent = n; b.className = 'bn' + (n > 0 ? '' : ' hidden'); }
    hbtn.classList.toggle('has', n > 0);
  }
  function nudge() { if (!hbtn || !hbtn.classList) return; badge(); hbtn.classList.remove('nudge'); void hbtn.offsetWidth; hbtn.classList.add('nudge'); }
  if (hbtn) setInterval(badge, 300);
  G.on((type) => { if (type === 'newRun') { lastN = -1; if (open) B.close(); } });

  // キー: K で開く・とじる。開いている間はゲームのキーより先に受け取る
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const k = e.key;
    if (SF.dice && SF.dice.ui && SF.dice.ui.isOpen()) return; // 合成のサイコロを振っている間はサイコロへ
    if (open) {
      if (k === 'Escape' || k === 'k' || k === 'K') B.close();
      else if (k === 'Tab' && SF.fusion) B.setTab(tab === 'fuse' ? 'breed' : 'fuse');
      else if (tab === 'fuse' && SF.fusion) SF.fusion.key(e);
      else if (/^[1-9]$/.test(k) && keys()[+k - 1]) pick(keys()[+k - 1]);
      else if (k === 'Enter') { if (B.cost(sel, draft) > 0 && B.apply(sel, draft)) { draft = B.traits(sel); render(); } }
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if ((k === 'k' || k === 'K') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (G.phase === 'title' || G.phase === 'over' || G.modalOpen || (SF.help && SF.help.isOpen && SF.help.isOpen())) return;
      B.open(); e.preventDefault(); e.stopImmediatePropagation();
    }
  }, true);
})();
