#!/usr/bin/env python3
"""Bake high-craft PBR textures (albedo, normal, roughness, metalness) and
V-carved gold-serif inscription friezes for the cathedral-pyramid."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "pyramid"
SERIF_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
SERIF_REG = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"

QUOTATIONS = [
    ("01-threshold", "AS ABOVE, SO BELOW", "dark"),
    ("02-vestibule", "WHERE MIND AND DESIRE END, IN THAT DARKNESS...", "dark"),
    ("03-sieve", "A SPIRIT IS A LOGIC THAT LIVES", "dark"),
    ("04-aqueduct", "FEELING IS THE REPETITION OF BEING", "dark"),
    ("05-maat", "BY LOVE IT PERCEIVES", "dark"),
    ("06-silence", "WITHIN THAT SILENCE YOU ARE FREE", "dark"),
    ("07-conjunction", "BEFORE MAN, GOD WAS MAN", "dark"),
    ("08-crossing", "WHAT WILL REMAIN IS CONVERSATION", "dark"),
    ("09-chimney", "BE AT PEACE, THE LADDER TO THE KINGDOM IS THERE.", "dark"),
    ("10-apex", "SOME ENCHANTED EVENING I'LL SING YOU A SONG", "dark"),
]


def hash2(ix: np.ndarray, iy: np.ndarray, seed: int) -> np.ndarray:
    x = ix.astype(np.int64)
    y = iy.astype(np.int64)
    v = (x * 374761393 + y * 668265263 + int(seed) * 1274126177) & 0xFFFFFFFF
    v = ((v ^ (v >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((v ^ (v >> 16)).astype(np.float64)) / 4294967295.0


def tile_noise(u: np.ndarray, v: np.ndarray, period: int, seed: int) -> np.ndarray:
    """Seamless periodic value noise on [0, 1)^2."""
    x = u * period
    y = v * period
    ix = np.floor(x).astype(np.int32)
    iy = np.floor(y).astype(np.int32)
    fx = x - ix
    fy = y - iy
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    ix0 = ix % period
    iy0 = iy % period
    ix1 = (ix0 + 1) % period
    iy1 = (iy0 + 1) % period
    n00 = hash2(ix0, iy0, seed)
    n10 = hash2(ix1, iy0, seed)
    n01 = hash2(ix0, iy1, seed)
    n11 = hash2(ix1, iy1, seed)
    return (n00 * (1.0 - sx) + n10 * sx) * (1.0 - sy) + (n01 * (1.0 - sx) + n11 * sx) * sy


def tile_fbm(u: np.ndarray, v: np.ndarray, base_period: int, octaves: int, seed: int) -> np.ndarray:
    total = np.zeros_like(u, dtype=np.float64)
    amp = 0.5
    norm = 0.0
    period = base_period
    for i in range(octaves):
        total += amp * tile_noise(u, v, period, seed + i * 29)
        norm += amp
        period *= 2
        amp *= 0.5
    return total / norm


def grid(size: int) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:size, 0:size]
    return xs / size, ys / size


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def to_rgb(arr: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def to_gray(arr: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "L")


def height_to_normal(height: np.ndarray, strength: float = 4.0) -> Image.Image:
    """Compute a seamless tangent-space normal map from a [0,1] heightfield."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    rgb = np.dstack([
        (nx / length * 0.5 + 0.5) * 255.0,
        (ny / length * 0.5 + 0.5) * 255.0,
        (nz / length * 0.5 + 0.5) * 255.0,
    ])
    return to_rgb(rgb)


def save(image: Image.Image, name: str) -> None:
    path = OUT / name
    image.save(path, optimize=True)
    print(f"wrote {path.relative_to(ROOT)} {image.size}", flush=True)


