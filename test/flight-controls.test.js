const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HEAD_ROLL, orientation, leftRollThrust, createRollController, canJump, applyJump, queueJump, jumpBuffered, groundedAfterProbe, isTap } = require('../flight-controls');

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

test('default roll thresholds match the new manual, auto, harpoon, and menu specs', () => {
  assert.equal(HEAD_ROLL.menuRollSide, 'right');
  assert.equal(HEAD_ROLL.locomotionRollSide, 'left');
  assert.equal(HEAD_ROLL.manualDeadzoneDeg, 2);
  assert.equal(HEAD_ROLL.manualFullDeg, 30);
  assert.equal(HEAD_ROLL.autoTriggerDeg, 15);
  assert.equal(HEAD_ROLL.harpoonRollDeg, 5);
  assert.equal(HEAD_ROLL.harpoonRollResetDeg, 2);
  assert.equal(HEAD_ROLL.menuTriggerDeg, 30);
  assert.equal(HEAD_ROLL.menuResetDeg, 15);
  assert.equal(HEAD_ROLL.defaultMode, 'manual');
});

test('positive roll is the user tilting to their own left', () => {
  const left = roll(30);
  assert.ok(orientation(left).roll > 0);
  assert.ok(rotateRight(left).y > 0);
  const right = roll(-30);
  assert.ok(orientation(right).roll < 0);
  assert.ok(rotateRight(right).y < 0);
});

test('manual mode starts gently at 2 degrees and scales linearly to 30 degrees', () => {
  const controller = createRollController();
  assert.equal(controller.mode(), 'manual');
  controller.update(roll(0));
  assert.equal(controller.thrustLevel(), 0);
  controller.update(roll(2));
  assert.equal(controller.thrustLevel(), 0);
  controller.update(roll(2.5));
  assert.ok(controller.thrustLevel() > 0 && controller.thrustLevel() < 0.05);
  const expected = leftRollThrust(orientation(roll(16)).roll, HEAD_ROLL);
  controller.update(roll(16));
  assert.ok(Math.abs(controller.thrustLevel() - expected) < 1e-12);
  controller.update(roll(30));
  assert.ok(Math.abs(controller.thrustLevel() - 1) < 1e-12);
  controller.update(roll(35));
  assert.equal(controller.thrustLevel(), 1);
  controller.update(roll(0));
  assert.equal(controller.thrustLevel(), 0);
});

test('manual left roll no longer charges or fires the harpoon', () => {
  const controller = createRollController();
  controller.update(roll(32), 600);
  assert.equal(controller.takeHarpoonFire(), false);
  assert.equal(controller.harpoonProgress(), 0);
  assert.equal(controller.harpoonCharging(), false);
  assert.ok(Math.abs(controller.thrustLevel() - 1) < 1e-12);
});

test('right roll toggles menu once per roll with hysteresis', () => {
  const controller = createRollController();
  controller.update(roll(-31));
  assert.equal(controller.takeMenuToggle(), 1);
  controller.update(roll(-29));
  assert.equal(controller.takeMenuToggle(), 0);
  controller.update(roll(-32));
  assert.equal(controller.takeMenuToggle(), 0);
  controller.update(roll(-14));
  controller.update(roll(-32));
  assert.equal(controller.takeMenuToggle(), 1);
});

test('near right-roll fires the harpoon only after returning toward level', () => {
  const controller = createRollController();
  controller.update(roll(-6));
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), true);
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-6));
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), true);
});

test('a far right-roll that opens the menu does not fire the harpoon', () => {
  const controller = createRollController();
  controller.update(roll(-6));
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-31));
  assert.equal(controller.takeMenuToggle(), 1);
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-6));
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-14));
  controller.update(roll(-6));
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), true);
});

test('auto mode toggles auto thrust with a 15-degree left roll', () => {
  const controller = createRollController();
  controller.setMode('auto');
  controller.update(roll(10));
  assert.equal(controller.autoOn(), false);
  assert.equal(controller.takeAutoChange(), 0);
  controller.update(roll(16));
  assert.equal(controller.autoOn(), true);
  assert.equal(controller.takeAutoChange(), 1);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.autoThrust);
  controller.update(roll(0));
  assert.equal(controller.autoOn(), true);
  assert.equal(controller.thrustLevel(), HEAD_ROLL.autoThrust);
  controller.update(roll(16));
  assert.equal(controller.autoOn(), false);
  assert.equal(controller.takeAutoChange(), -1);
  assert.equal(controller.thrustLevel(), 0);
});

