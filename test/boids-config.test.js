const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULTS, parse } = require('../boids-config');
const { DEFAULTS: BOID_DEFAULTS } = require('../boids');

test('boids.config.txt parses cleanly and matches built-in fallback defaults', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'boids.config.txt'), 'utf8');
  const parsed = parse(text);
  assert.deepEqual(parsed, DEFAULTS);
  assert.equal(DEFAULTS.numberOfBoids, BOID_DEFAULTS.count);
});

test('boid config overrides a valid count and falls back on invalid ones', () => {
  assert.equal(parse('[boids]\nnumberOfBoids = 240\n').numberOfBoids, 240);
  assert.equal(parse('numberOfBoids = 0').numberOfBoids, 0);
  assert.equal(parse('numberOfBoids = nope').numberOfBoids, DEFAULTS.numberOfBoids);
  assert.equal(parse('numberOfBoids = 9000').numberOfBoids, DEFAULTS.numberOfBoids);
  assert.equal(parse('').numberOfBoids, DEFAULTS.numberOfBoids);
});