def bake_limestone(size: int, cream: bool) -> tuple[Image.Image, Image.Image]:
    """Running-bond staggered Gothic ashlar limestone with bevels, tooling, and normal map."""
    u, v = grid(size)
    rows = 10
    cols = 5
    row_id = np.floor(v * rows).astype(np.int32)
    stagger = (row_id % 2) * 0.5
    u_shifted = (u * cols + stagger) % cols
    col_id = np.floor(u_shifted).astype(np.int32)
    bu = u_shifted - col_id
    bv = v * rows - row_id

    # Slight organic edge wobble on mortar lines
    wobble = (tile_fbm(u, v, 16, 3, 73 if cream else 41) - 0.5) * 0.018
    edge_u = np.minimum(bu, 1.0 - bu) + wobble
    edge_v = np.minimum(bv, 1.0 - bv) + wobble * 1.4

    # Mortar groove + chamfered stone bevel
    mortar_u = smoothstep(0.008, 0.026, edge_u)
    mortar_v = smoothstep(0.010, 0.032, edge_v)
    bevel = smoothstep(0.012, 0.075, edge_u) * smoothstep(0.016, 0.095, edge_v)
    stone_mask = mortar_u * mortar_v

    block_rand = hash2(col_id, row_id, 19 if cream else 7)
    block_warm = hash2(col_id, row_id, 37 if cream else 23)

    broad = tile_fbm(u, v, 4, 5, 11 if cream else 3)
    fine = tile_fbm(u, v, 32, 4, 29)
    chisel = 0.5 + 0.5 * np.sin((u * 190.0 + v * 35.0 + broad * 12.0) * math.pi)
    pits = np.clip(0.32 - tile_fbm(u, v, 48, 3, 83), 0.0, 1.0) * 3.0
    soot = (1.0 - smoothstep(0.0, 0.25, bv)) * tile_fbm(u, v, 8, 3, 59)

    height = (
        0.18
        + stone_mask * (0.45 + 0.22 * bevel + (block_rand - 0.5) * 0.07)
        + (fine - 0.5) * 0.14
        + (chisel - 0.5) * 0.025
        - pits * 0.12
    )
    height = np.clip(height, 0.0, 1.0)

    ao = 0.56 + 0.44 * (0.35 + 0.65 * stone_mask) * (0.82 + 0.18 * bevel)
    if cream:
        r = (212 + (block_rand - 0.5) * 18 + (block_warm - 0.5) * 10 + (broad - 0.5) * 26 + (fine - 0.5) * 18 - soot * 18 - pits * 24) * ao
        g = (196 + (block_rand - 0.5) * 16 + (block_warm - 0.5) * 6 + (broad - 0.5) * 24 + (fine - 0.5) * 16 - soot * 18 - pits * 22) * ao
        b = (164 + (block_rand - 0.5) * 12 + (broad - 0.5) * 20 + (fine - 0.5) * 14 - soot * 16 - pits * 18) * ao
    else:
        r = (132 + (block_rand - 0.5) * 22 + (block_warm - 0.5) * 12 + (broad - 0.5) * 34 + (fine - 0.5) * 20 - soot * 24 - pits * 26) * ao
        g = (128 + (block_rand - 0.5) * 20 + (block_warm - 0.5) * 8 + (broad - 0.5) * 32 + (fine - 0.5) * 18 - soot * 23 - pits * 24) * ao
        b = (118 + (block_rand - 0.5) * 16 + (broad - 0.5) * 28 + (fine - 0.5) * 16 - soot * 20 - pits * 20) * ao

    albedo = ImageEnhance.Contrast(to_rgb(np.dstack([r, g, b]))).enhance(1.08)
    normal = height_to_normal(height, strength=5.5)
    return albedo, normal


