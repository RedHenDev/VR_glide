"""Blender side: materials, lights, previews, light baking and binary export."""
import gzip
import json
import math
import os
import struct
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'assets', 'pyramid')

TO_BLENDER = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # row vectors: (x,y,z) -> (x,-z,y)

UNLIT = {'azure', 'glass', 'void', 'sky', 'halo', 'ember'}
METAL = {'gold': .30, 'gilded': .36}
ROUGH = dict(stone=.88, carved=.86, cream=.34, plaster=.72, alabaster=.40, obsidian=.16, water=.03, vault=.42, dome=.40, frieze=.85, glyphs=.7, wings=.7)
NORMAL = {'stone', 'carved', 'plaster', 'frieze', 'gilded', 'glyphs', 'wings'}
EMIT = dict(azure=((.10, .42, 1.0), 14.0), glass=((1.0, .86, .62), 5.0), sky=((1.0, .80, .48), 2.2), halo=((.62, .80, 1.0), 3.0), ember=((1.0, .62, .28), 1.6))
# Surfaces that borrow another material's texture.
ALIAS = dict(water='obsidian')


def b3(v):
    return Vector(np.asarray(v, float) @ TO_BLENDER)


def reset(threads=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.cycles.diffuse_bounces = 4
    s.cycles.glossy_bounces = 4
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 6.0
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0
    return s


def image(name, data=False):
    key = name + ('.d' if data else '')
    im = bpy.data.images.get(key)
    if not im:
        im = bpy.data.images.load(os.path.join(OUT, name + '.webp'))
        im.name = key
        im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
        im.alpha_mode = 'CHANNEL_PACKED'
    return im


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if name in UNLIT:
        if name == 'void':
            d = nt.nodes.new('ShaderNodeBsdfDiffuse')
            d.inputs[0].default_value = (.004, .005, .008, 1)
            nt.links.new(d.outputs[0], out.inputs[0])
            return m
        e = nt.nodes.new('ShaderNodeEmission')
        col, power = EMIT[name]
        e.inputs[1].default_value = power
        e.inputs[0].default_value = (*col, 1)
        if name in ('glass', 'sky'):
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = image(name)
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs[0].default_value = 1
            nt.links.new(t.outputs[0], mix.inputs[6])
            mix.inputs[7].default_value = (*col, 1)
            nt.links.new(mix.outputs[2], e.inputs[0])
        nt.links.new(e.outputs[0], out.inputs[0])
        return m
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs[0], out.inputs[0])
    if name.startswith('quote-'):
        p.inputs['Metallic'].default_value = .5
        p.inputs['Roughness'].default_value = .45
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image(ALIAS.get(name, name))
    nt.links.new(t.outputs[0], p.inputs['Base Color'])
    if name.startswith('quote-'):
        nt.links.new(t.outputs[1], p.inputs['Alpha'])
        return m
    p.inputs['Roughness'].default_value = ROUGH.get(name, .5)
    if name in NORMAL:
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = image(name + '-n', True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.name = 'nmap'
        nm.uv_map = 'uv'
        nt.links.new(n.outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], p.inputs['Normal'])
    if name in METAL:
        p.inputs['Metallic'].default_value = 1
        p.inputs['Roughness'].default_value = METAL[name]
    if name.startswith('floor') or name in ('vault', 'dome', 'gilded', 'cream', 'alabaster'):
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.name = 'metalmask'
        mr.inputs[1].default_value, mr.inputs[2].default_value = .5, .7
        nt.links.new(t.outputs[1], mr.inputs[0])
        nt.links.new(mr.outputs[0], p.inputs['Metallic'])
        if name.startswith('floor'):
            p.inputs['Roughness'].default_value = .17
    return m


