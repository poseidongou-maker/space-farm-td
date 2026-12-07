from lib import *

# ---------------- crops ----------------
def mound(c):
    c.ell(8, 14.5, 5, 2.2, 'b', shade='B'); return c

def turnip(c, sway, ripe=False, m=True):
    if m: mound(c)
    s = sway
    c.line(7, 9, 5 + s, 4, 'N'); c.line(8, 9, 9 + s, 3, 'n'); c.line(9, 9, 12 + s, 5, 'N')
    c.ell(5 + s, 4, 1.6, 1.2, 'n'); c.ell(9 + s, 3, 1.6, 1.4, 'e', shade='n'); c.ell(12 + s, 5, 1.6, 1.2, 'n')
    r = 3.6 if ripe else 3.1
    c.ell(8, 11.5, r, 2.8, 'w', shade='u')
    for x in range(3, 13):
        for y in range(8, 11):
            if c.get(x, y) in 'wu': c.px(x, y, 'v' if y < 10 else 'P' if c.get(x, y) == 'u' else 'v')
    c.px(6, 9, 'p'); c.px(8, 14, 'w'); c.px(8, 15, 'u')
    return c

def corn(c, sway, ripe=False, m=True):
    if m: mound(c)
    s = sway
    c.rect(7, 3, 2, 11, 'N'); c.rect(7, 3, 1, 11, 'n')
    c.line(7, 9, 3 + s, 6, 'n'); c.line(8, 7, 12 + s, 4, 'n'); c.line(7, 12, 3 + s, 11, 'N'); c.line(8, 11, 13 + s, 9, 'N')
    c.px(7 + (s > 0), 1, 'e'); c.px(8, 2, 'e')
    # cob
    top = 4 if ripe else 5
    c.rect(9, top, 3, 6, 'y'); c.rect(11, top + 1, 1, 5, 'O')
    for y in range(top, top + 6, 2): c.px(10, y, 'h')
    c.line(9, top + 6, 9, top + 3, 'n'); c.px(12, top + 5, 'n')
    c.px(10, top - 1, 'h') if ripe else None
    return c

def tomato(c, sway, ripe=False, m=True):
    if m: mound(c)
    c.rect(12, 3, 1, 10, 'b')
    c.ell(7.5 + sway * .5, 8, 5.2, 5, 'n', shade='N', hi='e')
    for (x, y) in ((5, 6), (9, 9), (5, 11)) + (((10, 4),) if ripe else ()):
        c.rect(x, y, 2, 2, 'r'); c.px(x + 1, y + 1, 'R'); c.px(x, y, 'w' if ripe else 'f')
        c.px(x, y - 1, 'N')
    return c

def melon(c, sway, ripe=False, m=True):
    if m: mound(c)
    c.line(2, 13, 5, 11, 'N'); c.ell(3 + sway, 10, 1.8, 1.4, 'n'); c.ell(13 - sway, 11, 1.8, 1.4, 'n')
    top = 5 if ripe else 6
    pts = [" ..tt.. ", ".tcttT.", "tcwtTtT", "ttcTtTT", "TtTtTTT", ".TTtTT.", "..TTT.."]
    for j, r in enumerate(pts):
        for i, ch in enumerate(r.strip(' ') if False else r):
            if ch not in '. ': c.px(4 + i, top + j, ch)
    c.px(7, top - 1, 'N'); c.px(8, top - 2, 'n')
    return c

CROPS = {'turnip': turnip, 'corn': corn, 'tomato': tomato, 'melon': melon}

# ---- 品種合成(src/game-fusion.js)で生まれるかけあわせの作物。親の特徴を1つずつ組み合わせる ----
def _bulb(c, body, shade, top=None, r=3.1, net=None):
    """カブ形の実(下がふくらんだ丸)。top = 肩の色、net = 網目の色(メロン風)"""
    c.ell(8, 11.5, r, 2.8, body, shade=shade)
    if top:
        for x in range(3, 13):
            for y in range(8, 10):
                if c.get(x, y) in (body, shade): c.px(x, y, top)
    if net:
        for (x, y) in ((6, 10), (7, 11), (8, 12), (9, 11), (10, 10), (7, 13), (9, 13), (8, 10)):
            if c.get(x, y) in (body, shade): c.px(x, y, net)
    c.px(8, 14, body); c.px(8, 15, shade)
    return c

def _tuft(c, s, calyx=False):
    """カブの葉(3枚)。calyx = トマトのへた(緑の星)を根元に"""
    c.line(7, 9, 5 + s, 4, 'N'); c.line(8, 9, 9 + s, 3, 'n'); c.line(9, 9, 12 + s, 5, 'N')
    c.ell(5 + s, 4, 1.6, 1.2, 'n'); c.ell(9 + s, 3, 1.6, 1.4, 'e', shade='n'); c.ell(12 + s, 5, 1.6, 1.2, 'n')
    if calyx:
        for (x, y) in ((6, 8), (7, 7), (8, 8), (9, 7), (10, 8)): c.px(x, y, 'N')
    return c

