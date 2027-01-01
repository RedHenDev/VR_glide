const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { move, contact } = require('../flight-collision');
const { baseDensity, surfaceHeight, applyConfig, setSeed, config, createField } = require('../cave-field');
const { buildChunk } = require('../cave-mesh');
const biomes = require('../biomes');
const biomeFeatures = require('../biome-formations');
const landscape = require('../landscape-config');

const RADIUS = 1.5;

function applyLiveLandscape() {
  const text = fs.readFileSync(path.join(__dirname, '..', 'landscape.config.txt'), 'utf8');
  landscape.apply(config, text);
  applyConfig(config);
}

function restoreDefaults() {
  applyConfig({
    terrainBroadAmplitude: 24,
    terrainDetailOctaves: 3,
    chunkSize: 96,
    biomePreview: -1
  });
  setSeed(0);
}

function sphereMaxDensity(sample, position, radius) {
  let worst = sample(position.x, position.y, position.z);
  const edge = radius / Math.SQRT2;
  const probes = [
    [radius, 0, 0], [-radius, 0, 0], [0, radius, 0], [0, -radius, 0], [0, 0, radius], [0, 0, -radius],
    [edge, edge, 0], [edge, -edge, 0], [-edge, edge, 0], [-edge, -edge, 0],
    [edge, 0, edge], [edge, 0, -edge], [-edge, 0, edge], [-edge, 0, -edge],
    [0, edge, edge], [0, edge, -edge], [0, -edge, edge], [0, -edge, -edge]
  ];
  for (const [dx, dy, dz] of probes) {
    const value = sample(position.x + dx, position.y + dy, position.z + dz);
    if (value > worst) worst = value;
  }
  return worst;
}

function findFeature(biomeId, seed = 0) {
  setSeed(seed);
  applyConfig({ biomePreview: biomeId });
  for (let gx = -6; gx <= 6; gx++) {
    for (let gz = -6; gz <= 6; gz++) {
      const feature = biomeFeatures.featureAt(biomeId, gx, gz, seed, surfaceHeight);
      if (feature) return feature;
    }
  }
  return null;
}

function flyToward(start, target, sample, speed = 28) {
  let position = { ...start };
  for (let i = 0; i < 180; i++) {
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const dz = target.z - position.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const step = Math.min(speed / 60, dist);
    const result = move(position, { x: dx / dist * step, y: dy / dist * step, z: dz / dist * step }, sample, { radius: RADIUS });
    position = result.position;
    if (dist < 0.35 && i > 12) break;
  }
  return position;
}

test('contact still sees nearby rock when heightfield density looks far away', () => {
  // Camera 1 m above a thin lid, 40 m above the ground plane.
  const sample = (x, y, z) => {
    const ground = -y;
    const lid = (y >= 39 && y <= 40.4) ? 2 - Math.hypot(x, z) : -Infinity;
    return Math.max(ground, lid);
  };
  const flyer = { x: 0, y: 41.4, z: 0 };
  assert.ok(sample(flyer.x, flyer.y, flyer.z) < -12);
  const hit = contact(sample, flyer, RADIUS, 12);
  assert.ok(hit.clearance > 0, `expected overlap, clearance=${hit.clearance}`);
  const dropped = move({ x: 0, y: 48, z: 0 }, { x: 0, y: -12, z: 0 }, sample, { radius: RADIUS });
  assert.ok(dropped.position.y >= 40.4 + RADIUS - 0.05, `tunneled to y=${dropped.position.y}`);
  assert.ok(sphereMaxDensity(sample, dropped.position, RADIUS) <= 0.2);
});

