"""Procedural Gothic / Egyptian masonry kit.

Everything is built in the pyramid's local three.js space (x right, y up, z towards
the entrance). Parts are either lightmapped (`lm`: large flat charts) or lit per
vertex (`vc`: mouldings, tracery and sculpture). Keep faces oriented outwards: the
light bake samples the side the normals point to.
"""
import math

import mapbox_earcut as earcut
import numpy as np

TAU = math.tau

# Texture tile size, in local units, for each material.
TILE = dict(stone=8.0, carved=6.0, cream=11.0, plaster=12.0, alabaster=16.0, obsidian=9.0, gold=3.0, vault=8.0, void=8.0,
            **{'floor-nave': 13.0, 'floor-flag': 7.0, 'floor-cream': 12.0})


def vec(*a):
    return np.array(a, float)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


class Frame:
    """A placement: local x across, y up, z towards the viewer."""

    def __init__(self, o=(0, 0, 0), yaw=0.0, x=None, y=None, z=None):
        self.o = np.asarray(o, float)
        if x is None:
            c, s = math.cos(yaw), math.sin(yaw)
            x, y, z = (c, 0, -s), (0, 1, 0), (s, 0, c)
        self.m = np.array([unit(x), unit(y), unit(z)])

    def __call__(self, p):
        return np.asarray(p, float) @ self.m + self.o

    def at(self, x=0, y=0, z=0, yaw=0.0):
        c, s = math.cos(yaw), math.sin(yaw)
        r = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]]) @ self.m
        return Frame(self((x, y, z)), x=r[0], y=r[1], z=r[2])