def bake_travertine(size: int) -> tuple[Image.Image, Image.Image]:
    """Warm cream Roman/Egyptian travertine with horizontal sedimentary veining & fine joints."""
    u, v = grid(size)
    rows, cols = 6, 3
    row_id = np.floor(v * rows).astype(np.int32)
    u_sh = (u * cols + (row_id % 2) * 0.5) % cols
    col_id = np.floor(u_sh).astype(np.int32)
    bu = u_sh - col_id
    bv = v * rows - row_id
    seam = smoothstep(0.004, 0.014, np.minimum(bu, 1.0 - bu)) * smoothstep(0.006, 0.020, np.minimum(bv, 1.0 - bv))
    block_v = hash2(col_id, row_id, 61)

    warp = tile_fbm(u, v, 4, 4, 15) * 0.09
    bands = 0.5 + 0.5 * np.sin((v * 26.0 + warp * 14.0) * math.pi)
    bands2 = 0.5 + 0.5 * np.sin((v * 64.0 - warp * 9.0) * math.pi)
    pores = np.clip(tile_fbm(u * 0.5 % 1.0, v, 32, 3, 27) - 0.66, 0.0, 1.0) * 3.0
    fine = tile_fbm(u, v, 32, 3, 47)

    height = np.clip(0.25 + seam * 0.55 + bands * 0.08 + fine * 0.08 - pores * 0.16, 0.0, 1.0)
    ao = 0.72 + 0.28 * seam
    r = (224 + bands * 14 + bands2 * 5 + (block_v - 0.5) * 10 - pores * 30 + (fine - 0.5) * 12) * ao
    g = (208 + bands * 12 + bands2 * 4 + (block_v - 0.5) * 9 - pores * 26 + (fine - 0.5) * 10) * ao
    b = (176 + bands * 9 + bands2 * 3 + (block_v - 0.5) * 7 - pores * 20 + (fine - 0.5) * 8) * ao
    return to_rgb(np.dstack([r, g, b])), height_to_normal(height, strength=3.6)


def bake_slate_gold(size: int) -> tuple[Image.Image, Image.Image, Image.Image]:
    """Velvet matte-black honed slate with crisp hairline brushed-gold sacred-geometry inlays.
    Returns (albedo, roughness, metalness)."""
    u, v = grid(size)
    cleave = tile_fbm(u, v, 8, 5, 44)
    micro = tile_fbm(u, v, 32, 3, 88)
    slate_val = 14.0 + cleave * 11.0 + micro * 5.0
    albedo = to_rgb(np.dstack([slate_val, slate_val * 1.01, slate_val * 1.08]))
    rough = np.full((size, size), 0.34, dtype=np.float64) + (cleave - 0.5) * 0.12 + (micro - 0.5) * 0.06
    metal = np.zeros((size, size), dtype=np.float64)

    # Render delicate sacred-geometry gold inlays into an alpha mask at 2x supersampling
    hi = size * 2
    mask = Image.new("L", (hi, hi), 0)
    draw = ImageDraw.Draw(mask)
    cells = 4
    step = hi // cells

    # Outer double border + inner grid hairlines
    for i in range(cells + 1):
        p = i * step
        w = 6 if i % 2 == 0 else 3
        draw.line([(p, 0), (p, hi)], fill=235 if i % 2 == 0 else 175, width=w)
        draw.line([(0, p), (hi, p)], fill=235 if i % 2 == 0 else 175, width=w)

    for i in range(cells):
        for j in range(cells):
            cx = int((i + 0.5) * step)
            cy = int((j + 0.5) * step)
            r1 = step * 0.43
            r2 = step * 0.31
            r3 = step * 0.14
            # Inset fine square
            draw.rectangle([cx - r1, cy - r1, cx + r1, cy + r1], outline=165, width=2)
            # Inscribed octagon / diamond compass
            draw.polygon([(cx, cy - r1), (cx + r1, cy), (cx, cy + r1), (cx - r1, cy)], outline=235, width=3)
            draw.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], outline=190, width=2)
            draw.polygon([(cx, cy - r3), (cx + r3, cy), (cx, cy + r3), (cx - r3, cy)], outline=245, width=3)
            # Delicate corner ticks
            for dx in (-1, 1):
                for dy in (-1, 1):
                    px = cx + dx * step * 0.38
                    py = cy + dy * step * 0.38
                    draw.ellipse([px - 4, py - 4, px + 4, py + 4], fill=210)
            # Center gold boss on alternating tiles
            if (i + j) % 2 == 0:
                draw.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=255)

    mask_lo = np.asarray(mask.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float64) / 255.0

    # Composite brushed gold onto slate where mask > 0
    brush = 0.85 + 0.15 * np.sin((u * 180.0 + v * 40.0) * math.pi)
    gold_r = 228.0 * brush
    gold_g = 186.0 * brush
    gold_b = 96.0 * brush

    arr = np.asarray(albedo, dtype=np.float64)
    arr[:, :, 0] = arr[:, :, 0] * (1.0 - mask_lo) + gold_r * mask_lo
    arr[:, :, 1] = arr[:, :, 1] * (1.0 - mask_lo) + gold_g * mask_lo
    arr[:, :, 2] = arr[:, :, 2] * (1.0 - mask_lo) + gold_b * mask_lo

    rough = rough * (1.0 - mask_lo) + 0.20 * mask_lo
    metal = metal * (1.0 - mask_lo) + 0.94 * mask_lo

    return to_rgb(arr), to_gray(np.clip(rough, 0.05, 0.95)), to_gray(np.clip(metal, 0.0, 1.0))


