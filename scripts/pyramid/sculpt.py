"""Signed-distance sculpture: the Lincoln Imp and the leaning buttress grotesque.

Figures stand on y = 0, face +z and are about 2.3 units tall.
"""
import math
import os

import numpy as np
from scipy import ndimage as ndi

CACHE = os.environ.get('PYRAMID_CACHE', '/tmp/pyramid-src')


class Clay:
    def __init__(self, lo, hi, voxel):
        self.lo, self.voxel = np.array(lo, float), voxel
        n = np.ceil((np.array(hi) - lo) / voxel).astype(int)
        ax = [lo[i] + np.arange(n[i]) * voxel for i in range(3)]
        self.x, self.y, self.z = np.meshgrid(*ax, indexing='ij', sparse=False)
        self.x, self.y, self.z = (a.astype(np.float32) for a in (self.x, self.y, self.z))
        self.d = np.full(self.x.shape, 9.0, np.float32)

    def cap(self, a, b, ra, rb=None, x=None):
        """Tapered capsule. `x` lets mirrored limbs reuse |x|."""
        rb = ra if rb is None else rb
        a, b = np.array(a, float), np.array(b, float)
        px, py, pz = (self.x if x is None else x) - a[0], self.y - a[1], self.z - a[2]
        d = b - a
        t = np.clip((px * d[0] + py * d[1] + pz * d[2]) / max(1e-9, d @ d), 0, 1)
        return np.sqrt((px - t * d[0]) ** 2 + (py - t * d[1]) ** 2 + (pz - t * d[2]) ** 2) - (ra + (rb - ra) * t)

    def ell(self, c, r, x=None, tilt=0.0):
        px, py, pz = (self.x if x is None else x) - c[0], self.y - c[1], self.z - c[2]
        if tilt:
            s, k = math.sin(tilt), math.cos(tilt)
            py, pz = py * k - pz * s, py * s + pz * k
        q = np.sqrt((px / r[0]) ** 2 + (py / r[1]) ** 2 + (pz / r[2]) ** 2)
        return (q - 1) * min(r)

    def chain(self, pts, radii, x=None, k=.04):
        d = None
        for i in range(len(pts) - 1):
            c = self.cap(pts[i], pts[i + 1], radii[i], radii[i + 1], x)
            d = c if d is None else smin(d, c, k)
        return d

    def add(self, d, k=.06):
        self.d = smin(self.d, d, k)

    def cut(self, d, k=.03):
        self.d = -smin(-self.d, d, k)

    def mesh(self, target, keep_base=True):
        from skimage import measure
        V, F, _, _ = measure.marching_cubes(self.d, 0.0)
        V = V * self.voxel + self.lo
        # Marching cubes already winds faces outwards. Reversing them hid the
        # figures from the light bake, so the Imp and grotesques came out black.
        return decimate(V, F, target)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def decimate(V, F, target):
    import bpy
    me = bpy.data.meshes.new('sculpt')
    me.from_pydata(V.tolist(), [], F.tolist())
    o = bpy.data.objects.new('sculpt', me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, target / len(F))
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg).to_mesh()
    e.calc_loop_triangles()
    v = np.empty(len(e.vertices) * 3, np.float32)
    e.vertices.foreach_get('co', v)
    f = np.empty(len(e.loop_triangles) * 3, np.int32)
    e.loop_triangles.foreach_get('vertices', f)
    bpy.data.objects.remove(o)
    return v.reshape(-1, 3).astype(float), f.reshape(-1, 3).astype(np.int64)


def chisel(c, amp, seed=3):
    rng = np.random.default_rng(seed)
    n = ndi.gaussian_filter(rng.standard_normal(c.d.shape).astype(np.float32), 2.2)
    m = ndi.gaussian_filter(rng.standard_normal(c.d.shape).astype(np.float32), 6)
    c.d += amp * (n / n.std() * .45 + m / m.std() * .8)


