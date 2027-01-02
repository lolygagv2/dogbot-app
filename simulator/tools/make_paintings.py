"""Original oil paintings for the mansion, made from the simulator's own dog renders and procedural landscapes."""
import numpy as np, os
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
R = os.path.join(os.path.dirname(__file__), '..', '.cache'); O = f'{R}/tex'
def noise(h, w, s, seed):
    n = ndimage.gaussian_filter(np.random.default_rng(seed).random((h, w)), s, mode='wrap'); return ((n - n.min()) / np.ptp(n)).astype(np.float32)
def fb(h, w, s, seed): a = sum(noise(h, w, s / 2 ** i, seed + i) * .5 ** i for i in range(4)); return (a - a.min()) / np.ptp(a)
def oil(a, r=4):  # Kuwahara: flat strokes with crisp borders
    best, bv = None, None
    for dy in (-1, 1):
        for dx in (-1, 1):
            k = dict(size=(r, r, 1), origin=(dy * (r // 2 - 0) // 1 if r > 2 else 0, dx * (r // 2) // 1 if r > 2 else 0, 0))
            k['origin'] = tuple(int(np.clip(o, -(r - 1) // 2 + (r % 2 == 0), (r - 1) // 2)) for o in k['origin'])
            m = ndimage.uniform_filter(a, **k); v = (ndimage.uniform_filter(a * a, **k) - m * m).sum(2, keepdims=True)
            if best is None: best, bv = m, v
            else: best = np.where(v < bv, m, best); bv = np.minimum(v, bv)
    return best
def finish(a, n, seed):
    h, w, _ = a.shape
    a = oil(oil(a, 5), 3); st = noise(h, w, 1.2, seed)[..., None]; a = a * (.86 + .28 * st)
    cr = np.abs(fb(h, w, 26, seed + 9) - .5); a *= (1 - .45 * np.clip(1 - cr * 90, 0, 1))[..., None]
    y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]; a *= np.clip(1.15 - .55 * (x ** 2 + y ** 2), .2, 1)[..., None]
    a = a * np.array([1.75, 1.55, 1.24]) + np.array([.014, .008, .0]); Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f'{O}/paint{n}_d.png')
for i, k in enumerate('abc'):
    im = np.asarray(Image.open(f'{R}/por_{k}.png').convert('RGB').resize((512, 640)), np.float32) / 255; h, w, _ = im.shape
    bgc = im[5, 5]; mask = ndimage.gaussian_filter((np.abs(im - bgc).sum(2) > .035).astype(np.float32), 1.2)[..., None]
    y, x = np.mgrid[0:1:h * 1j, 0:1:w * 1j]; t = fb(h, w, 60, 70 + i)[..., None]
    col = [np.array([.17, .12, .07]), np.array([.08, .12, .10]), np.array([.15, .07, .06])][i]
    bg = col * (.35 + 1.5 * np.exp(-(((x - .6) / .4) ** 2 + ((y - .35) / .4) ** 2)))[..., None] * (.6 + .8 * t)
    a = bg * (1 - mask) + np.clip(im * 1.25, 0, 1) * mask
    d = Image.new('L', (w, h), 0); D = ImageDraw.Draw(d)  # a ruff or sash so they sit for a proper portrait
    D.polygon([(0, h), (w * .1, h * .87), (w * .5, h * .80), (w * .9, h * .87), (w, h)], fill=255)
    m = np.asarray(d.filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255
    cloth = [np.array([.30, .05, .05]), np.array([.05, .09, .18]), np.array([.10, .10, .09])][i] * (.45 + .9 * np.abs(np.sin(x * 26 + y * 9 + t[..., 0] * 7)))[..., None]
    g = (np.abs(y - (.80 + .28 * (x - .5) ** 2) - .012) < .007)[..., None]; cloth = np.where(g, np.array([.55, .40, .16]), cloth); a = a * (1 - m) + cloth * m
    finish(a, i, 40 + i)
for j in range(2):
    h, w = 448, 704; y, x = np.mgrid[0:1:h * 1j, 0:1:w * 1j]; f = fb(h, w, 70, 11 + j); s1 = np.array([.46, .36, .20]) if j == 0 else np.array([.28, .33, .38]); s2 = np.array([.09, .11, .14])
    a = s2 + (s1 - s2) * (np.exp(-((y - .52) / .2) ** 2) * (.6 + .8 * f))[..., None]; hz = .56
    for k in range(4):
        r = hz + k * .09 - .10 * fb(1, w, 60 - k * 9, 31 + k + j * 7)[0]; m = ndimage.gaussian_filter((y > r[None]).astype(np.float32), 1)[..., None]; a = a * (1 - m) + np.array([.12, .12, .07]) * (.9 - k * .2) * (.5 + f[..., None]) * m
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); D = ImageDraw.Draw(im); rg = np.random.default_rng(5 + j)
    if j == 0:  # the house itself, one window lit
        D.polygon([(300, 262), (300, 190), (322, 165), (344, 190), (400, 190), (424, 158), (448, 190), (448, 262)], fill=(20, 17, 14)); D.rectangle([334, 205, 341, 217], fill=(196, 140, 52))
    def tree(px, py, L, ang, d):
        if d == 0 or L < 3: return
        qx, qy = px + L * np.cos(ang), py - L * np.sin(ang); D.line([px, py, qx, qy], fill=(14, 11, 8), width=max(1, int(d * 1.2)))
        for q in (-.5, .1, .55): tree(qx, qy, L * rg.uniform(.6, .8), ang + q + rg.uniform(-.2, .2), d - 1)
    for px in ((90, 610) if j == 0 else (130, 250, 560)): tree(px, 360, rg.uniform(60, 82), 1.57, 6)
    finish(np.asarray(im, np.float32) / 255, 3 + j, 60 + j)
