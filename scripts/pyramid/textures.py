"""Bake the pyramid's tiling materials, carved relief maps and inscriptions.

Scanned CC0 stone (Poly Haven, ambientCG) is graded towards the concept art, then
combined with procedural joints, gold inlay and carved ornament. Colour maps are
WebP; their alpha channel is a polish/metal mask read by the runtime shader.
"""
import io
import json
import math
import os
import sys
import urllib.request
import zipfile

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'assets', 'pyramid')
CACHE = os.environ.get('PYRAMID_CACHE', '/tmp/pyramid-src')
AGENT = {'User-Agent': 'vr-glide-build'}

POLYHAVEN = ['medieval_wall_01']
AMBIENTCG = ['Marble006', 'Marble014', 'Marble015', 'Marble016']
CINZEL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf'

GOLD = np.array([0.80, 0.56, 0.22])


# ---------------------------------------------------------------- sources
def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90).read()


def ensure_sources():
    os.makedirs(CACHE, exist_ok=True)
    for name in POLYHAVEN:
        if os.path.exists(f'{CACHE}/{name}-nor.jpg'):
            continue
        files = json.loads(fetch('https://api.polyhaven.com/files/' + name))
        for key, short in (('Diffuse', 'col'), ('Displacement', 'disp'), ('nor_gl', 'nor')):
            open(f'{CACHE}/{name}-{short}.jpg', 'wb').write(fetch(files[key]['2k']['jpg']['url']))
    for name in AMBIENTCG:
        if os.path.exists(f'{CACHE}/{name}-col.jpg'):
            continue
        pack = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={name}_2K-JPG.zip')))
        for member in pack.namelist():
            if '_Color' in member:
                open(f'{CACHE}/{name}-col.jpg', 'wb').write(pack.read(member))
    if not os.path.exists(f'{CACHE}/Cinzel.ttf'):
        open(f'{CACHE}/Cinzel.ttf', 'wb').write(fetch(CINZEL))


def src(name, size, gray=False):
    im = Image.open(f'{CACHE}/{name}.jpg').convert('L' if gray else 'RGB').resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255.0


# ---------------------------------------------------------------- helpers
def lum(c):
    return c @ np.array([0.299, 0.587, 0.114], np.float32)


def grade(col, tint, sat=0.35, contrast=1.0, mean=0.5):
    """Desaturate a scan, re-centre its brightness and push it towards a tint."""
    l = lum(col)
    flat = l[..., None]
    c = flat + (col - flat) * sat
    c = c / max(1e-4, l.mean())
    c = 1 + (c - 1) * contrast
    return np.clip(c * mean * np.asarray(tint), 0, 1)