class Room:
    def __init__(self, name):
        self.name = name
        self.parts = []

    # ------------------------------------------------------------ core
    def add(self, mat, V, F, UV, chart=None, density=1.0):
        """chart: (n,2) coordinates in units for lightmapped parts, or None."""
        F = np.asarray(F, np.int64)
        V = np.asarray(V, float)
        e1, e2 = V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]
        keep = np.linalg.norm(np.cross(e1, e2), axis=1) > 1e-9
        self.parts.append(dict(mat=mat, V=V, F=F[keep], UV=np.asarray(UV, float), chart=None if chart is None else np.asarray(chart, float), density=density))

    def include(self, parts, frame=None, scale=1.0):
        for p in parts:
            V = p['V'] * scale
            self.parts.append(dict(p, V=frame(V) if frame else V))

    @staticmethod
    def quads(n, m, wrap_n=False, wrap_m=False):
        i = np.arange(n if wrap_n else n - 1)
        j = np.arange(m if wrap_m else m - 1)
        I, J = [a.ravel() for a in np.meshgrid(i, j, indexing='ij')]
        I2, J2 = (I + 1) % n, (J + 1) % m
        a, b, c, d = I * m + J, I2 * m + J, I2 * m + J2, I * m + J2
        return np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])

    def surface(self, mat, P, UV=None, chart=None, toward=None, away=None, density=1.0, tile=None):
        """Grid surface P[n,m,3], oriented towards/away from a reference point (or array)."""
        n, m = P.shape[:2]
        V = P.reshape(-1, 3)
        F = self.quads(n, m)
        ref = toward if toward is not None else away
        if ref is not None:
            c = V[F].mean(1)
            nrm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
            r = np.asarray(ref, float)
            if r.ndim > 1:
                r = np.broadcast_to(r, P.shape).reshape(-1, 3)[F[:, 0]]
            s = np.sum(nrm * (r - c))
            if (s < 0) == (toward is not None):
                F = F[:, ::-1]
        if UV is None:
            t = tile or TILE.get(mat, 6.0)
            du = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))])
            dv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))])
            UV = np.stack(np.meshgrid(du / t, dv / t, indexing='ij'), -1)
        if chart is True:
            du = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).max(1))])
            dv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).max(0))])
            chart = np.stack(np.meshgrid(du, dv, indexing='ij'), -1).reshape(-1, 2)
        self.add(mat, V, F, np.asarray(UV).reshape(-1, 2), chart, density)

    # ------------------------------------------------------------ primitives
    def sweep(self, mat, profile, path, A, B, inside=None, closed=False, tile=None, uv=None, flip=False):
        """Sweep profile (a,b) along path points with per-point axes A and B."""
        profile, path = np.asarray(profile, float), np.asarray(path, float)
        A, B = np.broadcast_to(A, path.shape), np.broadcast_to(B, path.shape)
        if closed:
            path, A, B = (np.concatenate([q, q[:1]]) for q in (path, A, B))
        P = path[:, None] + profile[None, :, :1] * A[:, None] + profile[None, :, 1:2] * B[:, None]
        ins = np.asarray(inside if inside is not None else (profile[0] + profile[-1]) / 2)
        ref = (path + ins[0] * A + ins[1] * B)[:, None]
        t = tile or TILE.get(mat, 6.0)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        q = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(profile, axis=0), axis=1))])
        if uv == 'strip':  # ornament strips: u repeats every 4 heights, v spans the profile
            UV = np.stack(np.meshgrid(s / (q[-1] * 4), q / q[-1], indexing='ij'), -1)
        else:
            UV = np.stack(np.meshgrid(s / t, q / t, indexing='ij'), -1)
        kw = dict(toward=ref) if flip else dict(away=ref)
        self.surface(mat, P, UV, **kw)

    def planar(self, mat, frame, profile, pts, closed=False, **kw):
        """Sweep along a 2D path in the frame's xy-plane. Profile a = left of travel, b = +z."""
        pts = np.asarray(pts, float)
        prev = np.roll(pts, 1, 0) if closed else np.concatenate([2 * pts[:1] - pts[1:2], pts[:-1]])
        nxt = np.roll(pts, -1, 0) if closed else np.concatenate([pts[1:], 2 * pts[-1:] - pts[-2:-1]])
        t0, t1 = unit(pts - prev), unit(nxt - pts)
        n0, n1 = np.stack([-t0[:, 1], t0[:, 0]], 1), np.stack([-t1[:, 1], t1[:, 0]], 1)
        m = unit(n0 + n1)
        m = m / np.clip(np.sum(m * n1, 1), 0.45, 1)[:, None]
        z0 = np.zeros((len(pts), 1))
        path = frame(np.concatenate([pts, z0], 1))
        A = np.concatenate([m, z0], 1) @ frame.m
        self.sweep(mat, profile, path, A, frame.m[2], closed=closed, **kw)

    def run(self, mat, profile, p0, p1, normal, seg=1.6, **kw):
        """Straight moulding from p0 to p1. Profile a = +y, b = out along normal."""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        n = max(2, int(np.linalg.norm(p1 - p0) / seg) + 1)
        path = p0 + (p1 - p0) * np.linspace(0, 1, n)[:, None]
        self.sweep(mat, profile, path, vec(0, 1, 0), unit(normal), **kw)

    def lathe(self, mat, profile, o=(0, 0, 0), seg=16, a0=0.0, a1=TAU, scale=(1, 1), inward=False, tile=None, rot=0.0, frame=None, uv=None):
        profile = np.asarray(profile, float)
        a = np.linspace(a0, a1, seg + 1) + rot
        P = np.stack([np.outer(np.cos(a), profile[:, 0]) * scale[0], np.broadcast_to(profile[:, 1], (seg + 1, len(profile))), np.outer(np.sin(a), profile[:, 0]) * scale[1]], -1)
        axis = np.stack([np.zeros((seg + 1, len(profile))), P[..., 1], np.zeros((seg + 1, len(profile)))], -1)
        # Caps and shoulders: judge orientation from the profile's own direction instead.
        d = np.diff(profile, axis=0)
        fr = frame or Frame(o)
        P2 = fr(P)
        t = tile or TILE.get(mat, 6.0)
        q = np.concatenate([[0], np.cumsum(np.linalg.norm(d, axis=1))])
        rmax = max(1e-3, profile[:, 0].max())
        if uv == 'strip':
            reps = max(1, round(rmax * (a1 - a0) / (q[-1] * 4)))
            UV = np.stack(np.meshgrid(np.linspace(0, reps, seg + 1), q / q[-1], indexing='ij'), -1)
        else:
            UV = np.stack(np.meshgrid(a * rmax / t, q / t, indexing='ij'), -1)
        n, m = P2.shape[:2]
        V, F = P2.reshape(-1, 3), self.quads(n, m)
        nrm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        # Outward for a profile listed bottom-to-top is (dy, -dr).
        nr = d[:, 1]
        want = np.stack([np.outer(np.cos((a[:-1] + a[1:]) / 2), nr), np.broadcast_to(-d[:, 0], (n - 1, m - 1)), np.outer(np.sin((a[:-1] + a[1:]) / 2), nr)], -1).reshape(-1, 3) @ fr.m
        s = np.sum(nrm * np.concatenate([want, want]))
        if (s < 0) != inward:
            F = F[:, ::-1]
        self.add(mat, V, F, UV.reshape(-1, 2))

    def tube(self, mat, pts, r, seg=8, closed=False, tile=None):
        pts = np.asarray(pts, float)
        r = np.broadcast_to(r, len(pts))
        prev = np.roll(pts, 1, 0) if closed else np.concatenate([pts[:1], pts[:-1]])
        nxt = np.roll(pts, -1, 0) if closed else np.concatenate([pts[1:], pts[-1:]])
        t = unit(nxt - prev)
        up = vec(0, 1, 0) if abs(t[0][1]) < 0.9 else vec(1, 0, 0)
        A = [unit(np.cross(t[0], up))]
        for i in range(1, len(pts)):
            v = A[-1] - t[i] * np.dot(A[-1], t[i])
            A.append(unit(v))
        A = np.array(A)
        B = np.cross(t, A)
        if closed:
            pts, A, B, r = (np.concatenate([q, q[:1]]) for q in (pts, A, B, r))
        th = np.linspace(0, TAU, seg + 1)
        P = pts[:, None] + r[:, None, None] * (np.cos(th)[None, :, None] * A[:, None] + np.sin(th)[None, :, None] * B[:, None])
        self.surface(mat, P, away=pts[:, None], tile=tile)

    def panel(self, mat, frame, outer, holes=(), density=1.0, uv=None, lit='lm', offset=(0, 0)):
        """Flat polygon in the frame's xy-plane facing +z, with holes."""
        rings = [np.asarray(outer, float)] + [np.asarray(h, float) for h in holes]
        P = np.concatenate(rings)
        ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
        F = earcut.triangulate_float64(P, ends).reshape(-1, 3).astype(np.int64)
        a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
        cr = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        F[cr < 0] = F[cr < 0][:, ::-1]
        V = frame(np.concatenate([P, np.zeros((len(P), 1))], 1))
        if uv == 'fit':
            lo, hi = P.min(0), P.max(0)
            UV = (P - lo) / (hi - lo)
        elif uv == 'strip':
            lo, hi = P.min(0), P.max(0)
            h = hi[1] - lo[1]
            UV = np.stack([(P[:, 0] - lo[0]) / (h * 4), (P[:, 1] - lo[1]) / h], 1)
        elif isinstance(uv, (int, float)):
            UV = (P + np.asarray(offset)) / uv
        else:
            UV = (P + np.asarray(offset)) / TILE.get(mat, 6.0)
        self.add(mat, V, F, UV, P if lit == 'lm' else None, density)

    def rect(self, mat, frame, x0, y0, x1, y1, holes=(), **kw):
        self.panel(mat, frame, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], holes, **kw)

    def box(self, mat, frame, x0, y0, z0, x1, y1, z1, seg=2.0, bevel=0.0, tile=None):
        """Vertex-lit block, subdivided so lighting has somewhere to live."""
        for ax in range(3):
            u, v = (ax + 1) % 3, (ax + 2) % 3
            lo, hi = vec(x0, y0, z0), vec(x1, y1, z1)
            for side in (0, 1):
                nu, nv = (max(2, int((hi[k] - lo[k]) / seg) + 2) for k in (u, v))
                U, W = np.meshgrid(np.linspace(lo[u] + bevel, hi[u] - bevel, nu), np.linspace(lo[v] + bevel, hi[v] - bevel, nv), indexing='ij')
                P = np.zeros((nu, nv, 3))
                P[..., u], P[..., v], P[..., ax] = U, W, (hi if side else lo)[ax]
                t = tile or TILE.get(mat, 6.0)
                UV = np.stack([(W if u == 1 else U), (U if u == 1 else W)], -1) / t
                self.surface(mat, frame(P), UV, away=frame((lo + hi) / 2))
        if bevel:
            c = (vec(x0, y0, z0) + vec(x1, y1, z1)) / 2
            h = (vec(x1, y1, z1) - vec(x0, y0, z0)) / 2
            for ax in range(3):
                u, v = (ax + 1) % 3, (ax + 2) % 3
                n = max(2, int(2 * h[ax] / seg) + 2)
                for su in (-1, 1):
                    for sv in (-1, 1):
                        P = np.zeros((n, 2, 3))
                        P[..., ax] = np.linspace(-h[ax] + bevel, h[ax] - bevel, n)[:, None]
                        P[:, 0, u], P[:, 0, v] = su * h[u], sv * (h[v] - bevel)
                        P[:, 1, u], P[:, 1, v] = su * (h[u] - bevel), sv * h[v]
                        self.surface(mat, frame(P + c), away=frame(c), tile=tile)


