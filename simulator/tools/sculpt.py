"""Implicit-surface sculpting helpers: SDF primitives -> skinned, UV-mapped GLB.

Space: three.js / glTF (Y up, +Z forward, +X = animal's left), metres.
Everything the dogs are made of is original geometry generated from the
primitive lists in make_dogs.py.
"""
import json, struct
import numpy as np
from scipy import ndimage, sparse
from skimage import measure
import fast_simplification, xatlas

F = np.float32


def rot(ax=0, ay=0, az=0):
    ax, ay, az = np.radians([ax, ay, az])
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Y @ X @ Z


class Prim:
    """One sculpting primitive bound to a bone."""

    def __init__(self, kind, bone, k=0.02, **a):
        self.kind, self.bone, self.k, self.a = kind, bone, k, a

    def d(self, p):
        a = self.a
        if self.kind == 'ell':
            q = p - np.asarray(a['c'], F)
            if a.get('r') is not None:
                q = q @ np.asarray(a['r'], F)  # = R^T q
            r = np.asarray(a['s'], F)
            k0 = np.sqrt(((q / r) ** 2).sum(-1)) + 1e-9
            k1 = np.sqrt(((q / (r * r)) ** 2).sum(-1)) + 1e-9
            return k0 * (k0 - 1) / k1
        if self.kind == 'cap':
            A, B = np.asarray(a['a'], F), np.asarray(a['b'], F)
            sq = np.asarray(a.get('sq', (1, 1, 1)), F)
            ab = B - A
            q = p - A
            t = np.clip((q @ ab) / (ab @ ab), 0, 1)
            v = (q - t[..., None] * ab) / sq
            return np.sqrt((v ** 2).sum(-1)) - (a['ra'] + (a['rb'] - a['ra']) * t)
        raise ValueError(self.kind)

    def bounds(self):
        a = self.a
        if self.kind == 'ell':
            m = max(a['s'])
            c = np.asarray(a['c'])
            return c - m, c + m
        m = max(a['ra'], a['rb']) * max(a.get('sq', (1, 1, 1)))
        A, B = np.asarray(a['a']), np.asarray(a['b'])
        return np.minimum(A, B) - m, np.maximum(A, B) + m


def ell(bone, c, s, r=None, k=0.02):
    return Prim('ell', bone, k, c=c, s=s, r=r)


def cap(bone, a, b, ra, rb, k=0.02, sq=(1, 1, 1)):
    return Prim('cap', bone, k, a=a, b=b, ra=ra, rb=rb, sq=sq)


def mirror(prims):
    """Duplicate *_L primitives (x > 0) to *_R."""
    out = []
    for p in prims:
        out.append(p)
        if p.bone.endswith('_L') or p.a.get('mir'):
            a = dict(p.a)
            for key in ('c', 'a', 'b'):
                if key in a:
                    a[key] = (-a[key][0], *a[key][1:])
            if a.get('r') is not None:
                M = np.diag([-1, 1, 1])
                a['r'] = M @ np.asarray(a['r']) @ M
            out.append(Prim(p.kind, p.bone.replace('_L', '_R'), p.k, **a))
    return out


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def field(prims, cuts, p, detail=None):
    d = np.full(p.shape[:-1], 1e3, F)
    for pr in prims:
        d = smin(d, pr.d(p).astype(F), pr.k)
    for c in cuts:
        d = smax(d, -c.d(p).astype(F), c.k)
    if detail is not None:
        d = d + detail(p)
    return d


def grid_mesh(prims, cuts, h, detail=None):
    """Marching cubes, evaluated slab by slab; float32 throughout."""
    lo = np.min([p.bounds()[0] for p in prims], 0) - 4 * h
    hi = np.max([p.bounds()[1] for p in prims], 0) + 4 * h
    ax = [np.arange(l, u, h, F) for l, u in zip(lo, hi)]
    vol = np.empty([len(a) for a in ax], F)
    Y, Z = np.meshgrid(ax[1], ax[2], indexing='ij')
    step = 12
    from concurrent.futures import ThreadPoolExecutor

    def slab(i):
        xs = ax[0][i:i + step]
        P = np.empty((len(xs), *Y.shape, 3), F)
        P[..., 0] = xs[:, None, None]
        P[..., 1] = Y
        P[..., 2] = Z
        vol[i:i + step] = field(prims, cuts, P, detail)

    with ThreadPoolExecutor(8) as ex:
        list(ex.map(slab, range(0, len(ax[0]), step)))
    v, f, _, _ = measure.marching_cubes(vol, 0, spacing=(h, h, h))
    v = v + np.array([a[0] for a in ax])
    # keep the largest component only
    n = len(v)
    g = sparse.coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n))
    nc, lab = sparse.csgraph.connected_components(g, False)
    if nc > 1:
        keep = np.bincount(lab).argmax()
        mask = lab == keep
        idx = np.cumsum(mask) - 1
        f = idx[f[mask[f].all(1)]]
        v = v[mask]
    # orient outward
    vol6 = np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum()
    if vol6 < 0:
        f = f[:, ::-1]
    return v.astype(F), f