def kabucorn(c, sway, ripe=False, m=True):
    """カブコーン: カブの実から、葉の代わりにトウモロコシの茎と小さな穂が生える"""
    if m: mound(c)
    s = sway
    c.rect(7, 3, 2, 6, 'N'); c.rect(7, 3, 1, 6, 'n')
    c.line(7, 7, 3 + s, 5, 'n'); c.ell(3 + s, 5, 1.4, 1.1, 'e', shade='n')
    c.px(7 + (s > 0), 1, 'e'); c.px(8, 2, 'e')
    top = 2 if ripe else 3
    c.rect(9, top, 3, 4, 'y'); c.rect(11, top + 1, 1, 3, 'O')
    for y in range(top, top + 4, 2): c.px(10, y, 'h')
    c.line(9, top + 4, 9, top + 2, 'n')
    _bulb(c, 'w', 'u', top='v', r=3.6 if ripe else 3.1)
    c.px(6, 9, 'p')
    return c

def tomakabu(c, sway, ripe=False, m=True):
    """トマカブ: カブの形でトマトの赤。根元にトマトのへた"""
    if m: mound(c)
    _tuft(c, sway)
    _bulb(c, 'r', 'R', r=3.6 if ripe else 3.1)
    for (x, y) in ((6, 8), (7, 7), (8, 8), (9, 7), (10, 8)): c.px(x, y, 'N')
    c.px(6, 10, 'w'); c.px(6, 11, 'f')
    return c

def kabumelon(c, sway, ripe=False, m=True):
    """メロカブ: カブの形で、メロンの青緑と白い網目"""
    if m: mound(c)
    _tuft(c, sway)
    _bulb(c, 't', 'T', r=3.6 if ripe else 3.1, net='c')
    c.px(6, 9, 'w')
    return c

def _cob(c, sway, ripe, body, shade, hi, ex=None):
    c.rect(7, 3, 2, 11, 'N'); c.rect(7, 3, 1, 11, 'n')
    s = sway
    c.line(7, 9, 3 + s, 6, 'n'); c.line(8, 7, 12 + s, 4, 'n'); c.line(7, 12, 3 + s, 11, 'N'); c.line(8, 11, 13 + s, 9, 'N')
    c.px(7 + (s > 0), 1, 'e'); c.px(8, 2, 'e')
    top = 4 if ripe else 5
    c.rect(9, top, 3, 6, body); c.rect(11, top + 1, 1, 5, shade)
    for y in range(top, top + 6, 2): c.px(10, y, hi)
    if ex: ex(c, top)
    c.line(9, top + 6, 9, top + 3, 'n'); c.px(12, top + 5, 'n')
    return c

def tomacorn(c, sway, ripe=False, m=True):
    """トマコーン: トウモロコシの穂が、つやつやのトマトの粒"""
    if m: mound(c)
    def ex(c, top):
        c.px(9, top + 1, 'w'); c.px(9, top + 4, 'f')
        c.ell(4, 13, 1.6, 1.4, 'r', shade='R'); c.px(3, 12, 'w'); c.px(4, 11, 'N')   # 足もとに小さなトマト
    return _cob(c, sway, ripe, 'r', 'R', 'f', ex)

def melocorn(c, sway, ripe=False, m=True):
    """メロコーン: トウモロコシの穂が、メロンの網目もよう"""
    if m: mound(c)
    def ex(c, top):
        for y in range(top + 1, top + 6, 2): c.px(9, y, 'c'); c.px(11, y - 1, 'c')
    return _cob(c, sway, ripe, 't', 'T', 'c', ex)

def tomamelon(c, sway, ripe=False, m=True):
    """トマメロン: メロンの形と網目で、トマトの赤。てっぺんにへた"""
    if m: mound(c)
    c.line(2, 13, 5, 11, 'N'); c.ell(3 + sway, 10, 1.8, 1.4, 'n'); c.ell(13 - sway, 11, 1.8, 1.4, 'n')
    top = 5 if ripe else 6
    pts = [" ..rr.. ", ".rfrrR.", "rfwrRrR", "rrfRrRR", "RrRrRRR", ".RRrRR.", "..RRR.."]
    for j, r in enumerate(pts):
        for i, ch in enumerate(r):
            if ch not in '. ': c.px(4 + i, top + j, ch)
    for (x, y) in ((6, top - 1), (7, top - 2), (8, top - 1), (9, top - 2), (10, top - 1)): c.px(x, y, 'N')
    c.px(8, top - 3, 'n')
    return c

