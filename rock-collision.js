(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideRockCollision = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VARIANT_COUNT = 8;
  const WEDGE = { radius: 1.1, halfHeight: 0.25 };
  const FIELD_PAD = 16;
  const FAR_DENSITY = -1e6;

  function variantParts(variant) {
    const v = ((variant % VARIANT_COUNT) + VARIANT_COUNT) % VARIANT_COUNT;
    const seed = v * 31.7;
    const parts = [
      { kind: 'box', w: 1.6 + (v % 3) * 0.3, h: 0.7, d: 1.2 + (v % 2) * 0.4, x: 0, y: 0, z: 0 },
      { kind: 'box', w: 1.9, h: 0.35, d: 1.4, x: 0.25 * Math.sin(seed), y: 0.55, z: 0.15 * Math.cos(seed) },
      { kind: 'box', w: 0.7, h: 0.25, d: 0.9, x: 0.85, y: 0.15, z: -0.2 }
    ];
    if (v % 2 === 0) parts.push({ kind: 'box', w: 0.3, h: 0.9, d: 0.5, x: -0.6, y: 0.3, z: 0.4 });
    else parts.push({ kind: 'wedge', x: 0.1, y: 0.7, z: -0.3 });
    return parts;
  }

  function variantIndex(rock, count = VARIANT_COUNT) {
    return Math.abs(Math.floor(rock.x * 0.13 + rock.z * 0.17)) % count;
  }

  function normalizeQuat(q) {
    const length = Math.hypot(q.x, q.y, q.z, q.w) || 1;
    return { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length };
  }

  function multiplyQuat(a, b) {
    return {
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
    };
  }

  function axisAngle(x, y, z, angle) {
    const half = angle * 0.5;
    const s = Math.sin(half);
    return { x: x * s, y: y * s, z: z * s, w: Math.cos(half) };
  }

  // Matches THREE.Quaternion.setFromUnitVectors for unit inputs.
  function fromUnitVectors(fx, fy, fz, tx, ty, tz) {
    let r = fx * tx + fy * ty + fz * tz + 1;
    if (r < Number.EPSILON) {
      if (Math.abs(fx) > Math.abs(fz)) return normalizeQuat({ x: -fy, y: fx, z: 0, w: 0 });
      return normalizeQuat({ x: 0, y: -fz, z: fy, w: 0 });
    }
    return normalizeQuat({
      x: fy * tz - fz * ty,
      y: fz * tx - fx * tz,
      z: fx * ty - fy * tx,
      w: r
    });
  }

  function invertQuat(q) {
    return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
  }

  function rotateVec(q, x, y, z) {
    const ix = q.w * x + q.y * z - q.z * y;
    const iy = q.w * y + q.z * x - q.x * z;
    const iz = q.w * z + q.x * y - q.y * x;
    const iw = -q.x * x - q.y * y - q.z * z;
    return {
      x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
      y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
      z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x
    };
  }

  function rockQuaternion(rock) {
    if (typeof rock.normalY === 'number') {
      const align = fromUnitVectors(0, 1, 0, rock.normalX, rock.normalY, rock.normalZ);
      return multiplyQuat(align, axisAngle(0, 1, 0, rock.rotation || 0));
    }
    return axisAngle(0, 1, 0, rock.rotation || 0);
  }

  function boxDensity(px, py, pz, hx, hy, hz) {
    const qx = Math.abs(px) - hx;
    const qy = Math.abs(py) - hy;
    const qz = Math.abs(pz) - hz;
    const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
    const inside = Math.min(Math.max(qx, qy, qz), 0);
    return -(outside + inside);
  }

  function wedgeDensity(px, py, pz, rx, ry, halfHeight) {
    const radial = (Math.hypot(px / rx, py / ry) - 1) * Math.min(rx, ry);
    const axial = Math.abs(pz) - halfHeight;
    const outside = Math.hypot(Math.max(radial, 0), Math.max(axial, 0));
    const inside = Math.min(Math.max(radial, axial), 0);
    return -(outside + inside);
  }

  function partReach(part, rock) {
    const cx = part.x * rock.scaleX;
    const cy = part.y * rock.scaleY;
    const cz = part.z * rock.scaleZ;
    const extent = part.kind === 'wedge'
      ? Math.hypot(WEDGE.radius * rock.scaleX, WEDGE.radius * rock.scaleY, WEDGE.halfHeight * rock.scaleZ)
      : Math.hypot(part.w * 0.5 * rock.scaleX, part.h * 0.5 * rock.scaleY, part.d * 0.5 * rock.scaleZ);
    return Math.hypot(cx, cy, cz) + extent;
  }

  function prepare(rock) {
    const parts = variantParts(variantIndex(rock));
    let reach = 0;
    for (const part of parts) reach = Math.max(reach, partReach(part, rock));
    const bound = reach + FIELD_PAD;
    return {
      x: rock.x,
      y: rock.y,
      z: rock.z,
      scaleX: rock.scaleX,
      scaleY: rock.scaleY,
      scaleZ: rock.scaleZ,
      inverse: invertQuat(rockQuaternion(rock)),
      parts,
      reach,
      boundSq: bound * bound
    };
  }

  function collidable(rock) {
    return rock && !rock.moss;
  }

  function collect(world) {
    const colliders = [];
    if (!world || !world.chunks) return colliders;
    for (const chunk of world.chunks.values()) {
      if (!chunk.active && !chunk.transition) continue;
      for (const rock of chunk.rocks) {
        if (collidable(rock)) colliders.push(prepare(rock));
      }
    }
    return colliders;
  }

  function samplePrepared(collider, x, y, z) {
    const dx = x - collider.x;
    const dy = y - collider.y;
    const dz = z - collider.z;
    const distanceSq = dx * dx + dy * dy + dz * dz;
    if (distanceSq > collider.boundSq) return collider.reach - Math.sqrt(distanceSq);
    const local = rotateVec(collider.inverse, dx, dy, dz);
    let density = FAR_DENSITY;
    for (const part of collider.parts) {
      const px = local.x - part.x * collider.scaleX;
      const py = local.y - part.y * collider.scaleY;
      const pz = local.z - part.z * collider.scaleZ;
      const value = part.kind === 'wedge'
        ? wedgeDensity(px, py, pz, WEDGE.radius * collider.scaleX, WEDGE.radius * collider.scaleY, WEDGE.halfHeight * collider.scaleZ)
        : boxDensity(px, py, pz, part.w * 0.5 * collider.scaleX, part.h * 0.5 * collider.scaleY, part.d * 0.5 * collider.scaleZ);
      if (value > density) density = value;
    }
    return density;
  }

  function sample(colliders, x, y, z) {
    let density = FAR_DENSITY;
    for (let index = 0; index < colliders.length; index++) {
      const value = samplePrepared(colliders[index], x, y, z);
      if (value > density) density = value;
    }
    return density;
  }

  function density(rock, x, y, z) {
    return samplePrepared(prepare(rock), x, y, z);
  }

  return {
    variantCount: VARIANT_COUNT,
    variantParts,
    variantIndex,
    prepare,
    collect,
    sample,
    density,
    collidable
  };
});