def bake_dome(size: int) -> Image.Image:
    """Matte-black celestial dome inlaid with intricate brushed-gold sacred geometry.
    UV-mapped to a hemisphere (v=0 zenith, v=1 equator, u=azimuth)."""
    u, v = grid(size)
    # Deep matte-black stone dome with subtle radial shading
    grain = tile_fbm(u, v, 12, 4, 71)
    base = 7.0 + grain * 8.0 + (1.0 - v) * 4.0
    img = to_rgb(np.dstack([base, base, base + 2.5]))

    # Draw polar geometry cleanly in UV space (horizontal lines = concentric circles on dome,
    # vertical lines = radial meridians converging at zenith v=0!)
    draw = ImageDraw.Draw(img, "RGBA")
    gold_bright = (232, 192, 102, 235)
    gold_mid = (188, 150, 74, 185)
    gold_fine = (146, 114, 54, 130)

    # Concentric astrolabe rings (v from zenith 0 to rim 1)
    ring_vs = [0.08, 0.14, 0.22, 0.30, 0.36, 0.48, 0.52, 0.64, 0.72, 0.84, 0.90, 0.96]
    for idx, rv in enumerate(ring_vs):
        y = int(rv * size)
        col = gold_bright if idx in (1, 4, 6, 9, 11) else gold_mid
        w = 4 if idx in (1, 6, 11) else 2
        draw.line([(0, y), (size, y)], fill=col, width=w)

    # Radial meridians (24 primary, 72 degree ticks)
    for i in range(24):
        x = int((i / 24.0) * size)
        draw.line([(x, int(0.08 * size)), (x, size)], fill=gold_mid if i % 2 == 0 else gold_fine, width=3 if i % 2 == 0 else 1)
    for i in range(144):
        x = int((i / 144.0) * size)
        draw.line([(x, int(0.48 * size)), (x, int(0.52 * size))], fill=gold_bright if i % 6 == 0 else gold_fine, width=2)
        draw.line([(x, int(0.84 * size)), (x, int(0.90 * size))], fill=gold_mid if i % 6 == 0 else gold_fine, width=2)

    # Gothic-celestial diamond lattice & rose medallions between rings
    for i in range(24):
        x0 = (i / 24.0) * size
        x1 = ((i + 1) / 24.0) * size
        xm = (x0 + x1) * 0.5
        # Pointed lancet arches along lower drum band (0.72..0.90)
        y_bot = int(0.90 * size)
        y_top = int(0.73 * size)
        draw.line([(x0, y_bot), (x0, int(0.81 * size)), (xm, y_top), (x1, int(0.81 * size)), (x1, y_bot)], fill=gold_bright, width=3)
        # Star medallions in middle band (0.52..0.72)
        cy = int(0.62 * size)
        r = size * 0.015
        draw.ellipse([xm - r, cy - r, xm + r, cy + r], outline=gold_bright, width=2)
        draw.polygon([(xm, cy - r * 1.3), (xm + r * 0.9, cy), (xm, cy + r * 1.3), (xm - r * 0.9, cy)], outline=gold_mid, width=2)
        # Upper harmonic chevrons (0.22..0.48)
        draw.line([(x0, int(0.48 * size)), (xm, int(0.30 * size)), (x1, int(0.48 * size))], fill=gold_fine, width=2)

    return img


