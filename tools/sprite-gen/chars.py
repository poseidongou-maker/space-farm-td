from lib import *

# ---------------- robot / clone ----------------
HEAD = [".oooooo.",
        "oyyooooO",
        "oKccKKKO",
        "oKccKKKO",
        ".oOOOOO."]
HEAD_BLINK = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKccKKKO", ".oOOOOO."]
HEAD_SHUT = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKCCKKKO", ".oOOOOO."]
HEAD_DIM = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKCCKKKO", ".oOOOOO."]
HEAD_GUARD = [".oooooo.", "oyyooooO", "oKKKKKKO", "occccccO", ".oOOOOO."]
HEAD_STRAIN = [".oooooo.", "oyyooooO", "oKKKKKKO", "oKwwKKKO", ".oOOOOO."]
BODY = ["..GG..",
        "oooooo",
        "oyoooO",
        "ooooOO",
        ".OOOO."]

def head_scan(i):
    """guard visor with a bright scanner dot"""
    h = [r for r in HEAD_GUARD]
    row = list(h[3]); x = 1 + i
    if 1 <= x <= 6: row[x] = 'w'
    h[3] = ''.join(row); return h

def robot(dy=0, legs=(0, 0), arms='down', head=HEAD, clone=False, hdy=0, dx=0, ant=0, swing=(0, 0), tip=None):
    c = Cv()
    ax = 7 + dx
    ty = 1 + dy + hdy
    if clone:
        for bx in (ax - 1, ax + 2):
            c.px(bx, ty + 1, 'g'); c.px(bx + ant, ty, tip or 'p')
    else:
        c.px(ax, ty + 1, 'g'); c.px(ax + ant, ty, tip or 'y')
        if ant: c.px(ax + ant, ty + 1, 'g'); c.px(ax, ty + 1, 'g')
    c.art(4 + dx, 3 + dy + hdy, head)
    c.art(5 + dx, 8 + dy, BODY)
    for i, lx in enumerate((5, 9)):
        lift = legs[i]
        c.px(lx + 1 + dx if i == 0 else lx + dx, 13 + dy - lift, 'G')
        if dy - lift < 0: c.px(lx + 1 + dx if i == 0 else lx + dx, 13 - lift, 'G')
        c.rect(lx + dx, 14 - lift, 2, 1, 'K')
    L, R = 3 + dx, 12 + dx
    if arms == 'down':
        for X, s in ((L, swing[0]), (R, swing[1])):
            c.rect(X, 9 + dy + s, 1, 2, 'g'); c.px(X, 11 + dy + s, 'G')
    elif arms == 'up':
        c.rect(L - 1, 6 + dy, 2, 2, 'G'); c.px(L, 8 + dy, 'g'); c.px(L, 9 + dy, 'g')
        c.rect(R, 6 + dy, 2, 2, 'G'); c.px(R, 8 + dy, 'g'); c.px(R, 9 + dy, 'g')
    elif arms == 'droop':
        c.rect(L, 10 + dy, 1, 2, 'g'); c.px(L, 12 + dy, 'G')
        c.rect(R, 10 + dy, 1, 2, 'g'); c.px(R, 12 + dy, 'G')
    elif arms == 'punch':
        c.rect(L - 1, 6 + dy, 2, 2, 'G'); c.px(L, 8 + dy, 'g')
        c.rect(R, 9 + dy, 2, 1, 'g'); c.rect(R + 2, 8 + dy, 2, 3, 'G')
    elif arms == 'half':
        c.rect(L - 1, 6 + dy, 2, 2, 'G'); c.px(L, 8 + dy, 'g')
        c.rect(R, 9 + dy, 1, 1, 'g'); c.rect(R + 1, 8 + dy, 2, 2, 'G')
    elif arms == 'wind':
        c.rect(L - 1, 6 + dy, 2, 2, 'G'); c.px(L, 8 + dy, 'g')
        c.rect(R - 1, 6 + dy, 2, 2, 'G'); c.px(R - 1, 8 + dy, 'g')
    elif arms == 'left':
        c.rect(L, 9 + dy + swing[0], 1, 2, 'g'); c.px(L, 11 + dy + swing[0], 'G')
    return c

