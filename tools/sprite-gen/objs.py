from lib import *
import random

# ---------------- traps ----------------
def sprinkler(light='K', recoil=0):
    c = Cv()
    c.rect(4, 13, 8, 2, 'G'); c.rect(4, 13, 8, 1, 'g')            # base plate
    c.rect(7, 10, 2, 3, 'G')                                       # post
    x0 = 3 - recoil
    c.art(x0, 4, [".gggg...",
                  "g....g..",
                  "LLLLLLL.",
                  "lllllLL.",
                  "lLlllLL.",
                  "LLLLLLL."])
    c.line(x0 + 7, 7, x0 + 10, 4, 'g'); c.rect(x0 + 10, 3, 2, 2, 'G')   # spout + rose
    c.px(x0 + 1, 7, light)
    return c.outline()

def drops(c, t):
    pts = {0: [(13, 1), (14, 3), (12, 0)], 1: [(14, 0), (15, 2), (13, 0), (15, 4)], 2: [(15, 3), (14, 6), (15, 7), (13, 5), (12, 1)], 3: [(15, 9), (14, 11), (13, 13), (15, 12)]}[t]
    for i, (x, y) in enumerate(pts):
        c.px(x, y, 'c' if i % 2 == 0 else 'w')
        if t < 3: c.px(x, y + 1, 'C')
    return c

def scarecrow(lamp='G', glow=0):
    c = Cv()
    c.rect(7, 6, 2, 9, 'b'); c.rect(8, 6, 1, 9, 'B')               # post
    c.rect(2, 8, 12, 1, 'b')                                       # crossbar
    c.art(4, 8, ["vvvvvvvv", ".vVvvVv.", ".vvvvvv.", ".v.vv.v."])  # shirt
    c.px(2, 9, 'v'); c.px(13, 9, 'v'); c.px(2, 10, 'V'); c.px(13, 10, 'V')
    c.rect(6, 5, 4, 1, 'g')                                        # lamp base
    c.ell(8, 3, 2.6, 2.4, lamp, shade=('O' if lamp == 'h' else 'K'), hi=('w' if lamp == 'h' else 'g'))
    c.rect(7, 0, 2, 1, 'K')                                        # cap
    c.outline()
    if glow:
        for (x, y) in [(3, 3), (13, 3), (8, -1 + 1), (4, 0), (12, 0)][:2 + glow]:
            c.px(x, y, 'y')
        if glow > 1:
            c.px(2, 3, 'h'); c.px(14, 3, 'h')
    return c

def tractor(light='K', recoil=0, barrel=True):
    c = Cv()
    # chassis
    c.rect(4, 8, 10, 3, 'r'); c.rect(4, 10, 10, 1, 'R')
    c.rect(4, 4, 5, 4, 'r'); c.rect(5, 5, 3, 2, 'c' if light != 'K' else 'z')   # cab + window
    c.rect(4, 3, 5, 1, 'R')
    c.rect(11, 5, 1, 3, 'G')                                       # exhaust
    if barrel:
        bx = -recoil
        c.line(9 + bx, 7, 13 + bx, 3, 'G', th=2); c.rect(14 + bx, 1, 2, 2, 'K')
    c.px(14, 9, light)                                             # headlight
    c.outline()
    w = Cv(); w.ell(5, 12, 3.1, 3.1, 'K'); w.ell(5, 12, 1.4, 1.4, 'g'); w.px(5, 12, 'G')
    w.ell(12, 13, 2.1, 2.1, 'K'); w.px(12, 13, 'g')
    w.outline()
    c = c.over(w)
    return c

