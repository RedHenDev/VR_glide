const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('pyramid rises with the world and P warps to the approach', () => {
  const app = read('app.js');
  const html = read('index.html');
  const readme = read('README.md');
  const world = read('pyramid-world.js');

  assert.match(app, /function ensurePyramid\(/);
  assert.match(app, /if \(world && world\.ready\) \{\s*ensurePyramid\(\);/);
  assert.match(app, /if \(event\.code === 'KeyP'\) action\('pyramid'\);/);
  assert.match(app, /if \(name === 'pyramid'\) warpTo\('exterior'\);/);
  assert.match(app, /pendingWarp = name;/);
  assert.match(app, /pyramid\.load\(WARP_PACK\[name\] \|\| 'exterior'\)/);
  assert.match(app, /if \(bootParams\.get\('warp'\)\) warpTo\(bootParams\.get\('warp'\)\);/);
  assert.doesNotMatch(app, /PRESS P TO RAISE THE PYRAMID/);
  assert.doesNotMatch(app, /RAISING THE PYRAMID/);
  assert.doesNotMatch(html, /Press P to raise/);
  assert.doesNotMatch(readme, /until you press \*\*P\*\*/);
  assert.match(html, /Press P to fly to its approach/);
  assert.match(readme, /It rises when the world loads/);
  assert.match(world, /The approach first, then every chamber in walking order/);
});