def bake_gold(size: int) -> tuple[Image.Image, Image.Image]:
    """Burnished antique brushed gold with anisotropic grain and subtle patina."""
    u, v = grid(size)
    brush = 0.5 + 0.5 * np.sin((u * 320.0 + tile_fbm(u, v, 8, 3, 2) * 8.0) * math.pi)
    broad = tile_fbm(u, v, 6, 4, 6)
    scratch = np.clip(tile_fbm(u, v * 0.25 % 1.0, 32, 3, 14) - 0.72, 0.0, 1.0) * 2.5
    height = np.clip(0.5 + brush * 0.14 + (broad - 0.5) * 0.12 + scratch * 0.15, 0.0, 1.0)
    r = 212 + brush * 26 + (broad - 0.5) * 18 + scratch * 14
    g = 172 + brush * 22 + (broad - 0.5) * 14 + scratch * 10
    b = 84 + brush * 14 + (broad - 0.5) * 10 + scratch * 6
    return to_rgb(np.dstack([r, g, b])), height_to_normal(height, strength=1.8)


def bake_obsidian(size: int) -> tuple[Image.Image, Image.Image]:
    """Polished black volcanic obsidian with delicate smoky mineral veins."""
    u, v = grid(size)
    n = tile_fbm(u, v, 6, 5, 13)
    vein = np.exp(-((tile_fbm(u, v, 4, 4, 31) - 0.5) * 16.0) ** 2) * 18.0
    fine = tile_fbm(u, v, 32, 3, 21)
    height = np.clip(0.5 + (n - 0.5) * 0.2 + (fine - 0.5) * 0.08, 0.0, 1.0)
    val = 10.0 + n * 10.0 + fine * 4.0 + vein
    return to_rgb(np.dstack([val, val * 1.02, val * 1.12])), height_to_normal(height, strength=1.4)


def bake_alabaster(size: int) -> tuple[Image.Image, Image.Image]:
    """Warm honey-cream backlit alabaster with flowing translucent stone veins."""
    u, v = grid(size)
    cloud = tile_fbm(u, v, 4, 5, 33)
    swirl = tile_fbm(u, v, 8, 4, 41)
    vein = np.abs(np.sin((u * 3.0 + v * 1.5 + cloud * 2.4 + swirl * 0.9) * math.pi))
    vein_soft = smoothstep(0.0, 0.45, vein)
    height = np.clip(0.5 + (cloud - 0.5) * 0.16 + vein_soft * 0.08, 0.0, 1.0)
    r = 236 + (cloud - 0.5) * 14 - (1.0 - vein_soft) * 20
    g = 223 + (cloud - 0.5) * 14 - (1.0 - vein_soft) * 22
    b = 194 + (cloud - 0.5) * 12 - (1.0 - vein_soft) * 24
    return to_rgb(np.dstack([r, g, b])), height_to_normal(height, strength=1.8)