def hoe(c, pose, dy=0):
    if pose == 'up':
        c.rect(12, 7 + dy, 1, 3, 'g')
        c.line(12, 7 + dy, 13, 1 + dy, 'b'); c.rect(12, 0 + dy, 4, 1, 'g'); c.px(15, 1 + dy, 'G')
    elif pose == 'back':   # wound over the head
        c.rect(12, 6 + dy, 1, 3, 'g')
        c.line(12, 6 + dy, 10, 1 + dy, 'b'); c.rect(8, 0 + dy, 3, 1, 'g'); c.px(8, 1 + dy, 'G')
    elif pose == 'mid':
        c.rect(12, 9 + dy, 1, 2, 'g')
        c.line(12, 9 + dy, 15, 6 + dy, 'b'); c.px(15, 7 + dy, 'g'); c.px(15, 8 + dy, 'g')
    elif pose == 'down':
        c.rect(12, 10 + dy, 1, 2, 'g')
        c.line(12, 11 + dy, 14, 12 + dy, 'b'); c.px(15, 12 + dy, 'g'); c.px(15, 13 + dy, 'g'); c.px(14, 13 + dy, 'G')
    return c

def robot_sprite(clone):
    R = lambda **k: robot(clone=clone, **k)
    fr = {}
    # idle: 8 frames, breathe (head sinks/rises), antenna sway lagging, one blink
    idle = []
    hd = [0, 0, 0, 1, 1, 1, 0, 0]
    sw = [0, 0, 0, 0, 1, 1, 1, 0]          # arms settle a beat after the head
    an = [0, 1, 1, 0, 0, -1, -1, -1]       # antenna sways ahead of the breath
    for i in range(8):
        head = HEAD_BLINK if i == 5 else HEAD
        tip = 'h' if i in (2, 3) else None
        idle.append(R(hdy=hd[i], ant=an[i], head=head, tip=tip, swing=(sw[i], sw[i])).outline())
    fr['idle'] = (5, True, idle)
    # walk: 8 frames contact/down/pass/up x2, arms counter-swing, antenna lags
    wk = []
    legs = [(0, 0), (0, 0), (1, 0), (1, 0), (0, 0), (0, 0), (0, 1), (0, 1)]
    dys = [0, 1, 0, -1, 0, 1, 0, -1]
    ants = [1, 0, -1, -1, -1, 0, 1, 1]
    sw = [(-1, 1), (0, 0), (1, -1), (1, -1), (1, -1), (0, 0), (-1, 1), (-1, 1)]
    for i in range(8):
        dy = max(dys[i], 0) if False else dys[i]
        c = R(legs=legs[i], dy=min(dy, 0), hdy=max(dy, 0), ant=ants[i], swing=sw[i]).outline()
        if i in (0, 4):   # dust kick behind the planted foot
            c.px(2 if i == 0 else 13, 15, 'U')
        if i in (1, 5):   # ...which drifts out and up a frame later
            c.px(1 if i == 1 else 14, 14, 'U')
        wk.append(c)
    fr['walk'] = (10, True, wk)
    # work: anticipation -> wind-up -> strike + dirt spray -> recover  (8 frames @12 = .67s)
    w = []
    seq = [('mid', 1, HEAD, 0), ('up', 0, HEAD, 0), ('back', -1, HEAD_STRAIN, 0), ('back', -1, HEAD_STRAIN, 0),
           ('down', 1, HEAD_SHUT, 1), ('down', 1, HEAD_SHUT, 2), ('down', 0, HEAD, 3), ('mid', 0, HEAD, 0)]
    for pose, dy, head, spray in seq:
        c = R(arms='left', dy=dy, head=head, ant=(-1 if pose == 'back' else 1 if pose == 'down' else 0)); hoe(c, pose); c.outline()
        if pose == 'back' and head is HEAD_STRAIN and len(w) == 3:   # held wind-up: blade glints
            c.px(9, 0, 'w'); c.px(8, 1, 'h')
        if spray == 1:
            sparkle(c, 15, 12, col='h', core='w')
            dots(c, [(13, 11, 'b'), (14, 10, 'B'), (12, 12, 'b'), (11, 13, 'U')], None)
        elif spray == 2:
            dots(c, [(14, 8, 'b'), (15, 9, 'B'), (12, 9, 'b'), (13, 7, 'B'), (11, 11, 'U'), (15, 6, 'b')], None)
            c.rect(12, 14, 2, 1, 'B')
        elif spray == 3:
            dots(c, [(15, 7, 'B'), (13, 5, 'b'), (11, 8, 'U'), (15, 14, 'b')], None)
            c.rect(12, 14, 3, 1, 'B'); c.px(13, 13, 'b')
        w.append(c)
    fr['work'] = (12, False, w)
    # charge: drooped & dozing (slow breath), battery fills step by step, bolt flickers, antenna nods (8 @5)
    ch = []
    lv = [0, 0, 1, 1, 2, 2, 3, 3]
    br = [0, 1, 1, 0, 0, 1, 1, 0]                     # sleepy breathing: head sinks
    an = [0, 0, 1, 1, 0, 0, -1, -1]
    bolt = [1, 0, 2, 0, 1, 2, 0, 2]                   # 0 none / 1 small / 2 big
    for i in range(8):
        c = R(dy=1, hdy=br[i], arms='droop', head=HEAD_SHUT if i in (3, 4) else HEAD_DIM, ant=an[i], tip='y' if bolt[i] else 'K').outline()
        b = Cv(); b.rect(12, 1, 3, 5, 'K'); b.px(13, 0, 'K')
        for j in range(lv[i] + 1): b.px(13, 4 - j, 'e' if lv[i] == 3 else 'y')
        if i % 2: b.px(13, 4 - lv[i], 'h')            # the newest cell blinks as it fills
        if bolt[i] == 1: b.art(1, 1, ["h", "y"])
        if bolt[i] == 2: b.art(1, 0, [".h", "h.", ".h"])
        c = c.over(b)
        if i in (2, 6): c.px(2, 4, 'w')
        ch.append(c)
    fr['charge'] = (5, True, ch)
    # guard: fists up, bounce on the spot, visor scanner sweeps
    g = []
    scan = [0, 1, 2, 3, 4, 3, 2, 1]
    for i in range(8):
        g.append(R(arms='up', head=head_scan(scan[i] + 1), dy=1 if i % 4 in (1, 2) else 0, ant=[0, 1, 1, 0, -1, -1, 0, 1][i]).outline())
    fr['guard'] = (6, True, g)
    # punch: wind-up / smear / hit / impact / recoil / settle (8 frames @16 = .5s, < guard interval)
    p = []
    p.append(R(arms='wind', dx=-1, dy=1, head=HEAD_GUARD, ant=1).outline())
    p.append(R(arms='wind', dx=-2, dy=1, head=HEAD_STRAIN, ant=1).outline())
    c = R(arms='half', dx=0, head=HEAD_STRAIN, ant=0).outline()          # smear in-between
    c.px(1, 9, 'g'); c.px(0, 10, 'G'); p.append(c)
    c = R(arms='punch', dx=1, head=HEAD_GUARD, ant=-1).outline()
    c.px(1, 9, 'w'); c.px(0, 9, 'g'); c.px(1, 11, 'g')     # speed lines
    p.append(c)
    c = R(arms='punch', dx=1, head=HEAD_GUARD, ant=-1).outline()
    sparkle(c, 15, 9, big=True, col='h', core='w'); p.append(c)
    c = R(arms='half', dx=0, head=HEAD_GUARD, ant=1).outline()
    c.px(15, 7, 'y'); c.px(14, 12, 'y'); c.px(15, 11, 'h'); p.append(c)
    c = R(arms='half', dx=-1, dy=1, head=HEAD_GUARD, ant=0).outline()
    c.px(15, 6, 'f'); c.px(15, 13, 'f'); p.append(c)                     # embers drift off
    p.append(R(arms='up', head=HEAD_GUARD, ant=-1).outline())
    fr['punch'] = (16, False, p)
    return fr