HYBRIDS = {'kabucorn': kabucorn, 'tomakabu': tomakabu, 'kabumelon': kabumelon, 'tomacorn': tomacorn, 'melocorn': melocorn, 'tomamelon': tomamelon}
CROPS.update(HYBRIDS)

def bend(cv, lean, pivot):
    """wind bend: rows above `pivot` slide sideways, more toward the top (lean = px at row 0)"""
    c = Cv(cv.w, cv.h)
    for y in range(cv.h):
        o = round(lean * (pivot - y) / pivot) if y < pivot else 0
        for x in range(cv.w):
            if cv.g[y][x] != '.': c.px(x + o, y, cv.g[y][x])
    return c

PIVOT = {'turnip': 9, 'corn': 14, 'tomato': 14, 'melon': 12,
         'kabucorn': 10, 'tomakabu': 9, 'kabumelon': 9, 'tomacorn': 14, 'melocorn': 14, 'tomamelon': 12}

def plant(f, sway, ripe=False, sx=1.0, sy=1.0, lean=0, pivot=14):
    p = f(Cv(), sway, ripe, m=False)
    if sx != 1 or sy != 1: p = scale(p, sx, sy, 8, 14)
    if lean: p = bend(p, lean, pivot)
    c = mound(Cv()).over(p)
    return c.outline()

# 完熟(ripe)は色を濃く・熟した色味に(育った grown とはっきり見分けがつくように)
RIPE = {
    'turnip': {'v': 'a', 'P': 'A', 'w': 'W'},                 # 赤紫の濃い肩、あたたかいクリーム色の実
    'corn':   {'y': 'F', 'O': 'I', 'h': 'H', 'e': 'j'},       # 金色〜だいだいの粒、茶色くなったひげ
    'tomato': {'r': 'E', 'R': 'J', 'w': '1'},               # 深い赤(つやも赤みがかる)
    'melon':  {'t': 'Y', 'T': 'Z', 'c': 'i'},                 # 黄緑に色づいて、あたたかい網目
    # かけあわせ(親の完熟の色を合わせる)
    'kabucorn':  {'v': 'a', 'P': 'A', 'w': 'W', 'y': 'F', 'O': 'I', 'h': 'H'},
    'tomakabu':  {'r': 'E', 'R': 'J', 'w': '1'},
    'kabumelon': {'t': 'Y', 'T': 'Z', 'c': 'i'},
    'tomacorn':  {'r': 'E', 'R': 'J', 'w': '1', 'e': 'j'},
    'melocorn':  {'t': 'Y', 'T': 'Z', 'c': 'i', 'e': 'j'},
    'tomamelon': {'r': 'E', 'R': 'J', 'w': '1', 'f': '1'},
}
# 黄金の品種(合成のぞろ目): 実の色を金色に(葉は緑のまま)
GOLD = {'w': 'h', 'W': 'h', 'u': 'y', 'U': 'o', 'v': 'y', 'P': 'o', 'p': 'h', 'a': 'o', 'A': 'O', 'r': 'y', 'R': 'O', 'E': 'y', 'J': 'O', 'f': 'h', '1': 'h',
        't': 'y', 'T': 'o', 'c': 'h', 'Y': 'y', 'Z': 'o', 'i': 'h', 'y': 'h', 'O': 'o', 'F': 'y', 'I': 'O', 'H': 'h'}
def gold_sprite(kind):
    fr = crop_sprite(kind)
    out = {}
    for aid, (fps, loop, cs) in fr.items():
        frames = []
        for i, c in enumerate(cs):
            g = c.recolor(GOLD)
            if aid in ('grown', 'ripe', 'seed'):   # きらきら
                x, y = ORBIT[(i * 3) % 8]; g.px(x, y, 'w')
            frames.append(g)
        out[aid] = (fps, loop, frames)
    return out

ORBIT = [(3, 3), (8, 1), (13, 3), (14, 8), (12, 12), (4, 12), (2, 8), (3, 5)]

