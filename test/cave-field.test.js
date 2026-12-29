const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config, baseDensity, createField, surfaceHeight, canyonCenter, featureAt, spireAt, rockAt, landmarkArchAt, naturalArchAt, caveRibAt, applyConfig } = require('../cave-field');
const { strandAt } = require('../formation-field');

test('surface, caverns and openings are deterministic at distant coordinates', () => {
  applyConfig({ biomePreview: 0 });
  for (const index of [-100, -1, 0, 1, 100]) {
    const feature = featureAt(index);
    assert.equal(baseDensity(feature.x, feature.y + 200, feature.z), baseDensity(feature.x, feature.y + 200, feature.z));
    assert.ok(baseDensity(feature.x, feature.y + 200, feature.z) < 0);
    assert.ok(baseDensity(feature.x, feature.y - 5, feature.z) < 0);
    assert.ok(baseDensity(feature.x, -90, feature.z) < 0);
    for (let height = feature.y; height >= -100; height -= 4) {
      assert.ok(baseDensity(feature.x, height, feature.z) < 0);
    }
    const solidX = feature.x + 180;
    assert.ok(baseDensity(solidX, surfaceHeight(solidX, feature.z) - 10, feature.z) > 0);
  }
  applyConfig({ biomePreview: -1 });
});

test('localized edits carve and fill without changing distant points', () => {
  const field = createField();
  const distant = field.sample(1000, 500, 1000);
  field.addEdit({ mode: 'carve', x: 0, y: -300, z: 0, radius: 15 });
  assert.ok(field.sample(0, -300, 0) < 0);
  field.addEdit({ mode: 'fill', x: 0, y: 200, z: 55, radius: 12 });
  assert.ok(field.sample(0, 200, 55) > 0);
  assert.equal(field.sample(1000, 500, 1000), distant);
  assert.throws(() => field.addEdit({ mode: 'carve', x: 0, y: 0, z: 0, radius: -1 }), TypeError);
});

test('distributed entrances connect to underground chambers', () => {
  applyConfig({ biomePreview: 0 });
  for (const [gridX, gridZ] of [[-5, 3], [1, -2], [7, 9]]) {
    const x = gridX * 360;
    const z = gridZ * 360;
    assert.ok(baseDensity(x, surfaceHeight(x, z) - 5, z) < 0);
    assert.ok(baseDensity(x, -100, z) < 0);
  }
  applyConfig({ biomePreview: -1 });
});

test('terrain detail configuration changes a repeatable landscape', () => {
  const original = config.terrainDetailAmplitude;
  try {
    config.terrainDetailAmplitude = 0;
    const smooth = surfaceHeight(85, 140);
    config.terrainDetailAmplitude = 12;
    const detailed = surfaceHeight(85, 140);
    assert.notEqual(smooth, detailed);
    assert.equal(detailed, surfaceHeight(85, 140));
  } finally {
    config.terrainDetailAmplitude = original;
  }
});

test('procedural spires are deterministic and add substantial elevation', () => {
  const original = { spireChance: config.spireChance, spireHeight: config.spireHeight };
  try {
    config.spireChance = 1;
    const spire = spireAt(0, 0);
    const tall = surfaceHeight(spire.x, spire.z);
    config.spireHeight = 0;
    const base = surfaceHeight(spire.x, spire.z);
    assert.ok(tall - base > 100);
    assert.deepEqual(spireAt(2, -3), spireAt(2, -3));
  } finally {
    Object.assign(config, original);
  }
});

test('cave angularity changes rock profiles deterministically', () => {
  const original = config.caveAngularity;
  const originalRibs = config.caveRibChance;
  try {
    config.caveRibChance = 0;
    config.caveAngularity = 0;
    const rounded = baseDensity(24, -77, 42);
    config.caveAngularity = 0.9;
    const angular = baseDensity(24, -77, 42);
    assert.notEqual(rounded, angular);
    assert.equal(angular, baseDensity(24, -77, 42));
  } finally {
    config.caveAngularity = original;
    config.caveRibChance = originalRibs;
  }
});

