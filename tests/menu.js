// マスのアクションメニューのサブメニュー(タネまき▶・建設▶)を、ヘッドレス Chrome の本物のマウス移動で確かめる
// 使い方: node tests/menu.js [スクリーンショットの保存先フォルダ]
//   親の行(タネまき)からサブメニューの3・4行目へ斜めに動かしても(途中で 肥料・建設 の行を通っても)消えないこと、
//   サブメニューが左に出る時・右に出る時の両方、2行目・4行目をクリックしてまけること、建設▶も同じこと、
//   ほかの親の行にとどまれば切り替わること、を見る
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || '/tmp/shots_menu';
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.join(__dirname, '..', 'index.html');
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
  await ev(() => { const G = SF.game; G.money += 500; G.ap += 30; for (const [x, y] of [[3, 4], [4, 4], [23, 4], [24, 4]]) G.tile(x, y).soil = 1; G.bver++; for (const k in G.seeds) G.seeds[k] = 5; });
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
  ok(errs.length === 0, 'コンソールエラーなし ' + errs.join(' | '));
  await browser.close();
  console.log(fail ? fail + ' FAIL' : 'all ok');
  process.exitCode = fail ? 1 : 0;
})();
