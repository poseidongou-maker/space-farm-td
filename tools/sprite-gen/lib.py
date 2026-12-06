import math, random, copy

PAL = {
 'k':'#1e1828','K':'#3a3048','X':'#4a3e66','x':'#6a5a8a',
 'o':'#e09a3c','O':'#a8642a','y':'#ffd86a','h':'#fff0a0','f':'#ff8a2a',
 'c':'#80f0ff','C':'#3ab0c8','w':'#f2eee0','g':'#9a98a8','G':'#5e5a70',
 'l':'#a8dcf4','L':'#5a9ac8','p':'#ff7ab8','P':'#b04a8a','v':'#9a5ad0','V':'#5a2a80',
 'n':'#6ac04a','N':'#3a7a3a','e':'#b8f070','r':'#e04a3a','R':'#8a2a2a',
 't':'#4ad8c0','T':'#2a8a8a','b':'#8a5a36','B':'#5e3a24','d':'#4a2c1e','D':'#34201a',
 's':'#b8664a','S':'#7e3e34','u':'#d8c8a0','U':'#a89878','m':'#6a7a62','M':'#4a5a50',
 'Q':'#2a3a7a','q':'#4a6ac0','z':'#2a3440',
 # 完熟(ripe)の作物用の濃い色: カブの肩・実、コーンの粒・ひげ、トマトの実、メロンの網目
 'a':'#a0288c','A':'#5c1252','W':'#f2dcc4','j':'#8a5a2a',
 'F':'#f2a22a','I':'#a04c1a','H':'#ffcc3a',
 'E':'#c8122a','J':'#62081a',
 'Y':'#cfd84a','Z':'#86902c','i':'#fae6a4','1':'#ff9a8a',
}

class Cv:
    def __init__(s, w=16, h=16):
        s.w, s.h = w, h
        s.g = [['.'] * w for _ in range(h)]
    def copy(s):
        c = Cv(s.w, s.h); c.g = [r[:] for r in s.g]; return c
    def get(s, x, y):
        return s.g[y][x] if 0 <= x < s.w and 0 <= y < s.h else '.'
    def px(s, x, y, c):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < s.w and 0 <= y < s.h: s.g[y][x] = c
        return s
    def rect(s, x, y, w, h, c):
        for yy in range(y, y + h):
            for xx in range(x, x + w): s.px(xx, yy, c)
        return s
    def art(s, x, y, lines, skip='. '):
        for j, row in enumerate(lines):
            for i, ch in enumerate(row):
                if ch not in skip: s.px(x + i, y + j, ch)
        return s
    def ell(s, cx, cy, rx, ry, c, shade=None, hi=None):
        for y in range(s.h):
            for x in range(s.w):
                dx, dy = (x + .5 - cx) / rx, (y + .5 - cy) / ry
                if dx * dx + dy * dy <= 1.0:
                    ch = c
                    if shade and (dx * .6 + dy * .8) > .45: ch = shade
                    if hi and (dx * .6 + dy * .8) < -.55: ch = hi
                    s.g[y][x] = ch
        return s
    def line(s, x0, y0, x1, y1, c, th=1):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(n + 1):
            t = i / max(n, 1)
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            for a in range(th):
                for b in range(th): s.px(math.floor(x + .5) + a, math.floor(y + .5) + b, c)
        return s
    def erase_circle(s, cx, cy, r):
        for y in range(s.h):
            for x in range(s.w):
                if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r: s.g[y][x] = '.'
        return s
    def outline(s, c='k', diag=False):
        add = []
        for y in range(s.h):
            for x in range(s.w):
                if s.g[y][x] != '.': continue
                nb = [(1,0),(-1,0),(0,1),(0,-1)] + ([(1,1),(1,-1),(-1,1),(-1,-1)] if diag else [])
                if any(s.get(x+a, y+b) not in '.' + c for a, b in nb): add.append((x, y))
        for x, y in add: s.g[y][x] = c
        return s
    def shift(s, dx, dy):
        c = Cv(s.w, s.h)
        for y in range(s.h):
            for x in range(s.w):
                if s.g[y][x] != '.': c.px(x + dx, y + dy, s.g[y][x])
        return c
    def flipy(s):
        c = Cv(s.w, s.h); c.g = [r[:] for r in s.g[::-1]]; return c
    def flipx(s):
        c = Cv(s.w, s.h); c.g = [r[::-1] for r in s.g]; return c
    def recolor(s, m):
        c = s.copy(); c.g = [[m.get(ch, ch) for ch in r] for r in c.g]; return c
    def over(s, o):
        c = s.copy()
        for y in range(s.h):
            for x in range(s.w):
                if o.g[y][x] != '.': c.g[y][x] = o.g[y][x]
        return c
    def bbox(s):
        ys = [y for y in range(s.h) if any(ch != '.' for ch in s.g[y])]
        xs = [x for x in range(s.w) if any(s.g[y][x] != '.' for y in range(s.h))]
        return (min(xs), min(ys), max(xs), max(ys)) if ys else (0, 0, 0, 0)
    def rows(s):
        return [''.join(r) for r in s.g]

