# 宇宙農家タワーディフェンス(仮)

地球から来た農業ロボットが、荒れた星で畑を育てて夜の害獣から守る、2Dドット絵のタワーディフェンスです。
デザイン案: https://claude.ai/artifact/ABZ12SoQw1crSU4tKjodyb

## すぐ遊ぶ・見る

ビルドは不要です。ファイルをダブルクリックしてブラウザ(Chrome / Edge)で開きます。

| 開くファイル | 中身 |
| --- | --- |
| `index.html` | プロトタイプ本体。タイトル → 昼(AP制) → 夜(防衛) → 7日目のボス → 報酬3択 → ゲームオーバーまで一通り遊べる |
| `tools/index.html` | 開発ツール。スプライトのアニメ確認、状態遷移図、状態とアニメのリンク編集、`states.js` の書き出し |

![昼](docs/screenshot_day.png)
![開発ツール](docs/screenshot_tool.png)

## しくみ(どこを触れば何が変わるか)

```
data/sprites.js   スプライトとアニメ(ドット絵のデータ)。tools/sprite-gen/gen.py が生成
data/states.js    エンティティごとの状態遷移と、各状態に結びつくアニメ
src/core.js       共通ランタイム(描画・ステートマシン・検証)。ゲームとツールの両方が使う
src/game-config.js  数値の調整はここだけ(お金・電力・作物・ワナ・敵・ウェーブ・報酬)
src/game.js       ゲームのルール
src/game-ui.js    画面・HUD・入力・デバッグパネル
src/game-help.js  紙芝居・1日目のチュートリアル・ヘルプ画面(H / ?)・説明アニメ
tools/            開発ツール(tools/README.md に使い方)
docs/             データ形式、スプライト一覧、設計の要約、プロトタイプの説明
tests/            自動確認用スクリプト(Node / ヘッドレス Chrome)
art/              pixelcore で描いたコンセプト画と、その元データ
```

### アニメと状態のつながり

1. ゲームの中の物(ロボ・作物・敵・ワナ・ロケット・施設)は、すべて `data/states.js` のステートマシンで動きます。
2. 各状態には `anim` があり、`"*.walk"` の `*` はバリアント(例 `bug`、`beetle`)に置き換わります。
3. `tools/index.html` で状態図を見ながらアニメのリンクや遷移を変え、「書き出し」で出た `states.js` を `data/states.js` に上書きすると、ゲームにもそのまま反映されます。
4. ゲーム中は F1(または右下の「デバッグ」)で、各物の頭上に「状態 [アニメ]」を表示できます。

### スプライトを作り直す

```sh
python3 tools/sprite-gen/gen.py   # data/sprites.js と docs/sprite_sheet.png を作り直す(Pillow が必要)
```

## 自動確認

```sh
node tests/sim.js                    # ゲームを Node 上で数日分まわしてエラーがないか見る
node tests/tutorial.js               # Playwright で紙芝居→チュートリアル→ヘルプを本物のクリックで確認(/tmp/shots_help に画像)
node tests/cdp.js "file://$PWD/index.html?auto=full&labels=1" out.png 20000   # ヘッドレス Chrome で動かして画面を保存
```

`index.html?auto=day|night|full|reward|over` で自動プレイ、`&labels=1` で状態ラベル、`&debug=1` でデバッグパネルを開いた状態になります。

## 絵(pixelcore)について

本番の絵は [pixelcore](https://github.com/xikhar/pixelcore)(MIT)で描く方針です。光を計算するため GPU のあるブラウザで動かします。
`art/farm-concept-v1.png` は GPU のない環境で描いたため、灯りの照り返しを切ってあります。
