const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRockPixels, addRockDetail } = require('../world-materials');

test('procedural stone texture is deterministic and varied', () => {
  const first = createRockPixels(32);
  const second = createRockPixels(32);
  assert.deepEqual(first, second);
  assert.equal(first.length, 32 * 32 * 4);
  assert.ok(new Set(first.filter((value, index) => index % 4 === 0)).size > 20);
  assert.ok(first.filter((value, index) => index % 4 === 3).every((value) => value === 255));
});

test('stone shader uses world-space projection and slope-aware moss', () => {
  const shader = { uniforms: {}, vertexShader: '#include <worldpos_vertex>', fragmentShader: '#include <map_fragment>' };
  const texture = { value: {} };
  const remap = { value: {} };
  const mossTexture = { value: {} };
  addRockDetail(shader, texture, remap, mossTexture);
  assert.equal(shader.uniforms.geologyMap, texture);
  assert.equal(shader.uniforms.geologyRemap, remap);
  assert.equal(shader.uniforms.mossMap, mossTexture);
  assert.match(shader.vertexShader, /geologyPosition/);
  assert.match(shader.fragmentShader, /surfaceNormal/);
  assert.match(shader.fragmentShader, /broadStone/);
  assert.match(shader.fragmentShader, /moss/);
  assert.match(shader.vertexShader, /mossMask/);
  assert.match(shader.fragmentShader, /vMossMask/);
});