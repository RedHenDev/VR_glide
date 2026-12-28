const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULTS,
  createWorld,
  tick,
  syncStream,
  inView,
  avoidTerrain,
  lodForDistance
} = require('../boids');

function floorSample(x, y) {
  return -y;
}

test('flocks stay within the twelve-boid cap and fill toward the target count', () => {
  const world = createWorld({
    seed: 7,
    count: 1000,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 0, y: 70, z: 0 }, null);
  assert.ok(world.boids.length > 200);
  assert.ok(world.boids.length <= 1000);
  for (const flock of world.flocks.values()) {
    assert.ok(flock.members.length <= DEFAULTS.maxFlock);
    assert.ok(flock.members.length >= 1);
  }
});

test('boid scales stay between half and triple size', () => {
  const world = createWorld({
    seed: 11,
    count: 240,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 40, y: 70, z: -20 }, null);
  assert.ok(world.boids.length > 20);
  for (const boid of world.boids) {
    assert.ok(boid.scale >= DEFAULTS.minScale);
    assert.ok(boid.scale <= DEFAULTS.maxScale);
  }
});

test('terrain avoidance pushes a buried boid back into open air', () => {
  const boid = {
    scale: 1,
    radius: 2.4,
    position: { x: 0, y: -1.2, z: 0 },
    velocity: { x: 0, y: -4, z: 0 }
  };
  const hit = avoidTerrain(boid, floorSample, boid.radius);
  assert.equal(hit, true);
  assert.ok(boid.position.y > -1.2);
  assert.ok(boid.velocity.y > -4);
});

test('open-air flight skips extra terrain correction', () => {
  let samples = 0;
  const boid = {
    scale: 1,
    radius: 2.4,
    position: { x: 0, y: 40, z: 0 },
    velocity: { x: 4, y: 0, z: 0 }
  };
  const hit = avoidTerrain(boid, (x, y, z) => {
    samples += 1;
    return floorSample(x, y, z);
  }, boid.radius);
  assert.equal(hit, false);
  assert.equal(samples, 2);
  assert.equal(boid.position.y, 40);
});

test('flocks leave the stream only when they are out of view', () => {
  const world = createWorld({
    seed: 3,
    count: 80,
    streamRadius: 180,
    cellSize: 90,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  const camera = { x: 0, y: 70, z: 0, fx: 0, fy: 0, fz: -1 };
  syncStream(world, { x: 0, y: 70, z: 0 }, camera);
  const start = world.flocks.size;
  assert.ok(start > 0);

  const watched = [...world.flocks.values()].find((flock) => inView(flock.home, camera));
  syncStream(world, { x: 900, y: 70, z: 0 }, camera);
  if (watched) {
    assert.equal(world.flocks.has(watched.key), true);
  }

  const lookAway = { x: 1600, y: 70, z: 0, fx: 1, fy: 0, fz: 0 };
  syncStream(world, { x: 1600, y: 70, z: 0 }, lookAway);
  if (watched) {
    assert.equal(world.flocks.has(watched.key), false);
  }
});

test('new flocks that would appear in view start beyond the fog', () => {
  const world = createWorld({
    seed: 19,
    count: 120,
    streamRadius: 220,
    cellSize: 80,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  const lookAway = { x: 0, y: 40, z: 0, fx: 0, fy: 0, fz: 1 };
  syncStream(world, { x: 0, y: 40, z: 0 }, lookAway);
  const before = world.boids.length;
  const camera = { x: 0, y: 40, z: -400, fx: 0, fy: 0, fz: -1 };
  syncStream(world, { x: 0, y: 40, z: -400 }, camera);
  assert.ok(world.boids.length >= before);
  for (const flock of world.flocks.values()) {
    if (!inView(flock.home, camera)) continue;
    for (const boid of flock.members) {
      assert.equal(inView(boid.position, camera), false);
    }
  }
});

test('a full visible set is not cleared in one stream update', () => {
  const world = createWorld({
    seed: 3,
    count: 80,
    streamRadius: 180,
    cellSize: 90,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  const camera = { x: 0, y: 70, z: 0, fx: 0, fy: 0, fz: -1 };
  syncStream(world, { x: 0, y: 70, z: 0 }, camera);
  const population = world.boids.length;
  assert.ok(population > 0);
  syncStream(world, { x: Number.NaN, y: 70, z: 0 }, camera);
  assert.equal(world.boids.length, population);
});

test('simulation keeps nearby boids out of a solid floor', () => {
  const world = createWorld({
    seed: 5,
    count: 24,
    streamRadius: 160,
    sample: floorSample,
    surfaceHeight: () => 0
  });
  const user = { x: 0, y: 30, z: 0 };
  syncStream(world, user, null);
  for (const boid of world.boids) {
    boid.position.y = 1;
    boid.velocity.y = -8;
  }
  for (let i = 0; i < 12; i += 1) {
    tick(world, 0.016, { user, sample: floorSample, surfaceHeight: () => 0, interest: 0 });
  }
  for (const boid of world.boids) {
    if (lodForDistance(Math.hypot(boid.position.x, boid.position.y - 30, boid.position.z)) === 'far') continue;
    assert.ok(boid.position.y > 0.4, `boid remained buried at y=${boid.position.y}`);
  }
});
