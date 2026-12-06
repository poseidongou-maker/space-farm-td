# データ形式(共通の約束)

すべてクラシック `<script>`(ES modules ではない)で読み込みます。index.html をダブルクリックで開いても動くようにするためです。
グローバル名前空間は `window.SF` のみ。

## data/sprites.js — スプライトとアニメーション

```js
SF.data.sprites = {
  "robot": {                       // スプライトID(英小文字・ハイフン)
    "label": "プレイヤーロボ",       // 表示名
    "size": [16, 16],              // 1フレームの幅・高さ(px)
    "origin": [8, 15],             // 足元の基準点(px)。描画位置はここ
    "palette": { "a": "#e09a3c", "b": "#2a2232", "c": "#80f0ff" }, // 1文字 → 色。"." は透明(予約)
    "anims": {
      "idle": { "fps": 4, "loop": true, "frames": [
        ["....bbbb....", "..."],     // 1フレーム = size[1] 行の文字列、各行 size[0] 文字
        ["..."]
      ]}
    }
  }
};
```

- アニメの参照名は `"<spriteId>.<animId>"`(例 `robot.idle`)。
- `loop: false` のアニメは最後のフレームで止まり、`SF.animDone()` が true を返す。

## data/states.js — 状態遷移(ステートマシン)

```js
SF.data.states = {
  "robot": {                         // エンティティID(スプライトIDと同じでなくてよい)
    "label": "プレイヤーロボ",
    "initial": "idle",
    "states": {
      "idle": { "anim": "robot.idle", "note": "待機", "on": { "move": "walk", "work": "work" } },
      "walk": { "anim": "robot.walk", "on": { "arrive": "idle" } },
      "work": { "anim": "robot.work", "on": { "done": "idle" }, "auto": "done" } // auto: 非ループアニメ終了時に自動で送るイベント
    }
  }
};
```

- `on` はイベント名 → 次の状態。
- `auto` があり、アニメが `loop:false` なら、アニメ終了時にそのイベントを自動で送る。
- ツールで編集したら `data/states.js` を丸ごと書き出して差し替える。ゲームとツールは同じファイルを読む。

## src/core.js — 共通ランタイム(ゲームとツールの両方が使う)

- `SF.getAnim(ref)` → `{ sprite, anim, spriteId, animId }`
- `SF.frameAt(ref, t)` → 時刻 t(秒、アニメ開始からの経過)のフレーム番号
- `SF.animDone(ref, t)` → 非ループアニメが終わったか
- `SF.drawSprite(ctx, ref, t, x, y, scale=1, flip=false)` → origin 基準で描画。フレームは初回にキャッシュ(オフスクリーンcanvas)
- `new SF.Fsm(entityId)` → `.state` `.send(ev)` `.update(dt)` `.anim` `.t`(状態に入ってからの秒)`.onChange(cb)`
- `SF.validate()` → 不正な参照(存在しないアニメ・状態)の一覧を返す
