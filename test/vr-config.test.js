const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULTS, parse } = require('../vr-config');

test('vr.config.txt parses cleanly and matches built-in fallback defaults', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'vr.config.txt'), 'utf8');
  const parsed = parse(text);
  assert.deepEqual(parsed, DEFAULTS);
});

test('vr-config overrides valid values and falls back on invalid ones', () => {
  const parsed = parse(`
    [roll]
    menuRollSide = left
    locomotionRollSide = right
    menuTriggerDeg = 25
    [locomotion]
    defaultMode = harpoon
    manualDeadzoneDeg = 5
    harpoonRange = 1500
    [gravity]
    defaultGravity = on
    standSlopeDeg = 36
    [gaze]
    defaultQuickGaze = on
    quickDwellMs = 500
    [sky]
    defaultSky = night
    [voice]
    defaultVoiceVr = off
    defaultVoice = on
    [palette]
    accentColor = #112233
    panelBg = not-a-color
  `);
  assert.equal(parsed.menuRollSide, 'left');
  assert.equal(parsed.locomotionRollSide, 'right');
  assert.equal(parsed.menuTriggerDeg, 25);
  assert.equal(parsed.defaultMode, 'harpoon');
  assert.equal(parsed.manualDeadzoneDeg, 5);
  assert.equal(parsed.harpoonRange, 1500);
  assert.equal(parsed.defaultGravity, true);
  assert.equal(parsed.standSlopeDeg, 36);
  assert.equal(DEFAULTS.defaultGravity, true);
  assert.equal(DEFAULTS.standSlopeDeg, 42);
  assert.equal(parsed.defaultQuickGaze, true);
  assert.equal(parsed.quickDwellMs, 500);
  assert.equal(parsed.defaultSky, 'night');
  assert.equal(DEFAULTS.defaultSky, 'day');
  assert.equal(parsed.defaultVoiceVr, false);
  assert.equal(parsed.defaultVoice, true);
  assert.equal(DEFAULTS.defaultVoiceVr, true);
  assert.equal(DEFAULTS.defaultVoice, false);
  assert.equal(parsed.accentColor, '#112233');
  assert.equal(parsed.panelBg, DEFAULTS.panelBg);
  assert.equal(parse('defaultSky = twilight').defaultSky, 'day');
});

test('legacy constant keys and mode names parse as auto', () => {
  const parsed = parse(`
    defaultMode = constant
    constantTriggerDeg = 18
    constantResetDeg = 9
    constantThrust = 0.4
  `);
  assert.equal(parsed.defaultMode, 'auto');
  assert.equal(parsed.autoTriggerDeg, 18);
  assert.equal(parsed.autoResetDeg, 9);
  assert.equal(parsed.autoThrust, 0.4);
  assert.equal(DEFAULTS.defaultMode, 'manual');
  assert.equal(DEFAULTS.autoTriggerDeg, 15);
  assert.equal(DEFAULTS.harpoonRollDeg, 5);
  assert.equal(DEFAULTS.harpoonRollResetDeg, 2);
});

