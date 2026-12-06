from lib import *

# ---------------- crops ----------------
def mound(c):
    c.ell(8, 14.5, 5, 2.2, 'b', shade='B'); return c

def turnip(c, sway, ripe=False):
    mound(c)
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

def corn(c, sway, ripe=False):
    mound(c)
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

def tomato(c, sway, ripe=False):
    mound(c)
    c.rect(12, 3, 1, 10, 'b')
    c.ell(7.5 + sway * .5, 8, 5.2, 5, 'n', shade='N', hi='e')
    for (x, y) in ((5, 6), (9, 9), (5, 11)) + (((10, 4),) if ripe else ()):
        c.rect(x, y, 2, 2, 'r'); c.px(x + 1, y + 1, 'R'); c.px(x, y, 'w' if ripe else 'f')
        c.px(x, y - 1, 'N')
    return c

def melon(c, sway, ripe=False):
    mound(c)
    c.line(2, 13, 5, 11, 'N'); c.ell(3 + sway, 10, 1.8, 1.4, 'n'); c.ell(13 - sway, 11, 1.8, 1.4, 'n')
    top = 5 if ripe else 6
    pts = [" ..tt.. ", ".tcttT.", "tcwtTtT", "ttcTtTT", "TtTtTTT", ".TTtTT.", "..TTT.."]
    for j, r in enumerate(pts):
        for i, ch in enumerate(r.strip(' ') if False else r):
            if ch not in '. ': c.px(4 + i, top + j, ch)
    c.px(7, top - 1, 'N'); c.px(8, top - 2, 'n')
    return c

CROPS = {'turnip': turnip, 'corn': corn, 'tomato': tomato, 'melon': melon}

def crop_sprite(kind):
    f = CROPS[kind]; fr = {}
    s0 = mound(Cv()); s0.ell(8, 12.5, 1.4, 1, 'u', shade='U'); s0.outline()
    s1 = mound(Cv()); s1.ell(8, 12.5, 1.4, 1, 'u', shade='U'); s1.px(8, 11, 'e'); s1.outline()
    fr['seed'] = (2, True, [s0, s1])
    sp = []
    for sw in (0, 1):
        c = mound(Cv()); c.rect(8, 9, 1, 4, 'n')
        c.ell(6, 9 - sw * .5, 1.8, 1.1, 'e', shade='n'); c.ell(10.5, 8 + sw * .5, 1.8, 1.1, 'e', shade='n')
        sp.append(c.outline())
    fr['sprout'] = (2, True, sp)
    fr['grown'] = (2, True, [f(Cv(), 0).outline(), f(Cv(), 1).outline()])
    rp = []
    spots = [((3, 3), (12, 8)), ((13, 2), (4, 9)), ((2, 7), (11, 4))]
    for i, (a, b) in enumerate(spots):
        c = f(Cv(), i % 2, ripe=True).outline()
        sparkle(c, *a, big=True); c.px(b[0], b[1], 'h')
        rp.append(c)
    fr['ripe'] = (4, True, rp)
    e = []
    base = f(Cv(), 0)
    b1 = base.copy(); b1.erase_circle(12, 5, 3); mound(b1); e.append(b1.outline())
    b2 = base.copy(); b2.erase_circle(12, 5, 4); b2.erase_circle(4, 6, 3.5); b2.erase_circle(8, 3, 3); mound(b2); e.append(b2.outline())
    st = mound(Cv()); st.rect(7, 10, 3, 3, 'N'); st.px(7, 9, 'N'); st.px(9, 9, 'n'); st.outline()
    st2 = st.copy(); st2.px(3, 15, 'e'); st2.px(13, 14, 'e'); st2.px(12, 15, 'n')
    st.px(4, 10, 'n'); st.px(12, 9, 'e'); st.px(13, 11, 'n')
    e += [st, st2]
    fr['eaten'] = (6, False, e)
    return fr