def grad(prims, cuts, v, detail=None, e=8e-4):
    n = np.zeros_like(v)
    for i in range(3):
        o = np.zeros(3, F)
        o[i] = e
        n[:, i] = field(prims, cuts, v + o, detail) - field(prims, cuts, v - o, detail)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


def decimate(v, f, target):
    v2, f2 = fast_simplification.simplify(v.astype(F), f.astype(np.int32), target_count=target, agg=3)
    return v2, f2


def adjacency(n, f):
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    A = sparse.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    A.data[:] = 1
    return sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def skin(prims, bones, v, f, sigma, smooth=6):
    names = [b[0] for b in bones]
    W = np.zeros((len(v), len(bones)))
    D = np.stack([p.d(v) for p in prims], 1)
    dm = D.min(1, keepdims=True)
    w = np.exp(-np.maximum(D - dm, 0) / sigma)
    for i, p in enumerate(prims):
        W[:, names.index(p.bone)] = np.maximum(W[:, names.index(p.bone)], w[:, i])
    W /= W.sum(1, keepdims=True)
    A = adjacency(len(v), f)
    for _ in range(smooth):
        W = 0.5 * W + 0.5 * (A @ W)
    return top4(W)


def top4(W):
    J = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, J, 1)
    w[w < 0.02] = 0
    w /= w.sum(1, keepdims=True)
    return J.astype(np.uint8), w.astype(F)


def unwrap(v, f, n, res=1024, pad=4):
    at = xatlas.Atlas()
    at.add_mesh(v.astype(F), f.astype(np.uint32), n.astype(F))
    co = xatlas.ChartOptions()
    co.max_cost = 4.0
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bruteForce = res, pad, False
    at.generate(co, po)
    m, fi, uv = at[0]
    return m, fi.astype(np.uint32), uv.astype(F)


def raster_uv(uv, f, attr, res):
    """Interpolate per-vertex attr into UV space. Returns (res,res,C), mask."""
    out = np.zeros((res, res, attr.shape[1]), F)
    mask = np.zeros((res, res), bool)
    P = uv * res
    for t in f:
        a, b, c = P[t]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, res - 1), min(y1, res - 1)
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w2 = 1 - w0 - w1
        ins = (w0 > -.02) & (w1 > -.02) & (w2 > -.02)
        yy, xx = np.nonzero(ins)
        out[y0 + yy, x0 + xx] = w0[ins][:, None] * attr[t[0]] + w1[ins][:, None] * attr[t[1]] + w2[ins][:, None] * attr[t[2]]
        mask[y0 + yy, x0 + xx] = True
    return out, mask


def dilate(img, mask):
    idx = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


_rng = np.random.default_rng(7)
_PERM = _rng.permutation(4096)
_VAL = _rng.random(4096).astype(F)


def vnoise(p, freq, seed=0):
    q = p * freq + seed * 17.13
    i = np.floor(q).astype(np.int64)
    fr = q - i
    u = fr * fr * (3 - 2 * fr)
    res = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _PERM[(_PERM[(_PERM[(i[..., 0] + dx) & 4095] + i[..., 1] + dy) & 4095] + i[..., 2] + dz) & 4095]
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                res = res + w * _VAL[h]
    return res.astype(F)


def fbm(p, freq, oct=4, seed=0):
    s, a, t = 0, .5, 0
    for o in range(oct):
        s = s + a * vnoise(p, freq * 2 ** o, seed + o)
        t += a
        a *= .5
    return s / t


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sphere(c, r, nu=14, nv=10):
    """Small UV ellipsoid: positions, normals, uv, faces."""
    r = np.broadcast_to(np.asarray(r, float), 3)
    th = np.linspace(0, np.pi, nv + 1)
    ph = np.linspace(0, 2 * np.pi, nu + 1)
    T, Ph = np.meshgrid(th, ph, indexing='ij')
    # pole along +Z so an iris texture can be radial in v
    n = np.stack([np.sin(T) * np.cos(Ph), np.sin(T) * np.sin(Ph), np.cos(T)], -1).reshape(-1, 3)
    v = n * r + np.asarray(c)
    uv = np.stack([Ph / (2 * np.pi), T / np.pi], -1).reshape(-1, 2)
    f = []
    w = nu + 1
    for i in range(nv):
        for j in range(nu):
            a = i * w + j
            f += [(a, a + w, a + w + 1), (a, a + w + 1, a + 1)]
    nn = n / r
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    return v.astype(F), nn.astype(F), uv.astype(F), np.array(f, np.uint32)


