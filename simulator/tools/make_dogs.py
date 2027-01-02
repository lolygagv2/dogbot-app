"""Original dog models. usage: make_dogs.py pom|dobe OUT_DIR
Pomeranian carries colour MASKS (coat colours are runtime uniforms, so one
mesh serves every Pomeranian); the undead Doberman carries three painted coats.
"""
import sys, os, time
import numpy as np
from PIL import Image
from sculpt import *

which, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
t0 = time.time()


def M(x):
    return lambda s: (s * x[0], *x[1:])


def leg_bones(bones, name, parent, joints):
    for s, sx in (('L', 1), ('R', -1)):
        par = parent
        for j, p in joints:
            bones.append((f'{name}{j}_{s}', par, (sx * p[0], p[1], p[2])))
            par = f'{name}{j}_{s}'


if which == 'pom':
    bones = [('hips', None, (0, .190, -.080)), ('spine', 'hips', (0, .196, -.018)), ('chest', 'spine', (0, .194, .050)),
             ('neck', 'chest', (0, .232, .092)), ('head', 'neck', (0, .288, .122)), ('jaw', 'head', (0, .281, .152)),
             ('ear_L', 'head', (.034, .342, .126)), ('ear_R', 'head', (-.034, .342, .126)),
             ('tail1', 'hips', (0, .222, -.118)), ('tail2', 'tail1', (0, .268, -.128)), ('tail3', 'tail2', (0, .305, -.098)),
             ('tail4', 'tail3', (0, .318, -.055))]
    leg_bones(bones, 'f', 'chest', [('1', (.044, .172, .070)), ('2', (.045, .108, .056)), ('3', (.043, .046, .064)), ('4', (.043, .016, .070))])
    leg_bones(bones, 'h', 'hips', [('1', (.040, .172, -.082)), ('2', (.047, .112, -.054)), ('3', (.043, .060, -.110)), ('4', (.043, .016, -.096))])
    H = .0017
    prims = [
        ell('spine', (0, .194, -.015), (.066, .070, .105), k=.03),
        ell('chest', (0, .190, .050), (.070, .078, .068), k=.03),
        ell('chest', (0, .215, .088), (.062, .062, .050), k=.03),
        ell('hips', (0, .188, -.082), (.066, .066, .056), k=.03),
        cap('neck', (0, .220, .085), (0, .285, .118), .054, .044, k=.03),
        ell('head', (0, .312, .130), (.045, .041, .045), k=.016),
        ell('head', (0, .326, .146), (.032, .023, .026), k=.016),
        ell('head', (.0225, .297, .143), (.025, .025, .028), k=.016, r=None),
        ell('head', (-.0225, .297, .143), (.025, .025, .028), k=.016),
        cap('head', (0, .2975, .165), (0, .2945, .194), .0170, .0112, k=.013),
        ell('head', (.0072, .2915, .192), (.0082, .0072, .0105), k=.006),
        ell('head', (-.0072, .2915, .192), (.0082, .0072, .0105), k=.006),
        ell('head', (0, .3005, .200), (.0078, .0062, .0070), k=.006),
        ell('head', (.0195, .3235, .160), (.0115, .0062, .0095), k=.007),
        ell('head', (-.0195, .3235, .160), (.0115, .0062, .0095), k=.007),
        cap('jaw', (0, .2795, .155), (0, .2790, .187), .0125, .0074, k=.006),
        # tail plume core
        cap('tail1', (0, .215, -.108), (0, .268, -.128), .020, .018, k=.02),
        cap('tail2', (0, .268, -.128), (0, .305, -.098), .018, .016, k=.02),
        cap('tail3', (0, .305, -.098), (0, .318, -.055), .016, .013, k=.02),
        cap('tail4', (0, .318, -.055), (0, .312, -.010), .013, .007, k=.02)]
    left = [
        # ears: thin rounded triangles, cupped forward
        cap('ear_L', (.030, .333, .126), (.0445, .367, .124), .0165, .0050, k=.010, sq=(1, 1, .42)),
        cap('f1_L', (.040, .185, .070), (.045, .108, .056), .032, .0175, k=.02),
        cap('f2_L', (.045, .108, .056), (.043, .046, .064), .0165, .0105, k=.012),
        cap('f3_L', (.043, .046, .064), (.043, .018, .069), .0110, .0105, k=.008),
        ell('f4_L', (.043, .0110, .076), (.0125, .0105, .0165), k=.006),
        cap('h1_L', (.036, .178, -.080), (.047, .112, -.054), .040, .022, k=.02),
        cap('h2_L', (.047, .112, -.054), (.043, .060, -.110), .020, .0110, k=.012),
        cap('h3_L', (.043, .060, -.110), (.043, .018, -.097), .0110, .0100, k=.008),
        ell('h4_L', (.043, .0110, -.089), (.0120, .0105, .0170), k=.006)]
    for o in (-.0068, 0, .0068):
        left += [ell('f4_L', (.043 + o, .0085, .088), (.0042, .0072, .0066), k=.0035),
                 ell('h4_L', (.043 + o, .0085, -.077), (.0042, .0072, .0066), k=.0035)]
    prims += mirror(left)
    EYES, ER = (.0192, .3135, .1665), .0082
    cuts = [ell('head', (0, .2868, .190), (.0165, .0013, .0190), k=.0013),
            ell('head', (.0345, .349, .1385), (.0088, .0155, .0050), r=rot(0, 0, -18), k=.004),
            ell('head', (-.0345, .349, .1385), (.0088, .0155, .0050), r=rot(0, 0, 18), k=.004),
            ell('head', (EYES[0], EYES[1], EYES[2] + .001), (.0088, .0076, .0080), k=.003),
            ell('head', (-EYES[0], EYES[1], EYES[2] + .001), (.0088, .0076, .0080), k=.003)]
    # shorter legs: compress everything below the elbow line
    def wy(y):
        return y * .80 if y < .11 else y - .022
    for pr in prims + cuts:
        for key in ('c', 'a', 'b'):
            if key in pr.a:
                c = pr.a[key]
                pr.a[key] = (c[0], wy(c[1]), c[2])
    bones = [(n, q, (c[0], wy(c[1]), c[2])) for n, q, c in bones]
    EYES = (EYES[0], wy(EYES[1]), EYES[2])
    OFF = .022
    detail = None
    TRIS, SIG, NOSE = 8200, .010, ((0, .2810, .2035), (.0078, .0056, .0050))
    TEETH = []
    TRES = 512
