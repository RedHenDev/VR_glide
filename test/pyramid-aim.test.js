const { test } = require('node:test');
const assert = require('node:assert/strict');
const aim = require('../pyramid-aim');

test('look pick follows the view and forgives a distant miss', () => {
  const eye = { x: 0, y: 0, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  const near = { x: 0.15, y: 0, z: -8, radius: 1.2, live: true };
  const far = { x: 1.6, y: 0.2, z: -48, radius: 1.8, live: true };
  const miss = { x: 8, y: 0, z: -10, radius: 1.2, live: true };
  assert.equal(aim.pick(eye, dir, [near], 80), 0);
  assert.equal(aim.pick(eye, dir, [far], 80), 0);
  assert.equal(aim.pick(eye, dir, [miss], 80), -1);
});

test('look pick prefers the tighter angle and ignores hidden targets', () => {
  const eye = { x: 0, y: 1, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  const targets = [
    { x: 0.8, y: 1, z: -12, radius: 1.4, live: true },
    { x: 0.05, y: 1, z: -14, radius: 1.4, live: true },
    { x: 0, y: 1, z: -10, radius: 1.4, live: false }
  ];
  assert.equal(aim.pick(eye, dir, targets, 80), 1);
});

test('gaze dwell fires only after a steady hold and resets when the look leaves', () => {
  const dwell = aim.createDwell();
  assert.equal(aim.stepDwell(dwell, 'sieve-2', 400, true).fired, false);
  assert.equal(aim.stepDwell(dwell, null, 16, true).progress, 0);
  assert.equal(aim.stepDwell(dwell, 'sieve-2', 400, true).fired, false);
  const done = aim.stepDwell(dwell, 'sieve-2', 520, true);
  assert.equal(done.fired, true);
  assert.equal(aim.stepDwell(dwell, 'sieve-2', 200, true).fired, false);
});

test('click activation ignores a look-drag', () => {
  assert.equal(aim.clickAllowed(2, 3), true);
  assert.equal(aim.clickAllowed(18, 4), false);
});
