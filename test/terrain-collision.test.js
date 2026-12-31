const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { move, contact } = require('../flight-collision');
const { baseDensity, surfaceHeight, applyConfig, setSeed, config, createField } = require('../cave-field');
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
