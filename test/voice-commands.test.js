const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchCommand, normalize, createListener } = require('../voice-commands');

test('voice phrases map to the first command set', () => {
  assert.equal(normalize(' Gravity, ON! '), 'gravity on');
  assert.equal(matchCommand('menu'), 'menu');
  assert.equal(matchCommand('open the map'), 'map');
  assert.equal(matchCommand('close'), 'close');
  assert.equal(matchCommand('close menu'), 'close');
  assert.equal(matchCommand('harp'), 'harpoon');
  assert.equal(matchCommand('harpoon'), 'harpoon');
  assert.equal(matchCommand('gravity on'), 'gravity-on');
  assert.equal(matchCommand('please turn gravity off'), 'gravity-off');
  assert.equal(matchCommand('thrust'), 'thrust');
  assert.equal(matchCommand('go'), 'thrust');
  assert.equal(matchCommand('move'), 'thrust');
});

test('ambiguous or long speech does not fire a command', () => {
  assert.equal(matchCommand('gravity'), null);
  assert.equal(matchCommand('fire'), null);
  assert.equal(matchCommand('remove'), null);
  assert.equal(matchCommand('please open the menu and then the map'), null);
  assert.equal(matchCommand('turn gravity off'), 'gravity-off');
  assert.equal(matchCommand(''), null);
});

test('listener reports unsupported when recognition is missing', () => {
  const states = [];
  const listener = createListener({
    Recognition: null,
    scope: {},
    onStatus: (state) => states.push(state)
  });
  assert.equal(listener.supported, false);
  assert.equal(listener.start(), false);
  assert.deepEqual(states, ['unsupported']);
});
