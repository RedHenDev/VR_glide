const { test } = require('node:test');
const assert = require('node:assert/strict');
const { contourSegments, contourLevels, formatLocation, sampleGrid, mapRange, separation, headingTo, formatLink } = require('../topo-map');

function maxSegmentLength(segments) {
  return segments.reduce((max, seg) => Math.max(max, Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1])), 0);
}

function assertInsideMap(segments, width, height, pad = 0.01) {
  segments.forEach((seg) => {
    seg.forEach((point) => {
      assert.ok(point[0] >= -pad && point[0] <= width + pad, `x ${point[0]} out of map`);
      assert.ok(point[1] >= -pad && point[1] <= height + pad, `y ${point[1]} out of map`);
    });
  });
}

test('case 11 contour stays on the crossed cell edges', () => {
  const heights = [0.80, 0.79, 0.795, 0.20];
  const segments = contourSegments(heights, 2, 2, 80, 60, 0.5);
  assert.equal(segments.length, 1);
  assertInsideMap(segments, 80, 60);
  assert.ok(maxSegmentLength(segments) <= Math.hypot(80, 60) + 0.01);
  const [[ax, ay], [bx, by]] = segments[0];
  const onRight = (x) => Math.abs(x - 80) < 0.01;
  const onBottom = (y) => Math.abs(y - 60) < 0.01;
  assert.ok((onRight(ax) && onBottom(by)) || (onRight(bx) && onBottom(ay)));
});

test('smooth height fields keep every contour inside the map', () => {
  const cols = 24;
  const rows = 24;
  const heights = [];
  let minH = Infinity;
  let maxH = -Infinity;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const ht = 24 * Math.sin(i / 4) + 15 * Math.cos(j / 3.2) + 8 * Math.sin((i + j) / 2.4);
      heights.push(ht);
      if (ht < minH) minH = ht;
      if (ht > maxH) maxH = ht;
    }
  }
  const width = 640;
  const height = 480;
  const cellDiag = Math.hypot(width / (cols - 1), height / (rows - 1));
  contourLevels(minH, maxH).forEach((level) => {
    const segments = contourSegments(heights, cols, rows, width, height, level);
    assertInsideMap(segments, width, height);
    assert.ok(maxSegmentLength(segments) <= cellDiag + 0.01);
  });
});

test('saddle cells emit two contour segments', () => {
  const highDiag = contourSegments([1, 0, 0, 1], 2, 2, 40, 40, 0.5);
  const highOther = contourSegments([0, 1, 1, 0], 2, 2, 40, 40, 0.5);
  assert.equal(highDiag.length, 2);
  assert.equal(highOther.length, 2);
  assertInsideMap(highDiag, 40, 40);
  assertInsideMap(highOther, 40, 40);
});

test('bilinear samples stay between neighbouring grid heights', () => {
  const heights = [0, 10, 20, 30];
  assert.equal(sampleGrid(heights, 2, 2, 0, 0), 0);
  assert.equal(sampleGrid(heights, 2, 2, 1, 1), 30);
  assert.equal(sampleGrid(heights, 2, 2, 0.5, 0.5), 15);
});

test('location text rounds world coordinates', () => {
  assert.equal(formatLocation(0.4, 75.6, -12.2), 'X 0   Y 76   Z -12');
  assert.equal(formatLocation(-0.2, 75, 120), 'X 0   Y 75   Z 120');
});

test('map range stays close until the selected flyer needs more room', () => {
  const me = { x: 0, y: 75, z: 0 };
  assert.equal(mapRange(220, me, null), 220);
  assert.equal(mapRange(220, me, { x: 40, y: 80, z: 0 }), 220);
  assert.ok(mapRange(220, me, { x: 400, y: 80, z: 0 }) > 400);
});

test('link readout uses 3D distance and compass heading', () => {
  const me = { x: 0, y: 70, z: 0 };
  const north = { x: 0, y: 80, z: -30 };
  const east = { x: 40, y: 70, z: 0 };
  assert.equal(Math.round(separation(me, north)), 32);
  assert.equal(Math.round(headingTo(me, north)), 0);
  assert.equal(Math.round(headingTo(me, east)), 90);
  assert.equal(formatLink(separation(me, north), headingTo(me, north)), '32 M   HDG N 000°');
  assert.equal(formatLink(separation(me, east), headingTo(me, east)), '40 M   HDG E 090°');
});
