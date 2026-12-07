// わかりやすくするための説明まわり(ルールには影響しない)。
//   1. はじめの紙芝居(ストーリー4枚 + 「昼→夜→売る→ボス」のくりかえし) … H.openIntro()
//   2. 1日目のチュートリアル(メモリが手順を言い、押す場所をスポットライトと矢印で示す) … SF.tut
//   3. ヘルプ画面(「?」ボタン / H キー): 資源の流れ図(点が流れる)・1日の流れ・アイコン一覧 … H.openHelp()
//   4. 説明アニメ: 建物にマウスを乗せると電気・水の流れる先を点で表示(H.drawBoard)、
//      夕方・朝のまとめカード、仕組みがはじめて起きた時の小さなヒント
// ?auto=… の自動プレイでは紙芝居・チュートリアル・ヒントを出さない(ボットが止まらないように)。
(function () {
  const SF = window.SF, C = SF.CFG, G = SF.game, MN = SF.menu, T = C.TILE;
  const H = (SF.help = {});
  const $ = (id) => document.getElementById(id);
  const Q = new URLSearchParams(location.search);
  const AUTO = Q.has('auto');
  const ui = () => SF.ui || {};
  const I = (n) => MN.icon(n);
  const SP = (k, cls) => MN.sprite(k, cls);
  const sfx = (n, o) => G.sfx(n, o);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const store = {
    get(k) { try { return window.localStorage ? localStorage.getItem('sf_' + k) : null; } catch (e) { return null; } },
    set(k, v) { try { if (window.localStorage) localStorage.setItem('sf_' + k, v); } catch (e) { /* 保存できなくても遊べる */ } },
  };
  const stage = $('stage');
  function el(tag, cls, parent, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  const S = () => ui().S || 2;
  // マス → #stage の中の座標(CSS px)
  function tileRect(x, y, w, h) { const s = S(); return { x: x * T * s, y: (C.TOP + y * T) * s, w: (w || 1) * T * s, h: (h || 1) * T * s }; }
  function stageRect() { return stage && stage.getBoundingClientRect ? stage.getBoundingClientRect() : { left: 0, top: 0, width: 960, height: 540 }; }

  // =====================================================================
  // 共通の重ね板(ヘルプ・紙芝居)
  // =====================================================================
  const book = el('div', 'gbook hidden', stage);
  let bookMode = null; // 'intro' | 'help'
  function setPaused() { G.paused = !!bookMode; }
  function closeBook() {
    if (!bookMode) return;
    const was = bookMode;
    bookMode = null; book.className = 'gbook hidden'; book.innerHTML = ''; setPaused();
    sfx('ui_close', { volume: 0.6 });
    if (was === 'intro') { store.set('intro_seen', '1'); const f = afterIntro; afterIntro = null; if (f) f(); }
  }
  H.isOpen = () => !!bookMode;

  // =====================================================================
  // 1. 紙芝居(ストーリー + ゲームの流れ)
  // =====================================================================
  const stars = (n) => Array.from({ length: n }, (_, i) => `<i class="st" style="left:${(i * 37) % 100}%;top:${(i * 53) % 90}%;animation-delay:${(i % 7) * 0.3}s"></i>`).join('');
  const tiles = (name, n) => Array.from({ length: n }, () => SP('tile.' + name, 'tl')).join('');
  const LOOP = [
    ['day', '昼に育てる', 'sun', 'APを使って 建てる・耕す・植える(収穫はAPなし)'],
    ['night', '夜に守る', 'moon', '敵が道を通ってくる。ワナが自動で攻撃'],
    ['sell', 'ロケットで売る', 'rocket', '野菜を他の星へ。帰ってきたらお金'],
    ['boss', '7日目はボス', 'queen', '女王イナゴを倒すと報酬を1つ選べる'],
  ];
  function loopHtml(big) {
    const ic = (k) => (k === 'sun' ? '<i class="sunI"></i>' : k === 'moon' ? '<i class="moonI"></i>' : k === 'rocket' ? SP('rocket', 'big') : SP('queen.walk', 'big'));
    return `<div class="loop ${big ? 'big' : ''}"><svg viewBox="0 0 200 200" class="ring"><circle cx="100" cy="100" r="70" class="track"/>` +
      `<path id="loopP${big ? 'b' : 's'}" d="M100 30 A70 70 0 1 1 99.9 30" fill="none"/>` +
      [0, 1, 2].map((i) => `<circle r="${i ? 2.5 : 4}" class="runner r${i}"><animateMotion dur="6s" begin="${-i * 0.18}s" repeatCount="indefinite" rotate="auto"><mpath href="#loopP${big ? 'b' : 's'}"/></animateMotion></circle>`).join('') +
      `<text x="100" y="96" class="mid">1日の</text><text x="100" y="112" class="mid">くりかえし</text></svg>` +
      LOOP.map(([id, name, k, d], i) => `<div class="lp p${i}" style="animation-delay:${i * 1.5}s">${ic(k)}<b>${i + 1}. ${name}</b><small>${d}</small></div>`).join('') + '</div>';
  }
  const PAGES = [
    { title: '地球からやってきた', text: '農業ロボ<b>タガヤ1号</b>と、解説ロボ<b>メモリ</b>。新しい畑をさがして、宇宙へ出発したメモ!',
      art: () => `<div class="art space">${stars(24)}<div class="planet p1"></div><div class="flyer">${SP('rocket', 'big')}<i class="flame"></i></div><div class="duo">${SP('robot.idle', 'big')}${SP('guide.float', 'big')}</div></div>` },
    { title: 'たどりついたのは…', text: 'カチカチの<b>荒れ地</b>と、にごった<b>水</b>しかない星。<br>でも、持ってきた<b>タネ</b>があるメモ!',
      art: () => `<div class="art barren"><div class="ground">${tiles('waste', 32)}</div><div class="puddle">にごった水</div><div class="sad">${SP('robot.idle', 'big')}<span class="q">?</span></div><div class="seedbag">${I('seed')}タネ</div></div>` },
    { title: '畑をつくって、売る', text: '<b>電気</b>で水をきれいにして、畑を<b>耕して</b>野菜を育てる。<br>育った野菜は<b>ロケット</b>で他の星に売ってお金にするメモ!',
      art: () => `<div class="art farm"><div class="chain"><span>${SP('solar', 'big')}<small>電気</small></span><i class="ar">→</i><span>${SP('filter', 'big')}<small>きれいな水</small></span><i class="ar">→</i><span class="grow">${SP('turnip.seed', 'big')}${SP('turnip.sprout', 'big')}${SP('turnip.grown', 'big')}<small>育つ</small></span><i class="ar">→</i><span class="launch">${SP('rocket', 'big')}<small>売る</small></span><i class="ar">→</i><span class="coin">${I('money')}<small>お金!</small></span></div><div class="ground">${tiles('plain', 32)}</div></div>` },
    { title: 'でも、夜になると…', text: '<b>宇宙バッタ</b>たちが野菜と母屋をねらってやってくる!<br>電線につないだ<b>ワナ</b>で守るメモ!',
      art: () => `<div class="art night">${stars(16)}<div class="ground">${tiles('path', 32)}</div><div class="bugs">${SP('bug.walk', 'big')}${SP('bug.walk', 'big')}${SP('crow.walk', 'big')}</div><div class="trap">${SP('sprinkler')}<i class="drop"></i><i class="drop d2"></i></div><div class="home">${SP('house', 'big')}</div><div class="pow">ポン!</div></div>` },
    { title: 'これをくりかえす!', text: '7日で1シーズン。7日目の夜の<b>女王イナゴ</b>を倒せばシーズンクリア!<br>はじめの1日はメモリが手順を教えるメモ。',
      art: () => `<div class="art loopart">${loopHtml(true)}</div>` },
  ];
  let page = 0, afterIntro = null;
  H.openIntro = function (then) {
    if (bookMode === 'help') closeBook();
    afterIntro = typeof then === 'function' ? then : null;
    bookMode = 'intro'; page = 0; setPaused(); renderIntro(); sfx('ui_open');
  };
  function renderIntro() {
    const p = PAGES[page], last = page === PAGES.length - 1;
    book.className = 'gbook intro';
    book.innerHTML = `<div class="gpanel"><div class="pg">${p.art()}<h2>${p.title}</h2><p>${p.text}</p></div>` +
      `<div class="gnav"><button class="skip">スキップ <kbd>Esc</kbd></button><span class="dots">${PAGES.map((_, i) => `<i class="${i === page ? 'on' : ''}"></i>`).join('')}</span>` +
      `<button class="prev" ${page ? '' : 'disabled'}>◀ もどる</button><button class="next big">${last ? 'はじめる!' : 'つぎへ ▶'}</button></div></div>`;
    book.querySelector('.skip').onclick = () => closeBook();
    book.querySelector('.prev').onclick = () => turn(-1);
    book.querySelector('.next').onclick = () => turn(1);
  }
  function turn(d) {
    if (page + d >= PAGES.length) return closeBook();
    page = Math.max(0, page + d); renderIntro(); sfx('ui_select', { volume: 0.6 });
  }

  // =====================================================================
  // 3. ヘルプ画面
  // =====================================================================
  // 資源の流れ図: ノードの位置(viewBox 600x300)と矢印
  const NODES = {
    power: [70, 95, 'power', '電気', 'ソーラー・蓄電池', ['solar', 'battery']],
    water: [195, 95, 'water', '水', 'ろ過装置で にごった水→浄水', ['filter', 'pipe']],
    soil: [320, 95, 'till', '土', '耕す・肥料で よくなる', ['tile.plain', 'tile.rich']],
    crop: [445, 95, 'harvest', '作物', '毎朝 浄水1 で育つ', ['turnip.grown', 'corn.grown']],
    seed: [545, 30, 'seed', 'タネ', '完熟で収穫するとふえる', []],
    fuel: [545, 150, 'fuel', '燃料', '精製機で野菜→燃料', ['refinery']],
    money: [545, 255, 'money', 'お金', 'ロケットで売る', ['rocket']],
    trap: [70, 230, 'attack', 'ワナ', '電線につなぐと夜に動く', ['sprinkler']],
    enemy: [195, 230, 'kill', '敵', '夜に道から来る', ['bug.walk']],
    fert: [320, 230, 'fertilizer', '肥やし', '5体倒すごとに1', []],
  };
  const EDGES = [
    ['power', 'water', 'M112 95 L153 95', 'pw', '電力2/日'],
    ['water', 'soil', 'M237 95 L278 95', 'wt', '水やり'],
    ['soil', 'crop', 'M362 95 L403 95', 'gr', '植える'],
    ['crop', 'seed', 'M480 80 Q500 35 510 32', 'gr', ''],
    ['crop', 'fuel', 'M480 110 Q500 145 510 148', 'fu', ''],
    ['crop', 'money', 'M470 125 Q490 245 508 252', 'mo', ''],
    ['seed', 'crop', 'M545 12 Q470 -6 452 60', 'gr', 'また植える'],
    ['fuel', 'power', 'M520 172 Q300 190 100 125', 'fu', '夜の電力・ロケットの燃料', -60, 4],
    ['money', 'power', 'M508 270 Q300 298 60 262 Q20 200 50 130', 'mo', 'お金で建てる'],
    ['power', 'trap', 'M70 130 L70 195', 'pw', '電線'],
    ['trap', 'enemy', 'M108 230 L157 230', 'at', 'やっつける'],
    ['enemy', 'fert', 'M233 230 L282 230', 'fe', ''],
    ['fert', 'soil', 'M320 200 L320 130', 'fe', '土+1', 18, 0],
  ];
  function flowDiagram() {
    const COL = { pw: '#ffe060', wt: '#6ab8ff', gr: '#8af060', fu: '#ff9a4a', mo: '#ffd040', at: '#ff7a7a', fe: '#c890ff' };
    let svg = `<svg viewBox="0 0 600 300" class="flowsvg" preserveAspectRatio="xMidYMid meet"><defs>` +
      Object.entries(COL).map(([k, c]) => `<marker id="ah_${k}" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8z" fill="${c}"/></marker>`).join('') + '</defs>';
    EDGES.forEach(([a, b, d, c, lab, ldx, ldy], i) => {
      svg += `<path id="fe${i}" d="${d}" class="edge" stroke="${COL[c]}" marker-end="url(#ah_${c})"/>`;
      for (let k = 0; k < 3; k++) svg += `<circle r="3" fill="${COL[c]}" class="fdot"><animateMotion dur="${(1.6 + (d.length % 5) * 0.25).toFixed(2)}s" begin="${(-k * 0.55 - i * 0.13).toFixed(2)}s" repeatCount="indefinite"><mpath href="#fe${i}"/></animateMotion></circle>`;
      if (lab) {
        const m = d.match(/-?\d+/g).map(Number), n = m.length;
        const lx = d.includes('Q') ? m[2] : (m[0] + m[n - 2]) / 2, ly = d.includes('Q') ? m[3] : (m[1] + m[n - 1]) / 2;
        svg += `<text x="${lx + (ldx || 0) + (a === 'power' && b === 'trap' ? 8 : 0)}" y="${ly + (ldy || 0) + (a === 'fert' ? 0 : -8)}" class="elab ${a === 'power' && b === 'trap' ? 'lft' : ''}" fill="${COL[c]}">${lab}</text>`;
      }
    });
    svg += '</svg>';
    const nodes = Object.entries(NODES).map(([k, [x, y, ic, name, d, sp]]) =>
      `<div class="fnode n_${k}" style="left:${(x / 600) * 100}%;top:${(y / 300) * 100}%">${I(ic)}<b>${name}</b><span class="fs">${sp.map((s) => SP(s, 'mini')).join('')}</span><small>${d}</small></div>`).join('');
    return `<div class="flowwrap">${svg}${nodes}</div>`;
  }
  function phaseHtml() {
    const card = (cls, ic, t, lines) => `<div class="ph ${cls}"><div class="pht">${ic}<b>${t}</b></div><ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul></div>`;
    return `<div class="phases">` +
      card('morning', '<i class="sunI"></i>', '朝(自動)', ['ロケットが帰ってきたら<b>お金</b>が入る', 'ソーラーが<b>発電</b>、ロボとろ過装置が電力を使う', '作物が<b>浄水1</b>を飲んで1日育つ']) +
      card('day', I('ap'), '昼(AP制)', ['作業1回で <b>AP 1</b>(ロボの作業範囲の外は <b>AP 2</b>)', 'ロボの<b>持ち場</b>はロボをクリック →【持ち場を動かす】(AP 0)', '建てる・耕す・肥料・植える・出荷(<b>畑の上には建てられない</b>)', '<b>収穫は AP を使わない</b>(範囲の外でも 0)', '育った作物を<b>ダブルクリック</b>=収穫', 'マスを<b>クリック</b>=そこでできること一覧']) +
      card('dusk', '<i class="duskI"></i>', '夕方', ['APが0になると日が傾く', '<b>赤い範囲</b>=バッタがにおいで寄ってくる所', '準備ができたら<b>【夜にする】</b>(N)']) +
      card('night', '<i class="moonI"></i>', '夜(リアルタイム)', ['敵が<b>左の入口</b>から道を通ってくる', 'ワナが自動で攻撃。速度 1/4/8/16倍(1〜4キー)', '<b>母屋のHPが0</b>でゲームオーバー']) +
      `</div><div class="phfoot">${I('rocket')}ロケットは燃料3で出発 → 近所市場は<b>1日後</b>・グルメ星は<b>3日後</b>にお金になって帰ってくる。 ${SP('queen.walk', 'mini')}<b>7日ごと</b>に女王イナゴ → 倒すと報酬3択。</div>`;
  }
  function glossary() {
    const sec = (t, items) => `<h3>${t}</h3><div class="gloss">${items.map(([ic, n, d]) => `<div class="gi" title="${d}">${ic}<b>${n}</b><small>${d}</small></div>`).join('')}</div>`;
    const sw = (cls) => `<i class="sw ${cls}"></i>`;
    return sec('上のバー(HUD)', [
      [I('ap'), 'AP', '作業1回で1つ使う(収穫は0)'], [I('money'), 'お金 C', '建設・肥料に使う'], [I('power'), '電力', '今の量/上限'],
      [I('water'), '浄水', '作物が毎朝1飲む'], [I('fertilizer'), '肥料', '土を1段階よくする'], [I('fuel'), '燃料', 'ロケット3・発電機'],
      [I('hp'), '母屋HP', '0でゲームオーバー'], [I('storage'), '倉庫', '売る前の野菜'], [I('seed'), 'タネ', '完熟で増える'],
    ]) + sec('建物', [
      [SP('solar'), 'ソーラー', '毎朝 電力+' + C.buildings.solar.gen], [SP('battery'), '蓄電池', '電力を貯める'], [SP('filter'), 'ろ過装置', '電気→きれいな水'],
      [SP('pipe'), 'パイプ', '水を遠くへ'], [SP('pole'), '電柱', '電線を遠くへ'], [SP('refinery'), '精製機', '野菜→燃料'],
      [SP('generator'), '燃料発電機', '夜、燃料→電力'], [SP('fence'), '柵', '歩く敵が通れない壁。かじられると壊れる・修理' + C.buildings.fence.repairCost + 'C'], [SP('sprinkler'), 'ジョウロ砲', '空に強い'], [SP('scarecrow'), 'かかし灯台', 'まとめて遅く・ビートルをひっくり返す'],
      [SP('arrow_w.idle'), '1マス矢印', '道に置く床。のった敵を矢印の向きへ1マス押し戻す'], [SP('uturn.idle'), 'Uターン矢印', '道に置く床。回れ右 → 前の曲がり角まで戻る'], [SP('mochi.idle'), 'トリモチ', '道に置く床。' + C.buildings.mochi.time + '秒ジタバタ・一晩' + C.buildings.mochi.charges + '回'], [I('slow'), '動かすワナ', '矢印・Uターンは1枚につき同じ敵に一晩1回(複数置けばそれぞれ1回)。女王・カラスには効かない'],
    ]) + sec('作物・敵', Object.keys(C.crops).filter((k) => !C.crops[k].hybrid).map((k) => [SP(k), C.crops[k].name, `${C.crops[k].days}日・${C.crops[k].price}C・${C.soilNames[C.crops[k].soil]}`]).concat([
      [SP('bug.walk'), 'バッタ', 'においで寄り道'], [SP('crow.walk'), 'カラス', '守りのうすい所へ'], [SP('beetle.walk'), 'ビートル', 'かたい。母屋へ'], [SP('beetle.flip'), 'ビートルの弱点', 'かかし灯台の光でひっくり返る: ' + C.beetleFlip.time + '秒 装甲0・ダメージ×' + C.beetleFlip.dmgMult], [SP('queen.walk'), '女王イナゴ', '7日目のボス'],
      [SP('chicken.walk'), '宇宙ニワトリ', '3日目から。作物をつつく。倒すと' + Math.round(C.enemies.chicken.tame * 100) + '%で家畜に'], [SP('cow.walk'), '宇宙ウシ', '4日目から。のっそり母屋へ。倒すと' + Math.round(C.enemies.cow.tame * 100) + '%で家畜に'], [SP('chicken.stuck'), 'ジタバタ', 'トリモチにくっついて動けない'],
      [SP('chicken.idle'), '家畜', '緑の芝生に放す(AP 1)。毎朝 卵・牛乳'], [I('egg'), '卵', 'ロケットで' + C.livestock.goods.egg.price + 'C'], [I('milk'), '牛乳', 'ロケットで' + C.livestock.goods.milk.price + 'C'],
    ])) + sec('土と しるし', [
      [SP('tile.waste'), '荒れ地', '耕すと ふつう土'], [SP('tile.plain'), 'ふつう土', 'タネがまける'], [SP('tile.rich'), '栄養土', '肥料1回'], [SP('tile.best'), '特上土', '肥料2回'],
      [I('harvest'), '収穫', '育った作物をダブルクリック(AP 0)'],
      [I('seed'), '品種改良', '収穫で熟練度 → ポイントで 小さい⇔大きい・軽い⇔重い・辛い⇔甘い・渋い⇔淡い(AP 0・【品種】/ K)。ポイント1つごとに売値 +' + Math.round(C.breed.priceBonus * 100) + '%'],
      [I('seed'), '品種合成', 'ちがうタネ2つ + サイコロ2つ。合計が目標以上で新しい品種(図鑑)。ぞろ目は必ず成功 + 特典、6-6 は大当たり(AP 0・【合成】/ J)'],
      [I('harvest'), 'まとめて収穫', '完熟の野菜をいっぺんに(AP 0・G、Shift+G で育った野菜も全部)'],
      [sw('wat'), '青い範囲', '水やりが届く'], [sw('pow'), '黄色の点線', '電線が届く'], [sw('bot'), 'ロボの範囲', '点線の四角。中の作業は AP 1、外は AP 2'], [sw('smell'), '赤い範囲', 'バッタのにおい'], [sw('dry'), '赤い!', '水が届かない作物'], [sw('off'), '赤い点滅', '電気のないワナ'],
    ]);
  }
  const TABS = [['loop', 'ゲームの流れ'], ['flow', '資源のながれ'], ['phase', '1日の流れ'], ['icons', 'アイコン']];
  let tab = 'loop';
  H.openHelp = function (t) {
    if (bookMode === 'intro') return;
    if (t) tab = t;
    bookMode = 'help'; setPaused(); renderHelp(); sfx('ui_open');
    store.set('help_seen', '1'); if (qbtn) qbtn.classList.remove('nudge');
  };
  function renderHelp() {
    book.className = 'gbook help';
    const body = tab === 'loop' ? `<div class="loopTab">${loopHtml(false)}<div class="loopNote"><p><b>昼</b>に畑と守りを準備して、<b>夜</b>はワナが自動で戦う。それを7日くりかえすと<b>ボス</b>!</p><p>野菜は<b>ロケットで売って</b>はじめてお金になるメモ。お金で建物を増やして、もっと育てて、もっと守る!</p><p class="dim">建物にマウスを乗せると、電気・水がどこへ流れるか点で見えるメモ。</p></div></div>`
      : tab === 'flow' ? flowDiagram() + '<p class="fnote">点は「流れているもの」。電気で水を作り、水と土で作物が育ち、作物は タネ・燃料・お金 に変わる。敵を倒すと肥やしになって土がよくなるメモ。</p>'
      : tab === 'phase' ? phaseHtml() : glossary();
    book.innerHTML = `<div class="gpanel"><div class="ghead"><b class="gt">${I('info')} せつめい</b>` +
      TABS.map(([id, n], i) => `<button class="tab ${id === tab ? 'on' : ''}" data-tab="${id}">${n}<kbd>${i + 1}</kbd></button>`).join('') +
      `<button class="x" title="とじる (Esc / H)">×</button></div><div class="gbody t_${tab}">${body}</div>` +
      `<div class="gnav"><button class="again">${I('info')} ストーリーを見る</button><button class="tut">${SP('guide.float', 'mini')} チュートリアルをもう一度</button><span class="sp"></span><button class="close big">とじる <kbd>Esc</kbd></button></div></div>`;
    book.querySelectorAll('.tab').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; renderHelp(); sfx('ui_select', { volume: 0.5 }); }));
    book.querySelector('.x').onclick = closeBook; book.querySelector('.close').onclick = closeBook;
    book.querySelector('.again').onclick = () => { closeBook(); H.openIntro(); };
    book.querySelector('.tut').onclick = () => { closeBook(); TUT.start(true); };
  }
  // HUD の「?」ボタン
  let qbtn = null;
  const snd = $('snd');
  if (snd && snd.parentNode && snd.parentNode.insertBefore) {
    qbtn = document.createElement('button');
    qbtn.id = 'helpBtn'; qbtn.className = 'helpq' + (store.get('help_seen') ? '' : ' nudge'); qbtn.title = 'せつめい (H)'; qbtn.textContent = '?';
    qbtn.onclick = (e) => { e.stopPropagation(); if (bookMode === 'help') closeBook(); else H.openHelp(); };
    snd.parentNode.insertBefore(qbtn, snd);
  }

  // =====================================================================
  // 2. チュートリアル(1日目)
  // =====================================================================
  // 置き場所のおすすめ(マスを光らせる)
  function freeSoil(x, y) { const t = G.tile(x, y); return t && t.type === 'soil' && !t.b && !t.c; }
  function bestTile(ok, score) {
    let best = null, bs = Infinity;
    for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) if (ok(x, y)) { const s = score(x, y); if (s < bs) { bs = s; best = [x, y]; } }
    return best;
  }
  const nearPath = (x, y) => G.pathPts.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1);
  const SPOTS = {
    // ロボの範囲の外(AP 2)は選ばない。ワナは畑の上には建てられない
    till: () => bestTile((x, y) => freeSoil(x, y) && G.tile(x, y).soil === 0 && G.watered(x, y) && !G.isFar(x, y), (x, y) => G.houseDist(x, y) + (nearPath(x, y) ? 3 : 0)),
    plant: () => bestTile((x, y) => freeSoil(x, y) && G.tile(x, y).soil > 0 && G.watered(x, y), (x, y) => G.houseDist(x, y) + (nearPath(x, y) ? 2 : 0)) ||
      bestTile((x, y) => freeSoil(x, y) && G.tile(x, y).soil > 0, (x, y) => G.houseDist(x, y)),
    sprinkler: () => {
      const crops = G.crops();
      return bestTile((x, y) => freeSoil(x, y) && G.tile(x, y).soil === 0 && nearPath(x, y) && G.powered(x, y), (x, y) => (crops.length ? Math.min(...crops.map((c) => dist(c.x, c.y, x, y))) : G.houseDist(x, y)) + (G.isFar(x, y) ? 5 : 0));
    },
  };
  const BTN = (sel, label) => ({ sel, label });
  // 建設の手順: 【建設】→ 建物をえらぶ → マスをクリック
  function buildTarget(type) {
    return () => {
      const u = ui(), d = C.buildings[type];
      if (G.money < d.cost) return { warn: `お金が足りないメモ(${d.cost}C)。【とばす】で次へ進めるメモ。` };
      if (u.tool !== 'build') return BTN('[data-tool="build"]', '【建設】をクリック');
      if (u.toolArg !== type) return BTN(`[data-b="${type}"]`, `「${d.name}」をえらぶ`);
      const sp = SPOTS[type] && SPOTS[type]();
      return sp ? { tile: sp, label: '光っているマスをクリック' } : { label: '置きたいマスをクリック' };
    };
  }
  function toolTarget(tool, arg, name) {
    return () => {
      const u = ui();
      if (u.tool !== tool) return BTN(`[data-tool="${tool}"]`, `【${name}】をクリック`);
      if (arg && u.toolArg !== arg) return BTN(`[data-crop="${arg}"]`, `「${C.crops[arg].name}」をえらぶ`);
      const sp = SPOTS[tool] && SPOTS[tool]();
      return sp ? { tile: sp, label: '光っているマスをクリック' } : { label: 'マスをクリック' };
    };
  }
  const connectedTraps = () => G.traps().filter((b) => b.connected).length;
  const bTile = (type) => () => { const f = G.buildings().find((b) => b.type === type); return f ? [f.x, f.y] : null; };
  const filterTile = bTile('filter'), solarTile = bTile('solar');
  let hoverT = 0; // 今のステップの建物にマウスを乗せている時間(秒)
  const hoverTile = () => { const st = STEPS[TUT.idx]; return st && st.hoverAt ? st.hoverAt() : null; };
  const R = C.rules;
  // 最初から建っているソーラー発電所・水ろ過装置(game-config.js の start.buildings)を見せてから、耕す・植える・ワナ・夜
  const STEPS = [
    { id: 'solar', name: '電気を見る', hoverAt: solarTile, base: () => 0, done: () => hoverT > 0.7 || !solarTile(),
      target: () => { const f = solarTile(); return f ? { tile: f, label: 'ソーラーにマウスを乗せる' } : {}; },
      text: 'ワタシは解説ロボのメモリだメモ!母屋のそばに【ソーラー発電所】がもう建ってるメモ。毎朝 電力+' + C.buildings.solar.gen + '。マウスを乗せると、電気がどこへ流れるか見えるメモ!', nodim: true, dropTool: true },
    { id: 'filter', name: '水を見る', hoverAt: filterTile, base: () => 0, done: () => hoverT > 0.7 || !filterTile(),
      target: () => { const f = filterTile(); return f ? { tile: f, label: 'ろ過装置にマウスを乗せる' } : {}; },
      text: 'となりは【水ろ過装置】メモ。電気で浄水を作って、' + R.waterReach + 'マス以内(青い範囲)の畑に【自動で】水やりするメモ。マウスを乗せて水の流れを見るメモ!', nodim: true, dropTool: true },
    { id: 'till', name: '耕す', ap: true, base: () => G.tilled, done: (b) => G.tilled > b, target: toolTarget('till', null, '耕す'),
      text: 'つぎは【土】。荒れ地はカチカチで植えられないメモ。【耕す】で ふつう土 にするメモ!(家の近くは最初から耕してあるメモ)道具を持つと、タガヤ1号の【作業範囲】(オレンジの点線の四角)が出るメモ。中は AP 1、外は遠いので AP 2 メモ。' },
    { id: 'plant', name: 'タネをまく', ap: true, base: () => G.planted, done: (b) => G.planted > b, target: toolTarget('plant', 'turnip', 'タネまき'),
      text: '【タネまき】で【ルナカブ】を青い範囲(水が届く畑)に植えるメモ。1日で育つ優等生メモ。道具はそのままだから、続けてクリックすれば何マスでもまけるメモ(Esc / 右クリックでやめる)。育ったら【ダブルクリック】で収穫メモ(収穫は AP を使わないメモ)!' },
    { id: 'trap', name: 'ワナを置く', ap: true, base: () => connectedTraps(), done: (b) => connectedTraps() > b, target: buildTarget('sprinkler'),
      text: '夜は虫が来るメモ!【ジョウロ砲】を道のそばに置くメモ。ワナは【電線】がないと動かないメモ。電源から' + C.wireRange + 'マス以内(黄色い点線)なら電線が自動でつながるメモ!建物は【畑の上には建てられない】から、荒れ地に置くメモ。建設も続けて置けるメモ。' },
    { id: 'night', name: '夜にする', base: () => 0, done: () => G.phase !== 'day', target: () => BTN('[data-cmd="night"]', '【夜にする】をクリック'),
      dropTool: true, text: 'じゅんび完了メモ!APが残っていても大丈夫。【夜にする】を押すメモ。夜は作業できないけど、ワナとタガヤ1号が守るメモ!' },
    { id: 'defend', name: '夜を見守る', night: true, base: () => G.day, done: (b) => G.phase !== 'night' && G.day > b || G.phase === 'over' || G.phase === 'reward',
      target: () => (G.phase === 'night' ? BTN('[data-spd="4"]', '速くするなら 4倍') : {}),
      text: '夜は見ているだけでOKメモ。左の入口から敵が来るメモ。待つのがヒマなら【4倍】や【16倍】で早送りメモ!', nodim: true },
  ];
  const TUT = (SF.tut = { active: false, idx: 0, steps: STEPS });
  let stepSaid = -1, flashDone = 0;
  TUT.start = function (manual) {
    if (AUTO && !manual) return;
    TUT.active = true; TUT.idx = 0; stepSaid = -1;
    const gd = G.guide; if (gd.text && !gd.sticky) { gd.text = ''; gd.queue = []; } // 1日目のあいさつは手順の説明に置きかえる
    STEPS.forEach((s) => (s._base = undefined));
    enter(0);
    if (manual) sfx('ui_open');
    TUT.check();
  };
  function enter(i) {
    TUT.idx = i; const st = STEPS[i]; if (!st) return;
    st._base = st.base ? st.base() : 0; stepSaid = -1; hoverT = 0;
    if (st.dropTool && ui().setTool && ui().tool) ui().setTool(null); // 道具を持ったままだと流れが見えないので、しまう
  }
  TUT.stop = function (skipped) {
    if (!TUT.active) return;
    TUT.active = false; store.set('tut_done', '1');
    const gd = G.guide;
    if (gd.sticky) { gd.sticky = false; gd.textT = 0.4; }
    if (skipped) G.toast('チュートリアルをとばしたメモ。右上の【?】からいつでも見られるメモ。');
    else { G.guide.queue.push('チュートリアルおしまいメモ!あとは自由に畑を広げて、7日目の女王イナゴにそなえるメモ。こまったら【?】(H)メモ!'); sfx('reward_pick'); }
    layerOff();
  };
  TUT.skipStep = function () { if (!TUT.active) return; next(true); };
  function next(skipped) {
    const i = TUT.idx + 1;
    if (!skipped) { flashDone = 1.2; sfx('ui_select'); }
    if (i >= STEPS.length) return TUT.stop(false);
    enter(i);
  }
  TUT.check = function () {
    if (!TUT.active) return;
    if (G.phase === 'over' || G.phase === 'title') return;
    let st = STEPS[TUT.idx], guard = 0;
    while (st && st._base !== undefined && st.done(st._base) && guard++ < 10) { next(false); if (!TUT.active) return; st = STEPS[TUT.idx]; }
    if (!st) return;
    // AP がなくなったら「夜にする」へ
    if (st.ap && G.phase === 'day' && G.ap < 1) { const ni = STEPS.findIndex((s) => s.id === 'night'); enter(ni); st = STEPS[ni]; }
    const gd = G.guide;
    if (st.night) { if (stepSaid !== TUT.idx && G.phase === 'night') { stepSaid = TUT.idx; gd.queue.push(st.text); } return; }
    if (G.phase !== 'day') return;
    if (gd.text !== st.text && (!gd.text || gd.sticky)) { G.say(st.text, 'talk', true); stepSaid = TUT.idx; }
  };

  // ---- スポットライト(体の上に固定で重ねる。クリックは下に通す) ----
  const layer = el('div', 'tutLayer hidden', document.body);
  layer.innerHTML = '<svg class="dim" width="100%" height="100%"><defs><mask id="tutMask"><rect width="100%" height="100%" fill="#fff"/><g class="holes"></g></mask></defs><rect width="100%" height="100%" class="shade" mask="url(#tutMask)"/></svg>' +
    '<div class="ring"></div><div class="arrow"><span class="lbl"></span><i>▼</i></div><div class="tpanel"></div>';
  const holesG = layer.querySelector ? layer.querySelector('.holes') : null;
  const ringEl = layer.querySelector('.ring'), arrowEl = layer.querySelector('.arrow'), panelEl = layer.querySelector('.tpanel');
  let panelKey = '';
  function layerOff() { layer.className = 'tutLayer hidden'; panelKey = ''; }
  function rectOf(target) {
    const sr = stageRect();
    if (target.tile) { const r = tileRect(target.tile[0], target.tile[1]); return { x: sr.left + r.x, y: sr.top + r.y, w: r.w, h: r.h }; }
    if (target.sel) {
      const e = document.querySelector ? document.querySelector(target.sel) : null;
      if (!e || !e.getBoundingClientRect) return null;
      const r = e.getBoundingClientRect(); if (!r.width) return null;
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return null;
  }
  function hole(r, pad, rad) { return `<rect x="${r.x - pad}" y="${r.y - pad}" width="${r.w + pad * 2}" height="${r.h + pad * 2}" rx="${rad}" fill="#000"/>`; }
  function drawLayer(dt) {
    if (!TUT.active || bookMode || AUTO || G.phase === 'title' || G.phase === 'over' || G.phase === 'reward') { if (layer.className.indexOf('hidden') < 0) layerOff(); return; }
    const st = STEPS[TUT.idx]; if (!st) return;
    const tg = (!st.night && G.phase !== 'day') ? { label: '朝になったら つづきメモ' } : (st.target && st.target()) || {};
    const r = rectOf(tg);
    const nodim = st.nodim || !r || G.phase !== 'day' || (MN.isOpen && MN.isOpen());
    layer.className = 'tutLayer' + (nodim ? ' nodim' : '') + (flashDone > 0 ? ' done' : '');
    // パネル(何番目・今やること・とばす)
    const key = TUT.idx + '|' + (tg.label || '') + '|' + (tg.warn || '') + '|' + (flashDone > 0);
    if (key !== panelKey) {
      panelKey = key;
      panelEl.innerHTML = `<div class="th">${SP('guide.float', 'mini')}<b>チュートリアル ${TUT.idx + 1}/${STEPS.length}</b><span class="pd">${STEPS.map((s, i) => `<i class="${i < TUT.idx ? 'ok' : i === TUT.idx ? 'on' : ''}"></i>`).join('')}</span></div>` +
        `<div class="tn">${flashDone > 0 ? '<span class="yay">できた!</span>' : ''}${st.name}</div>` +
        (tg.label ? `<div class="tdo">▶ ${tg.label}</div>` : '') + (tg.warn ? `<div class="twarn">${tg.warn}</div>` : '') +
        `<div class="tb"><button class="sk1">このステップをとばす</button><button class="end">チュートリアルをやめる</button></div>`;
      panelEl.querySelector('.sk1').onclick = () => TUT.skipStep();
      panelEl.querySelector('.end').onclick = () => TUT.stop(true);
    }
    const sr = stageRect(), s = S();
    panelEl.style.left = sr.left + 4 + 'px'; panelEl.style.top = sr.top + 26 * s + 'px';
    // 穴: 目標・メモリの吹き出し・パネル
    const holes = [];
    if (r) holes.push(hole(r, 5, 8));
    const talk = $('talk'); if (talk && talk.getBoundingClientRect) { const t = talk.getBoundingClientRect(); holes.push(hole({ x: t.left, y: t.top, w: t.width, h: t.height }, 2, 8)); }
    if (panelEl.getBoundingClientRect) { const p = panelEl.getBoundingClientRect(); holes.push(hole({ x: p.left, y: p.top, w: p.width, h: p.height }, 2, 8)); }
    const hh = holes.join('');
    if (holesG && holesG.innerHTML !== hh) holesG.innerHTML = hh;
    if (r) {
      ringEl.style.display = 'block';
      ringEl.style.left = r.x - 5 + 'px'; ringEl.style.top = r.y - 5 + 'px'; ringEl.style.width = r.w + 10 + 'px'; ringEl.style.height = r.h + 10 + 'px';
      const up = r.y > 90; // 上に余白があれば上から指す
      arrowEl.style.display = 'flex';
      arrowEl.className = 'arrow ' + (up ? 'down' : 'up');
      arrowEl.style.left = r.x + r.w / 2 + 'px';
      arrowEl.style.top = (up ? r.y - 8 : r.y + r.h + 8) + 'px';
      const lb = arrowEl.querySelector('.lbl'); if (lb.textContent !== (tg.label || 'ここ!')) lb.textContent = tg.label || 'ここ!';
    } else { ringEl.style.display = 'none'; arrowEl.style.display = 'none'; }
    if (flashDone > 0) flashDone -= dt;
  }

  // =====================================================================
  // 4a. 建物にマウスを乗せると、電気・水の流れを点で見せる(盤面のキャンバスに描く)
  // =====================================================================
  const cpt = (n) => [(n.x + 0.5) * T, C.TOP + (n.y + 0.5) * T + 7]; // マスの中心(足元)
  const wpt = (n) => { const p = cpt(n); return [p[0], p[1] - 9]; };     // 電線の高さ
  function chainUp(n) { const out = [n]; let k = n; for (let i = 0; i < 40 && k.wireFrom; i++) { k = k.wireFrom; out.push(k); } return out; }
  const COLS = { power: ['#ffe060', '255,224,96'], water: ['#6ab8ff', '106,184,255'], fuel: ['#ff9a4a', '255,154,74'], crop: ['#8af060', '138,240,96'] };
  function flowsFor(x, y) {
    const t = G.tile(x, y); if (!t) return null;
    const out = [];
    const add = (pts, kind, end) => { if (pts.length > 1) out.push({ pts, kind, end: end !== false }); };
    const fixed = G.fixedAt(x, y);
    const blds = G.buildings();
    const houseN = { x: C.house.x + 0.5, y: C.house.y + 0.5, isHouse: true };
    const same = (a, src) => a === src || (src.isHouse && a.src && a.type == null);
    const traps = blds.filter((b) => C.buildings[b.type].kind === 'trap' || b.type === 'pole');
    // 電源から出ていく電気(ワナ・電柱は電線をたどる。ろ過装置・母屋のロボへは電力の蓄えから)
    const powerFrom = (src, pool) => {
      for (const b of traps) { if (!b.connected) continue; const ch = chainUp(b); const i = ch.findIndex((n) => same(n, src)); if (i > 0) add(ch.slice(0, i + 1).reverse().map(wpt), 'power', b.type !== 'pole'); }
      if (!pool) return;
      for (const f of blds.filter((b) => b.type === 'filter')) add([wpt(src), wpt(f)], 'power');
      if (!src.isHouse) add([wpt(src), wpt(houseN)], 'power');
    };
    // ろ過装置・パイプから出ていく水(パイプをたどり、範囲内の作物へ)
    const waterFrom = (node) => {
      const nodes = G.waterNodes || [];
      for (const p of nodes) { if (p === node || p.type !== 'pipe') continue; const ch = chainUp(p); const i = ch.indexOf(node); if (i > 0) add(ch.slice(0, i + 1).reverse().map(cpt), 'water', false); }
      const mine = [node].concat(nodes.filter((p) => p.type === 'pipe' && chainUp(p).includes(node)));
      for (const c of G.crops()) {
        const n = mine.find((m) => dist(m.x, m.y, c.x, c.y) <= R.waterReach + 0.01);
        if (n) add([cpt(n), cpt(c)], 'water');
      }
    };
    if (fixed === 'house') { powerFrom(houseN, true); for (const r of G.robots) add([wpt(houseN), [r.x * T, C.TOP + r.y * T]], 'power'); return out; }
    if (fixed === 'cloner') { add([wpt(houseN), wpt({ x: C.cloner.x, y: C.cloner.y })], 'power'); return out; }
    if (fixed === 'rocket') { add([cpt(houseN), cpt({ x: C.rocketPad.x, y: C.rocketPad.y + 1 })], 'crop'); return out; }
    if (t.c) {
      const nodes = G.waterNodes || [];
      const n = nodes.find((m) => dist(m.x, m.y, t.c.x, t.c.y) <= R.waterReach + 0.01);
      if (n) add(chainUp(n).reverse().map(cpt).concat([cpt(t.c)]), 'water');
      return out;
    }
    const b = t.b; if (!b) return null;
    const d = C.buildings[b.type];
    if (d.source) powerFrom(b, true);
    if (b.type === 'pole' || d.kind === 'trap') {
      if (b.connected) add(chainUp(b).reverse().map(wpt), 'power');
      if (b.type === 'pole') powerFrom(b, false);
    }
    if (b.type === 'filter') {
      const src = G.powerNodes().filter((n) => n.src || C.buildings[n.type] && C.buildings[n.type].source).sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y))[0];
      if (src) add([wpt(src), wpt(b)], 'power', false);
      waterFrom(b);
    }
    if (b.type === 'pipe') { if (b.connected) add(chainUp(b).reverse().map(cpt), 'water', false); waterFrom(b); }
    if (b.type === 'refinery') {
      add([wpt(b), wpt({ x: C.rocketPad.x, y: C.rocketPad.y + 1 })], 'fuel');
      for (const g of blds.filter((q) => q.type === 'generator')) add([wpt(b), wpt(g)], 'fuel');
    }
    return out;
  }
  function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); return L; }
  function pointAt(pts, s) {
    for (let i = 1; i < pts.length; i++) {
      const l = dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      if (s <= l || i === pts.length - 1) { const k = l ? Math.min(1, s / l) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; }
      s -= l;
    }
    return pts[pts.length - 1];
  }
  let flowKey = '', flowCache = null, flowT = 0;
  H.drawBoard = function (ctx, clock, hover, tool) {
    if (!hover || tool || bookMode || (G.phase !== 'day' && G.phase !== 'night')) { flowKey = ''; return; }
    const key = hover.x + ',' + hover.y + '|' + G.bver + '|' + G.crops().length;
    if (key !== flowKey) { flowKey = key; flowCache = flowsFor(hover.x, hover.y); flowT = clock; }
    const flows = flowCache; if (!flows || !flows.length) return;
    const age = Math.min(1, (clock - flowT) / 0.35); // 線が伸びていくアニメ
    ctx.save();
    for (const f of flows) {
      const [col, rgb] = COLS[f.kind], L = polyLen(f.pts), shown = L * age;
      // 下の線(のびていく)
      const line = (w, a) => {
        ctx.strokeStyle = `rgba(${rgb},${a})`; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(f.pts[0][0] + 0.5, f.pts[0][1] + 0.5);
        let s = 0;
        for (let i = 1; i < f.pts.length; i++) { const l = dist(f.pts[i - 1][0], f.pts[i - 1][1], f.pts[i][0], f.pts[i][1]); if (s + l > shown) { const p = pointAt(f.pts, shown); ctx.lineTo(p[0] + 0.5, p[1] + 0.5); break; } ctx.lineTo(f.pts[i][0] + 0.5, f.pts[i][1] + 0.5); s += l; }
        ctx.stroke();
      };
      line(3, 0.18); line(1, 0.55);
      // 流れる点
      const gap = 7, off = (clock * 20) % gap;
      for (let d = off; d < shown; d += gap) {
        const p = pointAt(f.pts, d), x = Math.round(p[0]), y = Math.round(p[1]);
        ctx.fillStyle = '#1a1028'; ctx.fillRect(x - 2, y - 1, 4, 3); ctx.fillRect(x - 1, y - 2, 3, 4);
        ctx.fillStyle = col; ctx.fillRect(x - 1, y - 1, 3, 2); ctx.fillRect(x, y - 2, 1, 4);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y - 1, 1, 1);
      }
      // 行き先で輪が広がる
      if (f.end && age >= 1) {
        const e = f.pts[f.pts.length - 1], k = (clock * 1.4) % 1;
        ctx.strokeStyle = `rgba(${rgb},${0.95 * (1 - k)})`; ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(e[0] - 4 - k * 5) + 0.5, Math.round(e[1] - 4 - k * 5) + 0.5, Math.round(8 + k * 10), Math.round(8 + k * 10));
      }
    }
    ctx.restore();
  };
  H.flowsFor = flowsFor; // テスト用

  // =====================================================================
  // 4b. 夕方・朝のまとめカード
  // =====================================================================
  const card = el('div', 'pcard hidden', stage);
  let cardT = 0, cardHover = false, cardShowAt = -1, cardHtml = '';
  card.onmouseenter = () => (cardHover = true); card.onmouseleave = () => (cardHover = false);
  card.onclick = () => { cardT = 0; };
  function queueCard(html, delay) { cardHtml = html; cardShowAt = delay; }
  let night = null; // 夜のはじめの記録
  const row = (ic, t, cls) => `<div class="pr ${cls || ''}">${ic}<span>${t}</span></div>`;
  function duskCard() {
    const cnt = {}; for (const k of G.spawnQueue) cnt[k] = (cnt[k] || 0) + 1;
    const traps = G.traps(), on = traps.filter((b) => b.connected).length, off = traps.length - on;
    const demand = G.nightDemand(), pw = Math.floor(G.power), crops = G.crops().filter((c) => c.fsm.state !== 'eaten').length;
    const rk = G.rocket.fsm.state === 'away' ? row(I('rocket'), `ロケット: ${G.rocket.market.name}から あと${G.rocket.daysLeft}日`) : '';
    return `<div class="ph"><i class="moonI"></i><b>${G.day}日目の夜</b><small>こうなるメモ</small></div>` +
      row('', `<span class="foes">${Object.entries(cnt).map(([k, n]) => `${SP(k + '.walk', 'mini')}×${n}`).join(' ')}</span> が左から来る`, G.bossAlive ? 'bad' : '') +
      row(I('attack'), traps.length ? `ワナ ${on}台が動く` + (off ? ` / <em>${off}台は電線なし</em>` : '') : '<em>ワナが1台もない!</em>', traps.length && !off ? 'good' : 'bad') +
      row(I('power'), `電力 ${pw}(今夜ワナが使う ≈${demand})`, pw >= demand ? 'good' : 'warn') +
      row(I('harvest'), crops ? `作物 ${crops}マス … バッタがにおいで寄ってくる` : '作物なし') +
      (SF.dice && SF.dice.cardRow ? SF.dice.cardRow(row) : '') + rk + `<div class="pnext">朝になると: 作物が育つ(浄水 −${G.crops().filter((c) => !c.dry && c.fsm.state !== 'eaten').length})</div>`;
  }
  function morningCard() {
    const n = night; if (!n) return '';
    const hpLost = n.hp - G.houseHp;
    const grew = G.crops().filter((c) => n.days.has(c) && c.days > n.days.get(c)).length;
    const ripe = G.crops().filter((c) => c.fsm.state === 'grown' || c.fsm.state === 'ripe').length;
    const dry = G.crops().filter((c) => c.dry).length;
    const gen = G.count('solar') * C.buildings.solar.gen;
    const todo = [];
    if (ripe) todo.push(G.bulkTargets(false).length > 1 ? '完熟の野菜は<b>【まとめて収穫】</b>(G)でいっぺんに' : '育った作物を<b>ダブルクリックで収穫</b>');
    if (G.storage.length + ripe > 0 && G.rocket.fsm.state === 'idle') todo.push('<b>ロケット</b>で売る');
    if (dry) todo.push('水が届かない畑に<b>パイプ</b>');
    if (G.isBossDay()) todo.push('今夜は<b>ボス</b>!ワナを増やす');
    if (!todo.length) todo.push('畑を広げて、ワナを増やす');
    return `<div class="ph"><i class="sunI"></i><b>${G.day}日目の朝</b><small>きのうの夜の結果</small></div>` +
      row(I('kill'), `${n.kills}匹 やっつけた(+${n.reward}C)`, 'good') +
      row(I('hp'), hpLost > 0 ? `母屋 −${hpLost}(のこり ${G.houseHp})` : '母屋は無傷!', hpLost > 0 ? 'bad' : 'good') +
      (n.eaten ? row(I('harvest'), `作物が ${n.eaten}マス 食べられた…`, 'bad') : '') +
      (n.sale ? row(I('rocket'), `ロケットが帰還!売上 +${n.sale}C`, 'gold') : '') +
      row(I('water'), `${grew}マス 育った(浄水 −${grew})` + (dry ? ` / <em>${dry}マス水なし</em>` : ''), grew ? 'good' : '') +
      row(I('power'), `電力 +${gen}(ソーラー)` + (ripe ? ` ・ 収穫できる ${ripe}マス` : '')) +
      `<div class="pnext">今日やること: ${todo.join(' → ')}</div>`;
  }

  // =====================================================================
  // 4c. はじめて起きた時の小さなヒント(1回だけ。localStorage に覚える)
  // =====================================================================
  const hintEl = el('div', 'fhint hidden', stage);
  let seen = {}; try { seen = JSON.parse(store.get('hints') || '{}') || {}; } catch (e) { seen = {}; }
  let hintQ = [], hintCur = null;
  const HINTS_ON = !AUTO || Q.has('hints');
  function hint(id, text, at) {
    if (!HINTS_ON || seen[id] || hintQ.some((h) => h.id === id) || (hintCur && hintCur.id === id)) return;
    hintQ.push({ id, text, at, t: 0, wait: 0 });
  }
  hintEl.onclick = () => { if (hintCur) hintCur.t = 99; };
  H.resetHints = () => { seen = {}; store.set('hints', '{}'); };
  function drawHint(dt) {
    // 待ちすぎたヒントは捨てる(その場所はもう関係ないので)。見せた時に「見た」と覚える → 次に起きた時にまた出る
    for (const h of hintQ) h.wait += dt;
    hintQ = hintQ.filter((h) => h.wait < 6);
    if (!hintCur && hintQ.length && !bookMode) {
      hintCur = hintQ.shift(); seen[hintCur.id] = 1; store.set('hints', JSON.stringify(seen));
      hintEl.innerHTML = `<span>${hintCur.text}</span>`; sfx('ui_hover', { volume: 0.4 });
    }
    if (!hintCur) { if (hintEl.className !== 'fhint hidden') hintEl.className = 'fhint hidden'; return; }
    hintCur.t += dt;
    const life = 4;
    if (hintCur.t > life || bookMode) { hintCur = null; hintEl.className = 'fhint hidden'; return; }
    const at = typeof hintCur.at === 'function' ? hintCur.at() : hintCur.at;
    if (!at) { hintCur = null; return; }
    const r = tileRect(at[0], at[1]), s = S();
    const below = r.y < 60 * s;
    hintEl.className = 'fhint' + (below ? ' below' : '') + (hintCur.t > life - 0.4 ? ' out' : '');
    const hw = (hintEl.offsetWidth || 80 * s) / 2 + 4;
    hintEl.style.left = Math.max(hw, Math.min(C.W * s - hw, r.x + r.w / 2)) + 'px';
    hintEl.style.top = (below ? r.y + r.h + 3 * s : r.y - 2 * s) + 'px';
  }

  // =====================================================================
  // ゲームのイベント
  // =====================================================================
  const BHINT = {
    solar: '毎朝 電力+' + C.buildings.solar.gen + '!', battery: '貯められる電力+' + C.buildings.battery.cap + '!(発電はしないメモ)', filter: '電力2 → 浄水8。青い範囲に水やり', pipe: '水の届く範囲を延ばすメモ',
    pole: '電線を' + C.wireRange + 'マス延ばすメモ', fence: '歩く敵は通れない!となりの柵とつながるメモ', arrow: '矢印の向きへ1マス押し戻す!向きはクリックで変えるメモ', uturn: 'のった敵は回れ右!前の曲がり角まで戻る', mochi: 'ぺたっ!のった敵がジタバタ(一晩' + C.buildings.mochi.charges + '回)', refinery: '野菜 → 燃料(ロケット・発電機用)', generator: '夜に電力が足りない時、燃料を燃やす',
  };
  G.on(function (type, d) {
    switch (type) {
      case 'night': {
        night = { hp: G.houseHp, kills: 0, reward: 0, eaten: 0, sale: 0, days: new Map(G.crops().map((c) => [c, c.days])) };
        if ((!AUTO || Q.has('cards')) && !G.diceWait) queueCard(duskCard(), 1.5); // サイコロを振る夜は振ったあと(diceDone)
        hint('enemyIn', '敵はここから来るメモ!', [0.6, C.path[0][1]]);
        break;
      }
      case 'kill': if (night) { night.kills++; night.reward += d.reward || 0; } { const e = d.e; hint('kill', '倒すとお金!5体ごとに肥し', [e.x - 0.5, e.y - 0.5]); } break;
      case 'eaten': if (night) night.eaten++; hint('eaten', '食べられた!ワナで守るメモ', [d.c.x, d.c.y]); break;
      case 'houseHit': hint('house', '母屋のHPが0でおしまい!', [C.house.x + 0.5, C.house.y]); break;
      case 'boss': hint('boss', '女王イナゴ!HPがすごく多いメモ', () => (d.e && d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'rocketLand': if (night) night.sale = d.amount || 0; hint('land', 'お金になって帰ってきた!', [C.rocketPad.x, C.rocketPad.y]); break;
      case 'rocketLaunch': hint('launch', `${G.rocket.daysLeft}日後にお金になって帰るメモ`, [C.rocketPad.x, C.rocketPad.y]); break;
      case 'clone': hint('clone', 'ロボが増えた!AP+' + C.apClone, [C.cloner.x, C.cloner.y]); break;
      case 'fertile': hint('fertile', '倒れた敵で土が肥えた!', [d.x, d.y]); break;
      case 'fenceHit': hint('fenceHit', '柵をかじってる!止まってる今がチャンス', [d.b.x, d.b.y]); break;
      case 'fenceBreak': hint('fenceBreak', '柵がこわれた…昼にまた建てるメモ', [d.b.x, d.b.y]); break;
      case 'spawn': if (d.e && d.e.kind === 'beetle') hint('beetle', 'かたいビートル!弱点はかかし灯台の光', () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null));
        else if (d.e && (d.e.kind === 'chicken' || d.e.kind === 'cow')) hint('sp_' + d.e.kind, (d.e.kind === 'chicken' ? '宇宙ニワトリ' : '宇宙ウシ') + '!倒すと運がよければ家畜に', () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'floorPush': hint('floorPush', 'ボヨーン!押し戻した(同じ敵には一晩1回)', () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'floorUturn': hint('floorUturn', '回れ右!前の曲がり角まで戻るメモ', () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'floorStick': hint('floorStick', 'トリモチでジタバタ!今のうちメモ', () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'tame': hint('tame', '家畜になった!昼に芝生へ放すメモ', [d.e.x - 0.5, d.e.y - 1]); break;
      case 'release': hint('release', '毎朝 卵・牛乳をくれるメモ', [d.x, d.y]); break;
      case 'produce': hint('produce', 'ロケットで野菜と一緒に売れるメモ', [d.a.x, d.a.y]); break;
      case 'flip': hint('flip', 'ひっくり返った!今なら装甲0・ダメージ×' + C.beetleFlip.dmgMult, () => (d.e.hp > 0 ? [d.e.x - 0.5, d.e.y - 1] : null)); break;
      case 'heavy': hint('heavy', 'ロボの範囲の外は AP 2…持ち場を動かすと楽メモ', [d.x, d.y]); break;
      case 'robotHome': hint('robotHome', 'ここが新しい持ち場!まわりは AP 1', [d.x, d.y]); break;
      case 'breedPoint': hint('breedPoint', '品種改良ポイント!上の【品種】(K)で性質を変えられる', [d.x, d.y]); break;
      case 'morning': {
        if (!d.first && (!AUTO || Q.has('cards'))) queueCard(morningCard(), 2.1);
        night = null;
        const ripe = G.crops().find((c) => c.fsm.state === 'ripe'); if (ripe) hint('ripe', G.bulkTargets(false).length > 1 ? '完熟!【まとめて収穫】(G)で全部いっぺんに' : '完熟!ダブルクリックで収穫、タネが増える', [ripe.x, ripe.y]);
        else { const gr = G.crops().find((c) => c.fsm.state === 'grown'); if (gr) hint('grown', '育った!ダブルクリックで収穫', [gr.x, gr.y]); }
        const dry = G.crops().find((c) => c.dry); if (dry) hint('dry', '水が届いてない…育たないメモ', [dry.x, dry.y]);
        break;
      }
      case 'diceDone': if (d.ui && G.phase === 'night' && (!AUTO || Q.has('cards'))) queueCard(duskCard(), 0.6); break;
      case 'newRun': cardT = 0; cardShowAt = -1; hintQ = []; hintCur = null; night = null; break;
      case 'work': {
        const at = [d.x, d.y];
        if (d.tool === 'build' && d.b) {
          const k = C.buildings[d.b.type].kind;
          if (k === 'trap') { if (d.b.connected) hint('trapOn', '電線OK!夜に電気で動くメモ', at); else hint('trapOff', '電線が届いてない…動かないメモ', at); }
          else if (BHINT[d.b.type]) hint('b_' + d.b.type, BHINT[d.b.type], at);
        }
        if (d.tool === 'till') hint('till', 'ふつう土になった!タネがまける', at);
        if (d.tool === 'plant') { const c = G.tile(d.x, d.y).c; if (c && c.dry) hint('plantDry', '水が届かない!育たないメモ', at); else hint('plant', '毎朝 浄水1 を飲んで育つメモ', at); }
        if (d.tool === 'harvest') hint(d.ripe ? 'harvRipe' : 'harv', d.ripe ? '完熟!タネが増えた' : '倉庫へ!ロケットで売るとお金', at);
        if (d.tool === 'fert') hint('fert', '土が1段階よくなった!', at);
        break;
      }
    }
  });

  // ---- はじめる(タイトル / もう一度) ----
  H.onStart = function () {
    if (AUTO) return;
    const wantTut = store.get('tut_done') !== '1';
    const go = () => { if (wantTut) TUT.start(); };
    if (store.get('intro_seen') !== '1') H.openIntro(go); else go();
  };
  H.resetAll = () => { ['intro_seen', 'tut_done', 'help_seen'].forEach((k) => store.set(k, '')); H.resetHints(); };

  // ---- キー(説明を開いている時は、ゲームのキーより先に受け取る) ----
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const k = e.key;
    if (bookMode === 'intro') {
      if (k === 'ArrowRight' || k === 'Enter' || k === ' ') turn(1);
      else if (k === 'ArrowLeft') turn(-1);
      else if (k === 'Escape') closeBook();
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (bookMode === 'help') {
      if (k === 'Escape' || k === 'h' || k === 'H') closeBook();
      else if (/^[1-4]$/.test(k)) { tab = TABS[+k - 1][0]; renderHelp(); }
      else if (k === 'ArrowRight' || k === 'ArrowLeft') { const i = TABS.findIndex((t) => t[0] === tab); tab = TABS[(i + (k === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0]; renderHelp(); }
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if ((k === 'h' || k === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) { H.openHelp(); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---- 毎フレーム ----
  // game-ui.js のループから毎フレーム呼ばれる(dt は実時間の秒)
  H.frame = function (dt) {
    try {
      if (TUT.active) {
        const h = ui().hover, f = hoverTile();
        if (h && f && h.x === f[0] && h.y === f[1] && !ui().tool) hoverT += dt; else hoverT = Math.max(0, hoverT - dt * 0.5);
        TUT.check();
      }
      drawLayer(dt);
      drawHint(dt);
      // 夜: 電力切れで止まったワナ
      if (G.phase === 'night') { const sh = G.traps().find((b) => b.shut); if (sh) hint('shut', '電力切れで止まった…蓄電池を増やすメモ', [sh.x, sh.y]); }
      // まとめカード
      if (cardShowAt >= 0 && !bookMode) { cardShowAt -= dt; if (cardShowAt < 0) { card.innerHTML = cardHtml + '<small class="pclose">クリックでとじる</small>'; card.className = 'pcard in'; cardT = 6.5; } }
      if (cardT > 0) { if (!cardHover && !bookMode) cardT -= dt; if (cardT <= 0) card.className = 'pcard out'; }
      if (G.phase === 'title' || G.phase === 'over' || (G.phase === 'reward' && cardT > 0)) { if (cardT > 0) { cardT = 0; card.className = 'pcard hidden'; } }
    } catch (err) { (SF.errors || []).push(String((err && err.stack) || err)); }
  };
})();
