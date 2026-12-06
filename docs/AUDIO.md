# 音の約束(src/audio.js の API)

すべてブラウザの Web Audio で合成する(音声ファイルなし、file:// で動く)。

```js
SF.audio.unlock()            // 最初のクリック/キー入力で呼ぶ(ブラウザの自動再生制限のため)
SF.audio.play(name, opts?)   // 効果音。opts: { volume, pitch(倍率), pan(-1..1) }
SF.audio.bgm(name)           // BGM を切り替え(クロスフェード)。null で停止
SF.audio.setVolume({ master, bgm, se })  // 0..1。localStorage に保存
SF.audio.toggleMute()        // ミュート切替、戻り値は新しい状態
SF.audio.isMuted()
```
存在しない名前は無視(エラーにしない)。同じ効果音の連打は自動で間引く。

## BGM
title, day, dusk(夕方の警告〜夜の直前), night, boss, reward, gameover

## 効果音(SE)
UI: ui_click, ui_hover, ui_open, ui_close, ui_deny, ui_select
作業: till, fertilize, plant, harvest, harvest_ripe, water, build, demolish, upgrade, power_on, power_off, refine, clone_start, clone_done
ロケット・お金: rocket_launch, rocket_land, coin, sale
ワナ: fire_sprinkler, fire_scarecrow, fire_tractor, explosion
敵: enemy_spawn, enemy_hit, enemy_die, enemy_eat, crow_caw, house_hit, boss_appear, boss_roar, boss_die
進行: night_start, morning, season_clear, reward_pick, gameover, memori_talk(メモリのしゃべり、短い電子音), memori_alarm

## 実装メモ(src/audio.js)
- 鳴らし方の確認は `tools/sound-test.html`(ダブルクリックで開く)。全 BGM・全効果音のボタン、音量、ミュート、「全部の音を測る」(ピーク/RMS)がある。
- AudioContext は `unlock()` の中で初めて作る(ページ読み込み時には作らない)。`unlock()` はクリック/キー入力のハンドラの中で呼ぶこと。念のため audio.js 自身も最初の pointerdown/keydown/touchstart で解錠する。
- 解錠前の `bgm(name)` は覚えておき、解錠した時点で鳴り始める。解錠前の `play()` は捨てる。
- 効果音: 同じ名前は 40ms に1回まで、同時 16 音まで(超えた分は鳴らさない)。打撃系と 0.5 秒以内の連打は ±5% ピッチを揺らす。`opts.volume` 0..1(既定 1)、`opts.pitch` 倍率(既定 1)、`opts.pan` -1..1。
- BGM: 16分音符のステップシーケンサ(25ms ごとに 0.15 秒先まで予約)。曲データは audio.js の `SONGS`(メロディは「音名:16分の数」、ベース/アルペジオ/ドラムはパターン文字列)。曲の切り替えは 1 秒のクロスフェード。同じ曲を再度指定しても頭に戻らない。
  title 88BPM 8小節 / day 104BPM 16小節 Cメジャー / dusk 96BPM 8小節 Aマイナー(昼のモチーフ+時計のチクタク) / night 132BPM 16小節 Dマイナー / boss 152BPM 16小節 Eマイナー / reward 120BPM 4小節 / gameover 72BPM 4小節
- 音量は localStorage `sf.audio` に `{master, bgm, se, muted}` で保存。ミュート状態も保存される。
- マスターにコンプレッサー + ソフトクリップ(0.8 以上をなめらかに 0.99 で頭打ち)。全効果音を同時に鳴らす最悪ケースでもピーク 0.94。
- タブが裏に回ると AudioContext を一時停止し、戻ると再開する。
- `_` で始まるもの(`_names`, `_current()`, `_getVolume()`, `_state()`, `_songInfo()`, `_render()`, `_errors`)は確認用。ゲームからは使わない。
