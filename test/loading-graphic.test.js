const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { perlin2, fbm, heartbeat, landscapeHeight, NIGHT_SKY } = require('../loading-graphic');

test('perlin noise stays continuous and bounded', () => {
  const a = perlin2(1.25, 3.5);
  const b = perlin2(1.26, 3.5);
  assert.ok(Math.abs(a) <= 1.1);
  assert.ok(Math.abs(b) <= 1.1);
  assert.ok(Math.abs(a - b) < 0.08);
  assert.equal(perlin2(4, 7), perlin2(4, 7));
});

test('fbm landscape samples stay in a usable height range', () => {
  for (let x = 0; x < 40; x++) {
    const height = landscapeHeight(x * 6, 12, 3.2, 40);
    assert.ok(Number.isFinite(height));
    assert.ok(Math.abs(height) <= 40);
    assert.ok(Math.abs(fbm(x * 0.1, 2.2)) <= 1.1);
    const next = landscapeHeight(x * 6 + 6, 12, 3.2, 40);
    assert.ok(Math.abs(next - height) < 12);
  }
});

test('heartbeat outline pulses in a double beat then rests', () => {
  const first = heartbeat(0.09);
  const second = heartbeat(0.26);
  const rest = heartbeat(0.7);
  assert.ok(first > 0.85);
  assert.ok(second > 0.45);
  assert.ok(second < first);
  assert.ok(rest < 0.08);
  assert.ok(heartbeat(1.17) > 0.85);
});

test('loading overlay keeps the status label when the world fails', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const world = fs.readFileSync(path.join(__dirname, '..', 'cave-world.js'), 'utf8');
  assert.match(html, /class="world-loading-label">SHAPING THE LANDSCAPE/);
  assert.match(html, /class="world-loading-hex"/);
  assert.match(html, /src="loading-graphic.js"/);
  assert.match(world, /setLoadingMessage\('WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.'\)/);
  assert.doesNotMatch(world, /this\.loading\.textContent = 'WORLD COULD NOT LOAD/);
});

test('loading sky colour is the shared night-sky background', () => {
  assert.equal(NIGHT_SKY.background, '#06101c');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /data-action="night"/);
  assert.match(html, /data-action="day"/);
  assert.match(html, /background="color: #000000"/);
});