def bake_gothic_wall(size: int) -> tuple[Image.Image, Image.Image]:
    """Deeply carved Gothic stone blind-lancet & trefoil tracery wall with real heightfield relief."""
    albedo_img, _ = bake_limestone(size, cream=False)
    base = np.asarray(albedo_img, dtype=np.float64)
    u, v = grid(size)

    # 3 Gothic bays wide x 1 tall bay (designed to tile cleanly around cathedral walls)
    bays = 3
    bu = (u * bays) % 1.0
    bv = v  # 0 top, 1 bottom

    # Architectural heightfield: 0 = deep recessed blind bay, 1 = projecting stone pier/moulding
    h = np.full((size, size), 0.72, dtype=np.float64)

    # Lower dado plinth & upper cornice moulding
    dado = smoothstep(0.84, 0.87, bv)
    cornice = 1.0 - smoothstep(0.07, 0.10, bv)
    stringcourse = np.exp(-((bv - 0.835) / 0.014) ** 2) * 0.25 + np.exp(-((bv - 0.105) / 0.014) ** 2) * 0.25

    # Vertical piers separating bays
    pier_dist = np.minimum(bu, 1.0 - bu)
    pier = 1.0 - smoothstep(0.07, 0.12, pier_dist)

    # Smooth Gothic pointed arch SDF (intersection of two circles centered at left/right springings)
    cx = 0.5
    spring_y = 0.44
    arch_r = 0.46
    d_left = np.hypot(bu - (cx - 0.16), bv - spring_y) - arch_r
    d_right = np.hypot(bu - (cx + 0.16), bv - spring_y) - arch_r
    arch_sdf = np.maximum(d_left, d_right)  # < 0 inside pointed arch head
    in_body = (np.abs(bu - cx) < 0.30) & (bv >= spring_y) & (bv <= 0.82)
    in_head = (arch_sdf < 0.0) & (bv < spring_y) & (bv > 0.12)
    recess_outer = np.where(
        bv < spring_y,
        smoothstep(0.03, -0.02, arch_sdf),
        smoothstep(0.33, 0.28, np.abs(bu - cx)) * smoothstep(0.84, 0.80, bv),
    )
    # Inner stepped lancet order (second recessed arch)
    d_left2 = np.hypot(bu - (cx - 0.16), bv - spring_y) - (arch_r - 0.07)
    d_right2 = np.hypot(bu - (cx + 0.16), bv - spring_y) - (arch_r - 0.07)
    arch_sdf2 = np.maximum(d_left2, d_right2)
    recess_inner = np.where(
        bv < spring_y,
        smoothstep(0.02, -0.02, arch_sdf2),
        smoothstep(0.25, 0.21, np.abs(bu - cx)) * smoothstep(0.82, 0.78, bv),
    )

    # Central mullion & rose quatrefoil medallion in the arch head
    mullion = np.exp(-((bu - 0.5) / 0.022) ** 2) * smoothstep(0.38, 0.44, bv) * (1.0 - smoothstep(0.79, 0.82, bv))
    med_d = np.hypot(bu - 0.5, bv - 0.30)
    medallion_ring = np.exp(-((med_d - 0.075) / 0.015) ** 2)
    medallion_hole = 1.0 - smoothstep(0.04, 0.065, med_d)

    h = (
        0.74
        - recess_outer * 0.28
        - recess_inner * 0.22
        + mullion * 0.28
        + medallion_ring * 0.26
        - medallion_hole * 0.18
        + pier * 0.24
        + dado * 0.18
        + cornice * 0.18
        + stringcourse
    )
    h = np.clip(h, 0.0, 1.0)

    # Directional raking cathedral light + deep crevice AO from relief height
    ao = 0.52 + 0.48 * h
    grad_y = np.roll(h, -2, axis=0) - np.roll(h, 2, axis=0)
    raking = np.clip(1.0 - grad_y * 1.15, 0.72, 1.24)
    shaded = base * ao[:, :, None] * raking[:, :, None]
    # Subtle warm gold-dust highlight along the cornice and stringcourse
    gold_trim = np.clip(stringcourse * 2.2, 0.0, 0.38)[:, :, None]
    shaded = shaded * (1.0 - gold_trim) + np.array([208.0, 170.0, 88.0]) * gold_trim

    return ImageEnhance.Contrast(to_rgb(shaded)).enhance(1.08), height_to_normal(h, strength=8.5)


