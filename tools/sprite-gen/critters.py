# 宇宙ニワトリ・宇宙ウシ(敵 → 家畜)、トリモチでジタバタ、床のワナ(1マス矢印・Uターン矢印・トリモチ)、ハートのエフェクト
from lib import *
from world import die_seq, shadow

# ---------------- 宇宙ニワトリ ----------------
# 白いからだ、赤いとさか、頭にぴかぴか光るアンテナ、しっぽの先が宇宙色(水色)。bell=True は家畜(首に鈴)
def chicken(leg=0, dy=0, peck=0, wing=0, blink=False, bell=False, sit=False, ant='c'):
    c = Cv()
    by = 10 + dy + (2 if sit else 0)
    # しっぽ(先が水色)
    c.line(4, by - 1, 1, by - 5, 'w'); c.line(3, by - 1, 2, by - 6, 'u'); c.px(1, by - 6, 't'); c.px(2, by - 7, 'c')
    c.ell(7, by, 4.6, 3.2, 'w', shade='u')                       # からだ
    # 頭(peck: 0 ふつう / 1 少し下げる / 2 地面をつつく)
    hx, hy = [(11.5, by - 4), (12.5, by - 2), (13, by + 1)][peck]
    if peck < 2: c.line(10, by - 1, hx - 0.5, hy + 1, 'w', th=2)  # 首
    else: c.line(10, by - 1, hx - 1, hy - 1, 'w', th=2)
    c.ell(hx, hy, 2.3, 2.1, 'w', shade='u')
    c.px(hx - 1, hy - 2.5, 'r'); c.px(hx, hy - 2.8, 'r'); c.px(hx + 1, hy - 2.5, 'r')   # とさか
    c.px(hx + 0.6, hy - 0.4, 'k' if not blink else 'u')            # 目
    c.px(hx + 2.4, hy + 0.2, 'o'); c.px(hx + 3.2, hy + 0.2, 'y')   # くちばし
    c.px(hx + 1.6, hy + 1.6, 'r')                                  # 肉ひげ
    # 羽(wing: 0 たたむ / 1 半分 / 2 ばたばた)
    if wing == 0: c.ell(6.5, by, 2.6, 1.5, 'u', hi='w')
    elif wing == 1: c.line(5, by - 1, 8, by - 3, 'u', th=2)
    else: c.line(5, by - 1, 7, by - 5, 'u', th=2); c.px(7, by - 6, 'w')
    # 足
    if not sit:
        a = [(0, 0), (1, -1), (0, 0), (-1, 1)][leg % 4]
        c.line(6, by + 3, 6 + a[0], 14, 'o'); c.px(6 + a[0] + 1, 14, 'o')
        c.line(8, by + 3, 8 + a[1], 14, 'o'); c.px(8 + a[1] + 1, 14, 'o')
    c.outline()
    # アンテナ(光る先)。輪郭の外に出す
    ax, ay = hx - 0.5, hy - 3
    c.px(ax - 0.5, ay - 1, 'g'); c.px(ax - 1, ay - 2, ant)
    if bell: c.px(hx + 0.8, hy + 2.4, 'y'); c.px(hx + 0.2, hy + 2.4, 'O')
    return c

# ---------------- 宇宙ウシ ----------------
# 白いからだに夜空色のもよう(星がひとつぶ)、ピンクの鼻、小さな角。bell=True は家畜(首に鈴)
def cow(leg=0, dy=0, head=0, chew=0, blink=False, bell=False, lie=False, tail=0):
    c = Cv()
    by = 9 + dy + (3 if lie else 0)
    # しっぽ
    tx = [0, 1, 2, 1][tail % 4]
    c.line(2, by - 1, tx, by + 3, 'u'); c.px(tx, by + 4, 'Q')
    c.ell(7, by, 5.6, 3.3, 'w', shade='u')                       # からだ
    c.ell(5, by - 1, 2.2, 1.5, 'Q'); c.px(4, by - 2, 'h')           # 夜空のもよう(星)
    c.ell(9.5, by + 0.6, 1.3, 1.1, 'Q'); c.px(3, by + 1, 'Q')
    if not lie:
        c.ell(8, by + 3, 1.3, 0.8, 'p')                           # おちち
        a = [(0, 0), (1, -1), (0, 0), (-1, 1)][leg % 4]
        for i, x in enumerate((3, 5, 9, 11)):
            o = a[i % 2]
            c.line(x, by + 2, x + o, 14, 'w'); c.px(x + o, 14, 'K')
    # 頭(head: 0 前 / 1 少し下 / 2 草を食べる)
    hx, hy = [(13, by - 2), (13.4, by), (13.5, by + 3)][head]
    c.ell(hx, hy, 2.4, 2.2, 'w', shade='u')
    c.ell(hx + 1.6, hy + 1.2 + chew * 0.4, 1.4, 1.0, 'p')          # 鼻
    c.px(hx + 2, hy + 1 + chew * 0.4, 'P')
    c.px(hx, hy - 0.8, 'k' if not blink else 'u')                   # 目
    c.px(hx - 2, hy - 1, 'u')                                       # 耳
    c.outline()
    c.px(hx - 1, hy - 3, 'u'); c.px(hx + 1, hy - 3, 'u')            # 角
    if bell: c.px(hx - 1, hy + 2.6, 'y'); c.px(hx - 1, hy + 3.4, 'O')
    return c