# ---------------- guide ----------------
def guide(dy=0, dx=0, eye='p', mode='float', mouth=0, sx=1.0, sy=1.0, tip='p', blink=False, fin=0):
    c = Cv()
    cy = 7 + dy; cx = 8 + dx
    c.ell(cx, cy + (1 - sy) * 3, 4.6 * sx, 4.3 * sy, 'l', shade='L', hi='w')
    fy = cy + (1 - sy) * 3
    c.px(cx - 6, fy - fin, 'L'); c.px(cx - 6, fy - 1 - fin, 'L'); c.px(cx + 5, fy - fin, 'L'); c.px(cx + 5, fy - 1 - fin, 'L')
    top = fy - 4.3 * sy
    c.px(cx, top - .5, 'g'); c.px(cx, top - 1.5, tip)
    vy = int(round(fy)) - 2
    c.rect(cx - 3, vy, 6, 2, 'K')
    if mode == 'happy':
        c.px(cx - 1, vy + 1, eye); c.px(cx, vy, eye); c.px(cx + 1, vy + 1, eye)
    elif blink:
        c.rect(cx, vy + 1, 2, 1, eye)
    else:
        c.rect(cx, vy, 2, 2, eye)
    if mouth == 1: c.rect(cx - 1, vy + 3, 2, 1, 'K')
    if mouth == 2: c.rect(cx - 1, vy + 3, 2, 2, 'K')
    c.outline()
    sw = 3 if dy < -1 else 4
    c.rect(8 - sw, 15, 2 * sw, 1, 'K')
    return c

