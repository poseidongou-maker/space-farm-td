"""オートタイル(RPGツクールの A2 タイルのような 1/4 マス合成)用の地面パーツ。

地形ごとに 16x16 のタイルを 5 枚つくる(フレーム番号 = ケース):
  0 fill   … 4方向とも同じ地形(中身だけ)
  1 outer  … 横も縦もちがう地形 → 外向きの角(丸い角)
  2 hopen  … 横がちがう(縦は同じ)→ 左右のふち
  3 vopen  … 縦がちがう(横は同じ)→ 上下のふち
  4 inner  … 横も縦も同じで、ななめだけちがう → 内向きの角(切り欠き)
ゲームはマスを 8x8 の 4 つに分け、それぞれの角の 3 つのとなり(横・縦・ななめ)からケースを選び、
そのケースのタイルの「同じ位置の 1/4」を写す。4 枚とも同じ下地(16 ピクセル周期でつながる模様)の上に
ふちを描いているので、どの 1/4 を組み合わせても模様はつながる。
ふちの外側は透明(下の荒れ地や草が見える)。光は左上から: 上・左のふちは明るく、下・右のふちは暗く、
下・右のふちの外には 1 ドットの影を落とす。
"""
from lib import *
import math, random

CASES = ('fill', 'outer', 'hopen', 'vopen', 'inner')


def _sdf(case, x, y, inset, R):
    """マスの中のピクセル中心 (x+.5, y+.5) の、ふちからの距離(内側が +)。1/4 ごとに角の向きを変える。"""
    fx, fy = x + .5, y + .5
    dx = fx if x < 8 else 16 - fx          # その 1/4 の外側の辺(左 or 右)からの距離
    dy = fy if y < 8 else 16 - fy          # 上 or 下 の辺から
    if case == 'fill':
        return 99.0
    if case == 'hopen':
        return dx - inset
    if case == 'vopen':
        return dy - inset
    if case == 'outer':
        c = inset + R
        if dx < c and dy < c:
            return R - math.hypot(c - dx, c - dy)
        return min(dx - inset, dy - inset)
    if case == 'inner':                      # 角の inset x inset の四角だけ外(となりの 2 マスのふちとつながる)
        a, b = dx - inset, dy - inset
        if a < 0 and b < 0:
            return max(a, b)
        if a < 0:
            return b
        if b < 0:
            return a
        return math.hypot(a, b)
    raise ValueError(case)


def _normal(case, x, y, inset, R):
    """外向きの向き(-grad)。光の当たり方を決める。"""
    e = .5
    fx, fy = x, y

    def f(ax, ay):
        # 連続な近似: ピクセルの中心からずらして評価する(同じ 1/4 の中で)
        qx = 0 if x < 8 else 8
        qy = 0 if y < 8 else 8
        ax = min(max(ax, qx), qx + 7.999)
        ay = min(max(ay, qy), qy + 7.999)
        return _sdf(case, ax - .5, ay - .5, inset, R)
    gx = f(fx + .5 + e, fy + .5) - f(fx + .5 - e, fy + .5)
    gy = f(fx + .5, fy + .5 + e) - f(fx + .5, fy + .5 - e)
    L = math.hypot(gx, gy) or 1
    return -gx / L, -gy / L


def _side(nx, ny):
    """外向き法線 → 'lit'(上・左向き) / 'dark'(下・右向き)"""
    return 'lit' if (nx + ny) < -0.2 or (ny < -0.5) or (nx < -0.5 and ny < 0.5) else 'dark'


def _along(nx, ny, x, y):
    """ふちに沿った座標(左右のふちなら y、上下のふちなら x)"""
    return y if abs(nx) > abs(ny) else x


def build(base, style, inset, R, cases=CASES):
    """base: 16x16 の下地(Cv)。style(d, side, t, x, y, base_ch) -> 文字 or None(透明)"""
    out = []
    for case in cases:
        c = Cv()
        for y in range(16):
            for x in range(16):
                d = _sdf(case, x, y, inset, R)
                if d >= 50:
                    c.g[y][x] = base.g[y][x]
                    continue
                nx, ny = _normal(case, x, y, inset, R)
                ch = style(d, _side(nx, ny), _along(nx, ny, x, y), x, y, base.g[y][x], nx, ny)
                c.g[y][x] = ch if ch else '.'
        out.append(c)
    return out


# ---------------- 下地 ----------------
def grass_base(seed='grass'):
    rnd = random.Random(seed)
    c = Cv(); c.rect(0, 0, 16, 16, 'N')
    for _ in range(26):                    # 葉っぱ(短い縦のすじ、上が明るい)
        x, y = rnd.randrange(16), rnd.randrange(16)
        c.px(x, y, 'n'); c.px(x, (y + 1) % 16, 'n')
        if rnd.random() < .35: c.px(x, (y - 1) % 16, 'e')
    for _ in range(10):
        x, y = rnd.randrange(16), rnd.randrange(16)
        c.px(x, y, 'M')
    for (x, y) in ((3, 4), (12, 11)):      # 小さな花(青白いつぼみ)
        c.px(x, y, 'l'); c.px(x, y + 1, 'n')
    return c