def crop_sprite(kind):
    f = CROPS[kind]; fr = {}
    # seed: soil breathes, the seed swells, a shoot tip peeks out and wiggles, then tucks back (8 @6)
    sd = []
    sw_ = [1, 1.08, 1.1, 1.1, 1.1, 1.08, 1, .95]
    for i in range(8):
        c = mound(Cv()); c.ell(8, 12.5 - (2 <= i <= 5) * .5, 1.4 + (sw_[i] - 1) * 1.5, sw_[i], 'u', shade='U')
        if i == 1: c.px(8, 11, 'U')
        if i == 2: c.px(8, 11, 'e')
        if i == 3: c.px(8, 10, 'e'); c.px(9, 10, 'n')
        if i == 4: c.px(8, 10, 'e'); c.px(7, 9, 'n'); c.px(9, 10, 'n')
        if i == 5: c.px(8, 10, 'e'); c.px(7, 10, 'n')
        if i == 6: c.px(8, 11, 'e')
        if i == 7: c.px(6, 14, 'B'); c.px(10, 14, 'B')
        sd.append(c.outline())
    fr['seed'] = (6, True, sd)
    # sprout: two leaves sway with the stem tip leading and leaves lagging (8 @6)
    sp = []
    SW = [0, .5, 1, 1, .5, -.5, -1, -1]
    LG = [-1, -.5, 0, .5, 1, .5, 0, -.5]          # leaves lag the stem
    for i in range(8):
        c = mound(Cv()); c.rect(8, 9, 1, 4, 'n')
        s_, l_ = SW[i], LG[i]
        c.ell(6 + l_ * .7, 9 - l_ * .5, 1.8, 1.1, 'e', shade='n'); c.ell(10.5 + l_ * .7, 8 + l_ * .5, 1.8, 1.1, 'e', shade='n')
        c.px(8 + s_, 8, 'n'); c.px(8 + s_ * 1.5, 7, 'e')     # the growing tip leads the sway
        sp.append(c.outline())
    fr['sprout'] = (6, True, sp)
    # grown: smooth sway through in-betweens, slight stretch as it swings back (8 @8)
    # leaves (sway) lead, the stalk bends after them (lean, lagging 2 frames) -> 8 distinct in-betweens
    gs = [0, 1, 1, 1, 0, -1, -1, -1]
    gl = [-2, -1, 0, 1, 2, 1, 0, -1]
    amp = 1
    fr['grown'] = (8, True, [plant(f, gs[i], lean=gl[i] * amp, pivot=PIVOT[kind]) for i in range(8)])
    # ripe: pop (stretch / squash / settle), then sway, with a sparkle orbiting
    rp = []
    sq = [(.9, 1.15), (1.12, .9), (1, 1), (1, 1), (1, 1), (1, 1), (1, 1), (1, 1)]
    sw = [0, 0, 0, 1, 1, 0, -1, -1]
    for i in range(8):
        c = plant(f, sw[i], True, *sq[i]).recolor(RIPE[kind])
        x, y = ORBIT[i]
        sparkle(c, x, y, big=(i % 2 == 0))
        px, py = ORBIT[(i + 4) % 8]; c.px(px, py, 'h')
        rp.append(c)
    fr['ripe'] = (6, True, rp)
    # eaten: tug (anticipation) -> bites with chunks flying -> stalk snaps -> stump, crumbs settle (8 @13)
    e = []
    base = f(Cv(), 0)
    t0 = mound(Cv()).over(scale(f(Cv(), -1, m=False), 1.06, .9, 8, 14)).outline()
    dots(t0, [(13, 4, 'w'), (14, 6, 'w')], None); e.append(t0)
    b1 = base.copy(); b1.erase_circle(12, 5, 3); mound(b1); b1.outline()
    dots(b1, [(14, 2, 'e'), (15, 4, 'n'), (13, 1, 'w')], None); e.append(b1)
    b2 = base.copy(); b2.erase_circle(12, 5, 4); b2.erase_circle(4, 6, 3.5); mound(b2); b2.outline()
    dots(b2, [(15, 1, 'e'), (1, 2, 'n'), (2, 3, 'e'), (15, 6, 'u')], None); e.append(b2)
    b3 = base.copy(); b3.erase_circle(12, 5, 4); b3.erase_circle(4, 6, 3.5); b3.erase_circle(8, 3, 3.5); mound(b3); b3.outline()
    dots(b3, [(0, 0, 'e'), (15, 0, 'n'), (1, 5, 'n'), (14, 7, 'e'), (7, 0, 'u')], None); e.append(b3)
    st = mound(Cv()); st.rect(7, 10, 3, 3, 'N'); st.px(7, 9, 'N'); st.px(9, 9, 'n'); st.outline()
    # snap: the bitten remains collapse
    rem = f(Cv(), 0, m=False); rem.erase_circle(12, 5, 4); rem.erase_circle(4, 6, 3.5); rem.erase_circle(8, 3, 3.5)
    rem = scale(rem, 1.15, .55, 8, 13)      # what is left slumps onto the stump
    sn = mound(Cv()).over(rem).over(st).outline()
    dots(sn, [(1, 3, 'e'), (14, 2, 'n'), (2, 7, 'u'), (15, 8, 'e')], None); e.append(sn)
    s1 = st.copy(); dots(s1, [(1, 4, 'e'), (14, 3, 'n'), (3, 9, 'e'), (13, 8, 'u')], None); e.append(s1)
    s2 = st.copy(); dots(s2, [(2, 10, 'e'), (13, 12, 'n'), (3, 13, 'e'), (12, 11, 'u')], None); e.append(s2)
    s3 = st.copy(); dots(s3, [(3, 15, 'e'), (13, 14, 'e'), (12, 15, 'n')], None); e.append(s3)
    fr['eaten'] = (13, False, e)
    return fr