# ---------------------------------------------------------------- 2D curves
def pointed(w, spring, rise, n=9, base=0.0, jamb=1.4):
    """Two-centred pointed arch from the left base over the apex to the right base."""
    h = w / 2
    R = (h * h + rise * rise) / (2 * h)
    a1 = math.asin(min(1, rise / R))
    if R < h:
        a1 = math.pi - a1
    k = max(2, int((spring - base) / jamb) + 1)
    left = [(-h, y) for y in np.linspace(base, spring, k)]
    for i in range(1, n + 1):
        a = a1 * i / n
        left.append((-h + R - R * math.cos(a), spring + R * math.sin(a)))
    left[-1] = (0.0, spring + rise)
    return np.array(left + [(-x, y) for x, y in left[-2::-1]])


def rounded_arch(w, spring, n=16, base=0.0, jamb=1.4):
    h = w / 2
    k = max(2, int((spring - base) / jamb) + 1)
    pts = [(-h, y) for y in np.linspace(base, spring, k)]
    pts += [(-h * math.cos(a), spring + h * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)[1:-1]]
    return np.array(pts + [(h, y) for y in np.linspace(spring, base, k)])


def circle(cx, cy, r, n=24):
    a = np.linspace(0, TAU, n, endpoint=False)
    return np.stack([cx + np.cos(a) * r, cy + np.sin(a) * r], 1)