def water_base(i):
    c = Cv(); c.rect(0, 0, 16, 16, 'T')
    for y in range(16):                    # 下にいくほど少し深い色のまだら
        for x in range(16):
            if (x * 3 + y * 5) % 11 == 0: c.px(x, y, 'C' if y < 8 else 'T')
    for k, (x, y, w) in enumerate(((1, 2, 5), (9, 5, 4), (3, 9, 4), (10, 12, 5), (0, 14, 3))):
        o = round(math.sin((i / 8 + k * .3) * 2 * math.pi) * 1.2)
        for xx in range(w): c.px((x + o + xx) % 16, y, 'C')
        for xx in range(1, w - 1): c.px((x + o + xx) % 16, y - 1, 't')
        if (i + k * 3) % 8 == 0: c.px((x + o + w // 2) % 16, y - 1, 'w')
    for k, (x, y) in enumerate(((13, 1), (6, 6), (2, 12))):   # 浮き草
        bob = 1 if (i + k * 3) % 8 in (3, 4, 5) else 0
        c.px(x, y + bob, 'e'); c.px(x + 1, y + bob, 'n')
    return c


# ---------------- ふちの描き方 ----------------
def _h(x, y, k=0):
    return (x * 7 + y * 13 + k * 5 + (x * y) % 3) % 11


def field_style(kind):
    hi = {'plain': 'O', 'rich': 'b', 'best': 'B'}[kind]      # 畝(あぜ)の上面
    body = {'plain': 'b', 'rich': 'B', 'best': 'd'}[kind]
    dark = {'plain': 'B', 'rich': 'd', 'best': 'D'}[kind]

    def st(d, side, t, x, y, b, nx, ny):
        if d < 0:
            return 'S' if (side == 'dark' and d >= -1) else None    # 下・右のあぜの影(荒れ地の暗い色)
        if d < 1:
            return 'k' if side == 'dark' else dark            # あぜの外の輪郭
        if d < 2:
            return hi if side == 'lit' else body               # あぜの上面(上・左は光る)
        if d < 3:
            if side == 'lit':
                return dark                                    # 上・左のあぜが畑の中に落とす影
            return 'O' if kind == 'plain' and t % 5 == 0 else body
        return b
    return st


def path_style(d, side, t, x, y, b, nx, ny):
    if d < 0:
        return 'S' if (side == 'dark' and d >= -1) else None   # 下・右の縁石の影
    k = t % 5                                                  # 縁石: 3 ドットの丸い石 + すき間
    if d < 1:
        return ('K' if side == 'dark' else 'G') if k != 4 else ('S' if side == 'dark' else None)
    if d < 2:
        if k == 4:
            return 'G'
        if side == 'lit':
            return 'w' if k == 1 else 'g'                      # 石の上面(上・左は光る)
        return 'g' if k == 1 else 'G'
    if d < 3:
        return 'U' if (side == 'lit' or k % 2 == 0) else b    # 縁石の内側の砂の影
    return b


def grass_style(d, side, t, x, y, b, nx, ny):
    tuft = (0, 2, 3, 1, 0, 1, 3, 2, 0, 1)[t % 10]             # 外へ伸びる草の房(ふちがギザギザ)
    if d < 0:
        return None
    if d < tuft * .7:
        return None
    if d < tuft * .7 + 1:
        return 'e' if side == 'lit' else 'n'                   # 房の先
    if d < tuft * .7 + 2:
        return 'n' if side == 'lit' else 'N'
    if d < 4 and side == 'dark' and (x + y) % 2 == 0:
        return 'M'                                             # 下・右のふちは少し暗い
    return b


def water_style(d, side, t, x, y, b, nx, ny):
    tuft = (0, 1, 2, 1, 0, 0, 1, 0)[t % 8]
    if d < 0:
        return None
    if d < tuft * .7:
        return None                                            # 岸の草の房(外の草地とまざる)
    if d < 2:
        return 'n' if side == 'lit' else 'N'
    if d < 3:
        return 'U' if side == 'lit' else 'u'                   # 岸の砂(下・右は日が当たって明るい)
    if d < 4:
        return 'Q' if side == 'lit' else 'l'                   # 上・左の岸の影 / 下・右の波打ちぎわの泡
    if d < 5 and side == 'lit':
        return 'T' if b in 'Ct' else b
    return b


def autotile_sets(tile_fn):
    """戻り値: {anim名: (fps, loop, [Cv...])}"""
    A = {}
    for k in ('plain', 'rich', 'best'):
        A[k + '_auto'] = (1, True, build(tile_fn(k), field_style(k), 1, 4))
    A['path_auto'] = (1, True, build(tile_fn('path'), path_style, 1, 6))
    g = grass_base()
    A['grass'] = (1, True, [g])
    A['grass_auto'] = (1, True, build(g, grass_style, 0, 7))
    wf = []
    for i in range(8):
        wf += build(water_base(i), water_style, 0, 6)
    A['water_auto'] = (4, True, wf)        # フレーム = 波の位相 i * 5 + ケース
    return A, [water_base(i) for i in range(8)]
