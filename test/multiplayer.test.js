const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { settings, seedFromInput, cleanPose, cleanKnock, joinPublicSky, generateName, cleanName, loadName, uniqueNames, ADJECTIVES, NOUNS } = require('../multiplayer');

const pose = { position: { x: 10, y: 75, z: 120 }, rotation: { x: 5, y: 90, z: 0 } };

test('fresh clients share a world; links override saved solo, custom relay and seed choices', () => {
  const values = {};
  const storage = { getItem: (key) => values[key] ?? null };
  const defaults = { server: 'public', seed: '0 0 0', worldSeed: 0 };
  assert.deepEqual(settings('', storage), defaults);
  values['glide-server'] = '';
  values['glide-seed'] = '42 7 9';
  assert.equal(settings('', storage).server, '');
  assert.equal(settings('', storage).worldSeed, seedFromInput('42 7 9'));
  assert.deepEqual(settings('?server=public&seed=', storage), defaults);
  assert.equal(settings('?server=http%3A%2F%2Flocalhost%3A3000', storage).server, 'http://localhost:3000');
  values['glide-server'] = 'https://relay.example.org';
  assert.equal(settings('', storage).server, values['glide-server']);
  assert.equal(settings('?server=', storage).server, '');
  assert.equal(settings('?seed=🌍🌊🌙', storage).worldSeed, seedFromInput('🌍🌊🌙'));
  assert.equal(settings('?seed=bad-input', storage).worldSeed, 0);
});

test('generated names use a short adjective and noun, and custom names stay bounded', () => {
  for (const word of [...ADJECTIVES, ...NOUNS]) {
    assert.match(word, /^[A-Za-z]{1,5}$/);
  }
  const name = generateName(() => 0);
  assert.equal(name, `${ADJECTIVES[0]} ${NOUNS[0]}`);
  assert.equal(cleanName('  Swift   Kite '), 'Swift Kite');
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('too-long-name-that-exceeds-limit'), null);
  assert.equal(cleanName('<script>'), null);
  const storage = { data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; } };
  const first = loadName(storage);
  assert.equal(loadName(storage), first);
  storage.setItem('glide-name', 'Custom Name');
  assert.equal(loadName(storage), 'Custom Name');
  const names = uniqueNames(12, (() => { let i = 0; return () => ((i++ * 17) % 97) / 97; })());
  assert.equal(new Set(names).size, 12);
});

test('only finite, bounded pose coordinates survive forwarding', () => {
  for (const x of [Infinity, NaN, '0', null, Number.MAX_SAFE_INTEGER]) {
    assert.equal(cleanPose({ ...pose, position: { ...pose.position, x } }), null);
  }
  assert.equal(cleanPose({ ...pose, rotation: { ...pose.rotation, z: -3601 } }), null);
  assert.equal(cleanPose(null), null);
  assert.deepEqual(cleanPose({ ...pose, id: 'other', rotation: { ...pose.rotation, extra: 9 } }), pose);
  assert.deepEqual(cleanPose({ ...pose, name: '  Swift Kite ' }), { ...pose, name: 'Swift Kite' });
  assert.deepEqual(cleanPose({ ...pose, name: '<bad>' }), pose);
});

test('harpoon knocks keep a unit direction and a bounded force', () => {
  const knock = { kind: 'knock', dir: { x: 0, y: 0, z: -2 }, force: 7.5, seq: 3 };
  assert.deepEqual(cleanKnock(knock), { kind: 'knock', dir: { x: 0, y: 0, z: -1 }, force: 7.5, seq: 3, cause: 'harpoon' });
  assert.equal(cleanKnock({ ...knock, cause: 'bump' }).cause, 'bump');
  assert.equal(cleanKnock({ ...knock, force: 0 }), null);
  assert.equal(cleanKnock({ ...knock, force: 80 }), null);
  assert.equal(cleanKnock({ ...knock, dir: { x: 0, y: 0, z: 0 } }), null);
  assert.equal(cleanKnock({ ...knock, seq: 1.5 }), null);
  assert.equal(cleanKnock(pose), null);
});

