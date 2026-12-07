// スマホ(横持ち)で指で遊べるかを、Playwright の端末エミュレーション(タッチ)で確かめる
// 使い方: node tests/mobile.js [スクリーンショットの保存先フォルダ]
//   ・iPhone 13 横: 1日目のチュートリアルを最後までタップだけで進める(紙芝居スキップ → 流れを見る → 耕す → まく → ジョウロ砲 → 夜 → 朝)
//   ・iPhone 13 横: タップでメニュー → タネまき▶ → まく、連続で置く、✕でしまう、長押しで情報カード、ダブルタップで収穫、
//     建設の帯で長押し=性能カード(建てない)、夜にする → サイコロをタップ → 夜の速度、ヘルプ、2本指は何もしない
//   ・Pixel 7 横 / iPhone SE(第3世代)横 / 740x360 / 932x430: レイアウトが画面に収まる・ボタン 44px 以上・文字 12px 以上・タップ → マスの対応
//   ・縦持ち: 「横向きにしてね」が出る
//   ・パソコン 1536x864: 今までどおり(タッチのレイアウトにならない・右クリックメニュー・ダブルクリック収穫)
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || '/tmp/shots_mobile';
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

async function open(browser, dev, opts) {
  const ctx = await browser.newContext(dev);
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(url + (opts && opts.q ? '?' + opts.q : ''));
  await page.evaluate((tut) => { localStorage.clear(); if (!tut) { localStorage.setItem('sf_tut_done', '1'); localStorage.setItem('sf_intro_seen', '1'); } }, !!(opts && opts.tut));
  await page.reload(); await sleep(400);
  const cdp = dev.hasTouch ? await ctx.newCDPSession(page) : null;
  const ev = (js, a) => page.evaluate(js, a);
  const T = {
    page, ctx, errs, ev,
    tap: async (x, y) => { await page.touchscreen.tap(x, y); await sleep(60); },
    // 長押し・2本指は CDP のタッチ(touchStart → 待つ → touchEnd)
    touch: async (pts, ms) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
      await sleep(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(60);
    },
    rect: (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width) return null; return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, sel),
    tile: (x, y) => ev(([a, b]) => SF.ui.tileClient(a, b), [x, y]),
  };
  // 帯(#sub)の中のボタンは、指でスクロールしたように見える所まで動かす
  T.reveal = (sel) => ev((s) => { const e = document.querySelector(s); const sub = e && e.closest('#sub'); if (sub) { const a = e.getBoundingClientRect(), b = sub.getBoundingClientRect(); if (a.left < b.left || a.right > b.right) sub.scrollLeft += a.left - b.left - 20; } }, sel);
  T.tapSel = async (sel) => { await ev((s) => { const e = document.querySelector(s); const sub = e && e.closest('#sub'); if (sub) { const a = e.getBoundingClientRect(), b = sub.getBoundingClientRect(); if (a.left < b.left || a.right > b.right) sub.scrollLeft += a.left - b.left - 20; } }, sel); const r = await T.rect(sel); if (!r) throw new Error('no element ' + sel); await T.tap(r.cx, r.cy); };
  T.tapTile = async (x, y) => { const c = await T.tile(x, y); await T.tap(c.x, c.y); };
  T.dblTile = async (x, y) => { const c = await T.tile(x, y); await page.touchscreen.tap(c.x, c.y); await sleep(90); await page.touchscreen.tap(c.x, c.y); await sleep(80); };
  T.longTile = async (x, y) => { const c = await T.tile(x, y); await T.touch([[c.x, c.y]], 700); };
  T.shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
  return T;
}