def head(c, o, s=1.0, pitch=0.0, yaw=0.0):
    """Grinning, horned head centred on o, evaluated in its own rotated space."""
    X, Y, Z = c.x, c.y, c.z
    px, py, pz = (X - o[0]) / s, (Y - o[1]) / s, (Z - o[2]) / s
    cy, sy = math.cos(yaw), math.sin(yaw)
    px, pz = px * cy - pz * sy, px * sy + pz * cy
    cp, sp = math.cos(pitch), math.sin(pitch)
    py, pz = py * cp + pz * sp, -py * sp + pz * cp
    c.x, c.y, c.z = px, py, pz
    ax = np.abs(px)
    d = c.ell((0, .06, -.04), (.27, .27, .30))                                     # skull
    d = smin(d, c.ell((0, -.13, .10), (.20, .17, .19)), .10)                       # muzzle
    d = smin(d, c.cap((0, -.24, .16), (0, -.35, .25), .085, .045), .07)            # pointed chin
    d = smin(d, c.ell((.165, -.055, .155), (.10, .075, .10), ax), .06)             # cheekbones
    d = smin(d, c.cap((.05, .115, .235), (.215, .165, .115), .050, .040, ax), .05)  # brows
    d = smin(d, c.cap((0, .075, .24), (0, -.045, .385), .040, .058), .05)          # hooked nose
    d = smin(d, c.cap((0, -.045, .385), (0, -.105, .370), .050, .026), .03)
    d = smin(d, c.ell((.052, -.055, .325), (.036, .032, .042), ax), .025)          # nostrils
    d = -smin(-d, c.ell((.110, .050, .262), (.068, .050, .070), ax), .03)          # sockets
    d = smin(d, c.ell((.108, .045, .205), (.056, .052, .052), ax), .010)           # eyeballs
    d = smin(d, c.cap((.050, .082, .243), (.170, .078, .190), .017, .014, ax), .014)  # lids
    d = smin(d, c.cap((.050, .004, .243), (.165, .000, .190), .013, .013, ax), .016)
    d = -smin(-d, c.ell((.108, .045, .262), (.016, .016, .016), ax), .008)         # pupils
    # The grin: a deep upturned crescent with a row of teeth inside.
    smile_y = -.185 + 1.9 * ax ** 2
    gap = np.sqrt(((py - smile_y) / .034) ** 2 + (np.maximum(0, ax - .165) / .03) ** 2) * .034 - .030
    gap = np.maximum(gap, .10 - pz)
    d = -smin(-d, gap, .016)
    teeth = np.maximum(np.abs(py - smile_y) - .030, np.abs(((ax * 21) % 1) - .5) / 21 - .019)
    teeth = np.maximum(teeth, np.sqrt(ax ** 2 + (pz - .06) ** 2) - .195)
    d = np.minimum(d, np.maximum(teeth, ax - .165))
    d = smin(d, c.cap((.185, -.135, .185), (.215, -.02, .15), .030, .034, ax), .03)  # smile creases
    # Ears: long, cupped and pointed.
    ear = c.chain([(.24, .02, -.02), (.40, .09, -.07), (.60, .22, -.15)], [.085, .085, .014], ax)
    ear = np.maximum(ear, np.abs(pz + .05 + .20 * (ax - .24)) - .030)
    ear = -smin(-ear, c.chain([(.29, .045, .02), (.42, .11, -.015), (.53, .18, -.05)], [.042, .042, .010], ax), .015)
    d = smin(d, ear, .035)
    # Horns, ridged, plus the shaggy crest between them.
    horn = c.chain([(.125, .25, .02), (.175, .40, .03), (.180, .52, -.03), (.135, .62, -.09)], [.066, .052, .036, .010], ax, .03)
    d = smin(d, horn + .006 * np.sin(py * 95), .025)
    for i, (a, b) in enumerate((((0, .28, .10), (0, .40, .15)), ((.06, .28, .04), (.075, .37, .04)), ((0, .29, -.06), (0, .39, -.09)), ((.17, .20, -.12), (.25, .29, -.17)))):
        d = smin(d, c.cap(a, b, .050, .010, ax if i % 2 else None), .03)
    c.x, c.y, c.z = X, Y, Z
    return d * s


