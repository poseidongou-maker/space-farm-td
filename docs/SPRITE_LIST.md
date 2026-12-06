# スプライトとアニメ一覧

`python3 tools/sprite-gen/gen.py` で `data/sprites.js` と `docs/sprite_sheet.png`(全フレームの一覧画像)を作り直します。
origin はすべて下端の中央 `[幅/2, 高さ]`。動くアニメはすべて 8 フレーム前後(8〜10)にそろえ、間のポーズ(つぶれ・伸び・予備動作・余韻・葉やアンテナの揺れ)を描き足しています。1 回きりのアニメは fps を上げて、元の長さをほぼ保っています。止まっている絵(off・地面・アイコン)は 1 フレームのままです。「once」は `loop:false`(最後のフレームで止まり、states の `auto` が送られる)で、秒数はその長さです。

## states.js から参照されるもの + 追加分

| スプライトID | 名前 | サイズ | アニメ(フレーム数/fps) |
| --- | --- | --- | --- |
| robot | タガヤ1号(作業ロボ) | 16x16 | idle 8f/5fps, walk 8f/10fps, work 8f/12fps once 0.67s, charge 8f/5fps, guard 8f/6fps, punch 8f/16fps once 0.50s |
| clone | クローンロボ | 16x16 | idle 8f/5fps, walk 8f/10fps, work 8f/12fps once 0.67s, charge 8f/5fps, guard 8f/6fps, punch 8f/16fps once 0.50s |
| guide | メモリ(解説ロボ) | 16x16 | float 8f/6fps, talk 8f/10fps, alarm 8f/12fps, happy 8f/10fps once 0.80s |
| turnip | ルナカブ | 16x16 | seed 8f/6fps, sprout 8f/6fps, grown 8f/8fps, ripe 8f/6fps, eaten 8f/13fps once 0.62s |
| corn | スターコーン | 16x16 | seed 8f/6fps, sprout 8f/6fps, grown 8f/8fps, ripe 8f/6fps, eaten 8f/13fps once 0.62s |
| tomato | ネビュラトマト | 16x16 | seed 8f/6fps, sprout 8f/6fps, grown 8f/8fps, ripe 8f/6fps, eaten 8f/13fps once 0.62s |
| melon | クリスタルメロン | 16x16 | seed 8f/6fps, sprout 8f/6fps, grown 8f/8fps, ripe 8f/6fps, eaten 8f/13fps once 0.62s |
| bug | スペースバッタ | 16x16 | walk 8f/13fps, eat 8f/14fps, hit 8f/22fps once 0.36s, die 8f/12fps once 0.67s |
| beetle | 甲殻ビートル | 16x16 | walk 8f/11fps, eat 8f/12fps, hit 8f/22fps once 0.36s, die 8f/12fps once 0.67s |
| crow | メテオカラス | 16x16 | walk 8f/16fps, eat 8f/16fps, hit 8f/22fps once 0.36s, die 8f/12fps once 0.67s |
| queen | 女王イナゴ(ボス) | 32x32 | walk 8f/8fps, eat 8f/12fps, hit 8f/22fps once 0.36s, die 9f/10fps once 0.90s |
| sprinkler | ジョウロ砲 | 16x16 | off 1f/1fps, armed 8f/8fps, fire 8f/14fps once 0.57s |
| scarecrow | かかし灯台 | 16x16 | off 1f/1fps, armed 8f/7fps, fire 8f/14fps once 0.57s |
| tractor | トラクター砲 | 16x16 | off 1f/1fps, armed 8f/10fps, fire 8f/14fps once 0.57s |
| rocket | 出荷ロケット | 16x32 | idle 8f/4fps, launch 10f/8fps once 1.25s, land 10f/10fps once 1.00s |
| solar | ソーラー発電所 | 16x16 | off 1f/1fps, on 8f/8fps, busy 8f/10fps |
| battery | 蓄電池 | 16x16 | off 1f/1fps, on 8f/6fps, busy 8f/8fps |
| filter | 水ろ過装置 | 16x16 | off 1f/1fps, on 8f/8fps, busy 8f/10fps |
| refinery | 精製機 | 16x16 | off 1f/1fps, on 8f/8fps, busy 8f/10fps |
| cloner | クローン装置 | 16x16 | off 1f/1fps, on 8f/8fps, busy 8f/8fps |
| house | 母屋 | 32x32 | off 1f/1fps, on 8f/4fps, busy 8f/6fps |
| fx | エフェクト | 16x16 | spark 8f/18fps once 0.44s, splash 8f/16fps once 0.50s, poison 8f/14fps once 0.57s, coin 8f/12fps once 0.67s, dust 8f/18fps once 0.44s, harvest_pop 8f/16fps once 0.50s, muzzle 8f/26fps once 0.31s, explosion 8f/14fps once 0.57s, heal 8f/14fps once 0.57s, levelup 8f/12fps once 0.67s, shock 8f/18fps once 0.44s, smoke 8f/14fps once 0.57s |
| fx_big | 大エフェクト | 32x32 | explosion 10f/14fps once 0.71s, boss_die 10f/13fps once 0.77s |
| pole | 電柱 | 16x16 | off 1f/1fps, on 8f/8fps |
| generator | 燃料発電機 | 16x16 | off 1f/1fps, on 8f/12fps, busy 8f/16fps |
| pipe | 水道管 | 16x16 | off 1f/1fps, on 8f/16fps |
| tile | 地面 | 16x16 | waste, plain, rich, best, path, grass は1フレーム、water は 8f/4fps のループ(波紋が揺れる。states には無いが地面描画用)。オートタイル(となりとつながる地面、`tools/sprite-gen/autotile.py`): plain_auto / rich_auto / best_auto / path_auto / grass_auto は 5f(ケース 0 中身・1 外の角・2 左右のふち・3 上下のふち・4 内の角)、water_auto は 40f/4fps(波の位相×5+ケース)。game-ui.js がマスを 8x8 の 4 つに分け、角ごとに横・縦・ななめのとなりでケースを選んで 1/4 を写す(RPGツクールの A2 タイルと同じしくみ) |
| icons | UIアイコン | 8x8 | 下の25個(各1フレーム, loop, fps 1) |

