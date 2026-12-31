(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideCompanion = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = Object.freeze({
    arriveDelaySec: 3.2,
    arriveTravel: 9,
    followDistance: 11.5,
    followHeight: 2.4,
    followSide: 5.8,
    personalSpace: 6.2,
    hoverAmp: 0.52,
    hoverHz: 0.36,
    speakEveryMin: 10.5,
    speakEveryMax: 18.5,
    speakHoldSec: 7.4,
    exploreEveryMin: 15,
    exploreEveryMax: 26,
    teaseEveryMin: 13,
    teaseEveryMax: 23,
    laughEveryMin: 6.5,
    laughEveryMax: 12.5,
    harpoonRange: 38,
    harpoonHoldSec: 0.72,
    maxSpeed: 15.5,
    innerRadius: 1.28,
    glassRadius: 1.78,
    visitRange: 78,
    exploreRange: 34
  });

  const QUOTES = Object.freeze([
    { kind: 'mystic', source: 'Julian of Norwich', text: 'All shall be well.' },
    { kind: 'mystic', source: 'Julian of Norwich', text: 'Love was his meaning.' },
    { kind: 'mystic', source: 'Meister Eckhart', text: 'The seed of God is in us.' },
    { kind: 'mystic', source: 'Meister Eckhart', text: 'God is at home. We are in the far country.' },
    { kind: 'mystic', source: 'John of the Cross', text: 'Where there is no love, put love.' },
    { kind: 'mystic', source: 'Teresa of Ávila', text: 'Let nothing disturb you.' },
    { kind: 'mystic', source: 'Teresa of Ávila', text: 'Christ has no body now but yours.' },
    { kind: 'mystic', source: 'The Cloud of Unknowing', text: 'By love he can be caught, by thinking never.' },
    { kind: 'mystic', source: 'The Cloud of Unknowing', text: 'A naked intent unto God.' },
    { kind: 'mystic', source: 'Hadewijch', text: 'The soul is kissed by God in its innermost regions.' },
    { kind: 'mystic', source: 'Hildegard of Bingen', text: 'The Word is living, being, spirit, all verdant greening.' },
    { kind: 'mystic', source: 'Isaac the Syrian', text: 'Be at peace with your own soul.' },
    { kind: 'mystic', source: 'Pseudo-Dionysius', text: 'God is not some kind of being.' },
    { kind: 'blake', source: 'William Blake', text: 'Eternity is in love with the productions of time.' },
    { kind: 'blake', source: 'William Blake', text: 'Exuberance is Beauty.' },
    { kind: 'blake', source: 'William Blake', text: 'No bird soars too high, if he soars with his own wings.' },
    { kind: 'blake', source: 'William Blake', text: 'You never know what is enough unless you know what is more than enough.' },
    { kind: 'blake', source: 'William Blake', text: 'The cistern contains: the fountain overflows.' },
    { kind: 'blake', source: 'William Blake', text: 'What is now proved was once only imagin\'d.' },
    { kind: 'blake', source: 'William Blake', text: 'The busy bee has no time for sorrow.' },
    { kind: 'blake', source: 'William Blake', text: 'The cut worm forgives the plow.' },
    { kind: 'blake', source: 'William Blake', text: 'Joys impregnate. Sorrows bring forth.' },
    { kind: 'blake', source: 'William Blake', text: 'The bird a nest, the spider a web, man friendship.' },
    { kind: 'blake', source: 'William Blake', text: 'Opposition is true Friendship.' },
    { kind: 'blake', source: 'William Blake', text: 'The most sublime act is to set another before you.' },
    { kind: 'blake', source: 'William Blake', text: 'If the fool would persist in his folly he would become wise.' },
    { kind: 'blake', source: 'William Blake', text: 'The hours of folly are measur\'d by the clock, but of wisdom: no clock can measure.' },
    { kind: 'blake', source: 'William Blake', text: 'Listen to the fool\'s reproach! it is a kingly title!' },
    { kind: 'pyramid', source: 'The pyramid', text: 'As above, so below' },
    { kind: 'pyramid', source: 'The pyramid', text: 'Where mind and desire end, in that darkness...' },
    { kind: 'pyramid', source: 'The pyramid', text: 'A spirit is a logic that lives' },
    { kind: 'pyramid', source: 'The pyramid', text: 'Feeling is the repetition of Being' },
    { kind: 'pyramid', source: 'The pyramid', text: 'By love it perceives' },
    { kind: 'pyramid', source: 'The pyramid', text: 'Within that silence you are free' },
    { kind: 'pyramid', source: 'The pyramid', text: 'Before Man, God was Man' },
    { kind: 'pyramid', source: 'The pyramid', text: 'What will remain is conversation' },
    { kind: 'pyramid', source: 'The pyramid', text: 'Be at peace, the ladder to the kingdom is there' },
    { kind: 'pyramid', source: 'The pyramid', text: "Some enchanted evening I'll sing you a song" },
    { kind: 'own', source: 'A small insight', text: 'The sky does not keep what it opens.' },
    { kind: 'own', source: 'A small insight', text: 'A path appears by being walked.' },
    { kind: 'own', source: 'A small insight', text: 'Joy is a kind of accuracy.' },
    { kind: 'own', source: 'A small insight', text: 'Nothing holy needs to hurry.' },
    { kind: 'own', source: 'A small insight', text: 'Wonder is attention without a fist.' },
    { kind: 'own', source: 'A small insight', text: 'To hover is to trust the air with your weight.' },
    { kind: 'own', source: 'A small insight', text: 'The nearest mystery is the one that laughs with you.' },
    { kind: 'own', source: 'A small insight', text: 'Silence is crowded with arrival.' },
    { kind: 'own', source: 'A small insight', text: 'You do not have to earn the view.' },
    { kind: 'own', source: 'A small insight', text: 'Light is what remains when fear has finished talking.' },
    { kind: 'own', source: 'A small insight', text: 'Every ridge is a sentence the land has not finished.' },
    { kind: 'own', source: 'A small insight', text: 'The next moment is also a door.' },
    { kind: 'own', source: 'A small insight', text: 'A companion is a second horizon.' },
    { kind: 'own', source: 'A small insight', text: 'Flight is a way of listening.' }
  ]);

  function hypot3(x, y, z) {
    return Math.hypot(x, y, z);
  }

  function randRange(random, min, max) {
    return min + random() * (max - min);
  }

  function pickQuote(recent, random) {
    const avoid = new Set(recent || []);
    const pool = QUOTES.filter((quote) => !avoid.has(quote.text));
    const list = pool.length ? pool : QUOTES;
    return list[Math.floor(random() * list.length) % list.length];
  }

  function shouldArrive(state, ctx) {
    if (state.arrived) return false;
    if (!ctx.worldReady) return false;
    if (state.age < DEFAULTS.arriveDelaySec) return false;
    return state.travel >= DEFAULTS.arriveTravel;
  }

  function openHeight(ctx, x, z, fallbackY) {
    const sample = ctx.sample;
    const surface = ctx.surfaceHeight ? ctx.surfaceHeight(x, z) : 0;
    const tries = [fallbackY, surface + 14, surface + 22, surface - 18, 24];
    for (const y of tries) {
      if (!sample || sample(x, y, z) < -4) return y;
    }
    return surface + 18;
  }

  function followTarget(player, heading, time) {
    const hx = heading && Number.isFinite(heading.x) ? heading.x : 0;
    const hz = heading && Number.isFinite(heading.z) ? heading.z : -1;
    const hLen = Math.hypot(hx, hz) || 1;
    const fx = hx / hLen;
    const fz = hz / hLen;
    const rx = -fz;
    const rz = fx;
    const hover = Math.sin(time * Math.PI * 2 * DEFAULTS.hoverHz) * DEFAULTS.hoverAmp;
    return {
      x: player.x + rx * DEFAULTS.followSide + fx * 3.2,
      y: player.y + DEFAULTS.followHeight + hover,
      z: player.z + rz * DEFAULTS.followSide + fz * 3.2
    };
  }

  function nearestBoid(boids, from, range) {
    if (!boids || !boids.length) return null;
    let best = null;
    let bestDist = range;
    for (const boid of boids) {
      const pos = boid.position || boid;
      const dist = hypot3(pos.x - from.x, pos.y - from.y, pos.z - from.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = boid;
      }
    }
    return best;
  }

  function nearbyPlayer(players, self, range) {
    if (!players || !players.length) return null;
    let best = null;
    let bestDist = range;
    for (const player of players) {
      const dist = hypot3(player.x - self.x, player.y - self.y, player.z - self.z);
      if (dist > 8 && dist < bestDist) {
        bestDist = dist;
        best = player;
      }
    }
    return best;
  }

  function createCompanion(options = {}) {
    const random = options.random || Math.random;
    return {
      arrived: false,
      visible: false,
      mode: 'waiting',
      age: 0,
      travel: 0,
      time: 0,
      lastPlayer: null,
      position: { x: 0, y: 75, z: 120 },
      velocity: { x: 0, y: 0, z: 0 },
      look: { x: 0, y: 0, z: -1 },
      target: { x: 0, y: 75, z: 120 },
      exploreUntil: 0,
      teaseUntil: 0,
      visitUntil: 0,
      laughUntil: 0,
      nextSpeak: 0,
      nextExplore: 0,
      nextTease: 0,
      nextLaugh: 0,
      speech: null,
      recentQuotes: [],
      harpoon: null,
      laughPulse: 0,
      pendingLaugh: false,
      pendingHarpoon: null,
      random
    };
  }

  function noteTravel(state, player) {
    if (!state.lastPlayer) {
      state.lastPlayer = { x: player.x, y: player.y, z: player.z };
      return;
    }
    const dist = hypot3(player.x - state.lastPlayer.x, player.y - state.lastPlayer.y, player.z - state.lastPlayer.z);
    if (dist > 0.02 && dist < 12) state.travel += dist;
    state.lastPlayer.x = player.x;
    state.lastPlayer.y = player.y;
    state.lastPlayer.z = player.z;
  }

  function speak(state, random, now) {
    const quote = pickQuote(state.recentQuotes, random);
    state.recentQuotes.push(quote.text);
    if (state.recentQuotes.length > 8) state.recentQuotes.shift();
    state.speech = {
      text: quote.text,
      source: quote.source,
      kind: quote.kind,
      until: now + DEFAULTS.speakHoldSec
    };
    state.nextSpeak = now + randRange(random, DEFAULTS.speakEveryMin, DEFAULTS.speakEveryMax);
  }

  function laugh(state, now) {
    state.laughUntil = now + 0.85;
    state.laughPulse = 1;
    state.pendingLaugh = true;
    state.nextLaugh = now + randRange(state.random, DEFAULTS.laughEveryMin, DEFAULTS.laughEveryMax);
  }

  function steerToward(state, target, dt, maxSpeed) {
    const dx = target.x - state.position.x;
    const dy = target.y - state.position.y;
    const dz = target.z - state.position.z;
    const dist = hypot3(dx, dy, dz) || 1;
    const speed = Math.min(maxSpeed, dist * 1.8);
    state.velocity.x += ((dx / dist) * speed - state.velocity.x) * Math.min(1, dt * 3.4);
    state.velocity.y += ((dy / dist) * speed - state.velocity.y) * Math.min(1, dt * 3.4);
    state.velocity.z += ((dz / dist) * speed - state.velocity.z) * Math.min(1, dt * 3.4);
    state.position.x += state.velocity.x * dt;
    state.position.y += state.velocity.y * dt;
    state.position.z += state.velocity.z * dt;
    const lookLen = hypot3(state.velocity.x, state.velocity.y, state.velocity.z);
    if (lookLen > 0.4) {
      state.look.x = state.velocity.x / lookLen;
      state.look.y = state.velocity.y / lookLen;
      state.look.z = state.velocity.z / lookLen;
    }
  }

  function keepClear(state, player) {
    const dx = state.position.x - player.x;
    const dy = state.position.y - player.y;
    const dz = state.position.z - player.z;
    const dist = hypot3(dx, dy, dz);
    if (dist >= DEFAULTS.personalSpace || dist < 1e-4) return;
    const push = (DEFAULTS.personalSpace - dist) / dist;
    state.position.x += dx * push;
    state.position.y += dy * push;
    state.position.z += dz * push;
  }

  function tick(state, dt, ctx = {}) {
    const seconds = Math.max(0.008, Math.min(0.05, dt || 0.016));
    const random = state.random || Math.random;
    const player = ctx.player || { x: 0, y: 75, z: 120 };
    state.age += seconds;
    state.time += seconds;
    noteTravel(state, player);
    state.pendingLaugh = false;
    state.pendingHarpoon = null;

    if (!state.arrived) {
      if (!shouldArrive(state, ctx)) return state;
      const heading = ctx.heading || { x: 0, z: -1 };
      const spawn = followTarget(player, heading, state.time);
      state.position.x = spawn.x + heading.x * 18;
      state.position.y = spawn.y + 4;
      state.position.z = spawn.z + heading.z * 18;
      state.arrived = true;
      state.visible = true;
      state.mode = 'arriving';
      state.nextSpeak = state.time + 1.4;
      state.nextExplore = state.time + randRange(random, DEFAULTS.exploreEveryMin, DEFAULTS.exploreEveryMax);
      state.nextTease = state.time + randRange(random, DEFAULTS.teaseEveryMin, DEFAULTS.teaseEveryMax);
      state.nextLaugh = state.time + 0.6;
      laugh(state, state.time);
      speak(state, random, state.time);
      state.speech.text = 'Hello. I came when the air started moving.';
      state.speech.source = 'Companion';
      state.speech.kind = 'hello';
    }

    if (state.speech && state.time >= state.speech.until) state.speech = null;
    if (state.harpoon && state.time >= state.harpoon.until) state.harpoon = null;
    state.laughPulse = Math.max(0, state.laughUntil - state.time) / 0.85;

    const heading = ctx.heading || { x: 0, y: 0, z: -1 };
    let goal = followTarget(player, heading, state.time);
    let speed = DEFAULTS.maxSpeed;

    if (state.mode === 'arriving') {
      const dist = hypot3(goal.x - state.position.x, goal.y - state.position.y, goal.z - state.position.z);
      if (dist < 2.4) state.mode = 'follow';
    } else if (state.mode === 'explore' && state.time < state.exploreUntil) {
      goal = state.target;
      speed = 11;
    } else if (state.mode === 'tease' && state.time < state.teaseUntil) {
      const boid = nearestBoid(ctx.boids, state.position, 90) || nearestBoid(ctx.boids, player, 90);
      if (boid) {
        const pos = boid.position || boid;
        goal = {
          x: pos.x + Math.sin(state.time * 2.1) * 3.4,
          y: pos.y + 2.1 + Math.sin(state.time * 3.2) * 0.4,
          z: pos.z + Math.cos(state.time * 2.1) * 3.4
        };
        speed = 14;
        if (!state.harpoon && state.time > state.teaseUntil - 2.4 && hypot3(pos.x - state.position.x, pos.y - state.position.y, pos.z - state.position.z) < DEFAULTS.harpoonRange) {
          state.harpoon = {
            x: pos.x,
            y: pos.y,
            z: pos.z,
            until: state.time + DEFAULTS.harpoonHoldSec,
            boid
          };
          state.pendingHarpoon = state.harpoon;
          laugh(state, state.time);
        }
      } else {
        state.mode = 'follow';
      }
    } else if (state.mode === 'visit' && state.time < state.visitUntil) {
      const other = nearbyPlayer(ctx.players, player, DEFAULTS.visitRange);
      if (other) {
        goal = followTarget(other, heading, state.time);
        speed = 13;
      } else {
        state.mode = 'follow';
      }
    } else {
      state.mode = 'follow';
      if (state.time >= state.nextExplore) {
        const angle = random() * Math.PI * 2;
        const dist = 16 + random() * DEFAULTS.exploreRange;
        const x = player.x + Math.cos(angle) * dist;
        const z = player.z + Math.sin(angle) * dist;
        const y = openHeight(ctx, x, z, player.y + 3);
        state.target = { x, y, z };
        state.mode = 'explore';
        state.exploreUntil = state.time + 4.2 + random() * 2.4;
        state.nextExplore = state.time + randRange(random, DEFAULTS.exploreEveryMin, DEFAULTS.exploreEveryMax);
        goal = state.target;
      } else if (state.time >= state.nextTease && nearestBoid(ctx.boids, player, 70)) {
        state.mode = 'tease';
        state.teaseUntil = state.time + 3.6 + random() * 1.8;
        state.nextTease = state.time + randRange(random, DEFAULTS.teaseEveryMin, DEFAULTS.teaseEveryMax);
      } else if (state.time >= state.nextSpeak && nearbyPlayer(ctx.players, player, DEFAULTS.visitRange) && random() < 0.35) {
        state.mode = 'visit';
        state.visitUntil = state.time + 4.5;
      }
    }

    if (state.mode === 'follow' || state.mode === 'arriving') {
      const dx = player.x - state.position.x;
      const dz = player.z - state.position.z;
      const lookLen = Math.hypot(dx, dz) || 1;
      state.look.x = dx / lookLen;
      state.look.y = 0;
      state.look.z = dz / lookLen;
    }

    goal.y = openHeight(ctx, goal.x, goal.z, goal.y);
    if (state.laughPulse > 0) goal.y += state.laughPulse * 0.38;
    steerToward(state, goal, seconds, speed);
    keepClear(state, player);
    if (ctx.sample && ctx.sample(state.position.x, state.position.y, state.position.z) > -2.2) {
      state.position.y += 6 * seconds;
    }

    if (state.time >= state.nextLaugh && state.mode !== 'waiting') laugh(state, state.time);
    if (state.time >= state.nextSpeak && !state.speech) speak(state, random, state.time);
    return state;
  }

  return {
    DEFAULTS,
    QUOTES,
    createCompanion,
    tick,
    shouldArrive,
    pickQuote,
    followTarget
  };
});