def foil(cx, cy, r, lobes, n=6, rot=math.pi / 2, depth=0.52):
    """Cusped n-foil that fits inside radius r."""
    rc = r * depth
    rf = r - rc
    s = math.sin(math.pi / lobes)
    rf = max(rf, rc * s * 1.02)
    out = []
    for k in range(lobes):
        for i in range(n):
            phi = (i / n - 0.5) * TAU / lobes
            rad = rc * math.cos(phi) + math.sqrt(max(0, rf * rf - (rc * math.sin(phi)) ** 2))
            a = rot + k * TAU / lobes + phi
            out.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    return np.array(out)


def arc(ca, cb, r, d0, d1, n=5):
    a = np.radians(np.linspace(d0, d1, n))
    return [(ca + math.cos(t) * r, cb + math.sin(t) * r) for t in a]


# ---------------------------------------------------------------- moulding profiles
def archivolt(depth, orders=2, size=0.42):
    """Stepped roll-and-hollow orders. a grows outwards from the opening, b to the viewer."""
    p = [(0, -depth)]
    a, b = 0.0, -depth * 0.62
    step_b = (depth * 0.62) / orders
    for _ in range(orders):
        r = size * 0.27
        p += [(a, b - 0.02)] + arc(a + r * 1.02, b + r * 0.25, r, 200, 20, 6)
        a2 = a + size
        p += arc(a2, b + step_b * 0.55, size * 0.36, 215, 160, 3)
        a, b = a2, b + step_b
    r = size * 0.20
    p += [(a, b)] + arc(a + r, b + r * 0.5, r, 190, 0, 6) + [(a + r * 2.2, b), (a + r * 2.2, b - 0.06)]
    return np.array(p)


