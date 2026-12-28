const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULTS,
  createWorld,
  tick,
  syncStream,
  presentationTurn,
  avoidTerrain,
  lodForDistance,
  visibilityFade,
  flockDistance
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

test('looking away does not remove flocks around the flyer', () => {
  const world = createWorld({
    seed: 3,
    count: 80,
    streamRadius: 180,
    cellSize: 90,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 0, y: 70, z: 0 });
  const keys = [...world.flocks.keys()];
  assert.ok(keys.length > 0);
  syncStream(world, { x: 0, y: 70, z: 0 }, { x: 0, y: 70, z: 0, fx: 1, fy: 0, fz: 0 });
  for (const key of keys) assert.equal(world.flocks.has(key), true);
});

test('new flocks spawn at their homes instead of beyond the fog', () => {
  const world = createWorld({
    seed: 19,
    count: 120,
    streamRadius: 220,
    cellSize: 80,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 0, y: 40, z: -400 }, { x: 0, y: 40, z: -400, fx: 0, fy: 0, fz: -1 });
  assert.ok(world.boids.length > 0);
  for (const flock of world.flocks.values()) {
    for (const boid of flock.members) {
      const dist = Math.hypot(boid.position.x - flock.home.x, boid.position.z - flock.home.z);
      assert.ok(dist < 40, `boid spawned ${dist} from its flock home`);
    }
  }
});

test('a full budget fills the nearer cells first', () => {
  const world = createWorld({
    seed: 3,
    count: 24,
    streamRadius: 500,
    cellSize: 90,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 0, y: 40, z: 0 });
  assert.ok(world.boids.length > 0);
  assert.ok(world.boids.length <= 24);
  let nearest = Infinity;
  let farthest = 0;
  for (const flock of world.flocks.values()) {
    const dist = Math.hypot(flock.home.x, flock.home.z);
    nearest = Math.min(nearest, dist);
    farthest = Math.max(farthest, dist);
  }
  assert.ok(nearest < 120, `nearest flock stayed out at ${nearest}`);
  assert.ok(farthest < 320, `budget was spent far away at ${farthest}`);
});

test('flocks outside the protected radius leave after a long move', () => {
  const world = createWorld({
    seed: 3,
    count: 80,
    streamRadius: 180,
    cellSize: 90,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  syncStream(world, { x: 0, y: 70, z: 0 });
  const originKeys = new Set(world.flocks.keys());
  assert.ok(originKeys.size > 0);
  syncStream(world, { x: 2500, y: 70, z: 0 });
  for (const key of originKeys) assert.equal(world.flocks.has(key), false);
  let nearest = Infinity;
  for (const flock of world.flocks.values()) {
    nearest = Math.min(nearest, Math.hypot(flock.home.x - 2500, flock.home.z));
  }
  assert.ok(nearest < 160, `new neighbourhood stayed empty, nearest at ${nearest}`);
});

test('an edge-on stack is tipped until its faces meet the camera', () => {
  assert.equal(presentationTurn({ x: 0, y: 1, z: 0 }, { x: 0, y: 4, z: 0 }), null);
  const turn = presentationTurn({ x: 0, y: 1, z: 0 }, { x: 8, y: 0, z: 0 }, 0.42);
  assert.ok(turn);
  const c = Math.cos(turn.angle);
  const s = Math.sin(turn.angle);
  const nx = s;
  const ny = c;
  const facing = Math.abs(nx);
  assert.ok(facing > 0.4, `stack still edge-on at ${facing}`);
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

test('a short flight keeps flocks that are still inside the protect radius', () => {
  const world = createWorld({
    seed: 7,
    sample: () => -20,
    surfaceHeight: () => 0
  });
  const start = { x: 0, y: 75, z: 120 };
  syncStream(world, start);
  const kept = [...world.flocks.values()].filter((flock) => flockDistance(flock, start) < DEFAULTS.protectRadius - 220);
  assert.ok(kept.length > 8, 'expected a neighbourhood of protected flocks');
  const moved = { x: 0, y: 75, z: -80 };
  syncStream(world, moved);
  for (const flock of kept) {
    if (flockDistance(flock, moved) <= DEFAULTS.protectRadius) {
      assert.equal(world.flocks.has(flock.key), true, `flock ${flock.key} vanished while still protected`);
    }
  }
});

test('distance fade hides a ship before its flock can leave the stream', () => {
  assert.equal(visibilityFade(DEFAULTS.fadeStart), 1);
  assert.equal(visibilityFade(DEFAULTS.fadeEnd), 0);
  assert.ok(visibilityFade((DEFAULTS.fadeStart + DEFAULTS.fadeEnd) / 2) > 0.4);
  assert.ok(DEFAULTS.fadeEnd < DEFAULTS.protectRadius);
  assert.ok(DEFAULTS.protectRadius < DEFAULTS.streamRadius);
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