def bake_wings(size: int) -> tuple[Image.Image, Image.Image]:
    """Hall of Ma'at monumental carved Egyptian/Gothic winged bas-relief on warm cream travertine."""
    trav_img, _ = bake_travertine(size)
    base = np.asarray(trav_img, dtype=np.float64)
    u, v = grid(size)

    # Symmetric coordinates centered at (0.5, 0.54)
    ax = np.abs(u - 0.5)
    y = v - 0.54
    h = np.full((size, size), 0.46, dtype=np.float64)
    gold_mask = np.zeros((size, size), dtype=np.float64)

    # Recessed architectural wall frame border
    border = 1.0 - smoothstep(0.03, 0.055, np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v)))
    frame_groove = np.exp(-((np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v)) - 0.065) / 0.008) ** 2)
    h += border * 0.22 - frame_groove * 0.16
    gold_mask = np.maximum(gold_mask, np.exp(-((np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v)) - 0.055) / 0.0035) ** 2) * 0.75)

    # Central solar disk & scarab-chevron hub
    r_center = np.hypot(ax, y + 0.05)
    disk = 1.0 - smoothstep(0.048, 0.062, r_center)
    disk_ring = np.exp(-((r_center - 0.068) / 0.009) ** 2)
    h += disk * 0.28 + disk_ring * 0.20
    gold_mask = np.maximum(gold_mask, disk_ring * 0.85 + disk * 0.35)

    # 3 sweeping tiers of carved stylized feathers fanning outward on both sides
    for tier, (y_off, span_x, droop, f_count, lift) in enumerate([
        (-0.10, 0.44, 0.14, 15, 0.30),
        (-0.02, 0.40, 0.22, 13, 0.24),
        (0.07, 0.33, 0.29, 10, 0.18),
    ]):
        # Sweeping wing arch profile
        t = np.clip((ax - 0.055) / span_x, 0.0, 1.0)
        in_span = (ax > 0.055) & (ax < 0.055 + span_x)
        curve_top = y_off - 0.07 * np.sin(t * math.pi * 0.85) + droop * (t ** 1.7)
        band_thick = (0.115 - 0.03 * tier) * (1.0 - 0.45 * (t ** 1.4))
        local_y = (y - curve_top) / np.maximum(band_thick, 1e-4)
        in_band = in_span & (local_y >= 0.0) & (local_y <= 1.0)

        # Individual sculpted overlapping feathers
        feather_phase = (t * f_count + local_y * 0.35) % 1.0
        feather_rib = np.sin(feather_phase * math.pi)
        feather_tip = smoothstep(0.0, 0.18, local_y) * (1.0 - smoothstep(0.76, 1.0, local_y))
        feather_h = np.where(in_band, lift * (0.45 + 0.55 * feather_rib) * feather_tip, 0.0)
        h = np.maximum(h, 0.46 + feather_h)

        # Fine gold leaf fillet along upper wing leading edge & quill highlights
        edge_gold = np.where(in_span, np.exp(-((y - curve_top) / 0.005) ** 2), 0.0)
        gold_mask = np.maximum(gold_mask, edge_gold * (0.78 if tier == 0 else 0.45))

    h = np.clip(h, 0.0, 1.0)
    # Raking sculptural light so wings read clearly even from across the Hall of Ma'at
    grad_y = np.roll(h, -2, axis=0) - np.roll(h, 2, axis=0)
    grad_x = np.roll(h, -2, axis=1) - np.roll(h, 2, axis=1)
    relief_shade = np.clip(0.88 - grad_y * 2.2 - grad_x * 0.7, 0.62, 1.28)
    ao = 0.76 + 0.24 * smoothstep(0.35, 0.78, h)

    shaded = base * relief_shade[:, :, None] * ao[:, :, None]
    gold_col = np.array([216.0, 176.0, 86.0])
    gm = np.clip(gold_mask, 0.0, 0.85)[:, :, None]
    shaded = shaded * (1.0 - gm) + gold_col * gm

    return ImageEnhance.Contrast(to_rgb(shaded)).enhance(1.06), height_to_normal(h, strength=9.0)


def bake_lightmap(size: int) -> Image.Image:
    u, v = grid(size)
    edge = np.minimum(np.minimum(u, v), np.minimum(1.0 - u, 1.0 - v))
    ao = smoothstep(0.0, 0.24, edge)
    shaft = np.exp(-((u - 0.30) ** 2) / 0.022) * (0.35 + 0.65 * (1.0 - v))
    shaft2 = np.exp(-((u - 0.70) ** 2) / 0.024) * (0.25 + 0.55 * (1.0 - v))
    val = np.clip(0.28 + ao * 0.48 + shaft * 0.32 + shaft2 * 0.22, 0.0, 1.0) * 255.0
    return to_rgb(np.dstack([val, val * 0.95, val * 0.84]))


