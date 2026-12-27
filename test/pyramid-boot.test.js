const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('pyramid stays hidden until seed 123 flies the tunnel gate', () => {
  const app = read('app.js');
  const html = read('index.html');
  const readme = read('README.md');
  const world = read('pyramid-world.js');

  assert.match(app, /function ensurePyramid\(/);
  assert.match(app, /const PYRAMID_SEED = '123'/);
  assert.match(app, /function placeTunnelGate\(/);
  assert.match(app, /function crossTunnelGate\(/);
  assert.doesNotMatch(app, /if \(world && world\.ready\) \{\s*ensurePyramid\(\);/);
  assert.match(app, /if \(event\.code === 'KeyP'\) action\('pyramid'\);/);
  assert.match(app, /if \(name === 'pyramid'\) \{/);
  assert.match(app, /warpTo\('exterior'\);/);
  assert.match(app, /pendingWarp = name;/);
  assert.match(app, /pyramid\.load\(WARP_PACK\[name\] \|\| 'exterior'\)/);
  assert.match(app, /if \(bootParams\.get\('warp'\)\) warpTo\(bootParams\.get\('warp'\)\);/);
  assert.doesNotMatch(app, /PRESS P TO RAISE THE PYRAMID/);
  assert.doesNotMatch(html, /Press P to raise/);
  assert.match(html, /Seed 123 reveals a tunnel gate/);
  assert.match(readme, /only on seed \*\*123\*\*/);
  assert.match(world, /The approach first, then every chamber in walking order/);
});
