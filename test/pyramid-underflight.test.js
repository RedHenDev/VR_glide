const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../pyramid-config');
const logic = require('../pyramid-logic');
const space = require('../pyramid-space');
const portals = require('../pyramid-portals');
const collision = require('../flight-collision');
const fieldApi = require('../cave-field');

const INTERIOR = new Set(['vestibule', 'sieve', 'aqueduct', 'maat', 'crossing', 'conjunction', 'chimney']);

function isInterior(room) {
  return INTERIOR.has(room);
}

function createFlight() {
  const field = fieldApi.createField();
  const state = logic.createState();
  const transit = portals.createTransit();
  let speed = 0;
  let sliding = false;
  const position = { x: 0, y: 0, z: 0 };
  const previous = { x: 0, y: 0, z: 0 };

  function place(next) {
    position.x = next.x;
    position.y = next.y;
    position.z = next.z;
  }

  function tick(look, deltaMs, thrust) {
    const seconds = Math.min(deltaMs / 1000, 0.05);
    previous.x = position.x;
    previous.y = position.y;
    previous.z = position.z;
    const roomBefore = space.roomAt(position);
    const cruise = isInterior(roomBefore) ? config.PYRAMID.interiorSpeed : 28;
    const target = thrust ? cruise : 0;
    speed += (target - speed) * Math.min(1, seconds * 0.45);
    if (Math.abs(target) < 0.01 && Math.abs(speed) < 0.01) speed = 0;
    const length = Math.hypot(look.x, look.y, look.z) || 1;
    const displacement = {
      x: look.x / length * speed * seconds,
      y: look.y / length * speed * seconds,
      z: look.z / length * speed * seconds
    };

    let arrive = null;
    let finished = false;
    if (transit.phase !== 'idle') {
      const step = portals.stepTransit(transit, deltaMs);
      finished = Boolean(step.finished);
      if (step.arrive) {
        arrive = step.arrive;
        place(step.arrive.position);
        speed = 0;
      }
    } else if (!sliding) {
      const local = space.toLocal(position);
      portals.releaseLock(transit, local);
      const room = space.roomAt(position);
      const here = (room === 'plaza' || room === 'exterior') ? 'exterior' : room;
      let hit = null;
      if (!transit.lockUntilLeave) {
        for (let i = 0; i < portals.PORTALS.length; i += 1) {
          const portal = portals.PORTALS[i];
          if (portal.room !== here) continue;
          if (portals.insideTrigger(portal, local)) {
            hit = portal;
            break;
          }
        }
      }
      if (hit && portals.isOpen(hit, state)) {
        const dest = portals.destination(hit, state);
        if (hit.kind === 'gate') logic.applyGate(state, hit.gateId);
        else logic.enterRoom(state, dest.room);
        portals.beginTransit(transit, hit, dest);
      } else if (Math.abs(speed) > 0.01) {
        if (space.ignoresTerrain(position)) {
          position.x += displacement.x;
          position.y += displacement.y;
          position.z += displacement.z;
        } else {
          const motion = collision.move(position, displacement, field.sample.bind(field), { radius: fieldApi.config.collisionRadius });
          place(motion.position);
        }
      }
    }

    const constrained = space.constrain(position, {
      from: previous,
      allowInterior: Boolean(arrive || finished)
    });
    place(constrained.position);
    return {
      room: space.roomAt(position),
      local: space.toLocal(position),
      y: position.y,
      arrive: Boolean(arrive)
    };
  }

  return {
    place,
    tick,
    setSpeed(value) { speed = value; },
    get position() { return position; }
  };
}

function fly(start, look, options = {}) {
  const flight = createFlight();
  flight.place(start);
  flight.setSpeed(options.speed || 28);
  const frames = options.frames || 700;
  const deltaMs = options.deltaMs || 16;
  const log = [];
  for (let i = 0; i < frames; i += 1) {
    const frame = flight.tick(look, deltaMs, options.thrust !== false);
    if (i < 3 || isInterior(frame.room) || frame.arrive || frame.y > config.PYRAMID.plazaY - 2) {
      log.push({ i, room: frame.room, y: +frame.y.toFixed(2), local: frame.local, arrive: frame.arrive });
    }
    if (isInterior(frame.room)) {
      return { entered: true, viaEntrance: Boolean(frame.arrive), frame, log, position: flight.position };
    }
  }
  return { entered: false, viaEntrance: false, frame: { room: space.roomAt(flight.position), local: space.toLocal(flight.position), y: flight.position.y }, log, position: flight.position };
}

