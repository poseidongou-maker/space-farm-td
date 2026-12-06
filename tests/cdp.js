// Chrome を CDP で操作: ページを開き、待って、スクリーンショットとエラーを取る
// 使い方: node cdp.js <url> <out.png> <waitMs> [js-to-eval-before-wait]
const { spawn } = require('child_process');
const fs = require('fs');
const [url, out, wait, pre] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const ch = spawn(process.env.CHROME || '/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + port, '--window-size=1280,800', '--user-data-dir=' + require('os').tmpdir() + '/sfprof' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let targets;
  for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch (e) {} await sleep(200); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = {}; const logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails).slice(0, 500));
    if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) logs.push('CONSOLE ' + d.params.args.map((a) => a.value || a.description).join(' ')); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(800);
  if (pre) { const r = await send('Runtime.evaluate', { expression: pre, awaitPromise: true }); if (r.result.exceptionDetails) logs.push('PRE ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); }
  await sleep(+wait || 1000);
  const st = await send('Runtime.evaluate', { expression: 'JSON.stringify({phase:SF.game.phase,day:SF.game.day,hp:SF.game.houseHp,money:SF.game.money,kills:SF.game.kills,enemies:SF.game.enemies.length,errors:SF.errors})', returnByValue: true });
  console.log(st.result.result.value);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log(logs.join('\n') || 'no console errors');
  ws.close(); ch.kill();
  process.exit(0);
})();
