from lib import *

# ---------------- robot / clone ----------------
HEAD = [".oooooo.",
        "oyyooooO",
        "oKccKKKO",
        "oKccKKKO",
        ".oOOOOO."]
HEAD_BLINK = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKccKKKO", ".oOOOOO."]
HEAD_DIM = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKCCKKKO", ".oOOOOO."]
HEAD_GUARD = [".oooooo.", "oyyooooO", "oKKKKKKO", "occccccO", ".oOOOOO."]
BODY = ["..GG..",
        "oooooo",
        "oyoooO",
        "ooooOO",
        ".OOOO."]

def robot(dy=0, legs=(0, 0), arms='down', head=HEAD, clone=False, hdy=0, dx=0):
    c = Cv()
    # antenna
    ax = 7 + dx
    if clone:
        c.px(ax - 1, 2 + dy + hdy, 'g'); c.px(ax + 2, 2 + dy + hdy, 'g')
        c.px(ax - 1, 1 + dy + hdy, 'p'); c.px(ax + 2, 1 + dy + hdy, 'p')
    else:
        c.px(ax, 2 + dy + hdy, 'g'); c.px(ax, 1 + dy + hdy, 'y')
    c.art(4 + dx, 3 + dy + hdy, head)
    c.art(5 + dx, 8 + dy, BODY)
    # legs (lift = 1 means foot raised)
    for i, lx in enumerate((5, 9)):
        lift = legs[i]
        c.px(lx + 1 + dx if i == 0 else lx + dx, 13 + dy - lift, 'G')
        c.rect(lx + dx, 14 - lift, 2, 1, 'K')
    # arms
    L, R = 3 + dx, 12 + dx
    if arms == 'down':
        c.rect(L, 9 + dy, 1, 2, 'g'); c.px(L, 11 + dy, 'G')
        c.rect(R, 9 + dy, 1, 2, 'g'); c.px(R, 11 + dy, 'G')
    elif arms == 'up':      # guard: fists raised
        c.rect(L - 1, 6 + dy, 2, 2, 'G'); c.px(L, 8 + dy, 'g'); c.px(L, 9 + dy, 'g')
        c.rect(R, 6 + dy, 2, 2, 'G'); c.px(R, 8 + dy, 'g'); c.px(R, 9 + dy, 'g')
    elif arms == 'droop':
        c.rect(L, 10 + dy, 1, 2, 'g'); c.px(L, 12 + dy, 'G')
        c.rect(R, 10 + dy, 1, 2, 'g'); c.px(R, 12 + dy, 'G')
    elif arms == 'punch':
        c.rect(L, 9 + dy, 1, 2, 'g'); c.px(L, 11 + dy, 'G')
        c.rect(R, 9 + dy, 2, 1, 'g'); c.rect(R + 2, 8 + dy, 2, 3, 'G')
    elif arms == 'wind':
        c.rect(L, 9 + dy, 1, 2, 'g'); c.px(L, 11 + dy, 'G')
        c.rect(R - 1, 7 + dy, 2, 2, 'G')
    elif arms == 'left':  # only left arm, right arm handled by tool
        c.rect(L, 9 + dy, 1, 2, 'g'); c.px(L, 11 + dy, 'G')
    return c

def hoe(c, pose):
    if pose == 'up':
        c.rect(12, 7, 1, 3, 'g')
        c.line(12, 7, 14, 1, 'b'); c.rect(13, 0, 3, 1, 'g'); c.px(15, 1, 'G')
    elif pose == 'mid':
        c.rect(12, 9, 1, 2, 'g')
        c.line(12, 9, 15, 6, 'b'); c.px(15, 7, 'g'); c.px(15, 8, 'g')
    elif pose == 'down':
        c.rect(12, 10, 1, 2, 'g')
        c.line(12, 11, 14, 12, 'b'); c.px(15, 12, 'g'); c.px(15, 13, 'g'); c.px(14, 13, 'G')
    return c

