"""The chambers, modelled after the six concept paintings."""
import json
import math
import os

import numpy as np

from sculpt import place
from kit import (BAR, TAU, Frame, Room, acanthus, archivolt, arc, capital, circle, clustered_pier, corbel, cornice, crockets, foil, pointed,
                 base_profile, ring_profile, rounded_arch, shaft_profile, tracery, unit, vec)

HERE = os.path.dirname(os.path.abspath(__file__))
ASPECT = json.load(open(os.path.join(HERE, 'quote-aspects.json')))
WARM = (1.0, .80, .52)
SKYLIGHT = (1.0, .87, .68)


def arch_door(r, f, w, spring, rise, depth=1.0, orders=2, size=.42, back='void', mat='carved', rim=None, z=0.0, recess=None, base=0.0, inner=None, n=10):
    """Moulded pointed doorway: archivolt, dark recess and optional luminous rim. Returns the hole to cut."""
    hole = pointed(w, spring, rise, n, base)
    r.planar(mat, f.at(0, 0, z), archivolt(depth, orders, size), hole)
    rec = recess if recess is not None else depth
    r.panel(back, f.at(0, 0, z - rec), pointed(w + .02, spring, rise, n, base), lit='vc' if back in ('void', 'glass') else 'lm')
    if rim:
        r.planar(rim, f.at(0, 0, z - depth * .72), [(-.07, 0), (-.045, .06), (.045, .06), (.07, 0)], pointed(w - .34, spring, rise - .17, 16, base))
    return pointed(w + size * 2 * orders - .1, spring, rise + size * orders * 1.05 - .05, n, base)


def blind_bay(r, f, w, spring, rise, z=0.0, depth=.9, lights=2, back='void', base=0.0, bar=.13, orders=2, size=.34):
    """Tracery-filled blind arch."""
    hole = arch_door(r, f, w, spring, rise, depth, orders, size, back=back, z=z, base=base)
    tracery(r, f, w, spring, rise, lights, base, bar, .16, z=z - depth * .45)
    return hole


def frieze_band(r, p0, p1, normal, h, out, mat='frieze', seg=1.5):
    """Ornament strip (a slightly canted band carrying the vine-scroll texture)."""
    r.run(mat, [(0, out), (h * .5, out * 1.12), (h, out)], p0, p1, normal, seg, uv='strip', inside=(h / 2, 0))


def quote(r, name, frame, width, cx=0.0, cy=0.0, z=.03, seg=1.2, bend=None):
    """Engraved gold lettering as a decal strip; `bend(P)` can wrap it onto a curved surface."""
    h = width / ASPECT[name]
    n = max(2, int(width / seg) + 1)
    u = np.linspace(0, 1, n)
    P = np.zeros((n, 2, 3))
    P[..., 0] = (cx + (u - .5) * width)[:, None]
    P[..., 1] = [cy - h / 2, cy + h / 2]
    P[..., 2] = z
    UV = np.stack(np.meshgrid(u, [0, 1], indexing='ij'), -1)
    r.surface('quote-' + name, bend(P) if bend else frame(P), UV, toward=None)


def bezants(r, f, n, w, spring, rise, off, gap=.56, size=.15):
    """n gilded studs following a door's extrados: the gate's number."""
    q = pointed(w + off * 2, spring, rise + off * 1.08, 24, 0)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    for k in range(n):
        s = d[-1] / 2 + (k - (n - 1) / 2) * gap
        x, y = np.interp(s, d, q[:, 0]), np.interp(s, d, q[:, 1])
        g = Frame(f((x, y, 0)), x=f.m[0], y=f.m[2], z=-f.m[1])
        r.lathe('gold', [(size * math.cos(t), size * .8 * math.sin(t)) for t in np.linspace(0, math.pi / 2 - .01, 4)], frame=g, seg=8)


# ======================================================================= NAVE
class NAVE:
    W, Y, RIDGE, Z0, Z1, BAYS = 13.0, 25.0, 34.0, 14.0, 72.0, 6
    BAY = (Z1 - Z0) / BAYS
    # Prime and composite doors: three bays on each side, nearest the far portal.
    GATE_BAYS = (3, 2, 1)
    DOOR = dict(w=4.4, spring=3.4, rise=3.1)
    # (side, n) for each door bay, far to near; mirrored by GATES in pyramid-config.js
    GATE_N = {(-1, 3): 4, (-1, 2): 7, (-1, 1): 9, (1, 1): 11, (1, 2): 15, (1, 3): 13}


def nave():
    N = NAVE
    r = Room('nave')
    left = Frame((-N.W, 0, 0), yaw=math.pi / 2)    # local x = -z, local z = +x
    right = Frame((N.W, 0, 0), yaw=-math.pi / 2)   # local x = +z
    r.rect('floor-nave', Frame((0, 0, 0), x=(1, 0, 0), y=(0, 0, -1), z=(0, 1, 0)), -N.W, -N.Z1, N.W, -N.Z0, density=1.35, offset=(0, 0))

    lh, rh = [], []
    windows, low = [], []
    for i in range(N.BAYS):
        zc = N.Z0 + (i + .5) * N.BAY
        L, R = left.at(-zc), right.at(zc)
        gate = i in N.GATE_BAYS
        # ---- left elevation: arcade, then tall traceried clerestory
        if gate:
            h = arch_door(r, L, N.DOOR['w'], N.DOOR['spring'], N.DOOR['rise'], 1.5, 3, .42)
            bezants(r, L, N.GATE_N[-1, i], **N.DOOR, off=1.62)
        else:
            h = blind_bay(r, L, 5.6, 5.0, 4.0, lights=2, depth=1.1, back='glass')
            low.append(zc)
        lh.append(h + (-zc, 0))
        win = pointed(5.6, 18.6, 4.9, 12, 12.6)
        r.planar('carved', L, archivolt(1.5, 2, .40), win)
        tracery(r, L, 5.6, 18.6, 4.9, 4, 12.6, .15, .22, z=-.9)
        r.box('carved', L, -3.4, 12.05, -1.5, 3.4, 12.55, .55, seg=1.5, bevel=.08)
        r.panel('glass', L.at(0, 0, -1.6), pointed(5.62, 18.6, 4.9, 12, 12.5), lit='vc', uv=2.6)
        lh.append(pointed(7.1, 18.6, 5.65, 12, 12.6) + (-zc, 0))
        windows.append((zc, 18.0))
        # ---- right elevation: doors, inscription band, dark triforium
        if gate:
            h = arch_door(r, R, N.DOOR['w'], N.DOOR['spring'], N.DOOR['rise'], 1.5, 3, .42)
            bezants(r, R, N.GATE_N[1, i], **N.DOOR, off=1.62)
        else:
            h = arch_door(r, R, 3.4, 4.0, 2.9, 1.0, 2, .36)
        rh.append(h + (zc, 0))
        for dx in (-1.95, 1.95):
            T = R.at(dx)
            h = blind_bay(r, T, 3.0, 19.6, 2.6, lights=2, base=15.6, depth=1.1, orders=2, size=.28, bar=.11)
            rh.append(h + (zc + dx, 0))
    r.rect('stone', left, -N.Z1, 0, -N.Z0, N.Y, lh, density=1.0)
    r.rect('stone', right, N.Z0, 0, N.Z1, N.Y, rh, density=1.0)

    # Horizontal mouldings.
    for side, nx in ((-1, 1), (1, -1)):
        x = side * N.W
        n = (nx, 0, 0)
        r.run('carved', [(0, 0), (0, .5), (.7, .5), (.95, .22), (1.1, .16), (1.1, 0)], (x, 0, N.Z0), (x, 0, N.Z1), n)
        r.run('carved', cornice(.8, .75), (x, N.Y - .8, N.Z0), (x, N.Y - .8, N.Z1), n)
        if side < 0:
            r.run('carved', cornice(.7, .55), (x, 10.6, N.Z0), (x, 10.6, N.Z1), n)
            frieze_band(r, (x, 11.3, N.Z0), (x, 11.3, N.Z1), n, .75, .16)
        else:
            r.run('carved', cornice(.75, .85), (x, 8.9, N.Z0), (x, 8.9, N.Z1), n)
            frieze_band(r, (x, 9.65, N.Z0), (x, 9.65, N.Z1), n, .8, .34)
            # Smooth limestone band that carries the inscription.
            r.run('carved', [(0, .34), (0, .42), (2.7, .42), (2.7, .3)], (x, 10.45, N.Z0), (x, 10.45, N.Z1), n, .9, tile=9, inside=(1.35, 0))
            r.run('carved', cornice(.7, 1.05), (x, 13.15, N.Z0), (x, 13.15, N.Z1), n)
            frieze_band(r, (x, 13.85, N.Z0), (x, 13.85, N.Z1), n, .9, .30)
            r.run('carved', cornice(.5, .7), (x, 14.75, N.Z0), (x, 14.75, N.Z1), n)

    # Piers, pointed diaphragm arches and the gilded black roof.
    for i in range(N.BAYS + 1):
        z = N.Z0 + i * N.BAY
        for side in (-1, 1):
            f = Frame((side * (N.W - .25), 0, z), yaw=-side * math.pi / 2)
            clustered_pier(r, f, 0, 15.6, r=.88, shafts=5, spread=math.pi * 1.02, cap_h=1.9)
            r.box('carved', Frame((side * (N.W - .15), 0, z)), -.75, 15.5, -.95, .75, N.Y, .95, seg=1.6)
        A = Frame((0, 0, z))
        path = pointed(2 * N.W - 2.6, 15.6, 14.2, 18, 15.6)
        prof = [(.55, -.75), (0, -.75), (-.05, -.55)] + arc(-.02, -.30, .22, 250, 110, 5) + [(-.10, -.10)] + arc(-.16, 0, .26, 250, 110, 6)[::1] + [(-.10, .10)] + arc(-.02, .30, .22, 250, 110, 5) + [(-.05, .55), (0, .75), (.55, .75), (.75, .55), (.75, -.55), (.55, -.75)]
        r.planar('carved', A, prof, path, inside=(.35, 0))
        # Struts from arch to rafters: the painted roof's triangulated frame.
        for side in (-1, 1):
            for x0, y0, x1, y1 in ((12.4, 24.2, 7.2, 24.6), (7.2, 24.6, 6.6, 29.2), (7.2, 24.6, 3.0, 31.6), (12.6, 25.0, .2, 33.6)):
                d = unit(vec(side * (x1 - x0), y1 - y0, 0))
                F = Frame((side * x0, y0, z), x=(0, 0, 1), y=d, z=np.cross((0, 0, 1), d))
                L = math.hypot(x1 - x0, y1 - y0)
                r.box('obsidian', F, -.26, 0, -.24, .26, L, .24, seg=2.2)
                for s in (-1, 1):
                    r.box('gold', F, s * .265 - .02, 0, -.10, s * .265 + .02, L, .10, seg=2.2)
    slope = math.hypot(N.W, N.RIDGE - N.Y)
    for side in (-1, 1):
        u = unit(vec(-side * N.W, N.RIDGE - N.Y, 0))
        F = Frame((side * N.W, N.Y, 0), x=(0, 0, side), y=u, z=np.cross((0, 0, side), u))
        lo, hi = sorted((side * N.Z0, side * N.Z1))
        r.rect('vault', F, lo, 0, hi, slope + .02, density=.55, uv=N.BAY / 1.0)
        for q in (.02, .34, .67):
            r.box('gold', F, lo, q * slope - .09, 0, hi, q * slope + .09, .22, seg=2.4)
            r.box('obsidian', F, lo, q * slope - .2, 0, hi, q * slope + .2, .16, seg=2.4)
        for i in range(N.BAYS):
            zc = N.Z0 + (i + .5) * N.BAY
            for s in (-1, 1):
                a, b = vec(side * zc + s * N.BAY / 2, .2), vec(side * zc, slope * .96)
                d = unit(b - a)
                G = Frame(F((a[0], a[1], .02)), x=d[1] * F.m[0] - d[0] * F.m[1], y=d[0] * F.m[0] + d[1] * F.m[1], z=F.m[2])
                L = float(np.linalg.norm(b - a))
                r.box('obsidian', G, -.17, 0, 0, .17, L, .22, seg=2.4)
                r.box('gold', G, -.07, 0, .2, .07, L, .29, seg=2.4)
    r.box('gold', Frame(), -.16, N.RIDGE - .62, N.Z0, .16, N.RIDGE - .3, N.Z1, seg=2.4)
    r.box('obsidian', Frame(), -.4, N.RIDGE - .4, N.Z0, .4, N.RIDGE, N.Z1, seg=2.4)

    # ---- far wall: a telescoping great arch around the dark, blue-edged portal
    E = Frame((0, 0, N.Z0))
    gable = [(-N.W, 0), (N.W, 0), (N.W, N.Y), (0, N.RIDGE), (-N.W, N.Y)]
    g1 = pointed(17.0, 11.5, 11.5, 14)
    r.panel('stone', E.at(0, 0, .02), gable, [pointed(20.2, 11.5, 13.1, 14)])
    r.planar('carved', E, archivolt(2.4, 4, .40), g1)
    r.panel('stone', E.at(0, 0, -2.4), pointed(17.1, 11.5, 11.55, 14), [pointed(11.2, 8.4, 8.3, 12), circle(0, 19.0, 1.7, 20)])
    r.planar('carved', E.at(0, 0, -2.4), archivolt(1.3, 1, .4), circle(0, 19.0, 1.45, 24)[::-1], closed=True)
    r.planar('carved', E.at(0, 0, -2.9), BAR(.13, .2), foil(0, 19.0, 1.35, 6, 6), closed=True)
    r.panel('void', E.at(0, 0, -3.6), circle(0, 19.0, 1.8, 20), lit='vc')
    r.planar('carved', E.at(0, 0, -2.4), archivolt(2.0, 3, .42), pointed(8.6, 8.4, 7.0, 12))
    r.panel('stone', E.at(0, 0, -4.4), pointed(8.7, 8.4, 7.05, 12), [pointed(7.0, 6.6, 5.5, 12)])
    arch_door(r, E.at(0, 0, -4.4), 6.4, 6.6, 5.2, 1.8, 1, .36, rim='azure', recess=5.0)
    # The portal passage: side walls that fall away into darkness.
    for s in (-1, 1):
        r.box('carved', E, s * 3.2 - .02, 0, -9.4, s * 3.2 + .02, 6.6, -6.1, seg=1.2)
    r.box('obsidian', E, -4.3, -.05, -9.4, 4.3, .02, .1, seg=1.2)
    for s in (-1, 1):
        clustered_pier(r, E.at(s * 5.5, 0, -1.9), 0, 9.6, r=.45, shafts=5, cap_h=1.2)

    # ---- entrance wall: door and rose window
    X = Frame((0, 0, N.Z1), yaw=math.pi)
    rose = circle(0, 20.5, 5.0, 48)
    h = arch_door(r, X, 7.4, 6.2, 5.6, 2.2, 4, .42)
    r.panel('stone', X, gable, [h, circle(0, 20.5, 5.75, 48)])
    r.planar('carved', X, archivolt(1.6, 2, .36), rose[::-1], closed=True)
    r.panel('glass', X.at(0, 0, -1.65), circle(0, 20.5, 5.02, 40), lit='vc', uv=2.6)
    T = X.at(0, 0, -.95)
    for k in range(12):
        a = k * TAU / 12
        r.planar('carved', T, BAR(.12, .2), [(math.cos(a) * q, 20.5 + math.sin(a) * q) for q in np.linspace(1.2, 3.2, 4)])
        a += TAU / 24
        r.planar('carved', T, BAR(.10, .16), foil(math.cos(a) * 3.95, 20.5 + math.sin(a) * 3.95, .90, 4, 5), closed=True)
    r.planar('carved', T, BAR(.14, .22), circle(0, 20.5, 1.2, 20), closed=True)
    r.planar('carved', T, BAR(.10, .18), foil(0, 20.5, 1.05, 6, 5), closed=True)
    r.planar('carved', T, BAR(.10, .18), circle(0, 20.5, 3.0, 36), closed=True)

    # ---- statue corbel on the right wall, in the foreground as painted
    C = Frame((N.W, 0, N.Z0 + 4.5 * N.BAY), yaw=-math.pi / 2)
    corbel(r, C, 12.0, 3.6, 5.2, 2.5)
    for i in (1, 2, 3):
        corbel(r, Frame((N.W, 0, N.Z0 + i * N.BAY), yaw=-math.pi / 2), 13.0, 1.9, 1.5, 2.0)
    place(r, 'imp', C.at(-.1, 12.48, 1.15, yaw=.62), 1.75)
    quote(r, 'vestibule', right, 42.0, 41.5, 11.82, z=.445)

    def light(s):
        s.sun((1.0, -.37, .24), 34, WARM, 1.0)
        for zc, yc in windows:
            s.area((-N.W - 1.3, yc, zc), (1, -.10, 0), 5.2, 10, 14, SKYLIGHT)
        for zc in low:
            s.area((-N.W - 1.3, 5, zc), (1, -.10, 0), 5.2, 8, 12, SKYLIGHT)
        s.area((0, 20.5, N.Z1 + 1.3), (0, -.1, -1), 8, 8, 16, SKYLIGHT)
        # Low amber fill standing in for the haze-scattered light of the painting.
        for z in (24, 43, 62):
            s.point((0, 17, z), 260, (1, .74, .44), 3.0)
    return r, light, dict(probe=(0, 6.5, 40), shots=dict(nave=((2.2, 2.7, 62.5), (.5, 9.6, 14)), nave_back=((-6, 6, 20), (3, 13, 72)), nave_wall=((-7, 6, 44), (13, 11, 36))), lm=2048)


