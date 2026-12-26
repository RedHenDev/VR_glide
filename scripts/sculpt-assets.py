#!/usr/bin/env python3
"""Sculpt organic Gothic stone statues (Lincoln Imp & Grotesque Corbel) via
analytical Signed Distance Fields + vectorized Surface Nets + Taubin smoothing
+ raymarched SDF Ambient Occlusion, exported as compact binary BufferGeometries."""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "pyramid"


# --- SDF primitives (vectorized over Nx3 arrays) ---

def sd_sphere(p: np.ndarray, c: tuple[float, float, float], r: float) -> np.ndarray:
    d = p - np.array(c, dtype=np.float32)
    return np.sqrt(np.sum(d * d, axis=-1)) - r


def sd_ellipsoid(p: np.ndarray, c: tuple[float, float, float], r: tuple[float, float, float]) -> np.ndarray:
    rv = np.array(r, dtype=np.float32)
    q = (p - np.array(c, dtype=np.float32)) / rv
    k0 = np.sqrt(np.sum(q * q, axis=-1)) + 1e-8
    q2 = q / rv
    k1 = np.sqrt(np.sum(q2 * q2, axis=-1)) + 1e-8
    return k0 * (k0 - 1.0) / k1


def sd_capsule(p: np.ndarray, a: tuple[float, float, float], b: tuple[float, float, float], r1: float, r2: float | None = None) -> np.ndarray:
    av = np.array(a, dtype=np.float32)
    bv = np.array(b, dtype=np.float32)
    pa = p - av
    ba = bv - av
    ba_dot = float(np.dot(ba, ba)) + 1e-8
    h = np.clip(np.sum(pa * ba, axis=-1) / ba_dot, 0.0, 1.0)
    diff = pa - ba[None, :] * h[:, None]
    rad = r1 if r2 is None else (r1 * (1.0 - h) + r2 * h)
    return np.sqrt(np.sum(diff * diff, axis=-1)) - rad


def sd_box(p: np.ndarray, c: tuple[float, float, float], b: tuple[float, float, float], round_r: float = 0.0) -> np.ndarray:
    q = np.abs(p - np.array(c, dtype=np.float32)) - np.array(b, dtype=np.float32)
    outside = np.sqrt(np.sum(np.maximum(q, 0.0) ** 2, axis=-1))
    inside = np.minimum(np.maximum(q[:, 0], np.maximum(q[:, 1], q[:, 2])), 0.0)
    return outside + inside - round_r


def sd_cylinder(p: np.ndarray, c: tuple[float, float, float], r: float, hh: float, round_r: float = 0.0) -> np.ndarray:
    q = p - np.array(c, dtype=np.float32)
    dx = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - r
    dy = np.abs(q[:, 1]) - hh
    outside = np.sqrt(np.maximum(dx, 0.0) ** 2 + np.maximum(dy, 0.0) ** 2)
    inside = np.minimum(np.maximum(dx, dy), 0.0)
    return outside + inside - round_r


def smin(a: np.ndarray, b: np.ndarray, k: float = 0.08) -> np.ndarray:
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def smax(a: np.ndarray, b: np.ndarray, k: float = 0.05) -> np.ndarray:
    return -smin(-a, -b, k)