# ---------------- enemies ----------------
def bug(leg=0, dy=0, chomp=0, s=1):
    c = Cv(16, 16)
    y = dy
    c.ell(7, 10 + y, 5, 2.2, 'n', shade='N')                 # body
    c.rect(4, 11 + y, 7, 1, 'e')                              # belly stripe
    c.ell(6, 8.6 + y, 4.5, 1.3, 'N', hi='n')                  # wing
    c.ell(12, 9 + y, 2.4, 2.2, 'n', shade='N')                # head
    c.px(12, 8 + y, 'w'); c.px(13, 8 + y, 'K'); c.px(13, 7 + y, 'w')
    c.line(12, 6 + y, 13 + leg % 2, 3 + y, 'e'); c.px(14, 3 + y, 'e')   # antenna
    c.px(14, 11 + y, 'R' if chomp else 'N'); c.px(14 + chomp, 10 + y + chomp, 'N')  # mandible
    # big hind leg (knee up behind)
    kx, ky, fx_ = [(4, 6, 2), (3, 7, 1), (4, 6, 2), (5, 7, 3)][leg]
    c.line(7, 10 + y, kx, ky + y, 'N'); c.line(kx, ky + y, fx_, 13, 'N')
    c.px(kx, ky + y, 'e')
    # front legs
    a = [(0, 0), (1, -1), (0, 0), (-1, 1)][leg]
    c.line(9, 12 + y, 9 + a[0], 13, 'N'); c.line(11, 11 + y, 11 + a[1], 13, 'N')
    return ground_keep(c)

def ground_keep(c):
    return c.outline()

def beetle(leg=0, dy=0, chomp=0):
    c = Cv()
    # legs
    off = [(0, 0), (1, -1), (0, 0), (-1, 1)][leg]
    for i, x in enumerate((4, 7, 10)):
        o = off[i % 2]
        c.line(x, 11 + dy, x - 1 + o, 13, 'K')
    c.ell(7, 10 + dy, 6, 5, 'v', shade='V', hi='p')            # shell
    for x in range(1, 14):
        for yy in range(11 + dy, 16): c.px(x, yy, '.') if c.get(x, yy) in 'vVp' else None
    c.rect(2, 11 + dy, 11, 1, 'V')
    c.line(7, 6 + dy, 9, 10 + dy, 'V')                            # elytra seam
    c.px(5, 7 + dy, 'w'); c.px(4, 8 + dy, 'p')
    c.ell(13, 10 + dy, 1.9, 1.8, 'K')                              # head
    c.px(14, 9 + dy, 'r')
    c.line(14, 8 + dy, 15, 6 + dy + chomp, 'g')                    # horn
    c.px(15, 11 + dy, 'g'); c.px(15, 10 + dy + chomp, 'g') if chomp else None
    # redraw legs over the cut shell bottom
    for i, x in enumerate((4, 7, 10)):
        o = off[i % 2]
        c.line(x, 12 + dy, x - 1 + o, 13, 'K'); c.px(x - 1 + o, 14, 'G')
    return c.outline()

def crow(wing=0, mode='fly', peck=0):
    c = Cv()
    if mode == 'fly':
        by = 7
        c.ell(7.5, by, 4.2, 2.4, 'X', shade='K', hi='x')       # body
        c.line(3, by, 1, by - 1, 'X'); c.px(1, by, 'K'); c.px(0, by - 1, 'K')  # tail
        c.ell(11.5, by - 1.5, 2.2, 2, 'X', hi='x')              # head
        c.px(12, by - 2, 'h'); c.rect(14, by - 2, 2, 1, 'f'); c.px(14, by - 1, 'O')   # eye/beak
        wy = [-5, -2, 3, -1][wing]
        if wy < 0:
            for i in range(3): c.line(5 + i, by - 1, 3 + i * 2, by + wy + (1 if i == 1 else 0), 'x' if i < 2 else 'X')
        else:
            for i in range(3): c.line(5 + i, by + 1, 3 + i * 2, by + wy, 'x' if i < 2 else 'X')
        c.outline()
        c.rect(5, 15, 6, 1, 'K')                                # shadow
    else:
        by = 10
        c.ell(7, by, 4.2, 2.6, 'X', shade='K', hi='x')
        c.line(3, by - 1, 1, by - 3, 'X'); c.px(0, by - 4, 'K')
        hx, hy = (11.5, by - 2.5) if not peck else (12.5, by)
        c.ell(hx, hy, 2.2, 2, 'X', hi='x')
        c.px(int(hx), int(hy) - 1, 'h')
        if peck: c.rect(14, by + 1, 2, 1, 'f'); c.px(15, by + 2, 'O')
        else: c.rect(14, by - 3, 2, 1, 'f'); c.px(14, by - 2, 'O')
        c.line(5, by - 1, 9, by - 1, 'K')                       # folded wing
        c.px(6, 13, 'f'); c.px(6, 14, 'f'); c.px(8, 13, 'f'); c.px(8, 14, 'f')
        c.outline()
    return c