else:
    bones = [('hips', None, (0, .585, -.270)), ('spine', 'hips', (0, .605, -.040)), ('chest', 'spine', (0, .575, .170)),
             ('neck', 'chest', (0, .665, .285)), ('head', 'neck', (0, .865, .400)), ('jaw', 'head', (0, .848, .452)),
             ('ear_L', 'head', (.040, .945, .395)), ('ear_R', 'head', (-.040, .945, .395)),
             ('tail1', 'hips', (0, .620, -.365)), ('tail2', 'tail1', (0, .565, -.455)), ('tail3', 'tail2', (0, .475, -.515)),
             ('tail4', 'tail3', (0, .385, -.545))]
    leg_bones(bones, 'f', 'chest', [('1', (.082, .535, .215)), ('2', (.088, .365, .150)), ('3', (.080, .150, .168)), ('4', (.080, .050, .188))])
    leg_bones(bones, 'h', 'hips', [('1', (.070, .560, -.285)), ('2', (.088, .375, -.205)), ('3', (.080, .205, -.390)), ('4', (.080, .050, -.345))])
    H = .0033
    prims = [
        # deep chest, tucked waist, gaunt flank
        ell('chest', (0, .545, .165), (.096, .148, .150), k=.05),
        ell('chest', (0, .500, .190), (.070, .110, .110), k=.05),
        ell('chest', (0, .655, .150), (.062, .050, .120), k=.05),
        ell('spine', (0, .590, -.040), (.078, .098, .165), k=.05),
        ell('hips', (0, .600, -.250), (.082, .078, .120), k=.05),
        ell('hips', (0, .640, -.170), (.046, .030, .120), k=.04),
        cap('neck', (0, .640, .235), (0, .860, .385), .082, .054, k=.05),
        cap('neck', (0, .590, .275), (0, .800, .395), .050, .034, k=.03),
        ell('head', (0, .898, .425), (.054, .050, .072), k=.025),
        ell('head', (.030, .880, .440), (.030, .034, .046), k=.02),
        ell('head', (-.030, .880, .440), (.030, .034, .046), k=.02),
        ell('head', (.027, .915, .482), (.017, .010, .020), k=.014),
        ell('head', (-.027, .915, .482), (.017, .010, .020), k=.014),
        cap('head', (0, .890, .470), (0, .876, .620), .034, .0225, k=.022, sq=(.88, 1, 1)),
        ell('head', (.0135, .864, .602), (.0135, .0150, .036), k=.010),
        ell('head', (-.0135, .864, .602), (.0135, .0150, .036), k=.010),
        ell('head', (0, .884, .630), (.0165, .0135, .0160), k=.010),
        cap('jaw', (0, .846, .450), (0, .842, .598), .0270, .0150, k=.010, sq=(.9, .85, 1)),
        cap('tail1', (0, .622, -.345), (0, .565, -.455), .024, .015, k=.03),
        cap('tail2', (0, .565, -.455), (0, .475, -.515), .015, .011, k=.01),
        cap('tail3', (0, .475, -.515), (0, .385, -.545), .011, .008, k=.01),
        cap('tail4', (0, .385, -.545), (0, .305, -.548), .008, .0045, k=.01)]
    left = [
        cap('ear_L', (.036, .930, .398), (.055, 1.045, .384), .0270, .0040, k=.014, sq=(1, 1, .34)),
        # shoulder blade + muscle groups
        ell('f1_L', (.072, .580, .195), (.034, .105, .062), r=rot(20, 0, 0), k=.035),
        cap('f1_L', (.080, .520, .215), (.088, .372, .150), .052, .034, k=.03),
        ell('f1_L', (.090, .450, .140), (.024, .070, .036), r=rot(-18, 0, 0), k=.025),
        cap('f2_L', (.088, .372, .150), (.080, .160, .168), .0310, .0175, k=.02),
        ell('f2_L', (.091, .315, .166), (.018, .060, .024), k=.02),
        cap('f3_L', (.080, .158, .168), (.080, .052, .186), .0185, .0170, k=.01),
        ell('f4_L', (.080, .030, .204), (.0270, .0240, .0360), k=.012),
        ell('h1_L', (.066, .540, -.265), (.046, .120, .088), r=rot(-12, 0, 0), k=.04),
        cap('h1_L', (.070, .500, -.265), (.088, .378, -.205), .060, .036, k=.03),
        cap('h2_L', (.088, .378, -.205), (.080, .210, -.385), .0350, .0155, k=.02),
        ell('h2_L', (.087, .330, -.265), (.022, .060, .032), r=rot(45, 0, 0), k=.02),
        cap('h3_L', (.080, .208, -.388), (.080, .052, -.348), .0165, .0165, k=.01),
        ell('h3_L', (.080, .208, -.400), (.0130, .0190, .0140), k=.012),
        ell('h4_L', (.080, .028, -.326), (.0250, .0230, .0360), k=.012)]
    for o in (-.0165, -.0055, .0055, .0165):
        zz = .006 if abs(o) < .01 else 0
        left += [ell('f4_L', (.080 + o, .019, .232 + zz), (.0078, .0150, .0150), k=.006),
                 ell('h4_L', (.080 + o, .018, -.298 + zz), (.0074, .0140, .0150), k=.006)]
    # ribs: thin ridges following the chest wall
    for i in range(6):
        z = .105 - i * .036
        left.append(cap('chest' if i < 3 else 'spine', (.083 - i * .0015, .625, z), (.080 - i * .004, .500 + i * .014, z + .030), .0085, .0062, k=.016))
        left[-1].a['mir'] = True
    prims += mirror(left)
    EYES, ER = (.0285, .9005, .4905), .0125
    cuts = [ell('head', (0, .8555, .575), (.060, .0036, .098), k=.0035),
            ell('head', (.0435, .985, .406), (.0150, .050, .0085), r=rot(0, 0, -11), k=.006),
            ell('head', (-.0435, .985, .406), (.0150, .050, .0085), r=rot(0, 0, 11), k=.006),
            ell('head', (EYES[0] + .003, EYES[1], EYES[2] + .003), (.0145, .0105, .0135), k=.004),
            ell('head', (-EYES[0] - .003, EYES[1], EYES[2] + .003), (.0145, .0105, .0135), k=.004),
            # sunken temples and cheeks
            ell('head', (.066, .905, .470), (.020, .022, .034), k=.02),
            ell('head', (-.066, .905, .470), (.020, .022, .034), k=.02)]

    def detail(p):
        # corded muscle / weathered skin
        q = p * np.array([1, .45, 1], F)
        return (vnoise(q, 34, 3) - .5) * .0045 + (vnoise(p, 120, 5) - .5) * .0014
    TRIS, SIG, NOSE = 11000, .020, ((0, .8900, .6415), (.0145, .0110, .0085))
    TEETH = []
    for s in (1, -1):
        TEETH += [('head', (s * .0135, .8600, .6170), (s * .0155, .8385, .6200), .0042),
                  ('jaw', (s * .0105, .8500, .6050), (s * .0125, .8690, .6090), .0036)]
        for k_, z in enumerate((.598, .582, .566, .548, .530)):
            TEETH += [('head', (s * (.0165 + k_ * .0016), .8605, z), (s * (.0175 + k_ * .0016), .8500, z - .001), .0040),
                      ('jaw', (s * (.0135 + k_ * .0018), .8500, z - .006), (s * (.0145 + k_ * .0018), .8590, z - .007), .0036)]
        for k_, x in enumerate((.0022, .0066)):
            TEETH += [('head', (s * x, .8605, .6290 - k_ * .002), (s * x, .8510, .6305 - k_ * .002), .0026),
                      ('jaw', (s * x, .8495, .6120 - k_ * .002), (s * x, .8575, .6140 - k_ * .002), .0023)]
    TRES = 1024