def robot_sprite(clone):
    R = lambda **k: robot(clone=clone, **k)
    fr = {}
    fr['idle'] = (4, True, [R().outline(), R().outline(), R(hdy=1).outline(), R(head=HEAD_BLINK).outline()])
    fr['walk'] = (8, True, [R(legs=(0, 0)).outline(), R(legs=(1, 0), dy=-1).outline(),
                            R(legs=(0, 0)).outline(), R(legs=(0, 1), dy=-1).outline()])
    w = []
    for pose, dy in (('mid', 0), ('up', -1), ('down', 1), ('down', 1)):
        c = R(arms='left', dy=dy); hoe(c, pose); c.outline(); w.append(c)
    # dirt clods on the strike frames
    w[2].px(13, 11, 'b'); w[2].px(14, 10, 'B')
    w[3].px(12, 9, 'B'); w[3].px(14, 8, 'b'); w[3].px(15, 10, 'B')
    fr['work'] = (8, False, w)
    ch = []
    for lvl in range(3):
        c = R(dy=1, arms='droop', head=HEAD_DIM).outline()
        # battery icon top-right
        b = Cv(); b.rect(12, 1, 3, 5, 'K'); b.px(13, 0, 'K')
        for i in range(lvl + 1): b.px(13, 4 - i, 'e' if lvl == 2 else 'y')
        c = c.over(b)
        ch.append(c)
    fr['charge'] = (2, True, ch)
    fr['guard'] = (3, True, [R(arms='up', head=HEAD_GUARD, legs=(0, 0)).outline(),
                             R(arms='up', head=HEAD_GUARD, dy=1).outline()])
    p0 = R(arms='wind', dx=-1, head=HEAD_GUARD).outline()
    p1 = R(arms='punch', head=HEAD_GUARD).outline()
    p2 = R(arms='punch', head=HEAD_GUARD).outline(); p2 = p2.over(Cv())
    sparkle(p2, 15, 9, col='h', core='w'); p2.px(14, 7, 'y'); p2.px(14, 11, 'y')
    p3 = R(head=HEAD_GUARD).outline()
    fr['punch'] = (10, False, [p0, p1, p2, p3])
    return fr

# ---------------- guide ----------------
def guide(dy=0, dx=0, eye='p', mode='float', mouth=0):
    c = Cv()
    cy = 7 + dy; cx = 8 + dx
    c.ell(cx, cy, 4.6, 4.3, 'l', shade='L', hi='w')
    # side fins
    c.px(cx - 6, cy, 'L'); c.px(cx - 6, cy - 1, 'L'); c.px(cx + 5, cy, 'L'); c.px(cx + 5, cy - 1, 'L')
    # antenna
    c.px(cx, cy - 5, 'g'); c.px(cx, cy - 6, 'p')
    # visor
    c.rect(cx - 3, cy - 2, 6, 2, 'K')
    if mode == 'happy':
        c.px(cx - 1, cy - 1, eye); c.px(cx, cy - 2, eye); c.px(cx + 1, cy - 1, eye)
    else:
        c.rect(cx, cy - 2, 2, 2, eye)
    if mouth == 1: c.rect(cx - 1, cy + 1, 2, 1, 'K')
    if mouth == 2: c.rect(cx - 1, cy + 1, 2, 2, 'K')
    c.outline()
    # shadow (no outline)
    sw = 3 if dy < -1 else 4
    c.rect(8 - sw + 1, 15, 2 * sw - 2, 1, 'K'); c.px(8 - sw, 15, 'K') if sw == 4 else None
    c.rect(8 - sw, 15, 2 * sw, 1, 'K')
    return c

def guide_sprite():
    fr = {}
    fr['float'] = (4, True, [guide(0), guide(-1), guide(-2), guide(-1)])
    t = []
    for i, m in enumerate((1, 2, 1, 0)):
        c = guide(-1, mouth=m)
        if i % 2 == 0:
            c.px(14, 1, 'w'); c.px(15, 2, 'w'); c.px(13, 3, 'w')
        else:
            c.px(14, 0, 'w'); c.px(15, 1, 'w')
        t.append(c)
    fr['talk'] = (6, True, t)
    a = []
    for i, dx in enumerate((-1, 1, -1, 1)):
        c = guide(-1, dx=dx, eye='r', mouth=2)
        if i % 2 == 0:
            c.rect(14, 0, 1, 3, 'r'); c.px(14, 4, 'r')
            c.rect(1, 0, 1, 3, 'r'); c.px(1, 4, 'r')
        a.append(c)
    fr['alarm'] = (8, True, a)
    h = [guide(0, mode='happy', mouth=1), guide(-3, mode='happy', mouth=2),
         guide(-3, mode='happy', mouth=2), guide(-1, mode='happy', mouth=1)]
    sparkle(h[1], 2, 3); sparkle(h[1], 13, 6)
    sparkle(h[2], 1, 6, ); sparkle(h[2], 14, 2); sparkle(h[2], 13, 10)
    fr['happy'] = (6, False, h)
    return fr