def noise(size, cells, seed, octaves=4):
    """Tiling fractal noise in 0..1."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = cells * 2 ** o
        if n > size // 2:
            break
        g = rng.random((n, n)).astype(np.float32)
        z = ndi.zoom(np.pad(g, 3, mode='wrap'), size / n, order=3, grid_mode=True, mode='grid-wrap')
        p = int(round(3 * size / n))
        out += amp * z[p:p + size, p:p + size]
        total += amp
        amp *= 0.5
    out /= total
    return np.clip((out - out.min()) / (out.max() - out.min()), 0, 1)


def blur(a, s):
    return ndi.gaussian_filter(a, s, mode='wrap')


def normals(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def cavity(height, radius, k):
    """Cheap ambient occlusion for relief: darker where lower than its surroundings."""
    return np.clip(1 - k * np.clip(blur(height, radius) - height, 0, 1), 0.12, 1)


def save(name, rgb, alpha=None, quality=88, size=None):
    a = np.clip(rgb, 0, 1)
    if alpha is not None:
        a = np.concatenate([a, np.clip(alpha, 0, 1)[..., None]], -1)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA' if alpha is not None else 'RGB')
    if size:
        im = im.resize(size if isinstance(size, tuple) else (size, size), Image.LANCZOS)
    im.save(os.path.join(OUT, name + '.webp'), quality=quality, method=5, exact=True)


def canvas(w, h, ss=2):
    im = Image.new('L', (w * ss, h * ss), 0)
    return im, ImageDraw.Draw(im), ss


def down(im, w, h):
    return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255.0


# ---------------------------------------------------------------- stone
def stone():
    n = 2048
    scan = src('medieval_wall_01-col', n)
    sdisp = src('medieval_wall_01-disp', n, True)
    base = grade(scan, (1.0, 0.94, 0.84), sat=0.42, contrast=0.9, mean=0.60)
    rough = blur(sdisp, 1.2)
    grime = noise(n, 3, 5, 5)

    # Ashlar: 8 courses across an 8-unit tile, irregular block lengths, worn arrises.
    rng = np.random.default_rng(11)
    course = n // 8
    dist = np.full((n, n), 1e3, np.float32)
    tone = np.ones((n, n), np.float32)
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    wob = (noise(n, 10, 8, 3) - 0.5) * 13
    for r in range(8):
        cuts = np.sort((np.array([0, .21, .46, .66, .84]) + rng.uniform(-.035, .035, 5) + rng.random()) % 1.0) * n
        band = slice(r * course, (r + 1) * course)
        yy = ys[band] - r * course
        d = np.minimum(yy, course - 1 - yy)
        x = xs[band]
        for i, c in enumerate(cuts):
            dx = np.abs((x - c + n / 2) % n - n / 2)
            d = np.minimum(d, dx)
            nx = cuts[(i + 1) % len(cuts)]
            tone[band][((x - c) % n) < ((nx - c) % n)] = rng.uniform(0.86, 1.10)
        dist[band] = d
    d = dist + wob * 0.5
    joint = np.clip(1 - d / 5.0, 0, 1)
    arris = np.clip(d / 20.0, 0, 1) ** 0.6
    h = arris * 0.5 + rough * 0.8 * arris
    col = base * tone[..., None] * (0.80 + 0.28 * grime[..., None])
    col *= (0.45 + 0.55 * arris)[..., None] * (1 - 0.45 * joint)[..., None]
    warm = np.clip(noise(n, 5, 21, 4) * 2 - 1.05, 0, 1)[..., None]
    col = col * (1 - warm * 0.35) + col * np.array([1.12, 0.92, 0.66]) * warm * 0.35
    save('stone', col, None, 82)
    save('stone-n', normals(blur(h, 0.8), 9), None, 86, 1024)

    # The same limestone without joints, for mouldings and sculpture.
    col = base * (0.74 + 0.36 * grime[..., None]) * cavity(rough, 14, 2.2)[..., None]
    save('carved', col, None, 84, 1024)
    save('carved-n', normals(blur(rough, 1.6), 9), None, 86, 1024)


def marbles():
    n = 1024
    # Cream marble whose veins are leafed with gold, as in the colonnade art.
    m = src('Marble014-col', n)
    l = lum(m)
    vein = np.clip((blur(l, 24) - l) * 5.0, 0, 1)
    cream = grade(m, (1.0, 0.915, 0.765), sat=0.30, contrast=0.45, mean=0.80)
    cream = cream * (1 - vein[..., None] * 0.55) + np.array([0.70, 0.52, 0.27]) * vein[..., None] * 0.55
    save('cream', cream, vein * 0.5, 86)
    # Luminous alabaster for the chimney ribbons.
    big = src('Marble014-col', n)
    bl = lum(big)
    glow = np.clip((blur(bl, 18) - bl) * 7, 0, 1)
    ala = grade(big, (1.0, 0.91, 0.76), sat=0.25, contrast=0.35, mean=0.80)
    ala = ala + glow[..., None] * np.array([0.22, 0.18, 0.11])
    save('alabaster', ala, glow, 86)
    # Warm plaster-limestone for the Hall of Ma'at.
    p = grade(src('Marble015-col', n), (1.0, 0.90, 0.73), sat=0.4, contrast=1.2, mean=0.74)
    g = noise(n, 4, 40, 6)
    p *= (0.86 + 0.2 * g)[..., None]
    save('plaster', p, None, 84)
    save('plaster-n', normals(noise(n, 24, 41, 4) * 0.5, 5), None, 84, 512)
    # Obsidian: near black, with the faintest grey-gold veining.
    o = src('Marble016-col', n)
    ol = lum(o)
    v = np.clip((ol - blur(ol, 20)) * 1.5, 0, 1)
    ob = np.array([0.030, 0.031, 0.036]) * (0.7 + 0.8 * noise(n, 5, 50, 5))[..., None]
    ob = ob + v[..., None] * np.array([0.11, 0.095, 0.07])
    save('obsidian', ob, None, 86)


def gold():
    n = 512
    streak = blur(noise(n, 64, 60, 2), 0.6) * 0.5 + ndi.gaussian_filter1d(np.random.default_rng(1).random((n, n)), 18, axis=1, mode='wrap') * 1.6 - 0.55
    worn = noise(n, 5, 61, 5)
    col = GOLD * (0.82 + 0.22 * np.clip(streak, 0, 1) + 0.16 * (worn - 0.5))[..., None]
    col = col * (1 - np.clip(worn * 2 - 1.35, 0, 1)[..., None] * 0.5)
    save('gold', col, None, 86)


# ---------------------------------------------------------------- inlaid floors
def lines_mask(w, h, segs, circles=()):
    """Inlay mask plus distance-softened groove, wrapping at the tile edges."""
    im, d, ss = canvas(w, h, 2)
    for x0, y0, x1, y1, t in segs:
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                d.line([((x0 + ox) * w * ss, (y0 + oy) * h * ss), ((x1 + ox) * w * ss, (y1 + oy) * h * ss)], fill=255, width=max(1, round(t * w * ss)))
    for cx, cy, r, t in circles:
        rr = r * w * ss
        d.ellipse([cx * w * ss - rr, cy * h * ss - rr, cx * w * ss + rr, cy * h * ss + rr], outline=255, width=max(1, round(t * w * ss)))
    return down(im, w, h)


def inlay(name, ground, mask, joints, wear_seed, polish=0.86, gold_gain=1.0, size=None, q=86):
    n = mask.shape[0]
    wear = noise(n, 12, wear_seed, 4)[:, :mask.shape[1]] if mask.shape[0] == mask.shape[1] else np.ones_like(mask) * 0.6
    g = mask * (0.72 + 0.4 * wear)
    col = ground * (1 - 0.5 * joints)[..., None]
    rim = np.clip(blur(mask, 2.0) - mask, 0, 1)
    col = col * (1 - 0.6 * rim)[..., None]
    col = col * (1 - np.clip(g, 0, 1))[..., None] + (GOLD * gold_gain) * np.clip(g, 0, 1)[..., None]
    # alpha: 0..0.5 stone polish, 0.5..1 gold
    alpha = np.where(mask > 0.4, 0.5 + 0.5 * np.clip(mask, 0, 1), 0.5 * polish * (0.72 + 0.28 * noise(n, 6, wear_seed + 1, 4)[:, :mask.shape[1]]) * (1 - joints))
    save(name, col, alpha, q, size)


def star_segments(t):
    """Interlocking diagonal strapwork: the triangulated star field in the nave floor."""
    s = []
    for a, b in (((0, 0), (1, 1)), ((1, 0), (0, 1)), ((.5, 0), (0, .5)), ((.5, 0), (1, .5)), ((0, .5), (.5, 1)), ((1, .5), (.5, 1)),
                 ((0, 0), (.5, 1)), ((.5, 1), (1, 0)), ((0, 1), (.5, 0)), ((.5, 0), (1, 1)), ((0, .25), (1, .25)), ((0, .75), (1, .75)),
                 ((.25, 0), (.25, 1)), ((.75, 0), (.75, 1))):
        s.append((*a, *b, t))
    return s


def floors():
    n = 2048
    dark = src('Marble006-col', n)
    dl = lum(dark)
    black = np.array([0.026, 0.027, 0.032]) * (0.65 + 0.8 * noise(n, 6, 70, 5))[..., None] + np.clip(dl - 0.10, 0, 1)[..., None] * np.array([0.12, 0.11, 0.09])
    seg = star_segments(0.0042)
    seg += [(x + .008, y, x2 + .008, y2, 0.0015) for x, y, x2, y2, _ in seg]
    m = lines_mask(n, n, seg)
    k = np.arange(n) % (n // 8)
    j1 = (np.minimum(k, n // 8 - k) < 1.6).astype(np.float32)
    joints = np.maximum(j1[None, :], j1[:, None])
    inlay('floor-nave', black, m, joints, 71)

    # Square black flags with a sparse gold grid for the crossing, rotunda and aqueduct.
    seg = [(0, .5, 1, .5, .0035), (.5, 0, .5, 1, .0035), (0, .515, 1, .515, .0014), (.515, 0, .515, 1, .0014)]
    inlay('floor-flag', black, lines_mask(n, n, seg), joints, 73, size=1024)

    cream = src('Marble014-col', n)
    l = lum(cream)
    vein = np.clip((blur(l, 30) - l) * 4.0, 0, 1)
    ground = grade(cream, (1.0, 0.915, 0.76), sat=0.3, contrast=0.4, mean=0.76)
    ground = ground * (1 - vein[..., None] * 0.4) + np.array([0.66, 0.50, 0.27]) * vein[..., None] * 0.4
    seg = [(0, 0, 1, 1, .0030), (1, 0, 0, 1, .0030), (.5, 0, 0, .5, .0030), (.5, 0, 1, .5, .0030), (0, .5, .5, 1, .0030), (1, .5, .5, 1, .0030), (0, 0, 1, 0, .003), (0, 0, 0, 1, .003)]
    inlay('floor-cream', ground, lines_mask(n, n, seg), joints * 0.5, 75, polish=0.8, gold_gain=0.92)


def maat_floor():
    """One unique plan for the hall: perimeter bands and the measuring mandala."""
    n = 2048
    im, d, ss = canvas(n, n, 2)
    s = n * ss
    c = s / 2

    def ring(r, t):
        d.ellipse([c - r * s, c - r * s, c + r * s, c + r * s], outline=255, width=max(1, round(t * s)))
    for r, t in ((.205, .0040), (.196, .0012), (.158, .0026), (.115, .0016), (.108, .0030), (.052, .0024), (.020, .003)):
        ring(r, t)
    for i in range(48):
        a = i / 48 * math.tau
        r0, r1 = (.160, .194) if i % 4 == 0 else (.180, .194)
        d.line([(c + math.cos(a) * r0 * s, c + math.sin(a) * r0 * s), (c + math.cos(a) * r1 * s, c + math.sin(a) * r1 * s)], fill=255, width=round(.0016 * s))
    for i in range(12):
        a = i / 12 * math.tau
        x, y = c + math.cos(a) * .134 * s, c + math.sin(a) * .134 * s
        d.ellipse([x - .020 * s, y - .020 * s, x + .020 * s, y + .020 * s], outline=255, width=round(.0014 * s))
    for k in (3, 4):
        pts = [(c + math.cos(i * math.tau / k + .26 * (k == 4)) * .106 * s, c + math.sin(i * math.tau / k + .26 * (k == 4)) * .106 * s) for i in range(k)]
        d.polygon(pts, outline=255, width=round(.0014 * s))
    for a in range(4):
        t = a * math.pi / 2
        for off in (-.0075, .0075):
            ux, uy, vx, vy = math.cos(t), math.sin(t), -math.sin(t), math.cos(t)
            d.line([(c + ux * .207 * s + vx * off * s, c + uy * .207 * s + vy * off * s), (c + ux * .49 * s + vx * off * s, c + uy * .49 * s + vy * off * s)], fill=255, width=round(.0018 * s))
    for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        for off in (0, .010):
            d.line([(c + sx * (.147 + off) * s, c + sy * .147 * s), (c + sx * (.47 + off) * s, c + sy * .47 * s)], fill=255, width=round((.0032 if off == 0 else .0012) * s))
    for e, t in ((.47, .0034), (.455, .0012), (.30, .0012)):
        d.rectangle([c - e * s, c - e * s, c + e * s, c + e * s], outline=255, width=round(t * s))
    m = down(im, n, n)
    dark = np.array([0.020, 0.020, 0.023]) * (0.6 + 0.9 * noise(n, 7, 80, 5))[..., None]
    k = np.arange(n) % (n // 10)
    j1 = (np.minimum(k, n // 10 - k) < 1.4).astype(np.float32)
    inlay('floor-maat', dark, m, np.maximum(j1[None, :], j1[:, None]), 81, polish=0.62)


# ---------------------------------------------------------------- carved relief
def stroke(d, pts, w, fill=255):
    d.line(pts, fill=fill, width=max(1, int(w)), joint='curve')
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=fill)


def rounded(mask, r):
    """Turn a flat mask into a pillowed relief using its interior distance."""
    m = mask > 0.5
    pad = 40
    big = np.pad(m, pad, mode='wrap')
    dist = ndi.distance_transform_edt(big)[pad:-pad, pad:-pad]
    t = np.clip(dist / r, 0, 1)
    return np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)).astype(np.float32)


def leaf(d, x, y, ang, size, ss):
    """A five-lobed vine leaf."""
    pts = []
    for i in range(61):
        t = i / 60 * math.tau
        r = size * (0.62 + 0.30 * abs(math.cos(2.5 * t)) ** 0.8) * (1 - 0.25 * math.cos(t))
        pts.append((x + math.cos(t + ang) * r, y + math.sin(t + ang) * r))
    d.polygon(pts, fill=255)


def frieze():
    """Running vine scroll for cornices (4:1 tile) in stone and gilded variants."""
    w, h, ss = 1024, 256, 2
    im = Image.new('L', (w * ss * 3, h * ss), 0)
    d = ImageDraw.Draw(im)
    veins = Image.new('L', im.size, 0)
    dv = ImageDraw.Draw(veins)
    W, H = w * ss, h * ss
    wave = lambda x: H * 0.5 + math.sin(x / W * math.tau * 2) * H * 0.24
    stroke(d, [(x, wave(x)) for x in range(-20, 3 * W + 20, 8)], 26)
    for i in range(-1, 14):
        cx = (i + 0.5) * W / 4
        up = 1 if i % 2 else -1
        cy = H * 0.5 - up * -1 * H * 0.10
        spiral = []
        for k in range(60):
            t = k / 59
            r = H * 0.33 * (1 - t) ** 0.8 + 10
            a = up * (t * math.tau * 1.55 + math.pi * 0.5) + (0 if up > 0 else math.pi)
            spiral.append((cx + math.cos(a) * r, cy + math.sin(a) * r * 0.95))
        stroke(d, spiral, 20)
        ex, ey = spiral[-1]
        d.ellipse([ex - 26, ey - 26, ex + 26, ey + 26], fill=255)
        for q in range(5):
            a = q / 5 * math.tau + i
            lx, ly = cx + math.cos(a) * H * 0.38, cy + math.sin(a) * H * 0.34
            if 24 < ly < H - 24:
                leaf(d, lx, ly, a, H * 0.115, ss)
                stroke(dv, [(lx - math.cos(a) * 30, ly - math.sin(a) * 30), (lx + math.cos(a) * 50, ly + math.sin(a) * 50)], 5)
    m = np.asarray(im.resize((w * 3, h), Image.LANCZOS), np.float32)[:, w:2 * w] / 255
    v = np.asarray(veins.resize((w * 3, h), Image.LANCZOS), np.float32)[:, w:2 * w] / 255
    height = rounded(m, 11) - 0.35 * v
    n = noise(1024, 12, 90, 5)[:h]
    ao = cavity(height, 7, 1.7) * (0.42 + 0.58 * np.clip(height, 0, 1))
    stone_ = src('medieval_wall_01-col', 1024)[:h]
    col = grade(stone_, (1, .94, .84), .42, .7, .66) * ao[..., None] * (0.82 + 0.25 * n[..., None])
    save('frieze', col, None, 86)
    save('frieze-n', normals(blur(height + n * 0.12, 0.8), 6), None, 88)
    g = np.array([0.028, 0.026, 0.026]) * (1 - np.clip(height, 0, 1))[..., None] + GOLD * (ao * np.clip(height * 1.6, 0, 1))[..., None]
    save('gilded', g, np.clip(height * 1.6, 0, 1), 86)
    save('gilded-n', normals(blur(height, 0.8), 6), None, 88)


def glyphs():
    """Hieroglyph dado: columns of abstract signs between gold rules."""
    w, h, ss = 1024, 512, 2
    im, d, _ = canvas(w, h, ss)
    rng = np.random.default_rng(7)
    W, H = w * ss, h * ss
    cols = 16
    cw = W / cols
    for c in range(cols):
        x0 = c * cw
        d.line([(x0, H * .04), (x0, H * .96)], fill=255, width=6)
        y = H * 0.07
        while y < H * 0.88:
            s = cw * rng.uniform(.26, .34)
            cx, k = x0 + cw / 2, rng.integers(0, 9)
            t = 8
            if k == 0:  # ankh
                d.ellipse([cx - s * .4, y, cx + s * .4, y + s], outline=255, width=t); stroke(d, [(cx, y + s), (cx, y + s * 2.2)], t); stroke(d, [(cx - s * .6, y + s * 1.2), (cx + s * .6, y + s * 1.2)], t); y += s * 2.5
            elif k == 1:  # eye
                d.arc([cx - s, y, cx + s, y + s * 1.1], 200, 340, fill=255, width=t); d.arc([cx - s, y - s * .4, cx + s, y + s * .7], 20, 160, fill=255, width=t); d.ellipse([cx - 12, y + s * .2, cx + 12, y + s * .2 + 24], fill=255); y += s * 1.3
            elif k == 2:  # water
                for q in range(3):
                    stroke(d, [(cx - s + i * s / 4, y + q * s * .4 + (i % 2) * s * .2) for i in range(9)], t - 2)
                y += s * 1.6
            elif k == 3:  # reed
                stroke(d, [(cx, y), (cx, y + s * 2)], t); d.pieslice([cx - 4, y, cx + s * .8, y + s * 1.3], 180, 400, fill=255); y += s * 2.3
            elif k == 4:  # sun
                d.ellipse([cx - s * .6, y, cx + s * .6, y + s * 1.2], outline=255, width=t); d.ellipse([cx - 8, y + s * .6 - 8, cx + 8, y + s * .6 + 8], fill=255); y += s * 1.6
            elif k == 5:  # bird
                d.pieslice([cx - s, y + s * .3, cx + s * .6, y + s * 1.5], 0, 200, fill=255); d.ellipse([cx + s * .1, y, cx + s * .7, y + s * .6], fill=255); stroke(d, [(cx - s * .1, y + s), (cx - s * .1, y + s * 1.9)], t); stroke(d, [(cx + s * .2, y + s), (cx + s * .2, y + s * 1.9)], t); y += s * 2.2
            elif k == 6:  # staff
                stroke(d, [(cx, y + s * .2), (cx, y + s * 2.1)], t); stroke(d, [(cx, y + s * .2), (cx + s * .6, y), (cx + s * .7, y + s * .4)], t); y += s * 2.4
            elif k == 7:  # feather
                d.chord([cx - s * .45, y, cx + s * .45, y + s * 2], 90, 270, fill=255); stroke(d, [(cx, y), (cx, y + s * 2.2)], t); y += s * 2.5
            else:  # box
                d.rectangle([cx - s * .7, y, cx + s * .7, y + s * .9], outline=255, width=t); y += s * 1.3
            y += s * .35
    m = down(im, w, h)
    m = np.roll(m, w // (cols * 2), 1)
    h_ = 1 - rounded(m, 4) * 0.9
    plaster = grade(src('Marble015-col', 1024), (1.0, .90, .73), .4, 1.0, .72)[:h]
    ao = cavity(h_, 4, 1.3)
    col = plaster * ao[..., None] * (1 - m[..., None] * .25) + GOLD * m[..., None] * .18
    save('glyphs', col, m * 0.35, 86)
    save('glyphs-n', normals(blur(h_, .7), 3.0), None, 88)


def wings():
    """Ma'at's kneeling, wide-winged figure in low relief."""
    n, ss = 1024, 2
    N = n * ss
    layers = np.zeros((n, n), np.float32)
    cx = N * .5

    def add(draw, r, lift):
        nonlocal layers
        im = Image.new('L', (N, N), 0)
        draw(ImageDraw.Draw(im))
        m = down(im, n, n)
        layers = np.where(m > .5, np.maximum(layers, lift * (0.45 + 0.55 * rounded(m, r))), layers)

    shoulder = N * .37
    for tier, (count, r0, r1, wd, lift) in enumerate(((15, .10, .47, .030, .42), (13, .08, .33, .032, .60), (11, .06, .20, .034, .78))):
        for side in (-1, 1):
            for i in range(count):
                t = i / (count - 1)
                a = math.radians(-34 + 104 * t)
                L = r1 * (1 - .30 * t) * N
                bx, by = cx + side * N * (.035 + .16 * (1 - t) * (1 - tier * .15)), shoulder - N * .055 * math.sin((1 - t) * 2.2)
                ex, ey = bx + side * math.cos(a) * L * .80, by + math.sin(a) * L
                add(lambda d, p=((bx, by), (ex, ey)): stroke(d, list(p), wd * N * (1 - .15 * t)), 9, lift - .05 * (i % 2))
    for side in (-1, 1):
        add(lambda d, s=side: stroke(d, [(cx + s * N * q, shoulder - N * .055 * math.sin(q * 11)) for q in np.linspace(.03, .24, 14)], N * .034), 14, .95)
    add(lambda d: d.polygon([(cx - N * .045, shoulder), (cx + N * .045, shoulder), (cx + N * .030, N * .60), (cx + N * .055, N * .93), (cx - N * .055, N * .93), (cx - N * .030, N * .60)], fill=255), 30, .95)
    add(lambda d: d.ellipse([cx - N * .032, N * .265, cx + N * .032, N * .345], fill=255), 22, 1.0)
    add(lambda d: d.chord([cx - N * .026, N * .10, cx + N * .026, N * .275], 80, 280, fill=255), 10, .85)
    add(lambda d: d.rectangle([cx - N * .20, N * .925, cx + N * .20, N * .945], fill=255), 6, .55)
    height = blur(layers, 1.1)
    ao = cavity(height, 9, 1.5)
    p = grade(src('Marble015-col', n), (1, .90, .73), .4, 1.2, .74) * (0.86 + 0.2 * noise(n, 4, 40, 6))[..., None]
    save('wings', p * ao[..., None] * (0.90 + 0.14 * np.clip(height, 0, 1))[..., None], None, 86)
    save('wings-n', normals(height, 5.5), None, 88)


def vault_panels():
    """Black vault webs painted with gold strapwork (nave) and dome cosmography."""
    n = 1024
    seg = []
    for t, k in ((.010, 0), (.003, .022)):
        seg += [(0 + k, 0, .5 + k, 1, t), (.5 + k, 1, 1 + k, 0, t), (0, .5 + k, 1, .5 + k, t)]
    seg += [(.25, .5, .5, 0, .004), (.75, .5, .5, 0, .004), (.25, .5, .5, 1, .003), (.75, .5, .5, 1, .003)]
    m = lines_mask(n, n, seg, [(.5, .30, .055, .004), (.5, .30, .038, .002), (0, .8, .05, .003), (1, .8, .05, .003)])
    dark = np.array([.022, .024, .031]) * (0.5 + 1.0 * noise(n, 5, 95, 6))[..., None]
    rub = noise(n, 9, 96, 5)
    g = m * np.clip(rub * 1.7 - .1, .25, 1)
    save('vault', dark * (1 - g[..., None]) + GOLD * .82 * g[..., None], np.clip(m, 0, 1), 86)

    # Dome: polar map, u = azimuth (4 repeats), v = zenith angle.
    n = 2048
    im, d, ss = canvas(n, n, 2)
    N = n * ss
    c = N / 2
    R = N * .497

    def circ(x, y, r, w):
        d.ellipse([x - r, y - r, x + r, y + r], outline=255, width=max(1, round(w)))
    for r, w in ((.985, 11), (.955, 5), (.83, 5), (.62, 5), (.60, 3), (.38, 4)):
        circ(c, c, R * r, w)
    for i in range(12):
        a = i / 12 * math.tau
        circ(c + math.cos(a) * R * .50, c + math.sin(a) * R * .50, R * .45, 4)
        d.line([(c + math.cos(a) * R * .2, c + math.sin(a) * R * .2), (c + math.cos(a) * R * .985, c + math.sin(a) * R * .985)], fill=230, width=4)
        circ(c + math.cos(a) * R * .83, c + math.sin(a) * R * .83, R * .042, 5)
        circ(c + math.cos(a) * R * .83, c + math.sin(a) * R * .83, R * .022, 4)
        x, y = c + math.cos(a + .26) * R * .62, c + math.sin(a + .26) * R * .62
        d.ellipse([x - 13, y - 13, x + 13, y + 13], fill=255)
        for k in (4, 5):
            b = a + k / 12 * math.tau
            d.line([(c + math.cos(a) * R * .955, c + math.sin(a) * R * .955), (c + math.cos(b) * R * .955, c + math.sin(b) * R * .955)], fill=190, width=3)
    m = down(im, n, n)
    dark = np.array([.026, .027, .031]) * (0.45 + 1.1 * noise(n, 6, 98, 6))[..., None]
    rub = noise(n, 14, 99, 5)
    g = m * np.clip(rub * 1.6, .45, 1)
    save('dome', dark * (1 - g[..., None]) + GOLD * g[..., None], np.clip(m, 0, 1), 86)


def glass():
    """Pale leaded quarries with uneven old glass; alpha carries brightness."""
    n = 512
    ys, xs = np.mgrid[0:n, 0:n] / n
    a, b = (xs * 6 + ys * 6) % 1, (xs * 6 - ys * 6) % 1
    e = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))
    lead = np.clip(1 - e / .055, 0, 1)
    ia, ib = np.floor(xs * 6 + ys * 6).astype(int) % 6, np.floor(xs * 6 - ys * 6).astype(int) % 6
    tone = np.random.default_rng(4).uniform(.72, 1.0, (6, 6))[ia, ib]
    col = np.stack([tone, tone * .93, tone * .80], -1) * (0.82 + .25 * noise(n, 8, 100, 4))[..., None]
    save('glass', col * (1 - lead * .88)[..., None], None, 86)


def sky():
    """Golden evening cloudscape seen through the apex oculus."""
    n = 1024
    a, b = noise(n, 3, 110, 7), noise(n, 5, 111, 7)
    cl = np.clip((a * .7 + b * .5 - .38) * 2.0, 0, 1)
    edge = np.clip((blur(cl, 9) - np.roll(blur(cl, 9), (14, 9), (0, 1))) * 4 + .5, 0, 1)
    low, high = np.array([.80, .56, .27]), np.array([1.0, .93, .74])
    col = low + (high - low) * np.clip(cl * .75 + edge * .4 - .05, 0, 1)[..., None]
    save('sky', col, None, 88)


# ---------------------------------------------------------------- inscriptions
def inscriptions():
    quotes = json.loads(open(os.path.join(HERE, 'quotes.json')).read())
    H = 192
    for q in quotes:
        font = ImageFont.truetype(f'{CACHE}/Cinzel.ttf', 116 * 3)
        font.set_variation_by_axes([560])
        text = q['text'].upper()
        track = 13 * 3
        width = sum(font.getlength(c) + track for c in text)
        W = int(width / 3 + 60)
        im = Image.new('L', (W * 3, H * 3), 0)
        d = ImageDraw.Draw(im)
        x = 30 * 3
        for c in text:
            d.text((x, H * 1.5), c, fill=255, font=font, anchor='lm')
            x += font.getlength(c) + track
        m = down(im, W, H)
        # V-cut letters: lit lower bevel, shaded upper bevel, gilded throughout.
        depth = rounded(np.pad(m, 0), 8)
        gy = np.roll(depth, -1, 0) - np.roll(depth, 1, 0)
        shade = np.clip(.86 - gy * 2.4, .34, 1.5)
        rng = noise(max(W, H) // 2 * 2 + 2, 24, 120, 4)[:H, :W]
        col = GOLD * 1.02 * (shade * (.86 + .28 * rng))[..., None]
        halo = np.clip(blur(m, 2.2) * 1.2, 0, 1)
        dark = np.array([.13, .085, .035])
        col = col * m[..., None] + dark * (1 - m[..., None])
        save('quote-' + q['id'], col, np.clip(np.maximum(m, halo * .62), 0, 1), 90)
        q['aspect'] = round(W / H, 4)
    return {q['id']: q['aspect'] for q in quotes}


STEPS = dict(stone=stone, marbles=marbles, gold=gold, floors=floors, maat_floor=maat_floor, frieze=frieze, glyphs=glyphs,
             wings=wings, vault_panels=vault_panels, glass=glass, sky=sky)


def main():
    os.makedirs(OUT, exist_ok=True)
    ensure_sources()
    wanted = sys.argv[1:] or [*STEPS, 'inscriptions']
    for name in wanted:
        if name == 'inscriptions':
            aspects = inscriptions()
            open(os.path.join(HERE, 'quote-aspects.json'), 'w').write(json.dumps(aspects, indent=2) + '\n')
        else:
            STEPS[name]()
        print('baked', name, flush=True)


if __name__ == '__main__':
    main()
