const { test } = require('node:test');
const assert = require('node:assert/strict');
const { orientation, createRollController, panelPlacement } = require('../flight-controls');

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

test('left roll toggles thrust and right roll toggles brake after a hold', () => {
  const controller = createRollController();
  assert.ok(orientation(roll(50)).roll > 40);
  assert.ok(orientation(roll(-50)).roll < -40);
  assert.equal(controller.update(roll(50), 0), null);
  assert.equal(controller.update(roll(50), 299), null);
  assert.equal(controller.update(roll(50), 300), 'thrust');
  assert.equal(controller.update(roll(-50), 900), null);
  assert.equal(controller.update(roll(0), 901), null);
  assert.equal(controller.update(roll(-50), 1000), null);
  assert.equal(controller.update(roll(-50), 1300), 'brake');
});

test('brief rolls, reversals, and near-vertical views do not toggle', () => {
  const controller = createRollController();
  assert.equal(controller.update(roll(50), 0), null);
  assert.equal(controller.update(roll(0), 100), null);
  assert.equal(controller.update(roll(-50), 200), null);
  assert.equal(controller.update(roll(50), 500), null);
  const pitch = 85 * Math.PI / 360;
  const steep = multiply({ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }, roll(50));
  assert.equal(controller.update(steep, 1000), null);
  assert.equal(controller.update(steep, 1400), null);
});

test('roll directions remain distinct when looking sideways', () => {
  const yaw = 90 * Math.PI / 360;
  const turn = { x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) };
  assert.ok(orientation(multiply(turn, roll(50))).roll > 40);
  assert.ok(orientation(multiply(turn, roll(-50))).roll < -40);
});

test('VR panel is slightly above eye level and in front of the viewer', () => {
  const placement = panelPlacement({ x: 2, y: 1.4, z: 3 }, { x: 1, y: -0.5, z: 0 });
  assert.ok(Math.abs(placement.position.x - 3.8) < 1e-10);
  assert.ok(Math.abs(placement.position.y - 1.58) < 1e-10);
  assert.ok(Math.abs(placement.position.z - 3) < 1e-10);
  assert.ok(Math.abs(placement.yaw + Math.PI / 2) < 1e-10);
  assert.deepEqual(panelPlacement({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).position, { x: 0, y: 0.18, z: -1.8 });
});