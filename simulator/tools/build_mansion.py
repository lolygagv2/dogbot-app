"""Environment B: an original, abandoned house. +X east, +Y north. All rooms on one level for WIM-Z."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from envlib import *
OUT = ARGS[0]; RES = int(ARGS[1]) if len(ARGS) > 1 else 1024; Q = int(ARGS[2]) if len(ARGS) > 2 else 16
reset(); random.seed(13)
HH, H = 6.5, 3.7
CHK = texmat('checker', 'checker', 1.5, normal=.6)
PLK = texmat('dark_planks', 'dark_planks', 2.2)
CTL = texmat('conserv_tile', 'conserv_tile', 1.6)
DAM = texmat('damask', 'damask', .64, normal=.6)
PLS = texmat('plaster_old', 'plaster_old', 2.6, normal=.8)
PAN = texmat('panelwood', 'panelwood', 1.3); PAN['grain'] = 1
MAH = texmat('mahogany', 'mahogany', 1.2); MAH['grain'] = 1
STN = texmat('stone', 'stone', 1.4)
SHT = texmat('sheet', 'sheet', 1.2, rough=.95, normal=1.4)
VEL = texmat('velvet_red', 'velvet_red', .8)
VELC = texmat('velvet_drape', 'velvet_red', .8, double=True)
RUG = texmat('rug_persian', 'rug_persian', 1)
OLD = texmat('books_old', 'books_old', 1, rough=.75, normal=0)
MARB = mat('marble_white', (.52, .50, .46), .28)
IRON = mat('iron', (.025, .027, .026), .5, .6)
BRASS = mat('old_brass', (.34, .23, .09), .42, 1)
GILT = mat('old_gilt', (.36, .24, .085), .48, .9)
WAX = mat('wax', (.62, .55, .42), .6)
FLAME = mat('flame', (1, .8, .5), .9, emit=(1, .6, .25), strength=1)
SOOT = mat('soot', (.012, .011, .010), .95)
GLASS = mat('glass', (.8, .9, .9), .02)
LEAD = mat('lead', (.035, .035, .037), .55)
EMB = mat('ember', (1, .3, .05), .9, emit=(1, .3, .05), strength=1)
PT = [texmat(f'paint{i}', f'paint{i}', 1, rough=.5, normal=0) for i in range(5)]
for m in (DAM, PLS): m['tile'] = m['tile']

# ------------------------------------------------ floors, ceilings
def slab(x0, y0, x1, y1, m, z=0.):
    o = box('floor', ((x0 + x1) / 2, (y0 + y1) / 2, z - .05), (x1 - x0, y1 - y0, .10), m); box_uv(o); return o


slab(-5, 0, 5, 10.1, CHK); slab(5, 0, 8, 14.1, CHK); slab(-13, 0, -5, 6.1, PLK); slab(-13, 6.1, -5, 14.1, PLK); slab(-5, 10.1, 5, 15.1, PLK); slab(5, 14.1, 12, 20.1, CTL)
box_uv(box('ceil', (0, 5, HH + .06), (10.5, 10.6, .12), PLS))
for x0, y0, x1, y1 in ((-13.2, -.2, -4.9, 14.2), (4.9, -.2, 8.2, 14.2), (-5, 10, 5, 15.2)):
    box_uv(box('ceil', ((x0 + x1) / 2, (y0 + y1) / 2, H + .06), (x1 - x0, y1 - y0, .12), PLS))
for a, b in ((-4.9, 4.9),):  # coffers over the hall
    for i in range(6): box_uv(box('beam', (a + (b - a) * i / 5, 5, HH - .11), (.22, 10, .22), PAN, .02, 1))
    for i in range(6): box_uv(box('beam', (0, .1 + 9.8 * i / 5, HH - .12), (10, .22, .2), PAN, .02, 1))

# ------------------------------------------------ panelled walls
def wainscot(x0, y0, x1, y1, side, ops, h=1.15, t=.2, m=PAN):
    """Raised oak panels, chair rail and skirting along the left (+1) or right (-1) face of a wall."""
    L = math.hypot(x1 - x0, y1 - y0); dx, dy = (x1 - x0) / L, (y1 - y0) / L; nx, ny = -dy * side, dx * side
    hor = abs(dx) > .5
    def B(a, b, z0, z1, off, d, bev=.004, mm=m):
        cx, cy = x0 + dx * (a + b) / 2 + nx * (t / 2 + off), y0 + dy * (a + b) / 2 + ny * (t / 2 + off)
        box_uv(box('wain', (cx, cy, (z0 + z1) / 2), ((b - a, d) if hor else (d, b - a)) + (z1 - z0,), mm, bev, 1))
    cur, segs = .1, []
    for a, b, lo, hi, k in sorted(ops):
        if lo < h: segs.append((cur, a - .13, h)); cur = b + .13
    segs.append((cur, L - .1, h))
    for a, b, hh in segs:
        if b - a < .15: continue
        B(a, b, 0, hh, .012, .024); B(a, b, 0, .19, .034, .024, .006); B(a, b, hh - .05, hh, .038, .05, .012)
        n = max(1, round((b - a) / .78)); w = (b - a) / n
        for i in range(n):
            p0, p1 = a + i * w + .09, a + (i + 1) * w - .09
            if p1 - p0 < .08: continue
            B(p0, p1, .28, hh - .13, .030, .014, .008); B(p0 + .05, p1 - .05, .33, hh - .18, .040, .014, .010)


def casing(x, y, w, h, axis, t=.2, m=PAN):
    for s in (-1, 1):
        o = s * (w / 2 + .085)
        box_uv(box('case', (x + o, y, h / 2) if axis == 'x' else (x, y + o, h / 2), (.18, t + .09, h) if axis == 'x' else (t + .09, .18, h), m, .012, 2))
        box_uv(box('plinth', (x + o, y, .13) if axis == 'x' else (x, y + o, .13), (.21, t + .13, .26) if axis == 'x' else (t + .13, .21, .26), m, .012, 1))
    box_uv(box('case', (x, y, h + .10), (w + .40, t + .11, .21) if axis == 'x' else (t + .11, w + .40, .21), m, .012, 2))
    box_uv(box('hood', (x, y, h + .24), (w + .54, t + .24, .07) if axis == 'x' else (t + .24, w + .54, .07), m, .02, 2))


def W(x0, y0, x1, y1, h, ops, left=DAM, right=DAM, wl=True, wr=True, wh=1.15):
    wall(x0, y0, x1, y1, .2, h, right, ops, side_mats=left)
    if wl: wainscot(x0, y0, x1, y1, 1, ops, wh)
    if wr: wainscot(x0, y0, x1, y1, -1, ops, wh)
    L = math.hypot(x1 - x0, y1 - y0)
    for a, b, lo, hi, k in ops:
        if k == 'door':
            m = (a + b) / 2 / L
            casing(x0 + (x1 - x0) * m, y0 + (y1 - y0) * m, b - a, hi, 'x' if abs(x1 - x0) > abs(y1 - y0) else 'y')
    for s in (-1, 1):  # cornice
        hor = abs(x1 - x0) > abs(y1 - y0); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        for d, z in ((.05, .16), (.10, .08), (.15, .03)):
            box_uv(box('corn', (cx, cy + s * (.1 + d / 2), h - z / 2) if hor else (cx + s * (.1 + d / 2), cy, h - z / 2), (L, d, z) if hor else (d, L, z), PAN, .01, 1))


WN = 'window'
# hall shell (outer south wall with tall windows and the front door)
W(-5, 0, 5, 0, HH, [(1.0, 2.5, .75, 4.7, WN), (2.95, 3.75, .75, 4.7, WN), (6.25, 7.05, .75, 4.7, WN), (7.5, 9.0, .75, 4.7, WN), (4.1, 5.9, 3.0, 4.7, WN)], wr=False)
W(-5, 10.1, -5, 0, HH, [(1.1, 2.5, 0, 2.75, 'door'), (6.1, 7.7, 0, 2.75, 'door')])  # west (direction north to south: left side is east/hall)
W(5, 0, 5, 10.1, HH, [(2.2, 3.8, 0, 2.75, 'door'), (7.7, 9.1, 0, 2.75, 'door')])
W(-5, 10.1, 5, 10.1, HH, [])
# west wing
W(-13, 0, -5, 0, H, [(1.0, 2.5, .6, 3.0, WN), (3.25, 4.75, .6, 3.0, WN), (5.5, 7.0, .6, 3.0, WN)], wr=False, wh=.58)
W(-13, 14.1, -13, 0, H, [(1.6, 3.0, .6, 3.0, WN), (4.6, 6.0, .6, 3.0, WN), (9.5, 11.0, .6, 3.0, WN)], wr=False, wh=.58)
W(-13, 6.1, -5, 6.1, H, [(5.7, 7.1, 0, 2.5, 'door')])
W(-13, 14.1, -5, 14.1, H, [], wl=False)
W(-5, 15.1, -5, 10.1, H, [(2.6, 3.9, 0, 2.5, 'door')])
# study
W(-5, 15.1, 5, 15.1, H, [(1.2, 2.6, .6, 3.0, WN), (7.4, 8.8, .6, 3.0, WN)], wl=False, wh=.58)
W(5, 10.1, 5, 15.1, H, [(1.0, 2.3, 0, 2.5, 'door')])
# window corridor
W(5, 0, 8, 0, H, [(.8, 2.2, .45, 3.1, WN)], wr=False, wh=.44)
W(8, 0, 8, 14.1, H, [(1.0 + i * 2.6, 2.7 + i * 2.6, .45, 3.1, WN) for i in range(5)], wl=True, wr=False, wh=.44)
W(5, 14.1, 8, 14.1, H, [(.75, 2.25, 0, 2.5, 'door')])


def window(a0, a1, z0, z1, at, axis, nx, nz, sill=.2, rec=True):
    def B(n, a, z, la, lz, d, m, off=0.):
        return box(n, (a, at + off, z) if axis == 'x' else (at + off, a, z), (la, d, lz) if axis == 'x' else (d, la, lz), m, .004, 1)
    for zz in (z0 + .03, z1 - .03): box_uv(B('wf', (a0 + a1) / 2, zz, a1 - a0, .06, .09, PAN))
    for aa in (a0 + .03, a1 - .03): box_uv(B('wf', aa, (z0 + z1) / 2, .06, z1 - z0, .09, PAN))
    for i in range(1, nx): B('mul', a0 + (a1 - a0) * i / nx, (z0 + z1) / 2, .028, z1 - z0, .035, LEAD)
    for i in range(1, nz): B('mul', (a0 + a1) / 2, z0 + (z1 - z0) * i / nz, a1 - a0, .028, .035, LEAD)
    g = B('glass', (a0 + a1) / 2, (z0 + z1) / 2, a1 - a0, z1 - z0, .008, GLASS); g.modifiers.clear(); dynamic(g, 'glass')
    if sill: box_uv(B('sill', (a0 + a1) / 2, z0 - .02, a1 - a0 + .12, .05, .34, PAN))
    LAYOUT['windows'].append(dict(axis=axis, a0=a0, a1=a1, y0=z0, y1=z1, at=at))


for a, b in ((-4, -2.5), (-2.05, -1.25), (1.25, 2.05), (2.5, 4)): window(a, b, .75, 4.7, 0, 'x', 2 if b - a < 1 else 3, 6)
window(-.9, .9, 3.0, 4.7, 0, 'x', 4, 2, 0)
for a in (-12, -9.75, -7.5): window(a, a + 1.5, .6, 3.0, 0, 'x', 3, 4)
for a in (11.1, 8.1, 3.1): window(a, a + 1.4 if a != 3.1 else a + 1.5, .6, 3.0, -13, 'y', 3, 4)
for a in (-3.8, 2.4): window(a, a + 1.4, .6, 3.0, 15.1, 'x', 3, 4)
window(5.8, 7.2, .45, 3.1, 0, 'x', 3, 5)
for i in range(5): window(1.0 + i * 2.6, 2.7 + i * 2.6, .45, 3.1, 8, 'y', 3, 5)

# tattered curtains
def drape(x, y, w, h, axis, m=VELC, folds=5, torn=.25, seed=0):
    r = random.Random(seed); n, k = folds * 7, 9; cut = [r.uniform(0, torn) for _ in range(n + 1)]; v, f = [], []
    for j in range(k + 1):
        t = j / k
        for i in range(n + 1):
            u = i / n; a = .05 * (.5 + .5 * t) * math.sin(u * folds * 2 * math.pi) + .012 * math.sin(u * 31 + t * 4); z = h * (1 - t * (1 - cut[i])) + .02; q = (u - .5) * w * (1 - .12 * math.sin(t * math.pi))
            v.append((x + q, y + a, z) if axis == 'x' else (x + a, y + q, z))
    for j in range(k):
        for i in range(n): a = j * (n + 1) + i; f.append((a, a + n + 1, a + n + 2, a + 1))
    o = obj('drape', v, f, m, smooth=True); bpy.context.view_layer.update(); box_uv(o); PROPS.append(o)


for i, x in enumerate((-4.25, -1.12, 1.12, 4.25)): drape(x, .23, .42, 4.95, 'x', seed=i)
for i in range(6): drape(7.77, .78 + i * 2.58 if i else .72, .34, 3.25, 'y', seed=20 + i, folds=4)
for i, y in enumerate((11.0, 12.6, 8.0, 9.6, 3.0, 4.7)): drape(-12.77, y, .3, 3.1, 'y', seed=40 + i, folds=4)
for i, x in enumerate((-12.15, -10.3, -9.9, -8.1, -7.65, -5.8)): drape(x, .23, .28, 3.1, 'x', seed=50 + i, folds=4)

# ------------------------------------------------ front door (double, closed)
for s in (-1, 1):
    box_uv(box('fd', (s * .445, .06, 1.35), (.88, .09, 2.70), MAH, .008, 2))
    for z0, z1 in ((.22, .95), (1.12, 2.5)):
        box_uv(box('fdp', (s * .445, .112, (z0 + z1) / 2), (.60, .02, z1 - z0), MAH, .014, 2)); box_uv(box('fdq', (s * .445, .124, (z0 + z1) / 2), (.46, .016, z1 - z0 - .14), MAH, .010, 1))
    cyl('fdk', (s * .09, .15, 1.05), .034, .05, BRASS, 18, rot=(math.pi / 2, 0, 0), bevel=.008); lathe('knock', (s * .445, .135, 1.72), [(.07, 0), (.085, .012), (.07, .024)], BRASS, 24, rot=(math.pi / 2, 0, 0))
casing(0, .05, 1.84, 2.78, 'x', .2)

# ------------------------------------------------ columns and gallery
def column(x, y, h, r=.17):
    box_uv(box('cb', (x, y, .06), (r * 2.9, r * 2.9, .12), MARB, .012, 2))
    lathe('col', (x, y, 0), [(r * 1.35, .12), (r * 1.42, .16), (r * 1.3, .21), (r * 1.12, .235), (r * 1.2, .27), (r * 1.02, .31), (r, .36), (r * .98, h * .5), (r * .86, h - .34), (r * .95, h - .31), (r * .88, h - .28), (r * 1.25, h - .15), (r * 1.3, h - .12)], MARB, 36)
    box_uv(box('ct', (x, y, h - .06), (r * 2.9, r * 2.9, .12), MARB, .01, 1)); collider(x, y, r * 2.7, r * 2.7, h, tag='column')


GZ = 3.55
for s in (-1, 1):
    for y in (1.55, 5.0): column(s * 3.78, y, GZ - .2)
    box_uv(box('gal', (s * 4.38, 5.0, GZ - .10), (1.24, 10, .20), PAN, .01, 1)); box_uv(box('galf', (s * 3.74, 5.0, GZ - .11), (.06, 9.9, .30), MAH, .015, 2))
    box_uv(box('grail', (s * 3.78, 4.1, GZ + .86), (.09, 8.0, .07), MAH, .02, 2))
    for i in range(40): lathe('bal', (s * 3.78, .2 + i * .2, GZ), [(.020, 0), (.032, .10), (.016, .20), (.034, .42), (.015, .66), (.024, .83)], MAH, 7)

# ------------------------------------------------ grand staircase
SW, N1, R1, T1, SY0 = 1.55, 13, .168, .30, 5.55
for i in range(N1):
    y = SY0 + i * T1; fl = .45 * max(0, 1 - i / 3) ** 1.5; w = SW + fl
    box_uv(box('step', (0, y + (10 - y) / 2, i * R1 + R1 / 2), (w * 2, 10 - y, R1), PAN)); box_uv(box('tread', (0, y + T1 / 2 - .02, (i + 1) * R1 - .012), (w * 2 + .05, T1 + .05, .030), MAH, .012, 2))
    o = box('runner', (0, y + T1 / 2 - .018, (i + 1) * R1 + .006), (1.7, T1 + .035, .008), VEL, .003, 1); box_uv(o)
    box_uv(box('runr', (0, y - .002 - .022, i * R1 + R1 / 2), (1.7, .006, R1), VEL)); cyl('rod', (0, y + .012 - .03, i * R1 + .022), .006, 1.8, BRASS, 8, rot=(0, math.pi / 2, 0))
LZ = N1 * R1
for s in (-1, 1):  # raking balustrade
    a, b = Vector((s * (SW + .02), SY0 + .35, R1 * 1.5 + .9)), Vector((s * (SW + .02), SY0 + N1 * T1, LZ + .92)); tube('rail', [a, b], .038, MAH, n=2)
    for i in range(N1 * 2 - 2):
        y = SY0 + .42 + i * T1 / 2; z = (min(N1 - 1, int((y - SY0) / T1)) + 1) * R1
        lathe('bal', (s * (SW + .02), y, z), [(.018, 0), (.030, .10), (.015, .20), (.032, .40), (.014, .64), (.022, .84)], MAH, 7)
    lathe('newel', (s * (SW + .34), SY0 - .02, 0), [(.11, 0), (.11, .16), (.075, .20), (.085, .55), (.06, .62), (.085, .9), (.10, 1.02), (.06, 1.06), (.05, 1.10)], MAH, 20); box_uv(box('newb', (s * (SW + .34), SY0 - .02, .10), (.26, .26, .2), MAH, .015, 2))
    g_ = lathe('orb', (s * (SW + .34), SY0 - .02, 1.10), [(.02, 0), (.09, .06), (.115, .14), (.10, .22), (.05, .28), (.001, .29)], FLAME, 20); dynamic(g_, 'lampglow_orb')
    lamp(s * (SW + .34), SY0 - .25, 1.36, (1, .58, .28), 22, .10, flicker=.2)
    collider(s * (SW + .34), SY0, .3, .3, 1.3, tag='newel')
    for i in range(9):  # upper flights to the gallery
        x = s * (SW + i * .26 + .13); box_uv(box('ustep', (x, 9.45, LZ + (i + 1) * .149 - .075), (.27, 1.1, .15), PAN)); box_uv(box('utr', (x, 9.44, LZ + (i + 1) * .149), (.31, 1.14, .03), MAH, .01, 1))
        lathe('bal', (x, 8.92, LZ + (i + 1) * .149), [(.018, 0), (.030, .10), (.015, .20), (.032, .40), (.014, .64), (.022, .84)], MAH, 7)
    tube('rail', [(s * SW, 8.92, LZ + .95), (s * (SW + 2.34), 8.92, LZ + 1.34 + .9)], .034, MAH, n=2)
collider(0, 7.85, SW * 2 + .1, 4.6, 2.2, tag='stairs'); collider(0, SY0 + .25, SW * 2 + .8, .55, .3, tag='stairs')
frame_pic(0, 9.97, 4.25, 1.75, 2.15, PT[0], GILT, '-y', t=.10, bw=.14)
for s in (-1, 1): box_uv(box('spand', (s * (SW + 1.15), 9.98, 1.1), (2.3, .04, 2.2), PAN))

# ------------------------------------------------ hall furnishing
o = box('rug', (0, 3.05, .007), (3.3, 3.9, .014), RUG, .005, 1); fit_uv(o, '+z')
prop('vintage_grandfather_clock_01', (4.66, 5.95, 0), -90, tris=4550); point('clock', 4.5, 5.95)
prop('ClassicConsole_01', (-4.66, 5.35, 0), 90, tris=2940); prop('ornate_mirror_01', (-4.88, 5.35, 1.65), 90, tris=3150, scale=.9, ground=False)
prop('brass_candleholders', (-4.62, 5.0, .80), 20, tris=2450); prop('antique_ceramic_vase_01', (-4.62, 5.75, .80), 0, tris=1260, scale=.9)
prop('marble_bust_01', (2.55, 9.55, 1.05), 180 + 0, tris=2450, scale=1.0); box_uv(box('ped', (2.55, 9.55, .52), (.42, .42, 1.04), MARB, .02, 2)); collider(2.55, 9.55, .44, .44, 1.5, tag='bust')
prop('horse_statue_01', (-2.55, 9.5, 1.05), 0, tris=2240, scale=1.3); box_uv(box('ped', (-2.55, 9.55, .52), (.46, .42, 1.04), MARB, .02, 2)); collider(-2.55, 9.55, .46, .44, 1.5, tag='bust')
prop('GreenChair_01', (-4.35, .75, 0), 145, tris=2940); prop('vintage_suitcase', (4.3, .62, 0), 200, tris=1819, scale=1.0)
ch = prop('Chandelier_03', (0, 3.4, 3.55), 15, tris=9800, scale=1.55); cyl('chain', (0, 3.4, 5.6), .014, 1.9, BRASS, 8)


def flame(x, y, z, s=1.):
    o = lathe('fl', (x, y, z), [(.0003, 0), (.0062, .008), (.0078, .018), (.0050, .034), (.0003, .052)], FLAME, 8); o.scale = (s, s, s); dynamic(o, 'lampglow_flame'); return o


def candle(x, y, z, h=.16, r=.011, lit=True):
    cyl('cdl', (x, y, z + h / 2), r, h, WAX, 10, r2=r * .9)
    if lit: flame(x, y, z + h + .002)


lamp(0, 3.4, 4.0, (1, .60, .30), 260, .35, flicker=.12)


def sconce(x, y, z, face, power=26):
    s = 1 if face[0] == '+' else -1; hor = face[1] == 'x'; P = lambda d, l: (x + s * d, y + l) if hor else (x + l, y + s * d)
    lathe('scp', (*P(.0, 0), z), [(.0005, 0), (.05, .004), (.065, .012), (.03, .022), (.0005, .024)], BRASS, 18, rot=(0, s * math.pi / 2, 0) if hor else (-s * math.pi / 2, 0, 0))
    for l in (-.09, .09):
        tube('sca', [(*P(.02, 0), z), (*P(.09, l * .6), z - .05), (*P(.13, l), z - .03), (*P(.13, l), z + .02)], .006, BRASS, n=2); lathe('scc', (*P(.13, l), z + .015), [(.0005, 0), (.022, .004), (.030, .014), (.018, .012), (.0005, .012)], BRASS, 14); candle(*P(.13, l), z + .026, random.uniform(.07, .13))
    lamp(*P(.16, 0), z + .17, (1, .55, .26), power, .05, flicker=.25)


for a in ((-4.88, 2.9, 1.9, '+x'), (4.88, 4.7, 1.9, '-x'), (4.88, 1.2, 1.9, '-x'), (-4.88, 6.4, 1.9, '+x')): sconce(*a)
for a in ((-3.4, 9.98, 2.0, '-y'), (3.4, 9.98, 2.0, '-y')): sconce(*a, 14)
frame_pic(-4.88, 1.15, 2.1, .95, 1.2, PT[1], GILT, '+x', t=.07, bw=.10); frame_pic(4.88, 6.75, 2.05, .95, 1.2, PT[2], GILT, '-x', t=.07, bw=.10)

# ------------------------------------------------ window corridor
o = box('rug', (6.5, 6.9, .007), (1.25, 11.4, .014), VEL, .005, 1)
for y, k in ((1.1, 3), (5.75, 4), (12.9, 0)):
    frame_pic(5.12, y, 1.95, 1.15 if k > 2 else .85, .80 if k > 2 else 1.08, PT[k], GILT, '+x', t=.06, bw=.09)
for y in (4.9, 7.1, 10.4, 13.4): sconce(5.12, y, 1.9, '+x', 13)
prop('GothicCommode_01', (5.42, 6.15, 0), 90, tris=3639); prop('vintage_oil_lamp', (5.42, 6.35, .93), 0, tris=1540)
prop('gothic_statue', (7.45, 13.5, 0), 200, tris=2940, scale=1.0) 
prop('planter_pot_clay', (7.6, .55, 0), 0, tris=1050, scale=1.0)

# ------------------------------------------------ dining room
TX, TY = -9.0, 2.9
box_uv(box('dt', (TX, TY, .745), (3.7, 1.12, .05), MAH, .012, 3)); box_uv(box('dta', (TX, TY, .67), (3.4, .9, .10), MAH, .006, 1))
for a in (-1, 1):
    for b in (-1, 1): lathe('dtl', (TX + a * 1.6, TY + b * .42, 0), [(.035, 0), (.05, .04), (.03, .09), (.055, .30), (.035, .40), (.06, .55), (.06, .66)], MAH, 14); collider(TX + a * 1.6, TY + b * .42, .12, .12, .7, tag='tableleg')
o = box('runner', (TX, TY, .774), (3.9, .42, .005), VEL, .001, 1); box_uv(o)
def gchair(x, y, rot, tipped=False):
    o = prop('WoodenChair_01', (x, y, .02 if not tipped else .25), rot, tris=1680, tilt=(0, 0) if not tipped else (88, 0), collide=(.44, .46) if not tipped else (.5, .9)); return o
for i, x in enumerate((-10.3, -9.45, -8.5, -7.65)):
    gchair(x, TY + 1.0, random.uniform(-12, 12)) if i != 2 else gchair(x + .1, TY + 1.55, 35, True)
    if i != 1: gchair(x, TY - 1.0, 180 + random.uniform(-14, 14))
for x in (-9.9, -8.2): prop('brass_candleholders', (x, TY, .775), 40, tris=2450)
lamp(-9.9, TY, 1.25, (1, .56, .27), 24, .08, flicker=.25); lamp(-8.2, TY, 1.25, (1, .56, .27), 24, .08, flicker=.25)
for x, y in ((-9.9, TY), (-8.2, TY)):
    for dx, dy in ((-.13, .03), (.0, -.02), (.12, .04)): candle(x + dx, y + dy + .16, .776, random.uniform(.10, .2))
prop('brass_goblets', (-9.05, TY - .2, .775), 0, tris=1819)
prop('GothicCabinet_01', (-12.55, 1.1, 0), 90, tris=4550)


def fireplace(x, y, face, glow=34):
    s = 1 if face[0] == '+' else -1  # only used on y-facing walls
    for a in (-1, 1): box_uv(box('fp', (x + a * .78, y + s * .17, .60), (.28, .34, 1.20), MARB, .015, 2)); box_uv(box('fpb', (x + a * .78, y + s * .19, .09), (.34, .40, .18), MARB, .012, 2))
    box_uv(box('fpl', (x, y + s * .17, 1.06), (1.30, .30, .28), MARB, .012, 2)); box_uv(box('mant', (x, y + s * .22, 1.245), (2.10, .48, .07), MARB, .02, 3)); box('fb', (x, y + s * .03, .47), (1.28, .05, .92), SOOT)
    box_uv(box('hearth', (x, y + s * .45, .012), (1.9, .62, .024), STN, .004, 1)); box_uv(box('breast', (x, y + s * .07, 2.48), (1.9, .14, 2.4), PAN, .01, 1))
    for i, (dx, r) in enumerate(((-.18, .4), (.12, -.3), (.0, .1))): cyl('log', (x + dx, y + s * .2, .09 + i * .05), .048, .52, mat('char', (.03, .02, .015), .95), 10, rot=(0, math.pi / 2, r))
    for i in range(7): o = box('emb', (x + random.uniform(-.28, .28), y + s * random.uniform(.12, .28), .045 + random.uniform(0, .05)), (.06, .05, .035), EMB, .01, 1, rot=(random.random(), random.random(), random.random())); dynamic(o, 'lampglow_ember')
    lamp(x, y + s * .30, .28, (1, .36, .10), glow, .14, flicker=.45); collider(x, y + s * .2, 1.96, .42, 2, tag='fireplace')


fireplace(-10.2, 6.0, '-y'); prop('mantel_clock_01', (-10.2, 5.78, 1.28), 0, tris=1750, scale=.9); prop('brass_vase_01', (-10.95, 5.8, 1.28), 0, tris=1050, scale=.8); frame_pic(-10.2, 5.85, 2.35, 1.5, 1.0, PT[3], GILT, '-y', t=.07, bw=.10)


def dustsheet(x, y, w, d, h, seed=0, back=0.):
    r = random.Random(seed); n = 22; v, f = [], []
    for i in range(n + 1):
        for j in range(n + 1):
            u, t = (i / n - .5) * 2, (j / n - .5) * 2; e = max(abs(u), abs(t)); hh = h + back * max(0, min(1, (t - .15) * 4)); k = max(0, (e - .66) / .34); z = hh * (1 - k ** .7) + .01 + .02 * math.sin(u * 7 + seed) * math.sin(t * 6); an = math.atan2(t, u); fl = 1 + .09 * k * math.sin(an * 17 + seed) + .05 * k * math.sin(an * 31)
            v.append((x + u * w / 2 * fl, y + t * d / 2 * fl, max(.008, z)))
    for i in range(n):
        for j in range(n): a = i * (n + 1) + j; f.append((a, a + n + 1, a + n + 2, a + 1))
    o = obj('sheet', v, f, SHT, smooth=True); bpy.context.view_layer.update(); box_uv(o); PROPS.append(o); collider(x, y, w * .95, d * .95, h, tag='sheet'); return o


dustsheet(-6.1, 1.1, 1.3, 1.1, .55, 1, .45); dustsheet(-12.0, 4.9, 1.1, 1.0, .8, 5)
for a in ((-5.12, 4.9, 1.9, '-x'), (-12.0, 5.98, 1.9, '-y')): sconce(*a, 28)

# ------------------------------------------------ library
def shelves(x, y, w, axis, face, h=2.95, d=.36):
    """Tall bookcase; face is the direction (+1/-1) the books look along the other axis."""
    def B(a, o, z, la, lo, lz, m, n='bc'):
        c = (x + a, y + o, z) if axis == 'x' else (x + o, y + a, z); s = (la, lo, lz) if axis == 'x' else (lo, la, lz); return box(n, c, s, m)
    n = max(1, round(w / .95)); cw = w / n
    for i in range(n + 1): q = B(-w / 2 + i * cw, 0, h / 2, .05, d, h, PAN); box_uv(q)
    box_uv(B(0, -face * (d / 2 - .01), h / 2, w, .02, h, PAN)); box_uv(B(0, face * .02, h + .05, w + .12, d + .10, .12, PAN)); box_uv(B(0, face * .01, .07, w + .04, d + .03, .14, PAN))
    zs = [.16 + i * .40 for i in range(7)]
    for z in zs: box_uv(B(0, 0, z - .012, w, d - .02, .025, PAN))
    for z in zs[:-1] + [zs[-1]]:
        for i in range(n):
            if random.random() < .10: continue
            bw = (cw - .07) * (1 if random.random() < .72 else random.uniform(.4, .8)); bh = random.uniform(.26, .33); q = B(-w / 2 + i * cw + .035 + bw / 2, face * random.uniform(.0, .05), z + bh / 2, bw, d * .6, bh, OLD, 'books'); fit_uv(q, ('+' if face > 0 else '-') + ('y' if axis == 'x' else 'x')); uv = q.data.uv_layers['UVMap'].data; o0 = random.random() * .6
            for u in uv: u.uv = (o0 + u.uv[0] * bw * .46, u.uv[1])
    collider(x if axis == 'x' else x, y, w if axis == 'x' else d, d if axis == 'x' else w, h, tag='shelves')


shelves(-9.0, 13.80, 7.6, 'x', -1)
shelves(-10.9, 6.42, 3.3, 'x', 1)
o = box('rug', (-9.0, 10.3, .007), (3.4, 4.3, .014), RUG, .005, 1); fit_uv(o, '+z')
prop('WoodenTable_01', (-9.0, 10.9, 0), 90, tris=2520, scale=1.0)
prop('ArmChair_01', (-10.9, 9.1, 0), 125, tris=3919); prop('Rockingchair_01', (-7.0, 12.1, 0), -35, tris=2940); prop('book_encyclopedia_set_01', (-9.2, 10.95, .80), 30, tris=1260, scale=1.0); prop('vintage_oil_lamp', (-8.7, 10.7, .80), 0, tris=1540)
lamp(-8.7, 10.7, 1.18, (1, .58, .28), 95, .06, flicker=.15)
for a in ((-5.12, 10.4, 1.9, '-x'), (-12.88, 7.1, 1.9, '+x'), (-12.88, 12.0, 1.9, '+x')): sconce(*a, 30)
prop('gothic_coffee_table', (-11.7, 10.2, 0), 90, tris=2100, scale=.8)
# ------------------------------------------------ study
fireplace(0, 10.2, '+y', 40); frame_pic(0, 10.35, 2.3, 1.1, 1.35, PT[1], GILT, '+y', t=.07, bw=.11); prop('brass_vase_02', (.7, 10.45, 1.28), 0, tris=979, scale=.8); prop('lion_head', (-.72, 10.46, 1.28), 180, tris=1540, scale=.7)
o = box('rug', (0, 12.8, .007), (3.1, 2.6, .014), RUG, .005, 1); fit_uv(o, '+z')
prop('Sofa_01', (0, 14.2, 0), 0, tris=4550)
shelves(-4.0 + .0, 10.42, 1.5, 'x', 1); prop('vintage_cabinet_01', (3.55, 10.55, 0), 180, tris=2940)
for a in ((-4.88, 13.9, 1.9, '+x'), (4.88, 13.6, 1.9, '-x')): sconce(*a, 16)

# ------------------------------------------------ conservatory
CX0, CX1, CY0, CY1, CH = 5, 12, 14.1, 20.1, 3.1
def gl(c, s): o = box('glass', c, s, GLASS); dynamic(o, 'glass')
for (x0, y0, x1, y1) in ((5, 20.1, 12, 20.1), (12, 14.1, 12, 20.1), (5, 15.1, 5, 20.1)):
    L = math.hypot(x1 - x0, y1 - y0); hor = abs(x1 - x0) > .5; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    box_uv(box('dwarf', (cx, cy, .24), (L, .24, .48) if hor else (.24, L, .48), STN, .012, 1)); collider(cx, cy, L if hor else .24, .24 if hor else L, CH, tag='wall'); gl((cx, cy, (CH + .48) / 2), (L, .008, CH - .48) if hor else (.008, L, CH - .48))
    n = round(L / .78)
    for i in range(n + 1): t = i / n; box('im', (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, (CH + .48) / 2), (.045, .07, CH - .48) if hor else (.07, .045, CH - .48), IRON, .004, 1)
    for z in (1.4, 2.35, CH): box('im', (cx, cy, z), (L, .06, .05) if hor else (.06, L, .05), IRON, .004, 1)
wall(8, 14.1, 12, 14.1, .2, CH + 1.4, STN, []); box('im', (8.5, 17.1, CH + 1.25), (7.0, .08, .08), IRON)
for i in range(10):
    x = 5 + 7 * i / 9
    for s in (-1, 1): box('raf', (x, 17.1 + s * 1.5, CH + .62), (.05, 3.27, .07), IRON, 0, rot=(-s * math.atan2(1.25, 3.0), 0, 0))
for s in (-1, 1): o = box('glass', (8.5, 17.1 + s * 1.5, CH + .64), (7, 3.25, .008), GLASS, rot=(-s * math.atan2(1.25, 3.0), 0, 0)); dynamic(o, 'glass')
for x, y, n, s, r in ((6.0, 19.2, 'shrub_04', 1.0, 0), (11.2, 19.3, 'pachira_aquatica_01', 1.25, 40), (11.3, 15.2, 'fern_02', 1.1, 10), (8.6, 19.4, 'fern_02', 1.3, 80), (11.3, 17.2, 'shrub_04', .8, 120)):
    prop('planter_pot_clay', (x, y, 0), r, tris=840, scale=1.1); prop(n, (x, y, .34), r, tris=4550, scale=s, collide=False)
prop('dry_branches_medium_01', (5.75, 16.3, 0), 30, tris=2100, scale=1.0, collide=False)
prop('gothic_statue', (8.6, 17.1, .42), 0, tris=3639, scale=1.0); lathe('basin', (8.6, 17.1, 0), [(.55, 0), (.55, .34), (.62, .36), (.62, .42), (.50, .42), (.48, .36), (.001, .35)], STN, 40); collider(8.6, 17.1, 1.1, 1.1, 1.2, tag='fountain')
lamp(10.2, 18.4, 1.6, (1, .58, .28), 20, .08, flicker=.2); o = prop('lantern_chandelier_01', (10.2, 18.4, 1.5), 0, tris=2450, scale=.8); cyl('chain', (10.2, 18.4, 2.9), .006, 1.9, IRON, 6)

# ------------------------------------------------ layout data
room('hall', -4.9, .1, 4.9, 10, 'Entrance hall'); room('dining', -12.9, .1, -5.1, 6, 'Dining room'); room('library', -12.9, 6.2, -5.1, 14, 'Library'); room('corridor', 5.1, .1, 7.9, 14, 'Window corridor'); room('study', -4.9, 10.2, 4.9, 15, 'Study'); room('conservatory', 5.1, 14.2, 11.9, 20, 'Conservatory')
P = point
P('start', 0, 1.15, 180); P('door', 0, .7, 0); P('hallMid', 0, 3.5, 0); P('finale', 0, 4.35, 0); P('reflect', 0, 3.5); P('noise', -3.3, 6.4, 20); P('stairFoot', 1.3, 4.75, 20); P('rugHall', -1.2, 3.2, 30); P('hearth', -9.6, 5.15, 0)
P('lairA', -11.2, 12.4, 120); P('lairB', 2.6, 12.9, -60); P('lairC', 10.0, 16.0, -120); P('hideDining', -11.7, 3.6, 70); P('hideCorridor', 6.6, 12.4, 0); P('hideHall', 3.6, 8.5, 0); P('corridorS', 6.5, 2.2, 0); P('corridorN', 6.5, 9.4, 180); P('corridorWin', 7.0, 6.4, -70)
LAYOUT['bounds'] = dict(x0=-13, x1=12, z0=-20, z1=0); LAYOUT['height'] = HH; LAYOUT['points']['livingCenter'] = LAYOUT['points']['hallMid']
SL = bpy.data.lights.new('sun', 'SUN'); SL.energy = 5; SL.angle = .03; so = bpy.data.objects.new('sun', SL); so['group'] = 1; bpy.context.scene.collection.objects.link(so)
so.rotation_euler = Vector((.62, -.75, .34)).to_track_quat('Z', 'Y').to_euler()
bake_all(OUT, RES, [(3.0, None, False, .55), (0, 1, True, .55), (0, 2, False, .55)], samples=Q * 4, vsamples=Q * 3, probe_rect=(-13, 0, 12, 20), probe_res=192)
export(OUT)
