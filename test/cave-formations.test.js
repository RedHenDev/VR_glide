const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../cave-field');
const { caveFormations } = require('../cave-formations');

test('cave formations attach deterministically to an interior surface', () => {
  const previous = config.caveFormationChance;
  try {
    config.caveFormationChance = 1;
    const positions = new Float32Array([0, 0, 0, 0, 0, 20, 20, 0, 0]);
    const indices = new Uint32Array([0, 1, 2]);
    const field = { sample: (x, y) => y > -100 ? -1 : 1 };
    const formations = caveFormations(positions, indices, [0, -100, 0], field);
    assert.equal(formations.length, 1);
    assert.deepEqual(formations, caveFormations(positions, indices, [0, -100, 0], field));
    assert.ok(formations[0].normalY > 0.65);
  } finally {
    config.caveFormationChance = previous;
  }
});