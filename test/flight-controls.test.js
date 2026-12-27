const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HEAD_ROLL, orientation, leftRollThrust, createRollController } = require('../flight-controls');

function roll(degrees) {
  const angle = degrees * Math.PI / 360;
  return { x: 0, y: 0, z: Math.sin(angle), w: Math.cos(angle) };
}

function multiply(first, second) {
  return {
    x: first.w * second.x + first.x * second.w + first.y * second.z - first.z * second.y,
    y: first.w * second.y - first.x * second.z + first.y * second.w + first.z * second.x,
    z: first.w * second.z + first.x * second.y - first.y * second.x + first.z * second.w,
    w: first.w * second.w - first.x * second.x - first.y * second.y - first.z * second.z
  };
}

function rotateRight(quaternion) {
  const { x, y, z, w } = quaternion;
  return {
    x: 1 - 2 * (y * y + z * z),
    y: 2 * (x * y + z * w),
    z: 2 * (x * z - y * w)
  };
}

test('head-roll angles start at 15 degrees and cap at 30 degrees', () => {
  assert.equal(HEAD_ROLL.leftDeadzoneDeg, 15);
  assert.equal(HEAD_ROLL.leftFullDeg, 30);
  assert.equal(HEAD_ROLL.rightTriggerDeg, 30);
  assert.equal(HEAD_ROLL.rightResetDeg, 15);
});

test('positive roll is the user tilting to their own left', () => {
  const left = roll(30);
  assert.ok(orientation(left).roll > 0);
  assert.ok(rotateRight(left).y > 0);
  const right = roll(-30);
  assert.ok(orientation(right).roll < 0);
  assert.ok(rotateRight(right).y < 0);
});

test('left-roll thrust is zero at level and inside the dead zone', () => {
  const controller = createRollController();
  controller.update(roll(0));
  assert.equal(controller.leftThrust(), 0);
  assert.equal(controller.thrustLevel(), 0);
  controller.update(roll(HEAD_ROLL.leftDeadzoneDeg));
  assert.equal(controller.leftThrust(), 0);
  controller.update(roll(HEAD_ROLL.leftDeadzoneDeg - 0.5));
  assert.equal(controller.leftThrust(), 0);
});

test('left-roll thrust starts at the dead-zone edge and rises linearly to the cap', () => {
  const controller = createRollController();
  const justPast = HEAD_ROLL.leftDeadzoneDeg + 0.5;
  controller.update(roll(justPast));
  const expectedJustPast = leftRollThrust(orientation(roll(justPast)).roll, HEAD_ROLL);
  assert.ok(controller.leftThrust() > 0);
  assert.ok(Math.abs(controller.leftThrust() - expectedJustPast) < 1e-12);

  const mid = (HEAD_ROLL.leftDeadzoneDeg + HEAD_ROLL.leftFullDeg) / 2;
  controller.update(roll(mid));
  assert.ok(Math.abs(controller.leftThrust() - 0.5 * HEAD_ROLL.leftMaxThrust) < 1e-12);

  controller.update(roll(HEAD_ROLL.leftFullDeg));
  assert.ok(Math.abs(controller.leftThrust() - HEAD_ROLL.leftMaxThrust) < 1e-12);
  controller.update(roll(HEAD_ROLL.leftFullDeg + 20));
  assert.equal(controller.leftThrust(), HEAD_ROLL.leftMaxThrust);
});

test('returning the head to level stops left-roll thrust', () => {
  const controller = createRollController();
  controller.update(roll(HEAD_ROLL.leftFullDeg));
  assert.ok(Math.abs(controller.leftThrust() - HEAD_ROLL.leftMaxThrust) < 1e-12);
  controller.update(roll(0));
  assert.equal(controller.leftThrust(), 0);
  assert.equal(controller.thrustLevel(), 0);
});

test('right roll does not produce analogue left-roll thrust', () => {
  const controller = createRollController();
  controller.update(roll(-HEAD_ROLL.leftFullDeg));
  assert.equal(controller.leftThrust(), 0);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 10)));
  assert.equal(controller.leftThrust(), 0);
});

test('right roll past the trigger flips constant thrust once per roll', () => {
  const controller = createRollController();
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 5)));
  assert.equal(controller.takeToggleChange(), 1);
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.constantThrust);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 12)));
  assert.equal(controller.takeToggleChange(), 0);
  assert.equal(controller.constantOn(), true);
  controller.update(roll(0));
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.constantThrust);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 5)));
  assert.equal(controller.takeToggleChange(), -1);
  assert.equal(controller.constantOn(), false);
  assert.equal(controller.thrustLevel(), 0);
});

