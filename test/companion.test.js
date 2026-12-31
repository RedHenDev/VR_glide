const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULTS,
  QUOTES,
  createCompanion,
  tick,
  shouldArrive,
  pickQuote,
  followTarget
} = require('../companion');

function seeded(seed) {
  let state = seed | 0;
  return function random() {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function idleCtx(player) {
  return {
    worldReady: true,
    player,
    heading: { x: 0, y: 0, z: -1 },
    sample: () => -20,
    surfaceHeight: () => 0,
    boids: [],
    players: []
  };
}

test('quote database includes mystics, lesser-known Blake, pyramid lines, and original insights', () => {
  const kinds = new Set(QUOTES.map((quote) => quote.kind));
  assert.deepEqual([...kinds].sort(), ['blake', 'mystic', 'own', 'pyramid']);
  assert.ok(QUOTES.filter((quote) => quote.kind === 'blake').length >= 10);
  assert.ok(QUOTES.filter((quote) => quote.kind === 'own').every((quote) => quote.source === 'A small insight'));
  assert.ok(QUOTES.some((quote) => quote.text === 'As above, so below'));
  assert.ok(QUOTES.some((quote) => quote.text === 'The cut worm forgives the plow.'));
  for (const quote of QUOTES) {
    assert.ok(quote.text.length > 0 && quote.text.length < 90);
  }
});

test('companion stays hidden until the world is ready and the player has moved', () => {
  const companion = createCompanion({ random: seeded(3) });
  const player = { x: 0, y: 75, z: 120 };
  assert.equal(shouldArrive(companion, { worldReady: false }), false);
  for (let i = 0; i < 40; i += 1) tick(companion, 0.05, idleCtx(player));
  assert.equal(companion.arrived, false);
  for (let i = 0; i < 24; i += 1) {
    player.z -= 0.5;
    tick(companion, 0.05, idleCtx(player));
  }
  for (let i = 0; i < 80; i += 1) tick(companion, 0.05, idleCtx(player));
  assert.equal(companion.arrived, true);
  assert.equal(companion.visible, true);
});

test('follow hover stays a gentle sine around the player without crowding', () => {
  const companion = createCompanion({ random: seeded(9) });
  companion.arrived = true;
  companion.visible = true;
  companion.mode = 'follow';
  companion.age = 10;
  companion.travel = 20;
  companion.nextSpeak = 999;
  companion.nextTease = 999;
  companion.nextLaugh = 999;
  companion.lastMovedAt = 10;
  const player = { x: 4, y: 70, z: 10 };
  const start = followTarget(player, { x: 0, z: -1 }, 0);
  companion.position.x = start.x;
  companion.position.y = start.y;
  companion.position.z = start.z;
  const heights = [];
  for (let i = 0; i < 50; i += 1) {
    tick(companion, 0.05, idleCtx(player));
    heights.push(companion.position.y);
    const dist = Math.hypot(
      companion.position.x - player.x,
      companion.position.y - player.y,
      companion.position.z - player.z
    );
    assert.ok(dist >= DEFAULTS.personalSpace - 0.05);
  }
  const minY = Math.min(...heights);
  const maxY = Math.max(...heights);
  assert.ok(maxY - minY > 0.15);
  assert.ok(maxY - minY < 2.2);
  const hover = followTarget(player, { x: 0, z: -1 }, 0.4);
  assert.ok(Math.abs(hover.y - (player.y + DEFAULTS.followHeight)) <= DEFAULTS.hoverAmp + 0.001);
});

test('tethered companion stays near the player follow offset while flying', () => {
  const companion = createCompanion({ random: seeded(5) });
  companion.arrived = true;
  companion.mode = 'follow';
  companion.presence = 1;
  companion.presenceTarget = 1;
  companion.age = 12;
  companion.travel = 20;
  companion.time = 12;
  companion.lastMovedAt = 12;
  companion.nextSpeak = 999;
  companion.nextTease = 999;
  companion.nextLaugh = 999;
  const player = { x: 0, y: 72, z: 40 };
  const start = followTarget(player, { x: 0, z: -1 }, 12);
  companion.position.x = start.x;
  companion.position.y = start.y;
  companion.position.z = start.z;
  for (let i = 0; i < 30; i += 1) {
    player.z -= 0.8;
    companion.lastMovedAt = companion.time + 0.05;
    tick(companion, 0.05, idleCtx(player));
    const goal = followTarget(player, { x: 0, z: -1 }, companion.time);
    const dist = Math.hypot(
      companion.position.x - goal.x,
      companion.position.y - goal.y,
      companion.position.z - goal.z
    );
    assert.ok(dist < 2.4);
  }
});

test('companion dissolves after the player stays still, then returns when movement resumes', () => {
  const companion = createCompanion({ random: seeded(8) });
  const player = { x: 0, y: 75, z: 120 };
  for (let i = 0; i < 40; i += 1) tick(companion, 0.05, idleCtx(player));
  for (let i = 0; i < 24; i += 1) {
    player.z -= 0.5;
    tick(companion, 0.05, idleCtx(player));
  }
  for (let i = 0; i < 20; i += 1) tick(companion, 0.05, idleCtx(player));
  assert.equal(companion.arrived, true);
  assert.ok(companion.presence > 0.8);
  for (let i = 0; i < 220; i += 1) tick(companion, 0.05, idleCtx(player));
  assert.ok(companion.presence < 0.15);
  player.z -= 1.2;
  tick(companion, 0.05, idleCtx(player));
  for (let i = 0; i < 30; i += 1) {
    player.z -= 0.4;
    tick(companion, 0.05, idleCtx(player));
  }
  assert.ok(companion.presence > 0.7);
});

test('companion waits for a pause before offering a line', () => {
  const companion = createCompanion({ random: seeded(12) });
  const player = { x: 0, y: 75, z: 120 };
  for (let i = 0; i < 40; i += 1) tick(companion, 0.05, idleCtx(player));
  for (let i = 0; i < 30; i += 1) {
    player.z -= 0.5;
    tick(companion, 0.05, idleCtx(player));
  }
  assert.equal(companion.arrived, true);
  assert.equal(companion.speech, null);
  for (let i = 0; i < 30; i += 1) tick(companion, 0.05, idleCtx(player));
  assert.ok(companion.speech);
  assert.equal(companion.speech.kind, 'hello');
});

test('pickQuote avoids recent lines when the pool allows', () => {
  const recent = QUOTES.slice(0, 6).map((quote) => quote.text);
  const quote = pickQuote(recent, seeded(21));
  assert.equal(recent.includes(quote.text), false);
});
