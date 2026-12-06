import sys
from PIL import Image, ImageDraw
from lib import PAL
def hexc(s): return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
def sheet(sprites, path, scale=4):
    rows = []
    for sid, sp in sprites.items():
        w, h = sp['size']
        for aid, an in sp['anims'].items():
            rows.append((sid, aid, sp, an))
    lab = 150; pad = 6
    W = lab + max(len(a['frames']) * (s['size'][0] * scale + pad) for _, _, s, a in rows) + pad
    H = sum(s['size'][1] * scale + pad for _, _, s, _ in rows) + pad
    im = Image.new('RGB', (W, H), (40, 34, 52)); d = ImageDraw.Draw(im)
    y = pad
    for sid, aid, sp, an in rows:
        w, h = sp['size']
        d.text((4, y + 2), f"{sid}.{aid}", fill=(255, 255, 255))
        d.text((4, y + 14), f"{an['fps']}fps {'loop' if an['loop'] else 'once'}", fill=(170, 170, 190))
        x = lab
        for fr in an['frames']:
            d.rectangle([x, y, x + w * scale - 1, y + h * scale - 1], fill=(70, 80, 70))
            for j, row in enumerate(fr):
                for i, ch in enumerate(row):
                    if ch == '.': continue
                    d.rectangle([x + i*scale, y + j*scale, x + (i+1)*scale - 1, y + (j+1)*scale - 1], fill=hexc(sp['palette'][ch]))
            x += w * scale + pad
        y += h * scale + pad
    im.save(path)
