const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readPngSize(filePath) {
  const buffer = fs.readFileSync(filePath);
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('Falcon slice strip is a 32-layer 96px sheet', () => {
  const filePath = path.join(__dirname, '..', 'assets', 'falcon-slices.png');
  const size = readPngSize(filePath);
  assert.equal(size.height, 96);
  assert.equal(size.width, 96 * 32);
});

test('Falcon mid slices keep the nose pointing down', () => {
  const { spawnSync } = require('node:child_process');
  const filePath = path.join(__dirname, '..', 'assets', 'falcon-slices.png');
  const script = `
from PIL import Image
import numpy as np, sys
im = Image.open(sys.argv[1])
sl = np.array(im.crop((8*96, 0, 9*96, 96)))
op = sl[..., 3] > 0
cyan = (sl[..., 2] > 170) & (sl[..., 1] > 130) & (sl[..., 0] < 170) & op
ys, _ = np.where(op)
cy, _ = np.where(cyan)
print(int(ys.min()), int(ys.max()), int(cy.min()), int(cy.max()), int(op[:24].sum()), int(op[72:].sum()))
`;
  const result = spawnSync('python3', ['-c', script, filePath], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const [ymin, ymax, cyanMin, cyanMax, topOcc, bottomOcc] = result.stdout.trim().split(/\s+/).map(Number);
  assert.ok(cyanMax < 36, 'engine glow should sit on the aft/top edge');
  assert.ok(cyanMin < 28, 'engine glow should start near the aft edge');
  assert.ok(bottomOcc > topOcc, 'mandibles should occupy the lower/nose edge');
  assert.ok(ymax > 80, 'nose should reach the bottom of the slice');
  assert.ok(ymin < 20, 'stern should reach the top of the slice');
});