def sdf_lincoln_imp(p: np.ndarray) -> np.ndarray:
    """Iconic seated cross-legged Lincoln Imp perched on a Gothic foliate corbel."""
    # Moulded Gothic corbel plinth at base (y in [-0.36, 0.02])
    corbel = sd_cylinder(p, (0.0, -0.04, 0.02), 0.56, 0.07, 0.02)
    corbel = smin(corbel, sd_cylinder(p, (0.0, -0.15, 0.0), 0.45, 0.08, 0.03), 0.04)
    corbel = smin(corbel, sd_capsule(p, (0.0, -0.14, -0.02), (0.0, -0.40, -0.08), 0.34, 0.14), 0.05)

    # Seated crouched torso & hunched gothic spine
    d = sd_ellipsoid(p, (0.0, 0.36, -0.04), (0.28, 0.36, 0.25))
    d = smin(d, sd_ellipsoid(p, (0.0, 0.56, -0.12), (0.25, 0.22, 0.22)), 0.12)  # hunched shoulders
    d = smin(d, sd_ellipsoid(p, (0.0, 0.14, 0.02), (0.27, 0.16, 0.24)), 0.10)   # pelvis

    # Iconic crossed legs: left thigh forward + left shin down; right thigh across & ankle over left knee!
    left_thigh = sd_capsule(p, (-0.18, 0.14, 0.02), (-0.24, 0.16, 0.42), 0.13, 0.10)
    left_shin = sd_capsule(p, (-0.24, 0.16, 0.42), (-0.16, 0.02, 0.34), 0.095, 0.07)
    left_foot = sd_ellipsoid(p, (-0.14, 0.03, 0.44), (0.08, 0.05, 0.13))

    right_thigh = sd_capsule(p, (0.18, 0.16, 0.02), (0.30, 0.26, 0.32), 0.13, 0.10)
    right_shin = sd_capsule(p, (0.30, 0.26, 0.32), (-0.14, 0.24, 0.44), 0.095, 0.068)
    right_foot = sd_ellipsoid(p, (-0.24, 0.22, 0.46), (0.09, 0.06, 0.11))

    legs = smin(left_thigh, left_shin, 0.06)
    legs = smin(legs, left_foot, 0.04)
    legs = smin(legs, smin(right_thigh, smin(right_shin, right_foot, 0.04), 0.06), 0.05)
    d = smin(d, legs, 0.08)

    # Arms reaching down to clasp the crossed right knee & ankle
    l_arm = smin(
        sd_capsule(p, (-0.24, 0.56, -0.04), (-0.34, 0.36, 0.14), 0.085, 0.068),
        sd_capsule(p, (-0.34, 0.36, 0.14), (-0.12, 0.27, 0.42), 0.068, 0.060),
        0.04,
    )
    r_arm = smin(
        sd_capsule(p, (0.24, 0.56, -0.04), (0.36, 0.40, 0.16), 0.085, 0.068),
        sd_capsule(p, (0.36, 0.40, 0.16), (0.24, 0.28, 0.36), 0.068, 0.060),
        0.04,
    )
    d = smin(d, smin(l_arm, r_arm, 0.04), 0.06)

    # Neck + expressive mischievous Gothic head (slightly cocked)
    neck = sd_capsule(p, (0.0, 0.66, -0.06), (0.03, 0.84, 0.06), 0.13, 0.11)
    head = sd_ellipsoid(p, (0.03, 0.94, 0.09), (0.23, 0.24, 0.23))
    # Pointed chin & prominent cheekbones
    chin = sd_capsule(p, (0.03, 0.84, 0.16), (0.03, 0.72, 0.29), 0.12, 0.055)
    brow_l = sd_capsule(p, (-0.12, 1.03, 0.23), (0.02, 0.99, 0.29), 0.045, 0.042)
    brow_r = sd_capsule(p, (0.18, 1.03, 0.23), (0.04, 0.99, 0.29), 0.045, 0.042)
    nose = sd_capsule(p, (0.03, 0.98, 0.28), (0.03, 0.88, 0.36), 0.048, 0.034)
    head = smin(head, chin, 0.08)
    head = smin(head, brow_l, 0.04)
    head = smin(head, brow_r, 0.04)
    head = smin(head, nose, 0.035)

    # Deep carved eye sockets & mischievous grinning mouth crease
    eye_l = sd_sphere(p, (-0.065, 0.94, 0.28), 0.068)
    eye_r = sd_sphere(p, (0.125, 0.94, 0.28), 0.068)
    mouth = sd_capsule(p, (-0.08, 0.82, 0.28), (0.14, 0.82, 0.28), 0.032, 0.032)
    head = smax(head, -eye_l, 0.025)
    head = smax(head, -eye_r, 0.025)
    head = smax(head, -mouth, 0.02)
    # Stone eyeballs recessed inside sockets
    head = smin(head, sd_sphere(p, (-0.065, 0.94, 0.255), 0.042), 0.012)
    head = smin(head, sd_sphere(p, (0.125, 0.94, 0.255), 0.042), 0.012)

    # Iconic sweeping pointed bat-like Lincoln Imp ears!
    ear_l = smin(
        sd_capsule(p, (-0.17, 0.96, 0.08), (-0.48, 1.18, -0.02), 0.095, 0.022),
        sd_capsule(p, (-0.17, 0.92, 0.08), (-0.42, 1.07, -0.01), 0.075, 0.025),
        0.04,
    )
    ear_r = smin(
        sd_capsule(p, (0.23, 0.96, 0.08), (0.54, 1.18, -0.02), 0.095, 0.022),
        sd_capsule(p, (0.23, 0.92, 0.08), (0.48, 1.07, -0.01), 0.075, 0.025),
        0.04,
    )
    # Curved Gothic imp horns
    horn_l = smin(
        sd_capsule(p, (-0.09, 1.12, 0.10), (-0.20, 1.34, 0.04), 0.065, 0.036),
        sd_capsule(p, (-0.20, 1.34, 0.04), (-0.14, 1.48, -0.04), 0.036, 0.012),
        0.03,
    )
    horn_r = smin(
        sd_capsule(p, (0.15, 1.12, 0.10), (0.26, 1.34, 0.04), 0.065, 0.036),
        sd_capsule(p, (0.26, 1.34, 0.04), (0.20, 1.48, -0.04), 0.036, 0.012),
        0.03,
    )
    head = smin(head, smin(ear_l, ear_r, 0.03), 0.05)
    head = smin(head, smin(horn_l, horn_r, 0.02), 0.04)

    # Curled stone tail wrapping around the right side of the corbel
    tail = smin(
        sd_capsule(p, (0.0, 0.10, -0.22), (0.28, 0.08, -0.24), 0.055, 0.042),
        sd_capsule(p, (0.28, 0.08, -0.24), (0.40, 0.14, 0.04), 0.042, 0.026),
        0.04,
    )
    d = smin(d, neck, 0.07)
    d = smin(d, head, 0.06)
    d = smin(d, tail, 0.04)
    d = smin(d, corbel, 0.04)

    # Subtle weathered stone chisel roughness
    rough = 0.005 * (np.sin(p[:, 0] * 28.0) * np.cos(p[:, 1] * 24.0) * np.sin(p[:, 2] * 26.0))
    return d + rough


