// SpaceFarm 開発ツール本体
(function () {
  'use strict';
  const SFT = window.SFT;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'text') e.textContent = v;
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    return e;
  };

  SF.data = SF.data || {};
  const STATES = () => SF.data.states || {};
  const SPRITES = () => SF.data.sprites || {};
  const NAME_RE = /^[A-Za-z0-9_\-]+$/;

  const S = {
    mode: 'entity', eid: null, variant: null, selected: null, fsm: null,
    playing: true, fpsOverride: false, fps: 8, zoom: 6, bg: 'checker', onion: false, origin: false, autoOn: true, repeat: true,
    spriteFilter: null, spriteRef: null, spriteT: 0, holdT: 0,
    log: [], lastEdge: null, dirty: false, diagZoom: null,
    thumbs: [], stripRef: null, stripFrame: -1, clock: 0,
  };

  // ---------------------------------------------------------------- 初期化
  function init() {
    const eids = Object.keys(STATES());
    bindStatic();
    if (!Object.keys(SPRITES()).length) $('#sprite-warning').hidden = false;
    if (eids.length) selectEntity(eids[0]); else setMode('sprites');
    renderSidebar();
    renderValidation();
    window.addEventListener('resize', () => applyDiagramZoom());
    window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      tick(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  function bindStatic() {
    $('#btn-export').addEventListener('click', exportDownload);
    $('#btn-copy').addEventListener('click', exportCopy);
    $('#btn-help').addEventListener('click', () => ($('#help').hidden = false));
    $('#help-close').addEventListener('click', () => ($('#help').hidden = true));
    $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') $('#help').hidden = true; });
    $('#btn-play').addEventListener('click', togglePlay);
    $('#btn-prev').addEventListener('click', () => stepFrame(-1));
    $('#btn-next').addEventListener('click', () => stepFrame(1));
    $('#btn-restart').addEventListener('click', restartAnim);
    $('#chk-fps').addEventListener('change', (e) => { S.fpsOverride = e.target.checked; $('#rng-fps').disabled = !S.fpsOverride; });
    $('#rng-fps').addEventListener('input', (e) => { S.fps = +e.target.value; $('#val-fps').textContent = S.fps; });
    $('#rng-zoom').addEventListener('input', (e) => { S.zoom = +e.target.value; $('#val-zoom').textContent = S.zoom + 'x'; });
    document.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => {
      S.bg = b.dataset.bg; document.querySelectorAll('[data-bg]').forEach((x) => x.classList.toggle('on', x === b));
    }));
    $('#chk-onion').addEventListener('change', (e) => (S.onion = e.target.checked));
    $('#chk-origin').addEventListener('change', (e) => (S.origin = e.target.checked));
    $('#chk-auto').addEventListener('change', (e) => (S.autoOn = e.target.checked));
    $('#chk-repeat').addEventListener('change', (e) => (S.repeat = e.target.checked));
    $('#zoom-in').addEventListener('click', () => setDiagZoom(curDiagZoom() * 1.2));
    $('#zoom-out').addEventListener('click', () => setDiagZoom(curDiagZoom() / 1.2));
    $('#zoom-fit').addEventListener('click', () => setDiagZoom(null));
    $('#zoom-100').addEventListener('click', () => setDiagZoom(1));
    $('#sel-variant').addEventListener('change', (e) => {
      S.variant = e.target.value; if (S.fsm) { S.fsm.variant = S.variant; S.fsm.t = 0; }
      addLog(`バリアント → ${S.variant}`, 'sys');
      renderDiagram(); renderEditor(); renderSim();
    });
    $('#sim-reset').addEventListener('click', () => {
      if (!S.fsm) return;
      S.fsm.force(def().initial);
    });
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') stepFrame(-1);
      else if (e.key === 'ArrowRight') stepFrame(1);
      else if (e.key === 'Escape') $('#help').hidden = true;
    });
  }

  const def = () => STATES()[S.eid];

  // ---------------------------------------------------------------- 左サイドバー
  function renderSidebar() {
    const list = $('#entity-list');
    list.textContent = '';
    const probs = SF.validate();
    for (const [eid, d] of Object.entries(STATES())) {
      const n = probs.filter((p) => p.startsWith(eid + ':') || p.startsWith(eid + '.')).length;
      list.appendChild(h('li', { class: S.mode === 'entity' && S.eid === eid ? 'active' : '', onclick: () => selectEntity(eid) },
        h('div', { class: 'li-main' }, h('span', { class: 'li-label', text: d.label || eid }), n ? h('span', { class: 'badge err', text: String(n), title: '問題 ' + n + ' 件' }) : null),
        h('div', { class: 'li-sub' }, h('code', { text: eid }), ` · ${Object.keys(d.states || {}).length}状態`)));
    }
    const sl = $('#sprite-list');
    sl.textContent = '';
    const sp = SPRITES();
    sl.appendChild(h('li', { class: S.mode === 'sprites' && !S.spriteFilter ? 'active' : '', onclick: () => { S.spriteFilter = null; setMode('sprites'); } },
      h('div', { class: 'li-main' }, h('span', { class: 'li-label', text: 'スプライト一覧(すべて)' })),
      h('div', { class: 'li-sub', text: `${Object.keys(sp).length} スプライト` })));
    for (const [sid, s] of Object.entries(sp)) {
      sl.appendChild(h('li', { class: 'sub ' + (S.mode === 'sprites' && S.spriteFilter === sid ? 'active' : ''), onclick: () => { S.spriteFilter = sid; const a = Object.keys(s.anims || {})[0]; if (a) S.spriteRef = sid + '.' + a; setMode('sprites'); } },
        h('div', { class: 'li-main' }, h('code', { text: sid }), h('span', { class: 'li-dim', text: ' ' + (s.label || '') })),
        h('div', { class: 'li-sub', text: `${(s.size || []).join('x')} · ${Object.keys(s.anims || {}).join(', ')}` })));
    }
  }

  function setMode(m) {
    S.mode = m;
    document.body.dataset.mode = m;
    if (m === 'sprites') {
      if (!S.spriteRef || !SF.getAnim(S.spriteRef)) {
        const first = Object.entries(SPRITES()).find(([, s]) => Object.keys(s.anims || {}).length);
        S.spriteRef = first ? first[0] + '.' + Object.keys(first[1].anims)[0] : null;
      }
      S.spriteT = 0;
      renderSpriteGrid();
      renderSpriteInfo();
    }
    renderSidebar();
  }

  // ---------------------------------------------------------------- エンティティ
  function selectEntity(eid) {
    S.eid = eid;
    const d = def();
    const vs = d.variants && d.variants.length ? d.variants : [null];
    if (!vs.includes(S.variant)) S.variant = vs[0];
    S.fsm = new SF.Fsm(eid, S.variant);
    S.fsm.onChange((prev, next, ev) => {
      if (ev === '(force)') { addLog(`${prev} ⇒ ${next}(手動で移動)`, 'sys'); S.lastEdge = null; }
      else { const a = d.states[prev] && d.states[prev].auto === ev; addLog(`${prev} —${ev}→ ${next}` + (a ? ' (auto)' : ''), a ? 'auto' : ''); S.lastEdge = { from: prev, to: next, ev }; }
      renderDiagram(); renderSim();
    });
    S.selected = d.initial in d.states ? d.initial : Object.keys(d.states)[0];
    S.log = []; S.lastEdge = null; S.diagZoom = null;
    addLog(`開始: ${S.fsm.state}`, 'sys');
    $('#entity-title').textContent = d.label || eid;
    $('#entity-id').textContent = eid;
    const sel = $('#sel-variant');
    sel.textContent = '';
    for (const v of vs) sel.appendChild(h('option', { value: v == null ? '' : v, text: v == null ? '(なし)' : v + (SPRITES()[v] ? '' : '(スプライト未定義)') }));
    sel.value = S.variant == null ? '' : S.variant;
    setMode('entity');
    renderDiagram(); renderEditor(); renderSim();
  }

  // ---------------------------------------------------------------- 状態遷移図
  function renderDiagram() {
    if (S.mode !== 'entity' || !def()) return;
    const wrap = $('#diagram');
    const keepScroll = [wrap.scrollLeft, wrap.scrollTop];
    wrap.textContent = '';
    const r = SFT.renderDiagram(def(), {
      current: S.fsm && S.fsm.state, selected: S.selected, variant: S.variant, lastEdge: S.lastEdge,
      onNodeClick: (sid) => { S.selected = sid; if (S.fsm.state !== sid) S.fsm.force(sid); else { S.fsm.t = 0; renderDiagram(); } renderEditor(); },
    });
    wrap.appendChild(r.svg);
    S.thumbs = r.thumbs;
    S.diagSize = [r.width, r.height];
    applyDiagramZoom();
    wrap.scrollLeft = keepScroll[0]; wrap.scrollTop = keepScroll[1];
  }
  function fitZoom() {
    const wrap = $('#diagram');
    if (!S.diagSize) return 1;
    const z = Math.min(1.3, (wrap.clientWidth - 12) / S.diagSize[0], (wrap.clientHeight - 12) / S.diagSize[1]);
    return Math.max(0.5, z);
  }
  const curDiagZoom = () => S.diagZoom || fitZoom();
  function setDiagZoom(z) { S.diagZoom = z == null ? null : Math.max(0.3, Math.min(3, z)); applyDiagramZoom(); }
  function applyDiagramZoom() {
    const svg = $('#diagram svg');
    if (!svg) return;
    const z = curDiagZoom();
    svg.style.width = Math.round(S.diagSize[0] * z) + 'px';
    svg.style.height = Math.round(S.diagSize[1] * z) + 'px';
    $('#zoom-val').textContent = Math.round(z * 100) + '%' + (S.diagZoom ? '' : '(全体)');
  }

  // ---------------------------------------------------------------- シミュレーション
  function renderSim() {
    if (!S.fsm) return;
    const d = def(), cur = S.fsm.state, node = d.states[cur];
    $('#sim-state').textContent = cur;
    const box = $('#sim-events');
    box.textContent = '';
    const on = (node && node.on) || {};
    const evs = Object.keys(on);
    if (!evs.length) box.appendChild(h('span', { class: 'dim', text: '(この状態から出る遷移はありません)' }));
    for (const ev of evs) {
      const isAuto = node.auto === ev;
      box.appendChild(h('button', { class: 'ev-btn' + (isAuto ? ' auto' : ''), title: isAuto ? 'アニメ終了時に自動で送られるイベント' : '', onclick: () => { if (S.fsm.send(ev)) { S.selected = S.fsm.state; renderDiagram(); renderEditor(); } } },
        h('b', { text: ev }), ` → ${on[ev]}`, isAuto ? ' ⏱' : ''));
    }
    renderLog();
  }
  function addLog(msg, cls) {
    const d = new Date();
    const ts = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
    S.log.unshift({ ts, msg, cls });
    if (S.log.length > 60) S.log.length = 60;
    renderLog();
  }
  function renderLog() {
    const ul = $('#sim-log');
    ul.textContent = '';
    for (const l of S.log) ul.appendChild(h('li', { class: l.cls || '' }, h('span', { class: 'ts', text: l.ts }), ' ' + l.msg));
  }

  // ---------------------------------------------------------------- 状態の編集
  function animOptions(d) {
    const sp = SPRITES();
    const vs = (d.variants || []).filter((v) => v != null);
    const groups = [];
    if (vs.length) {
      let common = null;
      for (const v of vs) {
        const ids = Object.keys((sp[v] && sp[v].anims) || {});
        common = common == null ? ids : common.filter((a) => ids.includes(a));
      }
      groups.push({ label: '*(全バリアント共通: ' + vs.join(', ') + ')', refs: (common || []).map((a) => '*.' + a) });
    }
    for (const [sid, s] of Object.entries(sp)) groups.push({ label: sid + (s.label ? ' ' + s.label : ''), refs: Object.keys(s.anims || {}).map((a) => sid + '.' + a) });
    return groups;
  }

  function renderEditor() {
    const box = $('#editor');
    box.textContent = '';
    const d = def();
    if (S.mode !== 'entity' || !d) return;
    const sid = S.selected, s = d.states[sid];
    if (!s) { box.appendChild(h('p', { class: 'dim', text: '状態を選んでください' })); return; }
    s.on = s.on || {};
    const sids = Object.keys(d.states);

    // 名前
    const nameIn = h('input', { type: 'text', value: sid, class: 'mono', spellcheck: false });
    const nameRow = h('div', { class: 'row' }, h('label', { text: '状態名' }), nameIn,
      h('button', { text: '名前変更', onclick: () => renameState(sid, nameIn.value.trim()) }));

    // アニメ
    const animSel = h('select', { class: 'mono' });
    animSel.appendChild(h('option', { value: '__null__', text: '(なし)' }));
    let found = s.anim == null;
    for (const g of animOptions(d)) {
      const og = h('optgroup', { label: g.label });
      for (const r of g.refs) { og.appendChild(h('option', { value: r, text: r })); if (r === s.anim) found = true; }
      if (!g.refs.length) og.appendChild(h('option', { disabled: true, text: '(なし)' }));
      animSel.appendChild(og);
    }
    if (!found) animSel.insertBefore(h('option', { value: s.anim, text: s.anim + ' (見つからない)' }), animSel.children[1]);
    animSel.value = s.anim == null ? '__null__' : s.anim;
    animSel.addEventListener('change', () => {
      s.anim = animSel.value === '__null__' ? null : animSel.value;
      if (S.fsm.state === sid) S.fsm.t = 0;
      changed({ editor: true });
    });
    const resolved = SF.resolveAnim(s.anim, S.variant);
    const ra = resolved && SF.getAnim(resolved);
    const animInfo = s.anim == null ? '何も描かない' : ra ? `${resolved}: ${ra.anim.frames.length}フレーム · ${ra.anim.fps || 1}fps · ${ra.anim.loop === false ? '1回再生' : 'ループ'}` : `${resolved} が見つかりません`;

    // メモ
    const noteIn = h('input', { type: 'text', value: s.note || '' });
    noteIn.addEventListener('input', () => { s.note = noteIn.value; changed({ editor: false }); });

    // auto
    const autoSel = h('select', { class: 'mono' }, h('option', { value: '', text: '(なし)' }), Object.keys(s.on).map((ev) => h('option', { value: ev, text: ev })));
    autoSel.value = s.auto && s.on[s.auto] ? s.auto : '';
    autoSel.addEventListener('change', () => { if (autoSel.value) s.auto = autoSel.value; else delete s.auto; changed({ editor: true }); });
    let autoWarn = null;
    if (s.auto) {
      if (!s.on[s.auto]) autoWarn = `auto "${s.auto}" が遷移にありません`;
      else if (ra && ra.anim.loop !== false) autoWarn = `${resolved} はループなので auto は発火しません(loop:false のアニメで使います)`;
      else if (s.anim == null) autoWarn = 'アニメなしの状態では auto は発火しません';
    }

    // 遷移
    const targetSel = (val) => { const sel = h('select', { class: 'mono' }, sids.map((t) => h('option', { value: t, text: t }))); if (val != null) sel.value = val; return sel; };
    const rows = Object.keys(s.on).map((ev) => {
      const evIn = h('input', { type: 'text', value: ev, class: 'mono ev-in', spellcheck: false });
      evIn.addEventListener('change', () => renameEvent(s, ev, evIn.value.trim()));
      const tgt = targetSel(s.on[ev]);
      if (!d.states[s.on[ev]]) tgt.insertBefore(h('option', { value: s.on[ev], text: s.on[ev] + ' (ない)' }), tgt.firstChild), (tgt.value = s.on[ev]);
      tgt.addEventListener('change', () => { s.on[ev] = tgt.value; changed({ editor: true }); });
      return h('tr', { class: s.auto === ev ? 'auto' : '' }, h('td', {}, evIn), h('td', { class: 'arrow', text: s.auto === ev ? '⏱→' : '→' }), h('td', {}, tgt),
        h('td', {}, h('button', { class: 'icon danger', title: 'この遷移を削除', text: '✕', onclick: () => { delete s.on[ev]; if (s.auto === ev) delete s.auto; changed({ editor: true }); } })));
    });
    const newEv = h('input', { type: 'text', placeholder: 'イベント名', class: 'mono ev-in', spellcheck: false });
    const newTgt = targetSel(sid);
    const addTr = () => {
      const ev = newEv.value.trim();
      if (!NAME_RE.test(ev)) return flash('イベント名は英数字・_・- で入力してください');
      if (s.on[ev]) return flash(`イベント "${ev}" は既にあります`);
      s.on[ev] = newTgt.value; changed({ editor: true });
    };
    newEv.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTr(); });

    const isInit = d.initial === sid;
    const add = (...xs) => xs.forEach((x) => x && box.appendChild(x));
    add(
      h('h3', {}, '状態の編集: ', h('code', { text: sid }), isInit ? h('span', { class: 'pill init', text: '初期状態' }) : null),
      nameRow,
      h('div', { class: 'row' }, h('label', { text: 'アニメ' }), animSel),
      h('div', { class: 'hint' + (s.anim != null && !ra ? ' err' : ''), text: animInfo }),
      h('div', { class: 'row' }, h('label', { text: 'メモ' }), noteIn),
      h('div', { class: 'row' }, h('label', { text: '自動(auto)' }), autoSel),
      h('div', { class: 'hint', text: 'loop:false のアニメが最後まで再生されたら、このイベントを自動で送ります。' }),
      autoWarn ? h('div', { class: 'hint warn', text: '⚠ ' + autoWarn }) : null,
      h('h4', { text: '遷移(イベント → 次の状態)' }),
      h('table', { class: 'trans' }, h('tbody', {}, rows, h('tr', { class: 'add' }, h('td', {}, newEv), h('td', { class: 'arrow', text: '→' }), h('td', {}, newTgt), h('td', {}, h('button', { class: 'icon ok', title: '遷移を追加', text: '+', onclick: addTr }))))),
      h('div', { class: 'row btns' },
        h('button', { text: '初期状態にする', disabled: isInit, onclick: () => { d.initial = sid; changed({ editor: true }); } }),
        h('button', { class: 'danger', text: 'この状態を削除', disabled: sids.length <= 1, onclick: () => deleteState(sid) })),
    );
    const addIn = h('input', { type: 'text', placeholder: '新しい状態名(英数字)', class: 'mono', spellcheck: false });
    const addState = () => {
      const n = addIn.value.trim();
      if (!NAME_RE.test(n)) return flash('状態名は英数字・_・- で入力してください');
      if (d.states[n]) return flash(`状態 "${n}" は既にあります`);
      const guess = '*.' + n;
      const vs = d.variants || [];
      d.states[n] = { anim: vs.length && vs.every((v) => SF.getAnim(SF.resolveAnim(guess, v))) ? guess : null, note: '', on: {} };
      S.selected = n; changed({ editor: true });
    };
    addIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') addState(); });
    add(h('h4', { text: 'このエンティティに状態を追加' }), h('div', { class: 'row' }, addIn, h('button', { text: '追加', onclick: addState })));
  }

  function renameEvent(s, oldEv, ev) {
    if (ev === oldEv) return;
    if (!NAME_RE.test(ev)) { flash('イベント名は英数字・_・- で入力してください'); return renderEditor(); }
    if (s.on[ev]) { flash(`イベント "${ev}" は既にあります`); return renderEditor(); }
    const on = {};
    for (const k of Object.keys(s.on)) on[k === oldEv ? ev : k] = s.on[k];
    s.on = on;
    if (s.auto === oldEv) s.auto = ev;
    changed({ editor: true });
  }

  function renameState(oldId, id) {
    const d = def();
    if (id === oldId) return;
    if (!NAME_RE.test(id)) return flash('状態名は英数字・_・- で入力してください');
    if (d.states[id]) return flash(`状態 "${id}" は既にあります`);
    const ns = {};
    for (const k of Object.keys(d.states)) ns[k === oldId ? id : k] = d.states[k];
    d.states = ns;
    for (const st of Object.values(ns)) for (const ev of Object.keys(st.on || {})) if (st.on[ev] === oldId) st.on[ev] = id;
    if (d.initial === oldId) d.initial = id;
    if (S.fsm.state === oldId) S.fsm.state = id;
    S.selected = id;
    changed({ editor: true });
  }

  function deleteState(sid) {
    const d = def();
    const refs = [];
    for (const [k, st] of Object.entries(d.states)) for (const [ev, to] of Object.entries(st.on || {})) if (to === sid && k !== sid) refs.push(`${k}.${ev}`);
    if (!confirm(`状態 "${sid}" を削除しますか?` + (refs.length ? `\nこの状態へ向かう遷移も削除されます: ${refs.join(', ')}` : ''))) return;
    delete d.states[sid];
    for (const st of Object.values(d.states)) for (const ev of Object.keys(st.on || {})) if (st.on[ev] === sid) { delete st.on[ev]; if (st.auto === ev) delete st.auto; }
    if (d.initial === sid) d.initial = Object.keys(d.states)[0];
    if (!d.states[S.fsm.state]) { S.fsm.state = d.initial; S.fsm.t = 0; }
    S.selected = d.initial;
    changed({ editor: true });
  }

  function changed(o) {
    S.dirty = true;
    $('#dirty').hidden = false;
    renderDiagram();
    if (o && o.editor) renderEditor();
    renderSim();
    renderValidation();
    renderSidebar();
  }

  let flashTimer = 0;
  function flash(msg, ok) {
    const f = $('#flash');
    f.textContent = msg; f.className = ok ? 'ok' : ''; f.hidden = false;
    clearTimeout(flashTimer); flashTimer = setTimeout(() => (f.hidden = true), 2600);
  }

  // ---------------------------------------------------------------- 検証
  function renderValidation() {
    let probs;
    try { probs = SF.validate(); } catch (e) { probs = ['validate() でエラー: ' + e.message]; }
    const ul = $('#problems');
    ul.textContent = '';
    $('#problem-count').textContent = probs.length ? probs.length + '件' : 'なし';
    $('#problem-count').className = 'badge ' + (probs.length ? 'err' : 'ok');
    $('#problems-box').classList.toggle('has', probs.length > 0);
    if (!probs.length) ul.appendChild(h('li', { class: 'okline', text: '✓ 問題は見つかりませんでした' }));
    const max = 200;
    probs.slice(0, max).forEach((p) => {
      const eid = p.split(/[.:]/)[0];
      ul.appendChild(h('li', { text: p, title: STATES()[eid] ? 'クリックでこのエンティティを開く' : '', onclick: () => { if (STATES()[eid]) { selectEntity(eid); const m = p.match(/^[^.]+\.([^:]+):/); if (m && def().states[m[1]]) { S.selected = m[1]; renderDiagram(); renderEditor(); } } } }));
    });
    if (probs.length > max) ul.appendChild(h('li', { text: `…ほか ${probs.length - max} 件` }));
  }

  // ---------------------------------------------------------------- 書き出し
  function exportText() { return SFT.serializeStates(STATES()); }
  function exportDownload() {
    const blob = new Blob([exportText()], { type: 'text/javascript;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'states.js' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    S.dirty = false; $('#dirty').hidden = true;
    flash('states.js を書き出しました。data/states.js と差し替えてください。', true);
  }
  function exportCopy() {
    const text = exportText();
    const fallback = () => {
      const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* noop */ }
      ta.remove();
      flash(ok ? 'クリップボードにコピーしました' : 'コピーできませんでした(書き出しを使ってください)', ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => flash('クリップボードにコピーしました', true), fallback);
    else fallback();
  }

  // ---------------------------------------------------------------- スプライト一覧
  function renderSpriteGrid() {
    const box = $('#sprite-grid');
    box.textContent = '';
    S.thumbs = [];
    const sp = SPRITES();
    const ids = S.spriteFilter ? [S.spriteFilter] : Object.keys(sp);
    if (!ids.length) box.appendChild(h('div', { class: 'empty', text: 'data/sprites.js にスプライトがありません。' }));
    for (const sid of ids) {
      const s = sp[sid]; if (!s) continue;
      const cards = Object.entries(s.anims || {}).map(([aid, a]) => {
        const ref = sid + '.' + aid;
        const c = h('canvas', { width: 64, height: 64, class: 'thumb' });
        S.thumbs.push({ canvas: c, ref });
        return h('div', { class: 'card' + (ref === S.spriteRef ? ' active' : ''), 'data-ref': ref, onclick: () => { S.spriteRef = ref; S.spriteT = 0; S.holdT = 0; document.querySelectorAll('#sprite-grid .card').forEach((x) => x.classList.toggle('active', x.dataset.ref === ref)); renderSpriteInfo(); } },
          c, h('div', { class: 'card-name', text: aid }), h('div', { class: 'card-sub', text: `${a.frames.length}f ${a.fps || 1}fps ${a.loop === false ? '1回' : 'ループ'}` }));
      });
      box.appendChild(h('section', { class: 'sprite-sec' },
        h('h3', {}, h('code', { text: sid }), ' ', s.label || '', h('span', { class: 'dim', text: `  ${(s.size || []).join('x')}  origin(${(s.origin || []).join(',')})` })),
        h('div', { class: 'cards' }, cards)));
    }
  }

  function usersOf(ref) {
    const out = [];
    for (const [eid, d] of Object.entries(STATES())) {
      const vs = d.variants && d.variants.length ? d.variants : [null];
      for (const [sid, st] of Object.entries(d.states || {})) if (vs.some((v) => SF.resolveAnim(st.anim, v) === ref)) out.push(`${eid} / ${sid}`);
    }
    return out;
  }

  function renderSpriteInfo() {
    const box = $('#sprite-info');
    box.textContent = '';
    const a = S.spriteRef && SF.getAnim(S.spriteRef);
    if (!a) return;
    const s = a.sprite;
    const users = usersOf(S.spriteRef);
    box.append(
      h('h3', {}, 'アニメ: ', h('code', { text: S.spriteRef })),
      h('table', { class: 'kv' }, h('tbody', {},
        h('tr', {}, h('th', { text: 'スプライト' }), h('td', { text: `${a.spriteId} ${s.label || ''}` })),
        h('tr', {}, h('th', { text: 'サイズ' }), h('td', { text: (s.size || []).join(' x ') + ' px' })),
        h('tr', {}, h('th', { text: '原点' }), h('td', { text: (s.origin || []).join(', ') })),
        h('tr', {}, h('th', { text: 'フレーム' }), h('td', { text: `${a.anim.frames.length} 枚 · ${a.anim.fps || 1} fps · ${a.anim.loop === false ? '1回再生(loop:false)' : 'ループ'}` })),
        h('tr', {}, h('th', { text: '使用中の状態' }), h('td', { class: 'mono', text: users.length ? users.join(', ') : '(なし)' })))),
      h('h4', { text: 'パレット' }),
      h('div', { class: 'palette' }, Object.entries(s.palette || {}).map(([ch, col]) => h('span', { class: 'sw' }, h('i', { style: `background:${col}` }), h('code', { text: ch }), ' ' + col))));
  }

  // ---------------------------------------------------------------- プレビュー
  function previewRef() {
    if (S.mode === 'sprites') return S.spriteRef;
    return S.fsm ? S.fsm.anim : null;
  }
  const animT = () => (S.mode === 'sprites' ? S.spriteT : S.fsm ? S.fsm.t : 0);
  function setAnimT(t) { if (S.mode === 'sprites') S.spriteT = t; else if (S.fsm) S.fsm.t = t; }
  function speedFor(a) { return S.fpsOverride && a ? S.fps / (a.anim.fps || 1) : 1; }

  function togglePlay() { S.playing = !S.playing; $('#btn-play').textContent = S.playing ? '⏸ 一時停止' : '▶ 再生'; }
  function stepFrame(d) {
    const ref = previewRef(), a = SF.getAnim(ref); if (!a) return;
    if (S.playing) togglePlay();
    const n = a.anim.frames.length, fps = a.anim.fps || 1;
    let f = SF.frameAt(ref, animT()) + d;
    f = a.anim.loop === false ? Math.max(0, Math.min(n - 1, f)) : (f + n) % n;
    setAnimT((f + 0.5) / fps);
  }
  function restartAnim() { setAnimT(0); S.holdT = 0; }

  function tick(dt) {
    S.clock += dt;
    const ref = previewRef(), a = SF.getAnim(ref);
    if (S.playing) {
      const adt = dt * speedFor(a);
      if (S.mode === 'entity' && S.fsm) {
        if (S.autoOn) S.fsm.update(adt); else S.fsm.t += adt;
      } else if (S.mode === 'sprites') {
        if (a && a.anim.loop === false && SF.animDone(ref, S.spriteT)) {
          if (S.repeat) { S.holdT += dt; if (S.holdT > 0.6) { S.spriteT = 0; S.holdT = 0; } }
        } else S.spriteT += adt;
      }
    }
    drawPreview();
    drawThumbs();
  }

  function drawBg(g, W, H, ox, oy, z) {
    if (S.bg === 'dark') { g.fillStyle = '#12141c'; g.fillRect(0, 0, W, H); }
    else if (S.bg === 'light') { g.fillStyle = '#e9e9ef'; g.fillRect(0, 0, W, H); }
    else {
      const sz = Math.max(4, z * 2);
      g.fillStyle = '#9a9aa4'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#c4c4cc';
      const sx = ((ox % (2 * sz)) + 2 * sz) % (2 * sz), sy = ((oy % (2 * sz)) + 2 * sz) % (2 * sz);
      for (let y = -2 * sz + sy; y < H; y += sz) for (let x = -2 * sz + sx; x < W; x += sz) if ((Math.round((x - sx) / sz) + Math.round((y - sy) / sz)) % 2 === 0) g.fillRect(x, y, sz, sz);
    }
  }

  function drawPreview() {
    const cv = $('#preview');
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const W = cv.width, H = cv.height, z = S.zoom;
    const ref = previewRef(), a = SF.getAnim(ref);
    const [w, hh] = a ? a.sprite.size : [16, 16];
    const ox = Math.round((W - w * z) / 2), oy = Math.round((H - hh * z) / 2);
    drawBg(g, W, H, ox, oy, z);
    const info = $('#frame-info');
    if (!a) {
      const msg = !ref ? (S.mode === 'entity' ? 'この状態はアニメなし(何も描かない)' : 'アニメを選んでください') : `「${ref}」が見つかりません`;
      g.font = '14px sans-serif'; g.textAlign = 'center';
      const mw = g.measureText(msg).width + 24;
      g.fillStyle = 'rgba(16,18,26,.88)'; g.fillRect((W - mw) / 2, H / 2 - 18, mw, 30);
      g.fillStyle = ref ? '#ff8a95' : '#dde2f0';
      g.fillText(msg, W / 2, H / 2 + 2);
      info.textContent = ref ? ref + ' : 未定義' : '—';
      if (S.stripRef !== null) { $('#strip').textContent = ''; S.stripRef = null; }
      $('#preview-ref').textContent = ref || '(なし)';
      return;
    }
    const n = a.anim.frames.length, t = animT();
    const f = SF.frameAt(ref, t);
    // 枠
    g.strokeStyle = S.bg === 'light' ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.18)';
    g.setLineDash([3, 3]); g.strokeRect(ox - 0.5, oy - 0.5, w * z + 1, hh * z + 1); g.setLineDash([]);
    if (S.onion && n > 1) {
      const pf = a.anim.loop === false ? f - 1 : (f - 1 + n) % n;
      if (pf >= 0 && pf !== f) { g.globalAlpha = 0.3; g.drawImage(SF.frameCanvas(ref, pf), ox, oy, w * z, hh * z); g.globalAlpha = 1; }
    }
    g.drawImage(SF.frameCanvas(ref, f), ox, oy, w * z, hh * z);
    if (S.origin) {
      const [orx, ory] = a.sprite.origin || [w / 2, hh];
      const px = ox + orx * z, py = oy + ory * z;
      g.strokeStyle = '#ff3d7f'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px - 8, py + 0.5); g.lineTo(px + 8, py + 0.5); g.moveTo(px + 0.5, py - 8); g.lineTo(px + 0.5, py + 8); g.stroke();
    }
    const fps = S.fpsOverride ? S.fps : a.anim.fps || 1;
    const done = a.anim.loop === false && SF.animDone(ref, t);
    info.textContent = `フレーム ${f + 1} / ${n}   ·   ${fps}fps${S.fpsOverride ? '(上書き)' : ''}   ·   ${a.anim.loop === false ? '1回再生' : 'ループ'}${done ? '(終了)' : ''}   ·   t=${t.toFixed(2)}s`;
    $('#preview-ref').textContent = ref;
    // フレーム帯
    if (S.stripRef !== ref) buildStrip(ref, a);
    if (S.stripFrame !== f) {
      S.stripFrame = f;
      $('#strip').querySelectorAll('.fr').forEach((x, i) => x.classList.toggle('on', i === f));
    }
  }

  function buildStrip(ref, a) {
    S.stripRef = ref; S.stripFrame = -1;
    const box = $('#strip');
    box.textContent = '';
    const [w, hh] = a.sprite.size;
    const sc = Math.max(1, Math.floor(40 / Math.max(w, hh)));
    a.anim.frames.forEach((_, i) => {
      const c = h('canvas', { width: w * sc, height: hh * sc });
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(SF.frameCanvas(ref, i), 0, 0, w * sc, hh * sc);
      box.appendChild(h('div', { class: 'fr', title: `フレーム ${i + 1}(クリックで移動)`, onclick: () => { if (S.playing) togglePlay(); setAnimT((i + 0.5) / (a.anim.fps || 1)); } }, c, h('span', { text: String(i + 1) })));
    });
  }

  function drawThumbs() {
    for (const th of S.thumbs) {
      const a = SF.getAnim(th.ref);
      const c = th.canvas, g = c.getContext('2d');
      if (!a) {
        if (th.last === 'missing') continue;
        th.last = 'missing';
        g.clearRect(0, 0, c.width, c.height);
        g.fillStyle = '#ff2bd6'; g.fillRect(c.width / 2 - 8, c.height / 2 - 8, 16, 16);
        g.fillStyle = '#000'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText('?', c.width / 2, c.height / 2 + 4);
        continue;
      }
      const n = a.anim.frames.length, fps = a.anim.fps || 1;
      let f;
      if (a.anim.loop === false) { const tt = S.clock % (n / fps + 0.7); f = Math.min(n - 1, Math.floor(tt * fps)); }
      else f = Math.floor(S.clock * fps) % n;
      if (th.last === f) continue;
      th.last = f;
      const [w, hh] = a.sprite.size;
      const sc = Math.max(1, Math.floor(Math.min(c.width / w, c.height / hh)));
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(SF.frameCanvas(th.ref, f), Math.floor((c.width - w * sc) / 2), Math.floor((c.height - hh * sc) / 2), w * sc, hh * sc);
    }
  }

  // 公開(デバッグ用)
  SFT.app = { S, selectEntity, setMode, exportText, tick };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
