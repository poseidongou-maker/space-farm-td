// マスのアクションメニューを、ヘッドレス Chrome の本物のマウス操作で確かめる
//   前半: 一覧メニュー(CFG.ui.menuStyle = 'list'。?menu=list で開く)のサブメニュー(タネまき▶・建設▶)
//   後半: リングコマンド(ふだんの 'ring'。src/game-ring.js): 開く・ホイール/←→/マウスを乗せて回す・クリックで実行・サブのリング・右クリック/Esc で戻る・できない理由
// 使い方: node tests/menu.js [スクリーンショットの保存先フォルダ]
//   親の行(タネまき)からサブメニューの3・4行目へ斜めに動かしても(途中で 肥料・建設 の行を通っても)消えないこと、
//   サブメニューが左に出る時・右に出る時の両方、2行目・4行目をクリックしてまけること、建設▶も同じこと、
//   ほかの親の行にとどまれば切り替わること、を見る
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || '/tmp/shots_menu';
fs.mkdirSync(out, { recursive: true });
const base = 'file://' + path.join(__dirname, '..', 'index.html'), url = base + '?menu=list';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const exe = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({ executablePath: exe });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const ev = (js, a) => page.evaluate(js, a);
  let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  await page.goto(url);
  await ev(() => { localStorage.setItem('sf_tut_done', '1'); localStorage.setItem('sf_intro_seen', '1'); });
  await page.reload(); await sleep(500);
  await page.click('#modal .start'); await sleep(600);
  await ev(() => { const G = SF.game; G.money += 500; G.ap += 30; for (const [x, y] of [[3, 4], [4, 4], [23, 4], [24, 4]]) G.tile(x, y).soil = 1; G.bver++; for (const k in G.seeds) if (!SF.CFG.crops[k].hybrid) G.seeds[k] = 5; });
  const rect = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, sel);
  const subKind = () => ev(() => { const c = SF.menu.current(); return c && c.sub != null ? c.data.entries[c.sub].sub : null; });
  const openAt = async (x, y) => {
    await page.mouse.move(5, 5); await ev(() => SF.menu.close(true)); await sleep(100);
    const c = await ev(([a, b]) => SF.ui.tileClient(a, b), [x, y]);
    await page.mouse.move(c.x, c.y); await page.mouse.click(c.x, c.y); await sleep(350);
  };
  const rowOf = (id) => ev((id) => SF.menu.current().data.entries.findIndex((e) => e.id === id), id);
  // 親の行の中のどこか(サブメニューと反対側の端寄り)→ サブメニューの n 行目へ斜めに
  async function diag(parentId, n, label, clickIt) {
    const i = await rowOf(parentId);
    const pr = await rect(`.menu .mi[data-i="${i}"]`);
    await page.mouse.move(pr.cx, pr.cy, { steps: 4 }); await sleep(150);
    const fl = await rect('.flyout');
    ok(fl && (await subKind()) === (parentId === 'plant' ? 'plant' : 'build'), `${label}: ${parentId} に乗せるとサブメニューが開く`);
    if (!fl) return;
    const left = fl.x + fl.w / 2 < pr.cx;
    // 親の行の、サブメニューから遠い側から出発(長い斜めの移動になる)
    const sx = left ? pr.x + pr.w * 0.8 : pr.x + pr.w * 0.2, sy = pr.y + pr.h * 0.3;
    await page.mouse.move(sx, sy, { steps: 3 }); await sleep(60);
    const sel = parentId === 'plant' ? `.flyout .mi[data-s="${n}"]` : `.flyout .bc[data-s="${n}"]`;
    const tr = await rect(sel);
    const crossed = [];
    const steps = 24;
    for (let k = 1; k <= steps; k++) {
      const x = sx + (tr.cx - sx) * (k / steps), y = sy + (tr.cy - sy) * (k / steps);
      await page.mouse.move(x, y);
      const under = await ev(([x, y]) => { const e = document.elementFromPoint(x, y); const m = e && e.closest('.menu .mi'); return m ? m.getAttribute('data-i') : null; }, [x, y]);
      if (under != null && +under !== i) crossed.push(+under);
      await sleep(12);
    }
    await sleep(450); // 止まってからも消えない
    const still = await rect(sel);
    ok(still && (await subKind()) === (parentId === 'plant' ? 'plant' : 'build'), `${label}: ${left ? '左' : '右'}のサブメニューの${n + 1}行目へ斜めに動かしても消えない(途中で通った親の行: ${[...new Set(crossed)].join(',') || 'なし'})`);
    // サブメニューの中を上下に動かしても消えない
    if (still) {
      const t0 = await rect(parentId === 'plant' ? '.flyout .mi[data-s="0"]' : '.flyout .bc[data-s="0"]');
      await page.mouse.move(t0.cx, t0.cy, { steps: 8 }); await sleep(100);
      await page.mouse.move(still.cx, still.cy, { steps: 8 }); await sleep(350);
      ok(!!(await rect(sel)), `${label}: サブメニューの中を上下に動かしても消えない`);
    }
    if (clickIt) {
      const shotName = clickIt.shot;
      if (shotName) await page.screenshot({ path: path.join(out, shotName) });
      const r2 = await rect(sel); await page.mouse.click(r2.cx, r2.cy); await sleep(300);
    }
    return { left, crossed };
  }

  // 右側のマス(サブメニューは左に出る)
  const tryPlant = async (x, y, n, label, shot) => {
    await openAt(x, y);
    const before = await ev(([x, y]) => !!SF.game.tile(x, y).c, [x, y]);
    const res = await diag('plant', n, label, { shot });
    const crop = await ev(([x, y]) => { const c = SF.game.tile(x, y).c; return c && c.crop; }, [x, y]);
    const want = await ev((n) => Object.keys(SF.CFG.crops)[n], n);
    ok(!before && crop === want, `${label}: ${n + 1}行目をクリックで ${want} をまいた (${crop})`);
    await page.keyboard.press('Escape'); // 連続で置くのを解除
    return res;
  };
  const a = await tryPlant(24, 4, 3, '右のマス', '01_submenu_row4_left.png');
  ok(a && a.left, 'マスが右寄りならサブメニューは左に出る');
  const b = await tryPlant(23, 4, 1, '右のマス2', null);
  const c = await tryPlant(3, 4, 3, '左のマス', '02_submenu_row4_right.png');
  ok(c && !c.left, 'マスが左寄りならサブメニューは右に出る');
  await tryPlant(4, 4, 1, '左のマス2', null);
  // 建設▶: 斜めに 8 個目(2段目)のカードへ(畑の上には建てられないので、荒れ地のマス)
  await ev(() => { const G = SF.game; G.tile(20, 12).soil = 0; G.tile(5, 9).soil = 0; G.bver++; });
  for (const [x, y, lab] of [[20, 12, '建設(右のマス)'], [5, 9, '建設(左のマス)']]) {
    await openAt(x, y);
    await diag('build', 7, lab, { shot: null });
    const b2 = await ev(([x, y]) => { const t = SF.game.tile(x, y); return t.b && t.b.type; }, [x, y]);
    ok(b2 === 'sprinkler', `${lab}: 2段目のカード(ジョウロ砲)をクリックで建てた (${b2})`);
    await page.keyboard.press('Escape');
  }
  // ほかの親の行にとどまれば切り替わる(タネまき → 建設)
  await openAt(23, 5);
  const ip = await rowOf('plant'), ib = await rowOf('build'), iff = await rowOf('fert');
  const rp = await rect(`.menu .mi[data-i="${ip}"]`); await page.mouse.move(rp.cx, rp.cy, { steps: 3 }); await sleep(200);
  ok((await subKind()) === 'plant', 'タネまきでサブメニューが開く');
  const rb = await rect(`.menu .mi[data-i="${ib}"]`); await page.mouse.move(rb.x + 10, rb.cy, { steps: 6 }); await sleep(600);
  ok((await subKind()) === 'build', '建設の行にとどまると建設のサブメニューに切り替わる');
  const rf = await rect(`.menu .mi[data-i="${iff}"]`); await page.mouse.move(rf.x + 10, rf.cy, { steps: 4 }); await sleep(600);
  ok((await subKind()) === null, 'サブメニューのない行(肥料)にとどまるとサブメニューが閉じる');
  // 親メニューの外へ出ても消えない
  await page.mouse.move(rp.cx, rp.cy, { steps: 4 }); await sleep(300);
  await page.mouse.move(rp.x + rp.w + 120, rp.cy + 200, { steps: 6 }); await sleep(600);
  ok((await subKind()) === 'plant', 'メニューの外に出てもサブメニューは消えない(外をクリックで閉じる)');
  await page.mouse.click(20, 780); await sleep(200);
  ok(!(await ev(() => SF.menu.isOpen())), '外をクリックで閉じる');

  // ===== リングコマンド =====
  await page.goto(base); await sleep(500);
  await page.click('#modal .start'); await sleep(2600);
  await ev(() => { const G = SF.game; G.money += 500; G.ap += 30; for (const [x, y] of [[23, 4], [24, 4]]) G.tile(x, y).soil = 1; G.tile(20, 8).soil = 0; G.tile(21, 9).soil = 0; G.bver++; for (const k in G.seeds) if (!SF.CFG.crops[k].hybrid) G.seeds[k] = 5; });
  ok(await ev(() => SF.ring && SF.ring.style() === 'ring'), 'リング: ふだんは menuStyle = ring');
  const cur = () => ev(() => { const c = SF.menu.current(); return c && { ring: c.ring, level: c.level, front: c.front, ids: c.items.map((e) => e.id), frontId: c.items[c.front] && c.items[c.front].id }; });
  const itemRect = (i) => rect(`#ctx .rlevel[data-kind] .ritem[data-i="${i}"]`);
  const liveItem = async (id) => { const c = await cur(); const i = c.ids.indexOf(id); const r = await ev((i) => { const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none' && +l.style.opacity > 0.5); const l = ls[ls.length - 1]; const e = l && l.querySelector(`.ritem[data-i="${i}"]`); if (!e) return null; const b = e.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; }, i); return { i, r }; };
  let tc = await ev(() => SF.ui.tileClient(23, 4));
  await page.mouse.move(tc.x, tc.y); await page.mouse.click(tc.x, tc.y); await sleep(500);
  let c0 = await cur();
  ok(c0 && c0.ring && c0.level === 'main' && c0.frontId === 'plant' && c0.ids.includes('rinfo'), 'リング: 左クリックで開く・前はタネまき・【情報】がある ' + JSON.stringify(c0));
  const n = await ev(() => document.querySelectorAll('#ctx .rlevel .ritem').length);
  ok(n === c0.ids.length, 'リング: アイコンが丸く並ぶ (' + n + '個)');
  const pos = await ev(() => [...document.querySelectorAll('#ctx .rlevel .ritem')].map((e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width]; }));
  const ctr = await ev(() => { const l = document.querySelector('#ctx .rlevel').getBoundingClientRect(); return [l.left, l.top]; });
  const dists = pos.map(([x, y]) => Math.hypot(x - ctr[0], y - ctr[1]));
  ok(Math.max(...dists) - Math.min(...dists) < 6, 'リング: どのアイコンも中心から同じ距離 (' + dists.map(Math.round).join(',') + ')');
  const fr = pos[c0.front];
  ok(pos.every((p, i) => i === c0.front || p[1] > fr[1] - 1) && pos.every((p, i) => i === c0.front || p[2] < fr[2]), 'リング: 前のアイコンがいちばん上で大きい');
  ok(/タネまき/.test(await ev(() => document.querySelector('#ctx .rlabel').textContent)), 'リング: 札に名前');
  await page.screenshot({ path: path.join(out, '10_ring_main.png') });
  await page.keyboard.press('ArrowRight'); await sleep(450);
  ok((await cur()).front === (c0.front + 1) % c0.ids.length, 'リング: → で隣を選ぶ');
  await page.keyboard.press('ArrowLeft'); await sleep(450);
  await page.mouse.wheel(0, 100); await sleep(450);
  ok((await cur()).front === (c0.front + 1) % c0.ids.length, 'リング: ホイールで隣を選ぶ');
  await page.mouse.wheel(0, -100); await sleep(450);
  ok((await cur()).front === c0.front, 'リング: ホイールを戻すと戻る');
  // マウスを乗せると選ばれる → クリックで実行(肥料)
  const fz = await liveItem('fert');
  await page.mouse.move(fz.r.cx - 3, fz.r.cy, { steps: 3 }); await page.mouse.move(fz.r.cx, fz.r.cy, { steps: 2 }); await sleep(500);
  ok((await cur()).frontId === 'fert', 'リング: アイコンにマウスを乗せると選ばれる');
  ok(/肥料/.test(await ev(() => document.querySelector('#ctx .rlabel').textContent)), 'リング: 札が肥料に変わる');
  // 情報: 横のカード
  const inf = await liveItem('rinfo'); await page.mouse.click(inf.r.cx, inf.r.cy); await sleep(450);
  ok(await ev(() => !document.querySelector('#ctx .rcard').classList.contains('hidden') && /水やり/.test(document.querySelector('#ctx .rcard').textContent)), 'リング: 【情報】を1回クリックでマスの情報カード');
  await page.screenshot({ path: path.join(out, '11_ring_info.png') });
  // タネまき ▶ サブのリング → 2つ目の作物をクリックでまく
  await page.keyboard.press('e'); await sleep(500);
  let c1 = await cur();
  ok(c1.level === 'plant' && c1.ids.includes('back') && c1.ids.length === 5, 'リング: E でタネのリング(4種類 + もどる) ' + JSON.stringify(c1.ids));
  await page.screenshot({ path: path.join(out, '12_ring_seeds.png') });
  await page.mouse.click(5, 5, { button: 'right' }); await sleep(450);
  ok((await cur()) && (await cur()).level === 'main', 'リング: 右クリックで前のリングへ戻る(閉じない)');
  await page.keyboard.press('e'); await sleep(450);
  await page.keyboard.press('Escape'); await sleep(450);
  ok((await cur()) && (await cur()).level === 'main', 'リング: Esc でも戻る');
  await page.keyboard.press('e'); await sleep(450);
  const bk = await liveItem('back'); await page.mouse.click(bk.r.cx, bk.r.cy); await sleep(450); const bk2 = await liveItem('back'); if ((await cur()).level !== 'main' && bk2.r) { await page.mouse.click(bk2.r.cx, bk2.r.cy); await sleep(450); }
  ok((await cur()) && (await cur()).level === 'main', 'リング: 【もどる】で戻る');
  await page.keyboard.press('e'); await sleep(450);
  const corn = await liveItem('plant'); // タネの項目は id がみんな plant: 2つ目(スターコーン)
  const cornR = await ev(() => { const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none'); const e = ls[ls.length - 1].querySelector('.ritem[data-i="1"]'); const b = e.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; });
  await page.mouse.move(cornR.cx, cornR.cy, { steps: 3 }); await sleep(500);
  const cornR2 = await ev(() => { const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none'); const e = ls[ls.length - 1].querySelector('.ritem.front'); const b = e.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; });
  await page.mouse.click(cornR2.cx, cornR2.cy); await sleep(400);
  ok(corn.i >= 0 && (await ev(() => { const c = SF.game.tile(23, 4).c; return c && c.crop; })) === 'corn' && !(await ev(() => SF.menu.isOpen())), 'リング: 前のアイコン(スターコーン)をクリックでまいてリングが閉じる');
  ok((await ev(() => SF.ui.tool)) === 'plant' && (await ev(() => SF.ui.toolArg)) === 'corn', 'リング: まいたあとも同じタネを持つ(続けてまける)');
  await page.keyboard.press('Escape'); await sleep(150);
  // 建設のリング: できない(未解放)は暗く・理由を札に。Enter で建てる
  tc = await ev(() => SF.ui.tileClient(20, 8)); await page.mouse.click(tc.x, tc.y); await sleep(450);
  await page.keyboard.press('b'); await sleep(500);
  const c2 = await cur();
  ok(c2.level === 'build' && c2.ids.length >= 10, 'リング: B で建設のリング (' + c2.ids.length + '個)');
  const lockI = await ev(() => SF.menu.current().items.findIndex((e) => e.type === 'tractor'));
  ok(await ev((i) => [...document.querySelectorAll('#ctx .rlevel')].pop().querySelector(`.ritem[data-i="${i}"]`).classList.contains('dis'), lockI), 'リング: 未解放のワナは暗い');
  for (let k = 0; k < 20 && (await cur()).front !== lockI; k++) { await page.keyboard.press('ArrowRight'); await sleep(120); }
  await sleep(300);
  ok(/設計図/.test(await ev(() => document.querySelector('#ctx .rlabel').textContent)), 'リング: できない理由が札に出る (' + (await ev(() => document.querySelector('#ctx .rlabel .rnote').textContent)) + ')');
  await page.keyboard.press('Enter'); await sleep(300);
  ok(await ev(() => SF.menu.isOpen()) && !(await ev(() => SF.game.tile(20, 8).b)), 'リング: できない物を Enter しても実行しない(リングはそのまま)');
  const spI = await ev(() => SF.menu.current().items.findIndex((e) => e.type === 'sprinkler'));
  for (let k = 0; k < 20 && (await cur()).front !== spI; k++) { await page.keyboard.press('ArrowLeft'); await sleep(120); }
  await sleep(350);
  ok(await ev(() => !document.querySelector('#ctx .rcard').classList.contains('hidden') && !!document.querySelector('#ctx .rcard svg.radar')), 'リング: 建設のリングではワナの性能(レーダー)が横に出る');
  await page.screenshot({ path: path.join(out, '13_ring_build.png') });
  await page.keyboard.press('Enter'); await sleep(400);
  ok(await ev(() => { const b = SF.game.tile(20, 8).b; return !!(b && b.type === 'sprinkler'); }), 'リング: Enter で前の建物(ジョウロ砲)を建てた');
  await page.keyboard.press('Escape'); await sleep(150);
  // 外をクリックで閉じる・右クリックで開く(道具なし)
  tc = await ev(() => SF.ui.tileClient(24, 4)); await page.mouse.click(tc.x, tc.y, { button: 'right' }); await sleep(400);
  ok(await ev(() => SF.menu.isOpen() && SF.menu.current().ring), 'リング: 右クリックでも開く');
  await page.mouse.click(20, 780); await sleep(200);
  ok(!(await ev(() => SF.menu.isOpen())), 'リング: 外をクリックで閉じる');
  // 更地に戻す: 耕した空きマス → 荒れ地(AP 0)
  await ev(() => { SF.game.tile(4, 4).soil = 2; });
  await openAt(4, 4); await sleep(300);
  const ut = await liveItem('untill');
  ok(ut.i >= 0 && ut.r, 'リング: 耕した空きマスに【更地に戻す】がある');
  if (ut.r) { await page.mouse.move(ut.r.cx, ut.r.cy, { steps: 2 }); await sleep(300); await page.screenshot({ path: path.join(out, '14_ring_untill.png') }); await page.mouse.click(ut.r.cx, ut.r.cy); await sleep(300); }
  ok(await ev(() => SF.game.tile(4, 4).soil === 0), 'リング: 【更地に戻す】で荒れ地に戻った');
  ok(errs.length === 0, 'コンソールエラーなし ' + errs.join(' | '));
  await browser.close();
  console.log(fail ? fail + ' FAIL' : 'all ok');
  process.exitCode = fail ? 1 : 0;
})();