def set_metal(on):
    """Metals bake as plain diffuse so that they still receive an irradiance value."""
    for m in bpy.data.materials:
        nt = m.node_tree
        p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None) if nt else None
        if not p:
            continue
        mask = nt.nodes.get('metalmask')
        if mask:
            mask.inputs[4].default_value = 1.0 if on else 0.0
        else:
            p.inputs['Metallic'].default_value = 1.0 if on and m.name in METAL else 0.0
        # Quote plates are cut out by alpha. A transparent bake writes no light, so the
        # lettering is baked as a solid plate and the cut-out is restored for the probe.
        if m.name.startswith('quote-'):
            alpha = p.inputs['Alpha']
            tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
            if on and not alpha.links:
                nt.links.new(tex.outputs[1], alpha)
            elif not on:
                for link in list(alpha.links):
                    nt.links.remove(link)
                alpha.default_value = 1.0
        nm = nt.nodes.get('nmap')
        if nm:
            nm.inputs['Strength'].default_value = 1.0 if on else 0.0


def mesh_object(name, groups):
    """groups: {mat: (rows[n,10], faces)} -> one Blender object with material slots."""
    mats = list(groups)
    off, V, F, I = 0, [], [], []
    for k, m in enumerate(mats):
        R, f = groups[m]
        V.append(R)
        F.append(f + off)
        I.append(np.full(len(f), k))
        off += len(R)
    R, F, I = np.concatenate(V), np.concatenate(F), np.concatenate(I)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(R))
    me.vertices.foreach_set('co', (R[:, :3] @ TO_BLENDER).astype(np.float32).ravel())
    me.loops.add(len(F) * 3)
    me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('material_index', I.astype(np.int32))
    for m in mats:
        me.materials.append(material(m))
    for uvname, c in (('uv', 6), ('lm', 8)):
        uv = me.uv_layers.new(name=uvname)
        q = R[F.ravel(), c:c + 2].copy()
        uv.data.foreach_set('uv', q.astype(np.float32).ravel())
    me.uv_layers['uv'].active = True
    me.uv_layers['uv'].active_render = True
    me.update(calc_edges=True)
    me.normals_split_custom_set_from_vertices((R[:, 3:6] @ TO_BLENDER).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


class Stage:
    def __init__(self, room, lm_size=2048):
        self.room = room
        self.scene = reset()
        lm = [p for p in room.parts if p['mat'] not in UNLIT and p['chart'] is not None]
        vc = [p for p in room.parts if p['mat'] not in UNLIT and p['chart'] is None and not p['mat'].startswith('quote-')]
        de = [p for p in room.parts if p['mat'].startswith('quote-')]
        un = [p for p in room.parts if p['mat'] in UNLIT]
        self.lm_size = lm_size
        self.ppu = kit.pack(lm, lm_size) if lm else 0
        self.groups = dict(lm=kit.weld(lm), vc=kit.weld(vc), un=kit.weld(un), de=kit.weld(de))
        self.ob = {k: mesh_object(k, g) for k, g in self.groups.items() if g}
        if 'un' in self.ob:
            o = self.ob['un']
            o.visible_shadow = False
            o.visible_diffuse = False
        tris = {k: sum(len(f) for _, f in g.values()) for k, g in self.groups.items()}
        verts = sum(len(r) for g in self.groups.values() for r, _ in g.values())
        print(f'[{room.name}] tris {tris} verts {verts} lightmap {self.ppu:.1f}px/unit', flush=True)

    # ------------------------------------------------------------ lights
    def sun(self, direction, strength, color=(1, .80, .52), angle=1.2):
        l = bpy.data.lights.new('sun', 'SUN')
        l.energy, l.color, l.angle = strength, color, math.radians(angle)
        o = bpy.data.objects.new('sun', l)
        o.rotation_euler = b3(direction).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)

    def area(self, centre, direction, w, h, power, color=(1, .86, .66), spread=170):
        """power is radiant flux per square unit, so sizes can change without re-tuning."""
        l = bpy.data.lights.new('area', 'AREA')
        l.shape, l.size, l.size_y = 'RECTANGLE', w, h
        l.energy, l.color, l.spread = power * w * h, color, math.radians(spread)
        o = bpy.data.objects.new('area', l)
        o.location = b3(centre)
        o.rotation_euler = b3(direction).to_track_quat('-Z', 'Z' if abs(direction[1]) < .9 else 'Y').to_euler()
        o.visible_camera = o.visible_glossy = False
        bpy.context.collection.objects.link(o)

    def point(self, p, power, color=(1, .8, .5), radius=.5):
        l = bpy.data.lights.new('point', 'POINT')
        l.energy, l.color, l.shadow_soft_size = power, color, radius
        o = bpy.data.objects.new('point', l)
        o.location = b3(p)
        o.visible_camera = o.visible_glossy = False
        bpy.context.collection.objects.link(o)

    def ambient(self, color, strength):
        bg = self.scene.world.node_tree.nodes['Background']
        bg.inputs[0].default_value = (*color, 1)
        bg.inputs[1].default_value = strength

    # ------------------------------------------------------------ previews
    def shot(self, path, pos, look, w=960, h=540, fov=62, spp=48, exposure=0.0, roll=None):
        s = self.scene
        c = bpy.data.cameras.new('c')
        o = bpy.data.objects.new('c', c)
        bpy.context.collection.objects.link(o)
        c.sensor_fit = 'VERTICAL'
        c.angle = math.radians(fov)
        c.clip_end = 2000
        o.location = b3(pos)
        o.rotation_euler = (b3(look) - b3(pos)).to_track_quat('-Z', 'Y').to_euler()
        s.camera = o
        s.render.resolution_x, s.render.resolution_y = w, h
        s.cycles.samples = spp
        s.view_settings.view_transform = 'AgX'
        s.view_settings.look = 'AgX - Medium High Contrast'
        s.view_settings.exposure = exposure
        s.render.image_settings.file_format = 'JPEG'
        s.render.filepath = path
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'shot {path} {time.time() - t:.0f}s', flush=True)

    def panorama(self, name, centre, width=1024, spp=96, limit=6.0):
        """Equirectangular reflection probe; u follows atan2(z, x) in local space."""
        s = self.scene
        c = bpy.data.cameras.new('p')
        o = bpy.data.objects.new('p', c)
        bpy.context.collection.objects.link(o)
        c.type = 'PANO'
        c.panorama_type = 'EQUIRECTANGULAR'
        c.clip_end = 2000
        o.location = b3(centre)
        o.rotation_euler = (math.pi / 2, 0, -math.pi / 2)  # image centre looks along +x
        s.camera = o
        s.render.resolution_x, s.render.resolution_y = width, width // 2
        s.cycles.samples = spp
        s.render.image_settings.file_format = 'OPEN_EXR'
        s.render.image_settings.color_depth = '32'
        tmp = f'/tmp/pano-{name}.exr'
        s.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(tmp)
        a = np.empty(width * width // 2 * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(width // 2, width, 4)[::-1, :, :3]
        save_light(f'{self.room.name}-probe', a, limit)
        return a

    # ------------------------------------------------------------ baking
    def bake(self, spp_lm=48, spp_vc=128, limit=8.0):
        set_metal(False)
        s = self.scene
        s.render.bake.use_pass_direct = True
        s.render.bake.use_pass_indirect = True
        s.render.bake.use_pass_color = False
        s.render.bake.margin = 4
        for o in bpy.context.selected_objects:
            o.select_set(False)
        res = {}
        if 'de' in self.ob:
            self.ob['de'].hide_render = True
        if 'lm' in self.ob:
            t = time.time()
            o = self.ob['lm']
            im = bpy.data.images.new('bake', self.lm_size, self.lm_size, float_buffer=True)
            im.colorspace_settings.name = 'Non-Color'
            o.data.uv_layers['lm'].active = True
            for slot in o.material_slots:
                nt = slot.material.node_tree
                n = nt.nodes.get('baketarget') or nt.nodes.new('ShaderNodeTexImage')
                n.name, n.image = 'baketarget', im
                nt.nodes.active = n
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            s.cycles.samples = spp_lm
            s.render.bake.target = 'IMAGE_TEXTURES'
            bpy.ops.object.bake(type='DIFFUSE')
            a = np.empty(self.lm_size ** 2 * 4, np.float32)
            im.pixels.foreach_get(a)
            res['lm'] = a.reshape(self.lm_size, self.lm_size, 4)[::-1, :, :3].copy()
            o.select_set(False)
            print(f'  lightmap {time.time() - t:.0f}s', flush=True)
        # Decals sit a hair above the stone, so they are baked last and hidden until then.
        for kind in [k for k in ('vc', 'de') if k in self.ob]:
            t = time.time()
            o = self.ob[kind]
            o.hide_render = False
            attr = o.data.color_attributes.new('light', 'FLOAT_COLOR', 'POINT')
            o.data.color_attributes.active_color = attr
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            s.cycles.samples = spp_vc
            s.render.bake.target = 'VERTEX_COLORS'
            bpy.ops.object.bake(type='DIFFUSE')
            a = np.empty(len(o.data.vertices) * 4, np.float32)
            o.data.color_attributes['light'].data.foreach_get('color', a)
            R = np.concatenate([r for r, _ in self.groups[kind].values()])
            F = np.empty(len(o.data.loops), np.int32)
            o.data.loops.foreach_get('vertex_index', F)
            res[kind] = smooth_vertices(np.nan_to_num(a.reshape(-1, 4)[:, :3]), R[:, :3], R[:, 3:6], F.reshape(-1, 3))
            o.select_set(False)
            print(f'  {kind} light {time.time() - t:.0f}s', flush=True)
        set_metal(True)
        self.limit = limit
        self.light = res
        for k, a in res.items():
            print(f'  {k} light mean {a.mean():.3f} p50 {np.percentile(a, 50):.3f} p99 {np.percentile(a, 99):.3f}')
        if 'lm' in res:
            save_light(f'{self.room.name}-light', denoise(res['lm']), limit)
        return res

    # ------------------------------------------------------------ export
    def export(self, meta=None):
        blob, groups, off = [], [], 0

        def put(a):
            nonlocal off
            raw = a.tobytes()
            raw += b'\0' * (-len(raw) % 4)
            blob.append(raw)
            at = off
            off += len(raw)
            return at
        allp = np.concatenate([r[:, :3] for g in self.groups.values() for r, _ in g.values()])
        lo, hi = allp.min(0), allp.max(0)
        span = np.maximum(1e-6, hi - lo)
        start = 0
        for kind, g in self.groups.items():
            start = 0
            for mat, (R, F) in g.items():
                n = len(R)
                pos = np.zeros((n, 4), np.uint16)
                pos[:, :3] = np.round((R[:, :3] - lo) / span * 65535)
                nrm = np.zeros((n, 4), np.int8)
                nrm[:, :3] = np.round(np.clip(R[:, 3:6], -1, 1) * 127)
                uv = R[:, 6:8]
                ulo, uhi = uv.min(0), uv.max(0)
                usp = np.maximum(1e-6, uhi - ulo)
                e = dict(mat=mat, kind=kind, verts=n, count=int(F.size), pos=put(pos), nrm=put(nrm), uv=put(np.round((uv - ulo) / usp * 65535).astype(np.uint16)), uvOffset=ulo.round(5).tolist(), uvScale=usp.round(5).tolist())
                if kind == 'lm':
                    e['uv2'] = put(np.round(np.clip(R[:, 8:10], 0, 1) * 65535).astype(np.uint16))
                if kind in ('vc', 'de') and hasattr(self, 'light'):
                    c = np.zeros((n, 4), np.uint8)
                    L = np.nan_to_num(self.light[kind][start:start + n])
                    c[:, :3] = np.round(np.sqrt(np.clip(L / self.limit, 0, 1)) * 255)
                    e['light'] = put(c)
                e['wide'] = bool(n > 65535)
                e['index'] = put(F.ravel().astype(np.uint32 if n > 65535 else np.uint16))
                groups.append(e)
                start += n
        head = dict(min=lo.round(5).tolist(), span=span.round(5).tolist(), limit=getattr(self, 'limit', 1), groups=groups, **(meta or {}))
        write_pack(self.room.name, head, blob)


def write_pack(name, head, blob):
    j = json.dumps(head, separators=(',', ':')).encode()
    j += b' ' * (-(len(j) + 4) % 4)
    raw = struct.pack('<I', len(j)) + j + b''.join(blob)
    path = os.path.join(OUT, name + '.room.gz')
    with open(path, 'wb') as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    print(f'  wrote {name}.room.gz {os.path.getsize(path) / 1e6:.2f} MB (raw {len(raw) / 1e6:.2f})', flush=True)


def denoise(a):
    """Fill the gutters between charts, then run Intel's lightmap denoiser."""
    import pyoidn
    from scipy import ndimage as ndi
    a = np.nan_to_num(a).astype(np.float32)
    empty = a.max(-1) <= 0
    if empty.any() and not empty.all():
        i = ndi.distance_transform_edt(empty, return_distances=False, return_indices=True)
        a = a[i[0], i[1]]
    return pyoidn.denoise(np.ascontiguousarray(a), filter_type='RTLightmap')


def smooth_vertices(light, V, N, F, passes=3):
    """Relax Monte Carlo grain between neighbouring vertices that face the same way."""
    _, w = np.unique(np.round(np.concatenate([V * 500, N * 3], 1)).astype(np.int64), axis=0, return_inverse=True)
    w = w.ravel()
    n = w.max() + 1
    cnt = np.bincount(w, minlength=n)[:, None]
    L = np.stack([np.bincount(w, light[:, c], n) for c in range(3)], 1) / cnt
    NN = np.stack([np.bincount(w, N[:, c], n) for c in range(3)], 1) / cnt
    P = np.stack([np.bincount(w, V[:, c], n) for c in range(3)], 1) / cnt
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    e = np.unique(np.sort(w[e], 1), axis=0)
    i, j = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])
    k = np.clip((NN[i] * NN[j]).sum(1), 0, 1) ** 2 / (1 + (np.linalg.norm(P[i] - P[j], axis=1) / .5) ** 2)
    for _ in range(passes):
        q = np.sqrt(np.maximum(L, 0))
        g = k * np.exp(-(np.abs(q[i] - q[j]).mean(1) / .45) ** 2)
        s = np.stack([np.bincount(i, L[j, c] * g, n) for c in range(3)], 1)
        L = (L + s) / (1 + np.bincount(i, g, n))[:, None]
    return L[w]


