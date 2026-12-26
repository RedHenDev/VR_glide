const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../pyramid-config');
const logic = require('../pyramid-logic');
const space = require('../pyramid-space');

test('all ten pyramid quotations are configured', () => {
  assert.equal(config.QUOTATIONS.length, 10);
  assert.deepEqual(config.QUOTATIONS.map((quote) => quote.text), [
    'As above, so below',
    'Where mind and desire end, in that darkness...',
    'A spirit is a logic that lives',
    'Feeling is the repetition of Being',
    'By love it perceives',
    'Within that silence you are free',
    'Before Man, God was Man',
    'What will remain is conversation',
    'Be at peace, the ladder to the kingdom is there',
    "Some enchanted evening I'll sing you a song"
  ]);
});

test('prime gates advance and composite gates send the flyer to the aqueduct', () => {
  const state = logic.createState();
  assert.equal(logic.applyGate(state, 'g7').event, 'prime-advance');
  assert.equal(state.room, 'sieve');
  assert.equal(logic.applyGate(state, 'g9').event, 'composite-slide');
  assert.equal(state.room, 'aqueduct');
  assert.equal(config.isPrime(7), true);
  assert.equal(config.isPrime(9), false);
});

test('sieve taps dissolve composite beams until the colonnade opens', () => {
  const state = logic.createState();
  logic.tapSieve(state, 2);
  assert.ok(state.dissolved[4]);
  assert.ok(!state.dissolved[9]);
  logic.tapSieve(state, 3);
  logic.tapSieve(state, 5);
  logic.tapSieve(state, 7);
  assert.equal(logic.sieveOpen(state), true);
  assert.deepEqual(logic.remainingBeams(state), []);
});

test('tagging Maat outliers lowers variance and reveals the silence portal', () => {
  const state = logic.createState();
  assert.equal(logic.maatVariance(state), 4);
  logic.tagOutlier(state, 'o1');
  logic.tagOutlier(state, 'o2');
  logic.tagOutlier(state, 'o3');
  const result = logic.tagOutlier(state, 'o4');
  assert.equal(result.balanced, true);
  assert.equal(state.silenceRevealed, true);
});

test('conjunction lock and chimney sweep complete the ascent', () => {
  const state = logic.createState();
  assert.equal(logic.tryConjunction(state, false, 0).locked, false);
  assert.equal(logic.tryConjunction(state, true, 0).locked, true);
  logic.sweepNode(state, 'n1');
  logic.sweepNode(state, 'n2');
  const last = logic.sweepNode(state, 'n3');
  assert.equal(last.ready, true);
  assert.equal(state.launched, true);
});

test('pyramid space keeps plaza flyers above the terrace and names interior rooms', () => {
  const origin = config.PYRAMID.origin;
  const plaza = space.constrain({ x: origin.x, y: origin.y + 0.5, z: origin.z + 280 });
  assert.equal(plaza.room, 'plaza');
  assert.ok(plaza.position.y >= origin.y + 1.2);
  const navePos = config.worldFromLocal({ x: 0, y: 8, z: 36 });
  const nave = space.roomAt(navePos);
  assert.equal(nave, 'vestibule');
  assert.equal(space.ignoresTerrain(navePos), true);
  assert.equal(config.PYRAMID.scale, 3);
  assert.equal(config.PYRAMID.halfBase, 234);
  assert.equal(config.PYRAMID.height, 396);
});

test('pyramid exterior contact stays solid from below, the sides, and above', () => {
  const below = space.constrain(config.worldFromLocal({ x: 0, y: -3, z: 0 }));
  assert.equal(below.collided, true);
  assert.notEqual(below.room, 'vestibule');
  assert.ok(space.toLocal(below.position).y < 0.2);
  const insideBelow = space.constrain(config.worldFromLocal({ x: 20, y: 1.2, z: 0 }));
  assert.equal(insideBelow.collided, true);
  assert.notEqual(insideBelow.room, 'vestibule');
  assert.notEqual(space.roomAt(insideBelow.position), 'vestibule');

  const side = space.constrain(config.worldFromLocal({ x: 70, y: 8, z: 0 }));
  assert.equal(side.collided, true);
  assert.notEqual(side.room, 'vestibule');
  const sideLocal = space.toLocal(side.position);
  assert.ok(Math.abs(sideLocal.x) >= 70);

  const above = space.constrain(config.worldFromLocal({ x: 12, y: 110, z: 0 }));
  assert.equal(above.collided, true);
  assert.notEqual(above.room, 'chimney');
  assert.notEqual(above.room, 'vestibule');
  assert.ok(Math.abs(space.toLocal(above.position).x) >= 12);

  const plinth = space.constrain(config.worldFromLocal({ x: 100, y: -2, z: 0 }));
  assert.equal(plinth.collided, true);
  assert.notEqual(plinth.room, 'vestibule');
});

test('only the entrance opening from the front stays flyable into the pyramid', () => {
  const opening = config.worldFromLocal({ x: 0, y: 8, z: 86 });
  const local = space.toLocal(opening);
  assert.equal(space.inEntranceOpening(local), true);
  const free = space.constrain(opening);
  assert.equal(free.collided, false);
  assert.equal(free.room, 'plaza');
  const beside = space.constrain(config.worldFromLocal({ x: 20, y: 8, z: 70 }));
  assert.equal(beside.collided, true);
  assert.notEqual(beside.room, 'vestibule');
});
