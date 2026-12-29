const { test } = require('node:test');
const assert = require('node:assert/strict');
const biomes = require('../biomes');
const { surfaceHeight, setSeed, applyConfig, config } = require('../cave-field');
const { computeChunkColors, computeMossMask } = require('../geometry-utils');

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

test('map colours differ across biomes', () => {
  applyConfig({ biomePreview: 1 });
  const ochre = biomes.mapColor(0, 0, 0.5);
  applyConfig({ biomePreview: 6 });
  const rift = biomes.mapColor(0, 0, 0.5);
  applyConfig({ biomePreview: -1 });
  assert.notDeepEqual(ochre, rift);
  assert.ok(ochre[0] > rift[0]);
});