test('flying under the pyramid stays outside on the real frame path', () => {
  const origin = config.PYRAMID.origin;
  const approaches = [
    { start: { x: 0, z: 170 }, look: { x: 0, y: 0, z: -1 } },
    { start: { x: 0, z: -170 }, look: { x: 0, y: 0, z: 1 } },
    { start: { x: 170, z: 0 }, look: { x: -1, y: 0, z: 0 } },
    { start: { x: -170, z: 0 }, look: { x: 1, y: 0, z: 0 } },
    { start: { x: 130, z: 130 }, look: { x: -1, y: 0, z: -1 } },
    { start: { x: 130, z: -130 }, look: { x: -1, y: 0, z: 1 } },
    { start: { x: -130, z: 130 }, look: { x: 1, y: 0, z: -1 } },
    { start: { x: -130, z: -130 }, look: { x: 1, y: 0, z: 1 } }
  ];
  const heights = [80, 160, 220, 250];
  const deltas = [16, 50, 200];

  for (const approach of approaches) {
    for (const y of heights) {
      for (const deltaMs of deltas) {
        const start = config.worldFromLocal({ x: approach.start.x, y: 0, z: approach.start.z });
        start.y = y;
        const level = fly(start, approach.look, { deltaMs, speed: deltaMs >= 50 ? 28 : 8, frames: deltaMs >= 50 ? 280 : 900 });
        assert.equal(level.entered, false, `level ${JSON.stringify(approach.start)} y=${y} dt=${deltaMs} entered ${level.frame.room}`);
        assert.ok(level.frame.y < config.PYRAMID.plazaY - 1, `level flight was lifted to ${level.frame.y}`);

        const climbLook = { x: approach.look.x, y: 0.55, z: approach.look.z };
        const climb = fly(start, climbLook, { deltaMs, speed: 28, frames: deltaMs >= 50 ? 280 : 900 });
        if (climb.entered) {
          assert.equal(climb.viaEntrance, true, `climb ${JSON.stringify(approach.start)} y=${y} dt=${deltaMs} entered ${climb.frame.room} without the entrance portal`);
        }
      }
    }
  }

  const centre = fly({ x: origin.x, y: 180, z: origin.z }, { x: 0, y: 1, z: 0 }, { frames: 240, speed: 28 });
  assert.equal(centre.entered, false, `centre climb entered ${centre.frame.room}`);
  assert.ok(centre.frame.y < config.PYRAMID.plazaY - 1);

  const underClimb = fly(
    { ...config.worldFromLocal({ x: 0, y: 0, z: 40 }), y: 180 },
    { x: 0, y: 0.45, z: -1 },
    { frames: 240, speed: 28 }
  );
  assert.equal(underClimb.entered, false, `underfoot climb entered ${underClimb.frame.room}`);
});

test('the front entrance portal still carries a plaza flight into the vestibule', () => {
  const start = config.worldFromLocal({ x: 0, y: 8, z: 120 });
  const result = fly(start, { x: 0, y: 0, z: -1 }, { frames: 500, speed: 28, deltaMs: 16 });
  assert.equal(result.entered, true);
  assert.equal(result.viaEntrance, true);
  assert.equal(result.frame.room, 'vestibule');
});

test('warp arrivals stay in their chambers and the chimney launch stays outside', () => {
  for (const name of ['nave', 'sieve', 'maat', 'crossing', 'conjunction', 'chimney']) {
    const room = space.roomAt(config.WARPS[name].position);
    assert.equal(isInterior(room), true, name);
    const held = space.constrain(config.WARPS[name].position, { from: config.WARPS.exterior.position, allowInterior: true });
    assert.equal(isInterior(space.roomAt(held.position)), true, name);
  }
  const launch = portals.ARRIVALS.launch.position;
  assert.equal(isInterior(space.roomAt(launch)), false);
});

test('interior portals and the chimney launch still move a flyer who is already inside', () => {
  const flight = createFlight();
  flight.place(config.worldFromLocal({ x: -8, y: 3.4, z: 38.17 }));
  flight.setSpeed(24);
  let room = 'vestibule';
  for (let i = 0; i < 240 && room !== 'sieve'; i += 1) room = flight.tick({ x: -1, y: 0, z: 0 }, 16, true).room;
  assert.equal(room, 'sieve');

  const state = logic.createState();
  logic.sweepNode(state, 'n1');
  logic.sweepNode(state, 'n2');
  logic.sweepNode(state, 'n3');
  assert.equal(portals.isOpen(portals.byId('chimney-launch'), state), true);
  assert.equal(isInterior(space.roomAt(portals.ARRIVALS.launch.position)), false);
});

test('a flyer already inside stays in the chamber when constrain sees the previous pose', () => {
  const inside = config.worldFromLocal({ x: 0, y: 4, z: 40 });
  const next = config.worldFromLocal({ x: 0, y: 4.2, z: 39.4 });
  const held = space.constrain(next, { from: inside });
  assert.equal(held.room, 'vestibule');
  assert.equal(space.roomAt(held.position), 'vestibule');
});
