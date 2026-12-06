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

def tractor(light='K', recoil=0, barrel=True, bob=0):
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
    if bob: c = c.shift(0, bob)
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
        # armed: ready lamp pulses, a drop swells at the rose, falls and splats (8 @8)
        lamp = ['e', 'e', 'e', 'n', 'N', 'N', 'N', 'n']
        ar = [sprinkler(l) for l in lamp]
        ar[1].px(12, 5, 'C'); ar[2].px(12, 5, 'c'); ar[2].px(12, 6, 'C')
        ar[3].px(12, 7, 'c'); ar[4].px(13, 9, 'c'); ar[4].px(13, 8, 'C'); ar[5].px(13, 11, 'C')
        dots(ar[6], [(12, 15, 'C'), (14, 15, 'C'), (13, 14, 'c')], None); dots(ar[7], [(11, 15, 'L'), (15, 15, 'L')], None)
        fr['armed'] = (8, True, ar)
        f = []
        c = sprinkler('h'); dots(c, [(13, 2, 'c'), (14, 3, 'c')], None); f.append(c)                     # charge
        c = sprinkler('w', 1); dots(c, [(12, 2, 'w'), (13, 1, 'c'), (13, 4, 'c'), (11, 3, 'c')], None); f.append(c)   # pull back + glow
        c = sprinkler('h', -1); sparkle(c, 14, 3, big=True, col='c', core='w'); f.append(c)                     # burst
        f += [drops(sprinkler('e', 1), 0), drops(sprinkler('e', 1), 1), drops(sprinkler('e'), 2), drops(sprinkler('e'), 3)]
        c = sprinkler('e'); c.px(13, 5, 'c'); c.px(15, 14, 'C'); f.append(c)
        fr['fire'] = (14, False, f)
    elif kind == 'scarecrow':
        fr['off'] = (1, True, [scarecrow('G')])
        ar = []
        for i in range(8):
            c = scarecrow(['h', 'h', 'y', 'y', 'o', 'y', 'y', 'h'][i], 0)
            a = i / 8 * math.pi
            for k in (0, math.pi):
                x, y = 8 + math.cos(a + k) * 5, 3 + math.sin(a + k) * 3.5
                if c.get(round(x), round(y)) == '.': c.px(x, y, 'y')
            ar.append(c)
        fr['armed'] = (7, True, ar)
        f = [scarecrow('h', 1), scarecrow('w', 2)]
        for r, col in ((1, 'w'), (2, 'h'), (3, 'h'), (4, 'y'), (5, 'f')):
            c = scarecrow('w' if r < 3 else 'h', 2 if r < 3 else 1)
            rr = 2.5 + r * 1.6
            for a in range(20 if r < 5 else 10):
                ang = a / (20 if r < 5 else 10) * 2 * math.pi
                x, y = 8 + math.cos(ang) * rr, 3 + math.sin(ang) * rr * .8
                if c.get(round(x), round(y)) == '.': c.px(x, y, col)
            f.append(c)
        f.append(scarecrow('y', 0))      # lamp cools back down
        fr['fire'] = (14, False, f)
    else:
        fr['off'] = (1, True, [tractor('K')])
        ar = []
        # armed: idling engine rocks the body, headlight pulses, exhaust puffs rise and thin (8 @10)
        for i in range(8):
            c = tractor('h' if i % 4 < 2 else 'y', bob=1 if i % 2 else 0)
            t = i * .4
            c = c.over(cloud(16, 16, 11.5 + t * .6, 3.2 - t * 1.0, .8 + t * .25, cols=('g', 'G') if t < 1.6 else ('G', 'G'), edge=None, seed=i))
            if i in (3, 7): c.px(12 + (i == 7), 0, 'G')
            ar.append(c)
        fr['armed'] = (10, True, ar)
        f = []
        c = tractor('h'); c.px(14, 1, 'f'); f.append(c)                                         # charge
        c = tractor('w'); dots(c, [(14, 1, 'y'), (15, 2, 'f'), (13, 0, 'f'), (15, 0, 'f')], None); f.append(c)
        c = tractor('h', 1); sparkle(c, 15, 1, big=True, col='y', core='w'); c.px(13, 3, 'f'); f.append(c)   # flash
        c = tractor('h', 2).shift(-1, 0); sparkle(c, 15, 1, col='f', core='h'); f.append(c)          # recoil
        c = tractor('h', 1).over(cloud(16, 16, 13.5, 1.5, 2.0, seed=1)); f.append(c)                  # smoke
        c = tractor('h').over(cloud(16, 16, 12.5, 0.5, 2.4, seed=2, holes=.3, cols=('g', 'G'), edge=None)); f.append(c)
        c = tractor('h'); dots(c, [(11, 0, 'G'), (13, 1, 'g'), (14, 0, 'G')], None); f.append(c)
        f.append(tractor('h'))
        fr['fire'] = (14, False, f)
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
            x = int(round(1 + glint * 3 + (5 - j) // 2 - j // 2))
            for xx, col in ((x, 'c'), (x + 1, 'w' if j < 3 else 'c')):
                if c.get(xx, 3 + j) in 'Qq': c.px(xx, 3 + j, col)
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
        g = [None, None, None, 0, 1, 2, 3, 4]
        led = ['e', 'n', 'N', 'N', 'N', 'N', 'n', 'e']    # charge LED on the stand breathes
        fr['on'] = (8, True, [solar(True, g[i]).px(8, 11, led[i]) for i in range(8)])
        g2 = [i * .6 for i in range(8)]
        b = [None, 1, None, 2, 1, None, 2, None]
        fr['busy'] = (10, True, [solar(True, g2[i], b[i]).px(8, 11, 'e' if i % 2 else 'h') for i in range(8)])
    elif kind == 'battery':
        fr['off'] = (1, True, [battery(0, 'R')])
        # on: status lamp breathes, a glint slides down the casing, top cell shimmers (8 @6)
        lamp = ['e', 'e', 'n', 'N', 'N', 'N', 'n', 'e']
        on = []
        for i in range(8):
            c = battery(3, lamp[i])
            c.px(4, 4 + i, 'h')
            if i in (1, 2): c.px(7 + (i == 2), 5, 'h')
            on.append(c)
        fr['on'] = (6, True, on)
        # busy: cells fill one by one, bolts jump side to side, full charge sparkles (8 @8)
        lv = [0, 1, 1, 2, 3, 3, 4, 4]
        b = [battery(lv[i], 'y' if i % 2 else 'h') for i in range(8)]
        for i, x in enumerate(b):
            if i % 2: x.art(13, 1 + (i % 4 == 3), [".h", "h.", ".h"])
            else: x.art(0, 2 - (i % 4 == 2), ["h.", ".h", "h."])
            if i in (2, 5): x.rect(7, 9 - lv[i] * 2, 2, 1, 'h')     # next cell flickers on
        dots(b[6], [(7, 0, 'w'), (2, 0, 'h')], None)
        sparkle(b[7], 8, 1, col='h', core='w')
        fr['busy'] = (8, True, b)
    elif kind == 'filter':
        fr['off'] = (1, True, [filt(False)])
        on = []
        for i in range(8):     # bubbles rise in staggered phases, water ripples, a drop forms and falls (8 @8)
            c = filt(True, drip=(i - 5) if i >= 5 else None)
            for k, x in enumerate((6, 8, 7)):
                y = 11 - ((i + k * 3) % 8) // 2 - ((i + k * 3) % 8 >= 6)
                if 8 <= y <= 11: c.px(x, y, 'w' if y < 10 else 'l')
            c.px(5 + (i % 4), 8, 'w')
            if i == 4: c.px(13, 12, 'C')
            on.append(c)
        fr['on'] = (8, True, on)
        bs = []
        for i in range(8):
            c = filt(True, drip=i % 3 if i % 3 < 2 else None)
            for k, x in enumerate((5, 6, 7, 8)):
                y = 11 - ((i + k * 3) % 5)
                if 7 <= y <= 11: c.px(x, y, 'w')
            if i % 2: c.px(5, 8, 'c'); c.px(8, 8, 'w')
            if i % 4 == 1: c.px(7, 0, 'c')
            bs.append(c)
        fr['busy'] = (10, True, bs)
    elif kind == 'refinery':
        fr['off'] = (1, True, [refinery(False)])
        on = []
        path = [(12.5, -1, .8), (11, -.2, 1.1), (9, .3, 1.4), (7, .5, 1.6), (5, .3, 1.6), (3, 0, 1.3)]
        def ppath(t):   # smooth position along the smoke path, t in [0, 6)
            j = int(t); u = t - j; a = path[j]; b_ = path[min(j + 1, 5)]
            return tuple(a[q] + (b_[q] - a[q]) * u for q in range(3))
        for i in range(8):     # smoke drifts downwind in 8 smooth steps, window glow flickers (8 @8)
            c = refinery(True)
            if i in (1, 2, 4): c.rect(3, 9, 3, 2, 'y')
            for k in (0, 4):
                t = ((i + k) % 8) * 6 / 8
                x, y, r = ppath(t)
                cl = cloud(16, 16, x, y + 1.5, r, seed=i + k, holes=.15 * t / 2, edge='G' if t < 4 else None)
                c = c.over(cl)
            on.append(c)
        fr['on'] = (8, True, on)
        bs = []
        for i in range(8):
            c = refinery(True, gear=1 + i % 2)
            for k in (0, 2, 4, 6):
                x, y, r = path[((i + k) % 8) * 6 // 8]
                c = c.over(cloud(16, 16, x, y + 1.5, r * 1.1, seed=i * 3 + k, holes=.2 if (i + k) % 8 > 4 else 0))
            if i % 2: c.rect(3, 9, 3, 2, 'y')
            if i % 4 == 0: dots(c, [(14, 3, 'f'), (15, 4, 'y')], None)
            bs.append(c)
        fr['busy'] = (10, True, bs)
    elif kind == 'cloner':
        fr['off'] = (1, True, [cloner('off')])
        sc = [2, 4, 6, 8, 10, 8, 6, 4]
        on = []
        for i in range(8):     # scan beam sweeps down and up with a trailing afterglow (8 @8)
            c = cloner('on'); y = sc[i]; tr = -1 if 0 < i <= 4 else 1
            for x in range(4, 12):
                if c.get(x, y + tr) not in '.kw': c.px(x, y + tr, 'l')
                if c.get(x, y) not in '.k': c.px(x, y, 'w')
            if i in (0, 4): c.px(13, 7, 'c')
            on.append(c)
        fr['on'] = (8, True, on)
        bs = []
        for i in range(8):
            c = cloner('busy', build=1 + i * 6 // 7)
            y = 2 + [0, 1, 2, 3, 2, 1, 0, 1][i] * 3
            for x in range(4, 12):
                if c.get(x, y) not in '.k': c.px(x, y, 'w')
            if i % 2: dots(c, [(2, 3 + i % 5, 'c'), (13, 9 - i % 4, 'w')], None)
            if i == 7: sparkle(c, 13, 2)
            bs.append(c)
        fr['busy'] = (8, True, bs)
    elif kind == 'house':
        fr['off'] = (1, True, [house(False)])
        on = []
        for i in range(8):
            c = house(True, blink=(i in (0, 1)))
            if i == 3: c.rect(5, 16, 2, 3, 'y')
            if i == 6: c.rect(25, 16, 2, 3, 'y'); c.rect(10, 8, 2, 2, 'y')
            for k in (0, 4):
                t = (i + k) % 8
                y = 5 - t * .8; x = 22.5 + t * .35
                c = c.over(cloud(32, 32, x, y, .8 + t * .22, seed=t, holes=.1 * max(0, t - 4), edge='G' if t < 6 else None))
            on.append(c)
        fr['on'] = (4, True, on)
        bs = []
        for i in range(8):
            c = house(True, blink=(i % 2 == 0))
            if i % 2: c.rect(5, 16, 2, 3, 'y'); c.rect(22, 16, 2, 3, 'w')
            for k in (0, 2, 4, 6):
                t = (i + k) % 8
                y = 5 - t * .8; x = 22.5 + t * .4
                c = c.over(cloud(32, 32, x, y, 1 + t * .25, seed=t + 9, holes=.12 * max(0, t - 4), edge='G' if t < 6 else None))
            if i % 4 == 0: sparkle(c, 16, 1)
            bs.append(c)
        fr['busy'] = (6, True, bs)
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

def flame(c, b, L, flick=0):
    """flame below nozzle row b, length L, flickering width"""
    for j in range(L):
        y = b + j
        w = max(1, 3 - (j * 3) // max(L, 1) + (1 if j == 1 and flick else 0))
        col = 'w' if j == 0 else 'h' if j < max(2, L // 4) else 'y' if j < L // 2 + 1 else 'f' if j < L - 1 else 'r'
        c.rect(8 - w, y, w * 2, 1, col)
        if j > 1 and (j + flick) % 3 == 0 and w > 1: c.px(8 - w - 1 + 2 * w * ((j + flick) % 2), y, 'f')
    return c

def rk(dy=0, L=0, flick=0, lights=0, window='c', dx=0):
    c = rocket(dy, 0, window)
    b = 26 + dy
    if lights:
        c.px(2, b - 5, 'h' if lights == 1 else 'r'); c.px(13, b - 5, 'r' if lights == 1 else 'h')
    if L: flame(c, b, L, flick)
    return c.shift(dx, 0) if dx else c

def base_smoke(c, r, spread, seed, holes=0, y=29.0):
    r = r * 1.3
    for k, (x, yy, s_) in enumerate(((8 - spread, y, r), (8 + spread, y, r), (8 - spread * 1.6, y - 1.5, r * .8),
                                     (8 + spread * 1.6, y - 1.5, r * .8), (8, y + 1, r * .9))):
        if s_ >= .8:
            c = c.over(cloud(16, 32, x, yy, s_, seed=seed + k, holes=holes, edge='G' if holes < .3 else None))
    return c

def rocket_sprite():
    fr = {}
    idle = []
    for i in range(8):
        c = rk(lights=1 + (i // 2) % 2, window='l' if i == 5 else 'c')
        if i == 5: c.px(7, 10, 'w')
        if 5 <= 4 + i <= 10: c.px(4 + i, 15, 'w' if i % 2 else 'p')    # glint slides along the red stripe
        if i in (3, 4, 5):   # steam vents puff out and fade
            k = i - 3
            c = c.over(cloud(16, 32, 3 - k * .7, 28 - k * 1.6, 1.4 + k * .6, seed=k, holes=k * .3, edge='G' if k < 2 else None))
            c = c.over(cloud(16, 32, 13 + k * .7, 28.5 - k * 1.6, 1.2 + k * .5, seed=k + 5, holes=k * .3, edge='G' if k < 2 else None))
        idle.append(c)
    fr['idle'] = (4, True, idle)
    # launch: rumble -> ignition crouch -> lift-off (eases in) -> leaves frame, plume lingers (10 @8)
    L = []
    L.append(base_smoke(rk(0, 1, lights=1, dx=1), 1.0, 3, 1))
    L.append(base_smoke(rk(0, 3, 1, lights=2, dx=-1), 1.6, 3.8, 2))
    L.append(base_smoke(scale(rk(0, 0, lights=2), 1.1, .94), 2.3, 4.5, 4).over(flame(Cv(16, 32), 26, 6, 1)))
    for k, dy in enumerate((-2, -6, -12, -19, -27)):
        c = rk(dy, 6 + k * 2, k % 2, lights=1 + k % 2)
        for j in range(26 + dy + 6 + k * 2, 28):     # smoke column
            if j % 2 == k % 2: c.px(7 + (j // 3) % 3, j, 'g')
        c = base_smoke(c, 2.4 + k * .1, 5, 10 + k, holes=max(0, k - 2) * .12)
        L.append(c)
    c = base_smoke(Cv(16, 32), 2.6, 5.5, 30, holes=.35, y=28)
    for j in range(2, 26, 3): c.px(7 + (j // 4) % 3, j, 'g')
    L.append(c)
    L.append(base_smoke(Cv(16, 32), 2.2, 6, 40, holes=.6, y=27))
    fr['launch'] = (8, False, L)
    # land: retro-thrust descent -> dust burst -> squash settle (10 @10)
    D = []
    for k, dy in enumerate((-26, -18, -11, -6, -3, -1)):
        c = rk(dy, 8 - k, k % 2, lights=1 + k % 2)
        if dy >= -6: c = base_smoke(c, 1.2 + (k - 3) * .6, 3 + k * .5, 50 + k)
        D.append(c)
    c = base_smoke(scale(rk(0, 2, lights=1), 1.1, .92), 2.5, 5, 60); D.append(c)
    c = base_smoke(rk(0, 1, lights=2), 2.2, 5.5, 61, holes=.3); D.append(c)
    c = base_smoke(rk(0, 0, lights=1), 1.6, 6, 62, holes=.6); D.append(c)
    D.append(rk(lights=1))
    fr['land'] = (10, False, D)
    return fr

# ---------------- tiles ----------------
def tile(kind, i=0):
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
        # i: 0-7 animation phase. ripples rock back and forth (wrapping, so tiles still join) and glints twinkle
        for k, (x, y, w) in enumerate(((1, 2, 5), (9, 5, 4), (3, 9, 4), (10, 12, 5), (0, 14, 2))):
            o = round(math.sin((i / 8 + k * .3) * 2 * math.pi) * 1.2)
            for xx in range(w): c.px((x + o + xx) % 16, y, 'M')
            for xx in range(1, w - 1): c.px((x + o + xx) % 16, y - 1, 'g')
            if (i + k * 3) % 8 == 0: c.px((x + o + w // 2) % 16, y - 1, 'w')
        for k, (x, y) in enumerate(((13, 1), (6, 6), (2, 12))):
            bob = 1 if (i + k * 3) % 8 in (3, 4, 5) else 0
            c.px(x, y + bob, 'e'); c.px(x + 1, y + bob, 'n')
    return c

# ---------------- fx ----------------
DIRS8 = [(1, 0), (-1, 0), (0, 1), (0, -1), (.7, .7), (-.7, .7), (.7, -.7), (-.7, -.7)]

def burst(c, cx, cy, r, col, n=8, rot=0.0, ry=None):
    ry = r if ry is None else ry
    for i in range(n):
        a = i / n * 2 * math.pi + rot
        c.px(cx + math.cos(a) * r, cy + math.sin(a) * ry, col)
    return c

def fx_sprite():
    fr = {}
    CX, CY = 8, 9
    # spark: pin -> star -> rays shoot out -> embers fly, fall & fade (8 @18)
    s = []
    c = Cv(); sparkle(c, CX, CY); s.append(c)
    c = Cv(); sparkle(c, CX, CY, big=True); burst(c, CX, CY, 3, 'f', 4, math.pi / 4); s.append(c)
    c = Cv(); c.px(CX, CY, 'w')
    for a, b in DIRS8: c.line(CX + a * 2, CY + b * 2, CX + a * 4, CY + b * 4, 'h' if abs(a) in (0, 1) else 'y')
    s.append(c)
    c = Cv(); c.px(CX, CY, 'h')
    for a, b in DIRS8: c.line(CX + a * 3.5, CY + b * 3.5, CX + a * 5, CY + b * 5, 'y' if abs(a) in (0, 1) else 'f')
    s.append(c)
    c = Cv(); burst(c, CX, CY, 5.5, 'y'); burst(c, CX, CY, 4.5, 'h', 8, .4); s.append(c)
    c = Cv(); burst(c, CX, CY + 1, 6, 'f'); burst(c, CX, CY + 1, 5, 'y', 4, .4); s.append(c)
    c = Cv(); burst(c, CX, CY + 1.5, 6.6, 'f', 7, .1); burst(c, CX, CY + 2, 5.5, 'O', 3, .7); s.append(c)
    c = Cv(); burst(c, CX, CY + 2.5, 7, 'O', 6, .2); s.append(c)
    fr['spark'] = (18, False, s)
    # splash: drop falls, crown, droplets arc out, ripple ring fades (7)
    sp = []
    c = Cv(); c.px(8, 6, 'w'); c.px(8, 7, 'c'); c.px(8, 8, 'c'); c.px(8, 9, 'C'); sp.append(c)
    c = Cv(); c.px(8, 9, 'w'); c.px(8, 10, 'c'); c.px(8, 11, 'c'); c.rect(7, 12, 3, 1, 'C'); c.px(6, 13, 'L'); c.px(10, 13, 'L'); sp.append(c)   # impact stretch
    c = Cv(); c.ell(8, 12, 2.2, 1.4, 'c', hi='w'); c.px(8, 9, 'c'); c.px(8, 10, 'w'); sp.append(c)
    c = Cv(); c.ell(8, 13, 3.4, 1.2, 'C', hi='c')
    dots(c, [(6, 10, 'c'), (10, 10, 'c'), (5, 9, 'w'), (11, 9, 'w'), (8, 8, 'c'), (8, 7, 'w')], None); sp.append(c)
    c = Cv(); ring(c, 8, 13, 4, 'C', 16, 1.3)
    dots(c, [(4, 7, 'c'), (12, 7, 'c'), (8, 5, 'w'), (3, 8, 'w'), (13, 8, 'C')], None); sp.append(c)
    c = Cv(); ring(c, 8, 13, 5.5, 'C', 20, 1.6); c.ell(8, 13, 2, .8, 'c')
    dots(c, [(2, 10, 'c'), (14, 10, 'c'), (8, 9, 'c')], None); sp.append(c)
    c = Cv(); ring(c, 8, 13.5, 6.5, 'C', 14, 1.8); dots(c, [(1, 12, 'C'), (15, 12, 'C')], None); sp.append(c)
    c = Cv(); ring(c, 8, 14, 7, 'L', 8, 1.6); sp.append(c)
    fr['splash'] = (16, False, sp)
    # poison: toxic bubbles swell, rise, pop with skull-ish puff (7)
    po = []
    seq = [[(8, 12, 1.4)], [(6, 11, 1.8), (10, 12, 1.4)], [(6, 9, 2.1), (10, 10, 1.7), (8, 13, 1.1)],
           [(6, 7, 2.3), (10, 8, 1.9), (8, 11, 1.3)], [(6, 5.5, 2.0, 2.7), (10, 7, 2.1, 1.7), (8, 10, 1.2)],
           [(10, 6, 2.0), (7, 9, 1.4)], [(9, 4, 1.4)], []]
    for i, bs in enumerate(seq):     # (8 @14): swell, rise, the top bubble stretches before it pops
        c = Cv()
        for b_ in bs:
            x, y, r = b_[:3]; ry = b_[3] if len(b_) > 3 else r
            c.ell(x, y, r, ry, 'e', shade='n', hi='w')
        if bs: c.outline('N')
        if i == 5: burst(c, 5, 6, 2.5, 'e', 6)
        if i == 6: burst(c, 5, 5, 3.5, 'n', 6, .3); burst(c, 9, 4, 2.6, 'e', 6)
        if i == 7: burst(c, 9, 3, 3.5, 'N', 6, .5); burst(c, 5, 4, 4.5, 'N', 5)
        po.append(c)
    fr['poison'] = (14, False, po)
    # coin: pops up, spins (3 -> 2 -> 1 -> 2 -> 3), sparkle at the top (8)
    co = []
    path = [(3, 12), (2, 9), (1, 7), (2, 5), (3, 4), (2, 3), (1, 3), (3, 3)]
    for i, (w, y) in enumerate(path):
        c = Cv()
        if w == 3: c.art(5, y - 2, ['.yyy.', 'yhyyO', 'yhOyO', 'yhyyO', '.OOO.'])
        elif w == 2: c.art(6, y - 2, ['.yy', 'yhO', 'yhO', 'yhO', '.OO'])
        else: c.art(7, y - 2, ['h', 'y', 'y', 'O', 'O'])
        c.outline()
        if i >= 5: sparkle(c, 11 + (i - 5), y - 3 + (i % 2), big=(i == 7))
        if i == 6: c.px(3, 2, 'h')
        co.append(c)
    fr['coin'] = (12, False, co)
    # dust: dirt puff kicks out sideways and settles (6)
    du = []
    for j in range(8):     # (8 @18)
        i = j * 5 / 7
        c = Cv()
        r = 1.2 + i * .45; sp_ = 1.5 + i * 1.1; y = 13 - i * .4
        for sx in (-1, 1):
            c = c.over(cloud(16, 16, 8 + sx * sp_, y, r, cols=('u', 'U'), edge='b' if i < 3.5 else None, seed=j + sx, holes=max(0, i - 2) * .17))
        if i < 3: dots(c, [(8 - 4 - i * 2, 10 - i + i * i * .15, 'b'), (8 + 4 + i * 2, 9 - i + i * i * .15, 'B')], None)
        du.append(c)
    fr['dust'] = (18, False, du)
    # harvest_pop: veg chunks & leaves burst up and out, arc down with a sparkle (7)
    hp = []
    parts = [(0, -1.1, 'e'), (.9, -.8, 'y'), (-.9, -.8, 'n'), (1.1, -.2, 'r'), (-1.1, -.3, 'p'), (.45, -1.2, 'h'), (-.45, -1.1, 'e')]
    for j in range(8):     # (8 @16)
        i = j * 6 / 7
        c = Cv()
        for k, (a_, b_, col) in enumerate(parts):
            d = 1.5 + i * 1.2
            x = 8 + a_ * d; y = 11 + b_ * d + (i * i) * .22
            sz = 2 if i < 5 else 1
            flip = (j + k) % 3 == 0 and j > 2      # chunks tumble
            if col in 'en': c.rect(round(x), round(y), 1 if flip else sz, sz if flip else 1, col); c.px(x + (1 if a_ < 0 else 0), y - 1, col) if i < 4 else None
            else: c.rect(round(x), round(y), sz, sz, col); c.px(x, y, 'w') if i < 3 else None
        if j == 0: c.ell(8, 11, 2.5, 2, 'h', hi='w'); c.outline('y')
        if j == 1: burst(c, 8, 11, 3.5, 'w', 8)
        if j == 2: burst(c, 8, 11, 4.5, 'h', 8, .4)
        if j in (4, 6): sparkle(c, 8, 4 - (j - 4) // 2, big=(j == 4))
        hp.append(c)
    fr['harvest_pop'] = (16, False, hp)
    # muzzle: hot core -> star flash -> shrinking with wisp (5)
    mu = []     # (8 @26 = .31s)
    c = Cv(); c.ell(8, 9, 1.2, 1.2, 'w'); c.outline('h'); mu.append(c)
    c = Cv(); c.ell(8, 9, 2, 2, 'w'); c.outline('h'); mu.append(c)
    c = Cv(); c.ell(8, 9, 2.5, 2.5, 'h', hi='w'); c.outline('y')
    for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)): c.line(8 + a * 4, 9 + b * 4, 8 + a * 6, 9 + b * 6, 'y')
    mu.append(c)
    c = Cv(); c.ell(8, 9, 2.2, 2.2, 'h', hi='w'); c.outline('y')
    for a, b in DIRS8[4:]: c.line(8 + a * 4, 9 + b * 4, 8 + a * 6, 9 + b * 6, 'f')
    mu.append(c)
    c = Cv(); c.ell(8, 9, 2, 2, 'y', hi='h'); c.outline('f'); burst(c, 8, 9, 5, 'f', 4, math.pi / 4); mu.append(c)
    c = Cv(); c.ell(8, 9, 1.4, 1.4, 'f'); c.outline('r'); ring(c, 8, 9, 4.5, 'O', 10); mu.append(c)
    c = Cv().over(cloud(16, 16, 8, 8, 1.6, seed=3)); c.px(8, 9, 'f'); mu.append(c)
    c = Cv().over(cloud(16, 16, 8, 6, 1.4, cols=('g', 'G'), edge=None, seed=4)); dots(c, [(7, 4, '.'), (9, 7, '.'), (9, 3, 'G')], None); mu.append(c)   # wisp thins out
    fr['muzzle'] = (26, False, mu)
    # explosion (small): flash -> fireball -> smoke ring + debris -> fade (8)
    ex = []
    for i in range(8):
        c = Cv()
        if i == 0: c.ell(8, 9, 2, 2, 'w'); c.outline('h')
        elif i <= 3:
            r = 2.5 + i * 1.2
            c.ell(8, 9, r, r, 'y' if i < 3 else 'f', shade='f' if i < 3 else 'r', hi='h' if i < 3 else 'y')
            if i >= 2: c.ell(8, 9, r * .45, r * .45, 'h', hi='w')
            c.outline('r' if i < 3 else 'R')
        else:
            k = i - 4
            c = c.over(cloud(16, 16, 8, 8 - k * .6, 3 + k * .5, cols=('g', 'G') if k else ('f', 'r'), edge=None if k > 1 else 'G', seed=i, holes=k * .2))
            if k == 0: c.ell(8, 9, 1.5, 1.5, 'y')
            burst(c, 8, 9, 6 + k, 'B' if k % 2 else 'G', 6, k * .3)
        ex.append(c)
    fr['explosion'] = (14, False, ex)
    # heal: green crosses rise & twinkle (7)
    he = []
    crosses = [(8, 12), (4, 13), (12, 11)]
    for i in range(8):     # (8 @14)
        c = Cv()
        for k, (x, y) in enumerate(crosses):
            t = i - k
            if 0 <= t < 5 or (k == 0 and t == 5):
                yy = y - t * 2
                col = 'e' if t < 3 else 'n'
                c.rect(x - 1, yy, 3, 1, col); c.rect(x, yy - 1, 1, 3, col)
                if t < 2: c.px(x, yy, 'w')
        if i in (2, 4, 6): sparkle(c, [10, 5, 9][i // 2 - 1], [6, 4, 2][i // 2 - 1])
        if i in (3, 5, 7): c.px([6, 11, 4][(i - 3) // 2], [7, 5, 3][(i - 3) // 2], 'h')
        if i < 3: ring(c, 8, 14, 3 + i * 1.8, 'e' if i < 2 else 'n', 12, 1)
        he.append(c)
    fr['heal'] = (14, False, he)
    # levelup: up-arrows and stars stream upward (8)
    lv = []
    ARROW = ['..h..', '.hyh.', 'hyyyh', '.yyy.', '.yOy.']
    for i in range(8):
        c = Cv()
        for k, x in enumerate((3, 9)):
            t = i - k * 2
            if 0 <= t < 6:
                c.art(x - 2 + 1, 12 - t * 2, ARROW)
        c.outline()
        ring(c, 8, 13, 2 + i, 'y', 10 + i * 2, .6) if i < 4 else None
        if i % 2: sparkle(c, 13 - i // 2, 9 - i, big=(i == 5))
        else: c.px(2 + i // 2, 8 - i, 'h')
        lv.append(c)
    fr['levelup'] = (12, False, lv)
    # shock: jagged bolts re-strike in new shapes around a hot centre (6)
    sh = []
    rnd = random.Random(7)
    ends = [((8, 0), (8, 15)), ((0, 7), (15, 11)), ((14, 1), (2, 15)), ((1, 2), (14, 14))]
    for i in range(8):     # (8 @18): re-strikes, a last weak arc, discharge burst, then the charge scatters
        c = Cv()
        if i == 5:
            (x0, y0), (x1, y1) = ends[1]
            pts = [(x0 + (x1 - x0) * t / 4 + rnd.randint(-1, 1), y0 + (y1 - y0) * t / 4 + rnd.randint(-1, 1)) for t in range(5)]
            for p0, p1 in zip(pts, pts[1:]): c.line(*p0, *p1, 'C')
            c.ell(8, 9, 1.2, 1.2, 'c')
        elif i == 7:
            burst(c, 8, 9, 4.5, 'c', 6, .3); burst(c, 8, 9, 2.5, 'l', 4, .9)
        elif i < 5:
            for k in ((i, i + 1) if i % 2 == 0 else (i + 2,)):
                (x0, y0), (x1, y1) = ends[k % 4]
                pts = [(x0, y0)] + [(x0 + (x1 - x0) * t / 4 + rnd.randint(-2, 2), y0 + (y1 - y0) * t / 4 + rnd.randint(-2, 2)) for t in (1, 2, 3)] + [(x1, y1)]
                for p0, p1 in zip(pts, pts[1:]): c.line(*p0, *p1, 'c')
                for p0, p1 in zip(pts, pts[1:]): c.line(p0[0], p0[1], p1[0], p1[1], 'w') if i % 2 == 0 else None
            c.ell(8, 9, 2 if i % 2 == 0 else 1.4, 2 if i % 2 == 0 else 1.4, 'w'); c.outline('C')
        else:
            burst(c, 8, 9, 4, 'c', 6); burst(c, 8, 9, 2, 'l', 4, .5)
        sh.append(c)
    fr['shock'] = (18, False, sh)
    # smoke: puff rises, grows, thins out (7)
    sm = []
    for j in range(8):     # (8 @14): rises, sways, grows, thins
        i = j * 6 / 7
        c = cloud(16, 16, 8 + math.sin(j * 1.3) * .8, 12 - i * 1.2, 1.4 + i * .5, cols=('g', 'G') if i > 2.5 else ('w', 'g'),
                  edge='G' if i < 3.5 else None, seed=j + 20, holes=max(0, i - 3) * .2)
        sm.append(c)
    fr['smoke'] = (14, False, sm)
    return fr

def fx_big_sprite():
    fr = {}
    W = 32
    ex = []
    for i in range(10):
        c = Cv(W, W)
        if i == 0: c.ell(16, 18, 3, 3, 'w'); c.outline('h'); burst(c, 16, 18, 6, 'h', 8)
        elif i <= 4:
            r = 4 + i * 2.2
            c.ell(16, 18, r, r * .9, 'y' if i < 3 else 'f', shade='f' if i < 3 else 'r', hi='h')
            c.ell(15, 17, r * .5, r * .45, 'h', hi='w')
            c.outline('R' if i > 2 else 'r')
            burst(c, 16, 18, r + 3, 'y', 10, i * .4)
        else:
            k = i - 5
            for (ox, oy, rr) in ((-5, -1, 6), (5, -2, 6), (0, -6, 7), (-3, 4, 5), (4, 4, 5)):
                c = c.over(cloud(W, W, 16 + ox * (1 + k * .15), 17 + oy - k * 1.2, rr * (.8 + k * .08),
                                 cols=('f', 'r') if k == 0 else ('g', 'G'), edge='G' if k < 3 else None, seed=i * 7 + ox, holes=k * .14))
            if k < 2: c.ell(16, 18, 3 - k, 3 - k, 'y')
            burst(c, 16, 18, 12 + k * 2, 'B' if k % 2 else 'G', 8, k * .25)
        ex.append(c)
    fr['explosion'] = (14, False, ex)
    bd = []
    for i in range(10):     # (10 @13 = .77s, under the 0.8s fx cap)
        c = Cv(W, W)
        if i < 3:   # stacked pops across the body
            for k, (x, y) in enumerate(((10, 20), (22, 16), (16, 24))[:i + 1]):
                c.ell(x, y, 3 + (i - k), 3 + (i - k), 'y', shade='f', hi='w'); c.outline('r')
        elif i < 5:
            r = 6 + (i - 3) * 4.5
            c.ell(16, 20, r, r * .8, 'h', shade='y', hi='w'); c.outline('f')
            ring(c, 16, 20, r + 3, 'y', 24); burst(c, 16, 20, r + 5, 'w', 8, i * .3)
        else:
            k = i - 5
            for (ox, oy, rr) in ((-7, 0, 6), (7, -1, 6), (0, -6, 7), (-4, 5, 5), (5, 5, 5), (0, 2, 6)):
                c = c.over(cloud(W, W, 16 + ox * (1 + k * .12), 19 + oy - k * 1.3, rr * (.85 + k * .06),
                                 cols=('w', 'g') if k < 2 else ('g', 'G'), edge='G' if k < 3 else None, seed=i * 5 + ox, holes=k * .16))
            # crown & sparkles fly out
            cy = 8 + k * 3 - (k == 0) * 2
            if k < 4: c.art(4 + k, cy, ["h.h.h", "hyhyh", "OOOOO"])
            sparkle(c, 26 - k, 6 + k * 2, big=(k % 2 == 0)); sparkle(c, 6 + k * 3, 26 - k)
        bd.append(c)
    fr['boss_die'] = (13, False, bd)
    return fr

# ---------------- new props ----------------
def pole(on=False, spark=0, glow=0, sag=0):
    c = Cv()
    c.rect(7, 3, 2, 12, 'b'); c.rect(8, 3, 1, 12, 'B')
    c.rect(3, 4, 10, 1, 'b'); c.rect(3, 5, 10, 1, 'B')
    for x in (3, 12):
        c.px(x, 3, 'l' if on else 'G'); c.px(x, 2, 'w' if on else 'g')
    c.rect(6, 14, 4, 1, 'G')
    c.px(8, 1, 'G'); c.px(8, 2, 'g')
    if on: c.px(7, 7, 'y' if glow else 'o')
    else: c.px(7, 7, 'K')
    c.outline()
    if on:   # wire stubs droop off the tile edges
        c.px(0, 3 + sag, 'K'); c.px(1, 3, 'K'); c.px(14, 3, 'K'); c.px(15, 3 + sag, 'K')
    if spark == 1: sparkle(c, 8, 1, col='c', core='w')
    if spark == 2: dots(c, [(7, 0, 'c'), (10, 1, 'w'), (5, 1, 'c')], None)
    if spark == 3: c.px(11, 0, 'c'); c.px(5, 0, 'l')
    if spark == 4: c.px(12, 0, 'L')
    return c

def generator(state='off', i=0):
    c = Cv()
    shake = (i % 2) if state == 'on' else ([0, 1, 0, -1][i % 4] if state == 'busy' else 0)
    jy = 1 if state == 'busy' and i % 2 else 0
    b = Cv()
    b.rect(2, 7, 11, 6, 'r'); b.rect(2, 12, 11, 1, 'R'); b.rect(2, 7, 11, 1, 'f')
    b.rect(3, 9, 4, 3, 'K')                                      # vent
    for y in (9, 11): b.rect(3, y, 4, 1, 'G')
    b.rect(8, 9, 4, 2, 'z'); b.px(8 + (2 + (i % 2) if state == 'busy' else 1 + (i % 4 == 2) if state == 'on' else 0), 9, 'y' if state != 'off' else 'G')   # gauge
    b.px(11, 10, {'off': 'R', 'on': 'e', 'busy': 'f'}[state] if not (state == 'busy' and i % 2) else 'y')
    b.rect(10, 4, 2, 3, 'G'); b.rect(10, 4, 2, 1, 'g')            # exhaust
    b.rect(3, 5, 4, 2, 'g'); b.rect(3, 5, 4, 1, 'w')               # fuel cap/handle
    c = c.over(b.shift(shake, -jy))
    c.rect(2, 13, 2, 2, 'K'); c.rect(11, 13, 2, 2, 'K')
    c.outline()
    if state == 'on':     # i: 0-7, exhaust puff rises in half steps
        t = (i % 8) * .5
        c = c.over(cloud(16, 16, 11 + t * .4, 3 - t * .8, .8 + t * .3, cols=('g', 'G'), edge=None, seed=i, holes=t * .15))
    if state == 'busy':   # i: 0-7, two puffs half a cycle apart
        for k in (0, 4):
            t = ((i + k) % 8) * .75
            c = c.over(cloud(16, 16, 11 + t * .5, 3 - t * .6, 1 + t * .3, cols=('g', 'G') if t > 1 else ('w', 'g'), edge='G' if t < 3 else None, seed=(i + k) % 8 + k, holes=max(0, t - 2) * .15))
        if i == 0: dots(c, [(13, 6, 'y'), (14, 5, 'f')], None)
        if i == 4: dots(c, [(12, 5, 'h'), (14, 4, 'y')], None)
        if i % 4 == 2: dots(c, [(14, 7, 'f'), (15, 6, 'O')], None)
    return c

def pipe(on=False, i=0):
    c = Cv()
    c.rect(0, 7, 16, 5, 'g'); c.rect(0, 7, 16, 1, 'w'); c.rect(0, 11, 16, 1, 'G')
    for x in (0, 14): c.rect(x, 6, 2, 7, 'G'); c.rect(x, 6, 2, 1, 'g')
    c.rect(4, 8, 8, 3, 'z')
    if on:
        c.rect(4, 8, 8, 3, 'C'); c.rect(4, 8, 8, 1, 'c')
        for k in range(3):
            x = 4 + (i + k * 3) % 8
            c.px(x, 9, 'w' if k == 0 else 'l'); c.px(x - 1 if x > 4 else x, 10, 'c')
    c.rect(4, 8, 1, 3, 'K'); c.rect(11, 8, 1, 3, 'K')
    c.outline()
    if on and i == 6: c.px(13, 12, 'c')
    if on and i == 7: c.px(13, 13, 'c')
    return c

# ---------------- fence (柵): autotile by neighbours N=1 E=2 S=4 W=8, damage stage 0/1/2 ----------------
# 16x16, the tile itself (origin = bottom centre). A centre post; rails run to the connected sides so that
# neighbouring fence tiles join (horizontal / vertical / corners / T / cross). Isolated pieces get a short
# two-post section. Damage: 1 = cracks and a split plank, 2 = upper rail snapped and hanging, splinters on the ground.
def fence(mask=0, stage=0):
    c = Cv()
    N, E, S, W = mask & 1, mask & 2, mask & 4, mask & 8
    R1, R2 = 5, 10                                             # upper / lower rail rows (2px each, ground shows between)
    def hrail(x0, x1):
        for y, bot in ((R1, 'b'), (R2, 'B')):
            c.rect(x0, y, x1 - x0 + 1, 1, 'u'); c.rect(x0, y + 1, x1 - x0 + 1, 1, bot)
            for x in range(x0, x1 + 1):
                if x % 5 == 2: c.px(x, y, 'U')                  # wood grain
    def vrail(y0, y1):
        c.rect(6, y0, 1, y1 - y0 + 1, 'b'); c.rect(7, y0, 2, y1 - y0 + 1, 'u'); c.rect(9, y0, 1, y1 - y0 + 1, 'B')
        for y in range(y0, y1 + 1):
            if (y % 4) == 1: c.rect(7, y, 2, 1, 'U')            # plank seams
    def post(x, top=3, bot=14, w=2):
        c.rect(x, top + 1, 1, bot - top, 'b')
        if w > 1: c.rect(x + 1, top + 1, w - 1, bot - top, 'B')
        c.rect(x, top, w, 1, 'U')
        c.px(x, bot, 'd')
        if w > 1: c.px(x + 1, bot, 'D')
    iso = not (E or W or N or S)
    if N: vrail(0, 4)
    if S: vrail(12, 15)
    if W: hrail(0, 6)
    if E: hrail(9, 15)
    if iso:
        hrail(2, 13)
        post(2, 4, 13, 1); post(13, 4, 13, 1)
    post(7)
    c.px(7, R1, 'G'); c.px(8, R2 + 1, 'G')                     # nails
    if stage >= 1:   # cracks: dark splits with a pale edge
        cracks = [(8, 4, 'D'), (7, 8, 'D'), (7, 9, 'u'), (8, 12, 'D')]
        if W or iso: cracks += [(3, R1, 'D'), (4, R1 + 1, 'D'), (5, R1 + 1, 'd'), (2, R2, 'D'), (3, R2, 'w')]
        if E: cracks += [(11, R1, 'D'), (12, R1 + 1, 'D'), (13, R1 + 1, 'd'), (13, R2 + 1, 'D'), (12, R2, 'w')]
        if N: cracks += [(7, 2, 'D'), (8, 1, 'D')]
        if S: cracks += [(8, 13, 'D'), (7, 14, 'd')]
        for x, y, col in cracks:
            if c.get(x, y) != '.': c.px(x, y, col)
    if stage >= 2:
        if W or iso:   # upper-left rail snapped: gap, the loose end hangs down
            x0 = 0 if not iso else 2
            for x in range(x0 + 2, x0 + 5): c.px(x, R1, '.'); c.px(x, R1 + 1, '.')
            c.px(x0 + 5, R1 + 2, 'u'); c.px(x0 + 5, R1 + 3, 'b'); c.px(x0 + 1, R1 + 2, 'b')
        if E:          # lower-right rail split
            for x in (11, 12): c.px(x, R2, '.'); c.px(x, R2 + 1, '.')
            c.px(13, R2 + 2, 'B'); c.px(10, R2 + 2, 'b')
        if N and not (E or W): c.px(7, 1, '.'); c.px(8, 2, '.'); c.px(8, 1, 'd')
        if S and not (E or W): c.px(7, 13, '.'); c.px(8, 14, 'd')
        c.px(7, 3, 'D'); c.px(8, 3, '.'); c.px(8, 4, 'D'); c.px(7, 7, 'D')   # split post top
    c.outline()
    if stage >= 2:   # a couple of splinters on the ground
        for x, y, col in ((4, 15, 'u'), (11, 15, 'b')):
            if c.get(x, y) == '.': c.px(x, y, col)
    return c

def fence_sprites():
    fr = {}
    for st in range(3):
        for m in range(16):
            fr['m%ds%d' % (m, st)] = (1, True, [fence(m, st)])
    return fr

def props_sprites():
    p = {}
    # pole: insulators pulse, wires sway, an occasional arc crackles and fades (8 @8)
    pq = [(0, 1, 0), (0, 1, 1), (0, 0, 1), (1, 1, 1), (2, 1, 0), (3, 0, 0), (4, 0, 0), (0, 0, 0)]
    p['pole'] = {'off': (1, True, [pole()]),
                 'on': (8, True, [pole(True, sp_, gl, sg) for (sp_, gl, sg) in pq])}
    p['generator'] = {'off': (1, True, [generator('off')]),
                      'on': (12, True, [generator('on', i) for i in range(8)]),
                      'busy': (16, True, [generator('busy', i) for i in range(8)])}
    p['pipe'] = {'off': (1, True, [pipe(False)]),
                 'on': (16, True, [pipe(True, i) for i in range(8)])}
    return p

# ---------------- UI icons (8x8) ----------------
ICONS = {
 'ap':        ["..GG..", ".wwwg.", "wwwKwg", "wKKKwg", "wwwwwg", ".gggg."],
 'money':     [".yyyy.", "yhhyyO", "yhyOyO", "yhyOyO", "yyyyOO", ".OOOO."],
 'power':     ["...hy.", "..hy..", ".hyyy.", "...yy.", "..yy..", "..y..."],
 'water':     ["...l..", "..ll..", ".lwlL.", "lwllLL", "lllLLL", ".LLLL."],
 'fertilizer':["..ne..", "..n...", ".bbbB.", "buuubB", "buuubB", ".bbBB."],
 'fuel':      ["....G.", ".rrrG.", "rhrrrR", "rrhrRR", "rhrhRR", ".RRRR."],
 'seed':      ["..uU..", ".uwuU.", ".uuuU.", "..UU..", "uU..uU", "UU..UU"],
 'hp':        ["rr..rr", "rwrrrR", "rrrrrR", ".rrrR.", "..rR..", "......"],
 'attack':    ["....gw", "...gw.", "y.gw..", ".yg...", ".By...", "B..y.."],
 'rate':      ["c..c..", "cc.cc.", ".cc.cc", "cc.cc.", "c..c..", "......"],
 'range':     [".rrrr.", "rwwwwr", "rwrrwr", "rwrrwr", "rwwwwr", ".rrrr."],
 'area':      ["f.yy.f", ".fhhf.", "yhwwhy", "yhwwhy", ".fhhf.", "f.yy.f"],
 'slow':      ["OOOOOO", ".wuww.", "..uw..", "..wu..", ".uuuu.", "OOOOOO"],
 'eco':       ["....nn", "..nnen", ".nneen", ".neenN", "nNnNN.", "N....."],
 'air':       ["....ww", "..wwwl", ".wwwll", "wwwll.", "wll...", "l....."],
 'till':      ["ggg...", "Gg....", "..b...", "...b..", "....b.", ".....b"],
 'plant':     ["ee..ee", "eneene", "..nn..", "..nn..", "bbbbbb", ".BBBB."],
 'harvest':   ["n.nn.n", ".nnn..", ".vvvv.", "vwvvvP", ".wwuU.", "..uU.."],
 'build':     ["GGGGG.", "ggggG.", "..b...", "..b...", "..b...", "..B..."],
 'rocket':    ["..rR..", ".wwwg.", ".wcwg.", ".wwwg.", "rwwwgR", "r.ff.R"],
 'refine':    ["..gg..", "..gg..", ".gwtg.", "gtcttg", "gtttTg", ".gggg."],
 'clone':     [".CCCC.", "CcooCC", "CoKKoC", "CooooC", "GGGGGG", "gggggg"],
 'demolish':  ["rr..rR", ".rrRR.", "..rR..", ".rrRR.", "rr..RR", "......"],
 'upgrade':   ["..ee..", ".eeee.", "eeeeee", "..nn..", "..nn..", "..nn.."],
 'repair':    ["gg..gg", "gwg.gw", ".gwgg.", "..bB..", ".bB...", "bB...."],
 'fence':     ["b.b.b.", "uuuuuu", "bBbBbB", "uuuuuu", "bBbBbB", "d.d.d."],
 'info':      [".qqqq.", "qqwwqq", "qqqqqq", "qqwwqq", "qqwwqq", ".qqqq."],
}

def icon_sprite():
    fr = {}
    for k, art in ICONS.items():
        c = Cv(8, 8); h = len([r for r in art if r.strip('.')])
        c.art(1, 1 + (6 - h) // 2, art); c.outline()
        fr[k] = (1, True, [c])
    return fr