BAR = lambda t, d: np.array([(-t, -d), (-t, d * 0.25), (-t * 0.34, d), (t * 0.34, d), (t, d * 0.25), (t, -d)])


def cornice(h, out):
    """Classical-Gothic string course (a = height, b = projection)."""
    return np.array([(0, 0), (h * .06, out * .22)] + arc(h * .20, out * .26, h * .12, 250, 90, 5)[::1] +
                    [(h * .36, out * .34)] + [(h * .36 + h * .30 * math.sin(t), out * .40 + out * .44 * (1 - math.cos(t))) for t in np.linspace(0, math.pi / 2, 5)] +
                    [(h * .70, out * .96), (h * .72, out), (h * .92, out), (h, out * .90), (h, 0)])


# ---------------------------------------------------------------- architectural pieces
def ring_profile(r, y, bulge, h):
    return [(r, y - h)] + [(r + bulge * math.cos(t), y + h * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 6)] + [(r, y + h)]


def shaft_profile(r, y0, y1, step=1.7):
    n = max(2, int((y1 - y0) / step) + 1)
    return [(r, y) for y in np.linspace(y0, y1, n)]


def base_profile(r, y, h):
    """Attic base: plinth, torus, scotia, torus."""
    return [(r * 1.62, y), (r * 1.62, y + h * .30), (r * 1.50, y + h * .34)] + \
        [(r * 1.34 + r * .22 * math.cos(t), y + h * .47 + h * .12 * math.sin(t)) for t in np.linspace(-1.4, 1.4, 5)] + \
        [(r * 1.24, y + h * .62), (r * 1.18, y + h * .72)] + \
        [(r * 1.14 + r * .12 * math.cos(t), y + h * .84 + h * .08 * math.sin(t)) for t in np.linspace(-1.4, 1.4, 5)] + [(r, y + h)]


def acanthus(room, mat, frame, y0, r0, h, w, curl=0.5, flare=0.25, lobes=3, nu=9):
    """One curled leaf standing on a bell of radius r0; frame z points outwards."""
    t = np.linspace(0, 1, nu)
    s = np.linspace(-1, 1, 5)
    up = np.where(t < .72, t / .72, 1 - 0.9 * (np.maximum(0, t - .72) / .28) ** 1.6 * curl)
    out = flare * t ** 2 + curl * np.clip((t - .5) / .5, 0, 1) ** 1.5 * .55
    width = w * (0.50 + 0.62 * np.sin(np.pi * np.clip(t * .92 + .04, 0, 1))) * (1 - .55 * t ** 4)
    width = width * (1 + .24 * np.abs(np.sin(t * np.pi * lobes)))
    P = np.zeros((nu, 5, 3))
    P[..., 0] = width[:, None] * s * .5
    P[..., 1] = y0 + h * up[:, None] - .05 * h * np.abs(s) ** 1.5
    ridge = .10 * w * (1 - np.abs(s)) + .10 * w * (np.abs(np.abs(s) - .5) < .1) * -1
    P[..., 2] = r0 + out[:, None] * h * .62 + ridge + .05 * w - (np.abs(s) ** 2) * w * .10
    room.surface(mat, frame(P), away=frame((0, y0 + h * .5, 0)))