def limb_claws(c, base, out, ax, r=.045, n=3, spread=.10, length=.20):
    base, out = np.array(base, float), np.array(out, float)
    out = out / np.linalg.norm(out)
    side = np.cross((0, 1, 0), out)
    d = None
    for i in range(n):
        s = (i - (n - 1) / 2) * spread
        a = base + side * s
        m = a + out * length * .55 + side * s * .25 + (0, .035, 0)
        e = a + out * length + side * s * .35 + (0, -.035, 0)
        q = c.chain([a, m, e], [r, r * .95, r * .35], ax)
        d = q if d is None else smin(d, q, .015)
    return d


def imp(target=15000, voxel=.0165):
    c = Clay((-1.12, -.06, -.95), (1.12, 2.55, 1.35), voxel)
    ax = np.abs(c.x)
    # Hunched trunk
    c.add(c.ell((0, .42, -.30), (.36, .30, .32)))
    c.add(c.chain([(0, .45, -.32), (0, .85, -.32), (0, 1.22, -.14), (0, 1.42, .06)], [.27, .27, .31, .20]), .14)
    c.add(c.ell((0, 1.16, .02), (.33, .27, .22)), .10)
    c.add(c.ell((0, .74, -.02), (.24, .24, .18)), .10)
    c.add(c.cap((.02, 1.40, .10), (.42, 1.36, -.02), .035, .045, ax), .05)
    for i in range(5):                                                  # ribs
        y = .92 + i * .085
        c.cut(c.chain([(.05, y - .04, .28), (.22, y, .20), (.34, y + .05, -.02)], [.013, .015, .010], ax), .030)
    for i in range(8):                                                  # vertebrae
        t = i / 7
        c.add(c.ell((0, .50 + .92 * t, -.61 + .52 * max(0, t - .38) ** 1.25 * 1.4), (.045, .045, .06)), .05)
    c.add(c.chain([(0, 1.36, .04), (0, 1.56, .22)], [.15, .13]), .08)
    # Legs folded so the knees rise beside the chest
    c.add(c.chain([(.24, .40, -.22), (.46, .72, .22), (.50, 1.02, .56)], [.23, .20, .14], ax), .07)
    c.add(c.ell((.50, 1.05, .58), (.135, .125, .13), ax), .04)
    c.add(c.chain([(.50, 1.02, .58), (.47, .62, .50), (.41, .17, .42)], [.125, .125, .075], ax), .05)
    c.add(c.ell((.47, .68, .40), (.11, .20, .12), ax), .05)
    c.add(c.chain([(.40, .13, .30), (.44, .10, .62), (.47, .07, .80)], [.095, .095, .085], ax), .05)
    c.add(limb_claws(c, (.47, .065, .82), (.10, 0, 1), ax, .055, 3, .105, .24), .03)
    # Arms draped over the knees, hands clasped
    c.add(c.ell((.42, 1.30, -.06), (.16, .15, .16), ax), .07)
    c.add(c.chain([(.45, 1.28, -.06), (.66, 1.06, .18), (.68, 1.01, .36)], [.115, .095, .085], ax), .05)
    c.add(c.chain([(.68, 1.02, .36), (.50, 1.17, .66), (.24, 1.09, .86)], [.095, .085, .058], ax), .05)
    c.add(c.ell((.13, 1.04, .90), (.13, .075, .075), ax), .04)
    for i in range(4):
        c.add(c.chain([(.17 - i * .012, 1.10 - i * .042, .93), (.05, 1.09 - i * .045, .985), (-.07, 1.03 - i * .040, .955)], [.030, .032, .022], c.x if i % 2 else -c.x), .012)
    c.add(head(c, (0, 1.72, .30), 1.06, .20, .0), .05)
    # Tail curling round the plinth
    c.add(c.chain([(.05, .20, -.58), (.45, .10, -.66), (.74, .08, -.30), (.80, .08, .12), (.74, .12, .34)], [.075, .06, .05, .045, .02], c.x), .05)
    chisel(c, .0050)
    c.d = np.maximum(c.d, -c.y)
    return c.mesh(target)


