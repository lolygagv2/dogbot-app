"""Shared Blender helpers (Blender 4.5 LTS, run with: blender -b -P script.py -- args)."""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix, Euler

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color=(.8, .8, .8), rough=.5, metal=0., emit=None, strength=1., alpha=None, coat=0.):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = .05
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def obj(name, verts, faces, material=None, parent=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if material:
        me.materials.append(material)
    if parent:
        o.parent = parent
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return o


def box(name, c, s, material=None, bevel=0., seg=2, rot=(0, 0, 0), parent=None):
    """c = centre, s = full size."""
    x, y, z = [v / 2 for v in s]
    v = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = obj(name, v, f, material, parent)
    o.location = c
    o.rotation_euler = rot
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method = min(bevel, min(s) * .49), seg, 'NONE'
        m.harden_normals = False
        for p in o.data.polygons:
            p.use_smooth = True
        w = o.modifiers.new('w', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
    return o


def soft_box(name, c, s, material, puff=.02, seg=3, rot=(0, 0, 0), sub=2, parent=None):
    """Cushion: subdivided box, inflated towards the middle of each face."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
    for v in bm.verts:
        p = v.co * 2
        fx, fy, fz = [1 - abs(q) ** 2.4 for q in p]
        r = .22 * min(s)
        q = Vector((p.x * s[0] / 2, p.y * s[1] / 2, p.z * s[2] / 2))
        core = Vector([max(-s[i] / 2 + r, min(s[i] / 2 - r, q[i])) for i in range(3)])
        d = q - core
        if d.length > 1e-6:
            q = core + d.normalized() * r
        k = puff
        q.z += math.copysign(k * fx * fy, p.z) if abs(p.z) > .5 else 0
        q.y += math.copysign(k * .5 * fx * fz, p.y) if abs(p.y) > .5 else 0
        q.x += math.copysign(k * .5 * fy * fz, p.x) if abs(p.x) > .5 else 0
        v.co = q
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    o.location, o.rotation_euler = c, rot
    if parent:
        o.parent = parent
    return o


def cyl(name, c, r, h, material=None, n=24, r2=None, rot=(0, 0, 0), bevel=0., parent=None, caps=True):
    r2 = r if r2 is None else r2
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        v += [(r * math.cos(a), r * math.sin(a), -h / 2), (r2 * math.cos(a), r2 * math.sin(a), h / 2)]
    for i in range(n):
        j = (i + 1) % n
        f.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    if caps:
        f += [tuple(2 * i for i in reversed(range(n))), tuple(2 * i + 1 for i in range(n))]
    o = obj(name, v, f, material, parent)
    o.location, o.rotation_euler = c, rot
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments = bevel, 2
        m.angle_limit = math.radians(50)
        o.modifiers.new('w', 'WEIGHTED_NORMAL')
    return o


def fix_normals(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return o


def lathe(name, c, prof, material=None, n=32, parent=None, rot=(0, 0, 0)):
    """prof: [(r, z)] bottom to top."""
    v, f = [], []
    for r, z in prof:
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(len(prof) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    o = obj(name, v, f, material, parent, True)
    if prof[0][0] < .002 and prof[-1][0] < .002:  # closed solid
        fix_normals(o)
    o.location, o.rotation_euler = c, rot
    return o


def tube(name, pts, r, material=None, closed=False, parent=None, n=3):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1)
    sp.use_cyclic_u = closed
    cu.bevel_depth, cu.bevel_resolution = r, n
    o = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(o)
    if material:
        cu.materials.append(material)
    if parent:
        o.parent = parent
    return to_mesh(o)


def to_mesh(o):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    n = bpy.data.objects.new(o.name, me)
    n.matrix_world = o.matrix_world.copy()
    n.parent = o.parent
    if o.parent:
        n.matrix_parent_inverse = o.matrix_parent_inverse.copy()
        n.matrix_basis = o.matrix_basis.copy()
    bpy.context.scene.collection.objects.link(n)
    bpy.data.objects.remove(o)
    return n


def apply_all(objs=None):
    """Apply every modifier, bake object transforms into the mesh."""
    bpy.context.view_layer.update()
    out = []
    for o in list(objs or [o for o in bpy.data.objects if o.type == 'MESH']):
        if o.modifiers:
            o = to_mesh(o)
        out.append(o)
    return out


def join(objs, name):
    """Join meshes into one (world space)."""
    bpy.context.view_layer.update()
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.make_single_user(object=False, obdata=True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    o.select_set(False)
    return o


def use_gpu(samples=64):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = t
            p.get_devices()
            hit = False
            for d in p.devices:
                d.use = d.type == t
                hit |= d.use
            if hit:
                s.cycles.device = 'GPU'
                print('cycles on', t)
                break
        except Exception as e:
            print(t, e)
    s.cycles.samples = samples
    s.cycles.use_denoising = False
