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
    if (id === 'water') { await page.mouse.move(c.x, c.y); await sleep(1300); await shot('02_tut_water_flow'); continue; }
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
