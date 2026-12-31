const { test } = require('node:test');
const assert = require('node:assert/strict');
const biomes = require('../biomes');
const { surfaceHeight, setSeed, applyConfig, config, baseDensity } = require('../cave-field');
const biomeFeatures = require('../biome-formations');
const { computeChunkColors, computeMossMask } = require('../geometry-utils');

test('biome weights stay continuous when a third biome enters the blend', () => {
  setSeed(0);
  applyConfig({ biomePreview: -1 });
  let previous = biomes.weightsAt(2396, 1530.1);
  let maxStep = 0;
  for (let x = 2397; x <= 2424; x++) {
    const weights = biomes.weightsAt(x, 1530.1);
    let sum = 0;
    for (let i = 0; i < weights.length; i++) {
      sum += weights[i];
      maxStep = Math.max(maxStep, Math.abs(weights[i] - previous[i]));
    }
    assert.ok(Math.abs(sum - 1) < 1e-6, `weights should sum to 1, got ${sum}`);
    previous = weights;
  }
  assert.ok(maxStep < 0.08, `biome weight jumped ${maxStep.toFixed(3)} across a triple border`);
  applyConfig({ biomePreview: -1 });
});

test('opening spawn stays the wilds biome', () => {
  setSeed(0);
  applyConfig({ biomePreview: -1 });
  assert.equal(biomes.dominantAt(0, 0), 0);
  assert.equal(biomes.dominantAt(80, 40), 0);
  const weights = biomes.weightsAt(0, 0);
  assert.equal(weights[0], 1);
});

test('seeded biome placement is deterministic and mixed beyond spawn', () => {
  setSeed(17);
  applyConfig({ biomePreview: -1 });
  const first = [];
  const seen = new Set();
  for (let z = -2400; z <= 2400; z += 400) {
    for (let x = -2400; x <= 2400; x += 400) {
      const id = biomes.dominantAt(x, z);
      first.push(id);
      seen.add(id);
    }
  }
  setSeed(17);
  const second = [];
  for (let z = -2400; z <= 2400; z += 400) {
    for (let x = -2400; x <= 2400; x += 400) second.push(biomes.dominantAt(x, z));
  }
  assert.deepEqual(first, second);
  assert.ok(seen.size >= 3);
  setSeed(99);
  const other = biomes.dominantAt(1600, -1800);
  setSeed(17);
  assert.equal(typeof other, 'number');
});

test('preview keys force one biome geology and colour', () => {
  setSeed(0);
  applyConfig({ biomePreview: -1 });
  const wild = surfaceHeight(40, 20);
  applyConfig({ biomePreview: 8 });
  assert.equal(biomes.dominantAt(40, 20), 8);
  assert.notEqual(surfaceHeight(40, 20), wild);
  const colors = computeChunkColors(new Float32Array([40, surfaceHeight(40, 20), 20]), new Float32Array([0, 1, 0]), [0, 0, 0]);
  const mask = computeMossMask(new Float32Array([40, surfaceHeight(40, 20), 20]), [0, 0, 0]);
  assert.ok(mask[0] < 0.2);
  assert.ok(colors[1] > colors[0]);
  applyConfig({ biomePreview: -1 });
  assert.equal(surfaceHeight(40, 20), wild);
  assert.equal(config.biomePreview, -1);
});

test('caves remain in wilds, violet fault, and signal mesa only', () => {
  setSeed(0);
  applyConfig({ biomePreview: 0 });
  assert.equal(biomes.cavesAt(0, 0), true);
  assert.ok(baseDensity(0, -100, 0) < 0);
  applyConfig({ biomePreview: 3 });
  assert.equal(biomes.cavesAt(40, 20), true);
  applyConfig({ biomePreview: 8 });
  assert.equal(biomes.cavesAt(40, 20), true);
  applyConfig({ biomePreview: 1 });
  assert.equal(biomes.cavesAt(40, 20), false);
  assert.ok(baseDensity(40, -100, 20) > 0);
  applyConfig({ biomePreview: 5 });
  assert.equal(biomes.cavesAt(40, 20), false);
  applyConfig({ biomePreview: -1 });
});

test('lumen terrace keeps broad flat steps', () => {
  applyConfig({ biomePreview: 5 });
  let flats = 0;
  for (let i = 0; i < 24; i++) {
    const a = surfaceHeight(i * 8, 40);
    const b = surfaceHeight(i * 8 + 6, 40);
    if (Math.abs(a - b) < 1.2) flats++;
  }
  applyConfig({ biomePreview: -1 });
  assert.ok(flats >= 8);
});

test('each new biome places a unique geological feature', () => {
  setSeed(3);
  for (let biomeId = 1; biomeId <= 9; biomeId++) {
    applyConfig({ biomePreview: biomeId });
    let found = null;
    for (let gx = -3; gx <= 3 && !found; gx++) {
      for (let gz = -3; gz <= 3 && !found; gz++) {
        found = biomeFeatures.featureAt(biomeId, gx, gz, 3, surfaceHeight);
      }
    }
    assert.ok(found, `biome ${biomeId} should place a feature`);
    let solid = false;
    for (let dx = -24; dx <= 24 && !solid; dx += 4) {
      for (let dz = -24; dz <= 24 && !solid; dz += 4) {
        for (let dy = 4; dy <= 48 && !solid; dy += 4) {
          if (baseDensity(found.x + dx, found.y + dy, found.z + dz) > 0) solid = true;
        }
      }
    }
    assert.ok(solid, `biome ${biomeId} feature should add stone`);
  }
  applyConfig({ biomePreview: -1 });
});

test('map colours differ across biomes', () => {
  applyConfig({ biomePreview: 1 });
  const ochre = biomes.mapColor(0, 0, 0.5);
  applyConfig({ biomePreview: 6 });
  const rift = biomes.mapColor(0, 0, 0.5);
  applyConfig({ biomePreview: -1 });
  assert.notDeepEqual(ochre, rift);
  assert.ok(ochre[0] > rift[0]);
});