v, f = grid_mesh(prims, cuts, H, detail)
print('marched', v.shape, f.shape, round(time.time() - t0, 1))
# keep more density on the head: decimate body and head budgets together but
# protect the face by scaling it up during simplification
names = [b[0] for b in bones]
hz = dict((b[0], np.array(b[2])) for b in bones)['neck']
ax_ = hz
scale = np.ones(len(v))
d = (v - hz) @ (np.array(hz_dir := (np.array(dict((b[0], b[2]) for b in bones)['head']) - hz)) / np.linalg.norm(hz_dir))
L = np.linalg.norm(hz_dir)
boost = 1 + 1.1 * sstep(L * .6, L * 1.3, d)
v2, f2 = decimate(np.c_[v[:, 0] * boost, hz[1] + (v[:, 1] - hz[1]) * boost, hz[2] + (v[:, 2] - hz[2]) * boost], f, TRIS)
# invert the warp by nearest lookup on the dense mesh
from scipy.spatial import cKDTree
warped = np.c_[v[:, 0] * boost, hz[1] + (v[:, 1] - hz[1]) * boost, hz[2] + (v[:, 2] - hz[2]) * boost]
dist, idx = cKDTree(warped).query(v2)
v2 = v[idx].astype(F)
ok = (f2[:, 0] != f2[:, 1]) & (f2[:, 1] != f2[:, 2]) & (f2[:, 0] != f2[:, 2])
f2 = f2[ok]
uq, inv = np.unique(idx, return_inverse=True)
v2, f2 = v[uq], inv[f2]
ok = (f2[:, 0] != f2[:, 1]) & (f2[:, 1] != f2[:, 2]) & (f2[:, 0] != f2[:, 2])
f2 = f2[ok]
n2 = grad(prims, cuts, v2, detail)
print('decimated', v2.shape, f2.shape, round(time.time() - t0, 1))
sk_prims = [p for p in prims]
J, W = skin(sk_prims, bones, v2, f2, SIG)
# the mouth slit must separate cleanly: hard-assign lips to head or jaw
m, fi, uv = unwrap(v2, f2, n2, TRES)
v3, n3, J3, W3 = v2[m], n2[m], J[m], W[m]
print('unwrapped', v3.shape, round(time.time() - t0, 1))