# ---------------------------------------------------------------- shared small parts
FLOOR = dict(x=(1, 0, 0), y=(0, 0, -1), z=(0, 1, 0))
CEIL = dict(x=(1, 0, 0), y=(0, 0, 1), z=(0, -1, 0))


def strip(r, f, pts, w=.09, h=.035, mat='gold', closed=False):
    """Proud metal inlay following a 2D polyline."""
    pts = np.asarray(pts, float)
    q = []
    n = len(pts)
    for i in range(n if closed else n - 1):
        a, b = pts[i], pts[(i + 1) % n]
        k = max(1, int(np.linalg.norm(b - a) / 2.0))
        q += [a + (b - a) * t for t in np.arange(k) / k]
    if not closed:
        q.append(pts[-1])
    r.planar(mat, f, [(-w / 2, 0), (-w / 2, h), (w / 2, h), (w / 2, 0)], q, closed=closed, inside=(0, -h))


def frame_rect(r, f, x0, y0, x1, y1, w=.12, h=.05, mat='gold'):
    strip(r, f, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], w, h, mat, True)


def beam(r, mat, a, b, w, h, up=(0, 1, 0), seg=2.2, bevel=0.0, tile=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    y = unit(b - a)
    x = unit(np.cross(y, up))
    f = Frame(a, x=x, y=y, z=np.cross(x, y))
    r.box(mat, f, -w / 2, 0, -h / 2, w / 2, float(np.linalg.norm(b - a)), h / 2, seg=seg, bevel=bevel, tile=tile)
    return f


# ======================================================================= SIEVE
def sieve():
    r = Room('sieve')
    X, Z0, Z1, P = 18.0, -22.0, 12.0, 34 / 6
    r.rect('floor-cream', Frame(**FLOOR), -X, -Z1, X, -Z0, density=1.35)
    rows = [Z0 + P * k for k in range(1, 6)]
    left, right = Frame((-X, 0, 0), yaw=math.pi / 2), Frame((X, 0, 0), yaw=-math.pi / 2)
    H = 19.6
    slots = []
    for k in range(6):
        zc = Z0 + (k + .5) * P
        slots.append(pointed(2.7, 19.0, 2.0, 6, 1.5) + (-zc, 0))
        L = left.at(-zc)
        r.planar('cream', L, [(0, -1.4), (0, -.06), (.05, 0), (.42, 0), (.5, .08), (.5, 0)], pointed(2.7, 19.0, 2.0, 6, 1.5))
        r.panel('glass', L.at(0, 0, -1.4), pointed(2.72, 19.0, 2.0, 6, 1.4), lit='vc', uv=2.2)
        strip(r, L.at(0, 0, .01), pointed(4.0, 19.0, 2.4, 6, 1.5), .07)
        # The facing aisle wall repeats the slots as blind panels with gold geometry.
        R = right.at(zc)
        frame_rect(r, R, -1.7, 2.6, 1.7, 17.2)
        frame_rect(r, R, -1.45, 2.9, 1.45, 16.9, .05)
        for y0, y1 in ((2.9, 9.9), (9.9, 16.9)):
            strip(r, R, [(-1.45, y0), (0, y1), (1.45, y0)], .06)
            strip(r, R, [(-1.45, y1), (0, y0), (1.45, y1)], .06)
    r.rect('cream', left, -Z1, 0, -Z0, 22, slots)
    r.rect('cream', right, Z0, 0, Z1, 22)
    # Deep wall piers behind each column.
    for z in [Z0, *rows, Z1]:
        for s in (-1, 1):
            F = Frame((s * X, 0, z), yaw=-s * math.pi / 2)
            for w, d, y0, y1 in ((1.35, 3.3, 1.7, H - 1.4), (1.6, 3.55, 0, 1.7), (1.55, 3.5, H - 1.4, H)):
                for face, wd in ((F.at(0, 0, d), w), (F.at(w, 0, d / 2, yaw=math.pi / 2), d / 2), (F.at(-w, 0, d / 2, yaw=-math.pi / 2), d / 2)):
                    r.rect('cream', face, -wd, y0, wd, y1, density=.8)
            r.box('cream', F, -1.6, 1.62, 0, 1.6, 1.74, 3.55, seg=1.6)
            r.box('gold', F, -1.40, 1.76, 0, 1.40, 1.88, 3.35, seg=1.6)
            r.box('gold', F, -1.58, H - 1.52, 0, 1.58, H - 1.40, 3.53, seg=1.6)
            G = F.at(0, 0, 3.31)
            frame_rect(r, G, -.95, 2.7, .95, 17.0)
            strip(r, G, [(-.95, 5.5), (0, 2.7), (.95, 5.5), (0, 8.3), (-.95, 5.5)], .055)
            strip(r, G, [(-.95, 14.2), (0, 17.0), (.95, 14.2), (0, 11.4), (-.95, 14.2)], .055)
    # Black granite columns with gilded capitals.
    for z in rows:
        for x in (-8.4, 8.4):
            F = Frame((x, 0, z))
            rr = 1.18
            r.box('obsidian', F, -1.75, 0, -1.75, 1.75, 1.0, 1.75, seg=1.2, bevel=.07)
            r.lathe('obsidian', [(rr * 1.42, 1.0)] + ring_profile(rr * 1.18, 1.3, rr * .22, .26) + ring_profile(rr * 1.06, 1.75, rr * .15, .16) + [(rr * 1.02, 2.0)], frame=F, seg=28)
            r.lathe('obsidian', [(rr * (1.02 - .13 * q ** 1.6), 2.0 + 13.4 * q) for q in np.linspace(0, 1, 11)], frame=F, seg=28)
            c = rr * .90
            r.lathe('gold', ring_profile(c, 15.45, .11, .10), frame=F, seg=28)
            r.lathe('gilded', [(c * 1.02, 15.55), (c * 1.05, 16.0), (c * 1.12, 16.35)], frame=F, seg=28, uv='strip')
            r.lathe('gold', ring_profile(c * 1.16, 16.42, .09, .07) + [(c * 1.35, 16.75), (c * 1.62, 16.95), (c * 1.62, 17.1)], frame=F, seg=28)
            r.box('gilded', F, -1.72, 17.05, -1.72, 1.72, 17.45, 1.72, seg=1.2, tile=1.7)
    # Longitudinal entablatures and tie beams.
    for s in (-1, 1):
        r.box('cream', Frame((s * 8.4, 0, 0)), -1.45, 17.45, Z0, 1.45, H, Z1, seg=1.8, bevel=.06)
        for y in (17.75, H - .35):
            r.box('gold', Frame((s * 8.4, 0, 0)), -1.49, y, Z0, 1.49, y + .09, Z1, seg=1.8)
        for y0, y1 in ((H, H + .55),):
            r.box('cream', Frame((s * 8.4, 0, 0)), -1.75, y0, Z0, 1.75, y1, Z1, seg=1.8, bevel=.1)
        # Aisle ceilings.
        lo, hi = sorted((s * 9.8, s * X))
        r.rect('cream', Frame((0, H, 0), **CEIL), lo, Z0, hi, Z1, density=.6)
    E0, RG = H + .5, 25.6
    for z in rows + [Z1 - .7]:
        r.box('cream', Frame((0, 0, z)), -7.0, 17.55, -.75, 7.0, H + .1, .75, seg=1.6, bevel=.06)
        for y in (17.8, H - .2):
            for zz in (-.79, .73):
                r.box('gold', Frame((0, 0, z)), -7.0, y, zz, 7.0, y + .07, zz + .06, seg=1.8)
        G = Frame((0, 0, z))
        for s in (-1, 1):
            beam(r, 'cream', (s * 8.0, E0, z), (0, RG - .3, z), .9, .9, up=(0, 0, 1), bevel=.05)
            strip(r, Frame((0, 0, z + .46)), [(s * 7.6, E0 + .1), (0, RG - .55)], .07)
            beam(r, 'cream', (s * 3.6, H, z), (s * 3.6, E0 + 2.8, z), .5, .5, up=(0, 0, 1))
        for zz in (.2, ):
            tri = [(-7.2, E0), (7.2, E0), (0, RG - .8)]
            r.panel('cream', G.at(0, 0, zz), tri, density=.6)
            strip(r, G.at(0, 0, zz), [(-5.6, E0 + .35), (5.6, E0 + .35), (0, RG - 1.5)], .07, closed=True)
            strip(r, G.at(0, 0, zz), [(-2.8, E0 + 2.0), (0, E0 + .35), (2.8, E0 + 2.0)], .06, closed=True)
    sl = math.hypot(8.6, RG - E0)
    for s in (-1, 1):
        u = unit(vec(-s * 8.6, RG - E0, 0))
        F = Frame((s * 8.6, E0, 0), x=(0, 0, s), y=u, z=np.cross((0, 0, s), u))
        lo, hi = sorted((s * Z0, s * Z1))
        r.rect('cream', F, lo, 0, hi, sl + .02, density=.6)
        for k in range(6):
            zc = s * (Z0 + (k + .5) * P)
            frame_rect(r, F, zc - 2.2, .8, zc + 2.2, sl - .7, .08)
            strip(r, F, [(zc - 2.2, .8), (zc, sl - .7), (zc + 2.2, .8)], .06)
            strip(r, F, [(zc - 2.2, sl - .7), (zc, .8), (zc + 2.2, sl - .7)], .06)
    r.box('gold', Frame(), -.10, RG - .28, Z0, .10, RG - .12, Z1, seg=1.8)
    # Inscribed lintel, facing the entrance.
    r.box('cream', Frame((0, 0, 3.6)), -7.0, 16.4, -.8, 7.0, 20.4, .8, seg=1.4, bevel=.08)
    for y in (16.75, 19.95):
        r.box('gold', Frame((0, 0, 3.6)), -7.0, y, .78, 7.0, y + .09, .86, seg=1.4)
    quote(r, 'sieve', Frame((0, 0, 4.4)), 13.0, 0, 18.4, z=.03)
    # Far wall and the dark azure-lined portal.
    E = Frame((0, 0, Z0))
    h = arch_door(r, E, 10.4, 9.0, 7.2, 1.7, 1, .5, mat='cream', recess=9.0)
    r.planar('azure', E.at(0, 0, -.9), [(-.07, 0), (-.05, .06), (.05, .06), (.07, 0)], pointed(9.5, 9.0, 6.6, 18, 0))
    r.planar('obsidian', E.at(0, 0, -1.72), [(0, -7), (0, 0), (.5, 0)], pointed(10.2, 9.0, 7.1, 12))
    r.rect('obsidian', Frame((0, .01, 0), **FLOOR), -5.2, 22.0, 5.2, 31.0, density=.4)
    r.panel('cream', E, [(-X, 0), (X, 0), (X, 22), (8.6, 22), (0, RG + .2), (-8.6, 22), (-X, 22)], [h])
    strip(r, E.at(0, 0, .01), pointed(13.4, 9.0, 8.7, 12), .08)
    for s in (-1, 1):
        frame_rect(r, E, min(s * 7.4, s * 13.4), 1.8, max(s * 7.4, s * 13.4), 16.6, .1)
        strip(r, E.at(0, 0, .01), [(s * 7.4, 9.2), (s * 10.4, 1.8), (s * 13.4, 9.2), (s * 10.4, 16.6)], .07, closed=True)
    B = Frame((0, 0, Z1), yaw=math.pi)
    r.panel('cream', B, [(-X, 0), (X, 0), (X, 22), (8.6, 22), (0, RG + .2), (-8.6, 22), (-X, 22)], [arch_door(r, B, 6.4, 7, 4.6, 1.4, 1, .5, mat='cream')])

    def light(s):
        s.sun((1.0, -.62, .42), 21, (1, .78, .50), 1.3)
        for k in range(6):
            s.area((-X - 1.2, 11, Z0 + (k + .5) * P), (1, 0, 0), 2.6, 18, 11, SKYLIGHT)
        for z in (-14, 0):
            s.point((0, 13.5, z), 330, (1, .78, .50), 2.5)
        s.ambient((1, .85, .6), .02)
    return r, light, dict(probe=(0, 6, -5), shots=dict(sieve=((0, 3.1, 11.2), (0, 16.5, -4)), sieve_side=((8, 7, 8), (-16, 8, -12))), lm=2048)


# ======================================================================= MA'AT
def maat():
    r = Room('maat')
    H, Z0, Z1 = 25.6, -59.0, -24.0
    r.rect('floor-maat', Frame((0, 0, -44), **FLOOR), -22, -20, 22, 18, uv=44.0, offset=(22, 22), density=1.0)
    # Plan of the enclosing wall, clockwise from the entrance corner on the left.
    plan = [((-22, Z1), (-22, -45.5)), ((-22, -45.5), (-18.4, -45.5)), ((-18.4, -45.5), (-18.4, -50)), ((-18.4, -50), (-14.6, Z0))]

    def wall(a, b, relief):
        a, b = np.array([a[0], 0, a[1]], float), np.array([b[0], 0, b[1]], float)
        L = float(np.linalg.norm(b - a))
        c = (a + b) / 2
        x = unit(b - a)
        n = np.cross(x, (0, 1, 0))
        if n @ (vec(0, 0, -42) - c) < 0:
            x, n = -x, -n
        F = Frame(c, x=x, y=(0, 1, 0), z=n)
        h = L / 2
        holes = []
        r.rect('plaster', F, -h, 6.6, h, H, holes, density=1.1)
        # Black plinth, hieroglyph dado between gilded rails, then relief panel.
        r.rect('obsidian', F.at(0, 0, .22), -h, 0, h, 1.4, density=.6)
        r.rect('glyphs', F.at(0, 0, .10), -h, 1.55, h, 5.75, density=.8, offset=(0, 0))
        g = r.parts[-1]
        g['UV'] = np.stack([(g['V'] - F.o) @ F.m[0] / 8.4 + .5, (g['V'][:, 1] - 1.55) / 4.2], 1)
        p, q = F((-h, 0, 0)), F((h, 0, 0))
        for y, t, d in ((1.36, .22, .34), (5.72, .20, .24), (6.35, .16, .16), (23.2, .14, .12)):
            r.run('gold', [(0, 0), (0, d * .7), (t * .5, d), (t, d * .7), (t, 0)], p + (0, y, 0), q + (0, y, 0), n, 1.5)
        r.run('gold', cornice(1.3, 1.15), p + (0, H - 1.3, 0), q + (0, H - 1.3, 0), n, 1.5)
        r.run('plaster', cornice(.8, .55), p + (0, H - 2.3, 0), q + (0, H - 2.3, 0), n, 1.5)
        if h > 1.5:
            m = min(.9, h * .22)
            frame_rect(r, F, -h + m, 7.5, h - m, 22.4, .20, .12)
            frame_rect(r, F, -h + m + .34, 7.84, h - m - .34, 22.06, .06, .05)
        if relief:
            count = max(1, round((L - 2 * .9) / 11.5))
            for k in range(count):
                cx = (k - (count - 1) / 2) * 10.6
                w = min(13.4, (2 * h - 2.9)) / 2 if count == 1 else 5.2
                w = min(w, 6.6)
                r.rect('wings', F.at(0, 0, .03), cx - w, 14.6 - w, cx + w, 14.6 + w, uv='fit', density=1.1)
        return F
    for s in (1, -1):
        for i, (a, b) in enumerate(plan):
            wall((a[0] * s, a[1]), (b[0] * s, b[1]), i in (0, 3))
    # Three round-headed doorways in the far wall.
    E = Frame((0, 0, Z0))
    holes = []
    for x, w, sp in ((-9.6, 6.0, 8.0), (0, 6.6, 8.2), (9.6, 6.0, 8.0)):
        F = E.at(x)
        path = rounded_arch(w, sp, 18, .9)
        mid = x == 0
        r.planar('plaster', F, [(0, -1.4), (0, -.1), (.12, 0)], path)
        r.planar('gilded', F, [(.10, .02), (.12, .22), (.95, .26), (1.0, .02)], path, uv='strip', inside=(.5, -.2))
        r.planar('gold', F, [(.95, 0), (.95, .34), (1.05, .42), (1.18, .42), (1.26, .30), (1.26, 0)], path, inside=(1.1, -.2))
        for s in (-1, 1):
            r.box('gold', F, s * (w / 2 + .62) - .78, sp - .35, 0, s * (w / 2 + .62) + .78, sp + .15, .55, seg=.8, bevel=.06)
        strip(r, F, rounded_arch(w + 4.2, sp, 18, .9), .08)
        holes.append(rounded_arch(w + 2.0, sp, 18, .9) + (x, 0))
        if mid:
            # Receding lit arches: the only open way.
            for k in range(4):
                sc = 1 - .13 * k
                q = rounded_arch(w * sc, sp * (1 - .05 * k), 16, .9)
                r.planar('plaster', F.at(0, 0, -1.4 - 1.5 * k), [(0, -1.5), (0, 0), (.62, 0)], q)
                r.planar('gold', F.at(0, 0, -1.38 - 1.5 * k), [(.12, 0), (.14, .08), (.26, .08), (.28, 0)], q)
            r.panel('halo', F.at(0, 0, -7.4), rounded_arch(w * .5, 7.0, 16, .9), lit='vc', uv='fit')
            r.planar('azure', F.at(0, 0, -.55), [(-.05, 0), (-.03, .05), (.03, .05), (.05, 0)], rounded_arch(w - .3, sp, 18, .9))
        else:
            r.panel('void', F.at(0, 0, -1.4), rounded_arch(w + .02, sp, 18, .9), lit='vc')
        for k in range(3):
            r.box('plaster', F, -w / 2 - 1.6 + k * .12, k * .3, 0, w / 2 + 1.6 - k * .12, .3 + k * .3, 2.6 - k * .75, seg=1.1, bevel=.04)
        r.rect('plaster', Frame((x, .9, Z0), **FLOOR), -w / 2, 0, w / 2, 8, density=.6)
    r.rect('plaster', E, -14.8, 0, 14.8, H, holes, density=1.1)
    p, q = vec(-14.8, 0, Z0), vec(14.8, 0, Z0)
    for y, t, d in ((23.2, .14, .12), (13.6, .14, .14)):
        r.run('gold', [(0, 0), (0, d * .7), (t * .5, d), (t, d * .7), (t, 0)], p + (0, y, 0), q + (0, y, 0), (0, 0, 1), 1.5)
    r.run('gold', cornice(1.3, 1.15), p + (0, H - 1.3, 0), q + (0, H - 1.3, 0), (0, 0, 1), 1.5)
    quote(r, 'silence', E, 13.5, 0, 14.9, z=.06)
    # Inscribed beam crossing the hall in front of the balance.
    B = Frame((0, 0, -47.5))
    r.box('plaster', B, -18.6, 20.7, -.9, 18.6, 24.0, .9, seg=1.5, bevel=.05)
    for y in (20.62, 23.78):
        r.box('gold', B, -18.6, y, -.98, 18.6, y + .26, .98, seg=1.5, bevel=.05)
    quote(r, 'maat', B, 16.5, 0, 22.35, z=.94)
    # Black ceiling with gold ruling.
    C = Frame((0, H, 0), **CEIL)
    r.rect('obsidian', C, -22.2, Z0 - .2, 22.2, Z1 + .2, density=.5)
    for x in (-15, -7.5, 0, 7.5, 15):
        strip(r, C.at(0, 0, .01), [(x, Z0), (x, Z1)], .10)
    for z in (-54, -40.5, -33, -26.5):
        strip(r, C.at(0, 0, .01), [(-22, z), (22, z)], .10)
        strip(r, C.at(0, 0, .01), [(-22, z + .5), (22, z + .5)], .04)
    # Low black benches with gold edges flanking the entry.
    for s in (-1, 1):
        for k, (w, d, y) in enumerate(((7.5, 7.0, .7), (6.3, 5.4, 1.5))):
            x0, x1 = sorted((s * 22, s * (22 - w)))
            r.box('obsidian', Frame((0, 0, Z1 - 1.0)), x0, y - .8, -d, x1, y, 0, seg=1.2)
            fr = Frame((0, y, Z1 - 1.0), **FLOOR)
            strip(r, fr, [(s * 21.9, d - .12), (s * (22 - w + .12), d - .12), (s * (22 - w + .12), .1)], .22, .05)
    # Entrance wall.
    X = Frame((0, 0, Z1), yaw=math.pi)
    hole = rounded_arch(8.4, 8.4, 18)
    r.planar('gilded', X, [(.10, .02), (.12, .22), (.95, .26), (1.0, .02)], rounded_arch(6.6, 8.4, 18), uv='strip', inside=(.5, -.2))
    r.planar('plaster', X, [(0, -1.4), (0, -.1), (.12, 0)], rounded_arch(6.6, 8.4, 18))
    r.panel('void', X.at(0, 0, -1.4), rounded_arch(6.7, 8.4, 18), lit='vc')
    r.rect('plaster', X, -22, 0, 22, H, [hole])
    r.rect('wings', X.at(-13, 0, .03), -6, 8.4, 6, 20.4, uv='fit')
    r.rect('wings', X.at(13, 0, .03), -6, 8.4, 6, 20.4, uv='fit')
    corbel(r, Frame((18.4, 0, -47.7), yaw=-math.pi / 2), 13.2, 2.6, 3.0, 1.9, mat='plaster', leaf='gold')
    place(r, 'imp', Frame((17.6, 13.68, -47.7), yaw=-1.2), 1.25)

    def light(s):
        # Raking warm light from the entrance end models the reliefs; the centre door breathes blue.
        s.area((0, 23.5, -30), (0, -1, -.5), 26, 6, 13, (1, .80, .50))
        s.area((0, 20.0, -53), (0, -.6, -1), 24, 2.5, 13, (1, .80, .50))
        for x in (-14, 14):
            s.area((x, 23.8, -36), (.9 * (1 if x > 0 else -1), -1, 0), 2, 16, 16, (1, .78, .48))
        s.area((0, 5, Z0 - 6.8), (0, 0, 1), 3, 6.5, 26, (.62, .80, 1.0))
        s.point((0, 11, -34), 380, (1, .76, .46), 3)
    return r, light, dict(probe=(0, 6.5, -41), shots=dict(maat=((0, 3.4, -25.2), (0, 11.5, -59)), maat_side=((10, 6, -30), (-20, 11, -44))), lm=2048)


# ======================================================================= CROSSING
def groin_bay(r, x0, x1, z0, z1, spring, rise, mat='stone', rib='carved', n=16, rib_r=.30, walls=(True, True)):
    """Quadripartite pointed vault. Scaling both arches together keeps the groins on the diagonals."""
    q = pointed(2.0, 0.0, 1.0, 24, 0.0)
    q = q[np.concatenate([[True], np.abs(np.diff(q[:, 0])) > 1e-9])]
    A = lambda t: np.interp(t, q[:, 0], q[:, 1])
    t = np.linspace(-1, 1, 2 * n + 1)
    U, W = np.meshgrid(t, t, indexing='ij')
    Y = spring + rise * np.maximum(A(U), A(W))
    P = np.stack([(x0 + x1) / 2 + U * (x1 - x0) / 2, Y, (z0 + z1) / 2 + W * (z1 - z0) / 2], -1)
    UV = np.stack([np.where(np.abs(U) > np.abs(W), P[..., 2], P[..., 0]), np.where(np.abs(U) > np.abs(W), P[..., 0], P[..., 2])], -1) / 8.0
    r.surface(mat, P, UV, chart=True, toward=((x0 + x1) / 2, spring - 6, (z0 + z1) / 2), density=.7)
    for s in (1, -1):
        d = np.stack([(x0 + x1) / 2 + t * (x1 - x0) / 2, spring + rise * A(t) - .05, (z0 + z1) / 2 + s * t * (z1 - z0) / 2], 1)
        r.tube(rib, d, rib_r, 8)
        r.tube('gold', d - (0, rib_r * .98, 0), .05, 5)
    for z in (z0, z1):
        d = np.stack([(x0 + x1) / 2 + t * (x1 - x0) / 2, spring + rise * A(t) - .08, np.full(len(t), z)], 1)
        r.tube(rib, d, rib_r * 1.5, 10)
        r.tube('gold', d - (0, rib_r * 1.48, 0), .06, 5)
    r.lathe('gold', [(.02, -.62), (.45, -.42), (.62, -.1), (.5, .2)], ((x0 + x1) / 2, spring + rise - .1, (z0 + z1) / 2), seg=12)


def crossing():
    r = Room('crossing')
    X0, X1, Y, Z0, Z1 = 24.0, 46.0, 10.0, -36.0, -8.0
    D = (Z1 - Z0) / 3
    XM = 35.0
    SP, RI = 21.0, 9.6
    pool = (33.6, 43.4, -30.5, -17.0)
    r.rect('floor-flag', Frame((0, Y, 0), **FLOOR), X0, -Z1, X1, -Z0, [[(pool[0], -pool[3]), (pool[1], -pool[3]), (pool[1], -pool[2]), (pool[0], -pool[2])]], density=1.2)
    r.rect('water', Frame((0, Y - .42, 0), **FLOOR), pool[0] - .1, -pool[3] - .1, pool[1] + .1, -pool[2] + .1, density=.6)
    F = Frame((0, Y, 0), **FLOOR)
    ring = [(pool[0], -pool[3]), (pool[1], -pool[3]), (pool[1], -pool[2]), (pool[0], -pool[2])]
    r.planar('obsidian', F, [(0, -.6), (0, 0)], ring, closed=True, inside=(-1, -.3))
    strip(r, F, [(pool[0] - .35, -pool[3] - .35), (pool[1] + .35, -pool[3] - .35), (pool[1] + .35, -pool[2] + .35), (pool[0] - .35, -pool[2] + .35)], .16, .03, closed=True)
    left, right = Frame((X0, Y, 0), yaw=math.pi / 2), Frame((X1, Y, 0), yaw=-math.pi / 2)
    top = SP + RI - Y
    lh, rh, wins, low = [], [], [], []
    wall_arch = pointed(D, SP - Y, RI, 14, SP - Y)
    for k in range(3):
        zc = Z0 + (k + .5) * D
        L, R = left.at(-zc), right.at(zc)
        # Left: warm lit arcade below, traceried window above.
        h = arch_door(r, L, 4.8, 4.6, 3.8, 1.6, 3, .36, back='glass', recess=4.5)
        r.planar('stone', L.at(0, 0, -1.6), [(0, -2.9), (0, 0)], pointed(4.7, 4.6, 3.75, 9), inside=(1, -1))
        low.append(zc)
        lh.append(h + (-zc, 0))
        w = arch_door(r, L, 4.6, 14.0, 3.9, 1.2, 2, .32, back='glass', base=10.2)
        tracery(r, L, 4.6, 14.0, 3.9, 2, 10.2, .13, .2, z=-.7)
        lh.append(pointed(5.8, 14.0, 4.5, 10, 10.2) + (-zc, 0))
        wins.append(zc)
        # Right: blind arcade with gilded spandrel emblems.
        h = blind_bay(r, R, 4.8, 5.4, 3.8, lights=2, depth=1.0)
        rh.append(h + (zc, 0))
        G = R.at(0, 0, .02)
        r.panel('vault', G, [(-2.4, 11.6), (2.4, 11.6), (0, 16.4)], density=.8)
        for q, t in ((1.0, .14), (.80, .05)):
            strip(r, G, [(-2.4 * q, 11.6 + 1.5 * (1 - q)), (2.4 * q, 11.6 + 1.5 * (1 - q)), (0, 16.4 - 1.9 * (1 - q))], t, closed=True)
        strip(r, G, circle(0, 13.1, .95, 20), .07, closed=True)
        strip(r, G, [(0, 11.9), (.28, 12.9), (1.2, 13.1), (.28, 13.3), (0, 14.7), (-.28, 13.3), (-1.2, 13.1), (-.28, 12.9)], .06, closed=True)
        groin_bay(r, X0, X1, Z0 + k * D, Z0 + (k + 1) * D, SP, RI)
    def side(frame, sign, holes):
        # Wall follows the vault's wall ribs, so the outline is a row of pointed arches.
        pts = [(sign * (Z0 if sign > 0 else Z1), 0), (sign * (Z1 if sign > 0 else Z0), 0)]
        lo, hi = sorted((sign * Z0, sign * Z1))
        pts = [(lo, 0), (hi, 0)]
        for k in (2, 1, 0):
            c = lo + (k + .5) * D
            pts += [(c + x, y) for x, y in wall_arch[::-1]]
        r.panel('stone', frame, pts, holes)
    side(left, -1, lh)
    side(right, 1, rh)
    for x, n in ((X0, (1, 0, 0)), (X1, (-1, 0, 0))):
        r.run('carved', cornice(.55, .5), (x, Y + 9.55, Z0), (x, Y + 9.55, Z1), n)
        r.run('carved', [(0, 0), (0, .35), (.6, .35), (.8, .1), (.8, 0)], (x, Y, Z0), (x, Y, Z1), n)
    for k in range(4):
        z = Z0 + k * D
        for s, x in ((1, X0), (-1, X1)):
            clustered_pier(r, Frame((x + s * .2, Y, z), yaw=s * math.pi / 2), 0, SP - Y, r=.72, shafts=5, cap_h=1.7)
    # ---- far wall: a warm passage on the left, the azure-rimmed portal on the right
    E = Frame((XM, Y, Z0))
    arch = pointed(X1 - X0, SP - Y, RI, 20, SP - Y)
    outline = [(-11, 0), (11, 0)] + [tuple(p) for p in arch[::-1]]
    dx = 3.6
    P = E.at(dx)
    h1 = arch_door(r, P, 6.6, 6.2, 5.6, 2.0, 1, .4, rim=None, recess=9.0)
    r.planar('gilded', P, [(.42, -.2), (.45, .16), (1.25, .20), (1.3, -.2)], pointed(6.6, 6.2, 5.6, 14), uv='strip', inside=(.8, -.4))
    r.planar('gold', P, [(1.25, 0), (1.25, .30), (1.42, .36), (1.55, .28), (1.55, 0)], pointed(6.6, 6.2, 5.6, 14), inside=(1.4, -.3))
    r.planar('azure', P.at(0, 0, -.45), [(-.08, 0), (-.05, .07), (.05, .07), (.08, 0)], pointed(6.25, 6.2, 5.4, 18))
    for k in range(4):   # receding ribs of the dark hall beyond
        r.planar('carved', P.at(0, 0, -2.6 - 1.5 * k), [(0, -.3), (0, .3), (.5, .3)], pointed(5.6 - .35 * k, 5.6, 4.6 - .3 * k, 10))
    r.rect('obsidian', Frame((XM + dx, Y + .01, Z0), **FLOOR), -3.3, 0, 3.3, 9, density=.4)
    Q = E.at(-6.6)
    h2 = arch_door(r, Q, 4.8, 5.6, 4.2, 1.6, 3, .36, back='glass', recess=6.4)
    r.planar('stone', Q.at(0, 0, -1.6), [(0, -4.8), (0, 0)], pointed(4.7, 5.6, 4.15, 9), inside=(1, -1))
    r.rect('stone', Frame((XM - 6.6, Y + .01, Z0), **FLOOR), -2.4, 0, 2.4, 6.4, density=.6)
    r.panel('stone', E, outline, [h1 + (dx, 0), h2 + (-6.6, 0)])
    # Inscribed lintel carried on two half columns.
    r.box('carved', P, -7.0, 13.2, 0, 7.0, 15.7, .75, seg=1.2, bevel=.06, tile=9)
    r.run('carved', cornice(.6, .55), P((-7.2, 15.7, .6)), P((7.2, 15.7, .6)), (0, 0, 1), 1.2)
    r.run('carved', cornice(.45, .3), P((-7.0, 12.8, .3)), P((7.0, 12.8, .3)), (0, 0, 1), 1.2)
    quote(r, 'crossing', P, 13.2, 0, 14.4, z=.78)
    for s in (-1, 1):
        clustered_pier(r, P.at(s * 5.6, 0, .35), 0, 12.8, r=.72, shafts=5, cap_h=1.9)
        r.panel('vault', P.at(0, 0, .03), [(s * 4.55, 12.5), (s * 4.55, 9.2), (s * 1.9, 12.5)][::s], density=.8)
        strip(r, P.at(0, 0, .04), [(s * 4.4, 12.35), (s * 4.4, 9.6), (s * 2.2, 12.35)], .09, closed=True)
    G = P.at(0, 16.6, .03)
    r.panel('vault', G, [(-3.6, 0), (3.6, 0), (0, 3.0)], density=.8)
    strip(r, G, [(-3.6, 0), (3.6, 0), (0, 3.0)], .14, closed=True)
    strip(r, G, [(0, .25), (.3, 1.1), (1.1, 1.3), (.3, 1.5), (0, 2.4), (-.3, 1.5), (-1.1, 1.3), (-.3, 1.1)], .07, closed=True)
    # Entrance wall behind the visitor.
    B = Frame((XM, Y, Z1), yaw=math.pi)
    r.panel('stone', B, outline, [blind_bay(r, B, 7.0, 7.0, 5.6, lights=4, depth=1.2, back='glass')])
    # ---- free-standing column, foliate capital and the watching imp
    C = Frame((30.9, Y, -16.6), yaw=.35)
    r.lathe('carved', [(1.95, 0), (1.95, .5), (1.8, .62), (1.62, .75)] + ring_profile(1.42, 1.05, .20, .22) + [(1.36, 1.35)] + ring_profile(1.28, 1.6, .13, .14) + [(1.24, 1.8)], frame=C, seg=8, rot=math.pi / 8)
    r.lathe('stone', shaft_profile(.98, 1.7, 5.4, .8), frame=C, seg=14, tile=7)
    for k in range(8):
        a = k * TAU / 8
        r.lathe('stone', shaft_profile(.40, 1.75, 5.4, .8), frame=C.at(math.sin(a) * .90, 0, math.cos(a) * .90), seg=10, tile=7)
    capital(r, C, 5.35, 1.36, 2.35, top=1.62, tiers=((12, .44, .00), (12, .46, .26), (8, .40, .50)), seg=24)
    place(r, 'imp', C.at(.0, 7.70, .15, yaw=.85), 1.62)
    # Stair rising towards the light in the left aisle.
    for k in range(9):
        r.box('stone', Frame((X0, Y, 0)), 0, k * .32, Z0 + .6 + k * .0, 3.6 - k * .36, (k + 1) * .32, Z0 + 5.4, seg=1.1, bevel=.03)

    def light(s):
        s.sun((1.0, -.62, .30), 30, WARM, 1.0)
        for z in wins:
            s.area((X0 - 1.0, Y + 14, z), (1, -.25, 0), 4.2, 6, 26, SKYLIGHT)
        for z in low:
            s.area((X0 - 4.2, Y + 4, z), (1, 0, 0), 4.2, 7, 22, WARM)
        s.area((XM - 6.6, Y + 4, Z0 - 6.0), (0, 0, 1), 4, 7, 22, WARM)
        s.area((XM, Y + 7, Z1 + 1.0), (0, .1, -1), 5, 8, 9, SKYLIGHT)
        s.point((36, Y + 11, -19), 210, (1, .76, .46), 2.5)
        s.point((XM + dx, Y + 4, Z0 - 6), 14, (.3, .55, 1.0), 1)
    return r, light, dict(probe=(37, Y + 4.5, -21), shots=dict(crossing=((38.2, Y + 4.6, -8.9), (34.6, Y + 7.2, -36)), crossing_left=((43, Y + 5, -14), (25, Y + 8, -28))), lm=2048)


# ======================================================================= CONJUNCTION
def conjunction():
    r = Room('conjunction')
    Y0, R, N = 34.0, 20.6, 12
    disc = circle(0, 0, R + .6, 60)
    r.panel('floor-flag', Frame((0, Y0, 0), **FLOOR), disc, density=.8)
    F = Frame((0, Y0, 0), **FLOOR)
    for q, w in ((18.4, .22), (17.9, .07), (11.5, .16), (6.2, .16), (5.8, .06), (1.6, .10)):
        strip(r, F, circle(0, 0, q, 72), w, closed=True)
    for k in range(24):
        a = k * TAU / 24
        q0 = 6.2 if k % 2 == 0 else 11.5
        strip(r, F, [(math.cos(a) * q0, math.sin(a) * q0), (math.cos(a) * 17.9, math.sin(a) * 17.9)], .08)
    W = 2 * R * math.tan(math.pi / N)
    glow = []
    for k in range(N):
        a = (k + .5) * TAU / N
        B = Frame((-math.sin(a) * R, Y0, -math.cos(a) * R), yaw=a)
        # Ground storey: tall dark arches.
        h1 = arch_door(r, B, 6.4, 6.6, 4.6, 2.0, 3, .38, recess=5.0, back='void')
        r.planar('stone', B.at(0, 0, -2.0), [(0, -3.0), (0, 0)], pointed(6.3, 6.6, 4.55, 9), inside=(1, -1))
        # Gallery: paired arches with candle-warm light behind.
        holes = [h1]
        for dx in (-2.45, 0, 2.45):
            G = B.at(dx)
            h = arch_door(r, G, 1.65, 18.6, 1.5, .9, 1, .26, back='ember', base=15.4, recess=2.6)
            holes.append(h + (dx, 0))
            r.planar('carved', G.at(0, 0, -.9), [(0, -1.7), (0, 0)], pointed(1.6, 18.6, 1.48, 6, 15.4), inside=(1, -1))
        for dx in (-1.22, 1.22):
            r.lathe('carved', base_profile(.15, 15.4, .4) + shaft_profile(.15, 15.8, 18.2) + [(.17, 18.25), (.30, 18.6), (.30, 18.75)], frame=B.at(dx, 0, .22), seg=8)
        r.rect('stone', B, -W / 2, 0, W / 2, 22.4, holes)
        glow.append(B)
        p, q = B((-W / 2, 0, 0)), B((W / 2, 0, 0))
        n = B.m[2]
        r.run('carved', cornice(.7, .8), p + (0, 11.9, 0), q + (0, 11.9, 0), n, 1.1)
        r.run('carved', [(0, .5), (0, .62), (2.0, .62), (2.0, .5)], p + (0, 12.55, 0), q + (0, 12.55, 0), n, 1.1, tile=9, inside=(1, 0))
        r.run('carved', cornice(.55, 1.05), p + (0, 14.5, 0), q + (0, 14.5, 0), n, 1.1)
        r.run('carved', cornice(1.0, 1.3), p + (0, 21.4, 0), q + (0, 21.4, 0), n, 1.1)
        frieze_band(r, p + (0, 20.6, 0), q + (0, 20.6, 0), n, .8, .28)
        r.run('gold', [(0, 0), (0, .18), (.16, .18), (.16, 0)], p + (0, 22.3, 0) + n * 1.0, q + (0, 22.3, 0) + n * 1.0, n, 1.1)
        r.run('carved', [(0, 0), (0, .4), (.7, .4), (.9, .1), (.9, 0)], p, q, n, 1.1)
        # Vertex piers and grotesques leaning into the space.
        a2 = k * TAU / N
        V = Frame((-math.sin(a2) * (R + .75), Y0, -math.cos(a2) * (R + .75)), yaw=a2)
        clustered_pier(r, V, 0, 12.0, r=.82, shafts=5, cap_h=1.9)
        clustered_pier(r, V, 14.9, 21.4, r=.50, shafts=5, cap_h=1.1, ring=False)
        if k not in (0, 6):
            corbel(r, V.at(0, 0, .8), 11.6, 1.7, 2.2, 1.2)
            place(r, 'grotesque', V.at(0, 12.5, 1.35), 1.15)
    # The inscribed parapet faces the arriving pilot (looking towards -z).
    T = Frame((0, Y0, -math.cos(math.pi / N) * R * 1.0353 + 1.25))
    r.box('carved', T, -10.6, 12.35, -1.6, 10.6, 14.7, .10, seg=1.1, bevel=.05, tile=9)
    r.run('carved', cornice(.5, .5), T((-10.8, 14.6, .0)), T((10.8, 14.6, .0)), (0, 0, 1), 1.0)
    r.run('carved', cornice(.45, .3), T((-10.6, 12.0, .0)), T((10.6, 12.0, .0)), (0, 0, 1), 1.0)
    quote(r, 'conjunction', T, 15.5, 0, 13.55, z=.13)
    for s in (-1, 1):
        for k in range(3):
            strip(r, T.at(0, 0, .11), foil(s * (8.7 + k * .62), 13.55, .34, 4, 5), .05, closed=True)
    # Flying half-arches that carry the dome, each ending in a carved head.
    for a in (math.radians(d) for d in (52, 128, 232, 308)):
        V = Frame((-math.sin(a) * R, Y0, -math.cos(a) * R), yaw=a)
        S = Frame(V((0, 0, 0)), x=V.m[2], y=V.m[1], z=-V.m[0])  # x runs inwards
        t = np.linspace(0, 1, 16)
        lower = np.stack([.2 + 8.6 * np.sin(t * math.pi / 2), 9.0 + 9.6 * (1 - np.cos(t * math.pi / 2)) ** .82], 1)
        prof = [(-.05, -.5), (-.05, -.3), (-.2, -.2), (-.2, .2), (-.05, .3), (-.05, .5), (.85, .5), (1.0, .35), (1.0, -.35), (.85, -.5), (-.05, -.5)]
        r.planar('carved', S, prof, lower, inside=(.4, 0))
        r.box('carved', S, 0, 18.9, -.42, 9.2, 19.9, .42, seg=1.0, bevel=.08)
        r.run('carved', cornice(.45, .35), S((0, 19.8, .4)), S((9.2, 19.8, .4)), S.m[2], 1.0)
        r.run('carved', cornice(.45, .35), S((0, 19.8, -.4)), S((9.2, 19.8, -.4)), -S.m[2], 1.0)
        for q in (2.2, 4.4, 6.4):
            y0 = 9.9 + 9.6 * (1 - math.cos(math.asin(min(1, (q - .2) / 8.6)))) ** .82
            r.box('carved', S, q - .13, y0, -.13, q + .13, 19.0, .13, seg=1.0)
        place(r, 'grotesque', V.at(0, 18.6, 8.4), 1.35)
    # Dome of black slate and gold cosmography.
    n, m = 60, 18
    az = np.linspace(0, TAU, n + 1)
    ph = np.linspace(0, math.pi / 2, m + 1)
    A, PH = np.meshgrid(az, ph, indexing='ij')
    RD, HD = R - .5, 17.0
    P = np.stack([np.sin(A) * np.cos(PH) * RD, Y0 + 22.3 + np.sin(PH) * HD, np.cos(A) * np.cos(PH) * RD], -1)
    rho = (1 - PH / (math.pi / 2)) * .497
    r.surface('dome', P, np.stack([.5 + np.sin(A) * rho, .5 + np.cos(A) * rho], -1), toward=(0, Y0 + 15, 0))

    def light(s):
        for B in glow:
            s.area(B((0, 17.2, -2.2)), B.m[2], 6.8, 3.0, 78, (1, .76, .46))
        s.point((0, Y0 + 27.5, 0), 2800, (1, .78, .46), 1.6)
        s.area((0, Y0 + 26, 0), (0, -1, 0), 10, 10, 70, (1, .80, .50), 120)
        s.ambient((1, .86, .64), .045)
        for a in (0, 2.1, 4.2):
            s.point((math.sin(a) * 9, Y0 + 9, math.cos(a) * 9), 420, (.90, .90, 1.0), 3)
    return r, light, dict(probe=(0, Y0 + 9, 0), shots=dict(conjunction=((0, 36.6, 15.2), (0, 58.0, -6)), conj_side=((-8, 42, 8), (17, 50, -8)), conj_dome=((0, 40, 8), (0, 62, 0))), lm=2048, limit=10.0)


# ======================================================================= CHIMNEY
def chimney():
    r = Room('chimney')
    Y0, Y1 = 74.0, 133.0
    K = 3
    radius = lambda t: 10.9 - 5.0 * t ** .85
    twist = lambda t: TAU * (1.55 * t + .35 * t * t)
    # Ribbon widths swell and pinch, so the bands never read as a mechanical screw.
    duty = lambda t, i: .56 + .14 * np.sin(t * 5.2 + i * 2.1) - .08 * t
    nv, nu = 200, 14
    t = np.linspace(0, 1, nv)

    def pt(t, ang, rr):
        return np.stack([np.cos(ang) * rr, Y0 + (Y1 - Y0) * t, np.sin(ang) * rr], -1)
    axis = np.stack([np.zeros(nv), Y0 + (Y1 - Y0) * t + 4, np.zeros(nv)], 1)[:, None]
    for i in range(K):
        a0 = twist(t) + i * TAU / K
        wd = duty(t, i) * TAU / K
        u = np.linspace(0, 1, nu)
        # Cream ribbon: a full, leaning swell that overhangs the black channel.
        ang = a0[:, None] + wd[:, None] * u
        swell = np.sin(np.pi * u) ** .6 * (1.15 + .5 * u) + .15
        rr = radius(t)[:, None] - swell * (1 - .35 * t[:, None])
        P = pt(t[:, None] + 0 * ang, ang, rr)
        s = np.cumsum(np.concatenate([[0], np.linalg.norm(np.diff(P[:, nu // 2], axis=0), axis=1)]))
        UV = np.stack([np.broadcast_to(s[:, None] / 20, ang.shape), ang * 10 / 20], -1)
        r.surface('alabaster', P, UV, toward=axis)
        # Black channel, cut deep.
        gap = TAU / K - wd
        ang2 = (a0 + wd)[:, None] + gap[:, None] * u
        rr2 = radius(t)[:, None] - .15 + 1.5 * np.sin(np.pi * u) ** .5
        P2 = pt(t[:, None] + 0 * ang2, ang2, rr2)
        r.surface('obsidian', P2, toward=axis)
        for ang_e in (a0, a0 + wd):
            r.tube('gold', pt(t, ang_e, radius(t) - .22), .20 - .07 * t, 7)
        # A slim secondary fillet dividing each black channel.
        mid = a0 + wd + gap * (.52 + .12 * np.sin(t * 6 + i))
        w2 = gap * .10
        P3 = pt(t[:, None] + 0 * ang2[:, :5], mid[:, None] + w2[:, None] * np.linspace(-1, 1, 5), radius(t)[:, None] + .55 - .42 * (1 - np.linspace(-1, 1, 5) ** 2))
        r.surface('alabaster', P3, toward=axis)
        for e in (-1, 1):
            r.tube('gold', pt(t, mid + e * w2, radius(t) + .52), .085, 5)

    def bend(ribbon, t0, width, name, inner=.42):
        """Wrap an inscription along a ribbon's rising centre line, readable from below."""
        T = np.linspace(0, 1, 4000)
        c = twist(T) + ribbon * TAU / K + duty(T, ribbon) * TAU / K * inner
        rr = radius(T) - (np.sin(np.pi * inner) ** .6 * (1.15 + .5 * inner) + .15) * (1 - .35 * T) - .10
        L = pt(T, c, rr)
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))])
        s0 = np.interp(t0, T, d)
        h = width / ASPECT[name]

        def f(P):
            # The ribbon climbs anticlockwise seen from below, i.e. left to right when facing it.
            q = P[..., 0] / width + .5
            at = s0 + q * width
            tt = np.interp(at, d, T)
            C = np.stack([np.interp(at, d, L[:, k]) for k in range(3)], -1)
            C2 = np.stack([np.interp(at + .05, d, L[:, k]) for k in range(3)], -1)
            tan = unit(C2 - C)
            inn = unit(np.stack([-C[..., 0], 0 * tt, -C[..., 2]], -1))
            up = unit(np.cross(inn, tan))
            up = np.where(up[..., 1:2] < 0, -up, up)
            curve = P[..., 1:2] / h
            return C + up * P[..., 1:2] - inn * (curve ** 2) * .16
        return f
    quote(r, 'chimney', None, 27.0, z=0, bend=bend(0, .035, 27.0, 'chimney'), seg=.6)
    quote(r, 'apex', None, 22.0, z=0, bend=bend(1, .42, 22.0, 'apex'), seg=.6)
    # Oculus collar and the evening beyond it.
    r.lathe('gold', [(5.95, Y1 - .7), (5.55, Y1 - .35), (5.4, Y1 + .1), (5.4, Y1 + .9)], seg=64, inward=True)
    r.lathe('obsidian', [(6.6, Y1 - 1.2), (5.9, Y1 - .7)], seg=64, inward=True)
    r.lathe('gold', [(5.4, Y1 + .9), (5.15, Y1 + 1.1), (5.15, Y1 + 1.4)], seg=64, inward=True)
    r.panel('sky', Frame((0, Y1 + 1.5, 0), **CEIL), circle(0, 0, 5.6, 48), lit='vc', uv='fit')
    F = Frame((0, Y0, 0), **FLOOR)
    r.panel('floor-flag', F, circle(0, 0, 12.6, 64), density=.8)
    for q, w in ((9.4, .2), (8.9, .07), (4.0, .14), (3.7, .05)):
        strip(r, F, circle(0, 0, q, 60), w, closed=True)
    for k in range(12):
        a = k * TAU / 12
        strip(r, F, [(math.cos(a) * 4, math.sin(a) * 4), (math.cos(a) * 8.9, math.sin(a) * 8.9)], .07)
    nodes = []
    for i, tt in ((0, .30), (1, .50), (2, .72)):
        ang = twist(tt) + i * TAU / K + duty(tt, i) * TAU / K
        q = pt(np.array(tt), np.array(ang), radius(tt) - 1.25)
        nodes.append([round(float(v), 3) for v in q])

    def light(s):
        s.area((0, Y1 + 1.2, 0), (0, -1, 0), 9.4, 9.4, 330, (1, .84, .56), 175)
        s.point((0, Y0 + 7, 0), 520, (1, .84, .60), 2.5)
        s.point((0, Y0 + 24, 0), 560, (1, .84, .60), 2.5)
        s.point((0, Y0 + 42, 0), 420, (1, .84, .58), 2.0)
    return r, light, dict(probe=(0, Y0 + 14, 0), nodes=nodes, shots=dict(chimney=((1.5, 76.2, 5.2), (-.3, 134, -1.6)), chim_wall=((-4, 84, 4), (8, 92, -4))), lm=512, limit=6.0, fov=70)


# ======================================================================= AQUEDUCT
def aqueduct():
    r = Room('aqueduct')
    X0, X1, Z0, Z1 = 22.0, 44.0, 14.0, 54.0
    n = 5
    D = (Z1 - Z0) / n
    r.rect('water', Frame((0, .02, 0), **FLOOR), X0, -Z1, X1, -Z0, density=.8)
    left, right = Frame((X0, 0, 0), yaw=math.pi / 2), Frame((X1, 0, 0), yaw=-math.pi / 2)
    SP, RI = 8.2, 5.8
    arch = pointed(D, SP, RI, 12, SP)
    for frame, sign in ((left, -1), (right, 1)):
        holes = []
        lo = min(sign * Z0, sign * Z1)
        for k in range(n):
            c = lo + (k + .5) * D
            B = frame.at(c)
            holes.append(blind_bay(r, B, 4.4, 5.4, 3.6, lights=2, depth=1.0, back='glass' if (k % 2 == 0) == (sign < 0) else 'void', base=1.6) + (c, 0))
        pts = [(lo, 0), (lo + n * D, 0)]
        for k in range(n - 1, -1, -1):
            c = lo + (k + .5) * D
            pts += [(c + x, y) for x, y in arch[::-1]]
        r.panel('stone', frame, pts, holes)
    for k in range(n):
        groin_bay(r, X0, X1, Z0 + k * D, Z0 + (k + 1) * D, SP, RI, n=10, rib_r=.24)
    for k in range(n + 1):
        for s, x in ((1, X0), (-1, X1)):
            clustered_pier(r, Frame((x + s * .15, 0, Z0 + k * D), yaw=s * math.pi / 2), 0, SP, r=.55, shafts=5, cap_h=1.2, ring=False)
    big = pointed(X1 - X0, SP, RI, 18, SP)
    for z, yaw, q in ((Z0, 0, 1), (Z1, math.pi, 0)):
        F = Frame((33, 0, z), yaw=yaw)
        h = arch_door(r, F, 5.0, 4.2, 3.4, 1.4, 2, .36, recess=4)
        r.panel('stone', F, [(-11, 0), (11, 0)] + [tuple(p) for p in big[::-1]], [h])
        if q:
            r.box('carved', F, -8.6, 8.9, 0, 8.6, 10.8, .5, seg=1.2, bevel=.05, tile=9)
            r.run('carved', cornice(.4, .4), F((-8.8, 10.75, .4)), F((8.8, 10.75, .4)), (0, 0, 1), 1.2)
            quote(r, 'aqueduct', F, 16.0, 0, 9.85, z=.53)
    # The chute itself: a raised stone channel winding on low piers.
    ctrl = np.array([(26, 3.2, 49), (38, 3.8, 40), (39, 3.0, 26), (28, 2.4, 18), (26, 3.0, 32)], float)
    c = np.concatenate([[2 * ctrl[0] - ctrl[1]], ctrl, [2 * ctrl[-1] - ctrl[-2]]])
    path = []
    for i in range(1, len(c) - 2):
        for t in np.linspace(0, 1, 14, endpoint=i == len(c) - 3):
            path.append(.5 * ((2 * c[i]) + (-c[i - 1] + c[i + 1]) * t + (2 * c[i - 1] - 5 * c[i] + 4 * c[i + 1] - c[i + 2]) * t ** 2 + (-c[i - 1] + 3 * c[i] - 3 * c[i + 1] + c[i + 2]) * t ** 3))
    path = np.array(path)
    T = unit(np.gradient(path, axis=0) * [1, 0, 1])
    A = np.cross((0, 1, 0), T)
    r.sweep('carved', [(-1.5, -1.5), (-1.9, -.9), (-1.9, .55), (-1.4, .55), (-1.25, -.35), (1.25, -.35), (1.4, .55), (1.9, .55), (1.9, -.9), (1.5, -1.5), (-1.5, -1.5)], path, A, (0, 1, 0), inside=(0, -.8))
    r.sweep('water', [(-1.3, -.05), (1.3, -.05)], path, A, (0, 1, 0), inside=(0, -.8))
    for e in (-1.65, 1.65):
        r.tube('gold', path + A * e + (0, .57, 0), .06, 6)
    for i in range(4, len(path), 9):
        p = path[i]
        r.lathe('carved', base_profile(.55, 0, .5) + shaft_profile(.55, .5, p[1] - 1.9, 1) + [(.95, p[1] - 1.5)], (p[0], 0, p[2]), seg=10)

    def light(s):
        for frame, sign in ((left, -1), (right, 1)):
            lo = min(sign * Z0, sign * Z1)
            for k in range(n):
                if (k % 2 == 0) == (sign < 0):
                    q = frame((lo + (k + .5) * D, 5, -.8))
                    s.area(q, frame.m[2], 4, 6, 30, (1, .85, .62) if sign < 0 else (.70, .82, 1.0))
        s.point((33, 9, 34), 160, (1, .8, .5), 2)
    return r, light, dict(probe=(33, 5.5, 34), slide=[[round(float(v), 3) for v in p] for p in path[::3]], shots=dict(aqueduct=((33, 6.4, 51), (32, 5.6, 16)),), lm=2048)


# ======================================================================= EXTERIOR
def exterior():
    r = Room('exterior')
    HB, HT, PR = 78.0, 132.0, 112.0
    courses = 24
    cap_y = 116.0
    ch = cap_y / courses
    for i in range(courses):
        y0, y1 = i * ch, (i + 1) * ch
        a, b = HB * (1 - y0 / HT), HB * (1 - y1 / HT)
        # Slightly battered riser and a clear weathered ledge.
        top = (a + b) / 2 + .15
        band = i % 6 == 5
        for k in range(4):
            F = Frame((0, 0, 0), yaw=k * math.pi / 2)
            m = max(2, int(2 * a / 7))
            u = np.linspace(-1, 1, m + 1)
            prof = [(a, y0), (a - .3, y0 + ch * .35), (top + .25, y1 - .35), (top + .1, y1), (b - .1, y1)]
            P = np.array([[F((q * w, y, w)) for w, y in prof] for q in u])
            r.surface('stone', P, np.stack(np.meshgrid(u * a / 26, np.cumsum([0, ch * .35, ch * .6, .4, top - b]) / 26 + i * .37, indexing='ij'), -1), away=(0, y0 - 30, 0))
            if band:
                P = np.array([[F((q * w, y, w)) for w, y in ((top + .5, y1 - 1.5), (top + .85, y1 - 1.2), (top + .85, y1 - .5), (top + .4, y1 - .2))] for q in u])
                r.surface('gold', P, away=(0, y0 - 30, 0), tile=9)
    # Gilded capstone with an open crown.
    a, b = HB * (1 - cap_y / HT) + .6, 3.6
    for k in range(4):
        F = Frame((0, 0, 0), yaw=k * math.pi / 2)
        u = np.linspace(-1, 1, 7)
        for mat, prof in (('obsidian', [(a + .5, cap_y - .6), (a + .5, cap_y + .8)]), ('gold', [(a + .5, cap_y + .8), (a, cap_y + 1.0)] + [(a + (b - a) * t, cap_y + 1 + (HT - cap_y - 1) * .78 * t) for t in np.linspace(.15, 1, 6)])):
            P = np.array([[F((q * w, y, w)) for w, y in prof] for q in u])
            r.surface(mat, P, away=(0, cap_y - 20, 0), tile=7)
        # Corner ribs, black stone edged in gold.
        q0, q1 = vec(HB + .6, 0, HB + .6), vec(a + .4, cap_y, a + .4)
        beam(r, 'obsidian', F(q0), F(q1), 3.0, 3.0, seg=9)
        d = unit(vec(1, .9, 1))
        for off in (d * 1.75,):
            r.tube('gold', np.linspace(F(q0 + off), F(q1 + off), 14), .42, 6)

    # Gabled lucarnes glowing on every face.
    def lucarne(F, x, y, s):
        z = HB * (1 - y / HT)
        L = F.at(x, y, z + .4 * s)
        w, sp, ri = 3.0 * s, 4.2 * s, 2.6 * s
        d = 7.5 * s
        h = arch_door(r, L, w, sp, ri, .7 * s, 2, .28 * s, back='glass')
        tracery(r, L, w, sp, ri, 2, 0, .12 * s, .16 * s, z=-.35 * s)
        gable = [(-2.7 * s, 0), (2.7 * s, 0), (2.7 * s, 5.6 * s), (0, 10.2 * s), (-2.7 * s, 5.6 * s)]
        r.panel('stone', L, gable, [h], lit='vc')
        for q in (-1, 1):
            r.box('stone', L, q * 2.7 * s - .05, 0, -d, q * 2.7 * s + .05, 5.6 * s, 0, seg=2)
            u = unit(vec(-q * 2.7, 4.6, 0))
            RF = Frame(L((q * 3.0 * s, 5.1 * s, 0)), x=-L.m[2] * q, y=u[0] * L.m[0] + u[1] * L.m[1], z=np.cross(-L.m[2] * q, u[0] * L.m[0] + u[1] * L.m[1]))
            ln = math.hypot(3.0, 5.1) * s
            r.box('carved', RF, min(-.4 * q, d * q) , 0, -.12, max(-.4 * q, d * q), ln, .22, seg=2.2)
            crockets(r, L.at(0, 0, .2), [(q * 3.05 * s, 5.4 * s), (0, 10.6 * s)][::(1 if q > 0 else -1)], .34 * s, 1.5 * s)
            pinnacle(r, L.at(q * 3.1 * s, 0, .3 * s), 0, 7.4 * s, .55 * s)
        r.lathe('gold', [(.02, 12.2 * s), (.16 * s, 11.6 * s), (.42 * s, 11.2 * s), (.16 * s, 10.8 * s), (.2 * s, 10.2 * s)][::-1], frame=L, seg=8)

    def pinnacle(room, f, y0, h, w):
        room.box('carved', f, -w, y0, -w, w, y0 + h * .62, w, seg=max(1.4, h * .2), bevel=.08 * w)
        k = math.sqrt(2)
        room.lathe('carved', [(w * 1.25 * k, y0 + h * .60), (w * 1.25 * k, y0 + h * .64), (w * .95 * k, y0 + h * .66), (w * .10, y0 + h)], frame=f, seg=4, rot=math.pi / 4)
        room.lathe('gold', [(w * .1, y0 + h * .985), (w * .30, y0 + h * 1.02), (.02, y0 + h * 1.09)], frame=f, seg=6)
        for c in range(4):
            g = f.at(yaw=c * math.pi / 2 + math.pi / 4)
            for t in (.72, .82, .91):
                rr = w * .95 * k * (1 - (t - .66) / .34)
                acanthus(room, 'carved', g, y0 + h * t, rr * .95, w * .8, w * .7, curl=.8, flare=.6, nu=5)
    for k in range(4):
        F = Frame((0, 0, 0), yaw=k * math.pi / 2)
        for x, y, s in ((-34, 19.6, 1.25), (34, 19.6, 1.25), (-16, 48.6, 1.15), (16, 48.6, 1.15), (0, 77.6, 1.05)) + (((0, 19.6, 1.25),) if k else ()):
            lucarne(F, x, y, s)

    # ---- the west-front porch
    PZ = 84.0
    E = Frame((0, 0, PZ))
    door = dict(w=11.0, spring=11.0, rise=9.0)
    h = arch_door(r, E, door['w'], door['spring'], door['rise'], 5.0, 5, .62, recess=9.0)
    r.planar('azure', E.at(0, 0, -4.6), [(-.10, 0), (-.07, .08), (.07, .08), (.10, 0)], pointed(10.4, 11.0, 8.7, 18))
    r.panel('stone', E, [(-11, 0), (11, 0), (11, 27), (0, 47), (-11, 27)], [h, circle(0, 32.2, 3.9, 28)])
    r.planar('carved', E, archivolt(1.2, 2, .34), circle(0, 32.2, 3.25, 32)[::-1], closed=True)
    r.panel('glass', E.at(0, 0, -1.2), circle(0, 32.2, 3.3, 28), lit='vc', uv=2.6)
    for k in range(8):
        a = k * TAU / 8
        r.planar('carved', E.at(0, 0, -.6), BAR(.09, .15), foil(math.cos(a) * 2.25, 32.2 + math.sin(a) * 2.25, .78, 4, 5), closed=True)
    r.planar('carved', E.at(0, 0, -.6), BAR(.11, .18), foil(0, 32.2, 1.25, 6, 5), closed=True)
    r.box('carved', E, -10.6, 23.2, 0, 10.6, 26.4, .8, seg=1.5, bevel=.08, tile=9)
    r.run('carved', cornice(.8, .8), E((-11, 26.3, .5)), E((11, 26.3, .5)), (0, 0, 1), 1.4)
    r.run('gold', [(0, 0), (0, .25), (.25, .25), (.25, 0)], E((-10.6, 23.0, .8)), E((10.6, 23.0, .8)), (0, 0, 1), 1.4)
    quote(r, 'threshold', E, 19.0, 0, 24.8, z=.84)
    for s in (-1, 1):
        beam(r, 'carved', E((s * 11.6, 26.2, .2)), E((0, 47.4, .2)), 1.4, 1.1, up=(0, 0, 1), seg=1.8, bevel=.1)
        beam(r, 'gold', E((s * 11.0, 26.6, .95)), E((0, 46.6, .95)), .28, .22, up=(0, 0, 1), seg=1.8)
        crockets(r, E.at(0, 0, .2), [(s * 12.2, 27), (0, 48.4)][::(1 if s > 0 else -1)], .62, 2.2)
        for x, hh, w in ((13.2, 46, 1.9), (18.6, 32, 1.6)):
            T = E.at(s * x, 0, .8)
            pinnacle(r, T, 0, hh, w)
            for y0, y1 in ((3, hh * .28), (hh * .32, hh * .58)):
                G = T.at(0, 0, w + .01)
                hw = w * .56
                tracery(r, G, hw * 2, y1 - hw * 1.8, hw * 1.7, 2, y0, .10, .14)
        r.panel('stone', E.at(s * 15.9, 0, -.8), [(-3, 0), (3, 0), (3, 22), (0, 27), (-3, 22)], [blind_bay(r, E.at(s * 15.9, 0, -.8), 2.6, 12, 2.6, lights=2, depth=.8, base=2.0, size=.24)], lit='vc')
        r.box('stone', E, min(s * 11, s * 20), 0, -14, max(s * 11, s * 20), 26, -1.4, seg=3.5)
        r.box('stone', E, min(s * 11.4, s * 10.9), 0, -14, max(s * 11.4, s * 10.9), 27, -.2, seg=3.5)
        place(r, 'imp', E.at(s * 13.2, 28.7, 2.3, yaw=-s * .35), 1.9)
    r.lathe('gold', [(.05, 47.2), (.35, 47.6), (.30, 48.6), (.95, 49.4), (.35, 50.2), (.2, 51.4), (.02, 53)], frame=E, seg=10)
    # ---- terrace, causeway, mirror pool and obelisks
    r.lathe('stone', [(PR + 24, -44), (PR + 1.5, -1.2)], seg=72, tile=26)
    r.lathe('carved', [(PR + 1.5, -1.6), (PR + 1.9, -1.2), (PR + 1.9, -.5), (PR + 1.0, 0)], seg=72, tile=9)
    disc = circle(0, 0, PR + 1.1, 72)
    basin = [(-8, -108.5), (8, -108.5), (8, -90.5), (-8, -90.5)]
    r.panel('stone', Frame(**FLOOR), disc, [basin], density=1.0, uv=22.0)
    F = Frame((0, .02, 0), **FLOOR)
    for q, w in ((109, .8), (106.5, .25)):
        strip(r, F, circle(0, 0, q, 96), w, .06, closed=True)
    r.rect('water', Frame((0, -.35, 0), **FLOOR), -8.2, -108.7, 8.2, -90.3)
    r.planar('obsidian', Frame(**FLOOR), [(0, -.6), (0, .25), (.9, .25), (.9, 0)], basin, closed=True, inside=(.5, -.2))
    strip(r, Frame((0, .26, 0), **FLOOR), [(-8.5, -109), (8.5, -109), (8.5, -90), (-8.5, -90)], .16, .04, closed=True)
    for z in (88, 95, 102):
        for x in (-13.5, 13.5) + ((-24, 24) if z < 100 else ()):
            f = Frame((x, 0, z), yaw=0)
            r.box('carved', f, -1.7, 0, -1.7, 1.7, 1.5, 1.7, seg=1.7, bevel=.1)
            k = math.sqrt(2)
            r.lathe('gold', [(1.25 * k, 1.5), (1.25 * k, 1.75), (1.08 * k, 1.85)], frame=f, seg=4, rot=math.pi / 4)
            r.lathe('obsidian', [(1.05 * k + (.62 - 1.05) * k * t, 1.85 + 13 * t) for t in np.linspace(0, 1, 7)], frame=f, seg=4, rot=math.pi / 4)
            r.lathe('gold', [(.64 * k, 14.85), (.64 * k, 15.0), (.02, 16.7)], frame=f, seg=4, rot=math.pi / 4)

    def light(s):
        s.sun((.42, -.62, -.66), 4.6, (1, .90, .74), 1.0)
        s.ambient((.62, .80, .92), .75)
    return r, light, dict(probe=(0, 14, 98), shots=dict(exterior=((0, 30, 178), (0, 52, 0)), porch=((13, 9, 118), (0, 22, 80)), porch_quote=((0, 24.8, 96), (0, 24.8, 84))), lm=2048, limit=4.0, fov=66)


# ======================================================================= MOVING PARTS
def props():
    """Kinetic pieces, exported unlit: switch, crystal, balance and astrolabe rings."""
    out = {}

    def part(name):
        out[name] = Room(name)
        return out[name]

    r = part('switch')
    hw, hh = .82, 1.18
    top, bot = vec(0, hh, 0), vec(0, -hh, 0)
    eq = [vec(hw, 0, 0), vec(0, 0, hw), vec(-hw, 0, 0), vec(0, 0, -hw)]
    for k in range(4):
        a, b = eq[k], eq[(k + 1) % 4]
        for apex in (top, bot):
            V = np.array([a, b, apex])
            F = np.array([[0, 1, 2]])
            n = np.cross(V[1] - V[0], V[2] - V[0])
            if n @ V.mean(0) < 0:
                F = F[:, ::-1]
            r.add('obsidian', V, F, V[:, [0, 1]] / 3 + k * .21)
            n = unit(V.mean(0)) * .012
            # Inner gold lines meet at the equator, framing the azure heart.
            for p, q in ((a * .48 + apex * .52, a * .5 + b * .5), (b * .48 + apex * .52, a * .5 + b * .5)):
                r.tube('gold', [p + n, q + n], .014, 5)
            r.tube('gold', [apex * .52 + a * .48 + n, apex * .52 + b * .48 + n], .014, 5)
        r.tube('gold', [a, b], .024, 6)
        r.tube('gold', [a, top], .026, 6)
        r.tube('gold', [a, bot], .026, 6)
    for p in (top, bot):
        r.lathe('gold', [(.02, -.07), (.06, 0), (.02, .07)], p, seg=8)

    r = part('crystal')
    ring = [(math.cos(q * TAU / 6) * .46, math.sin(q * TAU / 6) * .46) for q in range(6)]
    for q in range(6):
        a, b = ring[q], ring[(q + 1) % 6]
        for tri in ([(a[0], .22, a[1]), (b[0], .22, b[1]), (0, 1.05, 0)], [(a[0], -.22, a[1]), (b[0], -.22, b[1]), (0, -1.05, 0)]):
            r.add('azure', np.array(tri), [[0, 1, 2]], np.zeros((3, 2)))
        r.add('azure', np.array([(a[0], .22, a[1]), (b[0], .22, b[1]), (b[0], -.22, b[1]), (a[0], -.22, a[1])]), [[0, 1, 2], [0, 2, 3]], np.zeros((4, 2)))
        for y in (-.22, .22):
            r.tube('gold', [(a[0], y, a[1]), (b[0], y, b[1])], .018, 5)
        r.tube('gold', [(a[0], .22, a[1]), (0, 1.05, 0)], .014, 5)
        r.tube('gold', [(a[0], -.22, a[1]), (0, -1.05, 0)], .014, 5)

    r = part('scale')
    r.lathe('gold', [(.02, 3.1), (.10, 2.4), (.22, 1.9), (.12, 1.6), (.30, 1.35), (.62, 1.15), (.70, .8), (.45, .55), (.85, .25), (.95, 0), (.85, -.3), (.42, -.6), (.32, -1.4), (.24, -6.0), (.28, -11.4), (.62, -11.8), (.78, -12.2), (.62, -12.6), (.30, -12.9), (.42, -13.3), (.12, -13.9), (.02, -14.7)][::-1], seg=20)
    for k in range(10):
        a = k * TAU / 10
        acanthus(r, 'gold', Frame((0, 0, 0), yaw=a), .1, .60, 1.0, .42, curl=.7, flare=.45, nu=6)
    for s in (-1, 1):
        r.lathe('gold', [(.02, 0), (.10, .5), (.16, 1.0), (.12, 2.2), (.20, 2.6), (.10, 2.9), (.04, 3.6)], frame=Frame((s * .5, -12.2, 0), x=(0, 0, 1), y=(s, 0, 0), z=np.cross((0, 0, 1), (s, 0, 0))), seg=10)
        c = vec(s * 6.2, -5.2, 0)
        G = Frame(c, x=unit(vec(.62, s * -.50, .62)), y=unit(vec(s * .30, .86, .10)), z=np.cross(unit(vec(.62, s * -.50, .62)), unit(vec(s * .30, .86, .10))))
        G.m[1] = np.cross(G.m[2], G.m[0])
        G.m = np.array([unit(q) for q in G.m])
        q = circle(0, 0, 1, 40)
        for rad, t in ((2.7, .15), (2.42, .05), (1.25, .07)):
            r.planar('gold', G, [(-t, -t), (-t, t), (t, t), (t, -t), (-t, -t)], q * rad, closed=True, inside=(0, 0))
        G2 = Frame(c, x=G.m[2], y=G.m[1], z=-G.m[0])
        r.planar('gold', G2, [(-.06, -.06), (-.06, .06), (.06, .06), (.06, -.06), (-.06, -.06)], q * 1.2, closed=True, inside=(0, 0))
        r.tube('gold', [G((-2.7, 0, 0)), G((2.7, 0, 0))], .05, 6)
        r.tube('gold', [G((0, -2.7, 0)), G((0, 2.7, 0))], .05, 6)
        r.lathe('gold', [(.02, -.35), (.26, -.18), (.30, 0), (.26, .18), (.02, .35)], c, seg=12)

        def chain(p, q):
            p, q = np.asarray(p, float), np.asarray(q, float)
            L = np.linalg.norm(q - p)
            n = int(L / .30)
            u = unit(q - p)
            v = unit(np.cross(u, (0, 0, 1) if abs(u[2]) < .9 else (1, 0, 0)))
            w = np.cross(u, v)
            for i in range(n):
                m = p + (q - p) * (i + .5) / n
                e = v if i % 2 else w
                a = np.linspace(0, TAU, 9)[:-1]
                r.tube('gold', m + np.outer(np.cos(a) * .21, u) + np.outer(np.sin(a) * .10, e), .034, 4, closed=True)
        chain((s * .7, .3, .15), G((0, 2.7, 0)))
        chain((s * .7, .1, -.15), G((-2.7 * s, 0, 0)))
        bob = c + (s * .3, -2.9, 0)
        chain(G((0, -2.7, 0)), bob + (0, .2, 0))
        r.lathe('gold', [(.02, .35), (.16, .2), (.10, .05), (.34, -.1), (.50, -.45), (1.0, -.7), (1.12, -.95)][::-1], bob, seg=24)
        r.lathe('obsidian', [(1.12, -.95), (1.16, -1.5), (1.12, -2.0)][::-1], bob, seg=24)
        r.lathe('gold', ring_profile(1.12, -1.32, .05, .07), bob, seg=24)
        r.lathe('gold', ring_profile(1.10, -2.05, .06, .09), bob, seg=24)
        r.lathe('obsidian', [(1.08, -2.1), (.85, -3.0), (.42, -4.3)][::-1], bob, seg=24)
        r.lathe('gold', [(.44, -4.25), (.30, -4.7), (.12, -5.2), (.16, -5.35), (.02, -5.9)][::-1], bob, seg=16)
    r.lathe('gold', [(.02, 0), (.12, .4), (.20, .5), (.62, 1.5), (.80, 1.55), (.84, 1.75), (.70, 1.8), (.1, 1.6)], (4.4, -9.8, .4), seg=20)

    flat = Frame(x=(1, 0, 0), y=(0, 0, 1), z=(0, -1, 0))
    sq = lambda t, d=None: [(-t, -(d or t)), (-t, d or t), (t, d or t), (t, -(d or t)), (-t, -(d or t))]
    r = part('astro-outer')
    for rad, t in ((10.4, .26), (9.8, .08), (7.0, .20), (6.5, .06)):
        r.planar('gold', flat, sq(t, .22), circle(0, 0, rad, 80), closed=True, inside=(0, 0))
    for k in range(16):
        a = (k + .5) * TAU / 16
        c = (math.cos(a) * 8.4, math.sin(a) * 8.4)
        r.planar('gold', flat, sq(.09, .14), circle(*c, 1.28, 20), closed=True, inside=(0, 0))
        r.planar('gold', flat, sq(.06, .10), foil(*c, 1.12, 6, 5, rot=a), closed=True, inside=(0, 0))
        r.planar('gold', flat, sq(.05, .08), circle(*c, .36, 10), closed=True, inside=(0, 0))
        a = k * TAU / 16
        r.tube('gold', [flat((math.cos(a) * 7, math.sin(a) * 7, 0)), flat((math.cos(a) * 9.8, math.sin(a) * 9.8, 0))], .08, 6)
        L = 3.4 if k % 4 == 0 else .7
        r.tube('gold', [flat((math.cos(a) * 10.4, math.sin(a) * 10.4, 0)), flat((math.cos(a) * (10.4 + L), math.sin(a) * (10.4 + L), 0))], [.12, .015], 6)
        if k % 4 == 0:
            for q in (11.2, 12.2):
                r.planar('gold', flat, sq(.06, .1), foil(math.cos(a) * q, math.sin(a) * q, .55 if q < 12 else .38, 4, 5, rot=a), closed=True, inside=(0, 0))
    r = part('astro-mid')
    for rad, t in ((6.1, .15), (4.3, .14), (4.0, .05)):
        r.planar('gold', flat, sq(t, .18), circle(0, 0, rad, 64), closed=True, inside=(0, 0))
    for k in range(12):
        a = k * TAU / 12
        G = Frame(x=-math.sin(a) * flat.m[0] + math.cos(a) * flat.m[1], y=math.cos(a) * flat.m[0] + math.sin(a) * flat.m[1], z=flat.m[2])
        r.planar('gold', G, sq(.07, .11), pointed(1.7, 5.0, .9, 5, 4.3), inside=(0, 0))
        r.planar('gold', G, sq(.05, .09), circle(0, 4.95, .34, 10), closed=True, inside=(0, 0))
    for k in range(72):
        a = k * TAU / 72
        r.tube('gold', [flat((math.cos(a) * (5.75 if k % 6 else 5.5), math.sin(a) * (5.75 if k % 6 else 5.5), 0)), flat((math.cos(a) * 6.1, math.sin(a) * 6.1, 0))], .03, 4)
    r = part('astro-inner')
    for rad, t in ((3.5, .10), (1.75, .13), (1.45, .05)):
        r.planar('gold', flat, sq(t, .18), circle(0, 0, rad, 48), closed=True, inside=(0, 0))
    for k in range(24):
        a = k * TAU / 24
        e = 5.7 if k % 6 == 0 else 3.5
        r.tube('gold', [flat((math.cos(a) * 1.75, math.sin(a) * 1.75, 0)), flat((math.cos(a) * e, math.sin(a) * e, 0))], [.075, .03], 6)
    r.add('azure', np.array([(1.15 * math.cos(q * TAU / 16), 0, 1.15 * math.sin(q * TAU / 16)) for q in range(16)] + [(0, .55, 0), (0, -.55, 0)]),
          [[q, (q + 1) % 16, 16] for q in range(16)] + [[(q + 1) % 16, q, 17] for q in range(16)], np.zeros((18, 2)))
    return out


ROOMS = dict(exterior=exterior, nave=nave, sieve=sieve, maat=maat, crossing=crossing, conjunction=conjunction, chimney=chimney, aqueduct=aqueduct)
