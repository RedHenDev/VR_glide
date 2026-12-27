const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nearbyOpening, lookFor, LOOKS } = require('../world-lighting');

test('cave skylight targets an open nearby shaft and fades with distance', () => {
  const field = { config: { caveGridSpacing: 360 }, surfaceHeight: () => 20, baseDensity: () => -1 };
  const near = nearbyOpening({ x: 10, z: 0 }, field);
  const far = nearbyOpening({ x: 150, z: 0 }, field);
  assert.equal(near.open, true);
  assert.ok(near.strength > far.strength);
  assert.equal(near.x, 0);
  assert.equal(near.z, 0);
});

test('night lighting is dimmer and cooler than day lighting', () => {
  const day = lookFor(false);
  const night = lookFor(true);
  assert.equal(night, LOOKS.night);
  assert.ok(night.keyIntensity < day.keyIntensity);
  assert.ok(night.hemiIntensity < day.hemiIntensity);
  assert.notEqual(night.keyColor, day.keyColor);
  assert.notEqual(night.fillColor, day.fillColor);
});