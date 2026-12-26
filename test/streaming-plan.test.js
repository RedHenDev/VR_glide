const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../cave-field');
const { desiredChunks, retained, visible, priority, compareChunks, visibleReady, horizonNeedsRefresh, horizonCoverage } = require('../streaming-plan');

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
  assert.ok(compareChunks({ coordinates: [2, 1, 2] }, { coordinates: [0, 0, -3] }, center, direction, config) < 0);
});

test('startup requires every visible chunk at the current revision', () => {
  const center = [0, 0, 0];
  const chunks = new Map();
  const revisions = new Map();
  for (const [key, item] of desiredChunks(center, config)) {
    if (visible(item.coordinates, center, config)) chunks.set(key, { revision: 0 });
  }
  assert.equal(visibleReady(chunks, revisions, center, config), true);
  revisions.set('2,0,0', 1);
  assert.equal(visibleReady(chunks, revisions, center, config), false);
  chunks.set('2,0,0', { revision: 1 });
  assert.equal(visibleReady(chunks, revisions, center, config), true);
  chunks.delete('-2,-1,-2');
  assert.equal(visibleReady(chunks, revisions, center, config), false);
});

test('reuses the horizon for vertical movement and small horizontal movements', () => {
  assert.equal(horizonNeedsRefresh([0, 0, 0], null), true);
  assert.equal(horizonNeedsRefresh([1, 4, -1], [0, 0, 0]), false);
  assert.equal(horizonNeedsRefresh([2, 0, 0], [0, 0, 0]), true);
  assert.equal(horizonNeedsRefresh([3, 0, 0], [0, 0, 0], 4), false);
  assert.equal(horizonNeedsRefresh([4, 0, 0], [0, 0, 0], 4), true);
});

test('horizon coverage tracks active and fading chunks at the current center', () => {
  const width = (config.retainChunkRadius + 1) * 2 + 1;
  const height = (config.retainVerticalRadius + 1) * 2 + 1;
  const horizontal = config.retainChunkRadius + 1;
  const vertical = config.retainVerticalRadius + 1;
  const pixels = new Uint8Array(width * width * height * 4);
  const chunks = new Map([
    ['10,2,-3', { active: true, opacity: 1 }],
    ['11,2,-3', { active: false, transition: {}, opacity: 0.5 }],
    ['9,2,-3', { active: false, opacity: 1 }],
    ['100,2,-3', { active: true, opacity: 1 }]
  ]);
  horizonCoverage(chunks, [10, 2, -3], config, pixels);
  const pixel = (x, y, z) => pixels[(x + (z + y * width) * width) * 4];
  assert.equal(pixel(horizontal, vertical, horizontal), 255);
  assert.equal(pixel(horizontal + 1, vertical, horizontal), 128);
  assert.equal(pixel(horizontal - 1, vertical, horizontal), 0);
  horizonCoverage(chunks, [11, 2, -3], config, pixels);
  assert.equal(pixel(horizontal - 1, vertical, horizontal), 255);
  assert.equal(pixel(horizontal, vertical, horizontal), 128);
  const proxies = new Map([['11,2,-3', { active: true, opacity: 1 }]]);
  horizonCoverage(chunks, [11, 2, -3], config, pixels, proxies);
  assert.equal(pixel(horizontal, vertical, horizontal), 255);
});