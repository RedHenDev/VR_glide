(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pyramid-config'));
  else root.GlidePyramidSpace = factory(root.GlidePyramidConfig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (config) {
  const origin = config.PYRAMID.origin;
  const scale = config.PYRAMID.scale || 1;

  // Non-overlapping enclosed architectural chambers inside the 3x pyramid envelope.
  const ROOMS = {
    threshold: { min: { x: -14, y: 0.4, z: 56 }, max: { x: 14, y: 18, z: 76 } },
    vestibule: { min: { x: -20, y: 0.4, z: 14 }, max: { x: 20, y: 30, z: 56 } },
    sieve: { min: { x: -18, y: 0.4, z: -22 }, max: { x: 18, y: 26, z: 12 } },
    aqueduct: { min: { x: 22, y: 0.4, z: 14 }, max: { x: 44, y: 14, z: 54 } },
    maat: { min: { x: -22, y: 0.4, z: -60 }, max: { x: 22, y: 30, z: -24 } },
    crossing: { min: { x: 24, y: 10, z: -36 }, max: { x: 46, y: 32, z: -8 } },
    conjunction: { min: { x: -22, y: 34, z: -22 }, max: { x: 22, y: 72, z: 22 } },
    chimney: { min: { x: -11, y: 74, z: -11 }, max: { x: 11, y: 136, z: 11 } }
  };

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
    return Math.hypot(dx, dz) <= config.PYRAMID.plazaRadius && position.y < origin.y + config.PYRAMID.height + 12;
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

  function roomAt(position) {
    const local = toLocal(position);
    const names = Object.keys(ROOMS);
    for (let i = 0; i < names.length; i += 1) {
      if (containsRoom(local, ROOMS[names[i]])) return names[i];
    }
    return inPyramidShell(position) ? 'shell' : inPlaza(position) ? 'plaza' : 'exterior';
  }

  function clampToRoom(local, room) {
    return {
      x: Math.min(room.max.x - 0.6, Math.max(room.min.x + 0.6, local.x)),
      y: Math.min(room.max.y - 0.6, Math.max(room.min.y + 0.6, local.y)),
      z: Math.min(room.max.z - 0.6, Math.max(room.min.z + 0.6, local.z))
    };
  }

  function nearestRoom(local) {
    let best = 'vestibule';
    let bestDist = Infinity;
    Object.keys(ROOMS).forEach((name) => {
      const room = ROOMS[name];
      const cx = (room.min.x + room.max.x) * 0.5;
      const cy = (room.min.y + room.max.y) * 0.5;
      const cz = (room.min.z + room.max.z) * 0.5;
      const dist = Math.hypot(local.x - cx, local.y - cy, local.z - cz);
      if (dist < bestDist) {
        bestDist = dist;
        best = name;
      }
    });
    return best;
  }

  function constrain(position) {
    const roomName = roomAt(position);
    if (roomName === 'exterior') {
      if (inPlaza(position) && position.y < config.PYRAMID.plazaY + 1.2) {
        return { position: { x: position.x, y: config.PYRAMID.plazaY + 1.2, z: position.z }, room: 'plaza', collided: true };
      }
      return { position: { ...position }, room: 'exterior', collided: false };
    }
    if (roomName === 'plaza') {
      const y = Math.max(position.y, config.PYRAMID.plazaY + 1.2);
      return { position: { x: position.x, y, z: position.z }, room: 'plaza', collided: y !== position.y };
    }
    const local = toLocal(position);
    if (roomName === 'shell') {
      const nearest = nearestRoom(local);
      return { position: toWorld(clampToRoom(local, ROOMS[nearest])), room: nearest, collided: true };
    }
    const clamped = clampToRoom(local, ROOMS[roomName]);
    const collided = clamped.x !== local.x || clamped.y !== local.y || clamped.z !== local.z;
    return { position: toWorld(clamped), room: roomName, collided };
  }

  function ignoresTerrain(position) {
    return inPlaza(position) || inPyramidShell(position);
  }

  return { ROOMS, toLocal, toWorld, inPlaza, inPyramidShell, roomAt, constrain, ignoresTerrain };
});