# ---------------- enemies ----------------
def shadow(c, x0, w, y=15):
    for x in range(x0, x0 + w):
        if c.get(x, y) == '.': c.px(x, y, 'K')
    return c

def bug(leg=0, dy=0, chomp=0, wing=0, air=False):
    c = Cv(16, 16)
    y = dy
    fy = 13 + (dy if air else 0)
    c.ell(7, 10 + y, 5, 2.2, 'n', shade='N')                 # body
    c.rect(4, 11 + y, 7, 1, 'e')                              # belly stripe
    if wing == 0:
        c.ell(6, 8.6 + y, 4.5, 1.3, 'N', hi='n')              # folded wing
    c.ell(12, 9 + y, 2.4, 2.2, 'n', shade='N')                # head
    c.px(12, 8 + y, 'w'); c.px(13, 8 + y, 'K'); c.px(13, 7 + y, 'w')
    at = [(13, 3), (14, 4), (12, 3), (13, 4)][leg % 4]
    c.line(12, 6 + y, at[0], at[1] + y, 'e'); c.px(at[0] + 1, at[1] + y, 'e')   # antenna
    c.px(14, 11 + y, 'R' if chomp else 'N'); c.px(14 + chomp, 10 + y + chomp, 'N')
    if air:   # legs trail straight back
        c.line(7, 10 + y, 2, fy - 1, 'N'); c.px(2, fy - 1, 'e')
        c.line(9, 12 + y, 7, fy, 'N'); c.line(11, 11 + y, 10, fy, 'N')
    else:
        kx, ky, fx_ = [(4, 6, 2), (3, 7, 1), (4, 6, 2), (5, 7, 3), (5, 5, 3)][leg]
        c.line(7, 10 + y, kx, ky + y, 'N'); c.line(kx, ky + y, fx_, fy, 'N')
        c.px(kx, ky + y, 'e')
        a = [(0, 0), (1, -1), (0, 0), (-1, 1), (0, 0)][leg]
        c.line(9, 12 + y, 9 + a[0], fy, 'N'); c.line(11, 11 + y, 11 + a[1], fy, 'N')
    c.outline()
    if wing:   # translucent flutter wings over the back
        tip = [(0, 0), (3, 2), (2, 6), (2, 9)][wing]
        w = Cv()
        w.line(8, 8 + y, tip[0], tip[1] + y, 'l', th=2)
        w.line(8, 8 + y, tip[0] + 1, tip[1] + y + 1, 'L')
        w.px(tip[0], tip[1] + y, 'w')
        w.outline('K')
        c = c.over(w)
    return c

def beetle(leg=0, dy=0, chomp=0, stomp=False):
    c = Cv()
    off = [(0, 0), (1, -1), (0, 0), (-1, 1)][leg]
    lift = [(0, 0), (1, 0), (0, 0), (0, 1)][leg]
    c.ell(7, 10 + dy, 6, 5, 'v', shade='V', hi='p')            # shell
    for x in range(1, 14):
        for yy in range(11 + dy, 16): c.px(x, yy, '.') if c.get(x, yy) in 'vVp' else None
    c.rect(2, 11 + dy, 11, 1, 'V')
    c.line(7, 6 + dy, 9, 10 + dy, 'V')
    c.px(5, 7 + dy, 'w'); c.px(4, 8 + dy, 'p')
    c.ell(13, 10 + dy, 1.9, 1.8, 'K')
    c.px(14, 9 + dy, 'r' if not stomp else 'f')
    c.line(14, 8 + dy, 15, 6 + dy + chomp, 'g')
    c.px(15, 11 + dy, 'g'); c.px(15, 10 + dy + chomp, 'g') if chomp else None
    for i, x in enumerate((4, 7, 10)):
        o = off[i % 2]; l = lift[i % 2]
        c.line(x, 12 + dy, x - 1 + o, 13 - l, 'K'); c.px(x - 1 + o, 14 - l, 'G')
    c.outline()
    if stomp:
        dots(c, [(0, 15, 'U'), (1, 14, 'u'), (13, 15, 'U'), (14, 14, 'u')], None)
    return c