P = dict((b[0], np.array(b[2], F)) for b in bones)


def tangent(c, n):
    c = c - (c * n).sum(1, keepdims=True) * n
    return c


if which == 'pom':
    x, y, z = v3.T
    y = y + OFF  # regions below are authored in the unwarped frame
    q3 = np.c_[x, y, z]
    ln = np.full(len(v3), .040, F)
    ruff = np.exp(-(((q3 - [0, .235, .088]) / [.10, .062, .065]) ** 2).sum(1))
    ln += .030 * ruff
    ln += .016 * np.exp(-(((q3 - [0, .15, -.10]) / [.07, .05, .05]) ** 2).sum(1))
    ln += .012 * np.exp(-(((q3 - [0, .130, .03]) / [.07, .03, .09]) ** 2).sum(1))
    tail = W3 * np.isin(J3, [names.index(q) for q in ('tail1', 'tail2', 'tail3', 'tail4')])
    tw = tail.sum(1)
    ln = ln * (1 - tw) + .068 * tw
    legf = sstep(.130, .085, y)
    ln = ln * (1 - legf) + .0100 * legf
    back = sstep(.055, .035, z) * sstep(-.13, -.10, z)
    ln = np.where(v3[:, 1] < .020, np.minimum(ln, .0050), ln)
    face = sstep(.122, .152, z) * sstep(.262, .276, y)
    ln = ln * (1 - face) + .0095 * face
    ax3 = np.c_[np.abs(x), y, z]
    cheek = np.exp(-(((ax3 - [.042, .290, .126]) / [.018, .026, .020]) ** 2).sum(1))
    ln += .026 * cheek
    crown = np.exp(-(((q3 - [0, .352, .115]) / [.035, .016, .028]) ** 2).sum(1))
    ln += .006 * crown
    muz = sstep(.162, .176, z) * (y > .262)
    ln = ln * (1 - muz) + .0028 * muz
    eye = np.minimum(np.linalg.norm(v3 - EYES, axis=1), np.linalg.norm(v3 - np.array(EYES) * [-1, 1, 1], axis=1))
    ln *= sstep(.0065, .015, eye)
    ear = (W3 * np.isin(J3, [names.index('ear_L'), names.index('ear_R')])).sum(1)
    ln = ln * (1 - ear) + .0115 * ear
    inner = ear * sstep(.35, .7, n3[:, 2])
    ln *= 1 - .75 * inner
    nose = np.linalg.norm(v3 - np.array(NOSE[0]), axis=1)
    ln *= sstep(.006, .011, nose)
    slit = np.abs(y - .2868) + 100 * (z < .171) + 100 * (np.abs(x) > .0165)
    mouth = sstep(.0026, .0010, slit)
    ln *= 1 - mouth
    comb = np.zeros_like(v3) + [0, -.50, -.75]
    comb = comb * (1 - ruff[:, None]) + ruff[:, None] * (np.c_[x * 7, np.full(len(x), -.62), np.full(len(x), .05)])
    comb = np.where((tw > .4)[:, None], np.c_[x * 14, np.full(len(x), .10), np.full(len(x), -.55)], comb)
    hdm = (y > .268) & (z > .09)
    comb = np.where(hdm[:, None], np.c_[x * 16, (y - .318) * 8, np.full(len(x), -.85)], comb)
    comb = np.where((ear > .5)[:, None], np.tile([0, .8, -.3], (len(x), 1)) + np.c_[np.sign(x) * .3, x * 0, x * 0], comb)
    comb = tangent(comb, n3)
    comb /= np.maximum(np.linalg.norm(comb, axis=1, keepdims=True), .3)
    fur = np.c_[comb, ln].astype(F)
    # masks: R accent colour (ears, back, crown, muzzle sides), G bare/dark skin, B inner-ear pink
    pos, mask = raster_uv(uv, fi, np.c_[v3, n3, ear, inner, eye, mouth, nose, tw], TRES)
    p = pos[..., :3]
    px, py, pz = p[..., 0], p[..., 1] + OFF, p[..., 2]
    nz = fbm(p, 60, 4)
    acc = .55 * pos[..., 6] + .5 * sstep(.20, .28, py) * sstep(.02, -.10, pz) * (1 - pos[..., 11]) + .25 * sstep(.335, .35, py)
    acc = np.clip(acc * (0.6 + .8 * nz), 0, 1)
    dark = np.maximum(sstep(.0112, .0088, pos[..., 8]), pos[..., 9])
    dark = np.maximum(dark, sstep(.0095, .0070, pos[..., 10]))
    pads = sstep(.0040, .0018, p[..., 1])
    dark = np.maximum(dark, pads)
    img = np.stack([acc, dark, pos[..., 7]], -1)
    img = dilate(img, mask)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(f'{out}/pom_mask.png')
    texs = [f'{out}/pom_mask.png']