def save_light(name, a, limit):
    """Square-root encoded HDR: value = texel^2 * limit."""
    from PIL import Image
    q = np.sqrt(np.clip(np.nan_to_num(a) / limit, 0, 1))
    Image.fromarray((q * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=90, method=5)


def export_props(parts):
    """Pack the moving parts, each group tagged with its part name."""
    groups, blob, off, welded = [], [], 0, {k: kit.weld(r.parts) for k, r in parts.items()}
    allp = np.concatenate([r[:, :3] for g in welded.values() for r, _ in g.values()])
    lo, hi = allp.min(0), allp.max(0)
    span = hi - lo

    def put(a):
        nonlocal off
        raw = a.tobytes()
        raw += b'\0' * (-len(raw) % 4)
        blob.append(raw)
        off += len(raw)
        return off - len(raw)
    for name, g in welded.items():
        for mat, (R, F) in g.items():
            n = len(R)
            pos, nrm = np.zeros((n, 4), np.uint16), np.zeros((n, 4), np.int8)
            pos[:, :3] = np.round((R[:, :3] - lo) / span * 65535)
            nrm[:, :3] = np.round(R[:, 3:6] * 127)
            ulo = R[:, 6:8].min(0)
            usp = np.maximum(1e-6, R[:, 6:8].max(0) - ulo)
            groups.append(dict(part=name, mat=mat, kind='pr', verts=n, count=int(F.size), pos=put(pos), nrm=put(nrm), uv=put(np.round((R[:, 6:8] - ulo) / usp * 65535).astype(np.uint16)),
                               uvOffset=ulo.round(5).tolist(), uvScale=usp.round(5).tolist(), index=put(F.ravel().astype(np.uint16)), wide=False))
            assert n < 65536
    write_pack('props', dict(min=lo.round(5).tolist(), span=span.round(5).tolist(), groups=groups), blob)
