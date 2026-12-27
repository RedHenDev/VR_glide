const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildChunk, buildHorizon } = require('../cave-mesh');
const { config, baseDensity, landmarkArchAt, spireKnotAt, surfaceHeight } = require('../cave-field');
const { strandAt, knotStrandAt, knotStrandRadius } = require('../formation-field');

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

test('cave fallback is deterministic, undecorated and joins detailed neighbors', () => {
  const origin = [0, -96, 0];
  const edits = [{ mode: 'carve', x: 96, y: -50, z: 30, radius: 20 }];
  const boundary = (mesh, axis, edge) => {
    const points = new Set();
    for (let index = 0; index < mesh.positions.length; index += 3) {
      if (Math.abs(mesh.positions[index + axis] - edge) < 0.001) points.add([0, 1, 2].filter((coordinate) => coordinate !== axis).map((coordinate) => mesh.positions[index + coordinate].toFixed(3)).join(','));
    }
    return [...points].sort();
  };
  const boundaryEdges = (mesh, axis, edge) => {
    const edges = new Set();
    const otherAxes = [0, 1, 2].filter((coordinate) => coordinate !== axis);
    const point = (vertex) => otherAxes.map((coordinate) => mesh.positions[vertex * 3 + coordinate].toFixed(3)).join(',');
    for (let index = 0; index < mesh.indices.length; index += 3) {
      for (let side = 0; side < 3; side++) {
        const first = mesh.indices[index + side];
        const second = mesh.indices[index + (side + 1) % 3];
        if (Math.abs(mesh.positions[first * 3 + axis] - edge) < 0.001 && Math.abs(mesh.positions[second * 3 + axis] - edge) < 0.001) edges.add([point(first), point(second)].sort().join('|'));
      }
    }
    return [...edges].sort();
  };
  for (const cells of [27, 28]) {
    const first = buildChunk(origin, 96, cells, edits, false, true);
    assert.deepEqual(first, buildChunk(origin, 96, cells, edits, false, true));
    assert.equal(first.rocks.length, 0);
    assert.equal(first.plants.length, 0);
    for (let axis = 0; axis < 3; axis++) {
      const neighbor = origin.slice();
      neighbor[axis] += 96;
      const second = buildChunk(neighbor, 96, cells, edits, false);
      assert.ok(boundary(first, axis, 96).length > 0);
      assert.deepEqual(boundary(first, axis, 96), boundary(second, axis, 0));
      assert.deepEqual(boundaryEdges(first, axis, 96), boundaryEdges(second, axis, 0));
    }
  }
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

test('distant terrain is deterministic and covers the nearby surface', () => {
  const first = buildHorizon([0, 0, 0], 96);
  const second = buildHorizon([0, 0, 0], 96);
  assert.deepEqual(first, second);
  assert.ok(first.indices.length > 0);
  assert.ok(first.indices.includes((config.horizonChunkRadius * 6) * (config.horizonChunkRadius * 12 + 7) + config.horizonChunkRadius * 6));
  assert.deepEqual(first.origin, [-768, 0, -768]);
  assert.ok(first.positions.length / 3 < 40000);
});

test('distant arches follow the same configured shape as detailed terrain', () => {
  const original = config.archChance;
  try {
    config.archChance = 1;
    const withArches = buildHorizon([0, 0, 0], 96);
    const arch = landmarkArchAt(0);
    const angle = 0.7;
    const point = strandAt(arch, angle, 0, config.archTwist, config.archThicknessScale);
    assert.ok(baseDensity(point.x, point.y, point.z) > 0);
    config.archChance = 0;
    const withoutArches = buildHorizon([0, 0, 0], 96);
    assert.ok(withArches.positions.length > withoutArches.positions.length);
  } finally {
    config.archChance = original;
  }
});

test('distant stone knots match the detailed density field', () => {
  const original = config.spireKnotChance;
  try {
    config.spireKnotChance = 1;
    const knot = spireKnotAt(0, 0);
    const point = knotStrandAt(knot, 0.5, 0);
    assert.ok(baseDensity(point.x, point.y, point.z) > 0);
    const horizon = buildHorizon([0, 0, 0], 96);
    const expectedX = point.x - horizon.origin[0] + knotStrandRadius(knot, 0.5, 0);
    const expectedZ = point.z - horizon.origin[2];
    let found = false;
    for (let index = 0; index < horizon.positions.length; index += 3) {
      if (Math.abs(horizon.positions[index] - expectedX) < 0.01 && Math.abs(horizon.positions[index + 1] - point.y) < 0.01 && Math.abs(horizon.positions[index + 2] - expectedZ) < 0.01) { found = true; break; }
    }
    assert.ok(found);
    config.spireKnotChance = 0;
    assert.ok(baseDensity(point.x, point.y, point.z) < 0);
  } finally {
    config.spireKnotChance = original;
  }
});