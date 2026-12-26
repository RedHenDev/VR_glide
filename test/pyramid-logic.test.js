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
  const plaza = space.constrain({ x: origin.x, y: origin.y - 4, z: origin.z + 90 });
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
