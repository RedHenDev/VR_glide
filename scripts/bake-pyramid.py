#!/usr/bin/env python3
"""Bake deterministic cathedral-pyramid textures and inscription plates."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "pyramid"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
SERIF_REG = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"

QUOTATIONS = [
    ("01-threshold", "AS ABOVE, SO BELOW"),
    ("02-vestibule", "WHERE MIND AND DESIRE END, IN THAT DARKNESS..."),
    ("03-sieve", "A SPIRIT IS A LOGIC THAT LIVES"),
    ("04-aqueduct", "FEELING IS THE REPETITION OF BEING"),
    ("05-maat", "BY LOVE IT PERCEIVES"),
    ("06-silence", "WITHIN THAT SILENCE YOU ARE FREE"),
    ("07-conjunction", "BEFORE MAN, GOD WAS MAN"),
    ("08-crossing", "WHAT WILL REMAIN IS CONVERSATION"),
    ("09-chimney", "BE AT PEACE, THE LADDER TO THE KINGDOM IS THERE."),
    ("10-apex", "SOME ENCHANTED EVENING I'LL SING YOU A SONG"),
]


def hash2(ix: np.ndarray, iy: np.ndarray, seed: int) -> np.ndarray:
    value = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263) + np.uint32(seed * 1274126177))
    value = (value ^ (value >> np.uint32(13))) * np.uint32(1274126177)
    return ((value ^ (value >> np.uint32(16))).astype(np.float64)) / 4294967295.0


def noise(x: np.ndarray, y: np.ndarray, seed: int) -> np.ndarray:
    ix = np.floor(x).astype(np.int32)
    iy = np.floor(y).astype(np.int32)
    fx = x - ix
    fy = y - iy
    sx = fx * fx * (3 - 2 * fx)
    sy = fy * fy * (3 - 2 * fy)
    n00 = hash2(ix, iy, seed)
    n10 = hash2(ix + 1, iy, seed)
    n01 = hash2(ix, iy + 1, seed)
    n11 = hash2(ix + 1, iy + 1, seed)
    return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy


def fbm(x: np.ndarray, y: np.ndarray, octaves: int, seed: int) -> np.ndarray:
    total = np.zeros_like(x, dtype=np.float64)
    amp = 0.5
    freq = 1.0
    for i in range(octaves):
        total += amp * noise(x * freq, y * freq, seed + i * 19)
        freq *= 2.03
        amp *= 0.5
    return total


def grid(size: int) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:size, 0:size]
    return xs / size, ys / size


def to_image(rgb: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


def save(image: Image.Image, name: str) -> None:
    path = OUT / name
    image.save(path, optimize=True)
    print(f"wrote {path.relative_to(ROOT)} {image.size}", flush=True)


def bake_limestone(size: int, cream: bool) -> Image.Image:
    u, v = grid(size)
    broad = fbm(u * 6.0, v * 6.0, 5, 11 if cream else 3)
    grain = fbm(u * 28.0, v * 28.0, 4, 29)
    crack = np.abs(fbm(u * 9.0, v * 9.0, 4, 71) - 0.5)
    pit = fbm(u * 42.0, v * 18.0, 3, 91)
    mortar = ((np.abs((u * 4.0) % 1.0 - 0.5) > 0.47) | (np.abs((v * 6.0) % 1.0 - 0.5) > 0.46)).astype(np.float64)
    weather = np.clip(0.55 + broad * 0.45, 0, 1)
    if cream:
        r = 214 + weather * 22 + grain * 18 - mortar * 28 - crack * 22
        g = 196 + weather * 24 + grain * 14 - mortar * 26 - crack * 20
        b = 164 + weather * 24 + grain * 8 - mortar * 22 - crack * 16
    else:
        r = 118 + weather * 50 + grain * 16 - mortar * 24 - crack * 26
        g = 116 + weather * 48 + grain * 15 - mortar * 24 - crack * 24
        b = 108 + weather * 46 + grain * 12 - mortar * 22 - crack * 20
    shade = 1.0 - pit * 0.08
    return to_image(np.dstack([r * shade, g * shade, b * shade])).filter(ImageFilter.SMOOTH)


def bake_travertine(size: int) -> Image.Image:
    u, v = grid(size)
    band = 0.5 + 0.5 * np.sin((v * 18.0 + fbm(u * 3.0, v * 3.0, 3, 5) * 1.8) * math.pi)
    pore = fbm(u * 36.0, v * 22.0, 4, 17)
    vein = np.abs(np.sin((u * 7.0 + v * 1.4 + fbm(u * 4, v * 4, 3, 8)) * math.pi))
    r = 226 + band * 16 - pore * 22 - vein * 10
    g = 210 + band * 14 - pore * 20 - vein * 9
    b = 178 + band * 10 - pore * 16 - vein * 7
    return to_image(np.dstack([r, g, b])).filter(ImageFilter.SMOOTH)


def bake_slate(size: int) -> Image.Image:
    u, v = grid(size)
    n = fbm(u * 10, v * 10, 4, 44)
    val = 10 + n * 16
    img = to_image(np.dstack([val, val, val + 2]))
    draw = ImageDraw.Draw(img, "RGBA")
    gold = (196, 158, 74, 230)
    gold_dim = (148, 116, 52, 180)
    step = size // 8
    for i in range(9):
        p = i * step
        draw.line([(p, 0), (p, size)], fill=gold if i % 2 == 0 else gold_dim, width=3 if i % 2 == 0 else 2)
        draw.line([(0, p), (size, p)], fill=gold if i % 2 == 0 else gold_dim, width=3 if i % 2 == 0 else 2)
    for i in range(8):
        for j in range(8):
            cx = int((i + 0.5) * step)
            cy = int((j + 0.5) * step)
            r = step * 0.28
            draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], outline=gold)
            if (i + j) % 2 == 0:
                draw.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=gold)
    return img


def bake_dome(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), (8, 8, 10))
    draw = ImageDraw.Draw(img, "RGBA")
    cx = cy = size / 2
    gold = (206, 168, 78, 235)
    dim = (150, 118, 54, 170)
    for ring in range(1, 9):
        r = size * 0.08 * ring
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=gold if ring % 2 == 0 else dim, width=2)
    for i in range(24):
        a = i * math.pi / 12
        draw.line([(cx, cy), (cx + math.cos(a) * size * 0.48, cy + math.sin(a) * size * 0.48)], fill=dim, width=1)
    for i in range(12):
        a = i * math.pi / 6
        x = cx + math.cos(a) * size * 0.32
        y = cy + math.sin(a) * size * 0.32
        draw.regular_polygon((x, y, size * 0.035), 6, rotation=a, outline=gold)
    draw.ellipse([cx - 18, cy - 18, cx + 18, cy + 18], outline=gold, width=3)
    return img


def bake_gold(size: int) -> Image.Image:
    u, v = grid(size)
    brush = 0.5 + 0.5 * np.sin(u * size * 0.37 + fbm(u * 8, v * 2, 3, 2) * 4)
    n = fbm(u * 12, v * 12, 3, 6)
    r = 176 + brush * 42 + n * 18
    g = 138 + brush * 34 + n * 12
    b = 62 + brush * 18 + n * 8
    return to_image(np.dstack([r, g, b]))


def bake_obsidian(size: int) -> Image.Image:
    u, v = grid(size)
    n = fbm(u * 8, v * 8, 4, 13)
    spec = np.maximum(0.0, fbm(u * 20, v * 20, 3, 21) - 0.72) * 80
    val = 8 + n * 14 + spec
    return to_image(np.dstack([val, val, val + 3]))


def bake_alabaster(size: int) -> Image.Image:
    u, v = grid(size)
    cloud = fbm(u * 5, v * 5, 5, 33)
    vein = np.abs(np.sin((u * 3.2 + cloud * 2.4) * math.pi))
    r = 232 + cloud * 16 - vein * 18
    g = 220 + cloud * 14 - vein * 16
    b = 196 + cloud * 10 - vein * 12
    return to_image(np.dstack([r, g, b])).filter(ImageFilter.SMOOTH)


def bake_gothic_wall(size: int) -> Image.Image:
    base = bake_limestone(size, cream=False).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    cols, rows = 3, 2
    cw, ch = size // cols, size // rows
    for row in range(rows):
        for col in range(cols):
            x0, y0 = col * cw, row * ch
            x1, y1 = x0 + cw - 8, y0 + ch - 8
            draw.rectangle([x0 + 10, y0 + 10, x1, y1], outline=(70, 66, 58, 90), width=3)
            arch_w = cw * 0.42
            arch_h = ch * 0.62
            ax = x0 + cw * 0.5
            ay = y0 + ch * 0.72
            draw.polygon(
                [
                    (ax - arch_w / 2, ay),
                    (ax - arch_w / 2, ay - arch_h * 0.55),
                    (ax, ay - arch_h),
                    (ax + arch_w / 2, ay - arch_h * 0.55),
                    (ax + arch_w / 2, ay),
                ],
                outline=(86, 80, 70, 140),
            )
            draw.ellipse([ax - 10, ay - arch_h * 0.42, ax + 10, ay - arch_h * 0.42 + 20], outline=(92, 86, 74, 120))
    return Image.alpha_composite(base, overlay).convert("RGB")


def bake_wings(size: int) -> Image.Image:
    base = bake_travertine(size).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    gold = (168, 132, 62, 70)
    for side in (-1, 1):
        cx = size * (0.5 + side * 0.22)
        cy = size * 0.52
        for i in range(7):
            span = 40 + i * 18
            draw.arc(
                [cx - span, cy - span * 0.55, cx + span, cy + span * 0.7],
                200 if side < 0 else -20,
                340 if side < 0 else 160,
                fill=gold,
                width=3,
            )
    return Image.alpha_composite(base, overlay).convert("RGB")


def bake_lightmap(size: int) -> Image.Image:
    u, v = grid(size)
    edge = np.minimum(np.minimum(u, v), np.minimum(1 - u, 1 - v))
    ao = np.clip(edge * 4.2, 0, 1)
    shaft = np.exp(-((u - 0.28) ** 2) / 0.02) * (0.35 + 0.65 * (1 - v))
    val = np.clip(0.28 + ao * 0.55 + shaft * 0.35, 0, 1) * 255
    return to_image(np.dstack([val, val * 0.96, val * 0.86]))


def bake_inscription(text: str) -> Image.Image:
    width, height = 2048, 280
    img = Image.new("RGB", (width, height), (28, 24, 18))
    draw = ImageDraw.Draw(img)
    for y in range(height):
        shade = 22 + int(10 * math.sin(y * 0.04))
        draw.line([(0, y), (width, y)], fill=(shade, shade - 2, shade - 6))
    draw.rectangle([8, 8, width - 9, height - 9], outline=(168, 132, 62), width=4)
    draw.rectangle([18, 18, width - 19, height - 19], outline=(92, 72, 36), width=2)
    font_size = 78 if len(text) < 36 else 58 if len(text) < 48 else 48
    font = ImageFont.truetype(SERIF, font_size)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (width - tw) / 2
    y = (height - th) / 2 - 8
    draw.text((x + 3, y + 4), text, font=font, fill=(18, 12, 6))
    draw.text((x - 1, y - 1), text, font=font, fill=(232, 196, 104))
    draw.text((x, y), text, font=font, fill=(214, 172, 78))
    ornament = ImageFont.truetype(SERIF_REG, 28)
    draw.text((36, height / 2 - 16), "✦", font=ornament, fill=(186, 148, 68))
    draw.text((width - 62, height / 2 - 16), "✦", font=ornament, fill=(186, 148, 68))
    return img


def bake_imp_sprite() -> Image.Image:
    img = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    stone = (118, 114, 106, 255)
    dark = (72, 68, 62, 255)
    draw.ellipse([78, 118, 178, 214], fill=stone)
    draw.ellipse([96, 78, 168, 150], fill=stone)
    draw.polygon([(108, 92), (86, 42), (124, 86)], fill=stone)
    draw.polygon([(150, 90), (186, 38), (160, 96)], fill=stone)
    draw.polygon([(112, 88), (98, 58), (122, 86)], fill=dark)
    draw.polygon([(154, 88), (174, 54), (160, 92)], fill=dark)
    draw.ellipse([112, 104, 126, 118], fill=(28, 24, 20, 255))
    draw.ellipse([140, 104, 154, 118], fill=(28, 24, 20, 255))
    draw.polygon([(128, 118), (122, 132), (136, 132)], fill=dark)
    draw.arc([118, 128, 148, 148], 20, 160, fill=dark, width=3)
    draw.ellipse([70, 168, 108, 214], fill=stone)
    draw.ellipse([150, 168, 196, 214], fill=stone)
    draw.polygon([(168, 150), (214, 132), (206, 156), (170, 168)], fill=stone)
    return img.filter(ImageFilter.SMOOTH)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    save(bake_limestone(1024, cream=False), "limestone-grey.png")
    save(bake_limestone(1024, cream=True), "limestone-cream.png")
    save(bake_travertine(1024), "travertine.png")
    save(bake_slate(1024), "slate-gold.png")
    save(bake_dome(1024), "dome-geometry.png")
    save(bake_gold(512), "gold-brushed.png")
    save(bake_obsidian(512), "obsidian.png")
    save(bake_alabaster(1024), "alabaster.png")
    save(bake_gothic_wall(1024), "gothic-wall.png")
    save(bake_wings(1024), "winged-relief.png")
    save(bake_lightmap(512), "lightmap-nave.png")
    save(bake_imp_sprite(), "lincoln-imp.png")
    for slug, text in QUOTATIONS:
        save(bake_inscription(text), f"inscription-{slug}.png")


if __name__ == "__main__":
    main()
