const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const GlideStreaming = require('../streaming-plan');
const { config } = require('../cave-field');

let component;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../cave-world.js'), 'utf8'), {
  AFRAME: { registerComponent(name, definition) { component = definition; } },
  GlideStreaming,
  performance: { now: () => 0 }
});

test('missing visible cave chunks get a bounded proxy before detail', () => {
  const messages = [];
  const world = {
    inFlight: null, failed: false, lastCenter: '0,0,0', center: [0, 0, 0],
    horizonCenter: [0, 0, 0], ready: true, underground: 1, config,
    size: config.chunkSize, cells: config.cellsPerChunk, direction: [0, 0, -1],
    chunks: new Map(), proxies: new Map(), revisions: new Map(), editRevision: 0,
    edits: [], coreReady: () => true,
    desired: new Map([['0,0,0', { key: '0,0,0', coordinates: [0, 0, 0] }]]),
    worker: { postMessage(message) { messages.push(message); } }
  };
  component.requestNext.call(world);
  assert.equal(messages[0].type, 'proxy');
  assert.equal(messages[0].cells, config.cellsPerChunk);
  world.inFlight = null;
  world.proxies.set('0,0,0', { active: true, opacity: 1 });
  component.requestNext.call(world);
  assert.equal(messages[1].type, undefined);
  assert.equal(messages[1].cells, config.cellsPerChunk);
  world.inFlight = null;
  world.proxies.set('1,0,0', { active: true, opacity: 1 });
  world.proxies.delete('0,0,0');
  world.proxies.set('2,0,0', { active: true, opacity: 1 });
  component.requestNext.call(world);
  assert.equal(messages[2].type, undefined);
});

test('proxy and detailed chunk fades use complementary pixel thresholds', () => {
  const material = { clone: () => ({}), onBeforeCompile: () => {} };
  const chunk = { mesh: {}, proxy: { mesh: {} }, rocks: [], opacity: 0 };
  const world = { material, transitions: new Map(), setChunkOpacity: component.setChunkOpacity };
  component.fadeChunk.call(world, '0,0,0', chunk, 1, false);
  const detail = { fragmentShader: '#include <color_fragment>' };
  const proxy = { fragmentShader: '#include <color_fragment>' };
  chunk.mesh.material.onBeforeCompile(detail);
  chunk.proxy.mesh.material.onBeforeCompile(proxy);
  assert.match(detail.fragmentShader, /opacity <= fadeThreshold/);
  assert.match(proxy.fragmentShader, /opacity > fadeThreshold/);
});

test('empty visible chunks replace fallback coverage immediately', () => {
  const chunk = { mesh: null, rocks: [], opacity: 0 };
  const world = { setChunkOpacity: component.setChunkOpacity, coverageDirty: false };
  component.fadeChunk.call(world, '0,0,0', chunk, 1, false);
  assert.equal(chunk.opacity, 1);
  assert.equal(world.coverageDirty, true);
});

test('visible chunks take priority over non-urgent horizon refreshes', () => {
  const messages = [];
  const world = {
    inFlight: null, failed: false, lastCenter: '2,0,0', center: [2, 0, 0],
    horizonCenter: [0, 0, 0], ready: true, config, size: config.chunkSize,
    cells: config.cellsPerChunk, direction: [0, 0, -1], chunks: new Map(),
    revisions: new Map(), editRevision: 0, edits: [], coreReady: () => true,
    desired: new Map([['2,0,0', { key: '2,0,0', coordinates: [2, 0, 0] }]]),
    worker: { postMessage(message) { messages.push(message); } }
  };
  component.requestNext.call(world);
  assert.equal(messages[0].key, '2,0,0');
  assert.equal(messages[0].type, undefined);
  world.inFlight = null;
  world.center = [4, 0, 0];
  world.lastCenter = '4,0,0';
  component.requestNext.call(world);
  assert.equal(messages[1].type, 'horizon');
});