test('flyer sphere stays outside biome landforms after flying into them', () => {
  applyLiveLandscape();
  try {
    for (let biomeId = 1; biomeId <= 9; biomeId++) {
      const feature = findFeature(biomeId, 0);
      assert.ok(feature, `biome ${biomeId} feature`);
      applyConfig({ biomePreview: biomeId });
      const midY = feature.y + 18 * feature.scale;
      const starts = [
        { x: feature.x + 36, y: midY, z: feature.z },
        { x: feature.x, y: midY, z: feature.z + 36 },
        { x: feature.x + 28, y: midY + 6, z: feature.z + 28 },
        { x: feature.x + 8, y: feature.y + 50 * feature.scale, z: feature.z }
      ];
      for (const start of starts) {
        if (baseDensity(start.x, start.y, start.z) > -0.4) continue;
        const end = flyToward(start, { x: feature.x, y: midY, z: feature.z }, baseDensity, 36);
        const overlap = sphereMaxDensity(baseDensity, end, RADIUS);
        assert.ok(overlap <= 0.25, `biome ${biomeId} sphere overlap ${overlap.toFixed(3)} at ${end.x.toFixed(1)},${end.y.toFixed(1)},${end.z.toFixed(1)}`);
        assert.ok(baseDensity(end.x, end.y, end.z) < 0.05, `biome ${biomeId} camera inside rock`);
      }

      let top = feature.y;
      for (let y = feature.y; y < feature.y + 80; y += 0.25) {
        if (biomeFeatures.density(feature, feature.x, y, feature.z) > 0) top = y;
      }
      const above = { x: feature.x, y: top + 8, z: feature.z };
      if (baseDensity(above.x, above.y, above.z) < -0.2) {
        const landed = move(above, { x: 0, y: -14, z: 0 }, baseDensity, { radius: RADIUS });
        const overlap = sphereMaxDensity(baseDensity, landed.position, RADIUS);
        assert.ok(overlap <= 0.25, `biome ${biomeId} dropped through landform top, overlap=${overlap.toFixed(3)} y=${landed.position.y.toFixed(2)} top=${top.toFixed(2)}`);
      }
    }
  } finally {
    restoreDefaults();
    applyConfig({ biomePreview: -1 });
  }
});

test('thin landform density stays continuous above a crest blade', () => {
  applyLiveLandscape();
  try {
    const feature = findFeature(2, 0);
    applyConfig({ biomePreview: 2 });
    let top = feature.y;
    for (let y = feature.y; y < feature.y + 80; y += 0.25) {
      if (biomeFeatures.density(feature, feature.x, y, feature.z) > 0) top = y;
    }
    const justAbove = biomeFeatures.density(feature, feature.x, top + 0.6, feature.z);
    assert.ok(Number.isFinite(justAbove), 'blade density should stay finite above the crest');
    assert.ok(justAbove < 0, 'point above the crest should be outside the blade');
    assert.ok(justAbove > -2, `blade exterior should report a usable distance, got ${justAbove}`);
  } finally {
    restoreDefaults();
  }
});

test('flying beside a lumen terrace riser does not clip the upper step', () => {
  applyLiveLandscape();
  try {
    applyConfig({ biomePreview: 5 });
    const start = { x: 487, y: surfaceHeight(487, 359) + 18, z: 359 };
    let position = { ...start };
    const target = { x: 499, y: surfaceHeight(487, 359) - 8, z: 349 };
    for (let i = 0; i < 24; i++) {
      const dx = target.x - position.x;
      const dy = target.y - position.y;
      const dz = target.z - position.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      const step = Math.min(36 / 60, dist);
      position = move(position, { x: dx / dist * step, y: dy / dist * step, z: dz / dist * step }, baseDensity, { radius: RADIUS }).position;
      const overlap = sphereMaxDensity(baseDensity, position, RADIUS);
      assert.ok(overlap <= 0.25, `terrace fly-by overlap ${overlap.toFixed(3)} at frame ${i}`);
    }
  } finally {
    restoreDefaults();
  }
});