def capital(room, frame, y, r, h, top=1.75, mat='carved', leaf='carved', seg=18, tiers=((9, .52, .0), (9, .58, .36)), abacus='carved', square=True):
    """Foliate capital: necking ring, bell, tiers of curled leaves and a moulded abacus."""
    bell = [(r, y)] + [(r * (1 + (top * .80 - 1) * q ** 2.4), y + h * .80 * q) for q in np.linspace(0.05, 1, 7)]
    room.lathe(mat, bell, frame=frame, seg=seg)
    room.lathe(leaf if leaf == 'gold' else mat, ring_profile(r * 1.02, y + .02, r * .13, r * .10), frame=frame, seg=seg)
    for k, (n, lh, ly) in enumerate(tiers):
        for i in range(n):
            a = (i + .5 * (k % 2)) / n * TAU
            q = ly
            rr = r * (1 + (top * .80 - 1) * q ** 2.4) * .98
            acanthus(room, leaf, frame.at(yaw=a), y + h * ly + .03, rr, h * lh, TAU * r / n * 1.22, curl=.62, flare=.34 + .2 * k)
    ab = [(0, y + h * .80), (r * top * .92, y + h * .80), (r * top * 1.0, y + h * .86), (r * top * 1.0, y + h * .90), (r * top * 1.10, y + h * .94), (r * top * 1.10, y + h), (0, y + h)]
    if square:
        k = math.sqrt(2) * .90
        room.lathe(abacus, [(q * k, z) for q, z in ab], frame=frame, seg=4, rot=math.pi / 4)
    else:
        room.lathe(abacus, ab, frame=frame, seg=8, rot=math.pi / 8)


def clustered_pier(room, frame, y0, y1, r=.8, shafts=5, spread=math.pi, cap_h=1.9, mat='carved', facing=0.0, ring=True):
    """Compound pier: a core with engaged shafts fanned over `spread`, shared base and capital."""
    bh = r * 1.5
    core = r * .78
    room.lathe(mat, [(r * 1.75, y0), (r * 1.75, y0 + bh * .42), (r * 1.60, y0 + bh * .50), (r * 1.35, y0 + bh * .56), (0.02, y0 + bh * .56)], frame=frame, seg=8, rot=math.pi / 8)
    room.lathe(mat, shaft_profile(core, y0 + bh * .5, y1 - cap_h * .9, 2.2), frame=frame, seg=12)
    full = spread >= TAU - .01
    for i in range(shafts):
        a = facing + (i / shafts * TAU if full else (i / (shafts - 1) - .5) * spread)
        rs = r * (.34 if i % 2 == 0 else .22)
        f = frame.at(math.sin(a) * core * 1.02, 0, math.cos(a) * core * 1.02)
        prof = base_profile(rs, y0 + bh * .56, bh * .5) + shaft_profile(rs, y0 + bh * 1.06, y1 - cap_h)
        room.lathe(mat, prof, frame=f, seg=9)
        if ring:
            for t in (.36, .68):
                ym = y0 + (y1 - y0) * t
                room.lathe(mat, ring_profile(rs, ym, rs * .32, rs * .30), frame=f, seg=9)
    capital(room, frame, y1 - cap_h, r * 1.10, cap_h, top=1.55, mat=mat, leaf=mat, tiers=((10, .46, .02), (10, .50, .34)))