def sdf_grotesque(p: np.ndarray) -> np.ndarray:
    """Carved Gothic grotesque stone corbel head for the Conjunction triforium."""
    # Back architectural corbel bracket
    bracket = sd_box(p, (0.0, 0.05, -0.28), (0.34, 0.32, 0.16), 0.04)
    mould = sd_box(p, (0.0, 0.38, -0.08), (0.42, 0.08, 0.34), 0.03)
    d = smin(bracket, mould, 0.05)

    # Expressive gargoyle / grotesque cranium projecting forward
    head = sd_ellipsoid(p, (0.0, 0.04, 0.06), (0.28, 0.30, 0.30))
    jaw = sd_ellipsoid(p, (0.0, -0.20, 0.16), (0.22, 0.14, 0.22))
    brow_l = sd_capsule(p, (-0.18, 0.16, 0.26), (-0.02, 0.11, 0.34), 0.06, 0.055)
    brow_r = sd_capsule(p, (0.18, 0.16, 0.26), (0.02, 0.11, 0.34), 0.06, 0.055)
    snout = sd_capsule(p, (0.0, 0.10, 0.32), (0.0, -0.02, 0.42), 0.075, 0.055)
    head = smin(head, jaw, 0.08)
    head = smin(head, smin(brow_l, brow_r, 0.04), 0.05)
    head = smin(head, snout, 0.05)

    # Deep grimacing open mouth & fierce eye hollows
    mouth = sd_ellipsoid(p, (0.0, -0.14, 0.34), (0.15, 0.075, 0.12))
    eye_l = sd_sphere(p, (-0.11, 0.05, 0.32), 0.075)
    eye_r = sd_sphere(p, (0.11, 0.05, 0.32), 0.075)
    head = smax(head, -mouth, 0.025)
    head = smax(head, -eye_l, 0.025)
    head = smax(head, -eye_r, 0.025)
    head = smin(head, sd_sphere(p, (-0.11, 0.05, 0.29), 0.045), 0.015)
    head = smin(head, sd_sphere(p, (0.11, 0.05, 0.29), 0.045), 0.015)

    # Swept-back stone horns & bat-wing collar
    horn_l = sd_capsule(p, (-0.16, 0.22, 0.06), (-0.38, 0.34, -0.18), 0.075, 0.022)
    horn_r = sd_capsule(p, (0.16, 0.22, 0.06), (0.38, 0.34, -0.18), 0.075, 0.022)
    ear_l = sd_capsule(p, (-0.25, 0.04, 0.04), (-0.46, 0.10, -0.12), 0.07, 0.02)
    ear_r = sd_capsule(p, (0.25, 0.04, 0.04), (0.46, 0.10, -0.12), 0.07, 0.02)
    head = smin(head, smin(horn_l, horn_r, 0.03), 0.05)
    head = smin(head, smin(ear_l, ear_r, 0.03), 0.05)

    d = smin(d, head, 0.06)
    return d