## 動きのメモ

- **ロボ**: idle は 8 フレームで呼吸(頭が沈む)とアンテナの揺れ、6 フレーム目にまばたき。walk は 8 フレームで上下の揺れ・腕の振り・アンテナの遅れ・着地の土ぼこり。work は 構え → 振りかぶり → 振り下ろしと土しぶき → 戻り。punch は 溜め → 打撃(火花) → 反動 → 構えに戻る(0.5 秒で、見張りの攻撃間隔 0.8 秒より短い)。guard はバイザーのライトが左右に動く。
- **メモリ**: float は上下に浮きながら、下で少しつぶれ、上がるときに少し伸びる。happy は つぶれ → 跳ねる → キラキラ → 着地でつぶれる。
- **作物**: seed はタネがふくらみ芽先がのぞく、sprout は茎の先が先に揺れて葉が遅れてついてくる、grown は葉が先に揺れて茎があとからしなる(8 フレーム)。ripe は ぽんと伸び縮みしてから揺れ、キラキラが周りを回る(8 フレーム)。eaten は 引っぱられる → かじられて破片が飛ぶ → 残りがくずれる → 茎だけ残る。
- **敵**: hit は白く光ってのけぞる。die は 白く光る → 回る → ひっくり返る → つぶれる → 煙が固まりごと消えていく。bug は羽ばたいて跳ねる、beetle はどすどす歩いて土ぼこり、crow は 8 フレームで羽ばたく、queen は王冠・光る目・羽ばたき。
- **ワナ**: fire は 溜め(光る) → 発射の光 → 反動 → 水しぶき/光の輪/煙。tractor は発射後に煙が立ちのぼる。
- **施設**: solar は光がパネルを横切る、filter は泡が上る、refinery は煙突の煙が風で流れる、cloner はスキャンの光が上下する(busy ではロボが組み上がる)、house は窓のちらつきと煙突の煙。
- **ロケット**: idle はライトの点滅と蒸気。launch(10 フレーム)は 揺れ → 点火 → 上昇して画面の外へ → 煙が残って消える。land(10 フレーム)は 逆噴射で降りる → 砂ぼこり → 着地でつぶれる。

## エフェクト(fx / fx_big、すべて loop:false)

`fx`(16x16、すべて 8 フレーム、0.3〜0.7 秒): spark(火花)、splash(水しぶき)、poison(毒の泡)、coin(コイン)、dust(土ぼこり)、harvest_pop(収穫で野菜と葉がはじける)、muzzle(発射の光)、explosion(小さな爆発)、heal(回復の十字)、levelup(上向きの矢印と星)、shock(電撃)、smoke(煙)。

`fx_big`(32x32): explosion(10 フレーム, 0.71 秒)、boss_die(10 フレーム, 0.77 秒。女王の王冠が飛ぶ)。ゲームはエフェクトを 0.8 秒で消すので、どちらもその内に収めています。

## 新しい小物

- `pole`(電柱): off / on(碍子が光り、電線が揺れ、ときどき上で火花)
- `generator`(燃料発電機): off / on(小さく揺れて排気) / busy(大きく揺れて煙と火花)
- `pipe`(水道管、横向き 1 マス分): off / on(窓の中を水が右へ流れる)

## UIアイコン(icons、8x8)

ap(ストップウォッチ)、money(コイン)、power(稲妻)、water(しずく)、fertilizer(肥料袋)、fuel(燃料缶)、seed(タネ)、hp(ハート)、attack(剣)、rate(早送り)、range(的)、area(爆発)、slow(砂時計)、eco(葉)、air(羽)、till(クワ)、plant(芽)、harvest(カブ)、build(ハンマー)、rocket(ロケット)、refine(フラスコ)、clone(クローン装置)、demolish(赤い×)、upgrade(上矢印)、info(i)。
参照名は `icons.money` のように書きます。