def tracery(room, frame, w, spring, rise, lights=2, y0=0.0, bar=.15, deep=.20, mat='carved', oculus=True, foils=4, z=0.0):
    """Geometric bar tracery filling a pointed opening; frame z is the wall plane."""
    f = frame.at(0, 0, z)
    outer = pointed(w - bar * .8, spring, rise - bar * .4, 9, y0)
    room.planar(mat, f, BAR(bar * 1.15, deep), outer)
    lw = w / lights
    small = BAR(bar * .72, deep * .8)
    sub_rise = lw * .95
    sub_spring = spring - (sub_rise * .62 if lights <= 2 else sub_rise * .2)
    for i in range(1, lights):
        x = -w / 2 + i * lw
        top = sub_spring
        room.planar(mat, f, BAR(bar, deep) if (lights == 4 and i == 2) or lights == 2 else small, [(x, y) for y in np.linspace(y0, top + .1, max(3, int((top - y0) / 1.5) + 2))])
    for i in range(lights):
        x = -w / 2 + (i + .5) * lw
        p = pointed(lw, sub_spring, sub_rise, 6, sub_spring - .01)
        room.planar(mat, f, small, p + (x, 0))
        r = lw * .30
        room.planar(mat, f, BAR(bar * .42, deep * .55), foil(x, sub_spring + r * .75, r, 3, 5), closed=True)
    apex = spring + rise
    if lights == 4:
        for s in (-1, 1):
            p = pointed(w / 2, spring - .1, w * .46, 7, sub_spring)
            room.planar(mat, f, BAR(bar * .9, deep), p + (s * w / 4, 0))
            r = w * .115
            cy = sub_spring + sub_rise + r * .72
            room.planar(mat, f, small, circle(s * w / 4, cy, r, 18), closed=True)
            room.planar(mat, f, BAR(bar * .42, deep * .55), foil(s * w / 4, cy, r * .86, 4, 5), closed=True)
    if oculus:
        r = w * (.225 if lights == 2 else .205)
        cy = apex - r * 1.95 if lights == 2 else apex - r * 1.85
        room.planar(mat, f, BAR(bar * .95, deep), circle(0, cy, r, 28), closed=True)
        room.planar(mat, f, BAR(bar * .55, deep * .7), foil(0, cy, r * .88, foils, 6), closed=True)
        if r > 1.1:
            for k in range(foils):
                a = math.pi / 2 + k * TAU / foils
                room.planar(mat, f, BAR(bar * .4, deep * .5), circle(math.cos(a) * r * .48, cy + math.sin(a) * r * .48, r * .24, 12), closed=True)
    return outer


