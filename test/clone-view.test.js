const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TRANSITION_MS, actionAllowed, transition, dampAngle, viewAngles, wrapAngle } = require('../clone-view');

test('clone transition peaks at the midpoint swap and settles', () => {
  const start = transition(0);
  const mid = transition(TRANSITION_MS / 2);
  const end = transition(TRANSITION_MS);
  assert.equal(start.amount, 0);
  assert.equal(start.swapped, false);
  assert.ok(mid.amount > 0.99);
  assert.equal(mid.swapped, true);
  assert.ok(end.amount < 1e-9);
  assert.equal(end.done, true);
});

test('clone view blocks flight actions and keeps exit actions', () => {
  ['mode-manual', 'mode-auto', 'mode-harpoon', 'gravity', 'reset'].forEach((choice) => {
    assert.equal(actionAllowed(choice), false);
  });
  ['release', 'close', 'map', 'follow', 'voice'].forEach((choice) => assert.equal(actionAllowed(choice), true));
});

test('view angles match the camera forward axis', () => {
  assert.ok(Math.abs(viewAngles(0, 0, -1).yaw) < 1e-9);
  assert.ok(Math.abs(viewAngles(-1, 0, 0).yaw - Math.PI / 2) < 1e-9);
  assert.ok(viewAngles(0, 1, -1).pitch > 0);
  const turned = dampAngle(3.1, -3.1, 5, 0.05);
  assert.ok(turned > 3.1);
  assert.ok(Math.abs(wrapAngle(Math.PI * 2 + 0.2) - 0.2) < 1e-9);
});

test('minimap overlay no longer repeats the banner readouts', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /minimap-coords|minimap-link/);
  assert.match(html, /clone-view\.js/);
  assert.match(html, /id="clone-view-exit"/);
});
