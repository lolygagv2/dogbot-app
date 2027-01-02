"""WIM-Z, modelled from the product photography at 42 x 30 x 28 cm.
Blender space: Z up, robot faces -Y (glTF +Z). Exports nodes:
body, belt, pan > tilt (> lens_eye empty), treat_slot empty.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from bl import *

reset()
W = mat('shell_white', (.86, .85, .83), .22, coat=1)
B = mat('satin_black', (.018, .018, .019), .42)
BG = mat('gloss_black', (.008, .008, .009), .12, coat=1)
GO = mat('gold', (.62, .43, .17), .30, 1)
RU = mat('rubber', (.022, .022, .022), .82)
LED = mat('led_ring', (.9, .95, 1), .3, emit=(1, 1, 1))
LAMP = mat('front_lamp', (1, .92, .75), .3, emit=(1, .9, .7))
LENS = mat('lens', (.01, .012, .02), .03, .3, coat=1)
DK = mat('cavity', (.006, .006, .006), .8)
SEAM = mat('seam', (.10, .10, .10), .6)

N = 72


def sup(a, b, n, z, k=N):
    out = []
    for i in range(k):
        t = 2 * math.pi * i / k
        c, s = math.cos(t), math.sin(t)
        r = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
        out.append((a * r * c, b * r * s, z))
    return out


def loft(name, levels, material, cap0=False, cap1=False, parent=None):
    v, f = [], []
    for L in levels:
        v += sup(*L)
    for k in range(len(levels) - 1):
        for i in range(N):
            j = (i + 1) % N
            f.append((k * N + i, k * N + j, (k + 1) * N + j, (k + 1) * N + i))
    if cap0:
        f.append(tuple(reversed(range(N))))
    if cap1:
        f.append(tuple((len(levels) - 1) * N + i for i in range(N)))
    o = obj(name, v, f, material, parent)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


SEAM_Z = .100
prof = [(.0885, .1500, 2.9, .080), (.0960, .1590, 2.9, .0985), (.0985, .1615, 3.0, .112), (.0995, .1620, 3.0, .128), (.0980, .1600, 3.0, .148), (.0945, .1555, 3.0, .168), (.0900, .1500, 3.0, .184)]


def shell_at(z):
    """half-width, half-length at height z"""
    for p, q in zip(prof, prof[1:]):
        if p[3] <= z <= q[3]:
            t = (z - p[3]) / (q[3] - p[3])
            return p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t
    return prof[-1][:2]


white = loft('white', [(.0958, .1588, 2.9, SEAM_Z), (.0970, .1600, 2.95, .1015)] + prof[2:] + [(.0893, .1492, 3.0, .1862)], W)
black = loft('blackbase', [(.060, .112, 2.6, .0325), (.078, .134, 2.7, .0365), (.0850, .1440, 2.8, .050), (.0900, .1520, 2.85, .074), (.0945, .1575, 2.9, .0935), (.0952, .1583, 2.9, .0990), (.090, .150, 2.9, .0992)], B, cap0=True)
ring = loft('ledring', [(.0890, .1490, 3, .1860), (.0898, .1498, 3, .1868), (.0896, .1496, 3, .1892), (.0886, .1486, 3, .1900)], LED)
cap_ = loft('whitecap', [(.0888, .1488, 3, .1898), (.0870, .1465, 3, .1960), (.0838, .1430, 3, .2005), (.0800, .1390, 3, .2025)], W)
deck = loft('deck', [(.0815, .1405, 3, .2015), (.0800, .1390, 3, .2045), (.0765, .1350, 3, .2062), (.0500, .1000, 2.6, .2078), (.0100, .0200, 2, .2080)], B, cap1=True)

# treat bay cut through both shells
cut = box('cut', (0, -.158, .1005), (.066, .070, .036), bevel=.0075, seg=4)
cut = to_mesh(cut)
for o in (white, black):
    m = o.modifiers.new('c', 'BOOLEAN')
    m.object, m.operation, m.solver = cut, 'DIFFERENCE', 'EXACT'
white, black = to_mesh(white), to_mesh(black)
bpy.data.objects.remove(cut)
bay = box('bay', (0, -.1290, .1005), (.0655, .0105, .0355), DK, .002)
for s in (-1, 1):
    box('bayw', (s * .0325, -.143, .1005), (.0016, .036, .035), DK)
box('bayroof', (0, -.143, .1178), (.066, .036, .0016), DK)
tray = box('tray', (0, -.1585, .0845), (.060, .052, .0055), B, .0024, 3)
box('traylip', (0, -.1838, .0868), (.060, .0032, .0080), B, .0014, 3)
box('trayline', (0, -.1856, .0850), (.030, .0010, .0012), GO)
rim = [(x * .0335, 0, z * .0185) for x, z in []]


def rrect(w, h, r, k=6):
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(k + 1):
            a = math.radians(a0 + 90 * i / k)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def front_y(x, z):
    a, b = shell_at(max(z, .080))
    return -b * (max(0, 1 - (abs(x) / a) ** 3)) ** (1 / 3)


tube('bayrim', [(x, front_y(x, .1005 + z) - .0004, .1005 + z) for x, z in rrect(.0675, .0375, .0085)], .0016, B, True)
# front light bar
box('lamp', (0, -.1478, .0605), (.046, .0055, .0042), LAMP, .0020, 3)
# panel seams on the nose
for s in (-1, 1):
    tube('seam', [(s * (.0455 - .004 * (i / 9)), front_y(.0455, .102 + .082 * i / 9) + .0002, .102 + .082 * i / 9) for i in range(10)], .00045, SEAM, n=1)

# paw mark
for dx, dz, rx, rz in ((0, 0, .0062, .0052), (-.0075, .0068, .0023, .0031), (-.0027, .0098, .0024, .0034), (.0027, .0098, .0024, .0034), (.0075, .0068, .0023, .0031)):
    o = cyl('paw', (dx, front_y(dx, .139 + dz) - .0002, .139 + dz), 1, .0012, GO, 18, rot=(math.pi / 2, 0, 0))
    o.scale = (rx, rz, 1)

# speakers on the front corners
for s in (-1, 1):
    a, b = shell_at(.122)
    t = math.radians(-52)
    c, sn = math.cos(t), math.sin(t)
    r = (abs(c) ** 3 + abs(sn) ** 3) ** (-1 / 3)
    p = Vector((s * a * r * c, b * r * sn, .122))
    nrm = Vector((s * (abs(c) * r) ** 2 / a, -(abs(sn) * r) ** 2 / b, .04)).normalized()
    q = nrm.to_track_quat('Z', 'Y')
    e = bpy.data.objects.new('spk', None)
    bpy.context.scene.collection.objects.link(e)
    e.location, e.rotation_euler = p - nrm * .0060, q.to_euler()
    lathe('spkrim', (0, 0, 0), [(.0262, -.006), (.0268, .0030), (.0262, .0046), (.0240, .0050), (.0232, .0038)], GO, 40, e)
    lathe('spkmesh', (0, 0, 0), [(.0234, .0036), (.0150, .0046), (.0050, .0050), (.0002, .0050)], GO, 40, e)
    for ring_i, (rr, n) in enumerate(((.0050, 8), (.0085, 14), (.0120, 20), (.0155, 26), (.0190, 32))):
        for i in range(n):
            a2 = 2 * math.pi * (i + .5 * (ring_i % 2)) / n
            cyl('hole', (rr * math.cos(a2), rr * math.sin(a2), .00515 - rr * .05), .00105, .0006, DK, 6, parent=e)

# side hatches and rear hatch (drawn as seams following the shell)
def side_x(y, z):
    a, b = shell_at(z)
    return a * (max(0, 1 - (abs(y) / b) ** 3)) ** (1 / 3)


for s in (-1, 1):
    tube('hatch', [(s * (side_x(.030 + y, .146 + z) + .0006), .030 + y, .146 + z) for y, z in rrect(.118, .066, .012, 8)], .0010, B, True, n=2)
    box('latch', (s * (side_x(-.029, .146) + .0005), -.029, .146), (.003, .0028, .011), B, .001)
tube('rhatch', [(x, -front_y(x, .146 + z) + .0006, .146 + z) for x, z in rrect(.110, .066, .012, 8)], .0010, B, True, n=2)
box('ports', (0, .1535, .0680), (.050, .010, .020), BG, .003)
for i in (-1, 0, 1):
    cyl('port', (i * .0145, .1590, .0680), .0032, .0015, GO, 16, rot=(math.pi / 2, 0, 0))
# charging contacts under the tail (Roomba-style tabs)
for s in (-1, 1):
    box('contact', (s * .024, .128, .0330), (.016, .010, .0020), GO, .0006)

# ---- track units: static belt core + gold side plates; cleats are instanced at runtime
R, CY, CZ, TX, TW = .0385, .1180, .0420, .1240, .0480


def stadium(r, k=14):
    return [(CY + r * math.cos(a), CZ + r * math.sin(a)) for a in [math.radians(-90 + 180 * i / k) for i in range(k + 1)]] + \
           [(-CY + r * math.cos(a), CZ + r * math.sin(a)) for a in [math.radians(90 + 180 * i / k) for i in range(k + 1)]]


belts = []
for s in (-1, 1):
    pts = stadium(R)
    n = len(pts)
    v = [(s * TX - TW / 2, y, z) for y, z in pts] + [(s * TX + TW / 2, y, z) for y, z in pts]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    belt = obj('belt', v, f, RU)
    bmesh_fix = bmesh.new(); bmesh_fix.from_mesh(belt.data); bmesh.ops.recalc_face_normals(bmesh_fix, faces=bmesh_fix.faces); bmesh_fix.to_mesh(belt.data); bmesh_fix.free()
    for side in (-1, 1):
        x0 = s * TX + side * TW / 2
        ip = stadium(R - .0095)
        v = [(x0 - side * .002, y, z) for y, z in ip] + [(x0 + side * .0030, y, z) for y, z in ip]
        pl = obj('plate', v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n)), tuple(reversed(range(n, 2 * n)))], GO)
        bm = bmesh.new(); bm.from_mesh(pl.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(pl.data); bm.free()
        md = pl.modifiers.new('b', 'BEVEL'); md.width, md.segments, md.limit_method, md.angle_limit = .0016, 2, 'ANGLE', math.radians(60)
        for p in pl.data.polygons:
            p.use_smooth = True
        pl.modifiers.new('w', 'WEIGHTED_NORMAL')
        if side == s:
            # embossed WIM-Z drawn from strokes
            def st(y0, z0, y1, z1, w=.0042):
                d = Vector((0, y1 - y0, z1 - z0)); L = d.length
                o = box('ltr', (x0 + s * .0040, CYL + (y0 + y1) / 2 * sgn, CZ + (z0 + z1) / 2), (.0016, L + w * .55, w), GO, .0005, 1)
                o.rotation_euler = (math.atan2(z1 - z0, (y1 - y0) * sgn), 0, 0)
            sgn = 1 if s > 0 else -1
            CYL = 0
            h = .0125
            o0 = -.062
            for a in [((0, h), (.006, -h)), ((.006, -h), (.012, h * .5)), ((.012, h * .5), (.018, -h)), ((.018, -h), (.024, h))]:
                st(o0 + a[0][0], a[0][1], o0 + a[1][0], a[1][1])
            st(o0 + .034, -h, o0 + .034, h)
            for a in [((.044, -h), (.044, h)), ((.044, h), (.0545, -h * .3)), ((.0545, -h * .3), (.065, h)), ((.065, h), (.065, -h))]:
                st(o0 + a[0][0], a[0][1], o0 + a[1][0], a[1][1])
            st(o0 + .075, 0, o0 + .085, 0)
            for a in [((.096, h), (.120, h)), ((.120, h), (.096, -h)), ((.096, -h), (.120, -h))]:
                st(o0 + a[0][0], a[0][1], o0 + a[1][0], a[1][1])
    box('axle', (s * .096, 0, .046), (.016, .200, .030), B, .006)

# ---- camera turret
def empty(name, loc, parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    if parent:
        e.parent = parent
    return e


lathe('collar', (0, 0, 0), [(.0620, .2070), (.0618, .2110), (.0590, .2122), (.0560, .2124), (.0556, .2170), (.0535, .2184), (.0100, .2186), (.0002, .2186)], B, 48)
pan = empty('pan', (0, 0, .2186))
tilt = empty('tilt', (0, 0, .0295), pan)
head = soft_box('headshell', (0, .0035, .0010), (.0790, .0830, .0620), B, .0025, parent=tilt)
cap2 = soft_box('headcap', (0, .006, .0275), (.056, .060, .012), BG, .001, parent=tilt)
face = box('face', (0, -.0352, 0), (.0600, .0100, .0500), BG, .0045, 4, parent=tilt)
tr = [(x, -.0402, z) for x, z in rrect(.0630, .0530, .0110, 7)]
tube('trim', tr, .0016, GO, True, tilt)
for r, d, m in ((.0205, .0030, B), (.0178, .0042, BG), (.0140, .0052, B), (.0112, .0056, LENS)):
    cyl('lensring', (0, -.0402 - d / 2, .0015), r, d, m, 40, rot=(math.pi / 2, 0, 0), bevel=.0006, parent=tilt)
lathe('glass', (0, -.0458, .0015), [(.0108, 0), (.0092, .0016), (.0060, .0029), (.0026, .0035), (.0001, .0036)], LENS, 32, tilt, rot=(math.pi / 2, 0, 0))
box('irled', (0, -.0408, -.0195), (.0085, .0030, .0040), B, .0012, parent=tilt)
empty('lens_eye', (0, -.0520, .0015), tilt)
empty('treat_slot', (0, -.1700, .0960))

# ---- merge per material group and vertex AO
bpy.context.view_layer.update()
groups = {'body': [], 'tilt': []}
for o in apply_all():
    r = o
    while r.parent:
        r = r.parent
    groups['tilt' if r.name.startswith('pan') else 'body'].append(o)


def finish(objs, name, parent):
    mw = parent.matrix_world.copy() if parent else Matrix()
    for o in objs:
        m = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = m
    j = join(objs, name)
    for p in j.data.polygons:
        pass
    if parent:
        j.data.transform(mw.inverted())
        j.parent = parent
        j.matrix_parent_inverse = Matrix()
        j.matrix_basis = Matrix()
    return j


body = finish(groups['body'], 'robot_body', None)
hd = finish(groups['tilt'], 'robot_head', tilt)
for e in [o for o in bpy.data.objects if o.name.startswith('spk')]:
    bpy.data.objects.remove(e)
use_gpu(96)
s = bpy.context.scene
if not s.world:
    s.world = bpy.data.worlds.new('w')
s.world.light_settings.distance = .09
g = box('ground', (0, 0, -.002), (2, 2, .002))
for o in (body, hd):
    c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.active_color = c
    for q in bpy.context.selected_objects:
        q.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    s.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
bpy.data.objects.remove(g)
for o in (body, hd):  # three-channel `bake` slot is free on the robot, so AO travels as vertex colour
    d = o.data.color_attributes['ao'].data
    for i in range(len(d)):
        k = .25 + .75 * d[i].color[0]
        d[i].color = (k, k, k, 1)
print('tris', sum(len(p.vertices) - 2 for o in (body, hd) for p in o.data.polygons))
bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=False, export_animations=False, export_lights=False, export_cameras=False)
# preview
if len(ARGS) > 1:
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'AREA')); sun.data.energy, sun.data.size = 14, 1.2
    s.collection.objects.link(sun); sun.location = (.8, -1, 1.3); sun.rotation_euler = (sun.location.to_track_quat('Z', 'Y')).to_euler()
    s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .55, .55, 1)
    box('ground', (0, 0, -.002), (6, 6, .002), mat('fl', (.5, .5, .5), .6))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam; cam.data.lens = 60
    s.render.resolution_x, s.render.resolution_y, s.cycles.samples, s.cycles.use_denoising = 620, 560, 48, True
    for i, loc in enumerate(((.55, -.80, .42), (0, -.95, .20), (.95, 0, .22))):
        cam.location = loc; cam.rotation_euler = (Vector(loc) - Vector((0, 0, .135))).to_track_quat('Z', 'Y').to_euler()
        s.render.filepath = f'{ARGS[1]}{i}.png'; bpy.ops.render.render(write_still=True)