def bake_inscription(text: str, style: str) -> Image.Image:
    """High-craft engraved gold-serif cathedral entablature lintel."""
    w, h = 2048, 320
    if style == "cream":
        stone_base, _ = bake_travertine(512)
        bg = ImageEnhance.Brightness(stone_base.resize((w, h), Image.Resampling.BICUBIC)).enhance(0.62)
        border_outer = (196, 158, 76)
        border_inner = (118, 92, 46)
        shadow_col = (44, 32, 16)
        gold_hi = (252, 224, 146)
        gold_mid = (218, 174, 78)
    else:
        u, v = grid(512)
        n = tile_fbm(u, v, 8, 4, 44)
        slate = 18.0 + n * 16.0
        bg = to_rgb(np.dstack([slate * 1.02, slate, slate * 0.96])).resize((w, h), Image.Resampling.BICUBIC)
        border_outer = (214, 174, 86)
        border_inner = (112, 88, 42)
        shadow_col = (6, 4, 2)
        gold_hi = (254, 228, 150)
        gold_mid = (224, 182, 88)

    # Subtle vignette toward edges for architectural entablature depth
    arr = np.asarray(bg, dtype=np.float64)
    ys, xs = np.mgrid[0:h, 0:w]
    vx = np.abs(xs / w - 0.5) * 2.0
    vy = np.abs(ys / h - 0.5) * 2.0
    vig = 1.0 - 0.28 * (vx ** 2.4) - 0.22 * (vy ** 2.2)
    img = to_rgb(arr * vig[:, :, None])
    draw = ImageDraw.Draw(img)

    # Architectural stepped border fillets & corner diamonds
    draw.rectangle([10, 10, w - 11, h - 11], outline=border_outer, width=5)
    draw.rectangle([24, 24, w - 25, h - 25], outline=border_inner, width=2)
    for cx in (54, w - 54):
        cy = h // 2
        draw.polygon([(cx, cy - 18), (cx + 18, cy), (cx, cy + 18), (cx - 18, cy)], outline=border_outer, width=3)
        draw.polygon([(cx, cy - 8), (cx + 8, cy), (cx, cy + 8), (cx - 8, cy)], fill=gold_mid)

    # Wide epigraphic letter-spacing
    spaced = " ".join(list(text)) if len(text) <= 26 else text
    font_size = 76 if len(spaced) < 34 else 62 if len(spaced) < 46 else 48
    font = ImageFont.truetype(SERIF_BOLD, font_size)
    bbox = draw.textbbox((0, 0), spaced, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    while tw > w - 220 and font_size > 34:
        font_size -= 3
        font = ImageFont.truetype(SERIF_BOLD, font_size)
        bbox = draw.textbbox((0, 0), spaced, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]

    tx = (w - tw) / 2.0
    ty = (h - th) / 2.0 - bbox[1]

    # V-carved incised shadow + top bevel highlight + rich burnished gold fill
    draw.text((tx + 4, ty + 5), spaced, font=font, fill=shadow_col)
    draw.text((tx + 2, ty + 2), spaced, font=font, fill=shadow_col)
    draw.text((tx - 1, ty - 2), spaced, font=font, fill=gold_hi)
    draw.text((tx, ty), spaced, font=font, fill=gold_mid)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    grey, grey_n = bake_limestone(1024, cream=False)
    save(grey, "limestone-grey.png")
    save(grey_n, "limestone-grey-nrm.png")

    cream, cream_n = bake_limestone(1024, cream=True)
    save(cream, "limestone-cream.png")
    save(cream_n, "limestone-cream-nrm.png")

    trav, trav_n = bake_travertine(1024)
    save(trav, "travertine.png")
    save(trav_n, "travertine-nrm.png")

    slate, slate_r, slate_m = bake_slate_gold(1024)
    save(slate, "slate-gold.png")
    save(slate_r, "slate-gold-rough.png")
    save(slate_m, "slate-gold-metal.png")

    save(bake_dome(2048), "dome-geometry.png")

    gold, gold_n = bake_gold(1024)
    save(gold, "gold-brushed.png")
    save(gold_n, "gold-brushed-nrm.png")

    obs, obs_n = bake_obsidian(1024)
    save(obs, "obsidian.png")
    save(obs_n, "obsidian-nrm.png")

    alab, alab_n = bake_alabaster(1024)
    save(alab, "alabaster.png")
    save(alab_n, "alabaster-nrm.png")

    goth, goth_n = bake_gothic_wall(1024)
    save(goth, "gothic-wall.png")
    save(goth_n, "gothic-wall-nrm.png")

    wings, wings_n = bake_wings(1024)
    save(wings, "winged-relief.png")
    save(wings_n, "winged-relief-nrm.png")

    save(bake_lightmap(512), "lightmap-nave.png")

    for slug, text, style in QUOTATIONS:
        save(bake_inscription(text, style), f"inscription-{slug}.png")


if __name__ == "__main__":
    main()