// レイアウトの共通チェック(スマホ横)
async function layout(T, name) {
  const L = await T.ev(() => {
    const W = innerWidth, H = innerHeight, r = (e) => e.getBoundingClientRect();
    const st = r(document.getElementById('stage'));
    const rails = [...document.querySelectorAll('#tools button')].map((b) => { const q = r(b); return { id: b.dataset.tool || b.dataset.cmd, x: q.left, y: q.top, w: q.width, h: q.height, r: q.right, b: q.bottom }; });
    const fz = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize));
    return { W, H, mob: document.documentElement.classList.contains('mob'), touch: document.documentElement.classList.contains('touch'), st: { x: st.left, y: st.top, w: st.width, h: st.height, r: st.right, b: st.bottom }, rails,
      chip: Math.min(...fz('#hud .chip')), talk: Math.min(...fz('#talk')), btnFont: Math.min(...[...document.querySelectorAll('#tools button')].map((b) => parseFloat(getComputedStyle(b, '::after').fontSize) || 99)) };
  });
  ok(L.mob && L.touch, `${name}: スマホのレイアウト(html.mob / html.touch)`);
  ok(L.st.x >= 0 && L.st.y >= 0 && L.st.r <= L.W + 0.5 && L.st.b <= L.H + 0.5, `${name}: 盤面が画面に収まる (${Math.round(L.st.w)}x${Math.round(L.st.h)} / ${L.W}x${L.H})`);
  ok(L.st.h >= L.H * 0.78 || L.st.w >= L.W * 0.74, `${name}: 盤面が大きい (高さ ${Math.round(100 * L.st.h / L.H)}% / 幅 ${Math.round(100 * L.st.w / L.W)}%)`);
  const bad = L.rails.filter((b) => b.w < 44 || b.h < 44 || b.x < 0 || b.y < 0 || b.r > L.W + 0.5 || b.b > L.H + 0.5);
  ok(L.rails.length === 12 && !bad.length, `${name}: 左右の列のボタン 12 個が 44px 以上で画面内 (${bad.map((b) => b.id + ' ' + Math.round(b.w) + 'x' + Math.round(b.h)).join(', ') || Math.round(L.rails[0].w) + 'x' + Math.round(L.rails[0].h)})`);
  const overlap = L.rails.some((b) => b.r > L.st.x + 1 && b.x < L.st.r - 1);
  ok(!overlap, `${name}: ボタンの列が盤面に重ならない`);
  ok(L.chip >= 12 && L.talk >= 12 && L.btnFont >= 11.5, `${name}: 文字の大きさ HUD ${L.chip}px・メモリ ${L.talk}px・ボタン ${L.btnFont}px`);
  // タップ → マスの対応(いくつかのマスの中心と、四隅に近い所)
  let good = 0; const pts = [[0, 1], [29, 3], [15, 7], [3, 10], [27, 11], [12, 2]]; // メモリの吹き出し・HUD の下でないマス
  for (const [x, y] of pts) {
    const c = await T.tile(x, y), hit = await T.ev(([cx, cy]) => { const e = document.elementFromPoint(cx, cy); return e && e.id; }, [c.x, c.y]);
    await T.touch([[c.x + 5, c.y - 5]], 40); // 中心から少しずらしても同じマス
    const h = await T.ev(() => SF.ui.hover);
    await T.ev(() => SF.menu.close(true));
    if (h && h.x === x && h.y === y) good++;
    else console.log('   tile', x, y, '→', JSON.stringify(h), 'top element', hit);
  }
  ok(good === pts.length, `${name}: タップした所のマス = 押したマス (${good}/${pts.length}、devicePixelRatio ${await T.ev(() => devicePixelRatio)})`);
}