test('cached cave columns preserve field values', () => {
  const field = createField();
  for (const [x, z] of [[0, 0], [100, -95], [-400, 720]]) {
    const ground = surfaceHeight(x, z);
    const column = field.prepareColumn(x, z);
    for (const y of [-150, -90, -30, 20, 100]) {
      assert.equal(field.sample(x, y, z), field.sample(x, y, z, ground, column));
    }
  }
});

test('arch thickness varies deterministically between landmarks', () => {
  const landmarks = Array.from({ length: 10 }, (_, index) => landmarkArchAt(index).thickness);
  const natural = Array.from({ length: 10 }, (_, index) => naturalArchAt(index, 2).thickness);
  assert.ok(Math.max(...landmarks) > Math.min(...landmarks) * 1.5);
  assert.ok(Math.max(...natural) > Math.min(...natural) * 1.5);
  assert.equal(landmarks[4], landmarkArchAt(4).thickness);
});

test('cave ribs add stone while preserving the chamber center', () => {
  const original = config.caveRibChance;
  try {
    config.caveRibChance = 1;
    const rib = caveRibAt(0, 0, 0);
    const point = strandAt(rib, 0, 0, config.archTwist, config.archThicknessScale);
    assert.ok(baseDensity(point.x, point.y, point.z) > 0);
    assert.ok(baseDensity(0, -100, 0) < 0);
    config.caveRibChance = 0;
    assert.ok(baseDensity(point.x, point.y, point.z) < 0);
  } finally {
    config.caveRibChance = original;
  }
});

test('rock scatter is deterministic and includes varied sizes', () => {
  const rocks = [];
  for (let x = -5; x <= 5; x++) {
    for (let z = -5; z <= 5; z++) {
      const rock = rockAt(x, z);
      if (rock) rocks.push(rock);
    }
  }
  assert.ok(rocks.length > 10);
  assert.ok(Math.max(...rocks.map((rock) => rock.scaleX)) > Math.min(...rocks.map((rock) => rock.scaleX)) * 2);
  assert.deepEqual(rockAt(1, 2), rockAt(1, 2));
});

test('moss grows on scattered rocks and can be disabled', () => {
  const originalChance = config.mossChance;
  const originalEnabled = config.mossEnabled;
  try {
    config.mossEnabled = true;
    config.mossChance = 1;
    const mossy = [];
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const rock = rockAt(x, z);
        if (rock) mossy.push(rock);
      }
    }
    assert.ok(mossy.length > 0);
    assert.ok(mossy.every((rock) => rock.moss));
    assert.deepEqual(rockAt(1, 2), rockAt(1, 2));
    config.mossChance = 0;
    const bare = rockAt(1, 2);
    if (bare) assert.equal(bare.moss, false);
    config.mossEnabled = false;
    config.mossChance = 1;
    const disabled = rockAt(1, 2);
    if (disabled) assert.equal(disabled.moss, false);
  } finally {
    config.mossChance = originalChance;
    config.mossEnabled = originalEnabled;
  }
});

test('feature controls change arches and cave entrances', () => {
  const original = { archChance: config.archChance, archTwist: config.archTwist, caveEntranceChance: config.caveEntranceChance };
  try {
    const feature = featureAt(0);
    const archZ = feature.z + 35;
    const archX = canyonCenter(archZ);
    const archY = surfaceHeight(archX, archZ) + 40;
    config.archChance = 1;
    config.archTwist = 0;
    const plain = baseDensity(archX - 80, archY, archZ + 5);
    config.archTwist = 0.5;
    const twisted = baseDensity(archX - 80, archY, archZ + 5);
    config.archChance = 0;
    const noArch = baseDensity(archX - 80, archY, archZ + 5);
    assert.notEqual(plain, twisted);
    assert.ok(twisted > 0 && noArch < 0);
    const opening = featureAt(1);
    config.caveEntranceChance = 1;
    assert.ok(baseDensity(opening.x, opening.y - 5, opening.z) < 0);
    config.caveEntranceChance = 0;
    assert.ok(baseDensity(opening.x, opening.y - 5, opening.z) > 0);
  } finally {
    Object.assign(config, original);
  }
});