def flash(cv):
    return cv.recolor({ch: 'w' for ch in PAL if ch not in 'kKw'})

def ground(cv, bottom=None):
    """shift so lowest pixel sits on row bottom (default h-1)"""
    b = cv.bbox()[3]; bottom = cv.h - 1 if bottom is None else bottom
    return cv.shift(0, bottom - b)

def puff(w, h, cx, cy, r, cols=('w', 'g'), dots=True):
    c = Cv(w, h)
    for (ox, oy, rr) in [(-r*.75, .25*r, r*.55), (r*.75, .3*r, r*.5), (0, -.25*r, r*.65)]:
        c.ell(cx + ox, cy + oy, rr, rr, cols[0], shade=cols[1])
    c.outline('G')
    if dots:
        k = max(1, int(r))
        for (a, b) in [(-1.6, -1.2), (1.7, -1.0), (-1.9, .9), (1.5, 1.4)]:
            c.px(cx + a * k, cy + b * k, cols[1])
    return c

def sparkle(c, x, y, big=False, col='h', core='w'):
    c.px(x, y, core)
    for a, b in [(1,0),(-1,0),(0,1),(0,-1)]: c.px(x+a, y+b, col)
    if big:
        for a, b in [(2,0),(-2,0),(0,2),(0,-2)]: c.px(x+a, y+b, 'y')
    return c

# ---------------- animation helpers ----------------
def scale(cv, sx, sy, ax=None, ay=None):
    """nearest-neighbour scale about anchor (default bottom centre) -> squash & stretch"""
    ax = cv.w / 2 if ax is None else ax; ay = cv.h if ay is None else ay
    c = Cv(cv.w, cv.h)
    for y in range(cv.h):
        for x in range(cv.w):
            u = (x + .5 - ax) / sx + ax; v = (y + .5 - ay) / sy + ay
            c.g[y][x] = cv.get(math.floor(u), math.floor(v))
    return c

def rotate(cv, deg, cx=None, cy=None):
    cx = cv.w / 2 if cx is None else cx; cy = cv.h / 2 if cy is None else cy
    a = math.radians(deg); ca, sa = math.cos(a), math.sin(a)
    c = Cv(cv.w, cv.h)
    for y in range(cv.h):
        for x in range(cv.w):
            dx, dy = x + .5 - cx, y + .5 - cy
            u = ca * dx + sa * dy + cx; v = -sa * dx + ca * dy + cy
            c.g[y][x] = cv.get(math.floor(u), math.floor(v))
    return c

def strip_outline(cv, c='k'):
    return cv.recolor({c: '.'})

def dots(c, pts, col):
    for p in pts:
        if len(p) == 3: c.px(p[0], p[1], p[2])
        else: c.px(p[0], p[1], col)
    return c

def cloud(w, h, cx, cy, r, cols=('w', 'g'), edge='G', seed=0, holes=0.0):
    """soft smoke cloud: 3-5 overlapping blobs, optional dissolve holes"""
    rnd = random.Random(seed)
    c = Cv(w, h)
    if r < .8:
        c.px(cx, cy, cols[1]); return c
    blobs = [(0, 0, 1.0), (-.7, .3, .7), (.7, .35, .65), (-.3, -.5, .6), (.45, -.4, .55)]
    for ox, oy, rr in blobs:
        c.ell(cx + ox * r, cy + oy * r, rr * r, rr * r, cols[0], shade=cols[1])
    if holes and any(ch != "." for r in c.g for ch in r):   # dissolve in clusters (bites out of the cloud), not speckle
        cells = [(x, y) for y in range(h) for x in range(w) if c.g[y][x] != '.']
        n = int(len(cells) * holes / 5) + 1
        for _ in range(n):
            x, y = rnd.choice(cells)
            c.erase_circle(x + .5 + rnd.uniform(-.5, .5), y + .5, 1.3 + rnd.random() * .6)
        # drop orphan pixels
        for y in range(h):
            for x in range(w):
                if c.g[y][x] != '.' and all(c.get(x + a, y + b) == '.' for a, b in ((1,0),(-1,0),(0,1),(0,-1))): c.g[y][x] = '.'
    if edge: c.outline(edge)
    return c

def ring(c, cx, cy, r, col, step=24, ry=None):
    ry = r if ry is None else ry
    for i in range(step):
        a = i / step * 2 * math.pi
        c.px(cx + math.cos(a) * r, cy + math.sin(a) * ry, col)
    return c