def trap_sprite(kind):
    fr = {}
    if kind == 'sprinkler':
        fr['off'] = (1, True, [sprinkler('K')])
        fr['armed'] = (2, True, [sprinkler('e'), sprinkler('N')])
        fr['fire'] = (10, False, [drops(sprinkler('e', 1), 0), drops(sprinkler('e'), 1), drops(sprinkler('e'), 2), drops(sprinkler('e'), 3)])
    elif kind == 'scarecrow':
        fr['off'] = (1, True, [scarecrow('G')])
        fr['armed'] = (3, True, [scarecrow('h', 1), scarecrow('y', 0)])
        f = []
        for r in (1, 2, 3):
            c = scarecrow('w', 2)
            for a in range(16):
                import math
                ang = a / 16 * 2 * math.pi
                x, y = 8 + math.cos(ang) * (2.5 + r * 1.8), 3 + math.sin(ang) * (2.5 + r * 1.8)
                if c.get(int(x), int(y)) == '.' : c.px(x, y, 'h' if r < 3 else 'y')
            f.append(c)
        f.append(scarecrow('h', 1))
        fr['fire'] = (10, False, f)
    else:
        fr['off'] = (1, True, [tractor('K')])
        a0 = tractor('h'); a0.px(11, 3, 'g')
        a1 = tractor('h'); a1.px(12, 2, 'g'); a1.px(11, 1, 'G')
        fr['armed'] = (3, True, [a0, a1])
        f0 = tractor('h', 2)
        f1 = tractor('h', 1); sparkle(f1, 14, 1, col='f', core='h'); f1.px(15, 3, 'y')
        f2 = tractor('h'); f2 = f2.over(puff(16, 16, 14, 2, 2.2, dots=False))
        f3 = tractor('h'); f3.px(13, 0, 'g'); f3.px(15, 1, 'g')
        fr['fire'] = (10, False, [f0, f1, f2, f3])
    return fr

# ---------------- facilities ----------------
def solar(on, glint=None, bolt=False):
    c = Cv()
    c.rect(7, 9, 2, 5, 'G'); c.rect(5, 13, 6, 2, 'g'); c.rect(5, 14, 6, 1, 'G')
    for j in range(6):
        y = 3 + j; x0 = 2 + (5 - j) // 2
        c.rect(x0, y, 11, 1, 'Q')
        for x in range(x0, x0 + 11):
            if (x - x0) % 4 == 3 or j % 3 == 2: c.px(x, y, 'q' if on else 'K')
    if on and glint is not None:
        for j in range(6):
            x = 3 + glint * 3 + (5 - j) // 2 - j // 2
            c.px(x, 3 + j, 'c'); c.px(x + 1, 3 + j, 'w' if j < 3 else 'c')
    c.outline()
    if bolt:
        c.art(13, 0, [".h", "h.", ".h"]) if bolt == 1 else c.art(0, 0, ["h.", ".h", "h."])
    return c

def battery(level, light='K'):
    c = Cv()
    c.rect(4, 3, 8, 11, 'g'); c.rect(10, 3, 2, 11, 'G'); c.rect(4, 3, 1, 11, 'w')
    c.rect(6, 1, 4, 2, 'G'); c.rect(7, 1, 2, 1, 'g')
    c.rect(4, 12, 8, 2, 'o'); c.rect(4, 13, 8, 1, 'O')
    c.rect(6, 5, 4, 6, 'K')
    for i in range(level): c.rect(7, 9 - i * 1 - i, 2, 1, 'e' if level < 4 else 'h')
    c.px(10, 4, light)
    return c.outline()

def filt(on, bub=None, drip=None):
    c = Cv()
    c.rect(3, 4, 8, 10, 'L'); c.rect(9, 4, 2, 10, 'Q'); c.rect(3, 4, 1, 10, 'l')
    c.rect(2, 3, 10, 1, 'g'); c.rect(2, 13, 10, 2, 'G')
    c.rect(4, 1, 6, 2, 'g'); c.rect(5, 0, 4, 1, 'G')              # funnel
    c.rect(5, 6, 4, 6, 'z')                                        # window
    if on:
        c.rect(5, 8, 4, 4, 't'); c.rect(5, 8, 4, 1, 'c')
    c.rect(11, 10, 3, 1, 'g'); c.rect(13, 10, 1, 2, 'g')           # pipe
    c.outline()
    if bub is not None:
        for (x, y) in [(6, 11 - bub), (8, 10 - (bub + 2) % 4)]:
            if 8 <= y <= 11: c.px(x, y, 'w')
    if drip is not None:
        c.px(13, 13 + drip, 'c')
    return c

