#!/usr/bin/env python3
"""Sculpt a voxel Millennium Falcon and export a sprite-stacking slice strip.

The volume is authored directly (plan, profile, and surface paint) so mandibles,
cockpit, dish, turret, and engine glow survive stacking. Slices are written
ground-first as a horizontal PNG strip with the nose pointing down.

Usage:
  python3 scripts/build-falcon-stack.py
  python3 scripts/build-falcon-stack.py --preview /tmp/falcon-turntable.png
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SIZE = 96
SLICES = 32
CX = 47.5
CZ = 43.0
SAUCER_R = 33.4

# Hue-shifted Corellian hull ramp, plus functional accents.
PAL = {
    "void": (0, 0, 0, 0),
    "ink": (30, 32, 36, 255),
    "shadow": (64, 68, 74, 255),
    "hull_d": (98, 102, 108, 255),
    "hull": (142, 146, 150, 255),
    "hull_m": (170, 172, 174, 255),
    "hull_l": (200, 200, 198, 255),
    "hull_h": (228, 226, 218, 255),
    "warm": (174, 156, 130, 255),
    "warm_d": (128, 110, 88, 255),
    "panel": (82, 86, 92, 255),
    "panel_d": (54, 58, 64, 255),
    "red_d": (118, 38, 40, 255),
    "red": (172, 50, 52, 255),
    "red_l": (208, 82, 74, 255),
    "glass_d": (16, 30, 38, 255),
    "glass": (34, 76, 90, 255),
    "glass_l": (96, 172, 188, 255),
    "metal": (88, 92, 98, 255),
    "metal_l": (154, 158, 162, 255),
    "dish": (192, 194, 192, 255),
    "dish_d": (112, 116, 120, 255),
    "engine_d": (16, 84, 110, 255),
    "engine": (34, 170, 206, 255),
    "engine_l": (118, 230, 246, 255),
    "engine_h": (220, 252, 255, 255),
    "vent": (46, 50, 56, 255),
}


def rgba(name: str) -> tuple[int, int, int, int]:
    return PAL[name]


def dist(x: float, z: float, cx: float, cz: float) -> float:
    return math.hypot(x + 0.5 - cx, z + 0.5 - cz)


def in_disk(x: int, z: int, cx: float, cz: float, r: float) -> bool:
    return dist(x, z, cx, cz) <= r


def in_ring(x: int, z: int, cx: float, cz: float, r_outer: float, r_inner: float) -> bool:
    d = dist(x, z, cx, cz)
    return r_inner <= d <= r_outer


def in_ellipse(x: int, z: int, cx: float, cz: float, rx: float, rz: float) -> bool:
    dx = (x + 0.5 - cx) / rx
    dz = (z + 0.5 - cz) / rz
    return dx * dx + dz * dz <= 1.0


def in_capsule(x: int, z: int, x0: float, z0: float, x1: float, z1: float, radius: float) -> bool:
    px, pz = x + 0.5, z + 0.5
    vx, vz = x1 - x0, z1 - z0
    length2 = vx * vx + vz * vz
    t = 0.0 if length2 == 0 else max(0.0, min(1.0, ((px - x0) * vx + (pz - z0) * vz) / length2))
    return math.hypot(px - (x0 + t * vx), pz - (z0 + t * vz)) <= radius


def mandible_mask(x: int, z: int) -> bool:
    """Forward prongs with a central docking notch. Nose is +Z."""
    if z < 62 or z > 94:
        return False
    ax = abs(x + 0.5 - CX)
    t = max(0.0, (z - 62) / 32.0)
    outer = 21.6 - t * 2.4
    inner = 5.2 + t * 0.35
    if ax < inner or ax > outer:
        return False
    if z >= 88:
        tip_cx = CX + math.copysign(12.8, x + 0.5 - CX)
        if dist(x, z, tip_cx, 89.2) > 7.1:
            return False
    return True


def saucer_mask(x: int, z: int, radius: float = SAUCER_R) -> bool:
    return in_disk(x, z, CX, CZ, radius)


def cockpit_tube_mask(x: int, z: int) -> bool:
    return in_capsule(x, z, CX + 25.0, CZ + 4.8, CX + 40.8, CZ + 13.4, 4.55)


def cockpit_cone_mask(x: int, z: int) -> bool:
    return in_capsule(x, z, CX + 39.4, CZ + 12.6, CX + 45.6, CZ + 21.8, 3.55) or in_ellipse(
        x, z, CX + 45.0, CZ + 21.4, 3.05, 3.7
    )


def docking_ring_mask(x: int, z: int) -> str | None:
    if in_ring(x, z, CX - 33.0, CZ - 0.6, 6.6, 3.4):
        return "port"
    if in_ring(x, z, CX + 32.2, CZ - 3.8, 6.4, 3.3):
        return "starboard"
    return None


def dish_center() -> tuple[float, float]:
    return CX - 12.0, CZ - 8.8


def turret_center() -> tuple[float, float]:
    return CX + 0.4, CZ - 1.2


def plan_mask(x: int, z: int) -> bool:
    if not (0 <= x < SIZE and 0 <= z < SIZE):
        return False
    if saucer_mask(x, z) or mandible_mask(x, z):
        return True
    if cockpit_tube_mask(x, z) or cockpit_cone_mask(x, z):
        return True
    if docking_ring_mask(x, z):
        return True
    dx, dz = dish_center()
    if in_disk(x, z, dx, dz, 8.0):
        return True
    return False


def edge_distance(x: int, z: int) -> float:
    if not plan_mask(x, z):
        return 0.0
    for radius in range(1, 12):
        for dx in range(-radius, radius + 1):
            for dz in (-radius, radius):
                if not plan_mask(x + dx, z + dz):
                    return float(radius)
        for dz in range(-radius + 1, radius):
            for dx in (-radius, radius):
                if not plan_mask(x + dx, z + dz):
                    return float(radius)
    return 12.0


def in_barrel(x: int, z: int) -> bool:
    tx, tz = turret_center()
    ax = abs(x + 0.5 - tx)
    on_pair = (1.05 <= ax <= 2.55) or (3.15 <= ax <= 4.65)
    return on_pair and tz + 4.2 <= z + 0.5 <= tz + 13.6


def height_span(x: int, z: int) -> tuple[int, int] | None:
    if not plan_mask(x, z):
        return None

    d_saucer = dist(x, z, CX, CZ)
    edge = edge_distance(x, z)
    y0, y1 = 4, 16

    if mandible_mask(x, z) and not saucer_mask(x, z, SAUCER_R - 0.6):
        y0, y1 = 6, 15
        if z > 84:
            y0, y1 = 7, 14
        if z > 90:
            y0, y1 = 8, 13
    elif (cockpit_tube_mask(x, z) or cockpit_cone_mask(x, z)) and not saucer_mask(x, z, SAUCER_R - 0.8):
        y0, y1 = 7, 17
        if cockpit_cone_mask(x, z):
            y0, y1 = 8, 18
    elif docking_ring_mask(x, z) and not saucer_mask(x, z, SAUCER_R - 0.15):
        y0, y1 = 8, 14
    else:
        # Solid saucer with a short ventral bevel and a raised core.
        if edge <= 1.15:
            y0, y1 = 6, 15
        elif edge <= 2.3:
            y0, y1 = 5, 16
        else:
            y0, y1 = 4, 16
        if d_saucer < 17.2:
            y1 = 19
        if d_saucer < 11.5:
            y1 = 20
        # Gentle dorsal recess between core and rim, still a closed deck.
        if 21.5 < d_saucer < 28.8 and edge > 3.2:
            y1 = min(y1, 15)
        if z < CZ - 24 and d_saucer > 24:
            y1 = min(y1, 14)
            y0 = max(y0, 5)

    tx, tz = turret_center()
    turret_d = dist(x, z, tx, tz)
    if turret_d <= 6.4:
        y1 = max(y1, 23)
    if turret_d <= 3.6:
        y1 = max(y1, 24)
    if in_barrel(x, z):
        y1 = max(y1, 24)

    dx, dz = dish_center()
    dish_d = dist(x, z, dx, dz)
    if dish_d <= 8.0:
        y1 = max(y1, 22)
    if dish_d <= 6.2:
        y1 = max(y1, 24)
    if dish_d <= 1.8:
        y1 = max(y1, 27)

    if cockpit_tube_mask(x, z) or cockpit_cone_mask(x, z):
        y1 = max(y1, 18)
        if cockpit_cone_mask(x, z):
            y1 = max(y1, 19)

    if dist(x, z, CX - 0.4, CZ + 1.2) <= 4.6:
        y0 = min(y0, 1)
    if dist(x, z, CX - 0.4, CZ + 1.2) <= 2.3:
        y0 = min(y0, 0)

    y0 = max(0, min(SLICES - 1, y0))
    y1 = max(0, min(SLICES - 1, y1))
    if y1 < y0:
        return None
    return y0, y1


def is_top(volume: np.ndarray, x: int, y: int, z: int) -> bool:
    return y == SLICES - 1 or volume[y + 1, z, x, 3] == 0


def is_bottom(volume: np.ndarray, x: int, y: int, z: int) -> bool:
    return y == 0 or volume[y - 1, z, x, 3] == 0


def is_side(volume: np.ndarray, x: int, y: int, z: int) -> bool:
    for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, nz = x + dx, z + dz
        if not (0 <= nx < SIZE and 0 <= nz < SIZE) or volume[y, nz, nx, 3] == 0:
            return True
    return False


def in_red_panel(x: int, z: int) -> bool:
    ax = abs(x + 0.5 - CX)
    az = z + 0.5 - CZ
    return 11.0 <= ax <= 20.2 and -4.5 <= az <= 11.5 and dist(x, z, CX, CZ) < 28.5


def in_vent_bank(x: int, z: int) -> bool:
    ax = abs(x + 0.5 - CX)
    zz = z + 0.5
    if dist(x, z, CX, CZ) > 29.2:
        return False
    # Three solid aft grille banks with clear gutters.
    if CZ - 25.5 <= zz <= CZ - 16.5 and 10.2 <= ax <= 18.4:
        return True
    if CZ - 24.0 <= zz <= CZ - 17.5 and ax <= 5.4:
        return True
    return False


def paint_voxel(volume: np.ndarray, x: int, y: int, z: int) -> tuple[int, int, int, int]:
    top = is_top(volume, x, y, z)
    bottom = is_bottom(volume, x, y, z)
    side = is_side(volume, x, y, z)
    d_saucer = dist(x, z, CX, CZ)
    edge = edge_distance(x, z)
    ax = x + 0.5 - CX
    az = z + 0.5 - CZ

    rear_arc = z < CZ - 18 and d_saucer > 26.2 and saucer_mask(x, z, SAUCER_R + 0.4)
    if rear_arc and 5 <= y <= 11:
        if y in (7, 8):
            return rgba("engine_h" if edge <= 1.4 else "engine_l")
        if y in (6, 9):
            return rgba("engine")
        return rgba("engine_d")

    if cockpit_cone_mask(x, z) and y >= 11:
        if top or y >= 16:
            if CX + 42.0 <= x + 0.5 <= CX + 47.4 and CZ + 17.2 <= z + 0.5 <= CZ + 23.6:
                if y >= 18 and (int(x) + int(z)) % 4 == 0:
                    return rgba("glass_l")
                return rgba("glass_d")
            return rgba("glass")
        if side:
            return rgba("metal")
        return rgba("hull_d")

    if cockpit_tube_mask(x, z) and y >= 10:
        if top:
            return rgba("panel" if int(x + z) % 6 == 0 else "hull_m")
        if side and 11 <= y <= 15 and int(x * 2 + z) % 4 == 0:
            return rgba("glass")
        if side:
            return rgba("hull_d")

    ring = docking_ring_mask(x, z)
    if ring and 8 <= y <= 14:
        d_ring = dist(x, z, CX - 33.0, CZ - 0.6) if ring == "port" else dist(x, z, CX + 32.2, CZ - 3.8)
        if d_ring > 5.4:
            return rgba("hull_h" if top else "hull_m")
        if d_ring < 4.1:
            return rgba("panel_d" if top else "ink")
        return rgba("red" if top else "red_d")

    tx, tz = turret_center()
    turret_d = dist(x, z, tx, tz)
    if in_barrel(x, z) and y >= 22:
        return rgba("metal_l" if top else "ink")
    if turret_d <= 6.4 and y >= 20:
        if turret_d <= 2.3 and top:
            return rgba("panel_d")
        if top:
            return rgba("metal_l" if turret_d > 4.8 else "metal")
        return rgba("shadow")

    dx, dz = dish_center()
    dish_d = dist(x, z, dx, dz)
    if dish_d <= 8.0 and y >= 19:
        if dish_d <= 1.8 and y >= 24:
            return rgba("engine_l" if top else "metal")
        if dish_d > 6.8:
            return rgba("hull_h" if top else "hull")
        if top:
            return rgba("dish" if int(dish_d) % 2 == 0 else "hull_l")
        return rgba("dish_d")

    if mandible_mask(x, z):
        if top:
            if 7.6 <= abs(ax) <= 10.4:
                return rgba("red_l" if edge > 2 else "red")
            if z >= 86 and 12.2 <= abs(ax) <= 17.0:
                return rgba("panel_d")
            if int(z) % 7 == 0:
                return rgba("panel")
            if edge <= 1.3:
                return rgba("hull")
            return rgba("hull_l")
        if side:
            return rgba("hull_d")
        if bottom:
            return rgba("hull_d")

    if abs(ax) < 5.2 and 65 <= z <= 71 and top:
        return rgba("metal" if int(x) % 2 == 0 else "panel")

    if dist(x, z, CX - 0.4, CZ + 1.2) <= 4.6 and y <= 3:
        return rgba("metal" if top else "shadow")

    if bottom:
        if dist(x, z, CX - 0.4, CZ + 1.2) <= 4.6:
            return rgba("metal")
        if d_saucer < 12:
            return rgba("hull_m")
        if int(d_saucer) in (14, 22, 28):
            return rgba("hull")
        if edge <= 1.4:
            return rgba("hull")
        return rgba("hull_m")

    if side and not top:
        return rgba("hull_d" if edge <= 1.3 or y <= 6 else "hull")

    if top:
        if in_vent_bank(x, z):
            ax = abs(x + 0.5 - CX)
            zz = z + 0.5
            border = (
                abs(zz - (CZ - 25.5)) < 0.8
                or abs(zz - (CZ - 16.5)) < 0.8
                or abs(ax - 10.2) < 0.8
                or abs(ax - 18.4) < 0.8
                or (ax <= 5.4 and (ax > 4.6 or abs(zz - (CZ - 24.0)) < 0.8 or abs(zz - (CZ - 17.5)) < 0.8))
            )
            return rgba("panel_d" if border else "vent")
        if in_red_panel(x, z):
            border = (
                abs(abs(ax) - 11.0) < 1.1
                or abs(abs(ax) - 20.2) < 1.1
                or abs(az + 4.5) < 1.1
                or abs(az - 11.5) < 1.1
            )
            return rgba("red_d" if border else "red")

        # A few deliberate panel rings and four cardinal seams.
        if d_saucer < 31.2 and int(d_saucer) in (13, 20, 27):
            return rgba("panel")
        if d_saucer > 9 and (abs(ax) < 0.7 or abs(az) < 0.7):
            return rgba("hull_d")

        # Sparse weathering clusters, large enough to survive rotation.
        if 16 < x < 24 and 50 < z < 56:
            return rgba("warm")
        if 70 < x < 76 and 38 < z < 43:
            return rgba("warm_d")
        if 40 < x < 45 and 28 < z < 32:
            return rgba("warm")

        if d_saucer < 11:
            return rgba("hull_h")
        if d_saucer < 17:
            return rgba("hull_l")
        if edge <= 1.4:
            return rgba("hull")
        if 21.5 < d_saucer < 28.8:
            return rgba("hull_m")
        return rgba("hull_l")

    return rgba("hull_d")


def build_volume() -> np.ndarray:
    volume = np.zeros((SLICES, SIZE, SIZE, 4), dtype=np.uint8)
    spans: dict[tuple[int, int], tuple[int, int]] = {}
    for z in range(SIZE):
        for x in range(SIZE):
            span = height_span(x, z)
            if span is None:
                continue
            spans[(x, z)] = span
            y0, y1 = span
            volume[y0 : y1 + 1, z, x] = PAL["hull"]

    for z in range(SIZE):
        for x in range(SIZE):
            span = spans.get((x, z))
            if span is None:
                continue
            y0, y1 = span
            for y in range(y0, y1 + 1):
                volume[y, z, x] = paint_voxel(volume, x, y, z)
    return volume


def slice_image(volume: np.ndarray, y: int) -> Image.Image:
    pixels = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
    for z in range(SIZE):
        # z increases toward the nose; image y increases downward, so the nose points down.
        pixels[z] = volume[y, z]
    return Image.fromarray(pixels, "RGBA")


def write_strip(volume: np.ndarray, path: Path) -> list[Image.Image]:
    slices = [slice_image(volume, y) for y in range(SLICES)]
    strip = Image.new("RGBA", (SIZE * SLICES, SIZE), (0, 0, 0, 0))
    for i, sl in enumerate(slices):
        strip.paste(sl, (i * SIZE, 0), sl)
    path.parent.mkdir(parents=True, exist_ok=True)
    strip.save(path)
    return slices


def rotate_nearest(image: Image.Image, angle_deg: float) -> Image.Image:
    return image.rotate(angle_deg, resample=Image.NEAREST, expand=True, fillcolor=(0, 0, 0, 0))


def render_stack(
    slices: list[Image.Image],
    angle_deg: float,
    squash: float = 0.75,
    scale: int = 4,
    spacing: float = 1.0,
    bg: tuple[int, int, int, int] = (16, 24, 28, 255),
) -> Image.Image:
    prepared = []
    for sl in slices:
        rotated = rotate_nearest(sl, angle_deg)
        w, h = rotated.size
        squashed_h = max(1, int(round(h * squash)))
        prepared.append(rotated.resize((w, squashed_h), Image.NEAREST))

    max_w = max(im.size[0] for im in prepared)
    max_h = max(im.size[1] for im in prepared)
    lift = spacing * scale
    canvas_w = max_w * scale + 16
    canvas_h = int(max_h * scale + lift * (len(prepared) - 1) + 16)
    canvas = Image.new("RGBA", (canvas_w, canvas_h), bg)
    origin_x = canvas_w // 2
    origin_y = canvas_h - 8 - (max_h * scale) // 2

    for z, im in enumerate(prepared):
        up = im.resize((im.size[0] * scale, im.size[1] * scale), Image.NEAREST)
        px = origin_x - up.size[0] // 2
        py = origin_y - up.size[1] // 2 - int(round(z * lift))
        canvas.alpha_composite(up, (px, py))
    return canvas


def old_falcon_slices() -> list[Image.Image]:
    size = 48
    slices = []

    def blank():
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))

    bottom = blank()
    draw = ImageDraw.Draw(bottom)
    draw.ellipse((size * 0.08, size * 0.12, size * 0.92, size * 0.88), fill=(154, 154, 154, 255))
    draw.rectangle((size * 0.62, size * 0.42, size * 0.84, size * 0.58), fill=(110, 110, 110, 255))
    slices.append(bottom)

    mid = blank()
    draw = ImageDraw.Draw(mid)
    draw.ellipse((size * 0.08, size * 0.14, size * 0.88, size * 0.86), fill=(196, 196, 196, 255))
    draw.rectangle((size * 0.28, size * 0.32, size * 0.34, size * 0.44), fill=(210, 74, 74, 255))
    draw.rectangle((size * 0.28, size * 0.56, size * 0.34, size * 0.68), fill=(210, 74, 74, 255))
    draw.rectangle((size * 0.55, size * 0.44, size * 0.73, size * 0.56), fill=(138, 138, 138, 255))
    slices.append(mid)

    top = blank()
    draw = ImageDraw.Draw(top)
    draw.ellipse((size * 0.10, size * 0.18, size * 0.82, size * 0.82), fill=(208, 208, 208, 255))
    draw.ellipse((size * 0.34, size * 0.42, size * 0.50, size * 0.58), fill=(85, 85, 85, 255))
    draw.rectangle((size * 0.08, size * 0.46, size * 0.18, size * 0.54), fill=(79, 195, 247, 255))
    slices.append(top)
    return slices


def label(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str) -> None:
    draw.text(xy, text, fill=(214, 224, 220, 255))


def make_preview(slices: list[Image.Image], path: Path) -> Image.Image:
    angles = [0, 45, 90, 135, 180, 225, 270, 315]
    renders = [render_stack(slices, angle, squash=0.75, scale=3) for angle in angles]
    top = render_stack(slices, 0, squash=1.0, scale=3)
    side = render_stack(slices, 90, squash=0.42, scale=3)
    old = old_falcon_slices()
    old_before = render_stack(old, 35, squash=0.75, scale=4, spacing=2.4)
    new_after = render_stack(slices, 35, squash=0.75, scale=3)

    cell_w = max(im.size[0] for im in renders)
    cell_h = max(im.size[1] for im in renders)
    cols = 4
    rows = 2
    pad = 18
    header = 36
    sheet_w = max(pad + cols * (cell_w + pad), pad + old_before.size[0] + new_after.size[0] + pad * 3)
    compare_h = max(old_before.size[1], new_after.size[1]) + 28
    sheet_h = header + rows * (cell_h + 22) + pad + max(top.size[1], side.size[1]) + compare_h + 80
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (12, 18, 22, 255))
    draw = ImageDraw.Draw(sheet)
    label(draw, (pad, 10), "Millennium Falcon sprite stack  ·  8-angle turntable")

    for i, im in enumerate(renders):
        r, c = divmod(i, cols)
        x = pad + c * (cell_w + pad)
        y = header + r * (cell_h + 22)
        sheet.alpha_composite(im, (x + (cell_w - im.size[0]) // 2, y))
        label(draw, (x, y + cell_h + 2), f"{angles[i]} deg")

    y = header + rows * (cell_h + 22) + 8
    sheet.alpha_composite(top, (pad, y))
    label(draw, (pad, y + top.size[1] + 2), "top  squash 1.0")
    sheet.alpha_composite(side, (pad + top.size[0] + pad, y))
    label(draw, (pad + top.size[0] + pad, y + side.size[1] + 2), "side  low pitch")

    y = y + max(top.size[1], side.size[1]) + 28
    label(draw, (pad, y), "before  ·  3 procedural slices")
    sheet.alpha_composite(old_before, (pad, y + 18))
    label(draw, (pad + old_before.size[0] + pad, y), "after  ·  32 voxel slices")
    sheet.alpha_composite(new_after, (pad + old_before.size[0] + pad, y + 18))

    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)
    return sheet


def make_slice_contact(slices: list[Image.Image], path: Path) -> None:
    scale = 3
    cols = 8
    rows = math.ceil(len(slices) / cols)
    sheet = Image.new("RGBA", (cols * SIZE * scale, rows * SIZE * scale), (16, 22, 26, 255))
    for i, sl in enumerate(slices):
        up = sl.resize((SIZE * scale, SIZE * scale), Image.NEAREST)
        r, c = divmod(i, cols)
        sheet.paste(up, (c * SIZE * scale, r * SIZE * scale), up)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="assets/falcon-slices.png")
    parser.add_argument("--preview", default="")
    parser.add_argument("--contact", default="")
    args = parser.parse_args()

    volume = build_volume()
    occupied = int((volume[..., 3] > 0).sum())
    slices = write_strip(volume, Path(args.out))
    print(f"wrote {args.out}  slices={SLICES}  size={SIZE}  voxels={occupied}")

    if args.contact:
        make_slice_contact(slices, Path(args.contact))
        print(f"wrote {args.contact}")
    if args.preview:
        make_preview(slices, Path(args.preview))
        print(f"wrote {args.preview}")


if __name__ == "__main__":
    main()
