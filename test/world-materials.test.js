const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRockPixels } = require('../world-materials');

test('procedural stone texture is deterministic and varied', () => {
  const first = createRockPixels(32);
  const second = createRockPixels(32);
  assert.deepEqual(first, second);
  assert.equal(first.length, 32 * 32 * 4);
  assert.ok(new Set(first.filter((value, index) => index % 4 === 0)).size > 20);
  assert.ok(first.filter((value, index) => index % 4 === 3).every((value) => value === 255));
});