def refinery(on, smoke=None, gear=0):
    c = Cv()
    c.rect(1, 7, 10, 8, 'g'); c.rect(1, 7, 10, 1, 'G'); c.rect(1, 13, 10, 2, 'G')
    c.art(1, 4, ["G...G...", "GG..GG..", "GGG.GGG."])
    c.rect(11, 2, 3, 13, 'S'); c.rect(11, 2, 1, 13, 's'); c.rect(10, 1, 5, 1, 'K')   # chimney
    c.rect(3, 9, 3, 2, 'h' if on else 'z')                         # window
    c.rect(7, 10, 3, 5, 'K')                                       # door
    c.px(13, 6, 'y' if on else 'K'); c.px(13, 9, 'o')
    c.outline()
    if smoke is not None:
        p = puff(16, 16, 12.5 - smoke * .5 + 1, 1 - smoke * 0 , 1.6, cols=('g', 'G'), dots=False) if False else None
        for i, (x, y) in enumerate([(12, -1), (13, -3), (14, -5)]):
            yy = y + 3 - smoke
            if yy >= -1:
                c.px(x + smoke % 2, yy, 'w'); c.px(x + 1 + smoke % 2, yy, 'g'); c.px(x + smoke % 2, yy + 1, 'g')
    if gear:
        c.px(8, 12, 'y' if gear == 1 else 'o'); c.px(8, 11, 'o' if gear == 1 else 'y')
    return c

def cloner(state, scan=None, build=0):
    c = Cv()
    glass = {'off': 'z', 'on': 'C', 'busy': 'C'}[state]
    c.ell(8, 7, 4.2, 6.5, glass)
    for y in range(11, 16):
        for x in range(16): c.px(x, y, '.') if c.get(x, y) == glass else None
    c.rect(4, 7, 8, 5, glass)
    if state != 'off':
        c.line(5, 3, 5, 9, 'c'); c.px(6, 2, 'w')
    if build:
        sil = ['..oo..', '.oooo.', '.oKKo.', '..oo..', '.oooo.', '.oooo.', '.o..o.']
        start = len(sil) - build
        for j, r in enumerate(sil):
            if j >= start: c.art(5, 4 + j, [r.replace('o', 'o' if build >= 7 else 'c')])
    c.rect(3, 12, 10, 3, 'G'); c.rect(3, 12, 10, 1, 'g')
    c.rect(2, 0 + 1, 0, 0, 'g')
    c.px(5, 13, 'e' if state != 'off' else 'K'); c.px(7, 13, 'y' if state == 'busy' else 'K')
    c.rect(6, 0, 4, 1, 'G')
    c.outline()
    if scan is not None:
        for x in range(4, 12):
            if c.get(x, 2 + scan * 3) not in '.k': c.px(x, 2 + scan * 3, 'w')
    return c

