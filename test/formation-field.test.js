const { test } = require('node:test');
const assert = require('node:assert/strict');
const { strandCount, strandAt, archDensity, knotStrandAt, knotStrandEnd, knotStrandRadius, knotDensity } = require('../formation-field');

test('knotted strands are deterministic and occupy the shared density field', () => {
  const arch = { x: 10, y: 30, z: -20, radiusX: 82, radiusY: 76, thickness: 15, phase: 0.7 };
  const angle = 0.8;
  const points = [];
  for (let strand = 0; strand < strandCount; strand++) {
    const point = strandAt(arch, angle, strand, 0.9, 1);
    assert.deepEqual(point, strandAt(arch, angle, strand, 0.9, 1));
    assert.ok(archDensity(arch, point.x, point.y, point.z, 0.9, 1) > 0);
    points.push(point);
  }
  assert.notDeepEqual(points[0], points[1]);
  assert.notEqual(strandAt(arch, angle, 0, 0.9, 1).thickness, strandAt(arch, angle + 1, 0, 0.9, 1).thickness);
});

test('optimized arch density matches the shared strand geometry', () => {
  const arch = { x: 10, y: 30, z: -20, radiusX: 82, radiusY: 76, thickness: 15, phase: 0.7 };
  for (const [x, y, z] of [[40, 90, -15], [-50, 20, -8], [90, 42, -31]]) {
    const angle = Math.atan2((y - arch.y) / arch.radiusY, (x - arch.x) / arch.radiusX);
    let expected = -Infinity;
    for (let strand = 0; strand < strandCount; strand++) {
      const point = strandAt(arch, angle, strand, 0.9, 1);
      const radial = Math.hypot((x - point.x) * arch.radiusY / arch.radiusX, y - point.y);
      const striation = 1.2 * Math.sin(angle * 13 + strand * 2 + arch.phase) * Math.sin((z - arch.z) * 0.18 + angle * 5);
      expected = Math.max(expected, point.thickness - Math.hypot(radial, z - point.z) + striation);
    }
    assert.ok(Math.abs(archDensity(arch, x, y, z, 0.9, 1) - expected) < 1e-10);
  }
});

test('vertical stone knots share deterministic strands with their density field', () => {
  const knot = { x: 10, y: 80, z: -30, radius: 25, height: 130, thickness: 11, phase: 0.4 };
  const points = [];
  for (let strand = 0; strand < strandCount; strand++) {
    const point = knotStrandAt(knot, 0.5, strand);
    assert.ok(knotDensity(knot, point.x, point.y, point.z) > 0);
    assert.deepEqual(point, knotStrandAt(knot, 0.5, strand));
    points.push(point);
  }
  assert.notDeepEqual(points[0], points[1]);
  assert.ok(knotStrandEnd(knot, 2) < knotStrandEnd(knot, 1));
  assert.equal(knotStrandRadius(knot, knotStrandEnd(knot, 0), 0), 0);
  assert.ok(knotStrandRadius(knot, 0.5, 0) > 0);
  assert.equal(knotDensity(knot, knot.x, knot.y - 1, knot.z), -Infinity);
});