test('lumen terrace step edges keep the flyer sphere out of the riser', () => {
  applyLiveLandscape();
  try {
    applyConfig({ biomePreview: 5 });
    let checked = 0;
    for (let i = 0; i < 40; i++) {
      const x = i * 5;
      const z = 90;
      const here = surfaceHeight(x, z);
      const next = surfaceHeight(x + 4, z);
      if (Math.abs(next - here) < 8) continue;
      const lowX = here < next ? x : x + 4;
      const lowH = Math.min(here, next);
      const start = { x: lowX, y: lowH + RADIUS + 0.35, z };
      if (baseDensity(start.x, start.y, start.z) > -0.2) continue;
      const direction = here < next ? 3.2 : -3.2;
      const end = move(start, { x: direction, y: 0, z: 0 }, baseDensity, { radius: RADIUS }).position;
      const overlap = sphereMaxDensity(baseDensity, end, RADIUS);
      assert.ok(overlap <= 0.35, `terrace overlap ${overlap.toFixed(3)} at i=${i}`);
      checked++;
    }
    assert.ok(checked >= 1, 'expected a terrace riser to test');
  } finally {
    restoreDefaults();
  }
});

test('biome landforms stay solid across a biome border sample', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    const field = createField();
    let found = 0;
    for (let biomeId = 1; biomeId <= 9; biomeId++) {
      for (let gx = -5; gx <= 5; gx++) {
        for (let gz = -5; gz <= 5; gz++) {
          const feature = biomeFeatures.featureAt(biomeId, gx, gz, 0, surfaceHeight);
          if (!feature || biomes.dominantAt(feature.x, feature.z) !== biomeId) continue;
          const midY = feature.y + 16 * feature.scale;
          for (const [dx, dz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8], [14, 14], [-14, 14]]) {
            const x = feature.x + dx;
            const z = feature.z + dz;
            const form = biomeFeatures.density(feature, x, midY, z);
            if (form <= 0.4) continue;
            if (biomes.dominantAt(x, z) === biomeId) continue;
            found++;
            assert.ok(field.sample(x, midY, z) > 0, `formation vanished across border at ${x.toFixed(1)},${z.toFixed(1)}`);
          }
        }
      }
    }
    assert.ok(found >= 1, 'expected at least one landform sample across a biome border');
  } finally {
    restoreDefaults();
  }
});

test('mixed biome borders stay continuous where a third biome meets', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    let previousHeight = surfaceHeight(2396, 1530.1);
    let previousWilds = biomes.weightsAt(2396, 1530.1)[0];
    let maxHeightJump = 0;
    let maxWildsJump = 0;
    for (let x = 2397; x <= 2424; x++) {
      const height = surfaceHeight(x, 1530.1);
      const wilds = biomes.weightsAt(x, 1530.1)[0];
      maxHeightJump = Math.max(maxHeightJump, Math.abs(height - previousHeight));
      maxWildsJump = Math.max(maxWildsJump, Math.abs(wilds - previousWilds));
      previousHeight = height;
      previousWilds = wilds;
    }
    assert.ok(maxHeightJump < 4, `biome corner height jumped ${maxHeightJump.toFixed(2)} m in 1 m`);
    assert.ok(maxWildsJump < 0.08, `Wilds weight jumped ${maxWildsJump.toFixed(3)} in 1 m`);
  } finally {
    restoreDefaults();
  }
});

test('flying into a vertical mixed-biome wall keeps the sphere outside rock', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    const radius = RADIUS;
    const start = { x: 2423.26, y: surfaceHeight(2423.26, 1534.89) + 8, z: 1534.89 };
    assert.ok(baseDensity(start.x, start.y, start.z) < -0.4, 'start should be in open air');
    const ax = -0.9396926207859082;
    const az = -0.3420201433256686;
    for (const speed of [18, 36, 68]) {
      for (const angle of [0, -25, 20]) {
        const rad = angle * Math.PI / 180;
        const dx = ax * Math.cos(rad) - az * Math.sin(rad);
        const dz = az * Math.cos(rad) + ax * Math.sin(rad);
        let position = { ...start };
        for (let i = 0; i < 80; i++) {
          position = move(position, { x: dx * speed / 60, y: 0, z: dz * speed / 60 }, baseDensity, { radius }).position;
          const overlap = sphereMaxDensity(baseDensity, position, radius);
          assert.ok(overlap <= 0.25, `biome wall overlap ${overlap.toFixed(3)} at speed ${speed} angle ${angle} frame ${i}`);
          assert.ok(baseDensity(position.x, position.y, position.z) < 0.05, `camera entered rock at speed ${speed} angle ${angle}`);
        }
      }
    }
  } finally {
    restoreDefaults();
  }
});