def surface_nets(sdf_fn, bounds: tuple[tuple[float, float], ...], res: tuple[int, int, int]):
    """Vectorized Surface Nets isosurface extraction from a 3D SDF."""
    nx, ny, nz = res
    xs = np.linspace(bounds[0][0], bounds[0][1], nx, dtype=np.float32)
    ys = np.linspace(bounds[1][0], bounds[1][1], ny, dtype=np.float32)
    zs = np.linspace(bounds[2][0], bounds[2][1], nz, dtype=np.float32)
    gx, gy, gz = np.meshgrid(xs, ys, zs, indexing="ij")
    pts = np.stack([gx, gy, gz], axis=-1).reshape(-1, 3)
    vals = sdf_fn(pts).reshape(nx, ny, nz)

    # Identify active cells (8 corners with mixed signs)
    c000 = vals[:-1, :-1, :-1]
    c100 = vals[1:, :-1, :-1]
    c010 = vals[:-1, 1:, :-1]
    c110 = vals[1:, 1:, :-1]
    c001 = vals[:-1, :-1, 1:]
    c101 = vals[1:, :-1, 1:]
    c011 = vals[:-1, 1:, 1:]
    c111 = vals[1:, 1:, 1:]

    corners = np.stack([c000, c100, c010, c110, c001, c101, c011, c111], axis=-1)
    neg = corners < 0.0
    active = np.any(neg, axis=-1) & (~np.all(neg, axis=-1))
    ai, aj, ak = np.nonzero(active)
    num_v = len(ai)

    cell_to_v = np.full((nx - 1, ny - 1, nz - 1), -1, dtype=np.int32)
    cell_to_v[ai, aj, ak] = np.arange(num_v, dtype=np.int32)

    # 12 cube edges: average zero-crossing points per active cell
    edges = [
        (0, 1), (2, 3), (4, 5), (6, 7),
        (0, 2), (1, 3), (4, 6), (5, 7),
        (0, 4), (1, 5), (2, 6), (3, 7),
    ]
    offsets = np.array([
        [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
        [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    ], dtype=np.float32)

    dx = xs[1] - xs[0]
    dy = ys[1] - ys[0]
    dz = zs[1] - zs[0]
    step = np.array([dx, dy, dz], dtype=np.float32)
    origin = np.array([xs[0], ys[0], zs[0]], dtype=np.float32)

    ac = corners[ai, aj, ak]  # (num_v, 8)
    acc = np.zeros((num_v, 3), dtype=np.float32)
    cnt = np.zeros((num_v, 1), dtype=np.float32)
    for e0, e1 in edges:
        v0 = ac[:, e0]
        v1 = ac[:, e1]
        cross = (v0 < 0.0) != (v1 < 0.0)
        t = np.where(cross, v0 / (v0 - v1 + 1e-12), 0.0)[:, None]
        p_local = offsets[e0] * (1.0 - t) + offsets[e1] * t
        acc += np.where(cross[:, None], p_local, 0.0)
        cnt += cross[:, None].astype(np.float32)

    verts = origin + (np.stack([ai, aj, ak], axis=-1).astype(np.float32) + acc / np.maximum(cnt, 1.0)) * step

    # Build quads for every sign-changing interior grid edge along X, Y, Z
    tris = []

    def add_quads(v0, v1, v2, v3, flip):
        valid = (v0 >= 0) & (v1 >= 0) & (v2 >= 0) & (v3 >= 0)
        v0, v1, v2, v3, flip = v0[valid], v1[valid], v2[valid], v3[valid], flip[valid]
        t1 = np.where(flip[:, None], np.stack([v0, v2, v1], axis=-1), np.stack([v0, v1, v2], axis=-1))
        t2 = np.where(flip[:, None], np.stack([v0, v3, v2], axis=-1), np.stack([v0, v2, v3], axis=-1))
        tris.append(t1)
        tris.append(t2)

    # X-edges: (i..i+1, j, k) with j in 1..ny-2, k in 1..nz-2
    ex = (vals[:-1, 1:-1, 1:-1] < 0.0) != (vals[1:, 1:-1, 1:-1] < 0.0)
    ei, ej, ek = np.nonzero(ex)
    ej += 1
    ek += 1
    flip_x = vals[ei, ej, ek] < 0.0
    add_quads(
        cell_to_v[ei, ej - 1, ek - 1],
        cell_to_v[ei, ej, ek - 1],
        cell_to_v[ei, ej, ek],
        cell_to_v[ei, ej - 1, ek],
        flip_x,
    )

    # Y-edges: (i, j..j+1, k)
    ey = (vals[1:-1, :-1, 1:-1] < 0.0) != (vals[1:-1, 1:, 1:-1] < 0.0)
    ei, ej, ek = np.nonzero(ey)
    ei += 1
    ek += 1
    flip_y = vals[ei, ej, ek] < 0.0
    add_quads(
        cell_to_v[ei - 1, ej, ek - 1],
        cell_to_v[ei - 1, ej, ek],
        cell_to_v[ei, ej, ek],
        cell_to_v[ei, ej, ek - 1],
        flip_y,
    )

    # Z-edges: (i, j, k..k+1)
    ez = (vals[1:-1, 1:-1, :-1] < 0.0) != (vals[1:-1, 1:-1, 1:] < 0.0)
    ei, ej, ek = np.nonzero(ez)
    ei += 1
    ej += 1
    flip_z = vals[ei, ej, ek] < 0.0
    add_quads(
        cell_to_v[ei - 1, ej - 1, ek],
        cell_to_v[ei, ej - 1, ek],
        cell_to_v[ei, ej, ek],
        cell_to_v[ei - 1, ej, ek],
        flip_z,
    )

    indices = np.concatenate(tris, axis=0).astype(np.uint32)

    # Taubin smoothing (3 passes) + project gently back onto exact SDF=0 surface
    n_verts = len(verts)
    e_a = np.concatenate([indices[:, 0], indices[:, 1], indices[:, 2]])
    e_b = np.concatenate([indices[:, 1], indices[:, 2], indices[:, 0]])
    deg = np.bincount(e_a, minlength=n_verts).astype(np.float32) + np.bincount(e_b, minlength=n_verts).astype(np.float32)
    deg = np.maximum(deg, 1.0)[:, None]

    for _ in range(3):
        for lam in (0.45, -0.47):
            avg = np.zeros_like(verts)
            np.add.at(avg, e_a, verts[e_b])
            np.add.at(avg, e_b, verts[e_a])
            verts = verts + lam * (avg / deg - verts)

    # Exact analytical SDF gradient normals + 1 Newton projection step onto zero level-set
    eps = 0.008
    ex_v = np.array([eps, 0.0, 0.0], dtype=np.float32)
    ey_v = np.array([0.0, eps, 0.0], dtype=np.float32)
    ez_v = np.array([0.0, 0.0, eps], dtype=np.float32)
    gx_n = sdf_fn(verts + ex_v) - sdf_fn(verts - ex_v)
    gy_n = sdf_fn(verts + ey_v) - sdf_fn(verts - ey_v)
    gz_n = sdf_fn(verts + ez_v) - sdf_fn(verts - ez_v)
    normals = np.stack([gx_n, gy_n, gz_n], axis=-1)
    normals /= np.sqrt(np.sum(normals * normals, axis=-1, keepdims=True)) + 1e-8

    # Project vertices onto exact SDF surface for crisp carved stone edges
    verts = verts - normals * sdf_fn(verts)[:, None] * 0.85

    # Recompute exact normals after projection
    gx_n = sdf_fn(verts + ex_v) - sdf_fn(verts - ex_v)
    gy_n = sdf_fn(verts + ey_v) - sdf_fn(verts - ey_v)
    gz_n = sdf_fn(verts + ez_v) - sdf_fn(verts - ez_v)
    normals = np.stack([gx_n, gy_n, gz_n], axis=-1)
    normals /= np.sqrt(np.sum(normals * normals, axis=-1, keepdims=True)) + 1e-8

    # Ensure triangle winding matches outward SDF normals
    v0 = verts[indices[:, 0]]
    v1 = verts[indices[:, 1]]
    v2 = verts[indices[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    avg_n = normals[indices[:, 0]] + normals[indices[:, 1]] + normals[indices[:, 2]]
    bad = np.sum(fn * avg_n, axis=-1) < 0.0
    indices[bad] = indices[bad][:, [0, 2, 1]]

    # Bake SDF Ambient Occlusion + subtle weathered limestone vertex colors!
    ao = np.ones(n_verts, dtype=np.float32)
    for step_idx, dist in enumerate((0.05, 0.11, 0.20, 0.34)):
        sample_d = sdf_fn(verts + normals * dist)
        occ = np.clip((dist - sample_d) / dist, 0.0, 1.0)
        ao -= occ * (0.24 / (1.0 + step_idx * 0.45))
    # Subtle warm top-light bias + crevice darkening
    ao = np.clip(ao, 0.28, 1.0) * (0.86 + 0.14 * np.clip(normals[:, 1] * 0.5 + 0.5, 0.0, 1.0))
    # Subtle stone speckle
    speckle = 0.94 + 0.12 * np.sin(verts[:, 0] * 37.0 + verts[:, 1] * 29.0) * np.cos(verts[:, 2] * 31.0)
    shade = np.clip(ao * speckle, 0.22, 1.0)
    # Weathered warm-grey Gothic cathedral limestone color
    colors = np.stack([shade * 0.80, shade * 0.77, shade * 0.71], axis=-1).astype(np.float32)

    return verts.astype(np.float32), normals.astype(np.float32), colors, indices


def export_mesh(name: str, verts: np.ndarray, normals: np.ndarray, colors: np.ndarray, indices: np.ndarray) -> None:
    bin_path = OUT / f"{name}.bin"
    meta_path = OUT / f"{name}.json"
    with open(bin_path, "wb") as f:
        f.write(struct.pack("<II", len(verts), len(indices) * 3))
        f.write(verts.tobytes())
        f.write(normals.tobytes())
        f.write(colors.tobytes())
        f.write(indices.astype(np.uint32).tobytes())
    meta = {
        "vertices": int(len(verts)),
        "triangles": int(len(indices)),
        "bytes": bin_path.stat().st_size,
    }
    meta_path.write_text(json.dumps(meta, indent=2) + "\n")
    print(f"wrote {bin_path.relative_to(ROOT)} ({meta['vertices']} verts, {meta['triangles']} tris, {meta['bytes'] // 1024} KB)", flush=True)


def render_imp_preview(sdf_fn, size: int = 512) -> Image.Image:
    """Raymarch a crisp 2D studio preview of the sculpted Lincoln Imp for lincoln-imp.png."""
    ys, xs = np.mgrid[0:size, 0:size]
    u = (xs / size - 0.5) * 2.0
    v = (0.5 - ys / size) * 2.0
    ro = np.array([0.35, 0.60, 2.55], dtype=np.float32)
    target = np.array([0.02, 0.52, 0.05], dtype=np.float32)
    fwd = target - ro
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, np.array([0.0, 1.0, 0.0], dtype=np.float32))
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)

    rd = (fwd[None, None, :] + right[None, None, :] * (u[:, :, None] * 0.52) + up[None, None, :] * (v[:, :, None] * 0.52)).reshape(-1, 3)
    rd /= np.linalg.norm(rd, axis=-1, keepdims=True)

    t = np.zeros(len(rd), dtype=np.float32)
    hit = np.zeros(len(rd), dtype=bool)
    for _ in range(44):
        p = ro[None, :] + rd * t[:, None]
        d = sdf_fn(p)
        newly = (~hit) & (d < 0.004)
        hit |= newly
        t += np.where(hit, 0.0, np.clip(d, 0.0, 0.35))

    rgba = np.zeros((len(rd), 4), dtype=np.uint8)
    if np.any(hit):
        hp = ro[None, :] + rd[hit] * t[hit, None]
        eps = 0.006
        nx = sdf_fn(hp + np.array([eps, 0, 0], np.float32)) - sdf_fn(hp - np.array([eps, 0, 0], np.float32))
        ny = sdf_fn(hp + np.array([0, eps, 0], np.float32)) - sdf_fn(hp - np.array([0, eps, 0], np.float32))
        nz = sdf_fn(hp + np.array([0, 0, eps], np.float32)) - sdf_fn(hp - np.array([0, 0, eps], np.float32))
        n = np.stack([nx, ny, nz], axis=-1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-8
        l1 = np.array([0.55, 0.72, 0.42], dtype=np.float32)
        l1 /= np.linalg.norm(l1)
        diff = np.clip(np.sum(n * l1[None, :], axis=-1), 0.0, 1.0)
        ao = np.clip(1.0 - np.clip((0.12 - sdf_fn(hp + n * 0.12)) / 0.12, 0.0, 1.0) * 0.7, 0.25, 1.0)
        lit = (0.28 + 0.78 * diff) * ao
        rgba[hit, 0] = np.clip(lit * 188, 0, 255).astype(np.uint8)
        rgba[hit, 1] = np.clip(lit * 180, 0, 255).astype(np.uint8)
        rgba[hit, 2] = np.clip(lit * 164, 0, 255).astype(np.uint8)
        rgba[hit, 3] = 255
    return Image.fromarray(rgba.reshape(size, size, 4), "RGBA")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    v_imp, n_imp, c_imp, i_imp = surface_nets(
        sdf_lincoln_imp,
        bounds=((-0.72, 0.76), (-0.48, 1.60), (-0.44, 0.66)),
        res=(34, 44, 30),
    )
    export_mesh("lincoln-imp", v_imp, n_imp, c_imp, i_imp)

    v_grot, n_grot, c_grot, i_grot = surface_nets(
        sdf_grotesque,
        bounds=((-0.56, 0.56), (-0.46, 0.54), (-0.50, 0.54)),
        res=(26, 26, 26),
    )
    export_mesh("grotesque", v_grot, n_grot, c_grot, i_grot)

    preview = render_imp_preview(sdf_lincoln_imp, 384)
    preview.save(OUT / "lincoln-imp.png", optimize=True)
    print("wrote assets/pyramid/lincoln-imp.png (384, 384)", flush=True)


if __name__ == "__main__":
    main()
