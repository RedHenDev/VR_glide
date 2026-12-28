const { test } = require('node:test');
const assert = require('node:assert/strict');
const { move } = require('../flight-collision');
const rocks = require('../rock-collision');

function slabRock(overrides = {}) {
  return {
    x: 0, y: 0, z: 0,
    scaleX: 4, scaleY: 4, scaleZ: 4,
    rotation: 0, shade: 1,
    ...overrides
  };
}

test('rock density is positive inside the slab body and negative outside', () => {
  const rock = slabRock();
  assert.ok(rocks.density(rock, 0, 0, 0) > 0);
  assert.ok(rocks.density(rock, 20, 0, 0) < 0);
});

test('yaw rotation turns the rock with the rendered instance', () => {
  const rock = slabRock({ rotation: Math.PI / 2, scaleX: 6, scaleZ: 2 });
  const alongLocalX = rocks.density(rock, 0, 0, -8);
  const alongLocalZ = rocks.density(rock, 8, 0, 0);
  assert.ok(alongLocalX > alongLocalZ);
});

test('cave formations use the same surface-normal orientation as the mesh', () => {
  const rock = slabRock({
    scaleX: 1.2, scaleY: 8, scaleZ: 1.2,
    normalX: 1, normalY: 0, normalZ: 0,
    rotation: 0
  });
  assert.ok(rocks.density(rock, 3, 0, 0) > rocks.density(rock, 0, 3, 0));
});

test('collect includes mossy rocks', () => {
  const world = {
    chunks: new Map([['0,0,0', {
      active: true,
      rocks: [slabRock(), { ...slabRock({ x: 12 }), moss: true }]
    }]])
  };
  assert.equal(rocks.collect(world).length, 2);
});

test('slides along a rock with the terrain collision solver', () => {
  const rock = slabRock({ scaleX: 5, scaleY: 5, scaleZ: 5 });
  const collider = rocks.prepare(rock);
  const sample = (x, y, z) => rocks.sample([collider], x, y, z);
  const start = { x: -12, y: 0, z: 0 };
  const result = move(start, { x: 16, y: 0, z: 6 }, sample, { radius: 1 });
  assert.equal(result.collided, true);
  assert.ok(Number.isFinite(result.position.x) && Number.isFinite(result.position.z));
  assert.ok(sample(result.position.x, result.position.y, result.position.z) < 0);
  assert.ok(result.position.x < 0);
  assert.ok(result.position.z > 2);
});

test('recovers from shallow rock penetration like terrain', () => {
  const rock = slabRock();
  const sample = (x, y, z) => rocks.density(rock, x, y, z);
  const result = move({ x: -4.2, y: 0, z: 0 }, { x: 0.4, y: 0, z: 0 }, sample, { radius: 1 });
  assert.ok(sample(result.position.x, result.position.y, result.position.z) <= 0.05);
  assert.ok(result.position.x < -4);
});

test('combined terrain and rock sampling unions both solids', () => {
  const rock = slabRock({ y: 4 });
  const collider = rocks.prepare(rock);
  const sample = (x, y, z) => Math.max(-y, rocks.sample([collider], x, y, z));
  assert.ok(sample(0, -0.2, 0) > 0);
  assert.ok(sample(0, 4, 0) > 0);
  assert.ok(sample(20, 4, 0) < 0);
});