def beetle_flipped(f=0):
    # ひっくり返った甲殻ビートル(かかし灯台の光で目がくらんだ): 甲羅が下・おなかが上、6本の足をジタバタ、
    # 甲羅がゆりかごのように左右にゆれて、頭の上に目がまわる星。f = フレーム(0〜5)
    import math as _m
    c = Cv()
    rock = [0, 1, 1, 0, -1, -1][f % 6]
    cx = 7 + rock * 0.6
    c.ell(cx, 12.4, 6.0, 3.4, 'v', shade='V', hi='p')         # 甲羅(下、ドーム)
    for x in range(16):
        for yy in range(0, 11): c.px(x, yy, '.') if c.get(x, yy) in 'vVp' else None
    c.ell(cx, 10.8, 5.2, 2.0, 'u', shade='U')                  # おなか(上を向いている)
    for i in (-2, 0, 2): c.px(cx + i, 10, 'U')                  # おなかの節
    c.px(cx - 4, 13, 'w'); c.px(cx + 3, 14, 'p')                # 甲羅のつや
    hx = cx + 6                                                  # 頭(右、さかさま)
    c.ell(hx, 11.4, 1.8, 1.7, 'K')
    c.outline()
    c.px(hx, 11, 'w'); c.px(hx + 1, 10, 'w')                    # ぐるぐるの目
    c.px(hx + 1, 13, 'g'); c.px(hx + 2, 14 if f % 2 else 13, 'g')  # 触角がぶらん
    # 足: 3対、上に向かってジタバタ(フレームごとに交互に曲げる)
    for i, x in enumerate((cx - 3, cx, cx + 3)):
        ph = (f + i) % 3
        kx, ky, tx, ty = [(-1, 6, -2, 4), (1, 6, 1, 3), (0, 6, 1, 5)][ph]
        c.line(x, 9, x + kx, ky, 'K'); c.line(x + kx, ky, x + tx, ty, 'K'); c.px(x + tx, ty, 'G')
    # 目がまわる星(頭の上をくるくる)
    for k in range(2):
        a = f / 6 * 6.283 + k * 3.14
        sx, sy = 12.5 + _m.cos(a) * 2.2, 5 + _m.sin(a) * 1.2
        c.px(sx, sy, 'h'); c.px(sx - 1, sy, 'y' if k else 'f'); c.px(sx + 1, sy, 'y' if k else 'f'); c.px(sx, sy - 1, 'y'); c.px(sx, sy + 1, 'y')
    return c

def crow(wing=0, mode='fly', peck=0, by=7, tail=0, blink=False):
    c = Cv()
    if mode == 'fly':
        c.ell(7.5, by, 4.2, 2.4, 'X', shade='K', hi='x')
        c.line(3, by, 1, by - 1, 'X'); c.px(1, by, 'K'); c.px(0, by - 1, 'K')
        c.ell(11.5, by - 1.5, 2.2, 2, 'X', hi='x')
        c.px(12, by - 2, 'h'); c.rect(14, by - 2, 2, 1, 'f'); c.px(14, by - 1, 'O')
        wy = wing
        if wy < 0:
            for i in range(3): c.line(5 + i, by - 1, 3 + i * 2, by + wy + (1 if i == 1 else 0), 'x' if i < 2 else 'X')
        else:
            for i in range(3): c.line(5 + i, by + 1, 3 + i * 2, by + wy, 'x' if i < 2 else 'X')
        c.px(8, by + 2, 'f'); c.px(9, by + 2, 'f')          # tucked feet
        c.outline()
        c.rect(5, 15, 6, 1, 'K')
    else:
        by = 10
        c.ell(7, by, 4.2, 2.6, 'X', shade='K', hi='x')
        c.line(3, by - 1, 1, by - 3 + tail, 'X'); c.px(0, by - 4 + tail * 2, 'K')
        hx, hy = [(11.5, by - 2.5), (12.5, by), (12.2, by - 1.3)][peck]
        c.ell(hx, hy, 2.2, 2, 'X', hi='x')
        c.px(int(hx), int(hy) - 1, 'K' if blink else 'h')
        if peck == 1: c.rect(14, by + 1, 2, 1, 'f'); c.px(15, by + 2, 'O')
        elif peck == 2: c.rect(14, by - 1, 2, 1, 'f'); c.px(14, by, 'O')
        else: c.rect(14, by - 3, 2, 1, 'f'); c.px(14, by - 2, 'O')
        c.line(5, by - 1, 9, by - 1, 'K')
        c.px(6, 13, 'f'); c.px(6, 14, 'f'); c.px(8, 13, 'f'); c.px(8, 14, 'f')
        c.outline()
    return c

