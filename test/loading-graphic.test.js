const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { perlin2, heartbeat, landscapeHeight, cellFilled, setProgress } = require('../loading-graphic');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('perlin noise stays continuous and bounded', () => {
  const a = perlin2(1.25, 3.5);
  const b = perlin2(1.26, 3.5);
  assert.ok(Math.abs(a) <= 1.1);
  assert.ok(Math.abs(b) <= 1.1);
  assert.ok(Math.abs(a - b) < 0.08);
  assert.equal(perlin2(4, 7), perlin2(4, 7));
});

test('wireframe terrain samples stay in a usable height range', () => {
  for (let i = -20; i < 20; i++) {
    const height = landscapeHeight(i, i * 2, 2);
    assert.ok(Number.isFinite(height));
    assert.ok(Math.abs(height) <= 2.2);
    assert.ok(Math.abs(landscapeHeight(i + 1, i * 2, 2) - height) < 1);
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

test('more terrain surfaces fill in as loading progresses', () => {
  const count = (progress) => {
    let filled = 0;
    for (let x = -10; x < 10; x++) {
      for (let z = 0; z < 50; z++) if (cellFilled(x, z, progress)) filled++;
    }
    return filled;
  };
  assert.equal(count(0), 0);
  const quarter = count(0.25);
  const half = count(0.5);
  const most = count(0.75);
  assert.ok(quarter > 50 && quarter < half && half < most && most < 1000);
  assert.equal(count(1), 1000);
  assert.equal(setProgress(0.4), 0.4);
  assert.equal(setProgress(0.2), 0.4);
  assert.equal(setProgress(3), 1);
});

test('loading overlay keeps the status label and reports world progress', () => {
  const html = read('index.html');
  const world = read('cave-world.js');
  assert.match(html, /class="world-loading-label">SHAPING THE LANDSCAPE/);
  assert.match(html, /class="world-loading-hex"/);
  assert.match(html, /src="loading-graphic.js"/);
  assert.match(world, /setLoadingMessage\('WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.'\)/);
  assert.doesNotMatch(world, /this\.loading\.textContent = 'WORLD COULD NOT LOAD/);
  assert.match(world, /GlideLoadingGraphic\.setProgress\(/);
});

test('night sky controls stay available', () => {
  const html = read('index.html');
  assert.match(html, /data-action="night"/);
  assert.match(html, /data-action="day"/);
  assert.match(html, /background="color: #6ec9c4"/);
  assert.match(html, /defaultSky in vr.config.txt/);
});
