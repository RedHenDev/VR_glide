(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pyramid-config'));
  else root.GlidePyramidLogic = factory(root.GlidePyramidConfig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config) {
  function createState() {
    return {
      inside: false,
      room: 'exterior',
      visited: { exterior: true },
      sieveTaps: {},
      dissolved: {},
      maatTags: {},
      conjunctionLocked: false,
      chimneySwept: {},
      silenceRevealed: false,
      launched: false,
      slideUntil: 0,
      lastEvent: null
    };
  }

  function remainingBeams(state) {
    return config.SIEVE_BEAMS.filter((n) => !state.dissolved[n]);
  }

  function sieveOpen(state) {
    return remainingBeams(state).length === 0;
  }

  function maatVariance(state) {
    const tagged = config.MAAT_OUTLIERS.filter((id) => state.maatTags[id]).length;
    return Math.max(0, config.MAAT_OUTLIERS.length - tagged);
  }

  function maatBalanced(state) {
    return maatVariance(state) === 0;
  }

  function chimneyReady(state) {
    return config.CHIMNEY_NODES.every((id) => state.chimneySwept[id]);
  }

  function applyGate(state, gateId) {
    const gate = config.GATES.find((item) => item.id === gateId);
    if (!gate) return { state, event: 'unknown-gate' };
    if (gate.prime) {
      state.room = 'sieve';
      state.visited.sieve = true;
      state.lastEvent = 'prime-advance';
      return { state, event: 'prime-advance', room: 'sieve' };
    }
    state.room = 'aqueduct';
    state.visited.aqueduct = true;
    state.lastEvent = 'composite-slide';
    return { state, event: 'composite-slide', room: 'aqueduct' };
  }

  function tapSieve(state, prime) {
    if (!config.SIEVE_PRIMES.includes(prime)) return { state, event: 'unknown-prime' };
    state.sieveTaps[prime] = true;
    config.SIEVE_BEAMS.forEach((n) => {
      if (n % prime === 0) state.dissolved[n] = true;
    });
    state.lastEvent = sieveOpen(state) ? 'sieve-open' : 'sieve-tap';
    if (sieveOpen(state)) state.visited.maat = true;
    return { state, event: state.lastEvent, open: sieveOpen(state), remaining: remainingBeams(state) };
  }

  function tagOutlier(state, id) {
    if (!config.MAAT_OUTLIERS.includes(id)) return { state, event: 'unknown-outlier' };
    state.maatTags[id] = true;
    if (maatBalanced(state)) {
      state.silenceRevealed = true;
      state.visited.conjunction = true;
      state.lastEvent = 'maat-balanced';
    } else {
      state.lastEvent = 'maat-tag';
    }
    return { state, event: state.lastEvent, variance: maatVariance(state), balanced: maatBalanced(state) };
  }

  function tryConjunction(state, aligned, timeMs) {
    const pulse = Math.sin((timeMs || 0) * 0.0022);
    const windowOpen = aligned || pulse > 0.92;
    if (!windowOpen) {
      state.lastEvent = 'conjunction-miss';
      return { state, event: 'conjunction-miss', locked: false };
    }
    state.conjunctionLocked = true;
    state.visited.chimney = true;
    state.lastEvent = 'conjunction-lock';
    return { state, event: 'conjunction-lock', locked: true };
  }

  function sweepNode(state, id) {
    if (!config.CHIMNEY_NODES.includes(id)) return { state, event: 'unknown-node' };
    state.chimneySwept[id] = true;
    if (chimneyReady(state)) {
      state.launched = true;
      state.lastEvent = 'chimney-launch';
    } else {
      state.lastEvent = 'chimney-sweep';
    }
    return { state, event: state.lastEvent, ready: chimneyReady(state) };
  }

  function enterRoom(state, room) {
    state.room = room;
    state.inside = room !== 'exterior';
    state.visited[room] = true;
    return state;
  }

  return {
    createState,
    remainingBeams,
    sieveOpen,
    maatVariance,
    maatBalanced,
    chimneyReady,
    applyGate,
    tapSieve,
    tagOutlier,
    tryConjunction,
    sweepNode,
    enterRoom
  };
});
