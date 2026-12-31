(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight-collision'));
  else root.GlideWalkMotion = factory(root.GlideCollision);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (collision) {
  const DEFAULTS = {
    radius: 1.5,
    hover: 0.28,
    stepHeight: 0.78,
    snap: 0.72,
    standSlopeDeg: 42,
    accel: 18,
    maxFall: 36,
    maxSlide: 12,
    proximity: 12,
    skin: 0.012
  };

  function hypot2(x, z) {
    return Math.hypot(x, z);
  }

  function copy(position) {
    return { x: position.x, y: position.y, z: position.z };
  }

  function contactAt(sample, position, radius, proximity) {
    return collision.contact(sample, position, radius, proximity);
  }

  function raiseOut(sample, position, radius, proximity, maxRise, skin) {
    const next = copy(position);
    let risen = 0;
    for (let attempt = 0; attempt < 8 && risen < maxRise; attempt++) {
      const hit = contactAt(sample, next, radius, proximity);
      if (hit.clearance <= 0) break;
      const push = Math.min(maxRise - risen, hit.clearance / Math.max(hit.gradient, 0.2) + skin);
      if (push <= 0.0001) break;
      next.y += push;
      risen += push;
    }
    return next;
  }

  function findGround(sample, position, maxDrop, options) {
    const radius = options.radius;
    const proximity = options.proximity;
    const skin = options.skin;
    const raised = raiseOut(sample, position, radius, proximity, Math.max(options.stepHeight, 0.4), skin);
    const step = 0.22;
    let clearY = raised.y;
    let probeY = raised.y;
    const floor = raised.y - Math.max(0, maxDrop);
    while (probeY > floor + 0.0001) {
      probeY = Math.max(floor, probeY - step);
      const hit = contactAt(sample, { x: raised.x, y: probeY, z: raised.z }, radius, proximity);
      if (hit.clearance > 0) {
        let low = probeY;
        let high = clearY;
        for (let i = 0; i < 12; i++) {
          const mid = (low + high) / 2;
          if (contactAt(sample, { x: raised.x, y: mid, z: raised.z }, radius, proximity).clearance > 0) low = mid;
          else high = mid;
        }
        return { position: { x: raised.x, y: high, z: raised.z }, grounded: true };
      }
      clearY = probeY;
    }
    return { position: { x: raised.x, y: raised.y, z: raised.z }, grounded: false };
  }

  function groundHeight(sample, x, z, fromY, options) {
    const found = findGround(sample, { x, y: fromY + 0.9, z }, 3.4, options);
    return found.grounded ? found.position.y : null;
  }

  function footprintSlope(sample, position, options) {
    const reach = Math.max(1.35, options.radius);
    const samples = [
      groundHeight(sample, position.x + reach, position.z, position.y, options),
      groundHeight(sample, position.x - reach, position.z, position.y, options),
      groundHeight(sample, position.x, position.z + reach, position.y, options),
      groundHeight(sample, position.x, position.z - reach, position.y, options)
    ];
    if (samples.some((value) => value == null)) {
      const local = contactAt(sample, position, options.radius, options.proximity);
      if (!local.normal) return { deg: 0, sx: 0, sz: 0 };
      const ny = Math.max(0.05, local.normal.y);
      return {
        deg: Math.acos(Math.max(-1, Math.min(1, local.normal.y))) * 180 / Math.PI,
        sx: -local.normal.x / ny,
        sz: -local.normal.z / ny
      };
    }
    const sx = (samples[0] - samples[1]) / (2 * reach);
    const sz = (samples[2] - samples[3]) / (2 * reach);
    return { deg: Math.atan(Math.hypot(sx, sz)) * 180 / Math.PI, sx, sz };
  }

  function tryHorizontal(sample, position, wish, options) {
    const wanted = hypot2(wish.x, wish.z);
    const radius = options.radius;
    if (wanted < 0.00001) return { position: copy(position), collided: false, progress: 0 };

    const lifted = raiseOut(
      sample,
      { x: position.x, y: position.y + options.hover, z: position.z },
      radius,
      options.proximity,
      0.2,
      options.skin
    );
    // Steep walkable slopes still slide. Only near-vertical contacts use the flight wall margin.
    const wallOptions = { radius, verticalNormalY: 0.45 };
    const base = collision.move(lifted, { x: wish.x, y: 0, z: wish.z }, sample, wallOptions);
    let chosen = base.position;
    let progress = hypot2(chosen.x - position.x, chosen.z - position.z);
    let collided = base.collided;

    if (progress < wanted * 0.94) {
      const raised = collision.move(lifted, { x: 0, y: options.stepHeight, z: 0 }, sample, wallOptions);
      const rise = raised.position.y - lifted.y;
      if (rise > 0.08) {
        const stepped = collision.move(raised.position, { x: wish.x, y: 0, z: wish.z }, sample, wallOptions);
        const stepProgress = hypot2(stepped.position.x - position.x, stepped.position.z - position.z);
        if (stepProgress > progress + 0.012) {
          chosen = stepped.position;
          progress = stepProgress;
          collided = true;
        }
      }
    }
    return { position: chosen, collided, progress };
  }

  function slideWish(slope, standSlopeDeg, accel, maxSlide, seconds) {
    if (slope.deg <= standSlopeDeg) return { x: 0, z: 0 };
    const downhill = Math.hypot(slope.sx, slope.sz);
    if (downhill < 0.0001) return { x: 0, z: 0 };
    const angle = slope.deg * Math.PI / 180;
    const speed = Math.min(maxSlide, accel * Math.sin(angle) * 0.62);
    return {
      x: (-slope.sx / downhill) * speed * seconds,
      z: (-slope.sz / downhill) * speed * seconds
    };
  }

  function moveAir(start, wish, verticalVelocity, seconds, sample, options) {
    const displacement = {
      x: wish.x,
      y: verticalVelocity * seconds,
      z: wish.z
    };
    const motion = collision.move(start, displacement, sample, { radius: options.radius, verticalNormalY: 0.45 });
    let position = motion.position;
    let vy = verticalVelocity;
    let grounded = false;
    if (vy > 0.05 && motion.collided && position.y < start.y + displacement.y - 0.004) vy = 0;
    if (vy <= 0.05) {
      const landed = findGround(sample, position, options.snap, options);
      if (landed.grounded && position.y - landed.position.y <= options.snap + 0.05) {
        position = landed.position;
        grounded = true;
        vy = 0;
      }
    }
    return { position, verticalVelocity: vy, grounded, collided: motion.collided || grounded, sliding: false };
  }

  function move(input) {
    const options = {
      ...DEFAULTS,
      ...(input.options || {}),
      radius: input.radius === undefined ? DEFAULTS.radius : input.radius,
      standSlopeDeg: input.standSlopeDeg === undefined ? DEFAULTS.standSlopeDeg : input.standSlopeDeg,
      accel: input.accel === undefined ? DEFAULTS.accel : input.accel,
      maxFall: input.maxFall === undefined ? DEFAULTS.maxFall : input.maxFall
    };
    const sample = input.sample;
    const seconds = Math.max(0, input.seconds || 0);
    const wish = { x: input.wish?.x || 0, z: input.wish?.z || 0 };
    let verticalVelocity = Number.isFinite(input.verticalVelocity) ? input.verticalVelocity : 0;
    const start = copy(input.start);
    const jumping = verticalVelocity > 0.2;
    const wasGrounded = Boolean(input.grounded) && !jumping;

    if (!wasGrounded || jumping) {
      return moveAir(start, wish, verticalVelocity, seconds, sample, options);
    }

    const walked = tryHorizontal(sample, start, wish, options);
    let position = walked.position;
    let collided = walked.collided;
    const drop = options.snap + options.hover + options.stepHeight * 0.35;
    let settled = findGround(sample, position, drop, options);
    if (!settled.grounded) {
      const falling = verticalVelocity < -0.01 ? verticalVelocity : Math.max(-options.maxFall, -options.accel * seconds);
      return moveAir(walked.position, { x: 0, z: 0 }, falling, seconds, sample, options);
    }
    position = settled.position;

    const idle = hypot2(wish.x, wish.z) < 0.0015;
    const stick = input.stick !== false;
    let sliding = false;
    let slopeDeg = 0;

    if (idle) {
      const slope = footprintSlope(sample, position, options);
      slopeDeg = slope.deg;
      if (stick && slope.deg <= options.standSlopeDeg) {
        position = { x: start.x, y: position.y, z: start.z };
        settled = findGround(sample, position, options.snap + 0.2, options);
        if (settled.grounded) position = settled.position;
      } else if (slope.deg > options.standSlopeDeg) {
        const slide = slideWish(slope, options.standSlopeDeg, options.accel, options.maxSlide, seconds);
        if (hypot2(slide.x, slide.z) > 0) {
          const slid = tryHorizontal(sample, position, slide, options);
          const landed = findGround(sample, slid.position, drop, options);
          if (landed.grounded) {
            position = landed.position;
            collided = true;
            sliding = true;
          }
        }
      }
    }

    return {
      position,
      verticalVelocity: 0,
      grounded: true,
      collided,
      sliding,
      slopeDeg
    };
  }

  return {
    DEFAULTS,
    findGround,
    footprintSlope,
    move
  };
});
