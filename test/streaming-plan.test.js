const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../cave-field');
const { desiredChunks, retained, visible, priority, horizonCoverage } = require('../streaming-plan');

test('prefetches beyond the visible area and retains chunks across boundaries', () => {
  const desired = desiredChunks([0, 0, 0], config);
  assert.ok(desired.has(`${config.prefetchChunkRadius},0,0`));
  assert.ok(config.prefetchChunkRadius > config.visibleChunkRadius);
  assert.ok(!visible([config.prefetchChunkRadius, 0, 0], [0, 0, 0], config));
  assert.ok(visible([config.visibleChunkRadius, 0, 0], [0, 0, 0], config));
  assert.ok(retained([-config.prefetchChunkRadius, 0, 0], [1, 0, 0], config));
  assert.ok(!retained([-config.retainChunkRadius, 0, 0], [1, 0, 0], config));
});

test('prioritizes the nearby core and the direction of travel', () => {
  const center = [0, 0, 0];
  const direction = [0, 0, -1];
  assert.ok(priority([0, 0, 1], center, direction, config) < priority([0, 0, -3], center, direction, config));
  assert.ok(priority([0, 0, -3], center, direction, config) < priority([0, 0, 3], center, direction, config));
});

test('horizon coverage tracks active and fading chunks at the current center', () => {
  const width = config.visibleChunkRadius * 2 + 1;
  const height = config.visibleVerticalRadius * 2 + 1;
  const pixels = new Uint8Array(width * width * height * 4);
  const chunks = new Map([
    ['10,2,-3', { active: true }],
    ['11,2,-3', { active: false, transition: {} }],
    ['9,2,-3', { active: false }],
    ['100,2,-3', { active: true }]
  ]);
  horizonCoverage(chunks, [10, 2, -3], config, pixels);
  const pixel = (x, y, z) => pixels[(x + (z + y * width) * width) * 4];
  assert.equal(pixel(2, 1, 2), 255);
  assert.equal(pixel(3, 1, 2), 255);
  assert.equal(pixel(1, 1, 2), 0);
  horizonCoverage(chunks, [11, 2, -3], config, pixels);
  assert.equal(pixel(1, 1, 2), 255);
  assert.equal(pixel(2, 1, 2), 255);
});