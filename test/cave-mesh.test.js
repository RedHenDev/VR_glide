const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildChunk, buildHorizon } = require('../cave-mesh');
const { config, baseDensity, landmarkArchAt, surfaceHeight } = require('../cave-field');

test('marching cubes produces deterministic bounded chunk geometry', () => {
  const first = buildChunk([0, 0, 0], 96, 12);
  const second = buildChunk([0, 0, 0], 96, 12);
  assert.ok(first.indices.length > 0);
  assert.deepEqual(first, second);
  for (const coordinate of first.positions) assert.ok(coordinate >= -0.001 && coordinate <= 96.001);
  for (const index of first.indices) assert.ok(index < first.positions.length / 3);
});

test('local edits change the affected chunk geometry', () => {
  const original = buildChunk([0, 0, 0], 96, 12);
  const edited = buildChunk([0, 0, 0], 96, 12, [{ mode: 'fill', x: 30, y: 30, z: 30, radius: 25 }]);
  assert.notDeepEqual(original.positions, edited.positions);
});

test('neighboring chunks share boundary vertices', () => {
  const first = buildChunk([0, 0, 0], 96, 12);
  const second = buildChunk([96, 0, 0], 96, 12);
  const boundary = (mesh, edge) => {
    const points = new Set();
    for (let index = 0; index < mesh.positions.length; index += 3) {
      if (Math.abs(mesh.positions[index] - edge) < 0.001) {
        points.add(`${mesh.positions[index + 1].toFixed(3)},${mesh.positions[index + 2].toFixed(3)}`);
      }
    }
    return [...points].sort();
  };
  assert.ok(boundary(first, 96).length > 0);
  assert.deepEqual(boundary(first, 96), boundary(second, 0));
});

test('distant chunks retain local-coordinate precision', () => {
  const x = 12000000;
  const z = -9000000;
  const y = Math.floor(surfaceHeight(x, z) / 96) * 96;
  const chunk = buildChunk([x, y, z], 96, 12);
  assert.ok(chunk.positions.length > 0);
  for (const coordinate of chunk.positions) assert.ok(coordinate >= -0.001 && coordinate <= 96.001);
});

test('rocks belong to one chunk and avoid steep or unsupported ground', () => {
  const origin = [96, 0, -96];
  const chunk = buildChunk(origin, 96, 12);
  assert.ok(chunk.rocks.length > 0);
  for (const rock of chunk.rocks) {
    assert.ok(rock.x >= 96 && rock.x < 192 && rock.z >= -96 && rock.z < 0);
    assert.ok(rock.ground >= 0 && rock.ground < 96);
    assert.ok(rock.y < rock.ground && baseDensity(rock.x, rock.ground - 1, rock.z) > 0);
    const radius = Math.max(3, Math.min(rock.scaleX, rock.scaleZ) * 0.5);
    const slopeX = (surfaceHeight(rock.x + radius, rock.z) - surfaceHeight(rock.x - radius, rock.z)) / (2 * radius);
    const slopeZ = (surfaceHeight(rock.x, rock.z + radius) - surfaceHeight(rock.x, rock.z - radius)) / (2 * radius);
    assert.ok(Math.hypot(slopeX, slopeZ) <= config.rockMaxSlope);
  }
});

test('rock placements do not duplicate across adjacent chunks', () => {
  const first = buildChunk([96, 0, -96], 96, 12);
  const second = buildChunk([192, 0, -96], 96, 12);
  const key = (rock) => `${rock.x},${rock.z}`;
  const firstPositions = new Set(first.rocks.map(key));
  assert.ok(first.rocks.length > 0);
  assert.ok(second.rocks.every((rock) => !firstPositions.has(key(rock))));
  assert.equal(Object.prototype.hasOwnProperty.call(first, 'waterfalls'), false);
});

test('distant terrain is deterministic and leaves the nearby surface to detailed chunks', () => {
  const first = buildHorizon([0, 0, 0], 96);
  const second = buildHorizon([0, 0, 0], 96);
  assert.deepEqual(first, second);
  assert.ok(first.indices.length > 0);
  assert.deepEqual(first.origin, [-768, 0, -768]);
  assert.ok(first.positions.length / 3 < 20000);
});

test('distant arches follow the same configured shape as detailed terrain', () => {
  const original = config.archChance;
  try {
    config.archChance = 1;
    const withArches = buildHorizon([0, 0, 0], 96);
    const arch = landmarkArchAt(0);
    const angle = 0.7;
    const bend = config.archTwist * (0.17 * Math.sin(angle * 3 + arch.phase) + 0.06 * Math.sin(angle * 7 - arch.phase));
    const weave = config.archTwist * 16 * Math.sin(angle * 2 + arch.phase);
    assert.ok(baseDensity(arch.x + Math.cos(angle) * arch.radiusX * (1 + bend), arch.y + Math.sin(angle) * arch.radiusY * (1 + bend), arch.z + weave) > 0);
    config.archChance = 0;
    const withoutArches = buildHorizon([0, 0, 0], 96);
    assert.ok(withArches.positions.length > withoutArches.positions.length);
  } finally {
    config.archChance = original;
  }
});