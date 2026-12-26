const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'assets', 'pyramid');
const required = [
  'limestone-grey.png',
  'limestone-grey-nrm.png',
  'limestone-cream.png',
  'limestone-cream-nrm.png',
  'travertine.png',
  'travertine-nrm.png',
  'slate-gold.png',
  'slate-gold-rough.png',
  'slate-gold-metal.png',
  'dome-geometry.png',
  'gold-brushed.png',
  'gold-brushed-nrm.png',
  'obsidian.png',
  'obsidian-nrm.png',
  'alabaster.png',
  'alabaster-nrm.png',
  'gothic-wall.png',
  'gothic-wall-nrm.png',
  'winged-relief.png',
  'winged-relief-nrm.png',
  'lightmap-nave.png',
  'lincoln-imp.png',
  'lincoln-imp.bin',
  'lincoln-imp.json',
  'grotesque.bin',
  'grotesque.json',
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

test('baked pyramid PBR textures, sculpted stone meshes, and inscription plates are present', () => {
  required.forEach((name) => {
    const file = path.join(dir, name);
    assert.equal(fs.existsSync(file), true, name);
    assert.ok(fs.statSync(file).size > 50, name);
  });
});

test('sculpted Lincoln Imp and grotesque binary meshes have valid headers and vertex data', () => {
  ['lincoln-imp', 'grotesque'].forEach((name) => {
    const buf = fs.readFileSync(path.join(dir, `${name}.bin`));
    const verts = buf.readUInt32LE(0);
    const indices = buf.readUInt32LE(4);
    assert.ok(verts > 1000, `${name} vertex count`);
    assert.ok(indices > 3000 && indices % 3 === 0, `${name} triangle indices`);
    assert.equal(buf.length, 8 + verts * 36 + indices * 4, `${name} exact binary byte length`);
  });
});
