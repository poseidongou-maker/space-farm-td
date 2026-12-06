import sys
from PIL import Image, ImageDraw
from lib import PAL
def hexc(s): return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))

def sheet(sprites, path, scale=4):
    """contact sheet: one row per anim; sprites whose anims are all single-frame (tiles, icons) share one row"""
    rows = []   # (label, sublabel, sp, [(caption, frame)])
    for sid, sp in sprites.items():
        if len(sp['anims']) > 1 and all(len(a['frames']) == 1 for a in sp['anims'].values()):
            rows.append((sid + '.*', 'single frames', sp, [(aid, a['frames'][0]) for aid, a in sp['anims'].items()]))
        else:
            for aid, an in sp['anims'].items():
                rows.append((f"{sid}.{aid}", f"{an['fps']}fps {'loop' if an['loop'] else 'once'} x{len(an['frames'])}", sp,
                             [(None, f) for f in an['frames']]))
    lab = 150; pad = 6; cap = 12
    def cw(sp): return max(sp['size'][0] * scale, 44) if sp['size'][0] < 16 else sp['size'][0] * scale
    W = lab + max(len(fs) * (cw(sp) + pad) for _, _, sp, fs in rows) + pad
    H = sum(sp['size'][1] * scale + pad + (cap if fs[0][0] else 0) for _, _, sp, fs in rows) + pad
    im = Image.new('RGB', (W, H), (40, 34, 52)); d = ImageDraw.Draw(im)
    y = pad
    for name, sub, sp, fs in rows:
        w, h = sp['size']
        d.text((4, y + 2), name, fill=(255, 255, 255))
        d.text((4, y + 14), sub, fill=(170, 170, 190))
        x = lab
        for caption, fr in fs:
            d.rectangle([x, y, x + w * scale - 1, y + h * scale - 1], fill=(70, 80, 70))
            for j, row in enumerate(fr):
                for i, ch in enumerate(row):
                    if ch == '.': continue
                    d.rectangle([x + i*scale, y + j*scale, x + (i+1)*scale - 1, y + (j+1)*scale - 1], fill=hexc(sp['palette'][ch]))
            if caption: d.text((x, y + h * scale + 1), caption, fill=(170, 170, 190))
            x += cw(sp) + pad
        y += h * scale + pad + (cap if fs[0][0] else 0)
    im.save(path)
