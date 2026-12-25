const { test } = require('node:test');
const assert = require('node:assert/strict');
const { weldVertices, computeVertexNormals, computeChunkColors } = require('../geometry-utils');

test('computes normalized area-weighted vertex normals', () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const normals = computeVertexNormals(positions, new Uint32Array([0, 1, 2, 0, 3, 1]));
  assert.ok(Math.abs(normals[1] - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(normals[2] - Math.SQRT1_2) < 1e-6);
  assert.deepEqual(Array.from(normals.slice(6, 9)), [0, 0, 1]);
  assert.deepEqual(Array.from(normals.slice(9, 12)), [0, 1, 0]);
});

test('computes deterministic terrain colors from world position and slope', () => {
  const positions = new Float32Array([0, 0, 0, 0, 0, 0, 0, -30, 0]);
  const normals = new Float32Array([0, 1, 0, 1, 0, 0, 0, 1, 0]);
  const colors = computeChunkColors(positions, normals, [0, 0, 0]);
  assert.ok(colors[0] < colors[3]);
  assert.ok(colors[1] > colors[0]);
  assert.ok(colors[6] < colors[7] && colors[7] < colors[8]);
  assert.deepEqual(colors, computeChunkColors(positions, normals, [0, 0, 0]));
});

test('welds matching vertices while preserving triangle indices', () => {
  const mesh = {
    positions: [[10, 0, 0], [11, 0, 0], [10, 1, 0], [11, 0, 0], [11, 1, 0], [10, 1, 0]],
    cells: [[0, 1, 2], [3, 4, 5]]
  };
  const result = weldVertices(mesh, [10, 0, 0]);
  assert.equal(result.positions.length / 3, 4);
  assert.deepEqual([...result.indices], [0, 1, 2, 1, 3, 2]);
  assert.deepEqual([...result.positions.slice(0, 3)], [0, 0, 0]);
});