def queen(leg=0, dy=0, chomp=0):
    c = Cv(32, 32)
    y = dy
    c.ell(14, 20 + y, 10, 4.6, 'n', shade='N', hi='e')        # abdomen
    for x in range(7, 22, 3): c.line(x, 17 + y, x, 23 + y, 'N')   # segments
    c.rect(8, 23 + y, 13, 1, 'e')
    c.ell(12, 16.5 + y, 9, 2.6, 'v', shade='V', hi='p')        # royal wings
    c.line(5, 16 + y, 18, 15 + y, 'P')
    c.ell(24, 17 + y, 4.6, 4.4, 'n', shade='N', hi='e')        # head
    c.rect(25, 14 + y, 3, 3, 'r'); c.px(26, 14 + y, 'w'); c.px(27, 16 + y, 'R')   # eye
    # crown
    c.art(20, 9 + y, ["h.h.h", "hyhyh", "yyyyy", "OOOOO"])
    c.px(22, 10 + y, 'r')
    # antennae
    c.line(23, 9 + y, 27, 3 + y, 'e'); c.line(25, 11 + y, 30, 6 + y, 'e')
    # mandibles
    c.rect(28, 20 + y + chomp, 2, 2, 'R'); c.rect(28, 18 + y - chomp, 2, 1, 'N')
    # hind leg
    kx, ky, fx_ = [(8, 9, 4), (6, 11, 2), (8, 9, 4), (10, 11, 6)][leg]
    c.line(14, 20 + y, kx, ky + y, 'N', th=2); c.line(kx, ky + y, fx_, 28, 'N', th=2)
    c.rect(kx, ky + y, 2, 2, 'e')
    a = [(0, 0), (2, -2), (0, 0), (-2, 2)][leg]
    for i, x in enumerate((17, 21, 25)):
        c.line(x, 23 + y, x + a[i % 2], 28, 'N', th=2)
    c.outline()
    return c

def enemy_sprite(kind):
    fr = {}
    if kind == 'bug':
        walk = [bug(0), bug(1, -1), bug(2), bug(3, -1)]
        eat = [bug(0, 1, 0), bug(0, 1, 1), bug(0, 1, 0)]
        for i, e in enumerate(eat):
            if i == 1: e.px(15, 13, 'e'); e.px(14, 14, 'n')
        base = bug(0)
    elif kind == 'beetle':
        walk = [beetle(0), beetle(1), beetle(2), beetle(3)]
        eat = [beetle(0, 0, 0), beetle(0, 1, 1), beetle(0, 0, 0)]
        base = beetle(0)
    elif kind == 'crow':
        walk = [crow(i) for i in range(4)]
        eat = [crow(mode='ground', peck=0), crow(mode='ground', peck=1), crow(mode='ground', peck=1)]
        eat[2].px(13, 14, 'e'); eat[2].px(15, 13, 'n')
        base = crow(1)
    else:
        walk = [queen(0), queen(1, -1), queen(2), queen(3, -1)]
        eat = [queen(0, 1, 0), queen(0, 1, 1), queen(0, 1, 0)]
        base = queen(0)
    fr['walk'] = (7 if kind != 'queen' else 5, True, walk)
    fr['eat'] = (5, True, eat)
    fr['hit'] = (10, False, [flash(base), base.shift(-1, 0), base])
    w, h = base.w, base.h
    up = (crow(mode='ground') if kind == 'crow' else base).flipy(); up = ground(up)
    sq = up.copy()
    pf = puff(w, h, w / 2, h - h * .3, h * .18)
    pf2 = puff(w, h, w / 2, h - h * .4, h * .1, cols=('g', 'G'))
    fr['die'] = (8, False, [flash(base), up, pf, pf2])
    return fr