test('right-roll toggle does not chatter near the threshold', () => {
  const controller = createRollController();
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 1)));
  assert.equal(controller.takeToggleChange(), 1);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg - 1)));
  assert.equal(controller.takeToggleChange(), 0);
  assert.equal(controller.constantOn(), true);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 2)));
  assert.equal(controller.takeToggleChange(), 0);
  assert.equal(controller.constantOn(), true);
  controller.update(roll(-(HEAD_ROLL.rightResetDeg + 1)));
  assert.equal(controller.constantOn(), true);
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 2)));
  assert.equal(controller.takeToggleChange(), 0);
  controller.update(roll(-(HEAD_ROLL.rightResetDeg - 1)));
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 2)));
  assert.equal(controller.takeToggleChange(), -1);
  assert.equal(controller.constantOn(), false);
});

test('constant thrust stays on when the head returns to level', () => {
  const controller = createRollController();
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 5)));
  controller.takeToggleChange();
  controller.update(roll(0));
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.leftThrust(), 0);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.constantThrust);
});

test('left roll boosts constant thrust across the full roll range and never flips the toggle', () => {
  const controller = createRollController();
  const mid = (HEAD_ROLL.leftDeadzoneDeg + HEAD_ROLL.leftFullDeg) / 2;
  controller.update(roll(mid));
  const analogue = controller.leftThrust();
  assert.ok(analogue > 0 && analogue < HEAD_ROLL.maxThrust);
  assert.equal(controller.constantOn(), false);
  assert.equal(controller.thrustLevel(), analogue);

  controller.update(roll(0));
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 5)));
  controller.takeToggleChange();
  controller.update(roll(0));
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.constantThrust);

  controller.update(roll(HEAD_ROLL.leftDeadzoneDeg));
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.constantThrust);

  controller.update(roll(mid));
  const boostedMid = HEAD_ROLL.constantThrust + 0.5 * (HEAD_ROLL.maxThrust - HEAD_ROLL.constantThrust);
  assert.equal(controller.constantOn(), true);
  assert.equal(controller.takeToggleChange(), 0);
  assert.ok(Math.abs(controller.thrustLevel() - boostedMid) < 1e-12);
  assert.ok(controller.thrustLevel() < HEAD_ROLL.maxThrust);

  controller.update(roll(HEAD_ROLL.leftFullDeg));
  assert.equal(controller.constantOn(), true);
  assert.ok(Math.abs(controller.thrustLevel() - HEAD_ROLL.maxThrust) < 1e-12);
  controller.update(roll(HEAD_ROLL.leftFullDeg + 15));
  assert.equal(controller.thrustLevel(), HEAD_ROLL.maxThrust);
});

test('half constant thrust settles to half of full cruise in the flight speed step', () => {
  function settle(thrustLevel, cruise) {
    let speed = 0;
    const targetSpeed = thrustLevel * cruise;
    for (let i = 0; i < 1440; i += 1) {
      const seconds = Math.min(1 / 72, 0.05);
      speed += (targetSpeed - speed) * Math.min(1, seconds * 0.45);
      if (Math.abs(targetSpeed) < 0.01 && Math.abs(speed) < 0.01) speed = 0;
    }
    return speed;
  }
  const half = settle(HEAD_ROLL.constantThrust, 28);
  const full = settle(HEAD_ROLL.maxThrust, 28);
  const interiorHalf = settle(HEAD_ROLL.constantThrust, 24);
  const interiorFull = settle(HEAD_ROLL.maxThrust, 24);
  assert.ok(Math.abs(half - 14) < 0.05);
  assert.ok(Math.abs(full - 28) < 0.05);
  assert.ok(Math.abs(half / full - 0.5) < 0.01);
  assert.ok(Math.abs(interiorHalf - 12) < 0.05);
  assert.ok(Math.abs(interiorFull - 24) < 0.05);
});

test('reset clears constant thrust and left-roll thrust', () => {
  const controller = createRollController();
  controller.update(roll(-(HEAD_ROLL.rightTriggerDeg + 5)));
  controller.update(roll(HEAD_ROLL.leftFullDeg));
  controller.reset();
  assert.equal(controller.constantOn(), false);
  assert.equal(controller.leftThrust(), 0);
  assert.equal(controller.thrustLevel(), 0);
  assert.equal(controller.takeToggleChange(), 0);
});

test('near-vertical views do not apply left thrust or flip the toggle', () => {
  const controller = createRollController();
  const pitch = 85 * Math.PI / 360;
  const steepLeft = multiply({ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }, roll(50));
  const steepRight = multiply({ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }, roll(-50));
  controller.update(steepLeft);
  assert.equal(controller.leftThrust(), 0);
  controller.update(steepRight);
  assert.equal(controller.takeToggleChange(), 0);
  assert.equal(controller.constantOn(), false);
});

test('roll directions remain distinct when looking sideways', () => {
  const yaw = 90 * Math.PI / 360;
  const turn = { x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) };
  assert.ok(orientation(multiply(turn, roll(50))).roll > HEAD_ROLL.leftFullDeg);
  assert.ok(orientation(multiply(turn, roll(-50))).roll < -HEAD_ROLL.rightTriggerDeg);
});
