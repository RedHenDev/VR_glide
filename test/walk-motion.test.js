const { test } = require('node:test');
const assert = require('node:assert/strict');
const walk = require('../walk-motion');

function floor() {
  return (_x, y) => -y;
}

function slope(degrees) {
  const grade = Math.tan(degrees * Math.PI / 180);
  return (x, y) => grade * x - y;
}

function bumpy() {
  return (x, y, z) => 0.28 * Math.sin(x * 1.8) * Math.cos(z * 1.4) + 0.16 * Math.sin(x * 4.2) - y;
}

function wall() {
  return (x, y) => Math.max(-y, x);
}

function settle(sample, x, z) {
  return walk.findGround(sample, { x, y: 6, z }, 12, { ...walk.DEFAULTS, radius: 1.5 });
}

test('standing still on gentle ground does not slide', () => {
  const sample = slope(18);
  const start = settle(sample, 0, 0).position;
  let position = { ...start };
  let grounded = true;
  for (let i = 0; i < 180; i++) {
    const result = walk.move({
      start: position,
      wish: { x: 0, z: 0 },
      verticalVelocity: 0,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5,
      standSlopeDeg: 42
    });
    position = result.position;
    grounded = result.grounded;
  }
  assert.equal(grounded, true);
  assert.ok(Math.hypot(position.x - start.x, position.z - start.z) < 0.02);
});

test('standing still on a designated steep slope slides downhill', () => {
  const sample = slope(58);
  const start = settle(sample, 0, 0).position;
  let position = { ...start };
  let grounded = true;
  for (let i = 0; i < 120; i++) {
    const result = walk.move({
      start: position,
      wish: { x: 0, z: 0 },
      verticalVelocity: 0,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5,
      standSlopeDeg: 42
    });
    position = result.position;
    grounded = result.grounded;
  }
  assert.ok(position.x < start.x - 1.5);
});

test('walking over small bumps keeps nearly full ground speed', () => {
  const sample = bumpy();
  let position = settle(sample, 0, 0).position;
  let grounded = true;
  let progress = 0;
  for (let i = 0; i < 120; i++) {
    const before = position.x;
    const result = walk.move({
      start: position,
      wish: { x: 16 / 60, z: 0 },
      verticalVelocity: 0,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5,
      standSlopeDeg: 42
    });
    position = result.position;
    grounded = result.grounded;
    progress += position.x - before;
  }
  assert.ok(progress > 30);
  assert.equal(grounded, true);
});

test('walking still stops at a wall', () => {
  const sample = wall();
  let position = { x: -4, y: 1.5, z: 0 };
  let grounded = true;
  for (let i = 0; i < 90; i++) {
    const result = walk.move({
      start: position,
      wish: { x: 16 / 60, z: 0 },
      verticalVelocity: 0,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5
    });
    position = result.position;
    grounded = result.grounded;
  }
  assert.ok(position.x < -1.4);
  assert.ok(sample(position.x, position.y, position.z) < 0.2);
});

test('walking into a wall does not snap backward', () => {
  const sample = wall();
  let position = { x: -6, y: 1.5, z: 0 };
  let grounded = true;
  let maxBack = 0;
  for (let i = 0; i < 90; i++) {
    const before = position.x;
    const result = walk.move({
      start: position,
      wish: { x: 4 / 60, z: 0 },
      verticalVelocity: 0,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5
    });
    position = result.position;
    grounded = result.grounded;
    maxBack = Math.max(maxBack, before - position.x);
  }
  assert.ok(maxBack < 0.08, `walk snapped back ${maxBack.toFixed(3)} m`);
  assert.ok(position.x <= -2.5, `walker closed to ${position.x.toFixed(3)} m from the wall`);
  assert.equal(grounded, true);
});

test('a jump leaves the ground and can land again', () => {
  const sample = floor();
  let position = { x: 0, y: 1.5, z: 0 };
  let verticalVelocity = 8.5;
  let grounded = false;
  let peak = position.y;
  for (let i = 0; i < 90; i++) {
    if (!grounded) verticalVelocity = Math.max(-36, verticalVelocity - 18 / 60);
    const result = walk.move({
      start: position,
      wish: { x: 0, z: 0 },
      verticalVelocity,
      seconds: 1 / 60,
      grounded,
      sample,
      radius: 1.5
    });
    position = result.position;
    verticalVelocity = result.verticalVelocity;
    grounded = result.grounded;
    peak = Math.max(peak, position.y);
  }
  assert.ok(peak > 3.2);
  assert.equal(grounded, true);
  assert.ok(Math.abs(position.y - 1.5) < 0.08);
});
