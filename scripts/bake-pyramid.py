#!/usr/bin/env python3
"""Bake polished cathedral-pyramid textures and inscription plates."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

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
    x = ix.astype(np.int64)
    y = iy.astype(np.int64)
    value = (x * 374761393 + y * 668265263 + int(seed) * 1274126177) & 0xFFFFFFFF
    value = ((value ^ (value >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((value ^ (value >> 16)).astype(np.float64)) / 4294967295.0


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
    broad = fbm(u * 5.0, v * 5.0, 6, 11 if cream else 3)
    grain = fbm(u * 36.0, v * 36.0, 5, 29)
    crack = np.abs(fbm(u * 11.0, v * 11.0, 5, 71) - 0.5)
    pit = fbm(u * 48.0, v * 22.0, 4, 91)
    stain = fbm(u * 2.4, v * 3.1, 4, 53)
    cols, rows = 5, 8
    bu = (u * cols) % 1.0
    bv = (v * rows) % 1.0
    mortar = ((bu < 0.035) | (bu > 0.965) | (bv < 0.03) | (bv > 0.97)).astype(np.float64)
    block = hash2(np.floor(u * cols).astype(np.int32), np.floor(v * rows).astype(np.int32), 17)
    edge = np.minimum(np.minimum(bu, 1 - bu), np.minimum(bv, 1 - bv))
    ao = np.clip(edge * 8.0, 0, 1)
    weather = np.clip(0.28 + broad * 0.62 + stain * 0.28, 0, 1)
    chip = np.clip(fbm(u * 22, v * 22, 4, 63) - 0.58, 0, 1)
    if cream:
        r = 198 + weather * 36 + grain * 20 + (block - 0.5) * 22 - mortar * 38 - crack * 24 - chip * 18
        g = 180 + weather * 32 + grain * 16 + (block - 0.5) * 18 - mortar * 34 - crack * 20 - chip * 16
        b = 146 + weather * 26 + grain * 10 + (block - 0.5) * 12 - mortar * 28 - crack * 16 - chip * 12
    else:
        r = 96 + weather * 64 + grain * 22 + (block - 0.5) * 26 - mortar * 34 - crack * 28 - chip * 20
        g = 94 + weather * 60 + grain * 20 + (block - 0.5) * 22 - mortar * 32 - crack * 26 - chip * 18
        b = 86 + weather * 54 + grain * 14 + (block - 0.5) * 16 - mortar * 28 - crack * 20 - chip * 14
    shade = (0.7 + ao * 0.3) * (1.0 - pit * 0.14)
    img = to_image(np.dstack([r * shade, g * shade, b * shade]))
    return ImageEnhance.Contrast(img).enhance(1.14)


def bake_travertine(size: int) -> Image.Image:
    u, v = grid(size)
    band = 0.5 + 0.5 * np.sin((v * 22.0 + fbm(u * 3.0, v * 3.0, 4, 5) * 2.2) * math.pi)
    pore = fbm(u * 42.0, v * 26.0, 5, 17)
    vein = np.abs(np.sin((u * 8.0 + v * 1.6 + fbm(u * 4, v * 4, 4, 8)) * math.pi))
    cavity = np.clip(fbm(u * 18, v * 14, 4, 23) - 0.62, 0, 1)
    r = 228 + band * 14 - pore * 20 - vein * 12 - cavity * 28
    g = 212 + band * 12 - pore * 18 - vein * 10 - cavity * 24
    b = 180 + band * 8 - pore * 14 - vein * 8 - cavity * 18
    return ImageEnhance.Contrast(to_image(np.dstack([r, g, b])).filter(ImageFilter.SMOOTH)).enhance(1.06)


def bake_slate(size: int) -> Image.Image:
    u, v = grid(size)
    n = fbm(u * 12, v * 12, 5, 44)
    val = 8 + n * 18
    img = to_image(np.dstack([val, val, val + 3]))
    draw = ImageDraw.Draw(img, "RGBA")
    gold = (214, 174, 86, 240)
    gold_dim = (156, 122, 56, 190)
    step = size // 8
    for i in range(9):
        p = i * step
        draw.line([(p, 0), (p, size)], fill=gold if i % 2 == 0 else gold_dim, width=4 if i % 2 == 0 else 2)
        draw.line([(0, p), (size, p)], fill=gold if i % 2 == 0 else gold_dim, width=4 if i % 2 == 0 else 2)
    for i in range(8):
        for j in range(8):
            cx = int((i + 0.5) * step)
            cy = int((j + 0.5) * step)
            r = step * 0.3
            draw.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], outline=gold)
            draw.polygon(
                [(cx, cy - r * 0.55), (cx + r * 0.55, cy), (cx, cy + r * 0.55), (cx - r * 0.55, cy)],
                outline=gold_dim,
            )
            if (i + j) % 2 == 0:
                draw.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=gold)
    return img


def bake_dome(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), (7, 7, 9))
    draw = ImageDraw.Draw(img, "RGBA")
    cx = cy = size / 2
    gold = (220, 180, 88, 240)
    dim = (158, 124, 58, 180)
    for ring in range(1, 12):
        r = size * 0.042 * ring
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=gold if ring % 2 == 0 else dim, width=2)
    for i in range(36):
        a = i * math.pi / 18
        draw.line(
            [(cx, cy), (cx + math.cos(a) * size * 0.49, cy + math.sin(a) * size * 0.49)],
            fill=dim,
            width=1,
        )
    for i in range(16):
        a = i * math.pi / 8
        x = cx + math.cos(a) * size * 0.3
        y = cy + math.sin(a) * size * 0.3
        draw.regular_polygon((x, y, size * 0.028), 6, rotation=a, outline=gold)
        draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill=gold)
    draw.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], outline=gold, width=3)
    draw.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(90, 190, 230, 180))
    return img


def bake_gold(size: int) -> Image.Image:
    u, v = grid(size)
    brush = 0.5 + 0.5 * np.sin(u * size * 0.55 + fbm(u * 10, v * 2.2, 4, 2) * 5)
    n = fbm(u * 16, v * 16, 4, 6)
    scratch = np.clip(fbm(u * 40, v * 6, 3, 14) - 0.7, 0, 1)
    r = 168 + brush * 52 + n * 16 + scratch * 20
    g = 128 + brush * 42 + n * 12 + scratch * 14
    b = 54 + brush * 22 + n * 8 + scratch * 8
    return to_image(np.dstack([r, g, b]))


def bake_obsidian(size: int) -> Image.Image:
    u, v = grid(size)
    n = fbm(u * 10, v * 10, 5, 13)
    spec = np.maximum(0.0, fbm(u * 24, v * 24, 4, 21) - 0.68) * 110
    vein = np.clip(1.0 - np.abs(fbm(u * 7, v * 7, 4, 31) - 0.5) * 8, 0, 1) * 18
    val = 6 + n * 12 + spec + vein
    return to_image(np.dstack([val, val, val + 4]))


def bake_alabaster(size: int) -> Image.Image:
    u, v = grid(size)
    cloud = fbm(u * 6, v * 6, 6, 33)
    vein = np.abs(np.sin((u * 3.6 + cloud * 2.8) * math.pi))
    glow = fbm(u * 2.2, v * 2.2, 3, 41)
    r = 234 + cloud * 14 - vein * 16 + glow * 8
    g = 222 + cloud * 12 - vein * 14 + glow * 6
    b = 198 + cloud * 10 - vein * 10 + glow * 4
    return to_image(np.dstack([r, g, b])).filter(ImageFilter.SMOOTH)


def pointed_arch(draw: ImageDraw.ImageDraw, ax: float, ay: float, width: float, height: float, fill, width_px: int) -> None:
    hw = width / 2
    pts = [
        (ax - hw, ay),
        (ax - hw, ay - height * 0.52),
        (ax, ay - height),
        (ax + hw, ay - height * 0.52),
        (ax + hw, ay),
    ]
    draw.line(pts, fill=fill, width=width_px)


def bake_gothic_wall(size: int) -> Image.Image:
    base = bake_limestone(size, cream=False).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    cols, rows = 3, 2
    cw, ch = size // cols, size // rows
    for row in range(rows):
        for col in range(cols):
            x0, y0 = col * cw, row * ch
            draw.rectangle([x0 + 8, y0 + 8, x0 + cw - 10, y0 + ch - 10], outline=(62, 58, 50, 120), width=4)
            ax = x0 + cw * 0.5
            ay = y0 + ch * 0.78
            pointed_arch(draw, ax, ay, cw * 0.46, ch * 0.66, (78, 72, 62, 170), 5)
            pointed_arch(draw, ax, ay - 4, cw * 0.34, ch * 0.52, (96, 88, 74, 130), 3)
            draw.ellipse([ax - 12, ay - ch * 0.4, ax + 12, ay - ch * 0.4 + 24], outline=(110, 100, 82, 140), width=2)
            draw.rectangle([x0 + cw * 0.18, y0 + ch * 0.78, x0 + cw * 0.28, y0 + ch * 0.92], fill=(70, 66, 58, 70))
            draw.rectangle([x0 + cw * 0.72, y0 + ch * 0.78, x0 + cw * 0.82, y0 + ch * 0.92], fill=(70, 66, 58, 70))
    carved = Image.alpha_composite(base, overlay)
    return ImageEnhance.Contrast(carved.convert("RGB")).enhance(1.05)


def bake_wings(size: int) -> Image.Image:
    base = bake_travertine(size).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    gold = (176, 138, 64, 95)
    shadow = (90, 70, 36, 50)
    for side in (-1, 1):
        cx = size * (0.5 + side * 0.22)
        cy = size * 0.52
        for i in range(9):
            span = 36 + i * 20
            draw.arc(
                [cx - span, cy - span * 0.55, cx + span, cy + span * 0.72],
                200 if side < 0 else -20,
                340 if side < 0 else 160,
                fill=gold,
                width=4,
            )
            draw.arc(
                [cx - span + 3, cy - span * 0.55 + 3, cx + span + 3, cy + span * 0.72 + 3],
                200 if side < 0 else -20,
                340 if side < 0 else 160,
                fill=shadow,
                width=2,
            )
    return Image.alpha_composite(base, overlay).convert("RGB")


def bake_lightmap(size: int) -> Image.Image:
    u, v = grid(size)
    edge = np.minimum(np.minimum(u, v), np.minimum(1 - u, 1 - v))
    ao = np.clip(edge * 4.6, 0, 1)
    shaft = np.exp(-((u - 0.28) ** 2) / 0.018) * (0.35 + 0.65 * (1 - v))
    shaft2 = np.exp(-((u - 0.72) ** 2) / 0.02) * (0.25 + 0.55 * (1 - v))
    val = np.clip(0.24 + ao * 0.52 + shaft * 0.38 + shaft2 * 0.22, 0, 1) * 255
    return to_image(np.dstack([val, val * 0.96, val * 0.86]))


def bake_inscription(text: str) -> Image.Image:
    width, height = 2048, 320
    stone = bake_limestone(512, cream=True).resize((width, height), Image.Resampling.BICUBIC)
    img = ImageEnhance.Brightness(stone).enhance(0.42)
    draw = ImageDraw.Draw(img)
    draw.rectangle([10, 10, width - 11, height - 11], outline=(186, 148, 70), width=5)
    draw.rectangle([22, 22, width - 23, height - 23], outline=(92, 72, 36), width=2)
    font_size = 84 if len(text) < 36 else 62 if len(text) < 48 else 50
    font = ImageFont.truetype(SERIF, font_size)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (width - tw) / 2
    y = (height - th) / 2 - 10
    draw.text((x + 4, y + 5), text, font=font, fill=(28, 18, 8))
    draw.text((x - 1, y - 1), text, font=font, fill=(236, 204, 118))
    draw.text((x, y), text, font=font, fill=(214, 172, 78))
    ornament = ImageFont.truetype(SERIF_REG, 30)
    draw.text((40, height / 2 - 18), "✦", font=ornament, fill=(196, 156, 74))
    draw.text((width - 68, height / 2 - 18), "✦", font=ornament, fill=(196, 156, 74))
    return img


def bake_imp_sprite() -> Image.Image:
    img = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    stone = (126, 120, 110, 255)
    mid = (98, 94, 86, 255)
    dark = (62, 58, 52, 255)
    draw.ellipse([150, 230, 370, 430], fill=stone)
    draw.ellipse([188, 150, 340, 300], fill=stone)
    draw.polygon([(210, 176), (168, 70), (246, 164)], fill=stone)
    draw.polygon([(300, 172), (372, 64), (322, 180)], fill=stone)
    draw.polygon([(218, 168), (190, 104), (242, 164)], fill=mid)
    draw.polygon([(308, 166), (348, 98), (322, 174)], fill=mid)
    draw.ellipse([214, 188, 292, 250], fill=mid)
    draw.ellipse([228, 206, 252, 230], fill=(24, 20, 18, 255))
    draw.ellipse([276, 206, 300, 230], fill=(24, 20, 18, 255))
    draw.polygon([(258, 228), (246, 256), (274, 256)], fill=dark)
    draw.arc([232, 248, 292, 286], 20, 160, fill=dark, width=5)
    draw.ellipse([132, 330, 214, 430], fill=stone)
    draw.ellipse([300, 330, 392, 430], fill=stone)
    draw.polygon([(330, 292), (430, 250), (414, 300), (338, 328)], fill=stone)
    draw.polygon([(168, 300), (118, 268), (142, 318)], fill=stone)
    return img.filter(ImageFilter.SMOOTH)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    save(bake_limestone(2048, cream=False), "limestone-grey.png")
    save(bake_limestone(2048, cream=True), "limestone-cream.png")
    save(bake_travertine(2048), "travertine.png")
    save(bake_slate(2048), "slate-gold.png")
    save(bake_dome(2048), "dome-geometry.png")
    save(bake_gold(1024), "gold-brushed.png")
    save(bake_obsidian(1024), "obsidian.png")
    save(bake_alabaster(2048), "alabaster.png")
    save(bake_gothic_wall(2048), "gothic-wall.png")
    save(bake_wings(2048), "winged-relief.png")
    save(bake_lightmap(1024), "lightmap-nave.png")
    save(bake_imp_sprite(), "lincoln-imp.png")
    for slug, text in QUOTATIONS:
        save(bake_inscription(text), f"inscription-{slug}.png")


if __name__ == "__main__":
    main()