else:
    x, y, z = v3.T
    ln = np.full(len(v3), .0075, F)
    face = sstep(.44, .52, z) * (y > .8)
    ln = ln * (1 - face) + .0022 * face
    ln = np.where(y < .1, .002, ln)
    hackle = np.exp(-(x / .022) ** 2) * sstep(.60, .66, y) * sstep(.47, .3, z)
    ln += .016 * hackle
    eye = np.minimum(np.linalg.norm(v3 - EYES, axis=1), np.linalg.norm(v3 - np.array(EYES) * [-1, 1, 1], axis=1))
    ln *= sstep(.011, .024, eye)
    nose = np.linalg.norm(v3 - np.array(NOSE[0]), axis=1)
    ln *= sstep(.012, .022, nose)
    slit = np.abs(y - .8555) + 100 * (z < .485) + 100 * (np.abs(x) > .05)
    mouth = sstep(.0085, .0030, slit)
    ln *= 1 - mouth
    ear = (W3 * np.isin(J3, [names.index('ear_L'), names.index('ear_R')])).sum(1)
    inner = ear * sstep(.3, .7, n3[:, 2])
    ln = ln * (1 - ear * .7)
    comb = np.zeros_like(v3) + [0, -.35, -1]
    comb = np.where(((y < .45))[:, None], np.tile([0, -1, -.1], (len(x), 1)), comb)
    comb = tangent(comb, n3)
    comb /= np.maximum(np.linalg.norm(comb, axis=1, keepdims=True), .3)
    fur = np.c_[comb, ln].astype(F)
    pos, mask = raster_uv(uv, fi, np.c_[v3, n3, ear, inner, eye, mouth, nose, hackle], TRES)
    p = pos[..., :3]
    px, py, pz = p[..., 0], p[..., 1], p[..., 2]
    ax = np.abs(px)
    # classic tan points: brows, muzzle sides, chest patches, lower legs, under tail
    def blob(c, s):
        return np.exp(-((((np.stack([ax, py, pz], -1) - c) / s) ** 2).sum(-1)))
    tan = np.maximum.reduce([
        1.3 * blob([.022, .925, .495], [.011, .010, .012]), sstep(.50, .545, pz) * sstep(.882, .868, py) * (py > .8),
        blob([.045, .865, .47], [.03, .028, .035]), 1.2 * blob([.045, .505, .305], [.032, .035, .045]),
        sstep(.235, .165, py), sstep(.34, .27, py) * sstep(.088, .070, ax) * .9,
        blob([0, .59, -.385], [.03, .03, .03]), blob([0, .76, .42], [.035, .05, .05])])
    tan = np.clip(tan * (.75 + .5 * fbm(p, 40, 3, 2)), 0, 1)
    low = fbm(p, 9, 4, 11)
    grime = fbm(p, 22, 4, 21)
    fine = fbm(p, 150, 3, 31)
    texs = []
    scars = {
        'a': [((.05, .93, .50), (.035, .87, .56), .0050), ((.10, .60, .22), (.10, .49, .12), .0085), ((-.095, .62, .05), (-.09, .52, .10), .008)],
        'b': [((-.045, .94, .47), (-.03, .86, .57), .0055), ((-.10, .55, .25), (-.10, .46, .14), .009), ((.085, .66, -.10), (.09, .57, -.02), .007), ((.05, .74, .33), (.06, .66, .30), .008)],
        'c': [((.0, .945, .46), (.022, .895, .575), .0045), ((.09, .58, -.28), (.10, .46, -.22), .009), ((-.085, .60, -.06), (-.09, .50, .03), .0085)]}
    for vi, (key, sc) in enumerate(scars.items()):
        o = 100 * (vi + 1)
        base = np.array([[.030, .027, .026], [.050, .034, .026], [.060, .060, .066]][vi])   # black, rust-brown, blue-grey
        tanc = np.array([[.30, .15, .065], [.32, .17, .085], [.27, .20, .15]][vi])
        skinc = np.array([[.235, .185, .170], [.255, .185, .160], [.215, .195, .190]][vi])
        bald = sstep([.575, .56, .55][vi], [.625, .61, .605][vi], fbm(p, 11, 4, o) + .10 * (fine - .5))
        bald = np.maximum(bald, .8 * sstep(.60, .66, fbm(p, 26, 3, o + 9)) * sstep(.1, .3, py))
        bald *= 1 - .7 * sstep(.47, .54, pz) * (py > .8)
        col = base * (1 - tan[..., None]) + tanc * tan[..., None]
        col = col * (.65 + .7 * fine[..., None]) * (.8 + .5 * low[..., None])
        veins = sstep(.03, .0, np.abs(fbm(p, 30, 3, o + 5) - .5)) * .35
        sk = skinc * (.62 + .75 * grime[..., None]) * np.array([1, .93, .92])
        sk = sk * (1 - veins[..., None] * np.array([.45, .55, .35]))
        mott = sstep(.52, .66, fbm(p, 17, 3, o + 31))[..., None]
        sk = sk * (1 - .35 * mott) + np.array([.14, .15, .12]) * .35 * mott
        b = bald[..., None]
        col = col * (1 - b) + sk * b
        h = .5 + .25 * (fine - .5) + .30 * (grime - .5) * bald - .15 * bald
        fl = 1 - bald
        for A, B, r in sc:
            A, B = np.array(A), np.array(B)
            q = p - A
            tt = np.clip((q @ (B - A)) / ((B - A) @ (B - A)), 0, 1)
            dd = np.linalg.norm(q - tt[..., None] * (B - A), axis=-1) + (fine - .5) * .006
            edge = sstep(r * 2.4, r, dd)
            core = sstep(r, r * .35, dd)
            col = col * (1 - .8 * edge[..., None]) + np.array([.30, .17, .15]) * .8 * edge[..., None]
            col = col * (1 - .75 * core[..., None]) + np.array([.42, .31, .28]) * .75 * core[..., None]
            h += .22 * edge - .30 * core
            fl *= 1 - edge
        gums = pos[..., 9]
        col = col * (1 - gums[..., None]) + np.array([.060, .022, .022]) * gums[..., None]
        eyed = sstep(.024, .012, pos[..., 8])
        col = col * (1 - .75 * eyed[..., None]) + np.array([.055, .028, .026]) * .75 * eyed[..., None]
        innr = pos[..., 7][..., None]
        col = col * (1 - .7 * innr) + np.array([.17, .105, .095]) * .7 * innr
        fl *= (1 - gums) * (1 - .8 * pos[..., 7]) * sstep(.008, .02, pos[..., 8])
        rough = .78 + .15 * fl - .55 * gums - .30 * eyed
        srgb = np.where(col < .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-5) ** (1 / 2.4) - .055)
        A_ = dilate(np.clip(srgb, 0, 1), mask)
        B_ = dilate(np.stack([np.clip(h, 0, 1), np.clip(rough, .2, 1), np.clip(fl, 0, 1)], -1), mask)
        Image.fromarray((A_ * 255).astype(np.uint8)).save(f'{out}/dobe_{key}_col.webp', quality=86)
        Image.fromarray((B_ * 255).astype(np.uint8)).save(f'{out}/dobe_{key}_hrf.webp', quality=88)
    print('painted', round(time.time() - t0, 1))