function closestOnTriangle(point, a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [point[0] - a[0], point[1] - a[1], point[2] - a[2]];
  const d1 = ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2];
  const d2 = ac[0] * ap[0] + ac[1] * ap[1] + ac[2] * ap[2];
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = [point[0] - b[0], point[1] - b[1], point[2] - b[2]];
  const d3 = ab[0] * bp[0] + ab[1] * bp[1] + ab[2] * bp[2];
  const d4 = ac[0] * bp[0] + ac[1] * bp[1] + ac[2] * bp[2];
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
  }
  const cp = [point[0] - c[0], point[1] - c[1], point[2] - c[2]];
  const d5 = ab[0] * cp[0] + ab[1] * cp[1] + ab[2] * cp[2];
  const d6 = ac[0] * cp[0] + ac[1] * cp[1] + ac[2] * cp[2];
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

const steepMeshCache = new Map();

function steepMeshGap(position) {
  const size = config.chunkSize;
  const cells = config.cellsPerChunk;
  const base = [
    Math.floor(position.x / size) * size,
    Math.floor(position.y / size) * size,
    Math.floor(position.z / size) * size
  ];
  let best = Infinity;
  const point = [position.x, position.y, position.z];
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let oz = -1; oz <= 1; oz++) {
        const origin = [base[0] + ox * size, base[1] + oy * size, base[2] + oz * size];
        const key = origin.join(',');
        if (!steepMeshCache.has(key)) steepMeshCache.set(key, buildChunk(origin, size, cells, [], false, false));
        const mesh = steepMeshCache.get(key);
        for (let i = 0; i < mesh.indices.length; i += 3) {
          const corners = [];
          for (let k = 0; k < 3; k++) {
            const index = mesh.indices[i + k] * 3;
            corners.push([
              origin[0] + mesh.positions[index],
              origin[1] + mesh.positions[index + 1],
              origin[2] + mesh.positions[index + 2]
            ]);
          }
          const [a, b, c] = corners;
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          const nx = uy * vz - uz * vy;
          const ny = uz * vx - ux * vz;
          const nz = ux * vy - uy * vx;
          const length = Math.hypot(nx, ny, nz) || 1;
          if (Math.abs(ny / length) >= 0.55) continue;
          const closest = closestOnTriangle(point, a, b, c);
          const distance = Math.hypot(closest[0] - point[0], closest[1] - point[1], closest[2] - point[2]);
          if (distance < best) best = distance;
        }
      }
    }
  }
  return best;
}

function flyIntoWall(start, direction, sample, frames = 180) {
  let position = { ...start };
  let minGap = Infinity;
  let collided = false;
  for (let i = 0; i < frames; i++) {
    const result = move(position, {
      x: direction.x * 4 / 60,
      y: 0,
      z: direction.z * 4 / 60
    }, sample, { radius: RADIUS });
    position = result.position;
    if (!result.collided) continue;
    collided = true;
    const gap = steepMeshGap(position);
    if (gap < minGap) minGap = gap;
  }
  return { position, minGap, collided };
}