def guide_sprite():
    fr = {}
    # float: sine bob, squash at the bottom, stretch rising; blink once, antenna blink
    fl = []
    dys = [0, -1, -2, -2, -2, -1, 0, 0]
    sq = [(1.05, .95), (1, 1.03), (.97, 1.04), (1, 1), (1, 1), (1, 1), (1.03, .97), (1.05, .95)]
    for i in range(8):
        fl.append(guide(dys[i], sx=sq[i][0], sy=sq[i][1], blink=(i == 4), tip=['p', 'p', 'h', 'h', 'p', 'p', 'P', 'P'][i],
                        fin=[0, 1, 1, 1, 1, 0, 0, 0][i]))
    fr['float'] = (6, True, fl)
    # talk: chatty bob, mouth shapes, speech dots build up, fins flick on emphasis (8 @10)
    t = []
    mo = [1, 2, 1, 0, 2, 1, 2, 0]
    dys = [-1, -2, -2, -1, -1, -2, -2, -1]
    dt = [1, 2, 3, 3, 0, 1, 2, 0]
    for i in range(8):
        wide = mo[i] == 2
        c = guide(dys[i], mouth=mo[i], blink=(i == 3), sx=1.04 if wide else 1, sy=.96 if wide else 1, fin=1 if i in (1, 5) else 0,
                  tip='h' if i in (1, 2) else 'p')
        for k in range(dt[i]): c.px(11 + k * 2, 3 - k, 'h' if (i == 3 and k == 2) else 'w')
        t.append(c)
    fr['talk'] = (10, True, t)
    # alarm: frantic shake, siren lamp cycles, warning bars/rays alternate, squash on each jolt (8 @12)
    a = []
    dxs = [-1, 1, -1, 1, 0, -1, 1, 0]
    tips = ['r', 'f', 'w', 'f', 'r', 'f', 'w', 'f']
    for i in range(8):
        j = i % 2
        c = guide(-1 - j, dx=dxs[i], eye='r', mouth=2 if i % 4 != 3 else 1, tip=tips[i], sx=1.06 if j else 1, sy=.95 if j else 1.02, fin=j)
        if j == 0:
            h = 3 if i % 4 == 0 else 2
            c.rect(14, 0, 1, h, 'r'); c.px(14, h + 1, 'r')
            c.rect(1, 0, 1, h, 'r'); c.px(1, h + 1, 'r')
        else:
            o = 0 if i % 4 == 1 else 1
            c.px(0, 6 + o, 'f'); c.px(15, 6 + o, 'f'); c.px(0, 8 + o, 'f'); c.px(15, 8 + o, 'f')
        a.append(c)
    fr['alarm'] = (12, True, a)
    # happy: squash -> stretch jump -> spin of sparkles -> land squash -> settle (8 @10)
    h = [guide(1, mode='happy', mouth=1, sx=1.18, sy=.82),
         guide(-2, mode='happy', mouth=2, sx=.88, sy=1.14, fin=1),
         guide(-4, mode='happy', mouth=2, fin=2),
         guide(-4, mode='happy', mouth=2, fin=1),
         guide(-3, mode='happy', mouth=2, fin=1),
         guide(-1, mode='happy', mouth=1, sx=.94, sy=1.08),
         guide(1, mode='happy', mouth=1, sx=1.15, sy=.86),
         guide(0, mode='happy', mouth=1)]
    sparkle(h[1], 2, 6)
    sparkle(h[2], 2, 3, big=True); sparkle(h[2], 13, 6)
    sparkle(h[3], 1, 6); sparkle(h[3], 14, 2, big=True); h[3].px(13, 11, 'h')
    sparkle(h[4], 14, 9); h[4].px(1, 9, 'h'); h[4].px(3, 1, 'y')
    h[5].px(1, 12, 'y'); h[5].px(14, 13, 'h')
    fr['happy'] = (10, False, h)
    return fr
