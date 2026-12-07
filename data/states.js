// 状態遷移の定義。ツール(tools/index.html)で編集して書き出し、このファイルを差し替える。
// anim の "*" はバリアント(スプライトID)に置き換わる。anim が null の状態は何も描かない。
window.SF = window.SF || {}; SF.data = SF.data || {};
SF.data.states = {
  "robot": {
    "label": "作業ロボ(タガヤ1号とクローン)", "variants": ["robot", "clone"], "initial": "idle",
    "states": {
      "idle":   { "anim": "*.idle",   "note": "待機", "on": { "move": "walk", "work": "work", "nopower": "charge", "guard": "guard" } },
      "walk":   { "anim": "*.walk",   "note": "移動", "on": { "arrive": "idle" } },
      "work":   { "anim": "*.work",   "note": "耕す・植える・収穫(1回分)", "on": { "done": "idle" }, "auto": "done" },
      "charge": { "anim": "*.charge", "note": "電力不足で充電待ち", "on": { "power": "idle" } },
      "guard":  { "anim": "*.guard",  "note": "夜の見張り", "on": { "attack": "punch", "dawn": "idle" } },
      "punch":  { "anim": "*.punch",  "note": "見張り中の攻撃", "on": { "done": "guard" }, "auto": "done" }
    }
  },
  "guide": {
    "label": "解説ロボ(メモリ)", "variants": ["guide"], "initial": "float",
    "states": {
      "float": { "anim": "*.float", "note": "浮遊", "on": { "talk": "talk", "alarm": "alarm", "cheer": "happy" } },
      "talk":  { "anim": "*.talk",  "note": "説明中", "on": { "quiet": "float", "alarm": "alarm" } },
      "alarm": { "anim": "*.alarm", "note": "敵の接近を警告", "on": { "quiet": "float" } },
      "happy": { "anim": "*.happy", "note": "喜ぶ(1回)", "on": { "done": "float" }, "auto": "done" }
    }
  },
  "crop": {
    "label": "作物", "variants": ["turnip", "corn", "tomato", "melon", "kabucorn", "tomakabu", "kabumelon", "tomacorn", "melocorn", "tomamelon", "kabucorn_g", "tomakabu_g", "kabumelon_g", "tomacorn_g", "melocorn_g", "tomamelon_g"], "initial": "seed",
    "states": {
      "seed":   { "anim": "*.seed",   "note": "種をまいた", "on": { "grow": "sprout", "eat": "eaten" } },
      "sprout": { "anim": "*.sprout", "note": "芽", "on": { "grow": "grown", "eat": "eaten" } },
      "grown":  { "anim": "*.grown",  "note": "収穫できる", "on": { "grow": "ripe", "harvest": "picked", "eat": "eaten" } },
      "ripe":   { "anim": "*.ripe",   "note": "完熟(タネが取れる)", "on": { "harvest": "picked", "eat": "eaten" } },
      "picked": { "anim": null, "note": "収穫済み(マスが空く)", "on": {} },
      "eaten":  { "anim": "*.eaten",  "note": "食べられた", "on": { "done": "picked" }, "auto": "done" }
    }
  },
  "enemy": {
    "label": "敵", "variants": ["bug", "beetle", "crow", "queen", "chicken", "cow"], "initial": "walk",
    "states": {
      "walk": { "anim": "*.walk", "note": "移動", "on": { "reach": "eat", "hurt": "hit", "kill": "die", "dazzle": "flip", "stick": "stuck" } },
      "eat":  { "anim": "*.eat",  "note": "作物を食べる・母屋を攻撃", "on": { "full": "walk", "hurt": "hit", "kill": "die", "dazzle": "flip" } },
      "hit":  { "anim": "*.hit",  "note": "被弾", "on": { "done": "walk", "kill": "die", "dazzle": "flip" }, "auto": "done" },
      "flip": { "anim": "beetle.flip", "note": "ひっくり返ってジタバタ(甲殻ビートルだけ。かかし灯台の光で目がくらむ。装甲0・ダメージ×1.5)", "on": { "recover": "walk", "kill": "die" } },
      "stuck": { "anim": "*.stuck", "note": "トリモチにからまってジタバタ(動けない。被弾しても止まったまま)", "on": { "unstick": "walk", "kill": "die" } },
      "die":  { "anim": "*.die",  "note": "倒れる", "on": { "done": "dead" }, "auto": "done" },
      "dead": { "anim": null, "note": "消える(肥しになる)", "on": {} }
    }
  },
  "trap": {
    "label": "ワナ", "variants": ["sprinkler", "scarecrow", "tractor"], "initial": "off",
    "states": {
      "off":   { "anim": "*.off",   "note": "電気が来ていない", "on": { "power": "armed" } },
      "armed": { "anim": "*.armed", "note": "待機中", "on": { "fire": "fire", "nopower": "off" } },
      "fire":  { "anim": "*.fire",  "note": "攻撃(1回)", "on": { "done": "armed", "nopower": "off" }, "auto": "done" }
    }
  },
  "floor": {
    "label": "床のワナ(道の上のパネル。1マス矢印は向きごとにバリアント)", "variants": ["arrow_n", "arrow_e", "arrow_s", "arrow_w", "uturn", "mochi"], "initial": "armed",
    "states": {
      "armed": { "anim": "*.idle", "note": "待機(敵がのるのを待つ)", "on": { "fire": "fire", "spend": "spent" } },
      "fire":  { "anim": "*.fire", "note": "発動: ボヨーン!(矢印)・ぺたっ!(トリモチ)", "on": { "done": "armed", "spend": "spent" }, "auto": "done" },
      "spent": { "anim": "mochi.spent", "note": "使い切った(トリモチ。朝に自動で張り直す)", "on": { "reset": "armed" } }
    }
  },
  "livestock": {
    "label": "家畜(芝生の上。毎朝 卵・牛乳)", "variants": ["chicken", "cow"], "initial": "idle",
    "states": {
      "idle":   { "anim": "*.idle",   "note": "のんびり", "on": { "graze": "graze", "stroll": "stroll", "sleep": "sleep", "happy": "happy", "lay": "lay" } },
      "graze":  { "anim": "*.graze",  "note": "草をはむ・ついばむ", "on": { "done": "idle", "sleep": "sleep", "happy": "happy", "lay": "lay" } },
      "stroll": { "anim": "*.stroll", "note": "芝生の上を少し歩く", "on": { "arrive": "idle", "sleep": "sleep", "happy": "happy", "lay": "lay" } },
      "sleep":  { "anim": "*.sleep",  "note": "夜は眠る", "on": { "wake": "idle" } },
      "happy":  { "anim": "*.happy",  "note": "はねて喜ぶ(1回。家畜になった・放した)", "on": { "done": "idle" }, "auto": "done" },
      "lay":    { "anim": "*.lay",    "note": "朝: 卵をうむ・牛乳(1回)", "on": { "done": "idle" }, "auto": "done" }
    }
  },
  "rocket": {
    "label": "出荷ロケット", "variants": ["rocket"], "initial": "idle",
    "states": {
      "idle":   { "anim": "*.idle",   "note": "発射台で待機", "on": { "launch": "launch" } },
      "launch": { "anim": "*.launch", "note": "打ち上げ(1回)", "on": { "done": "away" }, "auto": "done" },
      "away":   { "anim": null, "note": "市場へ往復中", "on": { "return": "land" } },
      "land":   { "anim": "*.land",   "note": "帰還(1回)", "on": { "done": "idle" }, "auto": "done" }
    }
  },
  "facility": {
    "label": "施設", "variants": ["solar", "battery", "filter", "refinery", "cloner", "house"], "initial": "off",
    "states": {
      "off":  { "anim": "*.off",  "note": "停止", "on": { "start": "on" } },
      "on":   { "anim": "*.on",   "note": "稼働", "on": { "stop": "off", "busy": "busy" } },
      "busy": { "anim": "*.busy", "note": "作業中(精製・複製など)", "on": { "done": "on", "stop": "off" } }
    }
  }
};
