(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideBoids = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = {
    count: 1000,
    maxFlock: 12,
    minScale: 0.5,
    maxScale: 3,
    cellSize: 148,
    streamRadius: 1480,
    nearRadius: 210,
    midRadius: 460,
    protectRadius: 1280,
    fadeStart: 920,
    fadeEnd: 1180,
    separationDist: 8,
    alignmentDist: 18,
    cohesionDist: 28,
    interestRadius: 42,
    maxSpeed: 14,
    maxForce: 0.6,
    homeRadius: 54,
    terrainRadius: 2.4,
    terrainLookahead: 12,
    terrainProbe: 1.05
  };

  const COLORS = ['#e85d4c', '#f4a261', '#e9c46a', '#2a9d8f', '#4cc9f0', '#7209b7', '#f72585', '#90be6d', '#43aa8b', '#577590', '#f94144', '#f3722c'];

  function mulberry32(seed) {
    let state = seed | 0;
    return function random() {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashCell(seed, ix, iz) {
    let h = Math.imul(seed | 0, 374761393) ^ Math.imul(ix | 0, 668265263) ^ Math.imul(iz | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function hypot3(x, y, z) {
    return Math.hypot(x, y, z);
  }

  function limit3(vec, max) {
    const length = hypot3(vec.x, vec.y, vec.z);
    if (length > max && length > 0) {
      const scale = max / length;
      vec.x *= scale;
      vec.y *= scale;
      vec.z *= scale;
    }
    return vec;
  }

  function cellCoord(value, size) {
    return Math.floor(value / size);
  }

  function cellKey(ix, iz) {
    return `${ix},${iz}`;
  }

  // Tip a slice stack toward the camera when its planes would be seen edge-on.
  function presentationTurn(normal, view, minFacing = 0.42) {
    const nl = hypot3(normal.x, normal.y, normal.z) || 1;
    const vl = hypot3(view.x, view.y, view.z) || 1;
    const nx = normal.x / nl;
    const ny = normal.y / nl;
    const nz = normal.z / nl;
    const vx = view.x / vl;
    const vy = view.y / vl;
    const vz = view.z / vl;
    const facing = nx * vx + ny * vy + nz * vz;
    if (Math.abs(facing) >= minFacing) return null;
    let ax = ny * vz - nz * vy;
    let ay = nz * vx - nx * vz;
    let az = nx * vy - ny * vx;
    const al = hypot3(ax, ay, az);
    if (al < 1e-6) return null;
    ax /= al;
    ay /= al;
    az /= al;
    const current = Math.acos(Math.min(1, Math.abs(facing)));
    const goal = Math.acos(minFacing);
    const sign = facing < 0 ? -1 : 1;
    return { x: ax, y: ay, z: az, angle: sign * (current - goal) };
  }

  function flockDistance(flock, user) {
    let best = hypot3(flock.home.x - user.x, flock.home.y - user.y, flock.home.z - user.z);
    for (const boid of flock.members) {
      const dist = hypot3(boid.position.x - user.x, boid.position.y - user.y, boid.position.z - user.z);
      if (dist < best) best = dist;
    }
    return best;
  }

  function protectDistance(world) {
    return Math.min(DEFAULTS.protectRadius, world.streamRadius * 0.85);
  }

  // 1 while a ship is close enough to read, then shrinks out before the stream edge.
  function visibilityFade(distance, start = DEFAULTS.fadeStart, end = DEFAULTS.fadeEnd) {
    if (!(distance > start)) return 1;
    if (distance >= end) return 0;
    return 1 - (distance - start) / Math.max(1e-6, end - start);
  }

  function findOpenHeight(sample, surfaceHeight, x, z, random) {
    const ground = surfaceHeight ? surfaceHeight(x, z) : 0;
    const tries = [
      ground + 16 + random() * 36,
      ground + 48,
      ground - 22,
      ground - 55,
      ground - 92,
      24,
      -36
    ];
    for (const y of tries) {
      if (!sample || sample(x, y, z) < -5) return y;
    }
    return ground + 28;
  }

  function makeBoid(world, flock, random, index) {
    const scale = DEFAULTS.minScale + random() * (DEFAULTS.maxScale - DEFAULTS.minScale);
    const angle = random() * Math.PI * 2;
    const radius = 6 + random() * 16;
    const origin = flock.anchor || flock.home;
    const position = {
      x: origin.x + Math.cos(angle) * radius,
      y: origin.y + (random() - 0.5) * 10,
      z: origin.z + Math.sin(angle) * radius
    };
    const boid = {
      kind: 'boid',
      id: world.nextId++,
      flockId: flock.id,
      name: `Boid ${world.nextId}`,
      color: COLORS[index % COLORS.length],
      scale,
      radius: DEFAULTS.terrainRadius * scale,
      position,
      velocity: {
        x: (random() - 0.5) * 8,
        y: (random() - 0.5) * 3,
        z: (random() - 0.5) * 8
      },
      knockVel: { x: 0, y: 0, z: 0 },
      hidden: false,
      glideSeenApart: true,
      entity: null
    };
    world.boids.push(boid);
    flock.members.push(boid);
    return boid;
  }

  function cellSkipsFlock(world, ix, iz) {
    if (world.flocks.has(cellKey(ix, iz))) return true;
    const random = mulberry32(hashCell(world.seed, ix, iz));
    return random() > 0.94 && world.flocks.size > 8;
  }

  function spawnFlock(world, ix, iz, sample, surfaceHeight) {
    const key = cellKey(ix, iz);
    if (world.flocks.has(key)) return world.flocks.get(key);
    const hashed = hashCell(world.seed, ix, iz);
    const random = mulberry32(hashed);
    if (random() > 0.94 && world.flocks.size > 8) return null;
    const remaining = Math.max(0, world.targetCount - world.boids.length);
    if (remaining <= 0) return null;
    const size = Math.min(DEFAULTS.maxFlock, remaining, 6 + Math.floor(random() * 7));
    const homeX = (ix + 0.18 + random() * 0.64) * world.cellSize;
    const homeZ = (iz + 0.18 + random() * 0.64) * world.cellSize;
    const homeY = findOpenHeight(sample, surfaceHeight, homeX, homeZ, random);
    const home = { x: homeX, y: homeY, z: homeZ };
    const flock = {
      id: world.nextFlock++,
      key,
      ix,
      iz,
      home,
      anchor: home,
      members: [],
      pending: false
    };
    for (let i = 0; i < size; i += 1) makeBoid(world, flock, random, i);
    world.flocks.set(key, flock);
    return flock;
  }

  function removeFlock(world, flock) {
    if (!flock) return;
    const keep = [];
    const drop = new Set(flock.members);
    for (const boid of world.boids) {
      if (!drop.has(boid)) keep.push(boid);
    }
    world.boids.length = 0;
    for (const boid of keep) world.boids.push(boid);
    world.flocks.delete(flock.key);
  }

  function createWorld(options = {}) {
    const seed = Number.isFinite(options.seed) ? options.seed | 0 : 0;
    return {
      seed,
      cellSize: options.cellSize || DEFAULTS.cellSize,
      streamRadius: options.streamRadius || DEFAULTS.streamRadius,
      targetCount: Number.isFinite(options.count) ? Math.max(0, options.count | 0) : DEFAULTS.count,
      sample: options.sample || null,
      surfaceHeight: options.surfaceHeight || null,
      flocks: new Map(),
      boids: [],
      nextId: 1,
      nextFlock: 1,
      frame: 0,
      lastCellX: null,
      lastCellZ: null
    };
  }

  function syncStream(world, user) {
    const sample = world.sample;
    const surfaceHeight = world.surfaceHeight;
    const size = world.cellSize;
    const radius = world.streamRadius;
    const protect = protectDistance(world);
    const minX = cellCoord(user.x - radius, size);
    const maxX = cellCoord(user.x + radius, size);
    const minZ = cellCoord(user.z - radius, size);
    const maxZ = cellCoord(user.z + radius, size);
    const needed = new Set();
    const missing = [];

    if (!Number.isFinite(user.x) || !Number.isFinite(user.y) || !Number.isFinite(user.z)) return;

    for (let iz = minZ; iz <= maxZ; iz += 1) {
      for (let ix = minX; ix <= maxX; ix += 1) {
        const cx = (ix + 0.5) * size;
        const cz = (iz + 0.5) * size;
        const dist = hypot3(cx - user.x, 0, cz - user.z);
        if (dist > radius) continue;
        const key = cellKey(ix, iz);
        needed.add(key);
        if (!world.flocks.has(key)) missing.push({ ix, iz, dist });
      }
    }
    missing.sort((a, b) => a.dist - b.dist);

    for (const flock of [...world.flocks.values()]) {
      if (needed.has(flock.key)) continue;
      if (flockDistance(flock, user) <= protect) continue;
      removeFlock(world, flock);
    }

    function farthestEvictable() {
      let pick = null;
      let best = protect;
      for (const flock of world.flocks.values()) {
        const dist = flockDistance(flock, user);
        if (dist <= protect) continue;
        if (!pick || dist > best) {
          pick = flock;
          best = dist;
        }
      }
      return pick;
    }

    for (const cell of missing) {
      if (cellSkipsFlock(world, cell.ix, cell.iz)) continue;
      while (world.boids.length >= world.targetCount) {
        const victim = farthestEvictable();
        if (!victim) return;
        removeFlock(world, victim);
      }
      spawnFlock(world, cell.ix, cell.iz, sample, surfaceHeight);
    }
  }

  function seek(boid, tx, ty, tz, weight, maxSpeed, maxForce) {
    let dx = tx - boid.position.x;
    let dy = ty - boid.position.y;
    let dz = tz - boid.position.z;
    const dist = hypot3(dx, dy, dz);
    if (dist < 0.01) return;
    const scale = maxSpeed / dist;
    dx = dx * scale - boid.velocity.x;
    dy = dy * scale - boid.velocity.y;
    dz = dz * scale - boid.velocity.z;
    const steer = { x: dx, y: dy, z: dz };
    limit3(steer, maxForce);
    boid._ax += steer.x * weight;
    boid._ay += steer.y * weight;
    boid._az += steer.z * weight;
  }

  function avoidTerrain(boid, sample, radius) {
    if (!sample) return false;
    const p = boid.position;
    const density = sample(p.x, p.y, p.z);
    const speed = hypot3(boid.velocity.x, boid.velocity.y, boid.velocity.z) || 1;
    const look = DEFAULTS.terrainLookahead * Math.max(0.7, boid.scale);
    const ahead = sample(
      p.x + (boid.velocity.x / speed) * look,
      p.y + (boid.velocity.y / speed) * look,
      p.z + (boid.velocity.z / speed) * look
    );
    if (density < -radius && ahead < -radius) return false;

    const e = DEFAULTS.terrainProbe;
    const gx = sample(p.x + e, p.y, p.z) - sample(p.x - e, p.y, p.z);
    const gy = sample(p.x, p.y + e, p.z) - sample(p.x, p.y - e, p.z);
    const gz = sample(p.x, p.y, p.z + e) - sample(p.x, p.y, p.z - e);
    let nx = -gx;
    let ny = -gy;
    let nz = -gz;
    let length = hypot3(nx, ny, nz);
    if (length < 0.0001) {
      nx = 0;
      ny = 1;
      nz = 0;
      length = 1;
    }
    nx /= length;
    ny /= length;
    nz /= length;

    const threat = Math.max(0, density + radius) + Math.max(0, ahead + radius) * 0.65;
    boid.velocity.x += nx * threat * 7.5;
    boid.velocity.y += ny * threat * 7.5;
    boid.velocity.z += nz * threat * 7.5;

    const inward = boid.velocity.x * nx + boid.velocity.y * ny + boid.velocity.z * nz;
    if (inward < 0) {
      boid.velocity.x -= nx * inward;
      boid.velocity.y -= ny * inward;
      boid.velocity.z -= nz * inward;
    }

    if (density > -radius) {
      const push = Math.min(5.5, density + radius + 0.18);
      p.x += nx * push;
      p.y += ny * push;
      p.z += nz * push;
      return true;
    }
    return false;
  }

  function tickFlock(world, flock, dt, ctx) {
    const members = flock.members;
    const user = ctx.user;
    const interest = ctx.interest;
    const maxSpeed = DEFAULTS.maxSpeed;
    const maxForce = DEFAULTS.maxForce;
    const sepDist = DEFAULTS.separationDist;
    const aliDist = DEFAULTS.alignmentDist;
    const cohDist = DEFAULTS.cohesionDist;

    for (const boid of members) {
      boid._ax = 0;
      boid._ay = 0;
      boid._az = 0;
      let sepX = 0, sepY = 0, sepZ = 0, sepCount = 0;
      let aliX = 0, aliY = 0, aliZ = 0, aliCount = 0;
      let cohX = 0, cohY = 0, cohZ = 0, cohCount = 0;

      for (const other of members) {
        if (other === boid) continue;
        const dx = boid.position.x - other.position.x;
        const dy = boid.position.y - other.position.y;
        const dz = boid.position.z - other.position.z;
        const dist = hypot3(dx, dy, dz);
        if (dist < sepDist * Math.max(boid.scale, other.scale) && dist > 0.01) {
          const inv = 1 / (dist * dist);
          sepX += dx * inv;
          sepY += dy * inv;
          sepZ += dz * inv;
          sepCount += 1;
        }
        if (dist < aliDist) {
          aliX += other.velocity.x;
          aliY += other.velocity.y;
          aliZ += other.velocity.z;
          aliCount += 1;
        }
        if (dist < cohDist) {
          cohX += other.position.x;
          cohY += other.position.y;
          cohZ += other.position.z;
          cohCount += 1;
        }
      }

      if (sepCount) seek(boid, boid.position.x + sepX / sepCount, boid.position.y + sepY / sepCount, boid.position.z + sepZ / sepCount, 1.4, maxSpeed, maxForce);
      if (aliCount) {
        const ali = { x: aliX / aliCount, y: aliY / aliCount, z: aliZ / aliCount };
        limit3(ali, maxSpeed);
        const steer = { x: ali.x - boid.velocity.x, y: ali.y - boid.velocity.y, z: ali.z - boid.velocity.z };
        limit3(steer, maxForce);
        boid._ax += steer.x * 0.8;
        boid._ay += steer.y * 0.8;
        boid._az += steer.z * 0.8;
      }
      if (cohCount) seek(boid, cohX / cohCount, cohY / cohCount, cohZ / cohCount, 0.6, maxSpeed, maxForce);

      seek(boid, flock.home.x, flock.home.y, flock.home.z, 0.28, maxSpeed, maxForce);

      if (user && interest > 0.35) {
        const distToUser = hypot3(user.x - boid.position.x, user.y - boid.position.y, user.z - boid.position.z);
        if (distToUser < DEFAULTS.interestRadius * 1.6) {
          seek(boid, user.x, user.y, user.z, 0.9 * interest, maxSpeed, maxForce);
        }
      }

      boid._ax += (ctx.random() - 0.5) * 0.4;
      boid._ay += (ctx.random() - 0.5) * 0.2;
      boid._az += (ctx.random() - 0.5) * 0.4;

      boid.velocity.x += boid._ax;
      boid.velocity.y += boid._ay;
      boid.velocity.z += boid._az;
      limit3(boid.velocity, maxSpeed * (0.82 + 0.18 * boid.scale));

      boid.position.x += boid.velocity.x * dt;
      boid.position.y += boid.velocity.y * dt;
      boid.position.z += boid.velocity.z * dt;

      if (boid.knockVel) {
        boid.position.x += boid.knockVel.x * dt;
        boid.position.y += boid.knockVel.y * dt;
        boid.position.z += boid.knockVel.z * dt;
        const decay = Math.exp(-3.1 * dt);
        boid.knockVel.x *= decay;
        boid.knockVel.y *= decay;
        boid.knockVel.z *= decay;
      }

      if (!Number.isFinite(boid.position.x) || !Number.isFinite(boid.position.y) || !Number.isFinite(boid.position.z)) {
        boid.position.x = flock.home.x;
        boid.position.y = flock.home.y;
        boid.position.z = flock.home.z;
        boid.velocity.x = 0;
        boid.velocity.y = 0;
        boid.velocity.z = 0;
      }

      const homeDist = hypot3(boid.position.x - flock.home.x, boid.position.y - flock.home.y, boid.position.z - flock.home.z);
      if (homeDist > DEFAULTS.homeRadius * 1.8) {
        seek(boid, flock.home.x, flock.home.y, flock.home.z, 1.1, maxSpeed, maxForce);
      }
    }
  }

  function lodForDistance(distance) {
    if (distance < DEFAULTS.nearRadius) return 'near';
    if (distance < DEFAULTS.midRadius) return 'mid';
    return 'far';
  }

  function tick(world, dt, ctx = {}) {
    const seconds = Math.max(0.008, Math.min(0.05, dt || 0.016));
    const user = ctx.user || { x: 0, y: 70, z: 0 };
    world.frame += 1;
    if (world.sample !== ctx.sample && ctx.sample) world.sample = ctx.sample;
    if (world.surfaceHeight !== ctx.surfaceHeight && ctx.surfaceHeight) world.surfaceHeight = ctx.surfaceHeight;

    const cellX = cellCoord(user.x, world.cellSize);
    const cellZ = cellCoord(user.z, world.cellSize);
    if (world.lastCellX !== cellX || world.lastCellZ !== cellZ || world.frame % 20 === 1) {
      syncStream(world, user);
      world.lastCellX = cellX;
      world.lastCellZ = cellZ;
    }

    const random = ctx.random || Math.random;
    const interest = ctx.interest === undefined ? 0.5 : ctx.interest;
    const sample = world.sample;

    for (const flock of world.flocks.values()) {
      const dx = flock.home.x - user.x;
      const dy = flock.home.y - user.y;
      const dz = flock.home.z - user.z;
      const distance = hypot3(dx, dy, dz);
      const lod = lodForDistance(distance);
      if (lod === 'far' && (world.frame + flock.id) % 8 !== 0) continue;
      if (lod === 'mid' && (world.frame + flock.id) % 3 !== 0) continue;
      const step = lod === 'far' ? seconds * 8 : lod === 'mid' ? seconds * 3 : seconds;
      tickFlock(world, flock, step, { user, interest, random });
      for (const boid of flock.members) {
        avoidTerrain(boid, sample, boid.radius);
      }
    }
  }

  function nearby(world, position, radius) {
    const found = [];
    const r2 = radius * radius;
    for (const boid of world.boids) {
      const dx = boid.position.x - position.x;
      const dy = boid.position.y - position.y;
      const dz = boid.position.z - position.z;
      if (dx * dx + dy * dy + dz * dz <= r2) found.push(boid);
    }
    return found;
  }

  return {
    DEFAULTS,
    COLORS,
    createWorld,
    tick,
    syncStream,
    nearby,
    presentationTurn,
    visibilityFade,
    flockDistance,
    avoidTerrain,
    lodForDistance,
    findOpenHeight,
    hashCell,
    mulberry32
  };
});