(async () => {
  const exe = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({ executablePath: exe, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ip13 = devices['iPhone 13 landscape'];

  // ===== 1. チュートリアルをタップだけで =====
  {
    const T = await open(browser, ip13, { tut: true });
    await T.shot('m01_title_ip13');
    await T.tapSel('#modal .start'); await sleep(700);
    ok(await T.ev(() => !!document.querySelector('.gbook.intro')), 'チュートリアル: 紙芝居が開く');
    await T.shot('m02_intro_ip13');
    await T.tapSel('.gbook .next'); await sleep(300);
    await T.tapSel('.gbook .skip'); await sleep(900);
    ok(await T.ev(() => SF.tut.active && SF.tut.idx === 0), 'チュートリアル: 始まる (1/7)');
    await T.shot('m03_tut1_ip13');
    const labelTxt = await T.ev(() => document.querySelector('.tutLayer .lbl').textContent + ' / ' + document.getElementById('talkText').textContent.slice(0, 200));
    ok(!/クリック|マウス/.test(labelTxt), 'チュートリアル: 文言がタップ向け (「' + labelTxt.slice(0, 60) + '…」)');
    let guard = 0, lastIdx = -1, stuck = 0;
    while (await T.ev(() => SF.tut.active) && guard++ < 60) {
      const st = await T.ev(() => { const s = SF.tut.steps[SF.tut.idx]; const tg = s.target ? s.target() : {}; return { idx: SF.tut.idx, id: s.id, tg, phase: SF.game.phase, dice: !!document.querySelector('#dice:not(.hidden)') }; });
      if (st.idx !== lastIdx) { lastIdx = st.idx; stuck = 0; await T.shot('m04_tut_step' + (st.idx + 1) + '_' + st.id); } else stuck++;
      if (stuck > 12) { ok(false, 'チュートリアル: ステップ ' + st.id + ' で止まった ' + JSON.stringify(st.tg)); break; }
      if (st.phase === 'night') {
        if (st.dice) { await T.tapSel('#dice'); await sleep(500); continue; }
        if (await T.rect('[data-spd="16"]')) { await T.tapSel('[data-spd="16"]'); }
        await sleep(1500); continue;
      }
      if (st.tg && st.tg.sel) {
        const vis = await T.ev((q) => { const e = document.querySelector(q), sub = e && e.closest('#sub'); if (!sub) return true; const a = e.getBoundingClientRect(), b = sub.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; }, st.tg.sel);
        if (st.tg.sel.includes('data-b')) ok(vis, 'チュートリアル: 選ぶ建物のボタンが帯の見える所にある(自動でスクロール)');
        await T.tapSel(st.tg.sel); await sleep(250); continue;
      }
      if (st.tg && st.tg.tile) { await T.tapTile(st.tg.tile[0], st.tg.tile[1]); await sleep(st.id === 'solar' || st.id === 'filter' ? 1300 : 350); if (await T.ev(() => SF.menu.isOpen())) { await T.tapTile(2, 3); } continue; }
      await sleep(400);
    }
    const end = await T.ev(() => ({ active: SF.tut.active, day: SF.game.day, phase: SF.game.phase, done: localStorage.getItem('sf_tut_done') }));
    ok(!end.active && end.done === '1' && end.day === 2 && end.phase === 'day', 'チュートリアル: タップだけで最後まで(2日目の朝) ' + JSON.stringify(end));
    await sleep(1500); await T.shot('m05_tut_done_ip13');
    ok(!T.errs.length, 'チュートリアル: エラーなし ' + T.errs.slice(0, 3).join(' | '));
    await T.ctx.close();
  }

  // ===== 2. iPhone 13 横: ふつうに遊ぶ =====
  {
    const T = await open(browser, ip13);
    await T.tapSel('#modal .start'); await sleep(2600);
    await layout(T, 'iPhone 13 横');
    await T.shot('m10_day_ip13');
    const G = (js) => T.ev(js);
    // 耕す: 左の列の【耕す】→ マス
    await T.tapSel('[data-tool="till"]');
    ok((await G(() => SF.ui.tool)) === 'till', '耕すボタンをタップで道具を持つ');
    ok(await G(() => !document.querySelector('[data-cmd="cancel"]').disabled), '✕(しまう)ボタンが押せるようになる');
    await T.tapTile(20, 8); await sleep(200);
    ok(await G(() => SF.game.tile(20, 8).soil > 0), 'マスをタップで耕せる');
    await T.shot('m11_till_ip13');
    await T.tapSel('[data-cmd="cancel"]');
    ok((await G(() => SF.ui.tool)) === null, '✕ボタンで道具をしまう');
    // タップでメニュー → タネまき▶ → ルナカブ
    await T.tapTile(23, 4); await sleep(350);
    ok(await G(() => SF.menu.isOpen()), '道具なしでマスをタップ → アクションメニュー');
    // リングコマンド: アイコンをタップするとすぐ実行(サブはリングの中のリング)
    const ringFits = async (name) => {
      const R = await G(() => { const st = document.getElementById('stage').getBoundingClientRect(); const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none'); const its = [...ls[ls.length - 1].querySelectorAll('.ritem')].map((e) => e.getBoundingClientRect()); const lab = document.querySelector('#ctx .rlabel').getBoundingClientRect();
        return { st: [st.left, st.top, st.right, st.bottom], minSize: Math.min(...its.map((b) => Math.min(b.width, b.height))), out: [...its, lab].filter((b) => b.left < st.left - 1 || b.top < st.top - 1 || b.right > st.right + 1 || b.bottom > st.bottom + 1).length }; });
      ok(R.out === 0 && R.minSize >= 40, name + ': リングと札が盤面に収まる・アイコン ' + Math.round(R.minSize) + 'px');
    };
    ok(await G(() => SF.menu.current().ring), 'メニューはリングコマンド');
    await ringFits('メインのリング');
    const ringTap = async (pick) => { const r = await T.ev((pick) => { const c = SF.menu.current(); const i = c.items.findIndex((e) => e.id === pick.id && (pick.n == null || c.items.indexOf(e) === pick.n)); const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none'); const e = ls[ls.length - 1].querySelector(`.ritem[data-i="${pick.n != null ? pick.n : i}"]`); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, pick); if (!r) throw new Error('no ring item ' + JSON.stringify(pick)); await T.tap(r.x, r.y); };
    await ringTap({ id: 'plant' }); await sleep(450);
    ok((await G(() => SF.menu.current() && SF.menu.current().level)) === 'plant', 'タネまき をタップでタネのリングが開く');
    await ringFits('タネのリング');
    await T.shot('m12_menu_ip13');
    await ringTap({ id: 'plant', n: 0 }); await sleep(300);
    ok(await G(() => !!SF.game.tile(23, 4).c), 'リングのタネをタップでまける');
    ok((await G(() => SF.ui.tool)) === 'plant', 'まいたあとも同じタネを持っている(連続で置く)');
    ok(!!(await T.rect('#sub button')), 'タネの選択肢の帯が盤面の下に出る');
    const sb = await G(() => [...document.querySelectorAll('#sub button')].map((b) => b.getBoundingClientRect().height));
    ok(Math.min(...sb) >= 44, '帯のボタン 44px 以上 (' + Math.round(Math.min(...sb)) + 'px)');
    await T.tapTile(24, 4); await sleep(200);
    ok(await G(() => !!SF.game.tile(24, 4).c), '続けてタップで次のマスにもまける');
    const chain = await G(() => document.getElementById('chainTip').textContent);
    ok(/✕/.test(chain) && !/右クリック|Esc/.test(chain), '連続で置く札は「✕で解除」 (' + chain + ')');
    await T.shot('m13_plant_ip13');
    await T.tapSel('[data-cmd="cancel"]');
    // 長押し = 情報カード
    await T.longTile(23, 4); await sleep(150);
    const tip = await G(() => { const t = document.getElementById('tip'); return t.className !== 'hidden' ? t.textContent : null; });
    ok(!!tip, '長押しでマスの情報カード (' + (tip || '').slice(0, 30) + '…)');
    ok(tip && !/クリック/.test(tip), '情報カードの文言がタップ向け');
    ok(!(await G(() => SF.menu.isOpen())), '長押しではメニューを開かない');
    await T.shot('m14_longpress_ip13');
    await T.tapSel('#tools [data-cmd="refine"]'); await sleep(100);
    ok(await G(() => document.getElementById('tip').className === 'hidden'), '次にどこかを触ると情報カードが消える');
    // 2本指は何もしない
    const c1 = await T.tile(10, 6), c2 = await T.tile(14, 6);
    await T.touch([[c1.x, c1.y], [c2.x, c2.y]], 120); await sleep(400);
    ok(!(await G(() => SF.menu.isOpen())), '2本指のタッチでは何も起きない');
    // 建設: 帯で長押し = 性能カード(建てない・選ばない)、タップ = 選ぶ → マス
    await G(() => { SF.game.money += 300; SF.game.ap += 6; });
    await T.tapSel('[data-tool="build"]'); await sleep(150);
    const before = await G(() => SF.ui.toolArg);
    await T.reveal('#sub button[data-b="sprinkler"]');
    const bb = await T.rect('#sub button[data-b="sprinkler"]');
    await T.touch([[bb.cx, bb.cy]], 700); await sleep(100);
    ok(await G(() => document.getElementById('bpop').className.indexOf('hidden') < 0), '建物ボタンを長押しで性能カード(レーダー)');
    ok((await G(() => SF.ui.toolArg)) === before, '長押しでは建物を選ばない');
    await T.shot('m15_buildpop_ip13');
    await T.tapSel('#sub button[data-b="sprinkler"]'); await sleep(150);
    ok(await G(() => document.getElementById('bpop').className.indexOf('hidden') >= 0), 'ふつうのタップでは性能カードを出さない');
    ok((await G(() => SF.ui.toolArg)) === 'sprinkler', 'タップで建物を選ぶ');
    await T.tapTile(20, 9); await sleep(300);
    ok(await G(() => { const b = SF.game.tile(20, 9).b; return !!(b && b.type === 'sprinkler'); }), 'マスをタップで建てられる');
    await T.shot('m16_build_ip13');
    await T.tapSel('[data-cmd="cancel"]');
    // 建設メニューのサブメニューで長押し = 性能(建てない)
    await T.tapTile(19, 11); await sleep(350);
    const bi = await G(() => SF.menu.isOpen() ? SF.menu.current().items.findIndex((e) => e.id === 'build') : -1);
    if (bi >= 0) {
      await ringTap({ id: 'build' }); await sleep(450);
      ok((await G(() => SF.menu.current().level)) === 'build', '建設 をタップで建物のリング');
      await ringFits('建物のリング');
      const nb = await G(() => SF.game.buildings().length);
      const sp = await G(() => { const c = SF.menu.current(); const i = c.items.findIndex((e) => e.type === 'sprinkler'); const ls = [...document.querySelectorAll('#ctx .rlevel')].filter((l) => l.style.display !== 'none'); const b = ls[ls.length - 1].querySelector(`.ritem[data-i="${i}"]`).getBoundingClientRect(); return { i, x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      await T.touch([[sp.x, sp.y]], 700); await sleep(500);
      ok((await G(() => SF.game.buildings().length)) === nb && (await G(() => SF.menu.isOpen())), '建物のアイコンを長押し → 性能を見るだけ(建てない)');
      ok((await G(() => SF.menu.current().front)) === sp.i && /ジョウロ砲/.test(await G(() => document.querySelector('#ctx .rlabel').textContent)), '長押しした建物が前に回って名前が出る');
      await T.shot('m17_buildmenu_ip13');
      await T.tapTile(2, 3); await sleep(150);
    } else ok(false, '建設メニューが開かない');
    ok(!(await G(() => SF.menu.isOpen())), 'メニューの外をタップで閉じる');
    // ヘルプ
    await T.tapSel('#helpBtn'); await sleep(400);
    ok(await G(() => !!document.querySelector('.gbook:not(.hidden) .ghead')), '「?」をタップでヘルプ');
    await T.shot('m18_help_ip13');
    await T.tapSel('.ghead .tab[data-tab="flow"]'); await sleep(400); await T.shot('m19_help_flow_ip13');
    await T.tapSel('.ghead .tab[data-tab="icons"]'); await sleep(300); await T.shot('m19b_help_icons_ip13');
    await T.tapSel('.ghead .x'); await sleep(300);
    ok(await G(() => !document.querySelector('.gbook:not(.hidden) .ghead')), 'ヘルプをタップで閉じる');
    // 夜にする → サイコロ → 速度
    await T.tapSel('[data-cmd="night"]'); await sleep(2600);
    ok(await G(() => !!document.querySelector('#dice:not(.hidden)')), '夜にする → サイコロ');
    await T.shot('m20_dice_ip13');
    await T.tapSel('#dice'); await sleep(2600);
    await T.shot('m21_dice_result_ip13');
    await T.tapSel('#dice'); await sleep(800);
    ok(await G(() => SF.game.phase === 'night' && !SF.game.diceWait), 'サイコロをタップで投げて夜が始まる');
    const sp = await G(() => [...document.querySelectorAll('#sub button.spd')].map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; }));
    ok(sp.length === 4 && sp.every(([w, h]) => w >= 56 && h >= 44), '夜の速度ボタン 4 つ、大きい (' + sp.map((a) => a.map(Math.round).join('x')).join(' ') + ')');
    await T.tapSel('[data-spd="16"]'); await sleep(200);
    ok((await G(() => SF.game.speed)) === 16, '16倍をタップ');
    await T.shot('m22_night_ip13');
    for (let i = 0; i < 60 && (await G(() => SF.game.phase)) === 'night'; i++) await sleep(500);
    await sleep(2500);
    console.log('   朝:', JSON.stringify(await G(() => ({ phase: SF.game.phase, day: SF.game.day, crops: SF.game.crops().map((c) => [c.x, c.y, c.fsm.state, c.dry]) }))));
    // 2日目: ダブルタップで収穫
    // 夜に食べられていたら、確かめ用に育った作物を1つ用意する
    await G(() => { const G = SF.game; if (!G.crops().some((c) => c.fsm.state === 'grown' || c.fsm.state === 'ripe')) { const t = G.tile(23, 4); if (!t.c) { t.soil = Math.max(1, t.soil); G.act('plant', 23, 4, 'turnip'); } const c = G.tile(23, 4).c; if (c) { c.days = SF.CFG.crops[c.crop].days; G.syncCrop(c); } } });
    const grown = await G(() => { const c = SF.game.crops().find((c) => c.fsm.state === 'grown' || c.fsm.state === 'ripe'); return c ? [c.x, c.y] : null; });
    ok(!!grown, '2日目: 育った作物がある');
    if (grown) {
      const s0 = await G(() => SF.game.storage.length);
      await T.tapTile(grown[0], grown[1]); await sleep(150); // 1回だけ: 収穫しない
      ok((await G(() => SF.game.storage.length)) === s0, '1回のタップでは収穫しない');
      await sleep(600); await T.tapTile(2, 3); await sleep(300);
      await T.dblTile(grown[0], grown[1]); await sleep(300);
      ok((await G(() => SF.game.storage.length)) === s0 + 1, 'ダブルタップで収穫');
      ok(!(await G(() => SF.menu.isOpen())), 'ダブルタップではメニューが残らない');
    }
    await T.shot('m23_harvest_ip13');
    // メモリの吹き出しを小さく
    await T.tapSel('#talkMin'); await sleep(200);
    const th = (await T.rect('#talk')).h;
    ok(th <= 30, 'メモリの吹き出しを ▾ で1行に (' + Math.round(th) + 'px)');
    await T.shot('m24_talkmin_ip13');
    await T.tapSel('#talkMin');
    // 報酬・ロケットのダイアログ
    await G(() => { const G = SF.game; G.storage.push({ crop: 'turnip', q: 1 }); });
    await T.tapSel('[data-cmd="rocket"]'); await sleep(400);
    const box = await T.rect('#modal .box'), st2 = await T.rect('#stage');
    ok(box && box.y >= st2.y - 1 && box.y + box.h <= st2.y + st2.h + 1, 'ロケット出荷のダイアログが盤面に収まる');
    await T.shot('m25_rocket_ip13');
    await T.tapSel('#modal .cancel'); await sleep(200);
    await G(() => { const G = SF.game; G.phase = 'reward'; G.rewardT = 0; G.rewardChoices = G.rollRewards(); });
    await sleep(500);
    const rb = await T.rect('#modal .box');
    ok(rb && rb.y >= st2.y - 1 && rb.y + rb.h <= st2.y + st2.h + 1, '報酬の3択が盤面に収まる');
    await T.shot('m26_reward_ip13');
    ok(!T.errs.length, 'iPhone 13: エラーなし ' + T.errs.slice(0, 3).join(' | '));
    await T.ctx.close();
  }

  // ===== 3. ほかの端末のレイアウト =====
  const more = [
    ['Pixel 7 横', devices['Pixel 7 landscape']],
    ['iPhone SE 横', devices['iPhone SE (3rd gen) landscape']],
    ['740x360', { ...devices['Pixel 7 landscape'], viewport: { width: 740, height: 360 } }],
    ['932x430', { ...devices['iPhone 14 Pro Max landscape'], viewport: { width: 932, height: 430 } }],
  ];
  for (const [name, dev] of more) {
    const T = await open(browser, dev);
    await T.shot('m30_title_' + name.replace(/\W+/g, '_'));
    await T.tapSel('#modal .start'); await sleep(2600);
    await layout(T, name);
    await T.tapTile(25, 7); await sleep(350);
    ok(await T.ev(() => SF.menu.isOpen()), name + ': タップでメニュー');
    await T.shot('m31_menu_' + name.replace(/\W+/g, '_'));
    await T.tapTile(2, 3); await sleep(150);
    await T.tapSel('[data-tool="build"]'); await sleep(200);
    await T.shot('m32_build_' + name.replace(/\W+/g, '_'));
    await T.tapSel('[data-cmd="cancel"]');
    await T.tapSel('#helpBtn'); await sleep(400);
    const gp = await T.rect('.gbook .gpanel'), vh = await T.ev(() => innerHeight);
    ok(gp && gp.y >= 0 && gp.y + gp.h <= vh + 1, name + ': ヘルプが画面に収まる');
    await T.tapSel('.ghead .tab[data-tab="phase"]'); await sleep(300);
    await T.shot('m33_help_' + name.replace(/\W+/g, '_'));
    await T.tapSel('.ghead .x'); await sleep(200);
    ok(!T.errs.length, name + ': エラーなし ' + T.errs.slice(0, 3).join(' | '));
    await T.ctx.close();
  }

  // ===== 4. 縦持ち =====
  for (const [name, dev] of [['iPhone 13 縦', devices['iPhone 13']], ['Pixel 7 縦', devices['Pixel 7']]]) {
    const T = await open(browser, dev);
    const vis = await T.ev(() => getComputedStyle(document.getElementById('rotate')).display !== 'none' && document.documentElement.classList.contains('portrait'));
    ok(vis, name + ': 「横向きにしてね」が出る');
    await T.shot('m40_portrait_' + name.replace(/\W+/g, '_'));
    // 横にすると消える
    await T.page.setViewportSize({ width: dev.viewport.height, height: dev.viewport.width }); await sleep(400);
    ok(await T.ev(() => getComputedStyle(document.getElementById('rotate')).display === 'none'), name + ': 横にすると消える');
    ok(!T.errs.length, name + ': エラーなし ' + T.errs.slice(0, 3).join(' | '));
    await T.ctx.close();
  }

  // ===== 5. パソコンは今までどおり =====
  {
    const T = await open(browser, { viewport: { width: 1536, height: 864 } });
    const P = T.page;
    const d = await T.ev(() => ({ cls: document.documentElement.className, tb: getComputedStyle(document.getElementById('toolbar')).display, cancel: !!document.querySelector('[data-cmd="cancel"]'), fs: getComputedStyle(document.getElementById('fsBtn') || document.body).display }));
    ok(!/mob|touch/.test(d.cls) && d.tb !== 'contents' && !d.cancel, 'パソコン: タッチのレイアウトにならない (' + JSON.stringify(d) + ')');
    await P.click('#modal .start'); await sleep(2600);
    const st = await T.rect('#stage'), tb = await T.rect('#toolbar');
    ok(st && tb && tb.y >= st.y + st.h - 1, 'パソコン: ツールバーは盤面の下');
    const c = await T.tile(25, 7);
    await P.mouse.move(c.x, c.y); await sleep(500);
    ok(await T.ev(() => document.getElementById('tip').className !== 'hidden'), 'パソコン: マウスを乗せると情報カード');
    await P.mouse.click(c.x, c.y, { button: 'right' }); await sleep(250);
    ok(await T.ev(() => SF.menu.isOpen()), 'パソコン: 右クリックでメニュー');
    const kb = await T.ev(() => document.querySelector('#ctx .rlabel .rfoot').textContent);
    ok(/ホイール/.test(kb), 'パソコン: リングの操作の説明が出る (' + kb + ')');
    await P.keyboard.press('Escape');
    const tx = await T.ev(() => document.querySelector('#sub .hint') && document.querySelector('#sub .hint').textContent);
    ok(/クリック/.test(tx || ''), 'パソコン: 文言はクリックのまま');
    await P.keyboard.press('q'); ok((await T.ev(() => SF.ui.tool)) === 'till', 'パソコン: Q で耕す');
    const t2 = await T.tile(20, 8); await P.mouse.click(t2.x, t2.y); await sleep(150);
    ok(await T.ev(() => SF.game.tile(20, 8).soil > 0), 'パソコン: クリックで耕す');
    await P.mouse.click(t2.x, t2.y, { button: 'right' }); ok((await T.ev(() => SF.ui.tool)) === null, 'パソコン: 右クリックで道具をしまう');
    await T.shot('m50_desktop');
    ok(!T.errs.length, 'パソコン: エラーなし ' + T.errs.slice(0, 3).join(' | '));
    await T.ctx.close();
  }

  await browser.close();
  console.log(fail ? `\n${fail} 件 失敗` : '\nすべて ok');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
