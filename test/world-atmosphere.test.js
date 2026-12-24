const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSkyPixels } = require('../world-atmosphere');

test('procedural sky is deterministic and contains cloud variation', () => {
  const first = createSkyPixels(64, 32);
  assert.deepEqual(first, createSkyPixels(64, 32));
  assert.equal(first.length, 64 * 32 * 4);
  assert.ok(new Set(first.filter((value, index) => index % 4 === 0)).size > 20);
});