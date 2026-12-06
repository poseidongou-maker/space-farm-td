(async () => {
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (txt, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.includes(txt));
  const cv = document.getElementById('cv');
  const clickTile = (x, y) => { const r = cv.getBoundingClientRect(), s = r.width / 480; const o = { clientX: r.left + (x * 16 + 8) * s, clientY: r.top + (24 + y * 16 + 8) * s, bubbles: true }; cv.dispatchEvent(new MouseEvent('mousemove', o)); cv.dispatchEvent(new MouseEvent('click', o)); };
  document.querySelector('#modal .start').click(); await sl(200);
  btn('建設').click(); await sl(100); btn('ソーラー発電所', document.getElementById('sub')).click(); await sl(100); clickTile(22, 5); await sl(300);
  btn('水ろ過装置', document.getElementById('sub')).click(); await sl(100); clickTile(21, 6); await sl(300);
  btn('ジョウロ砲', document.getElementById('sub')).click(); await sl(100); clickTile(14, 6); await sl(200); // 道の上 → エラー
  window.__toast1 = SF.game.toastMsg;
  btn('タネまき').click(); await sl(100); clickTile(23, 4); await sl(200); clickTile(24, 4); await sl(200);
  btn('耕す').click(); await sl(100); clickTile(23, 6); await sl(200);
  window.__state1 = JSON.stringify({ money: SF.game.money, ap: SF.game.ap, crops: SF.game.crops().length });
  btn('夜にする').click(); await sl(200); btn('16倍').click();
})();