g = Glb()
g.skeleton(bones)
mat = g.material(name='coat', pbrMetallicRoughness={'roughnessFactor': .9, 'metallicFactor': 0})
g.mesh('body', v3, n3, uv, fi, J3, W3, mat, {'_FUR': fur})


def rigid(bone, parts, name, material):
    V, N, U, FA, o = [], [], [], [], 0
    Js = []
    for bn, (a, b, c, d_) in parts:
        V.append(a); N.append(b); U.append(c); FA.append(d_ + o); o += len(a)
        Js.append(np.full(len(a), names.index(bn)))
    V, N, U, FA, Js = map(np.concatenate, (V, N, U, FA, Js))
    JJ = np.zeros((len(V), 4), np.uint8); JJ[:, 0] = Js
    WW = np.zeros((len(V), 4), F); WW[:, 0] = 1
    g.mesh(name, V, N, U, FA, JJ, WW, material)


em = g.material(name='eye', pbrMetallicRoughness={'roughnessFactor': .05, 'metallicFactor': 0})
rigid('head', [('head', sphere(EYES, ER, 18, 12)), ('head', sphere((-EYES[0], *EYES[1:]), ER, 18, 12))], 'eyes', em)
nm = g.material(name='nose', pbrMetallicRoughness={'baseColorFactor': [.012, .010, .011, 1], 'roughnessFactor': .32, 'metallicFactor': 0})
rigid('head', [('head', sphere(NOSE[0], NOSE[1], 14, 10))], 'nose', nm)
if TEETH:
    tm = g.material(name='teeth', pbrMetallicRoughness={'baseColorFactor': [.56, .47, .30, 1], 'roughnessFactor': .28, 'metallicFactor': 0})
    rigid('head', [(b, cone(a, c, r)) for b, a, c, r in TEETH], 'teeth', tm)
# tongue
s = 1 if which == 'pom' else 2.9
tg = g.material(name='tongue', pbrMetallicRoughness={'baseColorFactor': [.50, .13, .14, 1] if which == 'pom' else [.16, .07, .09, 1], 'roughnessFactor': .35, 'metallicFactor': 0})
c = (0, .2612, .177) if which == 'pom' else (0, .8500, .545)
rigid('jaw', [('jaw', sphere(c, (.0062 * s, .0017 * s, .0165 * s), 12, 8))], 'tongue', tg)
g.save(f'{out}/{which}.glb')
print('saved', os.path.getsize(f'{out}/{which}.glb') // 1024, 'KB', round(time.time() - t0, 1), 's; tris', len(fi))