def house(lit, smoke=None, blink=False):
    c = Cv(32, 32)
    c.ell(16, 27, 13.5, 17, 'u', shade='U', hi='w')                 # dome
    for y in range(27, 32):
        for x in range(32): c.px(x, y, '.') if c.get(x, y) in 'uUw' else None
    for y in (14, 20):                                             # panel seams
        for x in range(32):
            if c.get(x, y) in 'uUw': c.px(x, y, 'U')
    c.rect(2, 26, 28, 2, 'b'); c.rect(2, 27, 28, 1, 'B')          # base ring
    c.rect(1, 28, 30, 2, 'B')
    c.art(13, 19, [".bbbbb.", "bbBbbbb", "bbBbbbb", "bbBbbyb", "bbBbbbb", "bbBbbbb", "bbBbbbb"])   # door
    win = 'h' if lit else 'z'; wh = 'y' if lit else 'K'
    for (x, y) in ((5, 16), (22, 16)):
        c.rect(x, y, 5, 4, win); c.rect(x, y + 3, 5, 1, wh); c.rect(x + 2, y, 1, 4, 'B')
    c.rect(9, 8, 4, 3, win); c.rect(9, 10, 4, 1, wh)              # upper window
    c.rect(21, 7, 3, 4, 'G'); c.rect(20, 6, 5, 1, 'K')            # chimney
    c.rect(16, 4, 1, 6, 'g'); c.rect(15, 3, 3, 1, 'g')            # antenna
    c.px(16, 2, 'r' if blink else 'R')
    c.art(3, 24, ["n.n", "nnn"]); c.art(26, 24, ["n.n", "nnn"])    # tiny plants by door
    c.outline()
    if smoke is not None:
        for i in range(3):
            y = 4 - i * 2 - smoke
            if y >= 0:
                c.px(22 + (i + smoke) % 2, y, 'w'); c.px(23 + (i + smoke) % 2, y, 'g')
    return c

def facility_sprite(kind):
    fr = {}
    if kind == 'solar':
        fr['off'] = (1, True, [solar(False)])
        fr['on'] = (3, True, [solar(True), solar(True, 0), solar(True, 1), solar(True, 2)])
        fr['busy'] = (6, True, [solar(True, 0, 1), solar(True, 1, 2), solar(True, 2, 1), solar(True, None, 2)])
    elif kind == 'battery':
        fr['off'] = (1, True, [battery(0, 'R')])
        fr['on'] = (2, True, [battery(3, 'e'), battery(3, 'N')])
        b = [battery(i, 'y') for i in range(5)]
        for i, x in enumerate(b):
            if i % 2: x.art(13, 1, [".h", "h.", ".h"])
        fr['busy'] = (5, True, b)
    elif kind == 'filter':
        fr['off'] = (1, True, [filt(False)])
        fr['on'] = (2, True, [filt(True), filt(True, drip=1)])
        fr['busy'] = (6, True, [filt(True, i, i % 2) for i in range(4)])
    elif kind == 'refinery':
        fr['off'] = (1, True, [refinery(False)])
        fr['on'] = (2, True, [refinery(True), refinery(True, smoke=0)])
        fr['busy'] = (6, True, [refinery(True, i, 1 + i % 2) for i in range(4)])
    elif kind == 'cloner':
        fr['off'] = (1, True, [cloner('off')])
        fr['on'] = (2, True, [cloner('on'), cloner('on', scan=1)])
        fr['busy'] = (5, True, [cloner('busy', 0, 2), cloner('busy', 1, 4), cloner('busy', 2, 6), cloner('busy', 3, 7)])
    elif kind == 'house':
        fr['off'] = (1, True, [house(False)])
        fr['on'] = (2, True, [house(True), house(True, blink=True)])
        fr['busy'] = (5, True, [house(True, i, i % 2 == 0) for i in range(4)])
    return fr