def crockets(room, frame, pts, size=.34, every=1.1, mat='carved'):
    """Hooked leaves climbing the outside of a gable or arch."""
    pts = np.asarray(pts, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    for s in np.arange(every * .5, d[-1], every):
        x, y = np.interp(s, d, pts[:, 0]), np.interp(s, d, pts[:, 1])
        x2, y2 = np.interp(s + .05, d, pts[:, 0]), np.interp(s + .05, d, pts[:, 1])
        t = unit(vec(x2 - x, y2 - y))
        n = vec(-t[1], t[0])
        fr = Frame(frame((x, y, 0)), x=frame.m[2], y=n @ frame.m[:2], z=t @ frame.m[:2])
        acanthus(room, mat, fr, -.05, 0, size * 1.5, size * 1.2, curl=.8, flare=.5, nu=6)


def corbel(room, frame, y, w, h, out, mat='carved', leaf='carved'):
    """Tapering foliate bracket below a statue or springer; frame z points into the room."""
    n = 9
    q = np.linspace(0, 1, 9)
    prof = [(max(.02, w * .5 * (.10 + .90 * t ** .75)), y - h + h * t) for t in q]
    a = np.linspace(-math.pi / 2, math.pi / 2, n * 2 + 1)
    P = np.array([[(math.sin(b) * r, yy, math.cos(b) * r * out / (w * .5)) for r, yy in prof] for b in a])
    room.surface(mat, frame(P), away=frame((0, y - h * .3, 0)))
    for k, (cnt, lo, lh) in enumerate(((3, .08, .42), (5, .34, .42), (7, .60, .42))):
        for i in range(cnt):
            b = (i / (cnt - 1) - .5) * math.pi * .86
            r = np.interp(lo, q, [p[0] for p in prof])
            k2 = out / (w * .5)
            fr = frame.at(math.sin(b) * r * .9, 0, math.cos(b) * r * k2 * .9, yaw=b)
            acanthus(room, leaf, fr, y - h + h * lo, 0, h * lh, math.pi * r / cnt * 1.5 + .12, curl=.75, flare=.75)
    ab = [(0, y - .02), (w * .52, y - .02), (w * .56, y + .10), (w * .56, y + .20), (w * .62, y + .30), (w * .62, y + .48), (0, y + .48)]
    s = math.sqrt(2)
    room.lathe(mat, [(r * s, yy) for r, yy in ab], frame=frame.at(0, 0, out * .5 - .1), seg=4, rot=math.pi / 4, scale=(1, out / w * 1.05))


# ---------------------------------------------------------------- finishing
def corner_normals(V, F, angle=38.0):
    """Per-corner normals, smoothed only across faces meeting below `angle`."""
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    un = unit(fn)
    _, w = np.unique(np.round(V, 4), axis=0, return_inverse=True)
    corner_v = w.ravel()[F].ravel()
    corner_f = np.repeat(np.arange(len(F)), 3)
    order = np.argsort(corner_v, kind='stable')
    sv = corner_v[order]
    start = np.concatenate([[0], np.flatnonzero(np.diff(sv)) + 1])
    count = np.diff(np.concatenate([start, [len(sv)]]))
    out = np.zeros((len(sv), 3))
    cos = math.cos(math.radians(angle))
    for c in np.unique(count):
        g = start[count == c]
        idx = order[g[:, None] + np.arange(c)]
        n, a = un[corner_f[idx]], fn[corner_f[idx]]
        k = np.einsum('gik,gjk->gij', n, n) > cos
        out[idx.ravel()] = np.einsum('gij,gjk->gik', k.astype(float), a).reshape(-1, 3)
    return unit(out)


def weld(parts):
    """Merge parts into unique (position, normal, uv) vertices grouped by material."""
    groups = {}
    for p in parts:
        N = corner_normals(p['V'], p['F'], 75.0 if p.get('smooth') else 38.0)
        c = p['F'].ravel()
        L = p['chart'][c] if p['chart'] is not None else np.zeros((len(c), 2))
        groups.setdefault(p['mat'], []).append(np.concatenate([p['V'][c], N, p['UV'][c], L], 1))
    out = {}
    for mat, rows in groups.items():
        R = np.concatenate(rows)
        key = np.round(R * [2e3, 2e3, 2e3, 200, 200, 200, 2e3, 2e3, 1e4, 1e4]).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        # Preserve original order for cache locality and compressibility.
        rank = np.argsort(np.argsort(first))
        F = rank[inv].reshape(-1, 3)
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])]
        out[mat] = (R[np.sort(first)], F)
    return out


def pack(parts, size, pad=3):
    """Shelf-pack chart rectangles into a square atlas; charts become 0..1 coordinates."""
    boxes = []
    for p in parts:
        lo, hi = p['chart'].min(0), p['chart'].max(0)
        boxes.append((p, lo, hi - lo, p['density']))

    def attempt(ppu):
        rects = []
        for i, (_, _, wh, d) in enumerate(boxes):
            w, h = np.ceil(wh * ppu * d).astype(int) + 1
            rot = h > w
            rects.append((min(w, h), max(w, h), i, rot))
        rects.sort(reverse=True)
        x = y = shelf = pad
        x = pad
        shelf = 0
        placed = {}
        for h, w, i, rot in rects:
            if x + w + pad > size:
                x, y, shelf = pad, y + shelf + pad * 2, 0
            if w + 2 * pad > size or y + h + pad > size:
                return None
            placed[i] = (x, y, w, h, rot)
            x += w + pad * 2
            shelf = max(shelf, h)
        return placed
    lo, hi = 1.0, 400.0
    for _ in range(24):
        mid = (lo + hi) / 2
        if attempt(mid):
            lo = mid
        else:
            hi = mid
    placed = attempt(lo)
    for i, (p, o, wh, d) in enumerate(boxes):
        x, y, w, h, rot = placed[i]
        q = (p['chart'] - o) / np.maximum(1e-6, wh)
        if rot:
            q = q[:, ::-1]
        p['chart'] = (np.array([x, y]) + .5 + q * [w - 1, h - 1]) / size
    return lo
