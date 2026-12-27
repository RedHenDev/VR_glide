const { test } = require('node:test');
const assert = require('node:assert/strict');
const collision = require('../player-collision');

const origin = { x: 0, y: 0, z: 0 };

test('overlapping pilots separate along the contact normal', () => {
  const self = { x: 0, y: 10, z: 0 };
  const other = { x: 1.2, y: 10, z: 0 };
  assert.equal(collision.overlapping(self, other), true);
  const result = collision.separate(self, other);
  assert.equal(result.separated, true);
  assert.ok(result.position.x < self.x);
  assert.ok(collision.distance(result.position, other) >= collision.DEFAULTS.radius * 2);
});

test('player bump force grows with closing speed and stays capped', () => {
  const slow = collision.bumpForce(0);
  const cruise = collision.bumpForce(28);
  const slam = collision.bumpForce(200);
  assert.equal(slow, collision.DEFAULTS.minBump);
  assert.ok(cruise > slow);
  assert.equal(slam, collision.DEFAULTS.maxBump);
  assert.ok(collision.bumpTravel(slow) > 5);
  assert.ok(collision.DEFAULTS.shove >= 2);
});

test('a bump shoves the flyer along the contact normal', () => {
  const shoved = collision.shovePoint({ x: 0, y: 10, z: 0 }, { x: -1, y: 0, z: 0 }, 2.6);
  assert.equal(shoved.x, -2.6);
  assert.equal(shoved.y, 10);
});

test('harpoon knock is half a player-on-player bump', () => {
  const player = collision.bumpForce(12);
  const harpoon = collision.harpoonForce(12);
  assert.equal(harpoon, player * collision.DEFAULTS.harpoonScale);
  assert.equal(collision.DEFAULTS.harpoonScale, 0.5);
});

test('harpoon ray hits a nearby pilot sphere and misses a wide shot', () => {
  const dir = { x: 0, y: 0, z: -1 };
  const hit = collision.raySphere(origin, dir, { x: 0.2, y: 0, z: -20 }, 2.75, 1000);
  assert.ok(hit);
  assert.ok(hit.distance > 16 && hit.distance < 20);
  assert.equal(collision.raySphere(origin, dir, { x: 12, y: 0, z: -20 }, 2.75, 1000), null);
  assert.equal(collision.raySphere(origin, dir, { x: 0, y: 0, z: -4 }, 2.75, 3), null);
});

test('spawn overlap waits until pilots have been apart before bumping', () => {
  assert.equal(collision.shouldBump({
    overlapping: true, wasOverlapping: false, seenApart: false, now: 1000, lastBumpAt: 0
  }), false);
  assert.equal(collision.shouldBump({
    overlapping: true, wasOverlapping: false, seenApart: true, now: 1000, lastBumpAt: 0
  }), true);
  assert.equal(collision.shouldBump({
    overlapping: true, wasOverlapping: true, seenApart: true, now: 1000, lastBumpAt: 0
  }), false);
  assert.equal(collision.shouldBump({
    overlapping: true, wasOverlapping: false, seenApart: true, now: 1100, lastBumpAt: 1000
  }), false);
});

test('closing speed is positive when pilots fly toward each other', () => {
  const away = collision.awayNormal({ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 });
  const closing = collision.closingSpeed({ x: 8, y: 0, z: 0 }, { x: -3, y: 0, z: 0 }, away);
  assert.ok(closing > 10);
  const receding = collision.closingSpeed({ x: -8, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, away);
  assert.equal(receding, 0);
});
