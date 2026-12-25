const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSkyPixels } = require('../world-atmosphere');

test('procedural sky is deterministic and contains cloud variation', () => {
  const first = createSkyPixels(64, 32);
  assert.deepEqual(first, createSkyPixels(64, 32));
  assert.equal(first.length, 64 * 32 * 4);
  assert.ok(new Set(first.filter((value, index) => index % 4 === 0)).size > 20);
});

test('procedural sky wraps without a visible horizontal seam', () => {
  const width = 512;
  const height = 256;
  const pixels = createSkyPixels(width, height);
  let largestDifference = 0;
  for (let y = 0; y < height; y++) {
    for (let channel = 0; channel < 3; channel++) {
      largestDifference = Math.max(largestDifference, Math.abs(pixels[y * width * 4 + channel] - pixels[(y * width + width - 1) * 4 + channel]));
    }
  }
  assert.ok(largestDifference <= 2);
});