test('slow flight into a steep visible wall keeps the camera about one metre outside', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    const field = createField();
    const sample = (x, y, z) => field.sample(x, y, z);
    const approaches = [
      {
        start: { x: -168, y: surfaceHeight(-168, -186) + 2, z: -186 },
        direction: { x: 0, y: 0, z: -1 }
      },
      {
        start: { x: -209.6, y: 71.38109779587525, z: -216 },
        direction: { x: 1, y: 0, z: 0 }
      }
    ];
    for (const approach of approaches) {
      assert.ok(sample(approach.start.x, approach.start.y, approach.start.z) < -0.4, 'wall approach should start in open air');
      const result = flyIntoWall(approach.start, approach.direction, sample);
      assert.equal(result.collided, true);
      assert.ok(sample(result.position.x, result.position.y, result.position.z) < 0.05, 'camera entered rock');
      assert.ok(result.minGap >= 1, `camera stayed ${result.minGap.toFixed(3)} m from the visible steep wall`);
    }

    let cave = { x: -18, y: -159, z: -786 };
    for (let i = 0; i < 40; i++) {
      cave = move(cave, { x: 0, y: 0, z: 4 / 60 }, sample, { radius: RADIUS }).position;
    }
    assert.ok(cave.z > -785.5, 'cave corridor should stay open');
    assert.ok(sample(cave.x, cave.y, cave.z) < -1);
  } finally {
    restoreDefaults();
  }
});

test('slow flight toward a steep wall does not jolt backward', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    const field = createField();
    const sample = (x, y, z) => field.sample(x, y, z);
    const approaches = [
      {
        start: { x: -168, y: surfaceHeight(-168, -186) + 2, z: -182 },
        direction: { x: 0, z: -1 }
      },
      {
        start: { x: -168, y: surfaceHeight(-168, -186) + 2, z: -182 },
        direction: { x: 0.62, z: -0.78 }
      },
      {
        // Known #72 slide approach. Frame 0 may still recover a real overlap,
        // so the jolt limit applies after that recovery.
        start: { x: -209.6, y: 71.38109779587525, z: -216 },
        direction: { x: 1, z: 0 },
        ignoreFirst: true
      }
    ];
    for (const approach of approaches) {
      let position = { ...approach.start };
      let maxBack = 0;
      let minGap = Infinity;
      let collided = false;
      const length = Math.hypot(approach.direction.x, approach.direction.z) || 1;
      const direction = { x: approach.direction.x / length, z: approach.direction.z / length };
      for (let i = 0; i < 220; i++) {
        const before = { ...position };
        const result = move(position, {
          x: direction.x * 4 / 60,
          y: 0,
          z: direction.z * 4 / 60
        }, sample, { radius: RADIUS });
        position = result.position;
        const along = (position.x - before.x) * direction.x + (position.z - before.z) * direction.z;
        if (!approach.ignoreFirst || i > 0) maxBack = Math.max(maxBack, -along);
        if (!result.collided) continue;
        collided = true;
        const gap = steepMeshGap(position);
        if (gap < minGap) minGap = gap;
      }
      assert.equal(collided, true);
      assert.ok(maxBack < 0.08, `wall approach jolted back ${maxBack.toFixed(3)} m`);
      assert.ok(minGap >= 1, `camera stayed ${minGap.toFixed(3)} m from the visible steep wall`);
      assert.ok(sample(position.x, position.y, position.z) < 0.05, 'camera entered rock');
    }
  } finally {
    restoreDefaults();
  }
});

test('opening wilds spawn still collides with the ground and keeps caves', () => {
  applyLiveLandscape();
  try {
    setSeed(0);
    applyConfig({ biomePreview: -1 });
    assert.equal(biomes.dominantAt(0, 0), 0);
    assert.equal(biomes.cavesAt(0, 0), true);
    const ground = surfaceHeight(0, 0);
    const start = { x: 0, y: ground + 10, z: 0 };
    const end = flyToward(start, { x: 16, y: ground - 6, z: -10 }, baseDensity, 28);
    assert.ok(baseDensity(end.x, end.y, end.z) < 0.05);
    assert.ok(sphereMaxDensity(baseDensity, end, RADIUS) <= 0.3);
    applyConfig({ biomePreview: 1 });
    assert.equal(biomes.cavesAt(40, 20), false);
    applyConfig({ biomePreview: 0 });
    assert.equal(biomes.cavesAt(0, 0), true);
  } finally {
    restoreDefaults();
  }
});
