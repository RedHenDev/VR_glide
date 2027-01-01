const { test } = require('node:test');
const assert = require('node:assert/strict');
const { move } = require('../flight-collision');
const { baseDensity, surfaceHeight, featureAt } = require('../cave-field');

test('free flight is unchanged and avoids expensive gradients away from terrain', () => {
  let samples = 0;
  const result = move({ x: 0, y: 30, z: 0 }, { x: 1, y: 0, z: -1 }, (x, y) => { samples++; return -y; });
  assert.deepEqual(result.position, { x: 1, y: 30, z: -1 });
  assert.equal(result.collided, false);
  assert.ok(samples < 80);
});

test('slides along the floor without tunnelling through it', () => {
  let samples = 0;
  const result = move({ x: 0, y: 4, z: 0 }, { x: 8, y: -8, z: 0 }, (x, y) => { samples++; return -y; }, { radius: 1 });
  assert.equal(result.collided, true);
  assert.ok(result.position.y >= 1);
  assert.ok(result.position.x > 7.5);
  assert.ok(samples < 2500);
});

test('slides along walls and stops at corners', () => {
  const result = move({ x: 3, y: 3, z: 0 }, { x: -5, y: -5, z: 4 }, (x, y) => Math.max(-x, -y), { radius: 1 });
  assert.equal(result.collided, true);
  assert.ok(result.position.x >= 0.9 && result.position.y >= 0.9);
  assert.ok(result.position.z > 3.5);
});

test('recovers from shallow penetration', () => {
  const result = move({ x: 0, y: 0.6, z: 0 }, { x: 1, y: 0, z: 0 }, (x, y) => -y, { radius: 1 });
  assert.ok(result.position.y >= 1);
  assert.ok(result.position.x > 0.9);
});

test('does not pass through a thin wall between movement samples', () => {
  const result = move({ x: -4.3, y: 0, z: 0 }, { x: 8, y: 0, z: 2 }, (x) => 0.1 - Math.abs(x), { radius: 1 });
  assert.equal(result.collided, true);
  assert.ok(result.position.x <= -1.05);
  assert.ok(result.position.z > 1.5);
});

test('slides against the generated landscape', () => {
  const start = { x: 180, y: surfaceHeight(180, 200) + 8, z: 200 };
  const result = move(start, { x: 0, y: -16, z: -8 }, baseDensity);
  assert.equal(result.collided, true);
  assert.ok(baseDensity(result.position.x, result.position.y, result.position.z) < 0);
  assert.ok(result.position.z < start.z - 1);
});

test('allows passage through an open cave entrance', () => {
  const entrance = featureAt(0);
  const start = { x: entrance.x, y: entrance.y + 20, z: entrance.z };
  const result = move(start, { x: 0, y: -120, z: 0 }, baseDensity);
  assert.ok(result.position.y < entrance.y - 90);
  assert.ok(baseDensity(result.position.x, result.position.y, result.position.z) < 0);
});

test('a wall buffer does not yank the camera backward', () => {
  const sample = (x) => x;
  const radius = 1.5;
  const held = move({ x: -2.4, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, sample, { radius });
  assert.ok(Math.abs(held.position.x + 2.4) < 0.02, `buffer hold moved to ${held.position.x}`);

  for (const direction of [{ x: 1, z: 0 }, { x: 0.7, z: 0.7 }]) {
    let position = { x: -6, y: 0, z: 0 };
    let maxBack = 0;
    for (let i = 0; i < 120; i++) {
      const before = { ...position };
      const result = move(position, { x: direction.x * 4 / 60, y: 0, z: direction.z * 4 / 60 }, sample, { radius });
      position = result.position;
      const along = (position.x - before.x) * direction.x + (position.z - before.z) * direction.z;
      maxBack = Math.max(maxBack, -along);
    }
    assert.ok(maxBack < 0.03, `backward step ${maxBack.toFixed(3)} m toward the wall`);
    assert.ok(position.x <= -2.5, `camera closed to ${position.x.toFixed(3)} m from the wall plane`);
    assert.ok(sample(position.x) < 0, 'camera entered the wall');
  }
});

test('a camera inside the wall buffer can retreat and slide', () => {
  const sample = (x) => x;
  const radius = 1.5;
  const start = { x: -2.4, y: 0, z: 0 };

  const approach = move(start, { x: 0.07, y: 0, z: 0 }, sample, { radius });
  assert.ok(approach.position.x <= start.x + 0.001, `approach entered deeper to ${approach.position.x}`);

  const retreat = move(start, { x: -0.07, y: 0, z: 0 }, sample, { radius });
  assert.ok(retreat.position.x < start.x - 0.06, `retreat stayed at ${retreat.position.x}`);
  assert.ok(sample(retreat.position.x) < 0);

  const tangent = move(start, { x: 0, y: 0, z: 0.07 }, sample, { radius });
  assert.ok(Math.abs(tangent.position.x - start.x) < 0.002, `tangent drifted to x ${tangent.position.x}`);
  assert.ok(tangent.position.z > 0.06, `tangent stayed at z ${tangent.position.z}`);

  let position = { ...start };
  for (let i = 0; i < 8; i++) {
    position = move(position, { x: -0.07, y: 0, z: 0 }, sample, { radius }).position;
  }
  assert.ok(position.x < start.x - 0.5, `repeated retreat only reached ${position.x}`);

  position = { ...start };
  for (let i = 0; i < 8; i++) {
    position = move(position, { x: 0, y: 0, z: 0.07 }, sample, { radius }).position;
  }
  assert.ok(position.z > 0.5, `repeated slide only reached ${position.z}`);
  assert.ok(position.x <= start.x + 0.002, `repeated slide closed to ${position.x}`);
});

test('repeated glancing slides do not creep through the wall buffer', () => {
  const sample = (x) => x;
  let position = { x: -3.349, y: 0, z: 0 };
  for (let i = 0; i < 1000; i++) {
    position = move(position, { x: 0.0019, y: 0, z: 0.065 }, sample, { radius: 1.5 }).position;
  }
  assert.ok(position.x <= -3.34, `glancing slide closed to ${position.x}`);
  assert.ok(position.z > 60, `glancing slide stalled at z ${position.z}`);
  assert.ok(sample(position.x) < -1.5, 'camera entered the wall');
});