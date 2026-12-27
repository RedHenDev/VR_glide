const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildChunk } = require('../cave-mesh');
const { surfaceHeight, landmarkArchAt, setSeed } = require('../cave-field');

function plantsIn(origin, size = 96, cells = 28) {
  return buildChunk(origin, size, cells).plants;
}

test('streamed chunks grow forest trees and hanging vines', () => {
  setSeed(0);
  const plants = [];
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 3; z++) {
      for (let y = -1; y <= 2; y++) plants.push(...plantsIn([x * 96, y * 96, z * 96]));
    }
  }
  const kinds = { tree: 0, vine: 0 };
  for (const plant of plants) {
    assert.notEqual(plant.kind, 'shrub');
    kinds[plant.kind]++;
  }
  assert.ok(kinds.tree > 5);
  assert.ok(kinds.vine > 3);
});

test('ground plants sit on the terrain and stay inside their chunk', () => {
  let origin = null;
  let plants = [];
  for (let x = -3; x <= 3 && !origin; x++) {
    for (let z = -3; z <= 4 && !origin; z++) {
      const sample = plantsIn([x * 96, 0, z * 96]);
      if (sample.some((plant) => plant.kind === 'tree')) {
        origin = [x * 96, 0, z * 96];
        plants = sample;
      }
    }
  }
  assert.ok(origin);
  for (const plant of plants) {
    assert.ok(plant.x >= origin[0] && plant.x < origin[0] + 96);
    assert.ok(plant.z >= origin[2] && plant.z < origin[2] + 96);
    if (plant.kind === 'vine') {
      assert.ok(plant.y >= origin[1] && plant.y < origin[1] + 96);
      assert.ok(plant.y - surfaceHeight(plant.x, plant.z) > 12);
      assert.ok(plant.height >= 9);
    } else {
      assert.equal(plant.kind, 'tree');
      assert.ok(Math.abs(plant.y - surfaceHeight(plant.x, plant.z)) < 1.2);
      assert.ok(plant.height >= 58);
      assert.ok(plant.width >= plant.height * 0.9);
      assert.ok(plant.variant >= 0 && plant.variant < 6);
    }
  }
});

test('plants are deterministic and do not duplicate across neighboring chunks', () => {
  const first = plantsIn([0, 0, 0]);
  const second = plantsIn([96, 0, 0]);
  assert.deepEqual(first, plantsIn([0, 0, 0]));
  const key = (plant) => `${plant.kind},${plant.x},${plant.y},${plant.z}`;
  const seen = new Set(first.map(key));
  assert.ok(second.every((plant) => !seen.has(key(plant))));
});

test('proxy chunks stay undecorated', () => {
  const proxy = buildChunk([0, 0, 0], 96, 28, [], false, true);
  assert.deepEqual(proxy.plants, []);
});

test('vines hang from landmark arches rather than empty air', () => {
  const arch = landmarkArchAt(0);
  const origin = [
    Math.floor(arch.x / 96) * 96,
    Math.floor((arch.y + arch.radiusY * 0.4) / 96) * 96,
    Math.floor(arch.z / 96) * 96
  ];
  const vines = [];
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      vines.push(...plantsIn([origin[0] + x * 96, origin[1], origin[2] + z * 96]).filter((plant) => plant.kind === 'vine'));
    }
  }
  assert.ok(vines.length > 0);
  assert.ok(vines.every((vine) => vine.y > surfaceHeight(vine.x, vine.z) + 12));
});
