"""Environment construction kit: PBR materials, walls with openings, CC0 props,
colliders, light-group baking and GLB + layout.json export. See ENVIRONMENT_GUIDE.md."""
import json, random
import numpy as np
from bl import *

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '..', '.cache')
TEX = CACHE + '/tex'
LAYOUT = dict(colliders=[], rooms=[], points={}, perches=[], lamps=[], windows=[], doors=[])
PROPS = []  # objects lit per vertex
SKIP = []  # objects exported unlit / dynamic


def texmat(name, tex, tile=1., rough=None, normal=1., double=False):
    """tile = metres covered by one repeat (used by box_uv)."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m['tile'] = tile
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']

    def img(suffix, nc):
        p = f'{TEX}/{tex}_{suffix}.png'
        if not os.path.exists(p):
            return None
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(p, check_existing=True)
        if nc:
            n.image.colorspace_settings.name = 'Non-Color'
        return n
    d = img('d', False)
    nt.links.new(d.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .7 if rough is None else rough
    a = img('m', True) if rough is None else None
    if a:
        s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(a.outputs[0], s.inputs[0])
        nt.links.new(s.outputs[1], b.inputs['Roughness'])
        nt.links.new(s.outputs[2], b.inputs['Metallic'])
    nn = img('n', True) if normal else None
    if nn:
        k = nt.nodes.new('ShaderNodeNormalMap')
        k.inputs[0].default_value = normal
        nt.links.new(nn.outputs[0], k.inputs[1])
        nt.links.new(k.outputs[0], b.inputs['Normal'])
    m.use_backface_culling = not double
    return m


def box_uv(o, tile=None, rot=0.):
    """World-space box projection in metres / tile."""
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    mw = o.matrix_world
    R = mw.to_3x3()
    for p in me.polygons:
        mt = me.materials[p.material_index] if me.materials else None
        t = tile or (mt.get('tile', 1.) if mt else 1.)
        r = rot + (mt.get('grain', 0.) if mt else 0.)
        n = R @ p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = mw @ me.vertices[me.loops[li].vertex_index].co
            u, v = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            if r:
                u, v = v, u
            uv.data[li].uv = (u / t, v / t)
    o['uvdone'] = 1
    return o


def fit_uv(o, axis, flip=False):
    """Stretch one texture over the face pointing along `axis` ('-y' etc.)."""
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    i = 'xyz'.index(axis[-1])
    a, b = [(1, 2), (0, 2), (0, 1)][i]
    lo = [min(v.co[k] for v in me.vertices) for k in range(3)]
    hi = [max(v.co[k] for v in me.vertices) for k in range(3)]
    s = -1 if (axis[0] == '-') == (i == 0) else 1
    for p in me.polygons:
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u = (c[a] - lo[a]) / max(hi[a] - lo[a], 1e-6)
            v = (c[b] - lo[b]) / max(hi[b] - lo[b], 1e-6)
            uv.data[li].uv = (1 - u if s < 0 else u, v)
    o['uvdone'] = 1
    return o


def collider(x, y, w, d, h=2.7, z0=0., rot=0., tag=''):
    """Axis box (Blender x/y, full sizes); rot in degrees about the vertical."""
    LAYOUT['colliders'].append(dict(x=round(x, 3), z=round(-y, 3), hx=round(w / 2, 3), hz=round(d / 2, 3), rot=round(math.radians(rot), 4), y0=z0, y1=h, tag=tag))


def room(name, x0, y0, x1, y1, label):
    LAYOUT['rooms'].append(dict(name=name, label=label, x0=x0, x1=x1, z0=-y1, z1=-y0))


def point(name, x, y, heading=0., **k):
    """heading in degrees: 0 faces -Y in Blender (+Z in engine), 90 faces +X."""
    LAYOUT['points'][name] = dict(x=x, z=-y, yaw=round(math.radians(heading), 4), **k)


def perch(name, x, y, h, heading=0., fx=0., fy=0.):
    """Raised spot a small dog may hop onto, and the floor spot it hops from."""
    LAYOUT['perches'].append(dict(name=name, x=x, z=-y, y=h, yaw=round(math.radians(heading), 4), fx=fx, fz=-fy))


def lamp(x, y, z, color, power, r=.06, size=None, group=2, flicker=0., spot=None):
    """A baked light that the runtime also uses as a key light for moving things."""
    if size:
        L = bpy.data.lights.new('lamp', 'AREA'); L.size = size
    else:
        L = bpy.data.lights.new('lamp', 'POINT'); L.shadow_soft_size = r
    L.color, L.energy = color, power
    o = bpy.data.objects.new('lamp', L)
    o.location = (x, y, z)
    o['group'] = group
    bpy.context.scene.collection.objects.link(o)
    LAYOUT['lamps'].append(dict(x=x, y=z, z=-y, power=power, color=[round(c, 3) for c in color], flicker=flicker, group=group))
    return o


def wall(x0, y0, x1, y1, t, h, mats, openings=(), skirt=None, casing=None, z0=0., side_mats=None):
    """Straight wall with rectangular openings [(start, end, bottom, top, kind)].
    kind: 'door' (collides above only), 'window' (collides), 'arch' (bare)."""
    L = math.hypot(x1 - x0, y1 - y0)
    dx, dy = (x1 - x0) / L, (y1 - y0) / L
    nx, ny = -dy, dx
    ops = sorted(openings)
    parts = []

    def piece(a, b, lo, hi):
        if b - a < 1e-3 or hi - lo < 1e-3:
            return
        cx, cy = x0 + dx * (a + b) / 2, y0 + dy * (a + b) / 2
        sx, sy = (b - a, t) if abs(dx) > .5 else (t, b - a)
        o = box('wall', (cx, cy, (lo + hi) / 2), (sx, sy, hi - lo), mats)
        if side_mats:  # different finish on the left side of the wall direction
            o.data.materials.append(side_mats)
            for p in o.data.polygons:
                if p.normal.x * nx + p.normal.y * ny > .5:
                    p.material_index = 1
        box_uv(o)
        parts.append(o)
    cur = 0.
    solid = []
    for a, b, lo, hi, kind in ops:
        piece(cur, a, z0, h)
        piece(a, b, z0, lo)
        piece(a, b, hi, h)
        solid.append((cur, a))
        if kind == 'window':
            solid.append((a, b))
        cur = b
    piece(cur, L, z0, h)
    solid.append((cur, L))
    merged = []
    for a, b in solid:
        if b - a < 1e-3:
            continue
        if merged and abs(merged[-1][1] - a) < 1e-3:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    for a, b in merged:
        cx, cy = x0 + dx * (a + b) / 2, y0 + dy * (a + b) / 2
        sx, sy = (b - a, t) if abs(dx) > .5 else (t, b - a)
        if z0 < .3:
            collider(cx, cy, sx, sy, h, tag='wall')
        if skirt:
            sm, sh, sd = skirt
            for s in (-1, 1):
                ox, oy = nx * s * (t / 2 + sd / 2), ny * s * (t / 2 + sd / 2)
                zz = [(w[0], w[1]) for w in ops if w[2] < sh]
                o = box('skirt', (cx + ox, cy + oy, sh / 2), (sx if abs(dx) > .5 else sd, sy if abs(dx) <= .5 else sd, sh), sm, .004, 1)
                box_uv(o)
    if casing:
        cm, cw, cd = casing
        for a, b, lo, hi, kind in ops:
            if kind != 'door':
                continue
            for e in (a - cw / 2 + .004, b + cw / 2 - .004):
                px, py = x0 + dx * e, y0 + dy * e
                box_uv(box('casing', (px, py, hi / 2), ((cw, t + cd * 2) if abs(dx) > .5 else (t + cd * 2, cw)) + (hi,), cm, .004, 1))
            px, py = x0 + dx * (a + b) / 2, y0 + dy * (a + b) / 2
            box_uv(box('casing', (px, py, hi + cw / 2 - .004), ((b - a + cw * 2, t + cd * 2) if abs(dx) > .5 else (t + cd * 2, b - a + cw * 2)) + (cw,), cm, .004, 1))
    return parts


_lib = {}


def prop(name, loc, rot=0., scale=1., tris=3000, pick=None, drop=None, tilt=(0, 0), collide=None, tint=None, normalize=True, ground=True):
    """Place a CC0 Poly Haven model (cached import, decimated to `tris`)."""
    key = (name, tris, pick, drop)
    if key not in _lib:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f'{CACHE}/assets/models/{name}/{name}.gltf')
        new = [o for o in bpy.data.objects if o not in before]
        ms = [o for o in new if o.type == 'MESH']
        if pick:
            ms = [o for o in ms if any(q in o.name for q in pick.split('|'))]
        if drop:
            ms = [o for o in ms if not any(q in o.name for q in drop.split('|'))]
        ms = [o.copy() for o in ms]
        for o in ms:
            o.data = o.data.copy()
            bpy.context.scene.collection.objects.link(o)
            m = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = m
        j = join(ms, 'src_' + name)
        for o in new:
            bpy.data.objects.remove(o)
        n = sum(len(p.vertices) - 2 for p in j.data.polygons)
        if n > tris:
            md = j.modifiers.new('d', 'DECIMATE')
            md.ratio = tris / n
            j = to_mesh(j)
        lo = [min(v.co[k] for v in j.data.vertices) for k in range(3)]
        hi = [max(v.co[k] for v in j.data.vertices) for k in range(3)]
        if normalize:
            j.data.transform(Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2] if ground else 0)))
        j['size'] = [hi[k] - lo[k] for k in range(3)]
        for c in list(j.data.color_attributes):
            j.data.color_attributes.remove(c)
        while len(j.data.uv_layers) > 1:
            j.data.uv_layers.remove(j.data.uv_layers[-1])
        if j.data.uv_layers:
            j.data.uv_layers[0].name = 'UVMap'
        for mt in j.data.materials:
            mt.name = 'ph_' + name + ('' if len(j.data.materials) == 1 else '_' + mt.name.split('.')[0][-12:])
        j.hide_render = True
        bpy.context.scene.collection.objects.unlink(j)
        _lib[key] = j
    src = _lib[key]
    o = bpy.data.objects.new(name, src.data.copy())
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot))
    o.scale = (scale,) * 3 if not isinstance(scale, (tuple, list)) else scale
    PROPS.append(o)
    if collide is not False and loc[2] < .1:
        s = src['size']
        k = (scale,) * 3 if not isinstance(scale, (tuple, list)) else scale
        w, d = (s[0] * k[0] * .94, s[1] * k[1] * .94) if collide is None else collide
        collider(loc[0], loc[1], w, d, s[2] * k[2], rot=rot, tag=name)
    return o


def dynamic(o, name):
    """Keep as a separate runtime node (lamps, TV, glass, doors)."""
    o.name = name
    SKIP.append(o)
    return o


def plane(name, c, sx, sy, m, rot=(0, 0, 0)):
    o = obj(name, [(-sx / 2, -sy / 2, 0), (sx / 2, -sy / 2, 0), (sx / 2, sy / 2, 0), (-sx / 2, sy / 2, 0)], [(0, 1, 2, 3)], m)
    o.location, o.rotation_euler = c, rot
    return o


def frame_pic(x, y, z, w, h, art_m, frame_m, face, mount=None, t=.03, bw=.03):
    """Framed picture on a wall; face = '+x','-x','+y','-y' direction it looks."""
    s = 1 if face[0] == '+' else -1
    hor = face[1] == 'x'
    def B(c, sz, m, bev=.003):
        cx, cz = c
        loc = (x + s * sz[2] / 2, y + cx, z + cz) if hor else (x + cx, y + s * sz[2] / 2, z + cz)
        dim = (sz[2], sz[0], sz[1]) if hor else (sz[0], sz[2], sz[1])
        return box('pic', loc, dim, m, bev, 1)
    for c, sz in (((0, h / 2 - bw / 2), (w, bw, t)), ((0, -h / 2 + bw / 2), (w, bw, t)), ((w / 2 - bw / 2, 0), (bw, h, t)), ((-w / 2 + bw / 2, 0), (bw, h, t))):
        box_uv(B(c, sz, frame_m))
    iw, ih = w - 2 * bw, h - 2 * bw
    if mount:
        box_uv(B((0, 0), (iw, ih, t * .45), mount, 0))
        iw, ih = iw * .74, ih * .74
    a = B((0, 0), (iw, ih, t * .55), art_m, 0)
    fit_uv(a, face)
    return a


# ------------------------------------------------------------------ bake / export
def img_np(im):
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)


def denoise(a):
    """Intel OIDN through the compositor, on raw float data."""
    h, w, _ = a.shape
    src = bpy.data.images.new('dn', w, h, alpha=False, float_buffer=True)
    src.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32); px[..., :3] = a
    src.pixels.foreach_set(px.ravel())
    src.update()
    sc = bpy.data.scenes.new('dn'); sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    sc.use_nodes = True; nt = sc.node_tree; nt.nodes.clear()
    i, d, o = nt.nodes.new('CompositorNodeImage'), nt.nodes.new('CompositorNodeDenoise'), nt.nodes.new('CompositorNodeComposite')
    i.image = src; d.use_hdr = True; d.prefilter = 'NONE'
    nt.links.new(i.outputs[0], d.inputs[0]); nt.links.new(d.outputs[0], o.inputs[0])
    f = CACHE + '/dn.exr'; sc.render.filepath = f; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'; sc.render.image_settings.color_mode = 'RGB'
    bpy.ops.render.render(write_still=True, scene=sc.name)
    r = bpy.data.images.load(f); r.colorspace_settings.name = 'Non-Color'
    out = img_np(r)[..., :3].copy()
    bpy.data.images.remove(r); bpy.data.images.remove(src); bpy.data.scenes.remove(sc)
    return np.maximum(out, 0)


def heal(a, eps=.0022, steps=10):
    """Texels buried inside touching geometry bake to black and would bleed into
    visible edges; refill them from their lit neighbours."""
    a = a.copy()
    bad = a.sum(2) < eps
    for _ in range(steps):
        ok = (~bad).astype(np.float32)
        num, den = np.zeros_like(a), np.zeros(a.shape[:2], np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx or dy:
                    w = np.roll(ok, (dy, dx), (0, 1))
                    num += np.roll(a, (dy, dx), (0, 1)) * w[..., None]
                    den += w
        fill = bad & (den > 0)
        a[fill] = num[fill] / den[fill][:, None]
        bad &= ~fill
    return a


def set_lights(group):
    for o in bpy.data.objects:
        if o.type == 'LIGHT':
            o.hide_render = o.get('group', 2) != group


def bake_all(out, res, groups, samples=256, vsamples=192, probe_rect=None, probe_h=.22, probe_res=128, margin=6):
    """groups: [(world_strength, light_group|None, indirect_only, scale)] x3"""
    bpy.context.view_layer.update()
    s = bpy.context.scene
    keep = set(SKIP)
    everything = [o for o in bpy.data.objects if o.type == 'MESH' and o not in keep and o.users_collection]
    props = set(PROPS)
    stat = [o for o in everything if o not in props]
    for o in stat:
        if 'uvdone' not in o:
            o['lateuv'] = 1
    def prep(objs, name):
        objs = apply_all(objs)
        for o in objs:
            if 'lateuv' in o or not o.data.uv_layers:
                if 'uvdone' not in o:
                    box_uv(o)
        return join(objs, name)
    for o in stat:  # modifiers drop custom UVs only when they were never made
        if o.get('lateuv') and not o.modifiers:
            box_uv(o); del o['lateuv']
    st = prep(stat, 'static')
    pr = prep(list(props), 'props') if props else None
    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('static tris', tri(st), 'props tris', tri(pr) if pr else 0)
    # lightmap UVs
    me = st.data
    lm = me.uv_layers.new(name='Lightmap')
    me.uv_layers.active = lm
    for o in bpy.context.selected_objects:
        o.select_set(False)
    st.select_set(True)
    bpy.context.view_layer.objects.active = st
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='ADD', margin=3.2 / res, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    im = bpy.data.images.new('lm', res, res, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    for m in me.materials:
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image, n.name = im, 'BAKE'
        u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'Lightmap'
        nt.links.new(u.outputs[0], n.inputs[0])
        nt.nodes.active = n
    use_gpu(samples)
    s.cycles.max_bounces = 8
    s.cycles.diffuse_bounces = 6
    s.cycles.sample_clamp_indirect = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    if not s.world:
        s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (1, 1, 1, 1)
    for m in bpy.data.materials:  # emissive meshes must not pollute groups
        if m.node_tree and 'Principled BSDF' in m.node_tree.nodes:
            b = m.node_tree.nodes['Principled BSDF']
            m['em'] = b.inputs['Emission Strength'].default_value
            b.inputs['Emission Strength'].default_value = 0
    hidden = [o for o in SKIP if o.get('nobake', 1)]
    for o in hidden:
        o.hide_render = True
    L = np.zeros((res, res, 3), np.float32)
    V = np.zeros((len(pr.data.vertices), 3), np.float32) if pr else None
    if probe_rect:
        x0, y0, x1, y1 = probe_rect
        pp = plane('probe', ((x0 + x1) / 2, (y0 + y1) / 2, probe_h), x1 - x0, y1 - y0, mat('probe', (1, 1, 1), 1))
        uvp = pp.data.uv_layers.new(name='UVMap')
        for li, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uvp.data[li].uv = q
        pim = bpy.data.images.new('probe', probe_res, probe_res, alpha=False, float_buffer=True)
        pim.colorspace_settings.name = 'Non-Color'
        n = pp.data.materials[0].node_tree.nodes.new('ShaderNodeTexImage'); n.image = pim
        pp.data.materials[0].node_tree.nodes.active = n
        for a in ('visible_diffuse', 'visible_shadow', 'visible_glossy', 'visible_transmission'):
            setattr(pp, a, False)
        PR = np.zeros((probe_res, probe_res, 3), np.float32)
    if pr:
        ca = pr.data.color_attributes.new('BakeC', 'FLOAT_COLOR', 'POINT')
        pr.data.color_attributes.active_color = ca
    bk = s.render.bake
    bk.use_pass_color = False
    bk.margin, bk.margin_type = margin, 'EXTEND'

    def sel(o):
        for q in bpy.context.selected_objects:
            q.select_set(False)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    import time
    for g, (ws, lg, ind, sc) in enumerate(groups):
        t = time.time()
        bg.inputs[1].default_value = ws
        set_lights(lg)
        bk.use_pass_direct, bk.use_pass_indirect = not ind, True
        pf = {'INDIRECT'} if ind else {'DIRECT', 'INDIRECT'}
        s.cycles.samples = samples
        sel(st)
        bk.target = 'IMAGE_TEXTURES'
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=pf)
        L[..., g] = img_np(im)[..., :3].mean(2) * sc
        s.cycles.samples = vsamples
        if pr:
            sel(pr)
            bk.target = 'VERTEX_COLORS'
            bpy.ops.object.bake(type='DIFFUSE', pass_filter=pf)
            a = np.empty(len(ca.data) * 4, np.float32)
            pr.data.color_attributes['BakeC'].data.foreach_get('color', a)
            V[:, g] = a.reshape(-1, 4)[:, :3].mean(1) * sc
        if probe_rect:
            sel(pp)
            bk.target = 'IMAGE_TEXTURES'
            s.cycles.samples = 512
            bpy.ops.object.bake(type='DIFFUSE', pass_filter=pf)
            PR[..., g] = img_np(pim)[..., :3].mean(2) * sc
        print('group', g, 'max', round(float(L[..., g].max()), 2), 'mean', round(float(L[..., g].mean()), 3), round(time.time() - t, 1), 's')
    t = time.time(); raw = float(L.std()); L = heal(L); L = denoise(np.minimum(L, 1.6)); print('group denoise', round(raw, 4), '->', round(float(L.std()), 4), round(time.time() - t, 1), 's')
    np.save(out + '_lm.npy', L)
    if probe_rect:
        np.save(out + '_probe.npy', PR)
        LAYOUT['probe'] = dict(x0=x0, x1=x1, z0=-y1, z1=-y0, n=probe_res)
        bpy.data.objects.remove(pp)
    for m in bpy.data.materials:
        if m.node_tree and 'Principled BSDF' in m.node_tree.nodes:
            m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = m.get('em', 0)
    for o in hidden:
        o.hide_render = False
    for m in me.materials:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.name.startswith('BAKE')]:
            nt.nodes.remove(n)
    if pr:  # sqrt-encode like the lightmap
        enc = np.sqrt(np.clip(V, 0, 1))
        a = np.ones((len(enc), 4), np.float32); a[:, :3] = enc
        pr.data.color_attributes['BakeC'].data.foreach_set('color', a.ravel())
    return st, pr


def export(out):
    for o in list(bpy.data.objects):
        if o.type in ('LIGHT', 'CAMERA') or o.hide_render:
            bpy.data.objects.remove(o)
    for o in SKIP:
        if o.modifiers:
            pass
        if not o.data.uv_layers:
            box_uv(o)
    bpy.ops.export_scene.gltf(filepath=out + '.glb', export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_tangents=False, export_animations=False, export_lights=False, export_cameras=False, export_image_format='AUTO')
    json.dump(LAYOUT, open(out + '.layout.json', 'w'), indent=1)
    print('exported', os.path.getsize(out + '.glb') // 1024, 'KB')
