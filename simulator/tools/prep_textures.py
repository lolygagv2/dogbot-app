"""Tinted / resized CC0 textures plus original procedural ones -> .cache/tex/*.png"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage
from concurrent.futures import ThreadPoolExecutor

R = os.path.join(os.path.dirname(__file__), '..', '.cache')
SRC, OUT = f'{R}/assets/textures', f'{R}/tex'
os.makedirs(OUT, exist_ok=True)
lin = lambda a: np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srg = lambda a: np.where(a < .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055)


def load(n, m, s):
    return np.asarray(Image.open(f'{SRC}/{n}/{m}.jpg').convert('RGB').resize((s, s), Image.LANCZOS), np.float32) / 255


def save(n, a):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}.png')


def variant(out, src, size=1024, target=None, sat=1., contrast=1., gain=1., rough=None, nor=1., metal=0.):
    """target: desired mean linear colour; keeps the texture's own variation."""
    a = lin(load(src, 'diff', size))
    lum = (a @ [.2126, .7152, .0722])[..., None]
    a = lum + (a - lum) * sat
    m = a.mean((0, 1))
    a = m * np.maximum(a / m, 1e-3) ** contrast
    if target is not None:
        t = lin(np.array([int(target[i:i + 2], 16) for i in (1, 3, 5)]) / 255.)
        a = a / a.mean((0, 1)) * t
    save(out + '_d', srg(a * gain))
    ns = min(size, 1024)
    nn = load(src, 'nor', ns) * 2 - 1
    nn[..., :2] *= nor
    nn /= np.linalg.norm(nn, axis=2, keepdims=True)
    save(out + '_n', nn * .5 + .5)
    try:
        arm = load(src, 'arm', ns // 2)
    except FileNotFoundError:
        r = load(src, 'rough', ns // 2)
        arm = np.stack([np.ones_like(r[..., 0]), r[..., 1], np.zeros_like(r[..., 0])], -1)
    if rough:
        g = arm[..., 1]
        arm[..., 1] = np.clip((g - g.mean()) * rough[1] + rough[0], .04, 1)
    arm[..., 2] = metal
    save(out + '_m', arm)


rng = np.random.default_rng(3)


def noise(s, sigma, seed=0, wrap=True):
    r = np.random.default_rng(seed).random((s, s)).astype(np.float32)
    n = ndimage.gaussian_filter(r, sigma, mode='wrap' if wrap else 'reflect')
    return (n - n.min()) / (n.max() - n.min())


def fb(s, sig, seed=0, o=4):
    a = sum(noise(s, sig / 2 ** i, seed + i) * .5 ** i for i in range(o))
    return (a - a.min()) / (a.max() - a.min())


def nrm(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.


def checker():  # polished black / ivory marble, 2x2 tiles per repeat, veined
    S = 1024
    warp = (fb(S, 90, 5) - .5) * 420 + (fb(S, 24, 9) - .5) * 110
    Y, X = np.mgrid[0:S, 0:S].astype(np.float32)
    v1 = np.abs(np.sin((X + Y + warp) * 2 * np.pi / 512)) ** .5
    v2 = np.abs(np.sin((X - 2 * Y + warp * 1.4) * 2 * np.pi / 1024)) ** .5
    vein = np.clip(1 - np.minimum(v1, v2) * 2.3, 0, 1)
    cloud = fb(S, 60, 21)[..., None]
    white = hexc('#cfc8ba') * (.84 + .22 * cloud) - vein[..., None] * .22
    black = hexc('#15130f') * (.7 + .9 * cloud) + vein[..., None] * hexc('#6b5c40') * .55
    c = ((X // 512).astype(int) + (Y // 512).astype(int)) % 2
    a = np.where(c[..., None] == 0, white, black)
    gx, gy = np.minimum(X % 512, 511 - X % 512), np.minimum(Y % 512, 511 - Y % 512)
    g = np.clip(np.minimum(gx, gy) / 2.5, 0, 1)
    save('checker_d', a * (.35 + .65 * g[..., None]))
    save('checker_n', nrm(np.minimum(np.minimum(gx, gy), 5) / 5 + fb(S, 40, 2) * .3, 1.2))
    dirt = fb(512, 40, 33)
    r = .20 + .22 * dirt + (1 - g[::2, ::2]) * .5
    save('checker_m', np.stack([np.ones_like(r), r, np.zeros_like(r)], -1))


def damask():  # original wallpaper: mirrored foliate motif, aged
    S = 1024
    Y, X = np.mgrid[0:S, 0:S].astype(np.float32) / S
    def motif(x, y):
        x = np.abs(x)
        r, t = np.hypot(x, y), np.arctan2(y, x)
        flame = np.abs(y) < .215 * np.clip(1 - x / .10, 0, 1) ** .6
        inner = np.abs(y) < .15 * np.clip(1 - x / .055, 0, 1) ** .6
        leaf = r < .085 + .075 * np.cos(5 * t - 1.2) ** 2 * (np.cos(t) + .5)
        curl = np.abs(np.hypot(x - .135, np.abs(y) - .13) - .045) < .011
        curl |= np.abs(np.hypot(x - .17, np.abs(y) - .035) - .03) < .009
        dot = np.hypot(x, np.abs(y) - .245) < .018
        return (flame & ~inner) | (leaf & (x > .05) & (np.abs(y) < .2)) | curl | dot
    a = np.zeros((S, S), bool)
    for ox, oy in ((.25, .25), (.75, .75)):
        for sx in (-1, 0, 1):
            for sy in (-1, 0, 1):
                a |= motif(X - ox + sx, Y - oy + sy)
    m = ndimage.gaussian_filter(a.astype(np.float32), 1.1, mode='wrap')[..., None]
    age = fb(S, 130, 8)[..., None]
    st = fb(S, 30, 15)[..., None]
    base, fg = hexc('#27342d'), hexc('#414f39')
    c = (base * (1 - m) + fg * m) * (.62 + .62 * age) * (.88 + .24 * st)
    c = c * (1 - .28 * np.clip(age * 2 - 1.25, 0, 1)) + hexc('#3a2c1a') * .28 * np.clip(age * 2 - 1.25, 0, 1)
    save('damask_d', c)
    save('damask_n', nrm(m[..., 0] * .5 + st[..., 0] * .5, 1.6))
    r = .82 - .28 * m[::2, ::2, 0]
    save('damask_m', np.stack([np.ones_like(r), r, np.zeros_like(r)], -1))


def rug_modern():
    S = 1024
    Y, X = np.mgrid[0:S, 0:S].astype(np.float32) / S
    u, v = X * 6, Y * 8
    d = np.abs((u % 1) - .5) + np.abs((v % 1) - .5)
    line = np.abs(d - .5) < .045
    line |= np.abs(d - .22) < .03
    b = np.minimum(np.minimum(X, 1 - X) * 1.3, np.minimum(Y, 1 - Y))
    a = np.where(line[..., None], hexc('#8d8378'), hexc('#e3dacb'))
    a = np.where((b < .045)[..., None], hexc('#d6cbb9'), a)
    a = np.where(((b > .045) & (b < .052))[..., None], hexc('#8d8378'), a)
    pile = noise(S, 1.1, 4)[..., None]
    big = fb(S, 50, 40)[..., None]
    save('rug_modern_d', a * (.80 + .28 * pile) * (.92 + .14 * big))
    save('rug_modern_n', nrm(noise(S, 1.3, 4) + line * .15, 3))


def rug_persian():
    S = 1024
    Y, X = np.mgrid[0:S, 0:S].astype(np.float32) / S
    x, y = np.abs(X - .5) * 2, np.abs(Y - .5) * 2
    red, navy, gold, ivory = map(hexc, ('#4e1214', '#141a2a', '#8a6a34', '#a8987a'))
    a = np.broadcast_to(red, (S, S, 3)).copy()
    r, t = np.hypot(x * 1.0, y * .8), np.arctan2(y, x)
    fl = (np.sin(x * 92) * np.sin(y * 124) > .55) | (np.abs(np.sin(x * 46 + np.sin(y * 62))) < .10)
    a[fl] = gold * .75
    med = r < .42 + .05 * np.cos(16 * t)
    a[med] = navy
    a[med & (np.cos(r * 130) * np.cos(16 * t) > .35)] = ivory * .8
    a[(np.abs(r - .42 - .05 * np.cos(16 * t)) < .012)] = gold
    a[r < .12 + .03 * np.cos(8 * t)] = red
    b = np.maximum(x, y)
    a[b > .74] = navy
    bd = (b > .78) & (b < .92)
    a[bd & (np.sin(X * 200) * np.sin(Y * 200) > .25)] = red * 1.3
    a[bd & (np.abs(np.sin(X * 100) * np.sin(Y * 100)) > .86)] = gold
    for e in (.75, .935):
        a[np.abs(b - e) < .007] = gold
    wear = fb(S, 70, 77)[..., None]
    pile = noise(S, 1.1, 14)[..., None]
    a = a * (.72 + .36 * pile) * (.72 + .45 * wear)
    save('rug_persian_d', a)
    save('rug_persian_n', nrm(noise(S, 1.3, 14), 3))


def art(i, pal, seed):
    S = 512
    im = Image.new('RGB', (S * 2, S * 2), pal[0])
    d = ImageDraw.Draw(im)
    g = np.random.default_rng(seed)
    for k in range(7):
        c = pal[1 + k % (len(pal) - 1)]
        x, y, r = g.uniform(.1, .9) * 1024, g.uniform(.15, .95) * 1024, g.uniform(110, 330)
        if k % 3 == 0:
            d.ellipse([x - r, y - r, x + r, y + r], fill=c)
        elif k % 3 == 1:
            pts = [(x + r * 1.3 * np.cos(a) * g.uniform(.7, 1.2), y + r * np.sin(a) * g.uniform(.6, 1.2)) for a in np.linspace(0, 6.28, 14)]
            d.polygon(pts, fill=c)
        else:
            d.arc([x - r, y - r, x + r, y + r], g.uniform(0, 180), g.uniform(200, 340), fill=c, width=int(g.uniform(8, 30)))
    im = im.filter(ImageFilter.GaussianBlur(1.6)).resize((S, S), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    a = a * (.93 + .12 * noise(S, 1.0, seed)[..., None]) * (.95 + .08 * fb(S, 20, seed)[..., None])
    save(f'art{i}_d', a)


def books(out, pal, n, seed, gilt):
    """One shelf of original cloth / leather spines."""
    W, H = 1024, 256
    g = np.random.default_rng(seed)
    a = np.zeros((H, W, 3), np.float32) + .01
    x = 0
    while x < W - 6:
        w = int(g.uniform(W / n * .6, W / n * 1.5))
        h = int(H * g.uniform(.74, .985))
        c = hexc(pal[g.integers(len(pal))]) * g.uniform(.75, 1.2)
        xs = np.arange(min(w, W - x))
        sh = .55 + .5 * np.sin(np.pi * (xs + .5) / w) ** .6
        a[H - h:, x:x + w] = c * sh[None, :, None]
        for yy in (.12, .16, .80, .84):
            y0 = H - h + int(h * yy)
            if g.random() < .7:
                a[y0:y0 + 3, x + 1:x + len(sh) - 1] = hexc(gilt) * sh[1:-1, None]
        if g.random() < .75:
            y0 = H - h + int(h * .28)
            for r in range(int(g.integers(2, 5))):
                lw = int(w * g.uniform(.35, .7))
                a[y0 + r * 9:y0 + r * 9 + 4, x + (w - lw) // 2:x + (w + lw) // 2] = hexc(gilt) * .9
        x += w + 1
    save(out + '_d', a * (.9 + .15 * np.random.default_rng(1).random((H, W, 1))))


def crease():  # old canvas / parchment for dust sheets
    h = fb(512, 50, 91) * .7 + np.abs(fb(512, 30, 92) - .5) * 1.2
    save('sheet_n', nrm(h, 7))
    save('sheet_d', hexc('#a39c8d') * (.82 + .25 * fb(512, 60, 93)[..., None]))


jobs = [
    lambda: variant('oak_floor', 'laminate_floor_02', 1024, '#a98660', .9, 1.05, rough=(.42, .5)),
    lambda: variant('herring', 'herringbone_parquet', 1024, '#9c7448', .85, 1.1, rough=(.40, .6)),
    lambda: variant('tile_white', 'long_white_tiles', 512, '#e6e1d6', .4, rough=(.22, .6)),
    lambda: variant('boucle', 'curly_teddy_natural', 512, '#d9cfbf', .45, .75),
    lambda: variant('linen', 'rough_linen', 512, '#c8bdab', .1, 1.0),
    lambda: variant('linen_white', 'rough_linen', 512, '#e6e2da', .05, 1.0),
    lambda: variant('linen_sage', 'rough_linen', 512, '#7d8471', .05, 1.0),
    lambda: variant('linen_clay', 'rough_linen', 512, '#a9684a', .05, 1.0),
    lambda: variant('wool_grey', 'poly_wool_herringbone', 512, '#6d6b68', .2, 1.1),
    lambda: variant('oak', 'oak_veneer_01', 1024, '#b08a5e', .85, 1.0, rough=(.48, .5)),
    lambda: variant('walnut', 'walnut_veneer', 1024, '#6a4a34', .95, 1.25, rough=(.42, .5)),
    lambda: variant('leather', 'brown_leather', 512, '#8a5634', .9, rough=(.45, .6)),
    lambda: variant('mahogany', 'dark_wood', 1024, '#43241a', .75, 1.15, rough=(.36, .7)),
    lambda: variant('panelwood', 'dark_wood', 1024, '#341f16', .65, 1.1, rough=(.40, .7)),
    lambda: variant('dark_planks', 'old_wood_floor', 1024, '#3c2a1e', .9, 1.15, rough=(.45, .7)),
    lambda: variant('velvet_red', 'velour_velvet', 512, '#4a0f14', .9, 1.0),
    lambda: variant('conserv_tile', 'floor_tiles_06', 1024, '#5d5b55', .5, 1.0, rough=(.45, .8)),
    lambda: variant('plaster_old', 'decrepit_wallpaper', 1024, '#6f675a', .5, .7),
    lambda: variant('stone', 'concrete_floor_worn_001', 512, '#77726a', .3, 1.2),
    checker, damask, rug_modern, rug_persian, crease,
    lambda: art(0, ['#e9e1d3', '#b5684a', '#2f3e46', '#d8b483', '#7d8471'], 11),
    lambda: art(1, ['#ddd3c2', '#3d4f58', '#c8a45a', '#9c5b43', '#efe8db'], 12),
    lambda: art(2, ['#2f3b3a', '#d9c7a6', '#a9684a', '#7d8471', '#e9e1d3'], 13),
    lambda: books('books_modern', ['#d9d2c4', '#2f3e46', '#a9684a', '#7d8471', '#1d1d1d', '#c8a45a', '#8a3b2f', '#e9e4da'], 34, 5, '#efe7d6'),
    lambda: books('books_old', ['#3a1512', '#1f2a1e', '#2a1b12', '#14202c', '#4a3520', '#2c2420'], 30, 6, '#9a7a3a'),
]
with ThreadPoolExecutor(12) as ex:
    list(ex.map(lambda f: f(), jobs))
print(len(os.listdir(OUT)), 'textures')
