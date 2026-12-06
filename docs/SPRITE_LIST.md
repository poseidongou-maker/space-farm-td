# 必要なスプライトとアニメ一覧(states.js から)

| スプライトID | サイズ | アニメ |
| --- | --- | --- |
| robot, clone | 16x16 | idle, walk, work, charge, guard, punch |
| guide | 16x16 | float, talk, alarm, happy |
| turnip, corn, tomato, melon | 16x16 | seed, sprout, grown, ripe, eaten |
| bug, beetle, crow | 16x16 | walk, eat, hit, die |
| queen | 32x32 | walk, eat, hit, die |
| sprinkler, scarecrow, tractor | 16x16 | off, armed, fire |
| rocket | 16x32 | idle, launch, land |
| solar, battery, filter, refinery, cloner | 16x16 | off, on, busy |
| house(母屋) | 32x32 | off, on, busy |
| tile(地面) | 16x16 | waste, plain, rich, best, path, water(各1フレーム、states には無いが地面描画用) |
| fx | 16x16 | spark, splash, poison, coin(ゲーム内エフェクト、loop:false) |