def queen(leg=0, dy=0, chomp=0, wing=0, eye=0):
    c = Cv(32, 32)
    y = dy
    c.ell(14, 20 + y, 10, 4.6, 'n', shade='N', hi='e')
    for x in range(7, 22, 3): c.line(x, 17 + y, x, 23 + y, 'N')
    c.rect(8, 23 + y, 13, 1, 'e')
    # royal wings: raised translucent membrane, flutter by `wing`
    wl = Cv(32, 32)
    wh = [0, 2, 5, 7, 6, 4, 2, 1][wing % 8]
    for k, (col, sh, off) in enumerate((('V', 'V', 2), ('v', 'V', 0))):
        rx, ry = 18, 15 + y
        tx, ty = 3 + off, 15 + y - wh - off
        for i in range(12):
            t = i / 11
            r = 1.0 + 1.8 * math.sin(math.pi * min(1, t * 1.15))
            wl.ell(rx + (tx - rx) * t, ry + (ty - ry) * t, r, r * .8, col, shade=sh, hi='p' if k else None)
        wl.line(rx, ry, tx + 2, ty + 1, 'P')
    c = c.over(wl)
    c.ell(24, 17 + y, 4.6, 4.4, 'n', shade='N', hi='e')
    ec = ['r', 'f', 'y', 'f'][eye % 4]
    c.rect(25, 14 + y, 3, 3, ec); c.px(26, 15 + y, 'w'); c.px(27, 16 + y, 'R')
    c.rect(22, 13 + y, 2, 1, 'K')                                    # angry brow
    c.art(20, 9 + y, ["h.h.h", "hyhyh", "yyyyy", "OOOOO"])
    c.px(22, 10 + y, 'r' if eye % 2 == 0 else 'p')
    sw = [0, 1, 0, -1][leg % 4]
    c.line(23, 9 + y, 27 + sw, 3 + y, 'e'); c.line(25, 11 + y, 30 + sw, 6 + y, 'e')
    c.px(27 + sw, 2 + y, 'h'); c.px(30 + sw, 5 + y, 'h')
    c.rect(28, 20 + y + chomp, 2, 2, 'R'); c.rect(28, 18 + y - chomp, 2, 1, 'N')
    kx, ky, fx_ = [(8, 9, 4), (6, 11, 2), (8, 9, 4), (10, 11, 6)][leg % 4]
    c.line(14, 20 + y, kx, ky + y, 'N', th=2); c.line(kx, ky + y, fx_, 28, 'N', th=2)
    c.rect(kx, ky + y, 2, 2, 'e')
    a = [(0, 0), (2, -2), (0, 0), (-2, 2)][leg % 4]
    for i, x in enumerate((17, 21, 25)):
        c.line(x, 23 + y, x + a[i % 2], 28, 'N', th=2)
    c.outline()
    if eye % 4 == 2:   # eye glow halo
        for (a_, b_) in ((24, 13), (29, 15), (28, 12)):
            if c.get(a_, b_ + y) == '.': c.px(a_, b_ + y, 'h')
    return c

def die_seq(base, n_puff=4, big=False):
    """flash -> spin -> flip -> flatten -> puff that dissipates"""
    w, h = base.w, base.h
    out = [flash(base)]
    sp = ground(rotate(base, -45, w / 2, h * .6)); out.append(sp)
    up = ground(base.flipy()); out.append(up)
    flat = scale(up, 1.25, .5); out.append(flat)
    r = h * (.22 if not big else .2)
    cy = h - h * .3
    for k in range(n_puff):
        f = k / max(n_puff - 1, 1)
        cl = cloud(w, h, w / 2, cy - f * h * .15, r * (1 + f * .5), seed=k, holes=f * .55,
                   cols=('w', 'g') if k < 2 else ('g', 'G'), edge='G' if k < 2 else None)
        if k == 0: cl = flat.over(cl)
        for j in range(3 + k):
            a = j / (3 + k) * 6.283 + k
            cl.px(w / 2 + math.cos(a) * r * (1.6 + f), cy + math.sin(a) * r * (1.2 + f), 'g' if k < 2 else 'G')
        out.append(cl)
    return out