def cone(base, tip, r, n=7):
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    d = tip - base
    L = np.linalg.norm(d)
    d = d / L
    u = np.cross(d, [0.3, 0.1, 1]); u /= np.linalg.norm(u)
    w = np.cross(d, u)
    V, N, FA = [], [], []
    rings = [(0, 1), (.5, .72), (.85, .32), (1, .04)]
    for t, s in rings:
        for i in range(n):
            a = 2 * np.pi * i / n
            o = np.cos(a) * u + np.sin(a) * w
            V.append(base + d * L * t + o * r * s)
            N.append(o + d * r / L)
    for k in range(len(rings) - 1):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            FA += [(a, b, b + n), (a, b + n, a + n)]
    N = np.array(N); N /= np.linalg.norm(N, axis=1, keepdims=True)
    return np.array(V, F), N.astype(F), np.zeros((len(V), 2), F), np.array(FA, np.uint32)


class Glb:
    """Minimal skinned-GLB writer (positions, normals, uv, joints, weights, extras)."""

    def __init__(self):
        self.bin = bytearray()
        self.j = dict(asset={'version': '2.0', 'generator': 'wimz-sim sculpt.py'}, scene=0, scenes=[{'nodes': []}],
                      nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], skins=[], images=[], textures=[],
                      samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])

    def view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def acc(self, arr, typ, target=34962, norm=False, mm=False):
        ct = {'float32': 5126, 'uint8': 5121, 'uint16': 5123, 'uint32': 5125, 'int8': 5120}[arr.dtype.name]
        a = {'bufferView': self.view(arr.tobytes(), target), 'componentType': ct, 'count': len(arr), 'type': typ}
        if norm:
            a['normalized'] = True
        if mm:
            a['min'] = arr.min(0).tolist()
            a['max'] = arr.max(0).tolist()
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def image(self, path):
        data = open(path, 'rb').read()
        mime = {'webp': 'image/webp', 'png': 'image/png', 'jpg': 'image/jpeg'}[path.rsplit('.', 1)[-1]]
        self.j['images'].append({'bufferView': self.view(data), 'mimeType': mime})
        self.j['textures'].append({'sampler': 0, 'source': len(self.j['images']) - 1})
        return len(self.j['textures']) - 1

    def material(self, **m):
        self.j['materials'].append(m)
        return len(self.j['materials']) - 1

    def skeleton(self, bones):
        """bones: [(name, parent|None, (x,y,z) world)]"""
        base = len(self.j['nodes'])
        names = [b[0] for b in bones]
        for n, par, pos in bones:
            p = np.array(pos, float) - (np.array(bones[names.index(par)][2], float) if par else 0)
            self.j['nodes'].append({'name': n, 'translation': [round(float(x), 5) for x in p]})
        for i, (n, par, _) in enumerate(bones):
            if par:
                self.j['nodes'][base + names.index(par)].setdefault('children', []).append(base + i)
            else:
                self.j['scenes'][0]['nodes'].append(base + i)
        ibm = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
        for i, b in enumerate(bones):
            ibm[i, 3, :3] = -np.array(b[2])  # column-major: translation in last row
        a = self.acc(ibm.reshape(-1, 16), 'MAT4', None)
        self.j['skins'].append({'joints': [base + i for i in range(len(bones))], 'inverseBindMatrices': a, 'skeleton': base})

    def mesh(self, name, v, n, uv, f, J, W, mat, extra=None):
        prim = {'attributes': {'POSITION': self.acc(v.astype(F), 'VEC3', mm=True), 'NORMAL': self.acc(n.astype(F), 'VEC3'),
                               'TEXCOORD_0': self.acc(uv.astype(F), 'VEC2'),
                               'JOINTS_0': self.acc(J.astype(np.uint8), 'VEC4'), 'WEIGHTS_0': self.acc(W.astype(F), 'VEC4')},
                'material': mat}
        for k, a in (extra or {}).items():
            prim['attributes'][k] = self.acc(a.astype(F), {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[a.shape[1]])
        idx = f.reshape(-1)
        prim['indices'] = self.acc(idx.astype(np.uint16 if len(v) < 65535 else np.uint32), 'SCALAR', 34963)
        self.j['meshes'].append({'name': name, 'primitives': [prim]})
        self.j['nodes'].append({'name': name, 'mesh': len(self.j['meshes']) - 1, 'skin': 0})
        self.j['scenes'][0]['nodes'].append(len(self.j['nodes']) - 1)

    def save(self, path):
        for k in ('images', 'textures', 'materials'):
            if not self.j[k]:
                del self.j[k]
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as o:
            o.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            o.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
            o.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
