// 運命のサイコロ: 夜のはじめ(または朝)にサイコロを2つ振る。合計で今夜の敵の数が変わり、ぞろ目なら特典。
//   - 出目は G.seed と日から前もって決める(クリックのタイミングでは変わらない。同じシードなら同じ出目)
//   - 画面で振る間は G.diceWait = true で夜の時間を止める(game.js の G.update)。閉じたら G.nightAnnounce()
//   - ?auto=… と Node(tests/sim.js)では画面を出さずにすぐ決める。&dice=6,6 で出目を固定(デバッグ)
//   数値・表は game-config.js の CFG.dice、見た目は src/game-dice.css。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, D = C.dice;
  const X = (SF.dice = {});
  const Q = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
  const HEADLESS = typeof HTMLElement === 'undefined'; // Node の vm(tests/sim.js)
  X.instant = Q.has('auto') || HEADLESS;               // true なら画面を出さずに即決
  const parseForce = (s) => { const m = /^([1-6])\D+([1-6])$/.exec(String(s || '').trim()); return m ? [+m[1], +m[2]] : null; };
  X.force = parseForce(Q.get('dice'));                 // [a, b] … 毎晩この出目(デバッグ)
  X.setForce = (a, b) => { X.force = a ? (Array.isArray(a) ? a : [a, b]) : null; };

  // ---- 出目(シードと日から決まる別の乱数。ゲームの G.rand() の並びは変えない) ----
  function stream(day) {
    let s = ((G.seed >>> 0) ^ Math.imul(day + 0x51ed, 0x9e3779b1)) >>> 0;
    return function () {
      let t = (s = (s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  X.tierOf = (sum) => D.table.find((t) => sum >= t.min && sum <= t.max) || D.table[1];
  X.preroll = function (day) {
    const r = stream(day);
    let a = 1 + Math.floor(r() * 6), b = 1 + Math.floor(r() * 6);
    if (X.force) [a, b] = X.force;
    const doubles = a === b, sum = a + b;
    let bonus = null, seeds = null;
    if (doubles) {
      bonus = a === 6 ? D.jackpot : a === 1 ? D.pinzoro : D.bonuses[Math.floor(r() * D.bonuses.length)];
      if (bonus.seeds) seeds = bonus.all ? bonus.seeds.slice() : [bonus.seeds[Math.floor(r() * bonus.seeds.length)]];
    }
    return { day, a, b, sum, doubles, tier: X.tierOf(sum), bonus, seeds, boss: C.wave(day).includes('queen'), multApplied: false, bonusApplied: false, gains: [] };
  };

  // ---- 敵の数: ボス以外を倍率で増減(並びは元の順番から等間隔に取る。乱数は使わない) ----
  X.scaleWave = function (list, mult) {
    const others = list.filter((k) => !C.enemies[k].boss), bosses = list.filter((k) => C.enemies[k].boss);
    const n = others.length, m = n ? Math.max(1, Math.round(n * mult)) : 0;
    const out = [];
    for (let i = 0; i < m; i++) out.push(others[Math.floor((i * n) / m)]);
    return out.concat(bosses);
  };
  X.applyMult = function (r) {
    if (!r || r.multApplied) return;
    const before = G.spawnQueue.filter((k) => !C.enemies[k].boss).length;
    G.spawnQueue = X.scaleWave(G.spawnQueue, r.tier.mult);
    r.before = before; r.after = G.spawnQueue.filter((k) => !C.enemies[k].boss).length;
    G.rewardMult = r.tier.reward;
    G.bossAlive = G.spawnQueue.includes('queen');
    r.multApplied = true;
  };
  // ぞろ目の特典。r.gains に「何をもらったか」の文字を入れる
  X.applyBonus = function (r) {
    if (!r || r.bonusApplied || !r.bonus) return;
    r.bonusApplied = true;
    const B = r.bonus, g = r.gains;
    if (B.money) { const m = B.money + (B.moneyPerDay || 0) * G.day; G.money += m; g.push('お金 +' + m + 'C'); }
    if (B.ap) { G.bonusAp = (G.bonusAp || 0) + B.ap; g.push('明日の AP +' + B.ap); }
    if (B.fert) { G.fert += B.fert; g.push('肥料 +' + B.fert); }
    if (B.tame) { G.tameMult = Math.max(G.tameMult || 1, B.tame); g.push('今夜の家畜化チャンス ×' + B.tame); } // 宇宙ニワトリ・ウシ(src/game-critters.js)
    if (B.water) { const w0 = G.water; G.water = Math.min(C.waterCap, G.water + B.water); g.push('浄水 +' + (G.water - w0)); }
    if (r.seeds) for (const [k, n] of r.seeds) { G.seeds[k] += n; g.push(C.crops[k].name + 'のタネ +' + n); }
    if (B.upgrade) {
      const max = C.trapLevels.length;
      const ts = G.traps().filter((b) => b.lv < max).sort((p, q) => p.lv - q.lv || C.buildings[q.type].cost - C.buildings[p.type].cost);
      if (ts.length) { const b = ts[0]; b.lv++; g.push(C.buildings[b.type].name + ' を Lv' + b.lv + ' に(ただ)'); G.emit('upgrade', { b }); r.upgraded = b; }
      else { G.money += 50; g.push('強化できるワナがないので お金 +50C'); }
    }
  };
  // 結果を反映する(夜なら敵の数も)
  X.resolve = function (r) {
    if (!r) return;
    if (G.phase === 'night' && r.day === G.day) X.applyMult(r);
    X.applyBonus(r);
    if (!r.logged) { r.logged = true; (G.diceLog = G.diceLog || []).push({ day: r.day, a: r.a, b: r.b, sum: r.sum, tier: r.tier.id, bonus: r.bonus && r.bonus.id }); }
  };
  // メモリのひとこと
  X.comment = function (r) {
    if (!r) return '';
    const t = r.tier;
    let s;
    if (r.bonus === D.jackpot) s = '6のぞろ目!!大当たりメモーー!!敵も多いけど、ごほうびも山もりメモ!';
    else if (r.bonus === D.pinzoro) s = 'ピンゾロ…!なんか地味メモ…。でも敵はいちばん少ないから、じつは当たりメモ?なぐさめにタネをあげるメモ。';
    else if (r.doubles) s = 'ぞろ目メモ!!特典「' + r.bonus.name + '」をゲットメモ!';
    else if (t.id === 'few') s = '出目が小さいメモ。今夜の敵は少なめ、ラッキーメモ!';
    else if (t.id === 'many') s = '出目が大きいメモ!敵が多いけど、倒せば賞金も ×' + t.reward + ' メモ。気合いメモ!';
    else s = 'ふつうの夜メモ。いつもどおり守るメモ。';
    if (r.boss) s += ' …ただし女王イナゴはサイコロに関係なく、かならず来るメモ!';
    return s;
  };
  X.effectText = function (r) {
    const t = r.tier;
    const f = (v) => (v % 1 ? String(v) : v.toFixed(1));
    return '今夜の敵 ×' + f(t.mult) + (r.multApplied ? `(${r.before}→${r.after}匹)` : '') + (t.reward !== 1 ? ' ・ 撃破の賞金 ×' + t.reward : '') + (r.boss ? ' + 女王イナゴ' : '');
  };
  // 夕方のまとめカード(game-help.js)の1行
  X.cardRow = function (row) {
    const r = G.dice; if (!r || r.day !== G.day || !r.multApplied) return '';
    const cls = r.tier.id === 'many' ? 'warn' : r.tier.id === 'few' ? 'good' : '';
    return row(X.iconHtml ? X.iconHtml(r.a, 0) : '', `サイコロ ${r.a}+${r.b}=<b>${r.sum}</b> ${r.tier.label} … ${X.effectText(r)}` + (r.doubles ? ` / <b>ぞろ目</b>: ${r.gains.join('・')}` : ''), r.doubles ? 'gold' : cls);
  };

  // ---- ゲームから呼ばれる ----
  X.onNight = function () {
    if (!D.enabled) return;
    let r = G.dice;
    if (D.when === 'day' && r && r.day === G.day) { // 朝に振った分を今夜に使う
      if (ui.isOpen()) ui.close(true);
      X.resolve(r);
      return;
    }
    r = G.dice = X.preroll(G.day);
    if (X.instant) { X.resolve(r); if (r.doubles || r.boss) G.guide.queue.push(X.comment(r)); return; }
    G.diceWait = true;
    ui.open(r, 'night');
  };
  X.onMorning = function () {
    if (!D.enabled || D.when !== 'day' || G.phase !== 'day') return;
    const r = (G.dice = X.preroll(G.day));
    if (X.instant) { X.resolve(r); return; }
    ui.open(r, 'day');
  };
  // 画面を閉じた時
  X.finish = function (r) {
    X.resolve(r);
    if (G.diceWait) { G.diceWait = false; if (G.phase === 'night') G.nightAnnounce(); }
    if (r.doubles || r.boss) G.guide.queue.push(X.comment(r));
    G.emit('diceDone', { ui: true, r });
  };
  G.on((type) => { if (type === 'newRun' || type === 'over') { if (ui.isOpen()) ui.close(false); G.dice = null; } });

  // =====================================================================
  // 画面(ブラウザだけ)
  // =====================================================================
  // openWith(r, mode, hooks): 同じサイコロの画面をほかの用途に使う(品種合成 src/game-fusion.js)。r に a・b(出目)があればよい。
  //   hooks = { title, sub(r), table(r), intro(r), reveal(r) → { stamp, col, cls, effect, say, mood, sfx, art }, zoro(r) → { text, card, say, jack, pin }, finish(r) }
  const ui = { isOpen: () => false, open: () => {}, close: () => {}, openWith: () => {}, mode: () => null };
  X.ui = ui;
  if (HEADLESS) return;

  const sfx = (n, o) => G.sfx(n, o);
  const $ = (id) => document.getElementById(id);
  let root = null, els = {}, st = null, raf = 0, last = 0;

  // ---- サイコロの絵(24x26 のドット絵をキャンバスに描いて、CSS で大きくする) ----
  const PAL = [
    { face: '#fff4dc', hi: '#ffffff', side: '#d9b98a', dark: '#a8845a', line: '#3a2240', pip: '#3a2240', one: '#e8304a' },
    { face: '#dff8ff', hi: '#ffffff', side: '#8cc8e0', dark: '#5a90b0', line: '#162a50', pip: '#162a50', one: '#ff5a2a' },
  ];
  const PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };
  function drawDie(cv, face, pal, sideEdge) {
    const g = cv.getContext('2d'), W = 24, H = 26;
    g.clearRect(0, 0, W, H);
    const P = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    // 側面(奥行き)。sideEdge で見える側を変えて転がっている感じに
    const so = sideEdge || 0; // 0=下, 1=右下
    P(pal.line, 2, 3 + so, 21, 22); P(pal.line, 1, 4 + so, 23, 20);
    P(pal.dark, 2, 5 + so, 21, 19); P(pal.side, 3, 4 + so, 19, 20);
    // 上の面
    P(pal.line, 2, 0, 20, 22); P(pal.line, 1, 1, 22, 20); P(pal.line, 0, 2, 24, 18);
    P(pal.face, 2, 1, 20, 20); P(pal.face, 1, 2, 22, 18);
    P(pal.hi, 3, 2, 14, 1); P(pal.hi, 2, 3, 1, 9); // つや
    P(pal.side, 2, 19, 20, 1); P(pal.side, 21, 3, 1, 16);
    // 目(3x3 の格子、1 は大きくて赤い)
    if (face === 1) {
      P(pal.one, 9, 7, 6, 8); P(pal.one, 8, 8, 8, 6); P('#ffffffb0', 10, 8, 2, 2);
    } else {
      for (const [gx, gy] of PIPS[face]) { const x = 4 + gx * 6, y = 3 + gy * 6; P(pal.pip, x + 1, y, 3, 5); P(pal.pip, x, y + 1, 5, 3); P('#ffffff70', x + 1, y + 1, 1, 1); }
    }
  }

  // 小さなサイコロの絵(夕方のまとめカード用)
  X.iconHtml = function (face, i) {
    try { const c = document.createElement('canvas'); c.width = 24; c.height = 26; drawDie(c, face, PAL[i || 0], 0); return `<i class="ic dcIc" style="background-image:url(${c.toDataURL()})"></i>`; } catch (e) { return ''; }
  };
  function build() {
    root = document.createElement('div');
    root.id = 'dice'; root.className = 'dice hidden';
    root.innerHTML =
      '<div class="dz-rays"></div><div class="dz-flash"></div>' +
      '<div class="dz-panel">' +
      '  <div class="dz-title"><span class="dz-badge">運命のサイコロ</span><small class="dz-sub"></small></div>' +
      '  <div class="dz-table"><div class="dz-felt"></div>' +
      '    <div class="dz-die" data-i="0"><i class="dz-shadow"></i><canvas width="24" height="26"></canvas></div>' +
      '    <div class="dz-die" data-i="1"><i class="dz-shadow"></i><canvas width="24" height="26"></canvas></div>' +
      '    <div class="dz-sum"></div><div class="dz-stamp"></div><div class="dz-zoro">ぞろ目!!</div><div class="dz-art"></div>' +
      '  </div>' +
      '  <div class="dz-effect"></div>' +
      '  <div class="dz-bonus"></div>' +
      '  <div class="dz-talk"><span class="dz-face"></span><div><b>メモリ</b><span class="dz-text"></span></div></div>' +
      '  <div class="dz-prompt"></div>' +
      '</div><div class="dz-confetti"></div>';
    ($('stage') || document.body).appendChild(root);
    const q = (s) => root.querySelector(s);
    els = { sub: q('.dz-sub'), table: q('.dz-table'), dice: [...root.querySelectorAll('.dz-die')], sum: q('.dz-sum'), stamp: q('.dz-stamp'), zoro: q('.dz-zoro'),
      effect: q('.dz-effect'), bonus: q('.dz-bonus'), art: q('.dz-art'), text: q('.dz-text'), face: q('.dz-face'), prompt: q('.dz-prompt'), confetti: q('.dz-confetti') };
    els.cv = els.dice.map((d) => d.querySelector('canvas'));
    root.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); act(); });
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    window.addEventListener('keydown', (e) => {
      if (!st || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault(); e.stopImmediatePropagation(); act();
    }, true);
  }
  function say(text, mood) {
    els.text.textContent = text;
    els.face.innerHTML = SF.menu ? SF.menu.sprite(mood === 'happy' ? 'guide.happy' : mood === 'alarm' ? 'guide.alarm' : 'guide.talk', 'big') : '';
  }
  const tutOn = () => !!(SF.tut && SF.tut.active) && !(st && st.hooks);

  ui.isOpen = () => !!st;
  ui.mode = () => (st ? st.mode : null);
  ui.openWith = function (r, mode, hooks) { ui.open(r, mode, hooks); };
  ui.open = function (r, mode, hooks) {
    if (!root) build();
    st = { r, mode, hooks: hooks || null, phase: 'wait', t: 0, waitT: hooks ? 0.15 : mode === 'night' ? D.showAfter : 2.1, drum: 0, flick: 0, dice: [0, 1].map((i) => ({ x: 0.5, z: 0, vx: 0, vz: 0, rot: 0, vr: 0, face: 1 + i, settled: false, bounces: 0, delay: 0, side: 0 })) };
    root.className = 'dice hidden';
    root.classList.toggle('fuse', !!hooks);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  ui.close = function (finish) {
    if (!st) return;
    const r = st.r, hk = st.hooks; st = null;
    root.className = 'dice out' + (hk ? ' fuse' : '');
    setTimeout(() => { if (!st && root) root.className = 'dice hidden'; }, 300);
    if (finish) { if (hk) hk.finish(r); else X.finish(r); }
  };

  function show() {
    const r = st.r, hk = st.hooks;
    st.phase = 'spin'; st.t = 0;
    root.className = 'dice in spin' + (r.boss ? ' boss' : '') + (hk ? ' fuse' : '');
    root.querySelector('.dz-badge').textContent = hk ? hk.title : '運命のサイコロ';
    els.art.innerHTML = '';
    if (hk) {
      els.sub.textContent = hk.sub(r); els.sum.textContent = ''; els.stamp.textContent = ''; els.effect.innerHTML = hk.table(r);
      els.bonus.innerHTML = ''; els.confetti.innerHTML = ''; els.dice.forEach((e) => e.classList.remove('land'));
      els.prompt.textContent = 'クリック / スペースで 投げる!';
      say(hk.intro(r), 'talk'); sfx('ui_open');
      st.dice.forEach((d, i) => { d.x = 0.38 + i * 0.24; d.z = 0.12; d.rot = i * 40; d.vr = 900 + i * 200; });
      return;
    }
    els.sub.textContent = r.day + '日目の' + (st.mode === 'night' ? '夜' : '朝') + (r.boss ? ' ・ ボスの夜' : '');
    els.sum.textContent = ''; els.stamp.textContent = ''; els.effect.innerHTML = '<span class="dz-tbl">' + D.table.map((t) => `<em style="--c:${t.col}">${t.min}〜${t.max} ${t.label.replace('!', '')} ×${t.mult}</em>`).join('') + '</span>';
    els.bonus.innerHTML = ''; els.confetti.innerHTML = '';
    els.dice.forEach((e) => e.classList.remove('land'));
    els.prompt.textContent = tutOn() ? 'チュートリアル中は自動で投げるメモ…' : 'クリック / スペースで 投げる!';
    say(tutOn() ? '夜のはじめに【運命のサイコロ】!合計で今夜の敵の数が変わって、ぞろ目なら特典メモ。次の夜からは自分でクリックして投げるメモ!'
      : r.boss ? '運命のサイコロメモ!今夜はボスの夜…女王イナゴはかならず来るけど、ほかの敵の数はサイコロしだいメモ!'
        : '運命のサイコロの時間メモ!合計が小さいと敵が少なく、大きいと多い(でも賞金アップ)。ぞろ目なら特典メモ!', r.boss ? 'alarm' : 'talk');
    sfx('ui_open');
    st.dice.forEach((d, i) => { d.x = 0.38 + i * 0.24; d.z = 0.12; d.rot = i * 40; d.vr = 900 + i * 200; });
  }
  function throwDice() {
    st.phase = 'throw'; st.t = 0;
    root.className = root.className.replace(' spin', '') + ' throw';
    els.prompt.textContent = '';
    say('それーっ!', 'talk');
    sfx('ui_select');
    const tx = [0.36, 0.64];
    st.dice.forEach((d, i) => {
      d.x = 0.2 + i * 0.05; d.tx = tx[i]; d.z = 0.25; d.vz = 1.5 + i * 0.35; d.vx = (tx[i] - d.x) * (1.25 - i * 0.2); d.vr = 1100 + i * 260; d.delay = i * 0.16; d.settled = false; d.bounces = 0;
    });
  }
  function reveal() {
    const r = st.r;
    if (st.hooks) {
      const o = st.hooks.reveal(r);
      st.phase = 'reveal'; st.t = 0;
      root.classList.add('reveal', 'tier-' + (o.cls || 'normal'));
      els.sum.innerHTML = `<small>${r.a} + ${r.b} =</small>${r.sum}`;
      els.stamp.textContent = o.stamp; els.stamp.style.setProperty('--c', o.col);
      els.effect.innerHTML = o.effect;
      els.art.innerHTML = o.art || '';
      sfx(o.sfx || 'upgrade');
      if (!r.doubles) { say(o.say, o.mood); done(); } else say('……あっ!?', 'alarm');
      return;
    }
    X.resolve(r);
    st.phase = 'reveal'; st.t = 0;
    const t = r.tier;
    root.classList.add('reveal', 'tier-' + t.id);
    els.sum.innerHTML = `<small>${r.a} + ${r.b} =</small>${r.sum}`;
    els.stamp.textContent = t.label; els.stamp.style.setProperty('--c', t.col);
    els.effect.innerHTML = `<b style="color:${t.col}">${X.effectText(r)}</b>`;
    sfx(t.id === 'many' ? 'memori_alarm' : t.id === 'few' ? 'coin' : 'upgrade');
    if (!r.doubles) { say(X.comment(r), t.id === 'many' ? 'alarm' : 'happy'); done(); }
    else say('……あっ!?', 'alarm');
  }
  function zoro() {
    const r = st.r;
    st.phase = 'zoro'; st.t = 0;
    if (st.hooks) {
      const o = st.hooks.zoro(r);
      root.classList.add('zorome'); if (o.jack) root.classList.add('jackpot'); if (o.pin) root.classList.add('pinzoro');
      els.zoro.textContent = o.text; els.bonus.innerHTML = o.card;
      say(o.say, o.pin ? 'talk' : 'happy');
      if (o.pin) { sfx('ui_deny'); setTimeout(() => sfx('reward_pick', { pitch: 0.8, volume: 0.6 }), 350); }
      else { sfx(o.jack ? 'season_clear' : 'reward_pick'); confetti(o.jack ? 70 : 40); if (o.jack) sfx('coin'); }
      done();
      return;
    }
    const jack = r.bonus === D.jackpot, pin = r.bonus === D.pinzoro;
    root.classList.add('zorome'); if (jack) root.classList.add('jackpot'); if (pin) root.classList.add('pinzoro');
    els.zoro.textContent = jack ? '大当たり!!' : pin ? 'ピンゾロ…' : 'ぞろ目!!';
    els.bonus.innerHTML = `<div class="dz-card"><div><small>${jack ? 'ジャックポット' : pin ? 'なぐさめ' : 'ぞろ目 特典'}</small><b>${r.bonus.name}</b></div><span>${r.gains.join(' ・ ')}</span></div>`;
    say(X.comment(r), pin ? 'talk' : 'happy');
    if (pin) { sfx('ui_deny'); setTimeout(() => sfx('reward_pick', { pitch: 0.8, volume: 0.6 }), 350); }
    else { sfx(jack ? 'season_clear' : 'reward_pick'); confetti(jack ? 70 : 40); if (jack) sfx('coin'); }
    done();
  }
  function done() {
    st.closeT = tutOn() ? 3.2 : D.autoClose + (st.r.doubles ? 2 : 0);
    st.canClose = 0.5;
    els.prompt.textContent = (st.mode === 'night' && !st.hooks ? 'クリックで 夜へ ▶' : 'クリックで とじる ▶');
  }
  function confetti(n) {
    const cols = ['#ffd27a', '#ff7a9a', '#80f0ff', '#8affa0', '#c890ff', '#ffffff'];
    let h = '';
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 100, d = Math.random() * 0.8, du = 1.6 + Math.random() * 1.4, c = cols[i % cols.length], rot = Math.round(Math.random() * 720 - 360), dx = Math.round(Math.random() * 30 - 15);
      h += `<i style="left:${x}%;--d:${d}s;--du:${du}s;--c:${c};--rot:${rot}deg;--dx:${dx}cqw"></i>`;
    }
    els.confetti.innerHTML = h;
  }
  function act() {
    if (!st) return;
    if (st.phase === 'wait') { st.waitT = 0; return; }
    if (st.phase === 'spin') { if (!tutOn()) throwDice(); return; }
    if (st.phase === 'throw') return;
    if ((st.phase === 'reveal' || st.phase === 'zoro') && st.closeT != null && st.canClose <= 0) ui.close(true);
  }

  // ---- 毎フレーム(サイコロが出ている間だけ) ----
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!st) return;
    try { tick(dt); } catch (e) { (SF.errors || []).push(String(e && e.stack || e)); console.error(e); ui.close(true); return; }
    raf = requestAnimationFrame(loop);
  }
  function tick(dt) {
    if (G.paused && st.phase !== 'throw' && !st.hooks) return; // 説明画面を開いている間は待つ(合成は品種改良パネルの上なので止めない)
    st.t += dt;
    if (st.phase === 'wait') { if ((st.waitT -= dt) <= 0) show(); return; }
    const r = st.r;
    if (st.phase === 'spin') {
      // 手の中でガラガラ: 目がちらつく・小さくゆれる・ドラムロール
      if ((st.flick -= dt) <= 0) { st.flick = 0.06; for (const d of st.dice) { d.face = 1 + Math.floor(Math.random() * 6); d.side = Math.random() < 0.5 ? 0 : 1; } }
      if ((st.drum -= dt) <= 0) { st.drum = 0.085; sfx('ui_hover', { volume: 0.22, pitch: 0.85 + Math.random() * 0.3 }); }
      st.dice.forEach((d, i) => { d.rot += d.vr * dt; d.z = 0.1 + Math.abs(Math.sin(st.t * 9 + i * 1.7)) * 0.07; });
      if (tutOn() && st.t >= D.tutorialAutoThrow) throwDice();
    } else if (st.phase === 'throw') {
      let all = true;
      st.dice.forEach((d, i) => {
        if (d.settled) return;
        if (d.delay > 0) { d.delay -= dt; all = false; d.rot += d.vr * dt; return; }
        all = false;
        d.vz -= 6.5 * dt; d.z += d.vz * dt; d.x += d.vx * dt; d.rot += d.vr * dt;
        if ((st.flick -= dt) <= 0) { st.flick = 0.05; for (const q of st.dice) if (!q.settled) { q.face = 1 + Math.floor(Math.random() * 6); q.side = q.side ? 0 : 1; } }
        if (d.z <= 0) {
          d.z = 0; d.bounces++;
          d.vz = -d.vz * 0.42; d.vx *= 0.55; d.vr *= 0.5;
          sfx('ui_click', { volume: Math.max(0.25, 0.9 - d.bounces * 0.2), pitch: 0.7 + i * 0.12 });
          if (d.vz < 0.35 || d.bounces >= 4) {
            d.settled = true; d.vz = 0; d.z = 0; d.face = i ? r.b : r.a; d.side = 0; d.rot = 0; d.landT = 0;
            sfx('ui_select', { pitch: 1 + i * 0.15 });
            els.dice[i].classList.add('land');
          }
        }
      });
      if (all && st.dice.every((d) => d.settled)) { st.settleT = (st.settleT || 0) + dt; if (st.settleT > 0.35) reveal(); }
    } else if (st.phase === 'reveal' || st.phase === 'zoro') {
      if (st.phase === 'reveal' && r.doubles && st.t > 0.9) zoro();
      if (st.canClose != null) st.canClose -= dt;
      if (st.closeT != null && (st.closeT -= dt) <= 0) { ui.close(true); return; }
    }
    draw();
  }
  function draw() {
    const w = els.table.clientWidth || 600, h = els.table.clientHeight || 200;
    const size = els.dice[0].offsetWidth || 80, floor = h * 0.9;
    st.dice.forEach((d, i) => {
      drawDie(els.cv[i], d.face, PAL[i], d.side);
      const x = d.x * w - size / 2, y = floor - size - d.z * h * 1.3;
      const rot = d.settled ? 0 : Math.round(d.rot / 15) * 15 % 360; // 15度ずつ(ドット絵っぽく)
      const el = els.dice[i];
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.setProperty('--rot', rot + 'deg');
      el.style.setProperty('--sh', (1 - Math.min(0.7, d.z * 1.5)).toFixed(2));
      el.style.setProperty('--shy', (d.z * h * 1.3).toFixed(1) + 'px');
      el.style.visibility = st.phase === 'wait' ? 'hidden' : 'visible';
    });
  }
})();
