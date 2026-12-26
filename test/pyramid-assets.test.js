const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const dir = path.join(__dirname, '..', 'assets', 'pyramid');
const rooms = ['exterior', 'nave', 'sieve', 'maat', 'crossing', 'conjunction', 'chimney', 'aqueduct'];
const quotes = ['threshold', 'vestibule', 'sieve', 'aqueduct', 'maat', 'silence', 'conjunction', 'crossing', 'chimney', 'apex'];
const materials = [
  'stone', 'stone-n', 'carved', 'carved-n', 'cream', 'alabaster', 'plaster', 'plaster-n',
  'obsidian', 'gold', 'floor-nave', 'floor-flag', 'floor-cream', 'floor-maat', 'vault', 'dome',
  'frieze', 'frieze-n', 'glyphs', 'glyphs-n', 'gilded', 'gilded-n', 'wings', 'wings-n', 'glass', 'sky'
];

function present(name) {
  const file = path.join(dir, name);
  assert.equal(fs.existsSync(file), true, name);
  assert.ok(fs.statSync(file).size > 50, name);
}

test('baked pyramid materials, inscription plates, and chamber packs are present', () => {
  materials.forEach((name) => present(name + '.webp'));
  quotes.forEach((id) => present('quote-' + id + '.webp'));
  present('props.room.gz');
  rooms.forEach((room) => {
    present(room + '.room.gz');
    present(room + '-probe.webp');
    present(room + '-light.webp');
  });
});

test('chamber packs are gzip meshes with a readable header', () => {
  rooms.concat('props').forEach((name) => {
    const raw = zlib.gunzipSync(fs.readFileSync(path.join(dir, name + '.room.gz')));
    const size = raw.readUInt32LE(0);
    const head = JSON.parse(raw.subarray(4, 4 + size).toString());
    assert.ok(head.groups.length > 0, name);
    assert.equal(head.min.length, 3, name);
    assert.equal(head.span.length, 3, name);
  });
});
