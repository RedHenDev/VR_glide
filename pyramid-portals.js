(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pyramid-config'), require('./pyramid-logic'), require('./pyramid-space'));
  else root.GlidePyramidPortals = factory(root.GlidePyramidConfig, root.GlidePyramidLogic, root.GlidePyramidSpace);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config, logic, space) {
  const FADE_OUT = 280;
  const HOLD = 90;
  const FADE_IN = 320;

  function gatePortal(gate) {
    return {
      id: gate.id,
      room: 'vestibule',
      kind: 'gate',
      gateId: gate.id,
      position: { x: gate.side * 13, y: 3.4, z: gate.z },
      inward: { x: gate.side, y: 0, z: 0 },
      halfWidth: 2.15,
      halfHeight: 3.3,
      depth: 2.5,
      shape: 'pointed',
      width: 4.4,
      spring: 3.4,
      rise: 3.1,
      yaw: gate.side < 0 ? Math.PI / 2 : -Math.PI / 2
    };
  }

  const PORTALS = [
    {
      id: 'entrance',
      room: 'exterior',
      kind: 'portal',
      position: { x: 0, y: 10.0, z: 84 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 5.5,
      halfHeight: 9.7,
      depth: 12,
      shape: 'pointed',
      width: 11.0,
      spring: 11.0,
      rise: 9.0,
      yaw: 0,
      frontOnly: true
    },
    ...config.GATES.map(gatePortal),
    {
      id: 'nave-far',
      room: 'vestibule',
      kind: 'portal',
      position: { x: 0, y: 6.4, z: 14 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 3.2,
      halfHeight: 5.6,
      depth: 2.6,
      shape: 'pointed',
      width: 6.4,
      spring: 6.6,
      rise: 5.2,
      yaw: 0,
      closedAlways: true
    },
    {
      id: 'sieve-exit',
      room: 'sieve',
      kind: 'portal',
      position: { x: 0, y: 8.2, z: -22 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 4.8,
      halfHeight: 7.4,
      depth: 2.8,
      shape: 'pointed',
      width: 9.5,
      spring: 9.0,
      rise: 6.6,
      yaw: 0
    },
    {
      id: 'maat-left',
      room: 'maat',
      kind: 'portal',
      position: { x: -9.6, y: 5.2, z: -59 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 2.9,
      halfHeight: 5.4,
      depth: 2.6,
      shape: 'rounded',
      width: 6.0,
      spring: 8.0,
      rise: 3.0,
      yaw: 0,
      closedAlways: true
    },
    {
      id: 'maat-true',
      room: 'maat',
      kind: 'portal',
      position: { x: 0, y: 5.4, z: -59 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 3.2,
      halfHeight: 5.6,
      depth: 2.6,
      shape: 'rounded',
      width: 6.6,
      spring: 8.2,
      rise: 3.3,
      yaw: 0
    },
    {
      id: 'maat-right',
      room: 'maat',
      kind: 'portal',
      position: { x: 9.6, y: 5.2, z: -59 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 2.9,
      halfHeight: 5.4,
      depth: 2.6,
      shape: 'rounded',
      width: 6.0,
      spring: 8.0,
      rise: 3.0,
      yaw: 0,
      closedAlways: true
    },
    {
      id: 'crossing-exit',
      room: 'crossing',
      kind: 'portal',
      position: { x: 38.6, y: 16.1, z: -36 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 3.2,
      halfHeight: 5.6,
      depth: 2.6,
      shape: 'pointed',
      width: 6.25,
      spring: 6.2,
      rise: 5.4,
      yaw: 0,
      base: 10
    },
    {
      id: 'conjunction-exit',
      room: 'conjunction',
      kind: 'portal',
      position: { x: 0, y: 40.4, z: -19.2 },
      inward: { x: 0, y: 0, z: -1 },
      halfWidth: 3.1,
      halfHeight: 5.4,
      depth: 2.6,
      shape: 'pointed',
      width: 6.2,
      spring: 6.4,
      rise: 4.8,
      yaw: 0,
      base: 34
    },
    {
      id: 'chimney-launch',
      room: 'chimney',
      kind: 'launch',
      position: { x: 0, y: 131.2, z: 0 },
      inward: { x: 0, y: 1, z: 0 },
      halfWidth: 4.2,
      halfHeight: 4.2,
      depth: 3.4,
      shape: 'oculus',
      width: 7.2,
      spring: 0,
      rise: 0,
      yaw: 0
    }
  ];

  const ARRIVALS = {
    sieve: config.WARPS.sieve,
    maat: config.WARPS.maat,
    crossing: config.WARPS.crossing,
    conjunction: config.WARPS.conjunction,
    chimney: config.WARPS.chimney,
    vestibule: {
      position: config.worldFromLocal({ x: 0, y: 4, z: 60 }),
      look: config.worldFromLocal({ x: 0, y: 8, z: 28 })
    },
    nave: config.WARPS.nave,
    launch: {
      position: config.worldFromLocal({ x: 0, y: 142, z: 18 }),
      look: config.worldFromLocal({ x: 0, y: 96, z: 70 })
    }
  };

  function byId(id) {
    for (let i = 0; i < PORTALS.length; i += 1) if (PORTALS[i].id === id) return PORTALS[i];
    return null;
  }

  function isOpen(portal, state) {
    if (!portal || portal.closedAlways) return false;
    if (portal.kind === 'gate' || portal.id === 'entrance') return true;
    if (portal.id === 'sieve-exit') return logic.sieveOpen(state);
    if (portal.id === 'maat-true') return logic.maatBalanced(state);
    if (portal.id === 'crossing-exit') return true;
    if (portal.id === 'conjunction-exit') return Boolean(state.conjunctionLocked);
    if (portal.id === 'chimney-launch') return Boolean(state.launched);
    return false;
  }

  function destination(portal, state) {
    if (!isOpen(portal, state)) return null;
    if (portal.kind === 'gate') {
      const gate = config.GATES.find((item) => item.id === portal.gateId);
      if (!gate) return null;
      if (gate.prime) return { room: 'sieve', arrive: ARRIVALS.sieve };
      return { room: 'aqueduct', slide: true };
    }
    if (portal.id === 'entrance') return { room: 'vestibule', arrive: ARRIVALS.nave };
    if (portal.id === 'sieve-exit') return { room: 'maat', arrive: ARRIVALS.maat };
    if (portal.id === 'maat-true') return { room: 'crossing', arrive: ARRIVALS.crossing };
    if (portal.id === 'crossing-exit') return { room: 'conjunction', arrive: ARRIVALS.conjunction };
    if (portal.id === 'conjunction-exit') return { room: 'chimney', arrive: ARRIVALS.chimney };
    if (portal.id === 'chimney-launch') return { room: 'exterior', arrive: ARRIVALS.launch };
    return null;
  }

  function insideTrigger(portal, local) {
    const dx = local.x - portal.position.x;
    const dy = local.y - portal.position.y;
    const dz = local.z - portal.position.z;
    const along = dx * portal.inward.x + dy * portal.inward.y + dz * portal.inward.z;
    if (along < -portal.depth || along > (portal.frontOnly ? 0.2 : 0.85)) return false;
    if (portal.shape === 'oculus') return Math.hypot(dx, dz) <= portal.halfWidth;
    const ix = portal.inward.x;
    const iz = portal.inward.z;
    const side = Math.abs(ix) > 0.5 ? dz : dx;
    const up = dy;
    return Math.abs(side) <= portal.halfWidth && Math.abs(up) <= portal.halfHeight;
  }

  function arrivalLocal(arrive) {
    return space.toLocal(arrive.position);
  }

  function createTransit() {
    return {
      phase: 'idle',
      elapsed: 0,
      fade: 0,
      portalId: null,
      dest: null,
      lockUntilLeave: false,
      lockX: 0,
      lockY: 0,
      lockZ: 0,
      closedNotice: 0
    };
  }

  function beginTransit(transit, portal, dest) {
    transit.phase = 'out';
    transit.elapsed = 0;
    transit.fade = 0;
    transit.portalId = portal.id;
    transit.dest = dest;
  }

  function stepTransit(transit, dtMs) {
    if (transit.phase === 'idle') return { active: false, fade: 0 };
    transit.elapsed += Math.max(0, dtMs || 0);
    if (transit.phase === 'out') {
      transit.fade = Math.min(1, transit.elapsed / FADE_OUT);
      if (transit.elapsed >= FADE_OUT) {
        transit.phase = 'hold';
        transit.elapsed = 0;
        transit.fade = 1;
        return { active: true, fade: 1, arrive: transit.dest && transit.dest.arrive, dest: transit.dest };
      }
      return { active: true, fade: transit.fade };
    }
    if (transit.phase === 'hold') {
      transit.fade = 1;
      if (transit.elapsed >= HOLD) {
        transit.phase = 'in';
        transit.elapsed = 0;
      }
      return { active: true, fade: 1 };
    }
    transit.fade = Math.max(0, 1 - transit.elapsed / FADE_IN);
    if (transit.elapsed >= FADE_IN) {
      transit.phase = 'idle';
      transit.fade = 0;
      transit.lockUntilLeave = true;
      if (transit.dest && transit.dest.arrive) {
        const local = arrivalLocal(transit.dest.arrive);
        transit.lockX = local.x;
        transit.lockY = local.y;
        transit.lockZ = local.z;
      }
      const dest = transit.dest;
      transit.dest = null;
      return { active: false, fade: 0, finished: true, dest };
    }
    return { active: true, fade: transit.fade };
  }

  function releaseLock(transit, local) {
    if (!transit.lockUntilLeave) return;
    const dist = Math.hypot(local.x - transit.lockX, local.y - transit.lockY, local.z - transit.lockZ);
    if (dist > 4.2) transit.lockUntilLeave = false;
  }

  return {
    PORTALS,
    ARRIVALS,
    FADE_OUT,
    HOLD,
    FADE_IN,
    byId,
    isOpen,
    destination,
    insideTrigger,
    createTransit,
    beginTransit,
    stepTransit,
    releaseLock
  };
});