# ---------------- rocket ----------------
def rocket(dy=0, flame=0, window='c', smoke=0):
    c = Cv(16, 32)
    b = 26 + dy   # nozzle bottom row
    c.ell(8, b - 13, 3.6, 12, 'w', shade='g')
    for y in range(b - 4, 32):
        for x in range(16): c.px(x, y, '.') if c.get(x, y) in 'wg' else None
    c.rect(5, b - 6, 6, 3, 'w'); c.rect(9, b - 6, 2, 3, 'g')
    for y in range(32):                                           # red nose
        for x in range(16):
            if y < b - 20 and c.get(x, y) in 'wg': c.px(x, y, 'r' if x < 9 else 'R')
    c.rect(5, b - 11, 6, 1, 'r')                                  # stripe
    c.ell(8, b - 15.5, 1.7, 1.7, 'G'); c.ell(8, b - 15.5, 1, 1, window)   # porthole
    c.art(2, b - 8, ["rr........rr", "rr........RR", "rR........RR", "r..........R"])     # fins
    c.art(2, b - 9, ["r..........R"])
    c.rect(6, b - 3, 4, 2, 'G'); c.rect(6, b - 3, 4, 1, 'g')      # nozzle
    c.outline()
    if flame:
        L = [0, 2, 4, 6][flame]
        for j in range(L):
            w = max(1, 3 - j // 2)
            c.rect(8 - w, b - 1 + j + 1, w * 2, 1, 'h' if j < 1 else 'y' if j < 3 else 'f')
    if smoke:
        for (x, s) in ((3, 1.6), (12, 1.6), (8, 2.0)) if smoke > 1 else ((4, 1.3), (11, 1.3)):
            c = c.over(puff(16, 32, x, 29.5, s, dots=False))
    return c

def rocket_sprite():
    fr = {}
    fr['idle'] = (2, True, [rocket(), rocket(window='l')])
    fr['launch'] = (6, False, [rocket(0, 1, smoke=1), rocket(-2, 2, smoke=2), rocket(-6, 3, smoke=2), rocket(-13, 3, smoke=1), rocket(-22, 3)])
    fr['land'] = (6, False, [rocket(-20, 3), rocket(-11, 3), rocket(-4, 2), rocket(0, 1, smoke=2), rocket()])
    return fr

# ---------------- tiles ----------------
def tile(kind):
    rnd = random.Random(kind)
    c = Cv()
    base = {'waste': 's', 'plain': 'b', 'rich': 'd', 'best': 'D', 'path': 'u', 'water': 'm'}[kind]
    c.rect(0, 0, 16, 16, base)
    def blob(col, n, size=2):
        for _ in range(n):
            x, y = rnd.randrange(16), rnd.randrange(16)
            for i in range(size):
                c.px((x + i) % 16, y, col)
    if kind == 'waste':
        blob('S', 6, 2); blob('y' if False else 'u', 0)
        for (x0, y0, pts) in [(2, 3, [(1, 0), (1, 1), (1, 0), (0, 1), (1, 1)]), (9, 10, [(1, -1), (1, 0), (1, 1), (1, 0)])]:
            x, y = x0, y0
            c.px(x, y, 'S')
            for a, b in pts:
                x += a; y += b; c.px(x % 16, y % 16, 'S')
        c.px(12, 3, 'u'); c.px(13, 3, 'u'); c.px(4, 12, 'u'); c.px(5, 12, 'S')
    elif kind in ('plain', 'rich', 'best'):
        dark = {'plain': 'B', 'rich': 'D', 'best': 'k'}[kind]
        lite = {'plain': 'U', 'rich': 'b', 'best': 'd'}[kind]
        for y in (3, 7, 11, 15):
            c.rect(0, y, 16, 1, dark)
            off = rnd.randrange(4)
            for x in range(16):
                if (x + off) % 6 < 4: c.px(x, y - 1, lite)
        for _ in range(5):
            x, y = rnd.randrange(16), rnd.choice((1, 5, 9, 13))
            c.px(x, y, lite); c.px((x + 1) % 16, y, lite)
        if kind == 'rich':
            for (x, y) in ((3, 1), (11, 5), (6, 9), (13, 13), (1, 13)):
                c.px(x, y, 'o'); c.px(x + 1, y, 'O')
        if kind == 'best':
            for (x, y) in ((2, 2), (10, 2), (6, 6), (13, 9), (3, 10), (9, 14)):
                c.px(x, y, 'e'); c.px(x + 1, y - 1 if y > 0 else y, 'n'); c.px(x - 1, y - 1, 'n')
    elif kind == 'path':
        blob('U', 7, 2); blob('w', 3, 1)
        for (x, y) in ((4, 4), (11, 11)):
            c.art(x, y, ["U.U", "...", "U.U"])
    elif kind == 'water':
        for (x, y, w) in ((1, 2, 5), (9, 5, 4), (3, 9, 4), (10, 12, 5), (0, 14, 2)):
            c.rect(x, y, w, 1, 'M'); c.rect(x + 1, y - 1, w - 2, 1, 'g')
        for (x, y) in ((13, 1), (6, 6), (2, 12)):
            c.px(x, y, 'e'); c.px(x + 1, y, 'n')
    return c

# ---------------- fx ----------------
def fx_sprite():
    fr = {}
    s = []
    c = Cv(); c.px(8, 9, 'w'); c.px(7, 9, 'h'); c.px(9, 9, 'h'); c.px(8, 8, 'h'); c.px(8, 10, 'h'); s.append(c)
    c = Cv(); sparkle(c, 8, 9, big=True); c.px(6, 7, 'f'); c.px(10, 7, 'f'); c.px(6, 11, 'f'); c.px(10, 11, 'f'); s.append(c)
    c = Cv()
    for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]:
        c.px(8 + a * 4, 9 + b * 4, 'y'); c.px(8 + a * 3, 9 + b * 3, 'h')
    c.px(8, 9, 'w'); s.append(c)
    c = Cv()
    for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]:
        c.px(8 + a * 6, 9 + b * 5, 'f')
    s.append(c)
    fr['spark'] = (12, False, s)
    sp = []
    c = Cv(); c.ell(8, 12, 2, 1.5, 'c', hi='w'); c.px(8, 9, 'c'); sp.append(c)
    c = Cv(); c.px(8, 5, 'c'); c.px(5, 7, 'c'); c.px(11, 7, 'c'); c.px(8, 6, 'w'); c.px(4, 8, 'C'); c.px(12, 8, 'C')
    c.ell(8, 13, 3, 1.2, 'C', hi='c'); sp.append(c)
    c = Cv(); c.px(3, 9, 'c'); c.px(13, 9, 'c'); c.px(6, 8, 'w'); c.px(10, 8, 'w'); c.px(3, 10, 'C'); c.px(13, 10, 'C')
    for x in range(3, 14):
        c.px(x, 14 if 4 < x < 12 else 13, 'C')
    sp.append(c)
    c = Cv()
    for x in range(2, 15):
        c.px(x, 14 if 3 < x < 13 else 13, 'C')
    c.px(2, 12, 'c'); c.px(14, 12, 'c'); sp.append(c)
    fr['splash'] = (10, False, sp)
    po = []
    bubbles = [[(6, 12, 1.5), (10, 13, 1.2)], [(6, 9, 1.8), (10, 11, 1.5), (8, 13, 1)], [(6, 6, 2.0), (10, 8, 1.6), (8, 11, 1.2)], [(10, 5, 1.6), (7, 8, 1.1)]]
    for i, bs in enumerate(bubbles):
        c = Cv()
        for (x, y, r) in bs:
            c.ell(x, y, r, r, 'e', shade='n', hi='w')
        c.outline('N')
        if i == 3:
            for (x, y) in ((4, 4), (5, 3), (3, 3), (4, 2)): c.px(x, y, 'e')
            c.px(4, 3, 'w')
        po.append(c)
    fr['poison'] = (8, False, po)
    co = []
    for i, (w, y) in enumerate([(3, 11), (2, 9), (1, 7), (2, 5), (3, 4)]):
        c = Cv()
        if w == 3: c.art(5, y - 2, ['.yyy.', 'yhyyO', 'yhyyO', 'yhyyO', '.OOO.'])
        elif w == 2: c.art(6, y - 2, ['.yy', 'yhO', 'yhO', 'yhO', '.OO'])
        else: c.art(7, y - 2, ['h', 'y', 'y', 'O', 'O'])
        c.outline()
        if i == 4: sparkle(c, 11, y - 3)
        co.append(c)
    fr['coin'] = (10, False, co)
    return fr
