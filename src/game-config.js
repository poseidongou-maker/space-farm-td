// ゲームの数値設定(DESIGN_SUMMARY.md の仮の数値)。調整はこのファイルだけで行えるようにしている。
window.SF = window.SF || {};
SF.CFG = {
  // ---- 画面と盤面 ----
  W: 480, H: 270,             // 内部解像度
  TILE: 16,                   // 1マスのピクセル
  COLS: 30, ROWS: 14,         // 盤面のマス数
  TOP: 24,                    // 盤面の上の余白(HUD の分)
  // ---- 操作 ----
  // menuStyle: マスを左クリック(タップ)した時のアクションメニュー。
  //   'ring' = まわりに丸く並ぶリングコマンド(ホイール / ← → / マウスを乗せて回す、前のアイコンを Enter・クリックで実行。src/game-ring.js)
  //   'list' = 今までの縦の一覧とサブメニュー(src/game-menu.js)。URL の ?menu=list / ?menu=ring でも切り替えられる
  ui: { menuStyle: 'ring' },

  // ---- 地形 ----
  // 敵の通り道(マス座標の折れ線)。左端から母屋へ。
  path: [[0, 7], [6, 7], [6, 3], [14, 3], [14, 10], [22, 10], [22, 7], [26, 7]],
  house: { x: 27, y: 6 },     // 母屋(2x2マス)の左上
  rocketPad: { x: 28, y: 2 }, // ロケット発射台(1x2マス)の上側
  cloner: { x: 26, y: 2 },    // 複製機(クローン作成で使う、最初から置いてある)
  guide: { x: 25.6, y: 5.0 }, // 解説ロボ「メモリ」の浮遊位置
  water: [[3, 11], [4, 11], [3, 12], [4, 12], [5, 12], [10, 0], [11, 0]], // 池(飾り、何も置けない)
  // 最初から「ふつう土」になっているマス(家の近く)
  startPlain: [[23, 4], [24, 4], [23, 5], [24, 5], [25, 8], [25, 9], [26, 9], [24, 12], [25, 12]],

  // ---- 開始状態 ----
  start: {
    money: 200,               // お金C(設計は150。1日目にワナまで置けるよう仮に200)
    power: 10,                // 蓄えた電力
    water: 0,                 // 浄水
    fert: 1,                  // 肥料
    fuel: 10,                 // 燃料
    houseHp: 20,              // 母屋HP
    seeds: { turnip: 10, corn: 6, tomato: 0, melon: 0 },
    unlockedTraps: ['sprinkler', 'scarecrow'], // トラクター砲は報酬で解放
    // 最初から建っている施設 [種類, x, y](母屋の近く、道の上ではない所)。1日目の朝から発電・浄水する
    buildings: [['solar', 26, 5], ['filter', 24, 6]],
  },

  // ---- AP と電力 ----
  apFirst: 6,                 // ロボ1体目のAP
  apClone: 4,                 // クローン1体ごとのAP
  freeAp: ['harvest', 'repair', 'home', 'untill'], // AP を使わない行動(収穫はロボの範囲の外でも 0AP。柵の修理はお金だけ。ロボの持ち場を動かすのもただ)
  robotPowerPerDay: 2,        // ロボ1体が1日に使う電力
  housePowerCap: 12,          // 母屋だけで貯められる電力(10→12: 朝にロボとろ過装置が4使っても、夜のワナに8残る)
  wireRange: 4,               // 電源・電柱から電線が届くマス数
  trapPowerPeriod: 60,        // 夜の電力: この秒数でワナの「夜の電力」を1回分消費。1晩で使うのは1回分まで(長い夜でも表の値まで)
  waterCap: 99,               // 浄水の上限

  // ---- 土 ----
  soilNames: ['荒れ地', 'ふつう土', '栄養土', '特上土'],
  soilTiles: ['waste', 'plain', 'rich', 'best'],
  poorSoilMult: 0.7,          // 好みより悪い土で育てた野菜の売値倍率
  harvestSoilMin: 1,          // 収穫でやせても、これより下がらない(1=ふつう土)
  harvestSeeds: 1,            // 収穫するとタネがこれだけ戻る(完熟ならさらに ripeSeeds)。すぐ収穫してもタネが尽きないように

  // ---- 作物(成長日数 / 売値 / 好む土 / 完熟収穫で harvestSeeds に足して取れるタネ) ----
  crops: {
    turnip: { name: 'ルナカブ',         days: 1, price: 18,  soil: 1, ripeSeeds: 2 },
    corn:   { name: 'スターコーン',     days: 2, price: 50,  soil: 1, ripeSeeds: 2 },
    tomato: { name: 'ネビュラトマト',   days: 3, price: 90,  soil: 2, ripeSeeds: 2 },
    melon:  { name: 'クリスタルメロン', days: 5, price: 230, soil: 3, ripeSeeds: 1 },
    // ---- 品種合成(src/game-fusion.js)で生まれる「かけあわせ」。parents = 親の2つ。合成に成功するとタネがもらえる(最初はタネ0・見えない)。
    //   ぞろ目の時は「黄金の〜」(売値 ×fusion.goldMult。下の for で作る)。品種改良もできる
    kabucorn:  { name: 'カブコーン',   days: 1, price: 30,  soil: 1, ripeSeeds: 2, hybrid: true, parents: ['turnip', 'corn'] },
    tomakabu:  { name: 'トマカブ',     days: 2, price: 62,  soil: 1, ripeSeeds: 2, hybrid: true, parents: ['turnip', 'tomato'] },
    tomacorn:  { name: 'トマコーン',   days: 2, price: 78,  soil: 2, ripeSeeds: 2, hybrid: true, parents: ['corn', 'tomato'] },
    kabumelon: { name: 'メロカブ',     days: 3, price: 120, soil: 2, ripeSeeds: 1, hybrid: true, parents: ['turnip', 'melon'] },
    melocorn:  { name: 'メロコーン',   days: 3, price: 140, soil: 2, ripeSeeds: 1, hybrid: true, parents: ['corn', 'melon'] },
    tomamelon: { name: 'トマメロン',   days: 4, price: 200, soil: 3, ripeSeeds: 1, hybrid: true, parents: ['tomato', 'melon'] },
  },

  // ---- 品種合成(src/game-fusion.js)。ちがうタネ2種類を合わせて、サイコロ2つの合計が target 以上なら成功(AP 0・昼だけ)。
  //   出目はシードと合成の回数から前もって決まる(クリックのタイミングでは変わらない。&fuse=6,6 か &dice=6,6 で固定)
  //   ぞろ目(2-2〜5-5)は必ず成功 + 特典(タネ +bonusSeeds か「黄金の」品種)、6-6 は両方。1-1 はずっこけ失敗だけどタネは全部戻る
  fusion: {
    yield: 2,                 // 成功でもらえるタネ
    bonusSeeds: 2,            // ぞろ目の特典: タネがさらに +2
    goldMult: 1.5,            // 黄金の品種の売値倍率
    failBack: 0.5,            // 失敗した時に戻るタネ(使った数 ×この割合、切り捨て)
    dudsPerFert: 3,           // 失敗でもらえる「しなびたタネ」がこの数たまると肥料1に
    // id = 生まれる作物。use = 親のタネを何個ずつ使うか、money = 費用、target = 成功に必要な合計
    recipes: [
      { id: 'kabucorn',  use: [2, 2], money: 15, target: 5 },
      { id: 'tomakabu',  use: [2, 1], money: 25, target: 6 },
      { id: 'tomacorn',  use: [2, 1], money: 30, target: 7 },
      { id: 'kabumelon', use: [2, 1], money: 40, target: 8 },
      { id: 'melocorn',  use: [2, 1], money: 45, target: 8 },
      { id: 'tomamelon', use: [1, 1], money: 60, target: 9 },
    ],
  },

  // ---- 品種改良(src/game-breed.js)。作物の品種ごとに、収穫した数で「熟練度」がたまり、しきい値ごとにポイント1。
  // ポイント1つで4つの軸のどれかを1段階どちらかへ(AP は使わない)。次にまくタネから性質と名前が変わる。ランごとにリセット(研究ポイントとは別)。
  breed: {
    xpHarvest: 1,             // 1回の収穫でたまる熟練度
    xpRipe: 1,                //   完熟ならさらに +1
    priceBonus: 0.05,         // 品種改良のごほうび: ポイントを1つ使うごとに、その品種の売値 +5%(どの軸・どちら側でも。軸の効果に足し算)
    thresholds: [3, 7, 12, 20, 30, 45, 65, 90, 120, 160], // 熟練度がこの値に届くたびにポイント +1(累計)
    maxLevel: 3,              // 1つの軸は -3〜+3(やや / ふつう / とても)
    degree: ['', 'やや', '', 'とても'], // 段階ごとの言葉(1=やや大きい、2=大きい、3=とても大きい)
    nameMax: 2,               // 名前につける形容詞の数(強い順。同じなら axes の順)
    // 軸: a = 左(レベルがマイナス・◀)、b = 右(プラス・▶)。並びはパネルの上からの順で、名前につける時の優先順(大きさ・重さ・味・渋さ)
    axes: [
      { id: 'size',   a: '小さい', b: '大きい' },
      { id: 'weight', a: '軽い',   b: '重い' },
      { id: 'taste',  a: '辛い',   b: '甘い' },
      { id: 'astr',   a: '渋い',   b: '淡い' },
    ],
    // 1段階あたりの効果(段階ぶん足し算)。どちらの側も「いいこと1つ・困ること1つ」
    //   price: 売値 +割合 / grow: 育つ日数 −割合(四捨五入、最低1日)/ smell: バッタがにおう距離 +マス(この作物だけ)
    //   eat: 虫が食べる時間 +割合 / load: ロケットに積む重さ +割合(積める量は重さの合計 rocket.capacity まで)
    //   crow: カラスのきらい度(ワナ何個ぶん守られているように見えるか。crowIgnore 以上ならカラスは来ない)
    //   soil: 土が合わない時の売値 poorSoilMult に +(1 まで)
    effects: {
      size:   { a: { grow: 0.2, price: -0.05 },  b: { price: 0.10, smell: 0.5 } },   // 小さい ⇔ 大きい
      weight: { a: { load: -0.15, eat: -0.12 },  b: { eat: 0.35, load: 0.2 } },     // 軽い ⇔ 重い
      taste:  { a: { smell: -1, price: -0.05 },  b: { price: 0.07, smell: 1 } },    // 辛い ⇔ 甘い
      astr:   { a: { crow: 1.5, price: -0.05 },  b: { soil: 0.1, crow: -0.5 } },    // 渋い ⇔ 淡い
    },
    crowIgnore: 4.5,          // crow がこれ以上(渋い+3)ならカラスはその作物をねらわない
    look: { size: 0.1 },      // 見た目: 大きさ1段階で 10% 大きく(+)/小さく(−)描く
  },

  // ---- 建物 ----
  // kind: facility=施設 / trap=ワナ / pole=電柱
  buildings: {
    solar:     { name: 'ソーラー発電所', kind: 'facility', cost: 80,  gen: 12, source: true, note: '朝に電力+12' }, // 8→12: 蓄電池を建てたら夜の電力がちゃんと増えるように
    battery:   { name: '蓄電池',         kind: 'facility', cost: 60,  cap: 20, source: true, note: '貯められる電力+20(発電はしない。電気を作るのはソーラー)' },
    filter:    { name: '水ろ過装置',     kind: 'facility', cost: 70,  power: 2, water: 8, note: '電力2/日で浄水+8/日。4マス以内の畑に水やり' },
    refinery:  { name: '精製機',         kind: 'facility', cost: 100, note: '野菜→燃料' },
    generator: { name: '燃料発電機',     kind: 'facility', cost: 120, fuelToPower: 6, maxFuelPerNight: 3, source: true, note: '夜、足りない時に燃料1→電力6' },
    pole:      { name: '電柱',           kind: 'pole',     cost: 15,  note: '電線を4マス延ばす' },
    pipe:      { name: 'パイプ',         kind: 'pipe',     cost: 10,  note: '水やりの届く範囲を4マス延ばす' },
    // 柵: 歩く敵(バッタなど)が通れない壁。敵はよけて回り道するか、かじって壊す(hp が 0 で壊れて通れるようになる)。カラスは飛びこえる。
    //   となりの柵とつながって描く(オートタイル)。昼に【修理】で hp が全回復(repairCost C、AP なし)
    fence:     { name: '柵',             kind: 'fence',    cost: 10,  hp: 30, repairCost: 4, note: '歩く敵が通れない壁。かじられると壊れる(耐久30)。カラスは飛びこえる' },
    // ---- 床のワナ(移動制御。src/game-critters.js)。道の上だけに置けるパネル(道はふさがない)。バネじかけなので電気はいらない。
    //   1マス矢印・Uターン矢印は「動かすワナ」: 1つのパネルは同じ敵に一晩に1回だけ(パネルごとに1回ずつ。押し合っても必ず終わり、母屋まで来られる)。女王イナゴは重すぎて動かない。
    //   radar = レーダーチャートの評価値(足止め・範囲など、0〜5)。飛ぶ敵(カラス)は床にふれないので効かない
    arrow:     { name: '1マス矢印',      kind: 'floor', effect: 'push',  cost: 15, radar: { slow: 2, area: 0.8 }, note: '敵を矢印の向きへ1マス押し戻す(ボヨーン!)。同じ敵にはこのパネルで一晩1回。向きは置いた後に変えられる' },
    uturn:     { name: 'Uターン矢印',    kind: 'floor', effect: 'uturn', cost: 35, radar: { slow: 4, area: 0.8 }, note: '敵がくるっと回れ右。来た道を前の曲がり角まで戻ってから、また進む。同じ敵にはこのパネルで一晩1回' },
    mochi:     { name: 'トリモチ',       kind: 'floor', effect: 'stick', cost: 20, time: 1.5, charges: 3, recatch: 4, bossMult: 0.35, radar: { slow: 3, area: 0.8 }, note: 'のった敵がモチにからまって1.5秒ジタバタ。一晩3回まで(朝に自動で張り直す)。同じ敵は4秒あけないとくっつかない' },
    // ---- ワナ(TRAP_STATS.md)。proj=弾の種類(演出)、slowTime=減速が続く秒数 ----
    //   antiAir = 飛ぶ敵(カラス)へのダメージ倍率(0 なら空に当たらない)、pierce = 無視できる装甲の量(貫通)
    sprinkler: { name: 'ジョウロ砲',     kind: 'trap', cost: 50,  dmg: 5,  interval: 1.0, range: 2, splash: 0, slow: 0,   nightPower: 1, antiAir: 1.5, pierce: 0, proj: 'drop',  projTime: 0.35, fx: 'fx.splash', note: '水鉄砲で1体ずつ攻撃。カラスに強い(対空×1.5)' },
    scarecrow: { name: 'かかし灯台',     kind: 'trap', cost: 40,  dmg: 0,  interval: 1.5, range: 2, splash: 0, slow: 0.3, nightPower: 1, antiAir: 1,   pierce: 0, proj: 'pulse', slowTime: 1.8, fx: 'fx.shock', flip: true, note: '光で周りの敵をまとめて遅くする(ダメージなし)。甲殻ビートルは目がくらんでひっくり返る(弱点!)' },
    tractor:   { name: 'トラクター砲',   kind: 'trap', cost: 120, dmg: 20, interval: 2.0, range: 3, splash: 1, slow: 0,   nightPower: 3, antiAir: 0.5, pierce: 2, proj: 'shell', projTime: 0.6, fx: 'fx.poison', note: '砲弾で範囲攻撃。装甲を2つらぬく。空には弱い(対空×0.5)' },
  },
  // ワナの強化(Lv1〜3)。costMul=建設費に対する強化費、dmg/rate=倍率、range/slow/splash=足し算
  trapLevels: [
    { lv: 1, costMul: 0,   dmg: 1,   rate: 1,    range: 0,   slow: 0,   splash: 0 },
    { lv: 2, costMul: 0.8, dmg: 1.5, rate: 1.15, range: 0.5, slow: 0.1, splash: 0.25 },
    { lv: 3, costMul: 1.2, dmg: 2.2, rate: 1.3,  range: 1,   slow: 0.2, splash: 0.5 },
  ],
  demolishRefund: 0.5,        // 撤去したときに戻るお金(建設費+強化費の割合)
  // レーダーチャートの評価値(0〜5)の計算に使う「5点満点の実数値」
  radarMax: { dmg: 25, rate: 2, range: 4, area: 1.5, slow: 0.5, air: 1.5, pierce: 3, power: 5 }, // power: この消費で省電力0点
  // 総合ランク: 8軸の平均がこの値以上なら S / A / B、それ未満は C
  radarRank: [['S', 3.0], ['A', 2.5], ['B', 1.8]],
  priorities: [['first', '先頭'], ['strong', '最強'], ['near', '最寄り']], // ワナの優先ターゲット
  defaultPriority: 'first',

  // ---- 遠い畑のルール(遠くの畑が得すぎないように) ----
  rules: {
    smellBase: 3,             // バッタが作物のにおいをかぎつける距離(マス)= 3 + 0.5×日、最大12
    smellPerDay: 0.5,
    smellMax: 12,
    waterReach: 4,            // ろ過装置・パイプから水やりが届くマス数(届かない作物は育たない)
    pipeLink: 4,              // パイプどうし・ろ過装置とパイプがつながる距離
    // ロボの作業範囲: ロボ(本体・クローン)ごとに「持ち場」があり、そこから robotRadius マス以内(たて・よこ・ななめ、
    // 9x9 の四角)の作業は AP 1。どのロボの範囲にも入っていないマスの作業は farExtraAp だけ多くかかる(AP 2。大変!)。
    // 持ち場は昼にロボのメニューの【持ち場を動かす】/ マスのメニューの【ロボの持ち場をここに】で自由に変えられる(AP なし)
    robotRadius: 4,
    farExtraAp: 1,
    // 持ち場の最初の位置(ロボの番号順。本体は母屋の左、クローンは道ぞいに広がるように)。置けない時はいちばん近い置けるマス
    robotHomes: [[25, 6], [19, 5], [18, 12], [11, 6], [8, 10], [3, 4], [13, 12], [2, 9]],
    // 道ばたの肥えた土: 敵が倒れた場所から fertileRadius マス以内の「ふつう土・栄養土」は、
    // fertileDeaths 体ぶん倒れるごとに土が1段階よくなる(特上土まで)。道ばたの畑は危ないけど、そのぶん肥える。
    fertileRadius: 1,
    fertileDeaths: 3,
  },

  // ---- 夜の速度 ----
  nightSpeeds: [1, 4, 8, 16],           // 夜の速度ボタン(キー 1 2 3 4)
  nightTempo: [1.0, 1.15, 1.25, 1.35],  // 速度ごとの BGM のテンポ倍率(SF.audio.setTempo)
  simStep: 1 / 60,                      // シミュレーションの固定ステップ(秒)。何倍速でも同じ結果になるように
  maxStepsPerFrame: 160,                // 1フレームで回すステップの上限(重い時はそれ以上を捨てる)

  // ---- 演出 ----
  juice: {
    shakeExplosion: 2.5,      // 画面のゆれ(ピクセル)
    shakeHouse: 3,
    shakeBoss: 5,
    typeSpeed: 40,            // メモリのセリフの文字送り(文字/秒)
    bossSlowMo: 1.1,          // 女王イナゴを倒した時のスローモーション(実時間の秒)
    slowMoScale: 0.3,         //   その間の時間の速さ
    rewardDelay: 2.4,         // シーズンクリアのバナーを見せてから報酬を出すまでの秒数
  },
  buildMenu: ['solar', 'battery', 'filter', 'pipe', 'refinery', 'generator', 'pole', 'sprinkler', 'scarecrow', 'tractor', 'fence', 'arrow', 'uturn', 'mochi'],
  // 床のワナの発動: 敵がパネルの中心からこの距離に来たら(マス)/ 押し戻しの演出の時間(秒)/ 動かすワナが効かない敵
  floor: { trigger: 0.3, pushTime: 0.4, noMove: ['queen'] },

  // ---- 資源の売り買い ----
  fertPrice: 15,              // 肥料の値段(市場で購入)
  fertPerKills: 5,            // 敵をこの数倒すごとに肥し1
  refine: { valuePerFuel: 10, maxItems: 5 }, // 売値10Cぶんで燃料1、1回で最大5個
  clone: { cost: 100, power: 10 },           // クローン作成(その場で完成。今日から働き、AP+apClone がすぐ増える)
  rocket: {
    capacity: 20, fuel: 3,    // 積める野菜の数 / 打ち上げ燃料
    markets: [
      { id: 'near',    name: '近所市場', days: 1, mult: 1.0 },
      { id: 'gourmet', name: 'グルメ星', days: 3, mult: 1.6 },
    ],
  },

  // ---- 敵 ----
  enemies: {
    // fenceDmg = 柵を1回かじった時のダメージ(fenceChewTime 秒ごと)。飛ぶ敵は柵を飛びこえる
    bug:    { name: 'スペースバッタ', hp: 20,  armor: 0, speed: 1.0, target: 'crop',  reward: 3,   dmg: 1, fenceDmg: 3 },
    beetle: { name: '甲殻ビートル',   hp: 80,  armor: 3, speed: 0.5, target: 'house', reward: 10,  dmg: 3, fenceDmg: 10 },
    crow:   { name: 'メテオカラス',   hp: 15,  armor: 0, speed: 1.5, target: 'crop',  reward: 4,   dmg: 1, fly: true },
    queen:  { name: '女王イナゴ',     hp: 420, armor: 0, speed: 0.4, target: 'house', reward: 100, dmg: 10, boss: true, fenceDmg: 30 },
    // 宇宙ニワトリ・宇宙ウシ: 倒すと tame の確率で家畜になる(livestock)
    chicken: { name: '宇宙ニワトリ', hp: 14, armor: 0, speed: 1.2,  target: 'crop',  reward: 3, dmg: 1, fenceDmg: 2, tame: 0.25 },
    cow:     { name: '宇宙ウシ',     hp: 55, armor: 0, speed: 0.45, target: 'house', reward: 8, dmg: 2, fenceDmg: 8, tame: 0.15 },
  },
  // ---- 甲殻ビートルの弱点: かかし灯台の光で目がくらんで、ひっくり返る ----
  // ひっくり返っている間(time 秒)は動けず、装甲 0・受けるダメージ ×dmgMult。起き上がってから cooldown 秒は、また光を浴びてもひっくり返らない
  beetleFlip: { time: 3, dmgMult: 1.5, cooldown: 6 },
  // ---- 柵と回り道 ----
  fenceChewTime: 0.6,         // 柵を1回かじるのにかかる秒数
  fenceDetour: 7,             // 回り道の計算: 柵のマスは「この数 + 残りHP/10」マスぶん遠いとみなす(回り道が長すぎるなら、かじって通る)
  armorMinRatio: 0.5,         // 装甲があっても最低この割合のダメージは通る(仮)
  hpPerDay: 0.12,             // 敵HP倍率 = (1 + 0.12×(日−1)) × (1 + hpLate×n + hpLate2×n²)
  hpLate: 0.25,               //   n = 1シーズン目のボスの日(7日目)から何日たったか。1シーズン目は n=0 でやさしく、
  hpLate2: 0.025,             //   2シーズン目から だんだん手ごわく(後ろのかっこ: 14日目 ×4.0、21日目 ×9.4。全体では ×10.2 / ×32)。収穫 AP 0・クローン即完成・柵で楽になった分 0.015→0.025
  bossEvery: 7,               // 7日ごとにボス
  spawnInterval: 1.4,         // 出現間隔(秒)
  eatTime: 1.5,               // 作物を食べるのにかかる秒数
  houseHitTime: 1.0,          // 母屋をかじるのにかかる秒数
  crowMaxEats: 2,             // カラスが食べる作物の数
  // 日ごとの敵の数
  wave(day) {
    const w = [];
    const bugs = 2 + Math.ceil(day * 0.7), beetles = day >= 3 ? Math.floor((day - 1) / 2) : 0, crows = day >= 3 ? Math.floor(day / 3) : 0;
    const L = this.livestock, chickens = day >= L.chickenFrom ? Math.min(L.chickenMax, 1 + Math.floor((day - L.chickenFrom) / 2)) : 0, cows = day >= L.cowFrom ? Math.min(L.cowMax, 1 + Math.floor((day - L.cowFrom) / 3)) : 0;
    for (let i = 0; i < bugs; i++) w.push('bug');
    for (let i = 0; i < beetles; i++) w.splice(Math.min(w.length, 2 + i * 3), 0, 'beetle');
    for (let i = 0; i < crows; i++) w.splice(Math.min(w.length, 1 + i * 2), 0, 'crow');
    for (let i = 0; i < chickens; i++) w.splice(Math.min(w.length, 3 + i * 3), 0, 'chicken');
    for (let i = 0; i < cows; i++) w.splice(Math.min(w.length, 5 + i * 4), 0, 'cow');
    if (day % this.bossEvery === 0) w.push('queen');
    return w;
  },
  // ---- 家畜(src/game-critters.js)。宇宙ニワトリ・宇宙ウシを倒すと、enemies.*.tame の確率で家畜になる(サイコロの「家畜の勘」で ×2)。
  //   家畜は緑の芝生のマスに放せる(昼・AP はふつうの作業と同じ。1マスに1匹)。毎朝 good を1つ作る。卵・牛乳はロケットで売れる(売値 goods.*.price)
  livestock: {
    chickenFrom: 3, chickenMax: 4,     // 何日目から来るか・1晩の最大数
    cowFrom: 4, cowMax: 3,
    kinds: { chicken: { name: 'ニワトリ', good: 'egg' }, cow: { name: 'ウシ', good: 'milk' } },
    goods: { egg: { name: '卵', price: 12 }, milk: { name: '牛乳', price: 28 } },
    tameMax: 0.6,                      // 家畜化の確率の上限
  },

  // ---- 運命のサイコロ(src/game-dice.js) ----
  // サイコロ2つの合計で今夜の敵の数が変わる。ぞろ目なら特典。出目はシード(G.seed と日)から前もって決めるので、
  // クリックのタイミングでは変わらない。?auto=… と Node のテストでは画面を出さずにすぐ決まる。URL の &dice=6,6 で出目を固定(デバッグ)。
  dice: {
    enabled: true,
    when: 'night',            // 'night' = 夜のはじめ(「夜がくる」のバナーのあと、敵が出る前)/ 'day' = 朝のバナーのあと(その夜の分を振る。1日目だけは夜)
    showAfter: 1.6,           // 夜のバナーを見せてからサイコロを出すまでの秒数(実時間)
    tutorialAutoThrow: 1.8,   // チュートリアル中は、この秒数で自動で投げる
    autoClose: 7,             // 結果を見せてから自動で閉じるまでの秒数(クリックですぐ閉じる)
    // 合計 → 今夜の敵の数の倍率(ボスは数に入れない。女王イナゴはかならず来る)。reward = 今夜の撃破賞金の倍率
    table: [
      { min: 2,  max: 4,  id: 'few',    label: '少ない', mult: 0.7, reward: 1.0, col: '#8affa0' },
      { min: 5,  max: 9,  id: 'normal', label: 'ふつう', mult: 1.0, reward: 1.0, col: '#ffd27a' },
      { min: 10, max: 12, id: 'many',   label: '多い!', mult: 1.3, reward: 1.25, col: '#ff7a7a' },
    ],
    // ぞろ目(2-2〜5-5)の特典。この中から1つ(出目と同じシードで決まる)
    bonuses: [
      { id: 'ap',      name: '早起きドリンク', desc: '明日の AP +2', ap: 2 },
      { id: 'money',   name: 'へそくり発見',   desc: 'お金 +(40 + 10×日)C', money: 40, moneyPerDay: 10 },
      { id: 'upgrade', name: 'ただで強化券',   desc: 'いちばん低いレベルのワナを1つ、ただで強化(なければお金)', upgrade: 1 },
      { id: 'fert',    name: '肥料の大袋',     desc: '肥料 +3', fert: 3 },
      { id: 'water',   name: '彗星の氷',       desc: '浄水 +12', water: 12 },
      { id: 'seed',    name: 'レアなタネ',     desc: 'ネビュラトマト×2 か クリスタルメロン×1', seeds: [['tomato', 2], ['melon', 1]] },
      { id: 'tame',    name: '家畜の勘',       desc: '今夜はニワトリ・ウシの家畜化チャンス ×2', tame: 2 },
    ],
    // 6-6 大当たり: 全部のせ
    jackpot: { id: 'jackpot', name: '大当たり!宇宙ジャックポット', desc: 'お金 +(100 + 20×日)C・明日の AP +3・肥料 +3・ワナ1つただで強化', money: 100, moneyPerDay: 20, ap: 3, fert: 3, upgrade: 1 },
    // 1-1 ピンゾロ: なぐさめ(敵はいちばん少ないので、実はちょっと当たり)
    pinzoro: { id: 'pinzoro', name: 'ピンゾロのなぐさめ', desc: 'ルナカブのタネ +3・肥料 +1', seeds: [['turnip', 3]], fert: 1, all: true },
  },

  // ---- 見張りロボ(夜)。動けるロボは夜になるといつも母屋の前で見張る(切り替えはない) ----
  guard: { dmg: 4, interval: 0.8, reach: 0.9, speed: 2.5, chase: 7 },
  robotSpeed: 8,              // 昼の移動速度(マス/秒、演出用)

  // ---- シーズン報酬(3択) ----
  rewards: [
    { id: 'tomato',  name: 'ネビュラトマトのタネ ×3', desc: '3日で育つ。栄養土が好き。売値90C', kind: 'seed', crop: 'tomato', n: 3 },
    { id: 'melon',   name: 'クリスタルメロンのタネ ×2', desc: '5日で育つ。特上土が好き。売値230C', kind: 'seed', crop: 'melon', n: 2 },
    { id: 'tractor', name: '新ワナ: トラクター砲', desc: 'ダメージ20・範囲攻撃・射程3', kind: 'trap', trap: 'tractor' },
    { id: 'price',   name: '遺物: 宇宙そろばん', desc: '売値 +10%(重ねがけ可)', kind: 'relic', relic: 'price', v: 0.1 },
    { id: 'ap',      name: '遺物: 早起きのネジ', desc: '毎日 AP +2', kind: 'relic', relic: 'ap', v: 2 },
    { id: 'range',   name: '遺物: 長い延長コード', desc: 'ワナの射程 +1', kind: 'relic', relic: 'range', v: 1, once: true },
    { id: 'fert',    name: '肥料ぶくろ', desc: '肥料 +5', kind: 'item', fert: 5 },
  ],
  researchPerBoss: 5,         // 研究ポイント = 生き延びた日数 + ボス撃破×5
};
// 黄金の品種(品種合成のぞろ目): かけあわせごとに「黄金の〜」を作る(売値 ×fusion.goldMult、ほかは同じ。絵は data/sprites.js の <id>_g)
for (const k of Object.keys(SF.CFG.crops)) {
  const c = SF.CFG.crops[k]; if (!c.hybrid) continue;
  SF.CFG.crops[k + '_g'] = Object.assign({}, c, { name: '黄金の' + c.name, price: Math.round(c.price * SF.CFG.fusion.goldMult), gold: true, base: k });
}
