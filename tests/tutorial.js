// 説明まわり(game-help.js)をヘッドレス Chrome で本物のクリックで確かめる
// 使い方: node tests/tutorial.js [スクリーンショットの保存先フォルダ]
//   タイトル → 紙芝居 → チュートリアル(スポットライトの輪の中をクリックして進める)→ 朝のまとめカード
//   → 建物の流れ表示 → ヘルプ画面(4つのタブ) → ?auto=full でチュートリアルが出ないこと、を見る
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || '/tmp/shots_help';
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const exe = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({ executablePath: exe, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const shot = async (n) => page.screenshot({ path: path.join(out, n + '.png') });
  const ev = (js) => page.evaluate(js);
  let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

  await page.goto(url); await ev('localStorage.clear()'); await page.reload(); await sleep(600);
  await shot('00_title');
  await page.click('#modal .start'); await sleep(900);
  ok(await ev('!!document.querySelector(".gbook.intro")'), '紙芝居が開く');
  for (let i = 0; i < 5; i++) { await sleep(1300); await shot('01_intro_' + (i + 1)); await page.click('.gbook .next'); }
  await sleep(500);
  ok(await ev('!document.querySelector(".gbook.intro") && SF.tut.active'), '紙芝居のあとチュートリアル開始');

  // スポットライトの輪の中をクリックして進める
  const ringCenter = () => ev(`(() => { const r = document.querySelector('.tutLayer .ring'); if (!r || r.style.display === 'none' || document.querySelector('.tutLayer').classList.contains('hidden')) return null; const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const stepId = () => ev('SF.tut.active ? SF.tut.steps[SF.tut.idx].id : null');
  const seenShots = {};
  for (let n = 0; n < 40; n++) {
    const id = await stepId(); if (!id) break;
    const c = await ringCenter();
    const tag = id + '_' + (await ev('document.querySelector(".tutLayer .lbl").textContent')).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 10);
    if (!seenShots[tag]) { seenShots[tag] = 1; await sleep(350); await shot('02_tut_' + String(n).padStart(2, '0') + '_' + tag); }
    if (id === 'defend') {
      if (c) await page.mouse.click(c.x, c.y);
      await sleep(1500); await shot('03_night_card');
      for (let i = 0; i < 120 && (await ev('SF.game.phase')) === 'night'; i++) await sleep(250);
      continue;
    }
    if (!c) { console.log('no target for', id); await sleep(500); continue; }
    if (await ev('!!SF.tut.steps[SF.tut.idx].hoverAt')) { await page.mouse.move(c.x, c.y); await sleep(1300); await shot('02_tut_' + id + '_flow'); continue; } // 最初からある建物にマウスを乗せる
    await page.mouse.click(c.x, c.y); await sleep(700);
  }
  ok(!(await ev('SF.tut.active')), 'チュートリアルを最後まで進めた (day ' + (await ev('SF.game.day')) + ')');
  ok(await ev('localStorage.getItem("sf_tut_done") === "1"'), '終わったら次回は出ない(localStorage)');
  await sleep(2600); await shot('04_morning_card');
  ok(await ev('document.querySelector(".pcard").classList.contains("in")'), '朝のまとめカード');

  // 建物に乗せると流れが見える
  const tileXY = async (x, y) => ev(`SF.ui.tileClient(${x}, ${y})`);
  const filt = await ev('(() => { const f = SF.game.buildings().find((b) => b.type === "filter"); return f && [f.x, f.y]; })()');
  if (filt) { const p = await tileXY(filt[0], filt[1]); await page.mouse.move(p.x, p.y); await sleep(900); await shot('05_hover_filter'); }
  const p2 = await tileXY(27, 6); await page.mouse.move(p2.x, p2.y); await sleep(900); await shot('05_hover_house');

  // ヘルプ(H キー)
  await page.mouse.move(5, 5);
  await page.keyboard.press('h'); await sleep(900);
  ok(await ev('!!document.querySelector(".gbook.help") && SF.game.paused'), 'H でヘルプが開き、ゲームが止まる');
  for (let i = 1; i <= 4; i++) { await page.keyboard.press(String(i)); await sleep(1200); await shot('06_help_' + i); }
  await page.keyboard.press('Escape'); await sleep(300);
  ok(await ev('!document.querySelector(".gbook.help") && !SF.game.paused'), 'Esc で閉じる');
  await page.click('#helpBtn'); await sleep(400); ok(await ev('!!document.querySelector(".gbook.help")'), '「?」ボタンで開く');
  await page.click('.gbook .tut'); await sleep(500);
  ok(await ev('SF.tut.active && SF.tut.idx === 0'), 'ヘルプからチュートリアルをもう一度'); await shot('07_tut_restart');
  await page.click('.tpanel .end'); await sleep(300); ok(!(await ev('SF.tut.active')), 'チュートリアルをやめる');
  await shot('08_after');
  ok((await ev('SF.errors.length')) === 0, 'SF.errors なし ' + (await ev('JSON.stringify(SF.errors)')));

  // 収穫はダブルクリック(本物のマウス): 1回のクリックでは収穫しない
  {
    await ev(`(() => { const G = SF.game; G.newRun(21); for (const [x, y] of [[23, 4], [24, 4], [23, 5]]) G.act('plant', x, y, 'turnip'); const ins = SF.dice.instant; SF.dice.instant = true; G.startNight(); SF.dice.instant = ins; G.skipNight(); G.setSpeed(16); })()`);
    for (let i = 0; i < 80 && (await ev('SF.game.phase')) !== 'day'; i++) await sleep(100);
    await sleep(600);
    const grown = (x, y) => ev(`(() => { const c = SF.game.tile(${x}, ${y}).c; return !!c && (c.fsm.state === 'grown' || c.fsm.state === 'ripe'); })()`);
    ok((await grown(23, 4)) && (await grown(24, 4)) && (await grown(23, 5)), '2日目の朝、ルナカブが育った');
    const st0 = await ev('SF.game.storage.length');
    let p = await tileXY(23, 4);
    await page.mouse.click(p.x, p.y); await sleep(500);
    ok((await grown(23, 4)) && (await ev('SF.game.storage.length')) === st0, '道具なし: 1回クリックでは収穫しない');
    ok(await ev('SF.menu.isOpen()'), '道具なし: 1回クリックで作物の情報メニュー');
    await shot('10_crop_click_menu');
    await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await sleep(200); await ev('SF.menu.isOpen() && SF.menu.close()');
    await page.mouse.dblclick(p.x, p.y); await sleep(500);
    ok(!(await grown(23, 4)) && (await ev('SF.game.storage.length')) === st0 + 1 && !(await ev('SF.menu.isOpen()')), '道具なし: ダブルクリックで収穫');
    await page.keyboard.press('r'); await sleep(150);
    ok((await ev('SF.ui.tool')) === 'harvest', 'R で収穫の道具');
    p = await tileXY(24, 4);
    await page.mouse.click(p.x, p.y); await sleep(500);
    ok((await grown(24, 4)) && (await ev('SF.game.storage.length')) === st0 + 1, '収穫の道具: 1回クリックでは収穫しない');
    await page.mouse.dblclick(p.x, p.y); await sleep(400);
    ok(!(await grown(24, 4)) && (await ev('SF.game.storage.length')) === st0 + 2, '収穫の道具: ダブルクリックで収穫');
    await page.keyboard.press('Escape'); await sleep(100);
    // 右クリックメニューの収穫はそのまま
    p = await tileXY(23, 5);
    await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
    // リングコマンド: 【収穫】のアイコンをクリック(前に回る)→ もう1回クリック(前のアイコンを実行)
    const hv = () => ev(`(() => { const i = SF.menu.current().items.findIndex((q) => q.id === 'harvest'); const e = document.querySelector('#ctx .rlevel .ritem[data-i="' + i + '"]'); if (i < 0 || !e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    let row = await hv();
    if (row) { await page.mouse.click(row.x, row.y); await sleep(450); row = await hv(); }
    if (row && (await ev('SF.menu.isOpen()'))) await page.mouse.click(row.x, row.y); await sleep(400);
    ok(row && !(await grown(23, 5)) && (await ev('SF.game.storage.length')) === st0 + 3, 'メニュー(リングコマンド)の収穫');
    ok((await ev('SF.errors.length')) === 0, 'ダブルクリック収穫で SF.errors なし');
  }

  // 連続で置く(本物のマウス): タネまき・建設は置いたあとも同じ道具と種類のまま。Esc / 右クリックで解除
  {
    await ev(`(() => { const G = SF.game; G.newRun(23); G.money = 400; G.ap = 12; SF.ui.setTool(null); if (SF.menu.isOpen()) SF.menu.close(); })()`);
    await sleep(300);
    const crop = (x, y) => ev(`(() => { const c = SF.game.tile(${x}, ${y}).c; return c ? c.crop : null; })()`);
    await page.keyboard.press('e'); await sleep(200);
    ok((await ev('SF.ui.tool')) === 'plant' && (await ev('SF.ui.toolArg')) === 'turnip', 'E でタネまき(ルナカブ)');
    ok(await ev('!!document.querySelector("#chainTip.show") && document.querySelector("#chainTip.show").textContent.includes("連続")'), 'タネまき: 「連続で置けます」の案内');
    const seeds0 = await ev('SF.game.seeds.turnip');
    for (const [x, y] of [[23, 4], [24, 4], [23, 5]]) { const p = await tileXY(x, y); await page.mouse.click(p.x, p.y); await sleep(250); }
    ok((await crop(23, 4)) === 'turnip' && (await crop(24, 4)) === 'turnip' && (await crop(23, 5)) === 'turnip' && (await ev('SF.game.seeds.turnip')) === seeds0 - 3, '3マス続けてまけた');
    ok((await ev('SF.ui.tool')) === 'plant' && (await ev('SF.ui.toolArg')) === 'turnip', 'まいたあとも道具とタネはそのまま');
    await shot('11_chain_plant');
    let p = await tileXY(24, 5);
    await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
    ok((await ev('SF.ui.tool')) === null && !(await ev('SF.menu.isOpen()')), '右クリックで解除(メニューは開かない)');
    // 建設: ジョウロ砲を続けて置く
    await page.keyboard.press('b'); await sleep(200);
    await page.click('#sub [data-b="sprinkler"]'); await sleep(200);
    ok((await ev('SF.ui.tool')) === 'build' && (await ev('SF.ui.toolArg')) === 'sprinkler', 'B → ジョウロ砲をえらぶ');
    const spots = await ev(`(() => { const G = SF.game, out = []; for (let y = 0; y < SF.CFG.ROWS; y++) for (let x = 0; x < SF.CFG.COLS; x++) if (!G.check('build', x, y, 'sprinkler') && G.apCost(x, y) === 1 && G.powered(x, y)) out.push([x, y]); return out.slice(0, 3); })()`);
    const traps0 = await ev('SF.game.traps().length');
    for (const [x, y] of spots) { const q = await tileXY(x, y); await page.mouse.click(q.x, q.y); await sleep(250); }
    ok(spots.length === 3 && (await ev('SF.game.traps().length')) === traps0 + 3, '3つ続けて建てた ' + JSON.stringify(spots));
    ok((await ev('SF.ui.tool')) === 'build' && (await ev('SF.ui.toolArg')) === 'sprinkler', '建てたあとも同じ建物のまま');
    ok(await ev('!!document.querySelector("#chainTip.show")'), '建設: 「連続で置けます」の案内');
    await shot('12_chain_build');
    await page.keyboard.press('Escape'); await sleep(150);
    ok((await ev('SF.ui.tool')) === null, 'Esc で解除');
    // お金が足りなくなったら自動で解除
    await ev(`(() => { const G = SF.game; G.money = SF.CFG.buildings.sprinkler.cost + 10; SF.ui.setTool('build'); })()`);
    await page.click('#sub [data-b="sprinkler"]'); await sleep(150);
    const s2 = await ev(`(() => { const G = SF.game; for (let y = 0; y < SF.CFG.ROWS; y++) for (let x = 0; x < SF.CFG.COLS; x++) if (!G.check('build', x, y, 'sprinkler') && G.apCost(x, y) === 1) return [x, y]; return null; })()`);
    p = await tileXY(s2[0], s2[1]); await page.mouse.click(p.x, p.y); await sleep(250);
    ok((await ev('SF.ui.tool')) === null && (await ev('SF.game.tile(' + s2.join(',') + ').b && SF.game.tile(' + s2.join(',') + ').b.type')) === 'sprinkler', 'お金が足りなくなったら道具をしまう: ' + (await ev('SF.game.toastMsg')));
    // AP がなくなったら自動で解除
    await ev(`(() => { const G = SF.game; G.ap = 1; SF.ui.setTool('plant'); })()`);
    p = await tileXY(24, 5); await page.mouse.click(p.x, p.y); await sleep(250);
    ok((await crop(24, 5)) && (await ev('SF.ui.tool')) === null, 'AP がなくなったら道具をしまう: ' + (await ev('SF.game.toastMsg')));
    // 右クリックメニューからまいても、そのまま続けてまける
    await ev(`(() => { const G = SF.game; G.ap = 6; })()`);
    p = await tileXY(25, 8); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
    await page.keyboard.press('e'); await sleep(250); await page.keyboard.press('1'); await sleep(300);
    ok((await crop(25, 8)) === 'turnip' && (await ev('SF.ui.tool')) === 'plant' && (await ev('SF.ui.toolArg')) === 'turnip', 'メニューからまいたあとも道具を持つ: ' + (await ev('SF.game.toastMsg')));
    p = await tileXY(25, 9); await page.mouse.click(p.x, p.y); await sleep(250);
    ok((await crop(25, 9)) === 'turnip', 'そのまま次のマスをクリックでまける');
    await page.keyboard.press('Escape');
    ok((await ev('SF.errors.length')) === 0, '連続で置く: SF.errors なし');
  }

  // 2回目: 紙芝居もチュートリアルも出ない
  await page.reload(); await sleep(500); await page.click('#modal .start'); await sleep(600);
  ok(await ev('!document.querySelector(".gbook.intro") && !SF.tut.active'), '2回目のランでは出ない');

  // 自動プレイ: 止まらない
  const p3 = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  p3.on('console', (m) => { if (m.type() === 'error') errs.push('auto console: ' + m.text()); });
  p3.on('pageerror', (e) => errs.push('auto pageerror: ' + e.message));
  await p3.goto(url); await p3.evaluate('localStorage.clear()'); await p3.goto(url + '?auto=full&speed=16'); await sleep(15000);
  const st = await p3.evaluate('({ day: SF.game.day, phase: SF.game.phase, tut: SF.tut.active, book: SF.help.isOpen(), errors: SF.errors })');
  await p3.screenshot({ path: path.join(out, '09_auto_full.png') });
  ok(st.day >= 3 && !st.tut && !st.book && !st.errors.length, '?auto=full は止まらない ' + JSON.stringify(st));
  ok(errs.length === 0, 'コンソールエラーなし ' + errs.join(' | '));
  await browser.close();
  console.log(fail ? fail + ' FAIL' : 'all ok');
  process.exit(fail ? 1 : 0);
})();
