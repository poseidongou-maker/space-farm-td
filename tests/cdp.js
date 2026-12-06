// Chrome を CDP で操作: ページを開き、待って、スクリーンショットとエラーを取る
// 使い方: node cdp.js <url> <out.png> <waitMs> [js-to-eval-before-wait]
// js が配列(または JSON 文字列の配列)を返したら、マウス/キー操作として順に実行する:
//   { t: 'move' | 'click' | 'right', x, y }  画面座標(CSS px)。tile: [tx, ty] を渡すとマスの中心
//   { t: 'key', key: 'Escape' }   { t: 'wait', ms }   { t: 'eval', js }   { t: 'shot', out }(途中のスクリーンショット)
const { spawn } = require('child_process');
const fs = require('fs');
const [url, out, wait, pre] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const ch = spawn(process.env.CHROME || '/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + port, '--window-size=1280,800', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + require('os').tmpdir() + '/sfprof' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let targets;
  for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch (e) {} await sleep(200); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = {}; const logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails).slice(0, 500));
    if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) logs.push('CONSOLE ' + d.params.args.map((a) => a.value || a.description).join(' '));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') logs.push('LOG ' + d.params.entry.text + ' ' + (d.params.entry.url || '')); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (js) => { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) logs.push('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result && r.result.result.value; };
  const shot = async (file) => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(s.result.data, 'base64')); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(800);
  if (pre) {
    let acts = await evalJs(pre);
    if (typeof acts === 'string') { try { acts = JSON.parse(acts); } catch (e) { acts = null; } }
    if (Array.isArray(acts)) for (const a of acts) {
      let { x, y } = a;
      if (a.tile) { const p = await evalJs(`JSON.stringify(SF.ui.tileClient(${a.tile[0]}, ${a.tile[1]}))`); ({ x, y } = JSON.parse(p)); }
      if (a.sel) { const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(a.sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`); if (!p) { logs.push('SEL not found ' + a.sel); continue; } ({ x, y } = JSON.parse(p)); }
      if (a.t === 'move') await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      if (a.t === 'click' || a.t === 'right') {
        const button = a.t === 'right' ? 'right' : 'left', buttons = a.t === 'right' ? 2 : 1;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1 });
      }
      if (a.t === 'key') { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: a.key, code: a.code || a.key, windowsVirtualKeyCode: a.vk || 0 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: a.key, code: a.code || a.key }); }
      if (a.t === 'eval') await evalJs(a.js);
      if (a.t === 'shot') await shot(a.out);
      await sleep(a.ms || (a.t === 'wait' ? 500 : 120));
    }
  }
  await sleep(+wait || 1000);
  const st = await evalJs('JSON.stringify({phase:SF.game.phase,day:SF.game.day,hp:SF.game.houseHp,money:SF.game.money,kills:SF.game.kills,enemies:SF.game.enemies.length,errors:SF.errors})');
  console.log(st);
  await shot(out);
  console.log(logs.join('\n') || 'no console errors');
  ws.close(); ch.kill();
  process.exit(0);
})();