function pilot(t, seed) {
  const events = new EventEmitter();
  const relay = joinPublicSky(seed, {
    online: () => events.emit('online'),
    offline: () => events.emit('offline'),
    move: (id, state) => events.emit('move', id, state),
    leave: (id) => events.emit('leave', id),
    knock: (id, state) => events.emit('knock', id, state)
  });
  t.after(() => relay.disconnect());
  return { relay, events };
}

test('public room snapshots, validation, departures and reconnection', { timeout: 5000 }, async (t) => {
  const original = global.WebSocket;
  const connections = new EventEmitter();
  let ws;
  global.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor(url) { this.url = url; ws = this; connections.emit('open'); }
    send(data) { this.sent.push(JSON.parse(data)); }
    receive(frame) { this.onmessage({ data: JSON.stringify(frame) }); }
    close() { this.onclose?.(); }
  };
  t.after(() => { global.WebSocket = original; });
  const first = pilot(t, 0);
  const firstURL = ws.url;
  const { relay, events } = pilot(t, -1);
  assert.notEqual(ws.url, firstURL);
  first.relay.disconnect();
  ws.onopen();
  assert.deepEqual(ws.sent.pop(), { type: 'hello' });
  const self = { slug: 'self' }, peer = { slug: 'pilot' };
  const welcome = { type: 'welcome', self, peers: [self] };
  ws.receive(welcome);
  relay.move(pose);
  assert.equal(ws.sent.length, 0, 'no movement traffic while alone');
  ws.receive({ type: 'peer:join', peer });
  assert.deepEqual(ws.sent[0].to, ['pilot']);
  assert.deepEqual(ws.sent[0].payload, pose);
  relay.move(pose);
  assert.equal(ws.sent[1].to, '*');

  const moves = [];
  events.on('move', (...args) => moves.push(args));
  const message = { kind: 'message', from: peer.slug, payload: pose };
  ws.receive({ ...message, from: self.slug });
  ws.receive({ ...message, payload: { position: {} } });
  ws.receive(message);
  const knocks = [];
  events.on('knock', (...args) => knocks.push(args));
  const knock = { kind: 'knock', dir: { x: 1, y: 0, z: 0 }, force: 6, seq: 1, cause: 'harpoon' };
  relay.knock(peer.slug, knock);
  assert.deepEqual(ws.sent.at(-1).to, ['pilot']);
  assert.deepEqual(ws.sent.at(-1).payload, knock);
  ws.receive({ kind: 'message', from: peer.slug, payload: knock });
  ws.receive({ kind: 'message', from: peer.slug, payload: { ...knock, force: 99 } });
  assert.deepEqual(knocks, [[peer.slug, knock]]);
  const left = once(events, 'leave');
  ws.receive({ type: 'peer:leave', peer });
  assert.deepEqual(await left, [peer.slug]);
  ws.receive(message);
  assert.deepEqual(moves, [[peer.slug, pose]]);

  const newSocket = once(connections, 'open');
  const offline = once(events, 'offline');
  ws.close();
  await offline;
  await newSocket;
  ws.onopen();
  ws.receive({ ...welcome, peers: [self, peer] });
  assert.deepEqual(ws.sent[1].payload, pose);
  relay.disconnect();
  assert.equal(ws.onmessage, null);
  assert.equal(ws.onclose, null);
});

// Explicit opt-in: normal tests don't depend on availability of a public service.
test('live Open Rooms: late join, two-way movement and departure', {
  skip: process.env.GLIDE_LIVE_TEST !== '1', timeout: 20000
}, async (t) => {
  const seed = Math.floor(Math.random() * 2 ** 32);
  const first = pilot(t, seed);
  await once(first.events, 'online');
  first.relay.move(pose);
  const second = pilot(t, seed);
  const [, snapshot] = await once(second.events, 'move');
  assert.deepEqual(snapshot, pose);
  const moved = once(first.events, 'move');
  const next = { ...pose, position: { x: 50, y: 20, z: 6 } };
  second.relay.move(next);
  const [id, state] = await moved;
  assert.deepEqual(state, next);
  const left = once(first.events, 'leave');
  second.relay.disconnect();
  assert.deepEqual(await left, [id]);
});
