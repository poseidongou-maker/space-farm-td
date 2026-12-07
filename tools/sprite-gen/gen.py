import sys, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from lib import *; from chars import *; from world import *; from objs import *; from autotile import autotile_sets
from critters import critter_enemy_sprite, stuck_seq, floor_sprites, heart_fx

OUT = os.path.join(ROOT, 'data', 'sprites.js')
sprites = {}
def add(sid, label, size, fr, pal_over=None):
    pal = dict(PAL); pal.update(pal_over or {})
    used = set()
    anims = {}
    for aid, (fps, loop, cs) in fr.items():
        frames = []
        for c in cs:
            assert (c.w, c.h) == tuple(size), (sid, aid)
            rows = c.rows(); frames.append(rows)
            for r in rows: used.update(r)
        anims[aid] = {'fps': fps, 'loop': loop, 'frames': frames}
    used.discard('.')
    sprites[sid] = {'label': label, 'size': list(size), 'origin': [size[0] // 2, size[1]],
                    'palette': {k: pal[k] for k in sorted(used)}, 'anims': anims}

add('robot', 'タガヤ1号(作業ロボ)', (16, 16), robot_sprite(False))
add('clone', 'クローンロボ', (16, 16), robot_sprite(True), {'o': '#e8be4e', 'O': '#a8822e', 'y': '#fff0a8'})
add('guide', 'メモリ(解説ロボ)', (16, 16), guide_sprite())
for k, lab in (('turnip', 'ルナカブ'), ('corn', 'スターコーン'), ('tomato', 'ネビュラトマト'), ('melon', 'クリスタルメロン')):
    add(k, lab, (16, 16), crop_sprite(k))
# 品種合成(src/game-fusion.js)のかけあわせと、その黄金の品種(ぞろ目)
for k, lab in (('kabucorn', 'カブコーン'), ('tomakabu', 'トマカブ'), ('kabumelon', 'メロカブ'), ('tomacorn', 'トマコーン'), ('melocorn', 'メロコーン'), ('tomamelon', 'トマメロン')):
    add(k, lab + '(合成)', (16, 16), crop_sprite(k))
    add(k + '_g', '黄金の' + lab + '(合成のぞろ目)', (16, 16), gold_sprite(k))
def _with_stuck(k):
    # トリモチでジタバタ(enemy.stuck)。カラスは地面にいる時の絵で
    fr = enemy_sprite(k)
    fr['stuck'] = (12, True, stuck_seq(fr['eat' if k == 'crow' else 'walk'][2], big=(k == 'queen')))
    return fr
for k, lab in (('bug', 'スペースバッタ'), ('beetle', '甲殻ビートル'), ('crow', 'メテオカラス')):
    add(k, lab, (16, 16), _with_stuck(k))
add('queen', '女王イナゴ(ボス)', (32, 32), _with_stuck('queen'))
# 宇宙ニワトリ・宇宙ウシ(敵: walk/eat/hit/die/stuck、家畜: idle/graze/stroll/sleep/happy/lay)。tools/sprite-gen/critters.py
add('chicken', '宇宙ニワトリ(敵 / 家畜)', (16, 16), critter_enemy_sprite('chicken'))
add('cow', '宇宙ウシ(敵 / 家畜)', (16, 16), critter_enemy_sprite('cow'))
for k, lab in (('sprinkler', 'ジョウロ砲'), ('scarecrow', 'かかし灯台'), ('tractor', 'トラクター砲')):
    add(k, lab, (16, 16), trap_sprite(k))
add('rocket', '出荷ロケット', (16, 32), rocket_sprite())
for k, lab in (('solar', 'ソーラー発電所'), ('battery', '蓄電池'), ('filter', '水ろ過装置'), ('refinery', '精製機'), ('cloner', 'クローン装置')):
    add(k, lab, (16, 16), facility_sprite(k))
add('house', '母屋', (32, 32), facility_sprite('house'))
_tiles = {k: (1, True, [tile(k)]) for k in ('waste', 'plain', 'rich', 'best', 'path')}
# 池と、つながる地面(オートタイル。tools/sprite-gen/autotile.py。<名前>_auto のフレーム = ケース 0〜4、水は 位相*5+ケース)
_auto, _water = autotile_sets(tile)
_tiles['water'] = (4, True, _water)
_tiles.update(_auto)
add('tile', '地面', (16, 16), _tiles)
add('fx', 'エフェクト', (16, 16), fx_sprite())
add('fx_big', '大エフェクト', (32, 32), fx_big_sprite())
_pr = props_sprites()
add('pole', '電柱', (16, 16), _pr['pole'])
add('generator', '燃料発電機', (16, 16), _pr['generator'])
add('pipe', '水道管', (16, 16), _pr['pipe'])
for k, an in floor_sprites().items():   # 床のワナ: 1マス矢印(4方向)・Uターン矢印・トリモチ
    add(k, {'uturn': 'Uターン矢印', 'mochi': 'トリモチ'}[k] if k in ('uturn', 'mochi') else '1マス矢印(' + {'n': '上', 'e': '右', 's': '下', 'w': '左'}[k[-1]] + ')', (16, 16), an)
add('fx_heart', 'ハート(家畜になった)', (16, 16), {'pop': (12, False, heart_fx())})
add('fence', '柵(オートタイル: m<となりN1+E2+S4+W8>s<こわれ具合0〜2>)', (16, 16), fence_sprites())
ICONS.update({
 'egg':     ["..ww..", ".wwwu.", "whwwwu", "wwwwwu", "wwwwuu", ".uuuu."],
 'milk':    [".gggg.", "..wl..", ".wwwl.", ".wllw.", ".wwwl.", ".llll."],
 'chicken': ["..r...", ".wwk..", ".wwwyy", "wwwww.", "wuuuw.", "..o.o."],
 'cow':     ["u...u.", "wwwwQw", "wQwwwp", "wwwQw.", "w.w.w.", "K.K.K."],
 'arrow':   ["..y...", ".yyy..", "yyyyy.", "..y...", "..y...", "..y..."],
 'uturn':   [".fff..", "f...f.", "f..fff", "f...f.", "f.....", "f....."],
 'mochi':   ["......", ".wwww.", "wwhwwu", "wwwwpu", ".uuuu.", "......"],
})
add('icons', 'UIアイコン', (8, 8), icon_sprite())

J = lambda v: json.dumps(v, ensure_ascii=False)
L = []
L.append('// スプライト定義(tools/sprite-gen/gen.py で生成したピクセルアートのデータ)。')
L.append('// 形式は docs/DATA_FORMAT.md のとおり。パレットは1文字 → "#rrggbb"、"." は透明。')
L.append('// origin はすべて「下端の中央」[幅/2, 高さ](16x16 なら [8,16]、32x32 なら [16,32]、ロケット 16x32 は [8,32])。')
L.append('// 地面タイル(tile.*)も同じ規則なので、タイルはマスの下端中央を指定して描く(左上に描くなら x+8, y+16)。')
L.append('window.SF = window.SF || {}; SF.data = SF.data || {};')
L.append('SF.data.sprites = {')
items = list(sprites.items())
for si, (sid, sp) in enumerate(items):
    L.append(f'  {J(sid)}: {{')
    L.append(f'    "label": {J(sp["label"])}, "size": {J(sp["size"])}, "origin": {J(sp["origin"])},')
    L.append('    "palette": { ' + ', '.join(f'{J(k)}: {J(v)}' for k, v in sp['palette'].items()) + ' },')
    L.append('    "anims": {')
    an = list(sp['anims'].items())
    for ai, (aid, a) in enumerate(an):
        L.append(f'      {J(aid)}: {{ "fps": {a["fps"]}, "loop": {J(a["loop"])}, "frames": [')
        for fi, fr in enumerate(a['frames']):
            L.append('        [')
            for ri, r in enumerate(fr):
                L.append(f'          {J(r)}' + (',' if ri < len(fr) - 1 else ''))
            L.append('        ]' + (',' if fi < len(a['frames']) - 1 else ''))
        L.append('      ]}' + (',' if ai < len(an) - 1 else ''))
    L.append('    }')
    L.append('  }' + (',' if si < len(items) - 1 else ''))
L.append('};')
open(OUT, 'w').write('\n'.join(L) + '\n')
from render import sheet
sheet(sprites, os.path.join(ROOT, 'docs', 'sprite_sheet.png'))
print(len(sprites), 'sprites', sum(len(s['anims']) for s in sprites.values()), 'anims')
