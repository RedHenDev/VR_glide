const { test } = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../pyramid-logic');
const space = require('../pyramid-space');
const portals = require('../pyramid-portals');

test('nave gates stay enterable and Maat side portals never open', () => {
  const state = logic.createState();
  assert.equal(portals.isOpen(portals.byId('entrance'), state), true);
  assert.equal(portals.destination(portals.byId('entrance'), state).room, 'vestibule');
  assert.equal(portals.isOpen(portals.byId('g7'), state), true);
  assert.equal(portals.isOpen(portals.byId('g9'), state), true);
  assert.equal(portals.destination(portals.byId('g7'), state).room, 'sieve');
  assert.equal(portals.destination(portals.byId('g9'), state).slide, true);
  assert.equal(portals.isOpen(portals.byId('nave-far'), state), false);
  logic.tagOutlier(state, 'o1');
  logic.tagOutlier(state, 'o2');
  logic.tagOutlier(state, 'o3');
  logic.tagOutlier(state, 'o4');
  assert.equal(portals.isOpen(portals.byId('maat-left'), state), false);
  assert.equal(portals.isOpen(portals.byId('maat-right'), state), false);
  assert.equal(portals.isOpen(portals.byId('maat-true'), state), true);
});

test('later portals open only when the riddle allows', () => {
  const state = logic.createState();
  assert.equal(portals.isOpen(portals.byId('sieve-exit'), state), false);
  logic.tapSieve(state, 2);
  logic.tapSieve(state, 3);
  logic.tapSieve(state, 5);
  logic.tapSieve(state, 7);
  assert.equal(portals.isOpen(portals.byId('sieve-exit'), state), true);
  assert.equal(portals.destination(portals.byId('sieve-exit'), state).room, 'maat');
  assert.equal(portals.isOpen(portals.byId('crossing-exit'), state), true);
  assert.equal(portals.isOpen(portals.byId('conjunction-exit'), state), false);
  logic.tryConjunction(state, true, 0);
  assert.equal(portals.destination(portals.byId('conjunction-exit'), state).room, 'chimney');
  assert.equal(portals.isOpen(portals.byId('chimney-launch'), state), false);
  logic.sweepNode(state, 'n1');
  logic.sweepNode(state, 'n2');
  logic.sweepNode(state, 'n3');
  assert.equal(portals.destination(portals.byId('chimney-launch'), state).room, 'exterior');
});

test('portal triggers sit inside the sealed rooms and arrivals land in the next chamber', () => {
  const entrance = portals.byId('entrance');
  assert.equal(portals.insideTrigger(entrance, { x: 0, y: 8, z: 88 }), true);
  assert.equal(portals.insideTrigger(entrance, { x: 0, y: 8, z: 70 }), false);
  assert.equal(portals.insideTrigger(entrance, { x: 8, y: 8, z: 88 }), false);
  assert.equal(portals.insideTrigger(entrance, { x: 0, y: 8, z: 100 }), false);
  const arrive = space.toLocal(portals.ARRIVALS.nave.position);
  assert.equal(space.roomAt(portals.ARRIVALS.nave.position), 'vestibule');
  assert.ok(arrive.z < 72 && arrive.z > 14);
  const sieve = portals.byId('sieve-exit');
  assert.equal(portals.insideTrigger(sieve, { x: 0, y: 4, z: -20.2 }), true);
  assert.equal(portals.insideTrigger(sieve, { x: 0, y: 4, z: -12 }), false);
  const gate = portals.byId('g7');
  assert.equal(portals.insideTrigger(gate, { x: -11.4, y: 3.2, z: 38.17 }), true);
  const rooms = {
    sieve: 'sieve',
    maat: 'maat',
    crossing: 'crossing',
    conjunction: 'conjunction',
    chimney: 'chimney'
  };
  Object.keys(rooms).forEach((name) => {
    const local = space.toLocal(portals.ARRIVALS[name].position);
    assert.equal(space.roomAt(portals.ARRIVALS[name].position), rooms[name], name);
    assert.ok(local.y > 1, name);
  });
});

test('portal transit fades out, arrives, then fades in', () => {
  const transit = portals.createTransit();
  const dest = portals.destination(portals.byId('crossing-exit'), logic.createState());
  portals.beginTransit(transit, portals.byId('crossing-exit'), dest);
  const mid = portals.stepTransit(transit, 140);
  assert.equal(mid.active, true);
  assert.ok(mid.fade > 0.4 && mid.fade < 0.6);
  const arrived = portals.stepTransit(transit, 200);
  assert.equal(arrived.fade, 1);
  assert.equal(arrived.arrive.position.z, dest.arrive.position.z);
  portals.stepTransit(transit, 90);
  const done = portals.stepTransit(transit, 320);
  assert.equal(done.finished, true);
  assert.equal(transit.phase, 'idle');
});
