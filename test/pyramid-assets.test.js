const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'assets', 'pyramid');
const required = [
  'limestone-grey.png',
  'limestone-cream.png',
  'travertine.png',
  'slate-gold.png',
  'dome-geometry.png',
  'gold-brushed.png',
  'obsidian.png',
  'alabaster.png',
  'gothic-wall.png',
  'winged-relief.png',
  'lightmap-nave.png',
  'lincoln-imp.png',
  'inscription-01-threshold.png',
  'inscription-02-vestibule.png',
  'inscription-03-sieve.png',
  'inscription-04-aqueduct.png',
  'inscription-05-maat.png',
  'inscription-06-silence.png',
  'inscription-07-conjunction.png',
  'inscription-08-crossing.png',
  'inscription-09-chimney.png',
  'inscription-10-apex.png'
];

test('baked pyramid textures and inscription plates are present', () => {
  required.forEach((name) => {
    const file = path.join(dir, name);
    assert.equal(fs.existsSync(file), true, name);
    assert.ok(fs.statSync(file).size > 1000, name);
  });
});
