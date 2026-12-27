const { test } = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
const { createServer } = require('../server');

function once(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}

test('relays player movement, existing players, and departures', async (context) => {
  const { server, io } = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://localhost:${server.address().port}`;
  const first = connect(url);
  const second = connect(url);
  const third = connect(url, { autoConnect: false });
  context.after(() => {
    first.disconnect();
    second.disconnect();
    third.disconnect();
    io.close();
  });

  await Promise.all([once(first, 'connect'), once(second, 'connect')]);
  const state = { position: { x: 50000, y: -300, z: -90000 }, rotation: { x: 4, y: 5, z: 6 }, name: 'Swift Kite' };
  const moved = once(second, 'player-moved');
  first.emit('move', state);
  assert.deepEqual(await moved, { id: first.id, ...state });

  const knock = { kind: 'knock', dir: { x: 0, y: 1, z: 0 }, force: 5, seq: 2, cause: 'harpoon' };
  const knocked = once(second, 'knock');
  first.emit('knock', { to: second.id, ...knock });
  assert.deepEqual(await knocked, { id: first.id, ...knock });

  const players = once(third, 'players');
  third.connect();
  assert.deepEqual(await players, { [first.id]: state });

  const id = first.id;
  const left = once(second, 'player-left');
  first.disconnect();
  assert.equal(await left, id);
});