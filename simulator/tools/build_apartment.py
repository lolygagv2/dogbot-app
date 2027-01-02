"""Environment A: original 12.6 x 8.4 m (1,139 sq ft) apartment. +X east, +Y north."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from envlib import *
OUT = ARGS[0]; RES = int(ARGS[1]) if len(ARGS) > 1 else 1024; Q = int(ARGS[2]) if len(ARGS) > 2 else 64
reset()
random.seed(4)
H = 2.7
FLOOR = texmat('floor_oak', 'oak_floor', 2.0, normal=.7)
WALL = mat('wall_paint', (.83, .785, .715), .88)
ACC = mat('wall_accent', (.245, .275, .245), .88)
CEIL = mat('ceiling', (.86, .85, .83), .92)
TRIM = mat('trim', (.84, .82, .79), .45)
OAK = texmat('oak', 'oak', 1.2); OAK['grain'] = 1
WAL = texmat('walnut', 'walnut', 1.4)
TILE = texmat('tile_white', 'tile_white', .9, normal=.8)
BOU = texmat('boucle', 'boucle', .45, normal=1.3)
LIN = texmat('linen_white', 'linen_white', .5)
SAGE = texmat('linen_sage', 'linen_sage', .5)
CLAY = texmat('linen_clay', 'linen_clay', .5)
LINEN = texmat('linen', 'linen', .5)
WOOL = texmat('wool_grey', 'wool_grey', .5)
RUG = texmat('rug_modern', 'rug_modern', 1)
LEA = texmat('leather', 'leather', .6)
BRASS = mat('brass', (.58, .41, .18), .28, 1)
STEEL = mat('steel', (.50, .50, .49), .36, .55)
BLK = mat('black_metal', (.02, .02, .02), .45, .6)
CABS = mat('cab_sage', (.20, .235, .205), .55)
CABW = mat('cab_ivory', (.72, .69, .63), .5)
STONE = mat('quartz', (.78, .76, .72), .18)
CER = mat('ceramic', (.80, .78, .74), .22)
BLKG = mat('black_glass', (.01, .01, .012), .06)
FRAME = mat('window_frame', (.045, .045, .045), .5)
SHADE = mat('lampglow_shade', (.85, .80, .70), .9, emit=(1, .78, .5), strength=1)
GLASS = mat('glass', (.8, .9, .9), .02)
ART = [texmat(f'art{i}', f'art{i}', 1, rough=.85, normal=0) for i in range(3)]
BOOK = texmat('books_modern', 'books_modern', 1, rough=.7, normal=0)

# ---- floor and ceiling
f = plane('floor', (6.3, 4.2, 0), 12.6, 8.4, FLOOR); box_uv(f)
c = box('ceiling', (6.3, 4.2, H + .06), (13.1, 8.9, .12), CEIL); box_uv(c); box_uv(box('slab', (6.3, 4.2, -.08), (13.1, 8.9, .12), CEIL))
SK = (TRIM, .095, .014); CA = (TRIM, .075, .012)
WIN = 'window'
wall(0, 0, 12.6, 0, .2, H, WALL, [(.55, 5.75, .07, 2.46, WIN), (6.45, 8.25, .07, 2.46, WIN), (9.3, 12.0, .55, 2.35, WIN)], SK)
wall(12.6, 0, 12.6, 8.4, .2, H, WALL, [(1.35, 3.25, .95, 2.25, WIN)], SK)
wall(0, 8.4, 12.6, 8.4, .2, H, WALL, [(.85, 1.80, 0, 2.12, 'door'), (5.75, 7.55, 1.18, 2.16, WIN)], SK, CA)
wall(0, 0, 0, 8.4, .2, H, WALL, [], SK, side_mats=None)
collider(1.32, 8.4, .95, .2, 2.1, tag='frontdoor')
# interior
wall(0, 4.8, 4.6, 4.8, .12, H, WALL, [(.45, 2.0, 0, 2.30, 'door')], SK, CA)
wall(2.4, 4.8, 2.4, 8.4, .12, H, WALL, [(1.35, 2.20, 0, 2.05, 'door')], SK, CA)
wall(4.6, 4.8, 4.6, 8.4, .12, H, WALL, [], SK)
wall(8.6, 0, 8.6, 8.4, .12, H, WALL, [(4.72, 5.78, 0, 2.30, 'door')], SK, CA)
wall(8.6, 4.55, 12.6, 4.55, .12, H, WALL, [(.55, 1.50, 0, 2.08, 'door')], SK, CA)
wall(8.6, 5.95, 12.6, 5.95, .12, H, WALL, [(2.1, 2.95, 0, 2.05, 'door')], SK, CA)
for a in ((2.4, 6.60, .05, .85, 'x'), (11.12, 5.95, .85, .05, 'y')):  # closed doors
    x, y, w, d, ax = a
    box_uv(box('door', (x, y, 1.02), (w, d, 2.04), TRIM, .004, 1))
    for z0, z1 in ((.22, .95), (1.08, 1.86)):
        for s in (-1, 1):
            o = (s * .026, 0) if ax == 'x' else (0, s * .026)
            sz = (.006, .58, z1 - z0) if ax == 'x' else (.58, .006, z1 - z0)
            box_uv(box('pan', (x + o[0], y + o[1], (z0 + z1) / 2), sz, TRIM, .002, 1))
    for s in (-1, 1):
        o = (s * .05, .34) if ax == 'x' else (.34, s * .05)
        cyl('knob', (x + o[0], y + o[1], 1.0), .024, .03, BRASS, 16, rot=(0, math.pi / 2, 0) if ax == 'x' else (math.pi / 2, 0, 0), bevel=.004)
    collider(x, y, max(w, .1), max(d, .1), 2, tag='door')
# accent wall: slatted oak behind the TV
for i in range(46):
    box_uv(box('slat', (.118, .57 + i * .066, 1.35), (.036, .038, 2.66), OAK, .004, 1))
box_uv(box('slatback', (.102, 2.05, 1.35), (.004, 3.08, 2.66), mat('slatback', (.05, .045, .04), .9)))

# ---- window frames, mullions, sills, glass and curtains
def window(x0, x1, z0, z1, n, y=0., axis='x', out=-1, sill=True):
    def B(name, a, z, la, lz, d, m, off=0.):
        c = (a, y + off, z) if axis == 'x' else (y + off, a, z)
        s = (la, d, lz) if axis == 'x' else (d, la, lz)
        return box(name, c, s, m, .004, 1)
    for zz in (z0 + .025, z1 - .025):
        B('wf', (x0 + x1) / 2, zz, x1 - x0, .05, .07, FRAME)
    for i in range(n + 1):
        B('wf', x0 + .025 + (x1 - x0 - .05) * i / n, (z0 + z1) / 2, .05, z1 - z0, .07, FRAME)
    g = B('glass', (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, .006, GLASS)
    g.modifiers.clear()
    dynamic(g, 'glass')
    if sill and z0 > .3:
        box_uv(B('sill', (x0 + x1) / 2, z0 - .015, x1 - x0 + .1, .03, .28, TRIM, -out * .06))
    LAYOUT['windows'].append(dict(axis=axis, a0=x0, a1=x1, y0=z0, y1=z1, at=y))


window(.55, 5.75, .07, 2.46, 4); window(6.45, 8.25, .07, 2.46, 2); window(9.3, 12.0, .55, 2.35, 3)
window(1.35, 3.25, .95, 2.25, 2, 12.6, 'y', 1); window(5.75, 7.55, 1.18, 2.16, 2, 8.4, 'x', 1)


def curtain(x, y, w, h, m, axis='x', folds=9):
    n, k = folds * 8, 7
    v, fa = [], []
    for j in range(k + 1):
        t = j / k
        for i in range(n + 1):
            u = i / n
            a = .028 * (.6 + .4 * t) * math.sin(u * folds * 2 * math.pi) + .008 * math.sin(u * 23 + t * 3)
            p = (x + (u - .5) * w * (1 - .05 * math.sin(t * math.pi)), y + a, h * (1 - t) + .012)
            v.append(p if axis == 'x' else (p[1] - y + x, p[0] - x + y, p[2]))
    for j in range(k):
        for i in range(n):
            a = j * (n + 1) + i
            fa.append((a, a + n + 1, a + n + 2, a + 1))
    o = obj('curtain', v, fa, m, smooth=True)
    o.modifiers.new('s', 'SOLIDIFY').thickness = .004
    PROPS.append(o)
    return o


SHEER = mat('curtain_linen', (.72, .68, .60), .95)
for x in (.38, 5.95, 8.40 - .12):
    curtain(x, .19, .34, 2.52, SHEER, folds=5)
for x in (9.08, 12.22):
    curtain(x, .19, .42, 2.50, texmat('linen_clay', 'linen_clay'), folds=6)
for a, b in ((.2, 6.2), (6.25, 8.5), (8.75, 12.5)):
    cyl('rod', ((a + b) / 2, .19, 2.55), .012, b - a, BLK, 10, rot=(0, math.pi / 2, 0))

# ---- living room
def rug(x, y, w, d, m, rot=0):
    # top face only: a 12 mm side is thinner than a lightmap texel and bakes to a black line
    o = obj('rug', [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0)], [(0, 1, 2, 3)], m)
    o.location, o.rotation_euler = (x, y, .008), (0, 0, math.radians(rot))
    fit_uv(o, '+z')
    return o


rug(2.45, 2.05, 3.2, 2.5, RUG)
# sofa: original, soft boucle, facing west
SX, SY = 4.18, 2.05
def sofa(x, y, L=2.35, D=.98):
    box_uv(box('sofabase', (x, y, .20), (D - .06, L - .06, .10), WAL, .01))
    for a in (-1, 1):
        for b in (-1, 1):
            cyl('leg', (x + a * (D / 2 - .12), y + b * (L / 2 - .14), .075), .017, .15, WAL, 12, r2=.024)
    soft_box('sofabody', (x, y, .30), (D, L, .17), BOU, .006)
    for i in (-1, 1):
        soft_box('seat', (x - .07, y + i * (L / 4 - .085), .43), (D - .24, L / 2 - .19, .17), BOU, .022)
        soft_box('back', (x + .33, y + i * (L / 4 - .085), .64), (.22, L / 2 - .19, .42), BOU, .03, rot=(0, math.radians(9), 0))
        soft_box('arm', (x + .0, y + i * (L / 2 - .09), .46), (D, .20, .36), BOU, .012)
    soft_box('backrest', (x + D / 2 - .08, y, .52), (.18, L, .46), BOU, .01)
    collider(x, y, D, L, .8, tag='sofa')


sofa(SX, SY)
soft_box('cush', (4.26, 1.22, .66), (.13, .44, .42), SAGE, .05, rot=(0, math.radians(24), math.radians(12)))
soft_box('cush', (4.20, 1.48, .63), (.12, .38, .36), CLAY, .05, rot=(0, math.radians(28), math.radians(-8)))
soft_box('cush', (4.26, 2.90, .66), (.13, .44, .42), LINEN, .05, rot=(0, math.radians(24), math.radians(-14)))
th = soft_box('throw', (3.97, 2.76, .535), (.60, .46, .030), texmat('wool_grey', 'wool_grey'), .004)
soft_box('throw', (3.665, 2.76, .37), (.030, .46, .34), texmat('wool_grey', 'wool_grey'), .004)
# coffee table: two nested rounds
for x, y, r, h in ((2.55, 2.32, .42, .36), (2.22, 1.72, .30, .29)):
    lathe('ctab', (x, y, 0), [(r * .62, 0), (r * .62, .012), (.035, .03), (.035, h - .06), (r * .55, h - .028), (r - .012, h - .026), (r, h - .016), (r, h - .008), (r - .010, h), (.0001, h)], WAL if r > .4 else STONE, 48)
    collider(x, y, r * 1.45, r * 1.45, h, tag='coffee')
box_uv(box('bk', (2.47, 2.25, .375), (.24, .17, .028), CLAY, .003, 1, rot=(0, 0, .3)))
box_uv(box('bk', (2.48, 2.25, .402), (.21, .15, .024), LIN, .003, 1, rot=(0, 0, .12)))
prop('ceramic_vase_01', (2.70, 2.50, .36), 20, tris=1400, scale=.75)
prop('wooden_bowl_01', (2.22, 1.72, .29), 0, tris=1500, scale=.55)
# media wall
prop('modern_wooden_cabinet', (.40, 2.05, 0), 90, tris=7000)
tv = box('tv', (.165, 2.05, 1.28), (.045, 1.50, .86), BLKG, .006, 2)
scr = box('tvscreen', (.1885, 2.05, 1.28), (.002, 1.47, .83), mat('tv_screen', (.01, .01, .012), .08), 0)
fit_uv(scr, '+x'); dynamic(scr, 'tv_screen')
prop('ceramic_vase_04', (.40, 2.97, .68), 30, tris=900, scale=.9)
prop('potted_plant_04', (.40, 1.13, .68), 30, tris=2200)
box_uv(box('soundbar', (.44, 2.05, .72), (.09, .85, .06), BLK, .012, 2))
prop('mid_century_lounge_chair', (1.30, .78, 0), 205, tris=5200)
prop('pachira_aquatica_01', (.52, .52, .26), 0, tris=9000, pick='_d_|_d|LOD0', collide=False)
PL = lathe('planter', (.52, .52, 0), [(.0, .0), (.14, 0), (.175, .03), (.20, .30), (.195, .31), (.175, .31), (.170, .27), (.001, .265)], CER, 36)
collider(.52, .52, .36, .36, 1.6, tag='planter')
# floor lamp and side table
cyl('lbase', (4.55, .62, .012), .15, .024, BLK, 32, bevel=.004); cyl('lpole', (4.55, .62, .78), .011, 1.52, BRASS, 12)
sh = lathe('lshade', (4.55, .62, 1.50), [(.20, 0), (.155, .30)], SHADE, 40); sh.modifiers.new('s', 'SOLIDIFY').thickness = .003
dynamic(sh, 'lampglow_floor'); collider(4.55, .62, .28, .28, 1.8, tag='floorlamp')
lamp(4.55, .62, 1.62, (1, .74, .46), 26, .09)
prop('side_table_01', (1.86, .55, 0), 90, tris=1300, scale=.80)
lathe('tlamp', (4.33, 4.56, .78), [(.0, 0), (.07, 0), (.085, .05), (.06, .15), (.02, .21), (.012, .27)], CER, 32)
sh = lathe('tshade', (4.33, 4.56, 1.025), [(.150, 0), (.110, .19)], SHADE, 36); sh.modifiers.new('s', 'SOLIDIFY').thickness = .003
dynamic(sh, 'lampglow_table'); lamp(4.33, 4.50, 1.12, (1, .74, .46), 15, .07)


def dogbed(x, y, r, m, m2):
    n = 40
    prof = []
    for i in range(13):
        a = math.radians(-150 + 300 * i / 12)
        prof.append((r - .075 + .075 * math.cos(a), .078 + .072 * math.sin(a)))
    o = lathe('bedrim', (x, y, 0), prof + [prof[0]], m, n)
    o.data.transform(Matrix.Scale(1, 4))
    lathe('bedcush', (x, y, 0), [(r - .05, .05), (r - .10, .098), (r * .5, .118), (.001, .120)], m2, n)
    LAYOUT['colliders'].append(dict(x=x, z=-y, hx=r * .72, hz=r * .72, rot=0, y0=0, y1=.14, tag='dogbed'))


dogbed(5.35, .85, .33, WOOL, BOU); dogbed(5.25, 4.30, .31, SAGE, BOU)
# low bookcase against the partition
def bookcase(x, y, w, h, d, face=-1):
    for z in (0.04, h / 2, h - .0125):
        box_uv(box('sh', (x, y, z), (w, d, .025), OAK, .002, 1))
    for i in range(4):
        box_uv(box('sh', (x - w / 2 + .0125 + i * (w - .025) / 3, y, h / 2), (.025, d, h), OAK, .002, 1))
    box_uv(box('shb', (x, y - face * (d / 2 - .006), h / 2), (w - .03, .010, h - .03), OAK))
    for lv, z in enumerate((.0525, h / 2 + .0125)):
        for i in range(3):
            if (lv, i) in ((0, 1), (1, 2)):
                continue
            bw = (w - .1) / 3 * random.uniform(.72, .95)
            bx = x - w / 2 + .03 + i * (w - .025) / 3 + bw / 2
            b = box('books', (bx, y + face * .01, z + .115), (bw, d * .62, .23), BOOK)
            fit_uv(b, '-y')
            uv = b.data.uv_layers['UVMap'].data
            o0 = random.random() * .5
            for q in uv:
                q.uv = (o0 + q.uv[0] * .32, q.uv[1])
    collider(x, y, w, d, h, tag='bookcase')


bookcase(3.90, 4.575, 1.35, .78, .30)
DOCK = (2.55, 4.42)
prop('standing_picture_frame_01', (3.50, 4.58, .78), 8, tris=900, scale=.8)
prop('ceramic_vase_03', (1.86, .55, .46), 15, tris=700, scale=.45)
frame_pic(3.90, 4.74, 1.55, .78, .98, ART[0], OAK, '-y', LIN)
# toys
prop('wicker_basket_01', (3.72, 1.02, 0), 25, tris=5000, scale=.62, collide=(.27, .2))
RB = mat('rubber_red', (.42, .05, .04), .5); TEAL = mat('rope_teal', (.05, .22, .24), .8); YEL = mat('toy_yellow', (.62, .40, .05), .6)

# ---- dining
def table(x, y, L, W, h, m, leg=.055):
    box_uv(box('ttop', (x, y, h - .018), (L, W, .036), m, .008, 3))
    for a in (-1, 1):
        for b in (-1, 1):
            px, py = x + a * (L / 2 - .11), y + b * (W / 2 - .10)
            box_uv(box('tleg', (px, py, (h - .036) / 2), (leg, leg, h - .036), m, .006))
            collider(px, py, leg, leg, h, tag='tableleg')
        box_uv(box('apron', (x + a * (L / 2 - .11), y, h - .075), (.022, W - .25, .07), m))
    for b in (-1, 1):
        box_uv(box('apron', (x, y + b * (W / 2 - .10), h - .075), (L - .27, .022, .07), m))


def chair(x, y, rot, seat=LEA):
    """Original dining chair: oak frame, curved back, upholstered seat."""
    R = Matrix.Rotation(math.radians(rot), 4, 'Z'); T = Matrix.Translation((x, y, 0))
    parts = []
    for a in (-1, 1):
        parts += [box('cl', (a * .19, -.19, .22), (.030, .030, .44), OAK, .006, 2, rot=(math.radians(-4), 0, 0)),
                  box('cl', (a * .19, .21, .41), (.030, .030, .84), OAK, .006, 2, rot=(math.radians(-7), 0, 0)),
                  box('cr', (a * .19, .0, .40), (.022, .40, .045), OAK, .004, 1)]
    parts += [box('cf', (0, -.19, .40), (.36, .022, .045), OAK, .004, 1), box('cf', (0, .20, .40), (.36, .022, .045), OAK, .004, 1)]
    parts.append(soft_box('cseat', (0, 0, .455), (.45, .44, .062), seat, .008))
    n = 9
    pts = [(-.205 + .41 * i / (n - 1), .262 + .035 * math.sin(math.pi * i / (n - 1)), .755) for i in range(n)]
    v = [(px, py + t, pz + z) for px, py, pz in pts for t in (-.011, .011) for z in (-.085, .085)]
    fa = []
    for i in range(n - 1):
        a, b = i * 4, i * 4 + 4
        fa += [(a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2), (a + 1, b + 1, b + 3, a + 3), (a, a + 2, b + 2, b)]
    fa += [(0, 1, 3, 2), (n * 4 - 4, n * 4 - 2, n * 4 - 1, n * 4 - 3)]
    cb = obj('cback', v, fa, OAK, smooth=True); fix_normals(cb); parts.append(cb)
    bpy.context.view_layer.update()
    for o in parts:
        o.matrix_world = T @ R @ o.matrix_world
        if o.data.materials[0].name != seat.name:
            bpy.context.view_layer.update(); box_uv(o)
    collider(x, y, .42, .44, .8, rot=rot, tag='chair')


TX, TY = 7.22, 2.45
table(TX, TY, 1.05, 1.90, .745, OAK)
for dy in (-.48, .48):
    chair(TX - .68, TY + dy, 90 + random.uniform(-5, 5)); chair(TX + .68, TY + dy, -90 + random.uniform(-5, 5))
prop('ceramic_vase_01', (TX + .05, TY + .1, .745), 0, tris=1400)
for dx, dy, s in ((-.30, -.45, 1), (.30, .46, 1)):
    lathe('plate', (TX + dx, TY + dy, .746), [(.0, .004), (.07, .004), (.115, .016), (.120, .018), (.115, .012), (.07, 0), (.0, 0)], CER, 32)
for dy in (-.45, .45):
    cyl('cord', (TX, TY + dy, 2.28), .003, .84, BLK, 6)
    p_ = lathe('pend', (TX, TY + dy, 1.62), [(.165, 0), (.160, .05), (.115, .15), (.045, .215), (.02, .235)], BLK, 40); p_.modifiers.new('s', 'SOLIDIFY').thickness = .004
    b_ = lathe('bulb', (TX, TY + dy, 1.645), [(.0005, 0), (.045, .012), (.055, .045), (.03, .08), (.001, .09)], SHADE, 20); dynamic(b_, 'lampglow_pendant')
    lamp(TX, TY + dy, 1.60, (1, .76, .50), 20, .07)
frame_pic(8.54, 1.55, 1.50, .95, .95, ART[1], BLK, '-x', LIN)

# ---- kitchen
def fronts(x0, x1, z0, z1, n, y, face, m, handle=True, axis='x'):
    w = (x1 - x0) / n
    for i in range(n):
        cx = x0 + w * (i + .5)
        c = (cx, y + face * .010, (z0 + z1) / 2) if axis == 'x' else (y + face * .010, cx, (z0 + z1) / 2)
        s = (w - .005, .020, z1 - z0 - .005) if axis == 'x' else (.020, w - .005, z1 - z0 - .005)
        box_uv(box('front', c, s, m, .0025, 1))
        if handle:
            hz = z1 - .05 if z0 < .8 else z0 + .05
            c = (cx, y + face * .036, hz) if axis == 'x' else (y + face * .036, cx, hz)
            cyl('hdl', c, .005, min(.16, w * .5), BRASS, 10, rot=(0, math.pi / 2, 0) if axis == 'x' else (math.pi / 2, 0, 0))


KY = 8.30
box('kcar', (6.95, KY - .29, .46), (3.06, .56, .74), CABS); box('kick', (6.95, KY - .26, .05), (3.06, .50, .10), BLK)
fronts(5.42, 6.42, .10, .84, 2, KY - .57, -1, CABS); fronts(7.02, 8.48, .10, .84, 3, KY - .57, -1, CABS)
box('oven', (6.72, KY - .58, .47), (.595, .03, .72), BLKG, .004); cyl('ovh', (6.72, KY - .615, .76), .007, .48, STEEL, 10, rot=(0, math.pi / 2, 0))
box_uv(box('ctop', (6.95, KY - .30, .865), (3.08, .62, .030), STONE, .003, 1)); box('hob', (6.72, KY - .30, .883), (.56, .48, .006), BLKG, .002, 1)
box_uv(box('splash', (6.95, KY - .006, 1.03), (3.08, .010, .30), TILE))
for x0, x1 in ((5.42, 5.70), (7.62, 8.48)):
    box('ucar', ((x0 + x1) / 2, KY - .16, 1.86), (x1 - x0, .32, .82), CABS); fronts(x0, x1, 1.45, 2.27, max(1, round((x1 - x0) / .45)), KY - .32, -1, CABS)
    box_uv(box('splash', ((x0 + x1) / 2, KY - .006, 1.31), (x1 - x0, .010, .28), TILE))
# sink, tap
box('sink', (7.72, KY - .29, .872), (.50, .38, .018), STEEL, .006); box('sinkin', (7.72, KY - .29, .882), (.45, .33, .002), mat('sink_dark', (.10, .10, .10), .35, 1))
tube('tap', [(7.72, KY - .07, .88), (7.72, KY - .07, 1.12), (7.72, KY - .09, 1.18), (7.72, KY - .15, 1.205), (7.72, KY - .21, 1.18), (7.72, KY - .225, 1.13)], .010, BRASS)
# fridge and tall unit
box('fridge', (5.03, KY - .34, 1.05), (.72, .66, 2.10), STEEL, .012, 3)
box('fgap', (5.03, KY - .672, .78), (.70, .004, .008), BLK)
for z, h in ((1.10, .5), (.55, .32)):
    cyl('fh', (5.32, KY - .705, z), .009, h, STEEL, 12)
collider(6.58, KY - .30, 3.82, .66, 2.2, tag='kitchen')
prop('wooden_bowl_01', (8.15, KY - .30, .88), 40, tris=1500, scale=.7)
for dx, dy in ((-.05, .02), (.06, -.03), (.01, .07)):
    prop('food_apple_01' if dx > 0 else 'lemon', (8.15 + dx, KY - .30 + dy, .915), random.randint(0, 360), tris=500)
prop('ceramic_vase_04', (5.62, KY - .22, .88), 10, tris=800)
prop('tea_set_01', (6.12, KY - .28, .88), 20, tris=5000, scale=.8)
# island with stools
IX, IY = 6.60, 5.82
box('isl', (IX, IY, .47), (1.86, .68, .80), CABS); box('ikick', (IX, IY, .04), (1.76, .58, .08), BLK)
fronts(IX - .93, IX + .93, .08, .86, 4, IY + .34, 1, CABS)
for i in range(31):
    box_uv(box('ribs', (IX - .90 + i * .06, IY - .348, .47), (.040, .016, .78), OAK, .003, 1))
box_uv(box('itop', (IX, IY - .03, .885), (2.02, .90, .030), STONE, .004, 2))
collider(IX, IY, 1.90, .74, .9, tag='island')
for dx in (-.58, 0, .58):
    x, y = IX + dx, IY - .60
    cyl('stb', (x, y, .010), .17, .020, BRASS, 32, bevel=.004); cyl('stp', (x, y, .31), .017, .60, BRASS, 14)
    soft_box('sts', (x, y, .645), (.36, .36, .075), LEA, .010); collider(x, y, .30, .30, .7, tag='stool')
for dx in (-.5, .5):
    cyl('cord', (IX + dx, IY, 2.3), .003, .80, BLK, 6)
    g_ = lathe('globe', (IX + dx, IY, 1.72), [(.0005, 0), (.06, .014), (.095, .065), (.10, .10), (.085, .15), (.045, .185), (.02, .195)], SHADE, 28); dynamic(g_, 'lampglow_globe')
    lamp(IX + dx, IY, 1.80, (1, .80, .56), 20, .10)
# dog bowls on a mat
box_uv(box('mat', (8.28, 6.55, .004), (.34, .62, .008), WOOL, .003, 1))
for dy, m in ((-.14, STEEL), (.14, CER)):
    lathe('bowl', (8.28, 6.55 + dy, .008), [(.0, .006), (.070, .006), (.085, .040), (.098, .050), (.104, .044), (.112, .0), (.0, 0)], m, 36)
lathe('kibble', (8.28, 6.41, .036), [(.072, 0), (.05, .008), (.0005, .012)], mat('kibble', (.20, .10, .045), .9), 20)
lathe('water', (8.28, 6.69, .036), [(.076, 0), (.0005, .0)], mat('water', (.25, .33, .36), .03), 24)
point('bowls', 7.98, 6.50, 90)

# ---- hallway
rug(10.55, 5.25, 2.6, .78, RUG)
box_uv(box('constop', (12.28, 5.25, .80), (.32, .95, .03), WAL, .004)); 
for s in (-1, 1):
    box_uv(box('consleg', (12.28, 5.25 + s * .42, .40), (.28, .03, .78), WAL, .004))
collider(12.30, 5.25, .36, .98, .8, tag='console')
frame_pic(12.49, 5.25, 1.55, .80, 1.05, ART[2], OAK, '-x', LIN)
prop('ceramic_vase_03', (12.28, 5.55, .815), 10, tris=700, scale=.6)
prop('alarm_clock_01', (12.26, 5.0, .815), 250, tris=1500)
lamp(10.5, 5.25, 2.55, (1, .80, .58), 16, .12)
dl = cyl('dl', (10.5, 5.25, 2.66), .13, .06, SHADE, 32, bevel=.01); dynamic(dl, 'lampglow_hall')

# ---- entry
box_uv(box('matt', (1.32, 7.95, .006), (.85, .52, .012), WOOL, .004, 1))
box_uv(box('bench', (2.12, 5.55, .42), (.34, 1.05, .04), OAK, .005))
for s in (-1, 1):
    box_uv(box('benchl', (2.12, 5.55 + s * .47, .20), (.30, .035, .40), OAK, .004))
collider(2.12, 5.55, .36, 1.05, .45, tag='bench')
box_uv(box('rail', (.116, 6.55, 1.62), (.022, 1.05, .10), OAK, .004))
for i in range(5):
    cyl('hook', (.15, 6.15 + i * .2, 1.60), .011, .05, BRASS, 12, rot=(0, math.pi / 2, 0), bevel=.003)
soft_box('coat', (.20, 6.35, 1.18), (.11, .36, .82), CLAY, .03); soft_box('coat', (.20, 6.78, 1.14), (.11, .38, .90), texmat('wool_grey', 'wool_grey'), .03)
lathe('umb', (.28, 7.45, 0), [(.0, 0), (.10, 0), (.10, .44), (.094, .44), (.094, .02), (.0, .02)], BLK, 28); collider(.28, 7.45, .2, .2, .5, tag='umbrella')
lamp(1.25, 6.6, 2.55, (1, .80, .58), 18, .12)
dl = cyl('dl', (1.25, 6.6, 2.66), .13, .06, SHADE, 32, bevel=.01); dynamic(dl, 'lampglow_entry')
# front door: separate node so it can open (hinge at the origin)
fd = [box('fd', (.475, 0, 1.055), (.945, .05, 2.11), CABS, .004, 1)]
for z0, z1 in ((.20, .92), (1.08, 1.92)):
    for s in (-1, 1):
        fd.append(box('fdp', (.475, s * .026, (z0 + z1) / 2), (.66, .006, z1 - z0), CABS, .003, 1))
fd.append(cyl('fdk', (.88, -.065, 1.02), .027, .05, BRASS, 18, rot=(math.pi / 2, 0, 0), bevel=.005))
fd = join(apply_all(fd), 'front_door'); box_uv(fd)
fd.location = (.85, 8.37, 0); dynamic(fd, 'front_door')
box('landing', (1.32, 9.3, -.01), (3, 1.6, .02), mat('landing', (.30, .28, .26), .9)); box('landwall', (1.32, 10.1, 1.3), (3, .05, 2.7), WALL)

# ---- bedroom
rug(10.35, 2.3, 2.1, 2.7, RUG, 0)
BX, BY = 11.48, 2.30
box_uv(box('hb', (12.44, BY, .62), (.07, 1.85, 1.16), OAK, .02, 3)); box_uv(box('bframe', (BX, BY, .24), (2.04, 1.70, .16), OAK, .02, 3))
for a in (-1, 1):
    for b in (-1, 1):
        cyl('bl', (BX + a * .9, BY + b * .72, .08), .03, .16, OAK, 14)
soft_box('matr', (BX, BY, .42), (1.98, 1.62, .24), LIN, .008)
def duvet():
    n, k = 34, 28
    v, fa = [], []
    for i in range(n + 1):
        for j in range(k + 1):
            u, w = i / n, j / k
            x = BX - 1.08 + u * 1.56
            s = (w - .5) * 2
            y = BY + s * .99
            z = .585 + .010 * math.sin(u * 11 + s * 3) + .008 * math.sin(s * 9 + u * 5) + .006 * math.sin(u * 27 - s * 14)
            over = max(0, abs(s) - .80) / .20
            z -= .34 * over ** 1.5
            y = BY + math.copysign(min(abs(s) * .99, .845 + .03 * over), s) if over else y
            if u < .09:
                t = 1 - u / .09
                z -= .30 * t ** 1.5; x = max(x, BX - 1.045 - .02 * t)
            v.append((x, y, z))
    for i in range(n):
        for j in range(k):
            a = i * (k + 1) + j
            fa.append((a, a + k + 1, a + k + 2, a + 1))
    o = obj('duvet', v, fa, LINEN, smooth=True)
    o.modifiers.new('s', 'SOLIDIFY').thickness = .03
    return o
duvet()
soft_box('runner', (10.78, BY, .622), (.56, 1.72, .030), SAGE, .006)
for s in (-1, 1):
    soft_box('pil', (12.14, BY + s * .40, .66), (.20, .68, .42), LIN, .07, rot=(0, math.radians(28), 0))
    soft_box('pil2', (11.94, BY + s * .36, .645), (.15, .50, .34), SAGE if s > 0 else CLAY, .06, rot=(0, math.radians(32), 0))
    box_uv(box('ns', (12.28, BY + s * 1.20, .30), (.40, .42, .40), OAK, .008)); fronts(BY + s * 1.20 - .2, BY + s * 1.20 + .2, .12, .48, 1, 12.08, -1, CABW, True, 'y')
    collider(12.28, BY + s * 1.20, .42, .44, .5, tag='nightstand')
    lathe('nl', (12.30, BY + s * 1.20, .50), [(.0, 0), (.055, 0), (.06, .03), (.018, .07), (.014, .17)], BRASS, 24)
    q = lathe('nls', (12.30, BY + s * 1.20, .64), [(.105, 0), (.075, .15)], SHADE, 30); q.modifiers.new('s', 'SOLIDIFY').thickness = .003; dynamic(q, 'lampglow_bed')
    lamp(12.30, BY + s * 1.20, .74, (1, .70, .42), 9, .06)
LAYOUT['colliders'].append(dict(x=BX, z=-BY, hx=1.06, hz=.87, rot=0, y0=0, y1=.6, tag='bed'))
# dresser with mirror
box_uv(box('dres', (8.94, 2.55, .44), (.46, 1.45, .68), OAK, .01)); fronts(1.83, 3.27, .12, .44, 2, 9.17, 1, CABW, True, 'y'); fronts(1.83, 3.27, .45, .76, 2, 9.17, 1, CABW, True, 'y')
collider(8.94, 2.55, .50, 1.47, .8, tag='dresser')
prop('ceramic_vase_01', (8.92, 3.02, .78), 0, tris=1200, scale=.8); prop('calathea_orbifolia_01', (8.92, 2.12, .80), 0, tris=3500, scale=.45, pick='_a', collide=False)
lathe('mir', (8.672, 2.55, 1.58), [(.40, -.012), (.415, 0), (.40, .012)], BRASS, 56, rot=(0, math.pi / 2, 0)); cyl('mirg', (8.668, 2.55, 1.58), .40, .006, mat('mirror', (.75, .76, .76), .03, 1), 56, rot=(0, math.pi / 2, 0))
dogbed(9.45, .78, .34, CLAY, BOU)
prop('potted_plant_01', (11.95, .55, 0), 40, tris=9000, scale=.95, collide=(.36, .36))
prop('modern_arm_chair_01', (10.78, .66, 0), 190, tris=3600, scale=.86)

# ---- charging station (visual companion for the shipped contact-pad charging)
dx, dy = DOCK
box('dockbase', (dx, dy + .16, .010), (.30, .22, .020), BLK, .006); box('dockback', (dx, dy + .265, .060), (.26, .035, .12), mat('dock_white', (.78, .77, .75), .3), .012, 3)
for s in (-1, 1):
    box('dockpad', (dx + s * .024, dy + .14, .0225), (.018, .05, .005), BRASS, .001, 1)
q = box('dockled', (dx, dy + .2465, .085), (.05, .003, .005), mat('dock_led', (1, 1, 1), .4, emit=(1, 1, 1)), .001, 1); dynamic(q, 'dock_led')
tube('cable', [(dx + .10, dy + .28, .03), (dx + .15, dy + .31, .006), (dx + .22, dy + .305, .006), (dx + .245, dy + .315, .05), (dx + .245, dy + .318, .28)], .003, BLK)
box('outlet', (dx + .245, dy + .318, .31), (.075, .008, .115), TRIM, .003, 1)
collider(dx, dy + .285, .28, .07, .12, tag='dock')

# ---- layout data
room('living', 0, 0, 5.9, 4.74, 'Living room'); room('dining', 5.9, 0, 8.54, 4.74, 'Dining area'); room('kitchen', 4.66, 4.74, 8.54, 8.4, 'Kitchen')
room('entry', 0, 4.86, 2.34, 8.4, 'Front entrance'); room('hall', 8.66, 4.61, 12.6, 5.89, 'Hallway'); room('bedroom', 8.66, 0, 12.6, 4.49, 'Bedroom')
point('dock', dx, dy - .05, 0); point('start', dx, dy - .05, 0); point('door', 1.35, 7.55, 180); point('doorView', 1.25, 5.6, 180)
point('livingCenter', 3.1, 3.55, -60); point('bed1', 5.35, .85, 200); point('bed2', 5.25, 4.30, 20); point('bed3', 9.45, .78, 150)
point('bedroomDoor', 9.63, 4.0, 0); point('sunspot', 2.9, 1.0, 160); point('kitchenMid', 7.9, 7.1, 180); point('train', 3.15, 1.15, 170); point('hallMid', 10.3, 5.25, 90); point('diningSpot', 6.15, 3.8, 200)
perch('sofaL', 3.99, 1.52, .525, -95, 3.35, 1.45); perch('sofaR', 3.99, 2.30, .525, -85, 3.35, 2.45); perch('bedEnd', 10.80, 2.0, .645, -90, 10.1, 1.6)
LAYOUT['bounds'] = dict(x0=0, x1=12.6, z0=-8.4, z1=0); LAYOUT['height'] = H
LAYOUT['sun'] = True

# ---- sun used only for the bounce bake (direct sun is real-time)
SL = bpy.data.lights.new('sun', 'SUN'); SL.energy = 5; SL.angle = .02
so = bpy.data.objects.new('sun', SL); so['group'] = 1; bpy.context.scene.collection.objects.link(so)
so.rotation_euler = Vector((-.15, -1, .62)).to_track_quat('Z', 'Y').to_euler()
bake_all(OUT, RES, [(3.0, None, False, .55), (0, 1, True, .55), (0, 2, False, .55)], samples=Q * 4, vsamples=Q * 3, probe_rect=(0, 0, 12.6, 8.4))
export(OUT)