def grotesque(target=9000, voxel=.021):
    """A beast straining outwards from the buttress, head thrown forward."""
    c = Clay((-1.05, -.65, -.55), (1.05, 1.75, 2.35), voxel)
    ax = np.abs(c.x)
    c.add(c.chain([(0, .10, -.40), (0, .40, .20), (0, .72, .75), (0, .86, 1.05)], [.34, .36, .34, .22]), .12)
    c.add(c.ell((0, .60, .62), (.38, .30, .36)), .10)
    for i in range(5):
        c.cut(c.chain([(.08, .30 + i * .07, .42 + i * .13), (.30, .46 + i * .07, .34 + i * .13), (.36, .66 + i * .05, .24 + i * .13)], [.014, .017, .012], ax), .03)
    c.add(c.chain([(.36, .66, .72), (.62, .26, .86), (.44, -.12, .98)], [.15, .11, .075], ax), .06)
    c.add(limb_claws(c, (.42, -.16, 1.0), (0, -.25, 1), ax, .055, 3, .10, .26), .03)
    c.add(c.chain([(.28, .05, -.20), (.60, .15, .20), (.50, -.35, .28)], [.22, .16, .085], ax), .07)
    c.add(limb_claws(c, (.50, -.42, .32), (.1, -.1, 1), ax, .055, 3, .10, .26), .03)
    # Folded bat wings
    for i in range(4):
        t = i / 3
        c.add(c.chain([(.22, .78, .45), (.52 + .10 * t, 1.22 - .10 * t, .20 - .20 * t), (.60 + .22 * t, .62 - .38 * t, -.25 - .1 * t)], [.05, .042, .014], ax), .03)
    w = np.maximum(np.abs((ax - .52) * .55 + (c.z + .02) * .35 - (c.y - .75) * .05) - .022, np.maximum(c.ell((.50, .80, .05), (.42, .56, .48), ax), 0) - .005)
    c.add(w, .03)
    c.add(head(c, (0, 1.05, 1.42), 1.18, -.10), .07)
    chisel(c, .0060, 5)
    return c.mesh(target)


def load(name):
    path = f'{CACHE}/sculpt-{name}.npz'
    src = os.path.getmtime(__file__)
    if os.path.exists(path) and os.path.getmtime(path) > src:
        q = np.load(path)
        return q['V'], q['F']
    V, F = dict(imp=imp, grotesque=grotesque)[name]()
    os.makedirs(CACHE, exist_ok=True)
    np.savez(path, V=V, F=F)
    print('sculpted', name, len(F), flush=True)
    return V, F


def place(room, name, frame, scale=1.0, mat='carved', tile=3.2):
    """Add a figure with box-projected stone texture."""
    V, F = load(name)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if np.sum(np.einsum('ij,ij->i', V[F[:, 0]], n)) < 0:
        F = F[:, ::-1]
        n = -n
    ax = np.abs(n).argmax(1)
    P = V[F] * scale
    uv = np.where((ax == 0)[:, None, None], P[..., [2, 1]], np.where((ax == 1)[:, None, None], P[..., [0, 2]], P[..., [0, 1]])) / tile
    # Split only along projection seams by welding on (vertex, axis).
    key, inv = np.unique(F * 3 + ax[:, None], return_inverse=True)
    inv = inv.reshape(-1, 3)
    VV = V[key // 3] * scale
    UV = np.zeros((len(key), 2))
    UV[inv.ravel()] = uv.reshape(-1, 2)
    room.parts.append(dict(mat=mat, V=frame(VV), F=inv, UV=UV, chart=None, density=1, smooth=True))


if __name__ == '__main__':
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import kit
    import stage
    load('imp'), load('grotesque')
    r = kit.Room('sculpt')
    place(r, 'imp', kit.Frame((0, 0, 0), yaw=.55))
    place(r, 'grotesque', kit.Frame((3.0, .7, -.2), yaw=.55))
    place(r, 'imp', kit.Frame((-2.7, 0, 0), yaw=-.9))
    s = stage.Stage(r, 64)
    s.ambient((1, .9, .75), .22)
    s.sun((.5, -.6, -.75), 4.0, (1, .85, .6), 3)
    s.sun((-.9, -.1, -.2), .8, (.7, .8, 1), 8)
    os.makedirs('/tmp/pyramid-preview', exist_ok=True)
    s.shot('/tmp/pyramid-preview/sculpt.jpg', (0, 1.6, 7.2), (0, 1.1, 0), 1100, 520, 28, 24)