test('legacy constant mode names still select auto', () => {
  const controller = createRollController();
  assert.equal(controller.setMode('constant'), 'auto');
  controller.update(roll(16));
  assert.equal(controller.autoOn(), true);
  assert.equal(controller.constantOn(), true);
});

test('harpoon mode left roll does not fire; near right-roll still does', () => {
  const controller = createRollController();
  controller.setMode('harpoon');
  controller.update(roll(16), 600);
  assert.equal(controller.takeHarpoonFire(), false);
  controller.update(roll(-6));
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), true);
});

test('harpoon stays idle when firing is disabled', () => {
  const controller = createRollController();
  controller.update(roll(-6), 16, { harpoonEnabled: false });
  controller.update(roll(-1), 16, { harpoonEnabled: false });
  assert.equal(controller.takeHarpoonFire(), false);
});

test('configured roll sides can swap menu and locomotion', () => {
  const controller = createRollController({ menuRollSide: 'left', locomotionRollSide: 'right' });
  controller.update(roll(32));
  assert.equal(controller.takeMenuToggle(), 1);
  controller.update(roll(-16));
  assert.ok(controller.thrustLevel() > 0);
});

test('non-VR jump is allowed only while gravity is on and the flyer is grounded', () => {
  assert.equal(canJump({ vr: false, gravityOn: true, grounded: true, harpoonActive: false }), true);
  assert.equal(canJump({ vr: true, gravityOn: true, grounded: true, harpoonActive: false }), false);
  assert.equal(canJump({ vr: false, gravityOn: false, grounded: true, harpoonActive: false }), false);
  assert.equal(canJump({ vr: false, gravityOn: true, grounded: false, harpoonActive: false }), false);
  assert.equal(canJump({ vr: false, gravityOn: true, grounded: true, harpoonActive: true }), false);

  const jumped = applyJump({ vr: false, gravityOn: true, grounded: true, harpoonActive: false, verticalVelocity: 0, jumpSpeed: 8.5 });
  assert.equal(jumped.jumped, true);
  assert.equal(jumped.verticalVelocity, 8.5);
  assert.equal(jumped.grounded, false);

  const blocked = applyJump({ vr: false, gravityOn: true, grounded: false, harpoonActive: false, verticalVelocity: -4 });
  assert.equal(blocked.jumped, false);
  assert.equal(blocked.verticalVelocity, -4);
  assert.equal(blocked.grounded, false);
});

test('jump presses stay buffered briefly so a landing hop is immediate', () => {
  const until = queueJump(1000, 140);
  assert.equal(until, 1140);
  assert.equal(jumpBuffered(until, 1100), true);
  assert.equal(jumpBuffered(until, 1140), true);
  assert.equal(jumpBuffered(until, 1141), false);
});

test('ground probe treats a blocked downward step as standing on the ground', () => {
  assert.equal(groundedAfterProbe(10, 10, 0.25, 0.06), true);
  assert.equal(groundedAfterProbe(10, 9.75, 0.25, 0.06), false);
  assert.equal(groundedAfterProbe(10, 9.82, 0.25, 0.06), true);
});

test('only a short, still touch counts as a tap', () => {
  assert.equal(isTap(0, 80), true);
  assert.equal(isTap(12, 400), true);
  assert.equal(isTap(20, 80), false);
  assert.equal(isTap(0, 600), false);
});

test('near-vertical views ignore roll triggers', () => {
  const controller = createRollController();
  const pitch = 85 * Math.PI / 360;
  const steepLeft = multiply({ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }, roll(50));
  const steepRight = multiply({ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }, roll(-50));
  controller.update(steepLeft);
  assert.equal(controller.thrustLevel(), 0);
  controller.update(steepRight);
  assert.equal(controller.takeMenuToggle(), 0);
  controller.update(roll(-6));
  controller.update(steepRight);
  controller.update(roll(-1));
  assert.equal(controller.takeHarpoonFire(), false);
});
