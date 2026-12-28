const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { nearbyOpening, lookFor, LOOKS, FOG, fogCssColor, lampAt, nearbyLamps } = require('../world-lighting');

test('cave skylight targets an open nearby shaft and fades with distance', () => {
  const field = { config: { caveGridSpacing: 360 }, surfaceHeight: () => 20, baseDensity: () => -1 };
  const near = nearbyOpening({ x: 10, z: 0 }, field);
  const far = nearbyOpening({ x: 150, z: 0 }, field);
  assert.equal(near.open, true);
  assert.ok(near.strength > far.strength);
  assert.equal(near.x, 0);
  assert.equal(near.z, 0);
});

test('day and night share one linear fog in the daytime colour', () => {
  assert.equal(FOG.color, LOOKS.day.sky);
  assert.equal(LOOKS.day.fogDensity, undefined);
  assert.equal(LOOKS.night.fogDensity, undefined);
  assert.equal(FOG.near, 220);
  assert.equal(FOG.far, 400);
  assert.equal(fogCssColor(), '#6ec9c4');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, new RegExp(`fog="type: linear; color: ${fogCssColor()}; near: ${FOG.near}; far: ${FOG.far}"`));
});

test('night lighting is dimmer and cooler than day lighting', () => {
  const day = lookFor(false);
  const night = lookFor(true);
  assert.equal(night, LOOKS.night);
  assert.equal(night.sky, 0x000000);
  assert.ok(night.keyIntensity < day.keyIntensity);
  assert.ok(night.hemiIntensity < day.hemiIntensity);
  assert.notEqual(night.keyColor, day.keyColor);
  assert.notEqual(night.fillColor, day.fillColor);
});

test('area lamps stay fixed in the world and skip empty cells', () => {
  const field = { surfaceHeight: () => 18 };
  const first = lampAt(2, -1, field);
  const again = lampAt(2, -1, field);
  assert.deepEqual(first, again);
  const nearby = nearbyLamps({ x: 0, y: 20, z: 0 }, field, 5);
  assert.ok(nearby.length <= 5);
  if (nearby.length > 1) assert.ok(nearby[0].range <= nearby[1].range);
  nearby.forEach((lamp) => {
    assert.ok(Number.isFinite(lamp.x) && Number.isFinite(lamp.z));
    assert.ok(lamp.y > 18);
  });
});
