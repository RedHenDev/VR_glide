const { test } = require('node:test');
const assert = require('node:assert/strict');
const { weldVertices } = require('../geometry-utils');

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