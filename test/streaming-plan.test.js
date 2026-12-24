const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../cave-field');
const { desiredChunks, retained, visible, priority } = require('../streaming-plan');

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