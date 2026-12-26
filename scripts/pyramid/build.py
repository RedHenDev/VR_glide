"""Build, preview or bake the pyramid chambers.

    python build.py preview nave [shot ...]     quick path-traced stills in /tmp/pyramid-preview
    python build.py bake [room ...]             lightmaps, vertex light, probes and .room.gz meshes

Needs Python with `bpy`, numpy, scipy, scikit-image, mapbox-earcut, pyoidn and Pillow.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import rooms  # noqa: E402
import stage  # noqa: E402

PREVIEW = '/tmp/pyramid-preview'


def main():
    mode, args = sys.argv[1], sys.argv[2:]
    if mode == 'preview':
        os.makedirs(PREVIEW, exist_ok=True)
        room, light, info = rooms.ROOMS[args[0]]()
        s = stage.Stage(room, 1024)
        light(s)
        w = int(os.environ.get('W', 960))
        for name, (pos, look) in info['shots'].items():
            if len(args) > 1 and name not in args[1:]:
                continue
            s.shot(f'{PREVIEW}/{name}.jpg', pos, look, w, w * 9 // 16, fov=info.get('fov', 66), spp=int(os.environ.get('SPP', 32)), exposure=info.get('exposure', 0))
        return
    for name in args or ['props', *rooms.ROOMS]:
        if name == 'props':
            stage.export_props(rooms.props())
            continue
        t = time.time()
        room, light, info = rooms.ROOMS[name]()
        s = stage.Stage(room, info['lm'])
        light(s)
        s.bake(info.get('spp', 16), info.get('spp_vc', 96), info.get('limit', 8.0))
        s.panorama(name, info['probe'])
        s.export({k: info[k] for k in ('probe', 'nodes', 'slide') if k in info})
        print(f'{name} done in {time.time() - t:.0f}s', flush=True)


if __name__ == '__main__':
    main()
