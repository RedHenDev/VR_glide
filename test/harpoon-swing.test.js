const { test } = require('node:test');
const assert = require('node:assert/strict');
const { attach, step, releaseMomentum, decayRelease, momentumActive, shouldDetachOnCollision, DEFAULTS } = require('../harpoon-swing');

test('attach keeps incoming velocity and sets rope length from the anchor distance', () => {
  const tether = attach({
    px: 0, py: 10, pz: 0,
    ax: 0, ay: 10, az: -40,
    vx: 6, vy: -1, vz: 2
  });
  assert.equal(tether.ropeLength, 40);
  assert.equal(tether.vx, 6);
  assert.equal(tether.vy, -1);
  assert.equal(tether.vz, 2);
});

test('a taut rope removes outward radial speed and keeps the player on the sphere', () => {
  const next = step({
    px: 10, py: 0, pz: 0,
    ax: 0, ay: 0, az: 0,
    vx: 8, vy: 0, vz: 0,
    ropeLength: 10,
    dt: 0.05,
    gravity: 0,
    reelSpeed: 0,
    drag: 0,
    arrivalRadius: 1,
    maxSpeed: 200
  });
  const dist = Math.hypot(next.px, next.py, next.pz);
  assert.ok(dist <= 10.0001);
  assert.ok(next.vx <= 0.0001);
});

test('gravity and sideways speed swing the player under the anchor instead of sliding straight in', () => {
  let state = {
    px: 12, py: 20, pz: 0,
    ax: 0, ay: 20, az: 0,
    vx: 0, vy: 0, vz: 18,
    ropeLength: 12,
    gravity: 18,
    maxFall: 36,
    reelSpeed: 0,
    drag: 0,
    arrivalRadius: 1.5,
    maxSpeed: 200
  };
  let minY = state.py;
  let crossedUnder = false;
  for (let i = 0; i < 40; i += 1) {
    const next = step({ ...state, dt: 0.05 });
    minY = Math.min(minY, next.py);
    if (next.px < -1) crossedUnder = true;
    state = { ...state, ...next };
  }
  assert.ok(minY < 14, `expected a downward arc, minY=${minY}`);
  assert.ok(crossedUnder, 'expected the swing to carry past the anchor');
});

test('reeling shortens the rope so the player still closes on the anchor', () => {
  let state = {
    px: 0, py: 8, pz: 30,
    ax: 0, ay: 8, az: 0,
    vx: 0, vy: 0, vz: 0,
    ropeLength: 30,
    gravity: 18,
    reelSpeed: DEFAULTS.reelSpeed,
    drag: DEFAULTS.drag,
    arrivalRadius: 3.5,
    maxSpeed: DEFAULTS.maxSpeed
  };
  const start = Math.hypot(state.px - state.ax, state.py - state.ay, state.pz - state.az);
  for (let i = 0; i < 20; i += 1) {
    state = { ...state, ...step({ ...state, dt: 0.05 }) };
  }
  const end = Math.hypot(state.px - state.ax, state.py - state.ay, state.pz - state.az);
  assert.ok(state.ropeLength < 30);
  assert.ok(end < start - 8);
});

test('jump release copies swing velocity and then damps leftover horizontal momentum', () => {
  const released = releaseMomentum({ vx: 14, vy: 7, vz: -9 });
  assert.deepEqual(released, { x: 14, y: 7, z: -9 });
  assert.equal(momentumActive(released), true);

  const later = decayRelease({ x: released.x, y: 0, z: released.z }, 0.2, 4.5);
  assert.ok(Math.abs(later.x) < Math.abs(released.x));
  assert.ok(Math.abs(later.z) < Math.abs(released.z));
  assert.equal(later.y, 0);

  const settled = decayRelease({ x: 0.03, y: 0, z: -0.02 }, 0.05, 4.5);
  assert.equal(settled.x, 0);
  assert.equal(settled.z, 0);
  assert.equal(momentumActive(settled), false);
});

test('collision while tethered detaches the harpoon immediately', () => {
  assert.equal(shouldDetachOnCollision({ active: true, collided: true }), true);
  assert.equal(shouldDetachOnCollision({ active: true, flyerHit: true }), true);
  assert.equal(shouldDetachOnCollision({ active: true, collided: false, flyerHit: false }), false);
  assert.equal(shouldDetachOnCollision({ active: false, collided: true }), false);
});

test('gravity-off release can keep vertical leftover momentum', () => {
  const later = decayRelease({ x: 8, y: 6, z: -4 }, 0.2, 4.5, { keepVertical: true });
  assert.ok(Math.abs(later.y) > 0);
  assert.ok(Math.abs(later.y) < 6);
  const walking = decayRelease({ x: 8, y: 6, z: -4 }, 0.2, 4.5);
  assert.equal(walking.y, 0);
});

test('arrival is reported once the swing enters the arrival radius', () => {
  const next = step({
    px: 0, py: 0, pz: 2,
    ax: 0, ay: 0, az: 0,
    vx: 0, vy: 0, vz: 0,
    ropeLength: 2,
    arrivalRadius: 3.5,
    dt: 0.016
  });
  assert.equal(next.arrived, true);
});
