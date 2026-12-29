const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, apply } = require('../landscape-config');
const { config, applyConfig, rockAt, surfaceHeight, canyonCenter } = require('../cave-field');
const { buildChunk } = require('../cave-mesh');
const { desiredChunks } = require('../streaming-plan');

test('landscape.config.txt parses mapped keys', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'landscape.config.txt'), 'utf8');
  const parsed = parse(text);
  assert.equal(typeof parsed.rocksEnabled, 'boolean');
  assert.equal(typeof parsed.mossEnabled, 'boolean');
  assert.equal(typeof parsed.treesEnabled, 'boolean');
  assert.equal(typeof parsed.vinesEnabled, 'boolean');
  assert.equal(typeof parsed.caveFormationsEnabled, 'boolean');
  assert.equal(parsed.rockChance, config.rockChance);
  assert.ok(Number.isFinite(parsed.chunkSize));
  assert.equal(parsed.generatedChunkRadius, config.generatedChunkRadius);
  assert.equal(parsed.mountainHeight, config.mountainHeight);
  assert.equal(parsed.cliffHeight, config.cliffHeight);
  assert.ok(Number.isFinite(parsed.terrainBroadAmplitude));
  assert.equal(parsed.terrainBroadScale, config.terrainBroadScale);
  assert.equal(parsed.terrainMidAmplitude, config.terrainMidAmplitude);
  assert.equal(parsed.terrainMidScale, config.terrainMidScale);
  assert.equal(parsed.terrainRidgeAmplitude, config.terrainRidgeAmplitude);
  assert.equal(parsed.terrainRidgeScale, config.terrainRidgeScale);
  assert.equal(parsed.mountainScale, config.mountainScale);
  assert.equal(parsed.mountainPower, config.mountainPower);
  assert.equal(parsed.mountainThreshold, config.mountainThreshold);
  assert.equal(parsed.canyonAmplitude, config.canyonAmplitude);
  assert.equal(parsed.canyonFrequency, config.canyonFrequency);
  assert.equal(parsed.canyonHarmonic, config.canyonHarmonic);
  assert.equal(parsed.canyonHarmonicFrequency, config.canyonHarmonicFrequency);
  assert.equal(parsed.cliffInner, config.cliffInner);
  assert.equal(parsed.cliffOuter, config.cliffOuter);
  assert.equal(parsed.biomeCellSize, config.biomeCellSize);
  assert.equal(parsed.biomeSpawnRadius, config.biomeSpawnRadius);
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
    const chunk = buildChunk([0, 0, 0], 96, 12);
    assert.deepEqual(chunk.rocks, []);
    assert.deepEqual(chunk.plants, []);
  } finally {
    applyConfig(previous);
  }
});

test('formerly hardcoded landscape keys change terrain generation', () => {
  const previous = { ...config };
  const height = () => surfaceHeight(80, 140);
  const canyon = () => canyonCenter(220);
  try {
    const baselineHeight = height();
    const baselineCanyon = canyon();
    const mutations = [
      ['terrainBroadAmplitude', 0, height, baselineHeight],
      ['terrainBroadScale', 80, height, baselineHeight],
      ['terrainMidAmplitude', 0, height, baselineHeight],
      ['terrainMidScale', 40, height, baselineHeight],
      ['terrainRidgeAmplitude', 0, height, baselineHeight],
      ['terrainRidgeScale', 30, height, baselineHeight],
      ['mountainScale', 80, height, baselineHeight],
      ['mountainPower', 3, height, baselineHeight],
      ['mountainThreshold', 0.9, height, baselineHeight],
      ['cliffInner', 4, height, baselineHeight],
      ['cliffOuter', 20, height, baselineHeight],
      ['canyonAmplitude', 80, canyon, baselineCanyon],
      ['canyonFrequency', 0.02, canyon, baselineCanyon],
      ['canyonHarmonic', 40, canyon, baselineCanyon],
      ['canyonHarmonicFrequency', 0.03, canyon, baselineCanyon]
    ];
    for (const [key, value, sample, baseline] of mutations) {
      applyConfig(previous);
      applyConfig({ [key]: value });
      assert.notEqual(sample(), baseline, key);
    }
  } finally {
    applyConfig(previous);
  }
});

test('turning rocks off removes mossy ground rocks too', () => {
  const previous = {
    rocksEnabled: config.rocksEnabled,
    mossEnabled: config.mossEnabled,
    caveFormationsEnabled: config.caveFormationsEnabled
  };
  try {
    applyConfig({ rocksEnabled: false, mossEnabled: true, caveFormationsEnabled: false });
    let groundRocks = 0;
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        groundRocks += buildChunk([x * 96, 0, z * 96], 96, 12).rocks.filter((rock) => typeof rock.normalY !== 'number').length;
      }
    }
    assert.equal(groundRocks, 0);
  } finally {
    applyConfig(previous);
  }
});

test('generatedChunkRadius grows the streamed terrain area', () => {
  const target = { ...config };
  apply(target, '[streaming]\ngeneratedChunkRadius = 5\n');
  assert.equal(target.generatedChunkRadius, 5);
  assert.equal(target.visibleChunkRadius, 5);
  assert.equal(target.prefetchChunkRadius, 6);
  assert.equal(target.retainChunkRadius, 7);
  assert.ok(target.horizonChunkRadius >= 14);
  const small = desiredChunks([0, 0, 0], { ...config, prefetchChunkRadius: 4, prefetchVerticalRadius: config.prefetchVerticalRadius });
  const large = desiredChunks([0, 0, 0], target);
  assert.ok(large.size > small.size);
});
