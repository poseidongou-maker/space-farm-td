// 品種合成: ちがうタネ2種類を合わせて、新しい品種(かけあわせ)を生む。成功するかはサイコロ2つの合計しだい(運命のサイコロと同じ画面)。
//   - レシピ・費用・目標の合計は CFG.fusion.recipes、生まれる作物は CFG.crops の hybrid(と、ぞろ目の「黄金の〜」 <id>_g)
//   - 合計が target 以上で成功。ぞろ目(2-2〜5-5)は必ず成功 + 特典(タネ +bonusSeeds か 黄金の品種)、6-6 は両方、1-1 はずっこけ失敗(タネは全部戻る)
//   - 出目は G.seed と「何回目の合成か」から前もって決める(クリックのタイミングでは変わらない)。&fuse=6,6(なければ &dice=…)で固定
//   - 画面は品種改良パネル(src/game-breed.js)の【品種合成】タブ。HUD の【合成】ボタン / J キーでも開く。AP 0・昼だけ
//   - 見つけたかけあわせは G.found(図鑑)。ランごとにリセット
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, FC = C.fusion;
  if (!FC) return;
  const F = (SF.fusion = {});
  const Q = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
  const HEADLESS = typeof HTMLElement === 'undefined';
  F.instant = Q.has('auto') || HEADLESS; // 画面を出さずにすぐ決める(Node のテスト・?auto)
  const parseForce = (s) => { const m = /^([1-6])\D+([1-6])$/.exec(String(s || '').trim()); return m ? [+m[1], +m[2]] : null; };
  F.force = parseForce(Q.get('fuse'));
  F.setForce = (a, b) => { F.force = a ? (Array.isArray(a) ? a : [a, b]) : null; };
  const forced = () => F.force || (SF.dice && SF.dice.force) || null;
  const sfx = (n, o) => G.sfx(n, o);

  // =====================================================================
  // レシピと確率
  // =====================================================================
  F.bases = () => Object.keys(C.crops).filter((k) => !C.crops[k].hybrid && !C.crops[k].gold); // 親にできるのは元の4種類
  F.recipe = function (a, b) {
    if (!a || !b || a === b) return null;
    return FC.recipes.find((r) => { const p = C.crops[r.id].parents; return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); }) || null;
  };
  F.recipeOf = (id) => FC.recipes.find((r) => r.id === id) || null;
  F.use = (r, k) => r.use[C.crops[r.id].parents.indexOf(k)] || 0; // 親 k のタネを何個使うか
  // その出目で成功するか: ぞろ目は 1-1 以外は必ず成功、それ以外は合計が target 以上
  F.success = (r, a, b) => (a === b ? a !== 1 : a + b >= r.target);
  F.odds = function (r) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (F.success(r, a, b)) n++; return n / 36; };
  F.found = (id) => !!(G.found && G.found[id]);

  // ---- 状態(ランごと) ----
  function reset() { G.found = {}; G.fuseN = 0; G.duds = 0; G.fuseLog = []; G.fuseLast = null; }
  G.on((type) => { if (type === 'newRun') { reset(); F.sel = null; F.flash = null; } });
  if (!G.found) reset();

  F.check = function (a, b) {
    if (G.phase !== 'day') return '品種合成は昼だけだメモ。';
    if (!a || !b) return 'タネを2つ選ぶメモ。';
    if (a === b) return 'ちがうタネを2つ選ぶメモ。';
    const r = F.recipe(a, b); if (!r) return 'その組み合わせは合成できないメモ。';
    for (const k of [a, b]) { const n = F.use(r, k); if ((G.seeds[k] | 0) < n) return C.crops[k].name + 'のタネが足りないメモ(' + n + '個いる)。'; }
    if (G.money < r.money) return 'お金が足りないメモ(' + r.money + 'C いる)。';
    if (F.ui.isOpen()) return 'サイコロを振っているところメモ。';
    return null;
  };

  // 出目(シードと合成の回数から。ゲームの G.rand() の並びは変えない)
  function stream(n) {
    let s = ((G.seed >>> 0) ^ Math.imul(n + 0x2f1a, 0x85ebca6b) ^ 0x5eed) >>> 0;
    return function () {
      let t = (s = (s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  F.preroll = function (n) {
    const r = stream(n);
    let a = 1 + Math.floor(r() * 6), b = 1 + Math.floor(r() * 6);
    const k = r(); // ぞろ目の特典(タネ か 黄金)
    const f = forced(); if (f) [a, b] = f;
    const doubles = a === b;
    const bonus = !doubles ? null : a === 6 ? 'jackpot' : a === 1 ? 'pinzoro' : k < 0.5 ? 'seeds' : 'gold';
    return { n, a, b, sum: a + b, doubles, bonus };
  };

  // 合成する: タネとお金を払って、サイコロを振る(画面ではクリックで投げる。結果は先に決まっている)
  F.start = function (a, b) {
    const err = F.check(a, b); if (err) { G.toast(err, 'err'); return null; }
    const rc = F.recipe(a, b), roll = F.preroll(G.fuseN || 0);
    G.fuseN = (G.fuseN || 0) + 1;
    const paid = {}; for (const k of [a, b]) { paid[k] = F.use(rc, k); G.seeds[k] -= paid[k]; }
    G.money -= rc.money;
    const res = Object.assign(roll, { id: rc.id, recipe: rc, pa: a, pb: b, paid, money: rc.money, target: rc.target, success: F.success(rc, roll.a, roll.b), resolved: false, gains: [] });
    G.fuseLast = res;
    sfx('ui_select');
    if (F.instant) F.resolve(res);
    else F.ui.open(res);
    return res;
  };
  // 結果を反映する(画面では出目が見えた時)
  F.resolve = function (res) {
    if (!res || res.resolved) return res;
    res.resolved = true;
    const rc = res.recipe, g = res.gains;
    if (res.success) {
      const gold = res.bonus === 'gold' || res.bonus === 'jackpot', extra = res.bonus === 'seeds' || res.bonus === 'jackpot';
      const id = gold ? rc.id + '_g' : rc.id, n = FC.yield + (extra ? FC.bonusSeeds : 0);
      res.first = !F.found(rc.id) || (gold && !F.found(id));
      res.out = id; res.outN = n; res.gold = gold;
      G.seeds[id] = (G.seeds[id] | 0) + n;
      for (const k of gold ? [rc.id, id] : [rc.id]) { const f = G.found[k] || (G.found[k] = { n: 0, day: G.day }); if (k === id) f.n++; }
      g.push(C.crops[id].name + 'のタネ +' + n);
      sfx(res.bonus === 'jackpot' ? 'season_clear' : 'reward_pick');
    } else {
      const back = {};
      for (const k of [res.pa, res.pb]) { back[k] = res.bonus === 'pinzoro' ? res.paid[k] : Math.floor(res.paid[k] * FC.failBack); G.seeds[k] += back[k]; if (back[k]) g.push(C.crops[k].name + 'のタネが ' + back[k] + '個もどった'); }
      res.back = back;
      if (res.bonus !== 'pinzoro') {
        G.duds = (G.duds | 0) + 1; g.push('しなびたタネ +1');
        if (G.duds % FC.dudsPerFert === 0) { G.fert++; res.fert = 1; g.push('しなびたタネ' + FC.dudsPerFert + 'つが肥料 +1 になった'); }
      }
      sfx('ui_deny');
    }
    (G.fuseLog = G.fuseLog || []).push({ day: G.day, id: rc.id, a: res.a, b: res.b, success: res.success, bonus: res.bonus, out: res.out || null });
    F.flash = res.success ? res.out : null;
    G.emit('fuse', { res });
    if (F.instant || !(SF.breed && SF.breed.isOpen && SF.breed.isOpen())) G.say(F.comment(res), res.success ? 'cheer' : null);
    return res;
  };
  F.comment = function (res) {
    const nm = C.crops[res.out || res.id].name;
    if (res.bonus === 'jackpot') return '6のぞろ目!!大当たりメモーー!!「' + nm + '」のタネが' + res.outN + 'つも!キラキラだメモ!';
    if (res.bonus === 'pinzoro') return 'ピンゾロ…タネ同士がケンカして、ぷいっとそっぽを向いたメモ。でもタネは全部もどってきたメモ。';
    if (res.success && res.bonus === 'gold') return 'ぞろ目メモ!!なんと「' + nm + '」!売値 ×' + FC.goldMult + 'のレアものメモ!';
    if (res.success && res.bonus === 'seeds') return 'ぞろ目メモ!!「' + nm + '」のタネがおまけで +' + FC.bonusSeeds + '!';
    if (res.success) return (res.first ? '新しい品種「' + nm + '」が生まれたメモ!!図鑑にのったメモ!' : '「' + nm + '」のタネができたメモ!') + 'タネまきのメニューから まけるメモ。';
    return 'ぽふっ…しなびたタネができたメモ…。合計' + res.sum + 'で、' + res.target + 'に届かなかったメモ。' + (res.fert ? 'しなびたタネがたまって肥料になったメモ!' : 'しなびたタネは' + FC.dudsPerFert + 'つで肥料1になるメモ。');
  };

  // =====================================================================
  // 画面(品種改良パネルの【品種合成】タブ)
  // =====================================================================
  F.ui = { isOpen: () => !!(SF.dice && SF.dice.ui && SF.dice.ui.isOpen() && SF.dice.ui.mode && SF.dice.ui.mode() === 'fuse'), open: () => {} };
  if (HEADLESS || typeof document === 'undefined') return;
  const MN = SF.menu, BR = () => SF.breed;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const spr = (k, cls) => MN.sprite(k, cls || 'fspr');
  const pct = (v) => Math.round(v * 100) + '%';

  F.sel = null; // [a, b]
  function defaults() {
    const bs = F.bases(), have = bs.filter((k) => G.seeds[k] > 0);
    const a = have[0] || bs[0], b = have.find((k) => k !== a) || bs.find((k) => k !== a);
    F.sel = [a, b];
  }
  // 図鑑の札の数(まだ見つけていなくて、今つくれるレシピ)
  F.badge = function () {
    if (G.phase !== 'day') return '';
    const n = FC.recipes.filter((r) => !F.found(r.id) && C.crops[r.id].parents.every((k) => (G.seeds[k] | 0) >= F.use(r, k)) && G.money >= r.money).length;
    return n ? `<b class="fdot">${n}</b>` : '';
  };
  function seedBtn(k, i) {
    const on = F.sel.indexOf(k), n = G.seeds[k] | 0;
    return `<button class="fseed ${on === 0 ? 'ona' : on === 1 ? 'onb' : ''} ${n ? '' : 'zero'}" data-fk="${k}">${spr(k)}<span><b>${esc(C.crops[k].name)}</b><small>×${n}</small></span>` +
      (on >= 0 ? `<em>${on ? 'B' : 'A'}</em>` : '') + `<kbd>${i + 1}</kbd></button>`;
  }
  function slot(k, which) {
    return `<div class="fslot ${which}">${k ? spr(k, 'fspr big') + `<b>${esc(C.crops[k].name)}</b><small>×${G.seeds[k] | 0}</small>` : '<i class="fq">?</i><small>タネを選ぶ</small>'}</div>`;
  }
  F.html = function () {
    if (!F.sel) defaults();
    const [a, b] = F.sel, rc = F.recipe(a, b), err = F.check(a, b);
    let res = '';
    if (rc) {
      const id = rc.id, d = C.crops[id], known = F.found(id), od = F.odds(rc);
      const uses = C.crops[id].parents.map((k) => `${spr(k, 'fspr sm')}${esc(C.crops[k].name)}×${F.use(rc, k)}`).join(' + ') + ` + ${MN.icon('money')}${rc.money}C`;
      res = `<div class="fout ${known ? 'known' : 'unk'} ${F.flash === id || F.flash === id + '_g' ? 'flash' : ''}"><div class="fpic">${spr(id, 'fspr huge')}${known ? '' : '<i class="fq">?</i>'}</div>` +
        `<div class="finfo"><div class="fname">${known ? esc(d.name) : '？？？'}<small>${known ? '' : 'はじめての組み合わせ'}</small></div>` +
        `<div class="fstat">${known ? `${d.days}日・売値 <b>${d.price}C</b>・${C.soilNames[d.soil]}` : '育つ日数・売値は 生まれてのおたのしみ'}</div>` +
        `<div class="fuse">使う: ${uses}</div></div></div>` +
        `<div class="fodds"><div class="ftgt">サイコロ2つの合計 <b>${rc.target}</b> 以上で成功</div>` +
        `<div class="fbar"><i style="width:${pct(od)}"></i><span>成功 ${pct(od)}</span></div>` +
        `<div class="fnote"><span class="z">ぞろ目: 必ず成功 + タネ+${FC.bonusSeeds} か 黄金の品種(売値×${FC.goldMult})</span><span class="j">6-6: 両方!</span><span class="p">1-1: ずっこけ(タネは全部もどる)</span><span class="f">失敗: タネが半分もどる + しなびたタネ</span></div></div>`;
    } else res = `<div class="fout none"><div class="fpic"><i class="fq">?</i></div><div class="finfo"><div class="fname">${a === b ? 'ちがうタネを2つ選ぶメモ' : 'タネを2つ選ぶメモ'}</div></div></div>`;
    const dex = FC.recipes.map((r) => {
      const d = C.crops[r.id], kn = F.found(r.id), g = F.found(r.id + '_g');
      return `<div class="fdex ${kn ? 'kn' : ''} ${F.flash === r.id || F.flash === r.id + '_g' ? 'flash' : ''}" title="${kn ? esc(d.name) + ' ' + d.days + '日・' + d.price + 'C' : '？？？'}">${spr(g ? r.id + '_g' : r.id, 'fspr')}<span><b>${kn ? esc(d.name) : '？？？'}${g ? '<i class="gold">★</i>' : ''}</b>` +
        `<small>${d.parents.map((k) => esc(C.crops[k].name.slice(0, 3))).join('×')}${kn ? ' ・ 合計' + r.target + '+' : ''}</small></span></div>`;
    }).join('');
    const nFound = FC.recipes.filter((r) => F.found(r.id)).length;
    return `<div class="fmain"><div class="fleft"><div class="fslots">${slot(a, 'a')}<i class="fplus">+</i>${slot(b, 'b')}</div>` +
      `<div class="fseeds">${F.bases().map(seedBtn).join('')}</div>` +
      `<button class="fgo" ${err ? 'disabled' : ''} title="${esc(err || '')}">🎲 サイコロを振って合成!<small>${err ? esc(err) : 'AP 0 ・ ' + (rc ? rc.money + 'C' : '')}</small></button></div>` +
      `<div class="fcenter">${res}</div>` +
      `<div class="fright"><div class="fdexh">図鑑 <b>${nFound}</b>/${FC.recipes.length}</div><div class="fdexl">${dex}</div>` +
      `<div class="fduds" title="しなびたタネは${FC.dudsPerFert}つで肥料1">しなびたタネ ${(G.duds | 0) % FC.dudsPerFert}/${FC.dudsPerFert}</div></div></div>`;
  };
  function pickSeed(k) {
    if (!F.sel) defaults();
    const i = F.sel.indexOf(k);
    if (i >= 0) F.sel[i] = null;
    else if (!F.sel[0]) F.sel[0] = k;
    else if (!F.sel[1]) F.sel[1] = k;
    else F.sel[1] = k;
    F.flash = null;
    sfx('ui_select', { volume: 0.5 });
    if (BR()) BR().render();
  }
  F.pick = pickSeed;
  F.go = function () {
    if (!F.sel) defaults();
    const res = F.start(F.sel[0], F.sel[1]);
    if (BR()) BR().render();
    return res;
  };
  F.click = function (t) {
    if (t.dataset.fk) return pickSeed(t.dataset.fk);
    if (t.classList.contains('fgo')) return F.go();
  };
  F.key = function (e) {
    const k = e.key;
    if (/^[1-9]$/.test(k) && F.bases()[+k - 1]) pickSeed(F.bases()[+k - 1]);
    else if (k === 'Enter') F.go();
  };

  // ---- サイコロ(src/game-dice.js の画面をそのまま使う) ----
  const DSTR = (r) => `<span class="dz-tbl"><em style="--c:#8affa0">合計 ${r.target} 以上 → 成功</em><em style="--c:#ffd27a">ぞろ目 → 必ず成功+特典</em><em style="--c:#ff9ab0">1-1 → ずっこけ</em></span>`;
  const hooks = {
    title: '品種合成',
    sub: (r) => C.crops[r.pa].name + ' × ' + C.crops[r.pb].name + ' ・ 成功 ' + pct(F.odds(r.recipe)),
    table: DSTR,
    intro: (r) => '品種合成メモ!' + C.crops[r.pa].name + 'と' + C.crops[r.pb].name + 'のタネを合わせて…サイコロの合計が' + r.target + '以上なら成功メモ!クリックで投げるメモ!',
    reveal(r) {
      F.resolve(r);
      const ok = r.success;
      return { stamp: ok ? '成功!' : r.bonus === 'pinzoro' ? 'ずっこけ' : '失敗…', col: ok ? '#8affa0' : '#ff8a8a', cls: ok ? 'few' : 'many',
        effect: ok ? `<b style="color:#8affa0">${esc(C.crops[r.out].name)} のタネ +${r.outN}</b>` : `<b style="color:#ff9a9a">${r.sum} &lt; ${r.target} … ${esc(r.gains.join('・'))}</b>`,
        say: r.doubles ? null : F.comment(r), mood: ok ? 'happy' : 'alarm', sfx: ok ? 'coin' : 'ui_deny',
        art: ok ? `<div class="fz-born ${r.gold ? 'gold' : ''}">${spr(r.out, 'fspr huge')}<b>${r.first ? 'NEW!' : ''}</b></div>` : '' };
    },
    zoro(r) {
      const jack = r.bonus === 'jackpot', pin = r.bonus === 'pinzoro';
      return { text: jack ? '大当たり!!' : pin ? 'ピンゾロ…' : 'ぞろ目!!', jack, pin,
        card: `<div class="dz-card"><div><small>${jack ? 'ジャックポット' : pin ? 'ずっこけ' : 'ぞろ目 特典'}</small><b>${jack ? '黄金の品種 + タネ+' + FC.bonusSeeds : pin ? 'タネは全部もどる' : r.bonus === 'gold' ? '黄金の品種!' : 'タネ +' + FC.bonusSeeds}</b></div><span>${esc(r.gains.join(' ・ '))}</span></div>`,
        say: F.comment(r) };
    },
    finish(r) { F.resolve(r); if (BR() && BR().isOpen()) BR().render(); G.emit('fuseDone', { res: r }); },
  };
  F.ui.open = function (res) { if (SF.dice && SF.dice.ui && SF.dice.ui.openWith) SF.dice.ui.openWith(res, 'fuse', hooks); else F.resolve(res); };

  // HUD の【合成】ボタン(品種ボタンのとなり)
  const anchor = document.getElementById('helpBtn') || document.getElementById('snd');
  if (anchor && anchor.parentNode) {
    const b = document.createElement('button');
    b.id = 'fuseBtn'; b.className = 'breedq fuseq'; b.title = '品種合成 (J)';
    b.innerHTML = '<span class="bq">合成</span><b class="bn hidden">0</b>';
    b.onclick = (e) => { e.stopPropagation(); if (BR()) BR().toggle(null, 'fuse'); };
    anchor.parentNode.insertBefore(b, anchor);
    let last = -1;
    setInterval(() => {
      const n = G.phase === 'day' ? FC.recipes.filter((r) => !F.found(r.id) && C.crops[r.id].parents.every((k) => (G.seeds[k] | 0) >= F.use(r, k)) && G.money >= r.money).length : 0;
      if (n === last) return; last = n;
      const q = b.querySelector('.bn'); q.textContent = n; q.className = 'bn' + (n ? '' : ' hidden');
    }, 400);
  }
  // J キーで開く
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if ((e.key === 'j' || e.key === 'J') && !e.ctrlKey && !e.metaKey && !e.altKey && BR() && !BR().isOpen()) {
      if (G.phase === 'title' || G.phase === 'over' || G.modalOpen || (SF.help && SF.help.isOpen && SF.help.isOpen())) return;
      BR().open(null, 'fuse'); e.preventDefault(); e.stopImmediatePropagation();
    }
  }, true);
})();
