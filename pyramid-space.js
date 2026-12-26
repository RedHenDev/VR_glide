(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pyramid-config'));
  else root.GlidePyramidSpace = factory(root.GlidePyramidConfig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config) {
  const origin = config.PYRAMID.origin;
  const scale = config.PYRAMID.scale || 1;

  // Non-overlapping enclosed architectural chambers inside the 3x pyramid envelope.
  const ROOMS = {
    vestibule: { min: { x: -13, y: 0.4, z: 14 }, max: { x: 13, y: 33, z: 72 } },
    sieve: { min: { x: -18, y: 0.4, z: -22 }, max: { x: 18, y: 26, z: 12 } },
    aqueduct: { min: { x: 22, y: 0.4, z: 14 }, max: { x: 44, y: 14, z: 54 } },
    maat: { min: { x: -22, y: 0.4, z: -60 }, max: { x: 22, y: 25.4, z: -24 } },
    crossing: { min: { x: 24, y: 10, z: -36 }, max: { x: 46, y: 32, z: -8 } },
    conjunction: { min: { x: -22, y: 34, z: -22 }, max: { x: 22, y: 72, z: 22 } },
    chimney: { min: { x: -11, y: 74, z: -11 }, max: { x: 11, y: 133, z: 11 } }
  };

  // West-front door at local z=84: width 11, spring 11, rise 9. Only this opening leads inside.
  const ENTRANCE = { z: 84, halfWidth: 5.5, yMin: 0.35, yMax: 20.0, zBack: 72.2, zFront: 96 };
  const PLINTH_RADIUS = 113;
  const PLINTH_BOTTOM = -12;
  const SKIN = 0.5;

  function toLocal(position) {
    return {
      x: (position.x - origin.x) / scale,
      y: (position.y - origin.y) / scale,
      z: (position.z - origin.z) / scale
    };
  }

  function toWorld(local) {
    return {
      x: local.x * scale + origin.x,
      y: local.y * scale + origin.y,
      z: local.z * scale + origin.z
    };
  }

  function inPlaza(position) {
    const dx = position.x - origin.x;
    const dz = position.z - origin.z;
    // The terrace is a surface. The open air under the plinth is outside, not plaza.
    return Math.hypot(dx, dz) <= config.PYRAMID.plazaRadius
      && position.y >= config.PYRAMID.plazaY - 1
      && position.y < origin.y + config.PYRAMID.height + 12;
  }

  function isInteriorRoom(name) {
    return Boolean(name && ROOMS[name]);
  }

  function inPyramidShell(position) {
    const local = toLocal(position);
    const worldY = local.y * scale;
    if (worldY < -1 || worldY > config.PYRAMID.height + 2) return false;
    const t = 1 - worldY / config.PYRAMID.height;
    const half = config.PYRAMID.halfBase * Math.max(0.08, t);
    return Math.abs(local.x * scale) <= half + 1 && Math.abs(local.z * scale) <= half + 1;
  }

  function containsRoom(local, room) {
    return local.x >= room.min.x && local.x <= room.max.x
      && local.y >= room.min.y && local.y <= room.max.y
      && local.z >= room.min.z && local.z <= room.max.z;
  }

  function inEntranceOpening(local) {
    return local.z >= ENTRANCE.zBack && local.z <= ENTRANCE.zFront
      && Math.abs(local.x) <= ENTRANCE.halfWidth
      && local.y >= ENTRANCE.yMin && local.y <= ENTRANCE.yMax;
  }

  function pyramidHalf(localY) {
    const y = Math.max(0, Math.min(132, localY));
    return 78 * Math.max(0.02, 1 - y / 132);
  }

  function inPyramidFootprint(local) {
    const half = pyramidHalf(0) + SKIN;
    return Math.abs(local.x) <= half && Math.abs(local.z) <= half;
  }

  function inPyramidSolid(local) {
    if (inEntranceOpening(local)) return false;
    if (local.y < 0 || local.y > 132.2) return false;
    const half = pyramidHalf(local.y) + SKIN;
    return Math.abs(local.x) <= half && Math.abs(local.z) <= half;
  }

  function inPlinthSolid(local) {
    if (local.y < PLINTH_BOTTOM || local.y > 0.15) return false;
    return Math.hypot(local.x, local.z) <= PLINTH_RADIUS;
  }

  function namedRoom(local) {
    const names = Object.keys(ROOMS);
    for (let i = 0; i < names.length; i += 1) {
      if (containsRoom(local, ROOMS[names[i]])) return names[i];
    }
    return null;
  }

  function roomAt(position) {
    const local = toLocal(position);
    const room = namedRoom(local);
    if (room) return room;
    if (inEntranceOpening(local)) return inPlaza(position) ? 'plaza' : 'exterior';
    return inPlaza(position) ? 'plaza' : 'exterior';
  }

  function clampToRoom(local, room) {
    return {
      x: Math.min(room.max.x - 0.6, Math.max(room.min.x + 0.6, local.x)),
      y: Math.min(room.max.y - 0.6, Math.max(room.min.y + 0.6, local.y)),
      z: Math.min(room.max.z - 0.6, Math.max(room.min.z + 0.6, local.z))
    };
  }

  function pushOutOfPyramid(local) {
    const half = pyramidHalf(local.y) + SKIN;
    const ox = half - Math.abs(local.x);
    const oz = half - Math.abs(local.z);
    const oyDown = local.y + 0.15;
    const oyUp = 132.3 - local.y;
    const out = { x: local.x, y: local.y, z: local.z };
    if (ox <= oz && ox <= oyDown && ox <= oyUp) out.x = Math.sign(local.x || 1) * half;
    else if (oz <= oyDown && oz <= oyUp) out.z = Math.sign(local.z || 1) * half;
    else if (oyDown <= oyUp) out.y = -0.15;
    else out.y = 132.3;
    return out;
  }

  function pushOutOfPlinth(local) {
    const radius = Math.hypot(local.x, local.z);
    const radial = PLINTH_RADIUS - radius;
    const oyUp = 0.15 - local.y;
    const oyDown = local.y - PLINTH_BOTTOM;
    const out = { x: local.x, y: local.y, z: local.z };
    if (radial <= oyUp && radial <= oyDown) {
      const scaleOut = radius > 1e-4 ? (PLINTH_RADIUS + 0.08) / radius : 1;
      out.x = radius > 1e-4 ? local.x * scaleOut : PLINTH_RADIUS + 0.08;
      out.z = radius > 1e-4 ? local.z * scaleOut : 0;
    } else if (oyUp <= oyDown) {
      // Rising through the terrace would land inside the pyramid; keep the underside solid.
      if (inPyramidFootprint(local)) out.y = -0.15;
      else out.y = 0.2;
    } else {
      out.y = PLINTH_BOTTOM - 0.08;
    }
    return out;
  }

  function resolveSolid(local) {
    const out = { x: local.x, y: local.y, z: local.z };
    for (let pass = 0; pass < 3; pass += 1) {
      if (inPyramidSolid(out)) {
        const pushed = pushOutOfPyramid(out);
        out.x = pushed.x;
        out.y = pushed.y;
        out.z = pushed.z;
      } else if (inPlinthSolid(out)) {
        const pushed = pushOutOfPlinth(out);
        out.x = pushed.x;
        out.y = pushed.y;
        out.z = pushed.z;
      } else {
        break;
      }
    }
    return out;
  }

  function outsideRoom(position) {
    return inPlaza(position) ? 'plaza' : 'exterior';
  }

  function resolveExterior(position) {
    const local = toLocal(position);
    if (inEntranceOpening(local)) {
      if (inPlaza(position) && position.y < config.PYRAMID.plazaY + 1.2 && local.y >= 0.2) {
        return { position: { x: position.x, y: config.PYRAMID.plazaY + 1.2, z: position.z }, room: 'plaza', collided: true };
      }
      return { position: { x: position.x, y: position.y, z: position.z }, room: outsideRoom(position), collided: false };
    }
    if (inPyramidSolid(local) || inPlinthSolid(local)) {
      const pushed = toWorld(resolveSolid(local));
      return { position: pushed, room: outsideRoom(pushed), collided: true };
    }
    if (inPlaza(position) && position.y < config.PYRAMID.plazaY + 1.2) {
      return { position: { x: position.x, y: config.PYRAMID.plazaY + 1.2, z: position.z }, room: 'plaza', collided: true };
    }
    return { position: { x: position.x, y: position.y, z: position.z }, room: outsideRoom(position), collided: false };
  }

  function constrain(position, options) {
    const from = options && options.from;
    const allowInterior = Boolean(options && options.allowInterior);
    const local = toLocal(position);
    const roomName = namedRoom(local);
    // Outside flyers stay outside unless a portal or warp already placed them inside.
    if (from && !allowInterior && !isInteriorRoom(roomAt(from)) && (roomName || isInteriorRoom(roomAt(position)))) {
      const held = resolveExterior(from);
      return { position: held.position, room: held.room, collided: true };
    }
    if (roomName) {
      const clamped = clampToRoom(local, ROOMS[roomName]);
      const collided = clamped.x !== local.x || clamped.y !== local.y || clamped.z !== local.z;
      return { position: toWorld(clamped), room: roomName, collided };
    }
    return resolveExterior(position);
  }

  function ignoresTerrain(position) {
    return inPlaza(position) || inPyramidShell(position);
  }

  return {
    ROOMS,
    ENTRANCE,
    toLocal,
    toWorld,
    inPlaza,
    inPyramidShell,
    inEntranceOpening,
    inPyramidSolid,
    inPlinthSolid,
    roomAt,
    constrain,
    ignoresTerrain
  };
});
