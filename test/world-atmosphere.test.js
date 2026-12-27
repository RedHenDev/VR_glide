const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSkyPixels, createNightSkyPixels, NIGHT_SKY } = require('../world-atmosphere');
const loading = require('../loading-graphic');

test('procedural sky is deterministic and contains cloud variation', () => {
  const first = createSkyPixels(64, 32);
  assert.deepEqual(first, createSkyPixels(64, 32));
  assert.equal(first.length, 64 * 32 * 4);
  assert.ok(new Set(first.filter((value, index) => index % 4 === 0)).size > 20);
});

test('night sky reuses the loading-screen colour and contains stars', () => {
  assert.equal(NIGHT_SKY.background, loading.NIGHT_SKY.background);
  const pixels = createNightSkyPixels(128, 64);
  const again = createNightSkyPixels(128, 64);
  assert.equal(pixels.length, again.length);
  assert.equal(pixels[0], 0x06);
  assert.equal(pixels[1], 0x10);
  assert.equal(pixels[2], 0x1c);
  let same = true;
  let bright = 0;
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] !== again[i]) same = false;
    if (i % 4 === 0 && pixels[i] > 180 && pixels[i + 1] > 180 && pixels[i + 2] > 180) bright++;
  }
  assert.equal(same, true);
  assert.ok(bright > 20);
});

test('night sky wraps without a visible horizontal seam', () => {
  const width = 256;
  const height = 128;
  const pixels = createNightSkyPixels(width, height);
  let largestDifference = 0;
  for (let y = 0; y < height; y++) {
    for (let channel = 0; channel < 3; channel++) {
      largestDifference = Math.max(largestDifference, Math.abs(pixels[y * width * 4 + channel] - pixels[(y * width + width - 1) * 4 + channel]));
    }
  }
  assert.ok(largestDifference <= 8);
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