def hearts(c, pts):
    for (x, y, big) in pts:
        if big:
            c.px(x - 1, y, 'p'); c.px(x + 1, y, 'p'); c.px(x - 1, y + 1, 'p'); c.px(x, y + 1, 'p'); c.px(x + 1, y + 1, 'p'); c.px(x, y + 2, 'P')
            c.px(x - 1, y - 1, 'w')
        else:
            c.px(x, y, 'p'); c.px(x, y + 1, 'P')
    return c

def zz(c, i):
    # 寝息の「z」(ゆっくり上へ)
    for k in range(2):
        t = (i + k * 4) % 8
        x, y = 12 + k + t // 3, 4 - t // 2
        if t < 7: c.px(x, y, 'l'); c.px(x + 1, y, 'l'); c.px(x, y + 1, 'L') if t < 4 else None
    return c

# トリモチでジタバタ: 足もとにモチがからみつき、からだが左右にゆれて、モチの糸がのびる・汗が飛ぶ
def stuck_seq(frames, big=False):
    out = []
    w, h = frames[0].w, frames[0].h
    lean = [-8, -4, 4, 8, 6, -2, -7, 0]
    sq = [(1.06, .92), (1, 1), (.94, 1.08), (1, 1), (1.06, .92), (1, 1), (.95, 1.06), (1, 1)]
    for i in range(8):
        b = frames[i % len(frames)]
        b = rotate(b, lean[i], w / 2, h)
        b = scale(b, sq[i][0], sq[i][1], w / 2, h)
        g = Cv(w, h)
        cx, cy = w / 2, h - 1.2
        rx = w * (.34 if not big else .3)
        g.ell(cx + (1 if i % 2 else -1) * .3, cy, rx, 1.6 if not big else 2.4, 'w', shade='u')   # モチの水たまり
        # のびる糸(ゆれと反対へ)
        k = 3 + (i % 3) + (2 if big else 0)
        for j, sx in enumerate((-rx * .6, 0, rx * .55)):
            top = h - k - (j == 1) * 2 - (i + j) % 2
            g.line(cx + sx, cy, cx + sx - lean[i] * .12, top, 'w' if j != 1 else 'u')
        g.px(cx - rx * .4, cy - .5, 'h' if i % 4 == 0 else 'w')          # つや
        g.outline('U')
        c = b.over(g)
        # 汗(ジタバタ)
        sx = w / 2 + (4 if i % 2 else -4) * (2 if big else 1)
        sy = h * .35 - (i % 4)
        if i % 4 in (0, 1): c.px(sx, sy, 'c'); c.px(sx, sy + 1, 'C')
        if i % 4 in (2, 3): c.px(w - sx, sy + 1, 'c')
        out.append(c)
    return out