def enemy_sprite(kind):
    fr = {}
    if kind == 'bug':
        # hop: crouch -> launch -> apex flutter -> descend -> land squash -> settle (8 @13)
        walk = [bug(4, 1), bug(0, -2, wing=1, air=True), bug(0, -4, wing=2, air=True), bug(0, -4, wing=3, air=True),
                bug(0, -3, wing=2, air=True), bug(0, -1, wing=1, air=True), scale(bug(0, 0), 1.12, .88), bug(2, 0)]
        for i in (1, 2, 3, 4, 5): walk[i] = shadow(walk[i], 4 + (i in (2, 3, 4)), 7 - 2 * (i in (2, 3, 4)))
        dots(walk[6], [(1, 15, 'U'), (13, 15, 'U')], None)
        dots(walk[7], [(0, 14, 'U'), (14, 14, 'U')], None)
        # eat: head dips and chomps, antennae twitch, crumbs fly and fall (8 @14)
        eq = [(0, 0, 0), (0, 1, 0), (0, 1, 1), (2, 1, 1), (2, 1, 0), (2, 0, 0), (0, 1, 1), (2, 0, 1)]
        eat = [bug(l, d, ch) for (l, d, ch) in eq]
        crumbs = [[], [], [(15, 12, 'e')], [(15, 11, 'n'), (14, 14, 'e')], [(15, 13, 'n'), (14, 15, 'e')], [(15, 15, 'n')],
                  [(15, 12, 'e'), (13, 15, 'e')], [(15, 13, 'e')]]
        for c_, cr in zip(eat, crumbs): dots(c_, cr, None)
        base = bug(0); fps = 13; efps = 14
    elif kind == 'beetle':
        # heavy stomp: plant (squash, dust) -> lift -> rise -> pass, other side (8 @11)
        walk = [beetle(0, 1, stomp=True), beetle(1), beetle(1, -1), beetle(2), beetle(2, 1, 1, stomp=True), beetle(3), beetle(3, -1), beetle(0)]
        walk[0] = scale(walk[0], 1.08, .94); walk[4] = scale(walk[4], 1.08, .94)
        dots(walk[1], [(0, 14, 'U'), (14, 13, 'U')], None)     # dust drifts up and fades after each stomp
        dots(walk[5], [(1, 13, 'U'), (15, 14, 'U')], None)
        dots(walk[3], [(15, 15, 'U')], None)
        dots(walk[7], [(0, 15, 'U')], None)
        eq = [(0, 0, 0), (0, 0, 1), (0, 1, 2), (0, 1, 1), (1, 1, 0), (0, 1, 1), (0, 0, 2), (3, 0, 1)]
        eat = [beetle(l, d, ch) for (l, d, ch) in eq]
        crumbs = [[], [], [(15, 12, 'e')], [(15, 13, 'e'), (14, 15, 'n')], [(15, 14, 'n'), (13, 15, 'e')], [(15, 12, 'n')], [(15, 13, 'e'), (15, 15, 'n')], []]
        for c_, cr in zip(eat, crumbs): dots(c_, cr, None)
        base = beetle(0); fps = 11; efps = 12
    elif kind == 'crow':
        # full wingbeat in 8: up-stroke -> down-stroke (body dips on the power stroke), feather lags (8 @16)
        wings = [-5, -4, -2, 0, 2, 3, 1, -2]
        bys = [8, 8, 7, 6, 6, 6, 7, 8]
        walk = [crow(wings[i], by=bys[i]) for i in range(8)]
        dots(walk[4], [(1, 11, 'X')], None); dots(walk[5], [(0, 12, 'x')], None)
        pk = [(0, 0, 0), (2, 0, 0), (1, 0, 0), (1, 1, 0), (2, 1, 0), (0, 1, 0), (0, 0, 1), (2, 0, 1)]
        eat = [crow(mode='ground', peck=p_, tail=t_, blink=bool(b_)) for (p_, t_, b_) in pk]
        crumbs = [[], [], [(13, 14, 'e'), (15, 13, 'n')], [(13, 13, 'e'), (15, 12, 'n'), (12, 12, 'e')], [(12, 11, 'e'), (15, 14, 'n')],
                  [(11, 13, 'e')], [(11, 15, 'e')], []]
        for c_, cr in zip(eat, crumbs): dots(c_, cr, None)
        base = crow(-2); fps = 16; efps = 16
    else:
        walk = [queen(i % 4, (-1 if i % 2 else 0), wing=i, eye=i) for i in range(8)]
        qd = [1, 1, 2, 2, 2, 1, 1, 1]; qc = [0, 1, 1, 2, 1, 0, 1, 0]
        eat = [queen(0, qd[i], qc[i], wing=i % 4, eye=i % 4) for i in range(8)]
        for i, cr in ((2, [(31, 24, 'e')]), (3, [(31, 25, 'n'), (30, 27, 'e')]), (4, [(31, 27, 'n')]), (6, [(30, 25, 'e')])):
            dots(eat[i], cr, None)
        base = queen(0); fps = 8; efps = 12
    fr['walk'] = (fps, True, walk)
    fr['eat'] = (efps, True, eat)
    if kind == 'beetle':   # かかし灯台の光でひっくり返ってジタバタ(data/states.js の enemy.flip)
        fr['flip'] = (12, True, [beetle_flipped(i) for i in range(6)])
    kb = 2 if kind != 'queen' else 3
    k1 = rotate(base, 10, base.w / 2, base.h).shift(-kb, -1)
    k2 = rotate(base, 5, base.w / 2, base.h).shift(-(kb // 2 + 1), 0)
    fr['hit'] = (22, False, [flash(base), flash(k1), k1, k2, base.shift(-1, 0),
                             scale(base, 1.06, .94, base.w / 2, base.h), scale(base, .94, 1.08, base.w / 2, base.h), base])
    db = crow(mode='ground') if kind == 'crow' else base
    fr['die'] = (12 if kind != 'queen' else 10, False, die_seq(db, 5 if kind == 'queen' else 4, kind == 'queen'))
    return fr
