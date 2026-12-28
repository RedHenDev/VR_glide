const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, apply } = require('../landscape-config');
const { config, applyConfig, rockAt, mossAt } = require('../cave-field');
const { buildChunk } = require('../cave-mesh');

test('landscape.config.txt parses mapped keys and presence defaults', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'landscape.config.txt'), 'utf8');
  const parsed = parse(text);
  assert.equal(parsed.rocksEnabled, true);
  assert.equal(parsed.mossEnabled, true);
  assert.equal(parsed.treesEnabled, true);
  assert.equal(parsed.vinesEnabled, true);
  assert.equal(parsed.caveFormationsEnabled, true);
  assert.equal(parsed.rockChance, config.rockChance);
  assert.equal(parsed.chunkSize, config.chunkSize);
  assert.equal(parsed.mountainHeight, config.mountainHeight);
  assert.equal(parsed.cliffHeight, config.cliffHeight);
  assert.equal(parsed.broadAmplitude, undefined);
});

test('presence flags accept true false on off and 1 0', () => {
  const parsed = parse(`
    [presence]
    rocks = off
    moss = false
    trees = 0
    vines = on
    caveFormations = 1
  `);
  assert.equal(parsed.rocksEnabled, false);
  assert.equal(parsed.mossEnabled, false);
  assert.equal(parsed.treesEnabled, false);
  assert.equal(parsed.vinesEnabled, true);
  assert.equal(parsed.caveFormationsEnabled, true);
});

test('apply writes parsed landscape values onto world config', () => {
  const target = { ...config };
  apply(target, '[rocks]\nchance = 0.2\n[presence]\ntrees = false\n');
  assert.equal(target.rockChance, 0.2);
  assert.equal(target.treesEnabled, false);
  assert.equal(target.rocksEnabled, true);
});

test('disabled presence flags omit rocks moss trees vines and cave formations', () => {
  const previous = {
    rocksEnabled: config.rocksEnabled,
    mossEnabled: config.mossEnabled,
    treesEnabled: config.treesEnabled,
    vinesEnabled: config.vinesEnabled,
    caveFormationsEnabled: config.caveFormationsEnabled
  };
  try {
    applyConfig({
      rocksEnabled: false,
      mossEnabled: false,
      treesEnabled: false,
      vinesEnabled: false,
      caveFormationsEnabled: false
    });
    assert.equal(rockAt(0, 0), null);
    assert.equal(mossAt(0, 0), null);
    const chunk = buildChunk([0, 0, 0], 96, 12);
    assert.deepEqual(chunk.rocks, []);
    assert.deepEqual(chunk.plants, []);
  } finally {
    applyConfig(previous);
  }
});