def critter_enemy_sprite(kind):
    fr = {}
    if kind == 'chicken':
        # 歩く: 首を前後に振りながらちょこちょこ(8 @14)
        walk = [chicken(l, d, pk) for (l, d, pk) in [(0, 0, 0), (1, -1, 1), (1, -1, 1), (2, 0, 0), (2, 0, 0), (3, -1, 1), (3, -1, 1), (0, 0, 0)]]
        for i in (1, 5): walk[i] = shadow(walk[i], 5, 5)
        dots(walk[2], [(0, 14, 'U')], None); dots(walk[6], [(15, 14, 'U')], None)
        # 食べる: 作物をつつく、くずが飛ぶ(8 @14)
        pk = [0, 1, 2, 2, 1, 2, 2, 0]
        eat = [chicken(0, 0, p, wing=(1 if i in (3, 6) else 0)) for i, p in enumerate(pk)]
        for c_, cr in zip(eat, [[], [], [(15, 13, 'e')], [(15, 11, 'n'), (14, 14, 'e')], [(15, 12, 'e')], [(15, 14, 'n')], [(14, 12, 'e'), (15, 15, 'n')], []]):
            dots(c_, cr, None)
        base = chicken(0); fps = 14; efps = 14
    else:
        # 歩く: どっしり4本足、からだがゆさゆさ(8 @9)
        walk = [cow(l, d, 0, tail=i) for i, (l, d) in enumerate([(0, 0), (1, 0), (1, -1), (2, 0), (2, 0), (3, 0), (3, -1), (0, 0)])]
        dots(walk[0], [(1, 15, 'U')], None); dots(walk[4], [(14, 15, 'U')], None)
        # 食べる・頭突き: 頭を下げてもぐもぐ(8 @10)
        hd = [1, 2, 2, 2, 2, 2, 1, 0]
        eat = [cow(0, 0, hd[i], chew=i % 2, tail=i) for i in range(8)]
        for c_, cr in zip(eat, [[], [], [(15, 12, 'e')], [(15, 11, 'n')], [(15, 13, 'e')], [(15, 12, 'n'), (14, 15, 'e')], [], []]):
            dots(c_, cr, None)
        base = cow(0); fps = 9; efps = 10
    fr['walk'] = (fps, True, walk)
    fr['eat'] = (efps, True, eat)
    k1 = rotate(base, 10, 8, 16).shift(-2, -1)
    k2 = rotate(base, 5, 8, 16).shift(-2, 0)
    fr['hit'] = (22, False, [flash(base), flash(k1), k1, k2, base.shift(-1, 0), scale(base, 1.06, .94, 8, 16), scale(base, .94, 1.08, 8, 16), base])
    fr['die'] = (12, False, die_seq(base, 4))
    fr['stuck'] = (12, True, stuck_seq(walk))
    # ---- 家畜(首に鈴)。芝生の上でのんびり ----
    if kind == 'chicken':
        idle = [chicken(0, 0, 0, blink=(i == 5), bell=True) for i in range(8)]
        for i in (2, 3): idle[i] = chicken(0, 0, 1, bell=True)               # きょろきょろ
        idle[6] = chicken(0, 0, 0, wing=1, bell=True)                          # 羽をのばす
        graze = [chicken(0, 0, [0, 1, 2, 2, 1, 2, 2, 1][i], bell=True) for i in range(8)]
        for i in (3, 6): graze[i].px(15, 15, 'y')                              # タネをついばむ
        stroll = [chicken(l, d, pk, bell=True) for (l, d, pk) in [(0, 0, 0), (1, -1, 1), (1, -1, 1), (2, 0, 0), (2, 0, 0), (3, -1, 1), (3, -1, 1), (0, 0, 0)]]
        sleep = [zz(chicken(0, 0, 0, blink=True, bell=True, sit=True, ant='C' if i % 4 < 2 else 'c'), i) for i in range(8)]
        hop = [0, -2, -4, -5, -4, -2, 0, 0]
        happy = [hearts(chicken(0, 0, 0, wing=(2 if 1 <= i <= 4 else 0), bell=True).shift(0, hop[i]), [(4, 3 - i // 2, i > 1), (12, 2 - i // 3, False)] if i else []) for i in range(8)]
        # 卵をうむ(朝): ぷるぷる → ぽん!
        lay = [chicken(0, 0, 0, bell=True, sit=True) for i in range(8)]
        for i in (1, 3): lay[i] = scale(lay[i], 1.06, .94, 8, 16)
        for i in range(4, 8): lay[i].ell(3, 14, 1.3, 1.6, 'w', shade='u'); lay[i].px(3, 13, 'h')
        lay[4] = scale(lay[4], .96, 1.06, 8, 16); hearts(lay[5], [(12, 3, False)])
    else:
        idle = [cow(0, 0, 0, blink=(i == 6), bell=True, tail=i) for i in range(8)]
        for i in (3, 4): idle[i] = cow(0, 0, 1, bell=True, tail=i)
        graze = [cow(0, 0, 2, chew=i % 2, bell=True, tail=i // 2) for i in range(8)]
        for i in (1, 5): graze[i].px(15, 14, 'n')
        stroll = [cow(l, d, 0, bell=True, tail=i) for i, (l, d) in enumerate([(0, 0), (1, 0), (1, -1), (2, 0), (2, 0), (3, 0), (3, -1), (0, 0)])]
        sleep = [zz(cow(0, 0, 1, blink=True, bell=True, lie=True, tail=0), i) for i in range(8)]
        hop = [0, -1, -3, -4, -3, -1, 0, 0]
        happy = [hearts(cow(0, 0, 0, bell=True, tail=i).shift(0, hop[i]), [(4, 2 - i // 2, i > 1), (11, 1 - i // 3, False)] if i else []) for i in range(8)]
        # 牛乳(朝): もーっと鳴く → 牛乳びん
        lay = [cow(0, 0, 0, bell=True, tail=i) for i in range(8)]
        for i in (1, 2): lay[i] = cow(0, -1, 0, chew=1, bell=True, tail=i)
        for i in range(3, 8): lay[i].rect(1, 11, 2, 4, 'w'); lay[i].px(1, 10, 'l'); lay[i].px(2, 10, 'l'); lay[i].px(1, 12, 'l')
    fr['idle'] = (5, True, idle)
    fr['graze'] = (7, True, graze)
    fr['stroll'] = (10 if kind == 'chicken' else 7, True, stroll)
    fr['sleep'] = (4, True, sleep)
    fr['happy'] = (10, False, happy)
    fr['lay'] = (8, False, lay)
    return fr

# ---------------- 床のワナ(道の上に置くパネル) ----------------
def plate(c, lift=0, col='G', hi='g', edge='K'):
    y0 = 4 - lift
    c.rect(2, y0, 12, 11, col); c.rect(2, y0, 12, 1, hi); c.rect(2, y0, 1, 11, hi)
    c.rect(2, y0 + 10, 12, 1, edge); c.rect(13, y0, 1, 11, edge)
    for (x, y) in ((3, y0 + 1), (12, y0 + 1), (3, y0 + 9), (12, y0 + 9)): c.px(x, y, 'X')   # ねじ
    return y0

def spring(c, y_top, n):
    # 板の下のバネ(ジグザグ)
    for i in range(n):
        y = y_top + i
        c.px(6 + (i % 2) * 2, y, 'g'); c.px(9 - (i % 2) * 2, y, 'G')
    return c

ARROW = [
    "...hh...",
    "..hyyh..",
    ".hyyyyh.",
    "hyyyyyyh",
    "...yy...",
    "...yy...",
    "...yO...",
    "...OO...",
]
UTURN = [
    ".ffff...",
    "f....f..",
    "f.....f.",
    "f.....f.",
    "f...fffff",
    "f....fff.",
    "f.....f..",
    "f........",
]

def glyph(art, d=0, light=None):
    g = Cv(8, 8)
    for y, row in enumerate(art[:8]):
        for x, ch in enumerate(row[:8]):
            if ch != '.': g.px(x, y, ch)
    for _ in range(d % 4):   # 時計回りに 90 度
        r = Cv(8, 8)
        for y in range(8):
            for x in range(8): r.g[x][7 - y] = g.g[y][x]
        g = r
    if light is not None:    # 矢印の中を光が流れる(根元 → 先)
        for y in range(8):
            for x in range(8):
                if g.g[y][x] in 'yO':
                    # 進む向きにそった位置
                    p = [7 - y, x, y, 7 - x][d % 4]
                    if abs(p - light) < 1: g.g[y][x] = 'w'
    return g

def put(c, g, x, y):
    for j in range(g.h):
        for i in range(g.w):
            if g.g[j][i] != '.': c.px(x + i, y + j, g.g[j][i])
    return c

def arrow_panel(d, lift=0, light=None, flash_=False):
    c = Cv()
    y0 = plate(c, lift)
    if lift > 0: spring(c, y0 + 11, min(4, lift + 1))
    g = glyph(ARROW, d, light)
    if flash_: g = g.recolor({'y': 'w', 'O': 'h', 'h': 'w'})
    put(c, g, 4, y0 + 1)
    return c.outline()

def uturn_panel(lift=0, glow=0, spin=0):
    c = Cv()
    y0 = plate(c, lift, col='V', hi='v', edge='K')
    if lift > 0: spring(c, y0 + 11, min(4, lift + 1))
    g = Cv(9, 8)
    for y, row in enumerate(UTURN):
        for x, ch in enumerate(row):
            if ch != '.': g.px(x, y, ['f', 'y', 'h'][glow] if ch == 'f' else ch)
    if spin % 2: g = g.flipx()
    put(c, g, 3 if spin % 2 == 0 else 4, y0 + 1)
    return c.outline()

def mochi_blob(t=0, splat=0):
    c = Cv()
    # 道の上の丸いトリモチ(白くてぷるぷる。ほっぺのような桜色)
    w = [1, 1.04, 1.07, 1.04, 1, .97, .95, .97][t % 8]
    rx, ry = 5.2 * w + splat * 0.8, 3.2 / w - splat * 0.4
    c.ell(8, 11.5, rx, ry, 'w', shade='u', hi='h')
    c.ell(8, 12.5, rx * .55, ry * .4, 'u')
    c.px(5, 10, 'h'); c.px(6, 10, 'w')
    c.px(10, 12, 'p'); c.px(11, 12, 'p')                     # 桜色のしるし
    # ぷくっと泡
    if t % 8 in (2, 3): c.px(9, 9 + (t % 8 == 3), 'w'); c.px(9, 8 + (t % 8 == 3), 'U')
    if t % 8 in (6, 7): c.px(6, 9, 'w')
    return c.outline('U')

def floor_sprites():
    out = {}
    LIFT = [0, 2, 4, 3, 1, 0, -1, 0]   # ボヨーン: 板がはね上がって、もどって、少し沈む
    for d, nm in enumerate(('n', 'e', 's', 'w')):
        idle = [arrow_panel(d, 0, i) for i in range(8)]
        fire = []
        for i, l in enumerate(LIFT):
            c = arrow_panel(d, max(0, l), None, flash_=i in (1, 2))
            if l < 0: c = scale(c, 1.06, .94, 8, 16)
            if i in (2, 3):  # 星がはじける
                for (x, y) in ((1, 1), (14, 2), (0, 6), (15, 7)): c.px(x, y + (i - 2), 'y' if (x + i) % 2 else 'h')
            fire.append(c)
        out['arrow_' + nm] = {'idle': (8, True, idle), 'fire': (14, False, fire)}
    u_idle = [uturn_panel(0, [0, 0, 1, 2, 2, 1, 0, 0][i]) for i in range(8)]
    u_fire = []
    for i, l in enumerate(LIFT):
        c = uturn_panel(max(0, l), 2 if i in (1, 2, 3) else 1, spin=i // 2)
        if i in (2, 3, 4):
            for (x, y) in ((1, 2), (14, 1), (0, 8), (15, 6)): c.px(x, y + (i - 2), 'f' if (x + i) % 2 else 'h')
        u_fire.append(c)
    out['uturn'] = {'idle': (7, True, u_idle), 'fire': (14, False, u_fire)}
    m_idle = [mochi_blob(i) for i in range(8)]
    m_fire = []
    for i in range(8):
        sp = [0, 2, 3, 2, 1, 1, 0, 0][i]
        c = mochi_blob(0, sp)
        if 1 <= i <= 4:   # ぺたっ!とびちる
            for (x, y) in ((1, 9), (15, 10), (3, 6), (13, 6)): c.px(x, y - (i % 2), 'w')
            c.line(5, 10, 4, 6 - i, 'w'); c.line(11, 10, 12, 6 - i, 'u')
        m_fire.append(c)
    spent = Cv(); spent.ell(8, 12.5, 4.5, 1.6, 'u', shade='U'); spent.erase_circle(7, 12.5, 1.1); spent.px(10, 12, 'w'); spent.outline('U')
    s2 = spent.copy(); s2.px(5, 12, 'w')
    out['mochi'] = {'idle': (6, True, m_idle), 'fire': (12, False, m_fire), 'spent': (2, True, [spent, s2, spent, spent])}
    return out

# ---------------- ハート(家畜になった!) ----------------
def heart_fx():
    fr = []
    for i in range(8):
        c = Cv()
        y = 8 - i
        s = [.5, 1, 1.3, 1.1, 1, 1, .9, .7][i]
        if i < 7:
            c.ell(6.5, y, 2.2 * s, 2 * s, 'p', hi='w'); c.ell(9.5, y, 2.2 * s, 2 * s, 'p', hi='w')
            for k in range(int(4 * s) + 1): c.line(8 - (4 * s - k), y + 1 + k, 8 + (4 * s - k) - 1, y + 1 + k, 'p')
            c.outline('P')
        for (x, yy) in ((2, 12), (14, 11), (3, 4), (13, 3)):
            if (x + i) % 3 == 0: c.px(x, yy - i // 2, 'h')
        fr.append(c)
    return fr
