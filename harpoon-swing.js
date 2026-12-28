(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideHarpoonSwing = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = Object.freeze({
    gravity: 18,
    maxFall: 36,
    reelSpeed: 68,
    arrivalRadius: 3.5,
    drag: 0.28,
    maxSpeed: 120,
    releaseDamp: 4.5
  });

  function hypot3(x, y, z) {
    return Math.hypot(x, y, z);
  }

  function clampSpeed(velocity, maxSpeed) {
    const cap = Number.isFinite(maxSpeed) ? Math.max(0, maxSpeed) : DEFAULTS.maxSpeed;
    const mag = hypot3(velocity.x, velocity.y, velocity.z);
    if (!(cap > 0) || mag <= cap || mag < 1e-8) return velocity;
    const scale = cap / mag;
    velocity.x *= scale;
    velocity.y *= scale;
    velocity.z *= scale;
    return velocity;
  }

  function attach(input) {
    const px = input?.px || 0;
    const py = input?.py || 0;
    const pz = input?.pz || 0;
    const ax = input?.ax || 0;
    const ay = input?.ay || 0;
    const az = input?.az || 0;
    return {
      ropeLength: Math.max(0.05, hypot3(ax - px, ay - py, az - pz)),
      vx: Number.isFinite(input?.vx) ? input.vx : 0,
      vy: Number.isFinite(input?.vy) ? input.vy : 0,
      vz: Number.isFinite(input?.vz) ? input.vz : 0
    };
  }

  function step(input) {
    const dt = Math.max(0, Math.min(0.05, Number.isFinite(input?.dt) ? input.dt : 0.016));
    const gravity = Number.isFinite(input?.gravity) ? input.gravity : DEFAULTS.gravity;
    const maxFall = Number.isFinite(input?.maxFall) ? input.maxFall : DEFAULTS.maxFall;
    const reelSpeed = Number.isFinite(input?.reelSpeed) ? Math.max(0, input.reelSpeed) : DEFAULTS.reelSpeed;
    const arrivalRadius = Number.isFinite(input?.arrivalRadius) ? Math.max(0.05, input.arrivalRadius) : DEFAULTS.arrivalRadius;
    const drag = Number.isFinite(input?.drag) ? Math.max(0, input.drag) : DEFAULTS.drag;
    const maxSpeed = Number.isFinite(input?.maxSpeed) ? input.maxSpeed : DEFAULTS.maxSpeed;

    let px = input?.px || 0;
    let py = input?.py || 0;
    let pz = input?.pz || 0;
    const ax = input?.ax || 0;
    const ay = input?.ay || 0;
    const az = input?.az || 0;
    let vx = Number.isFinite(input?.vx) ? input.vx : 0;
    let vy = Number.isFinite(input?.vy) ? input.vy : 0;
    let vz = Number.isFinite(input?.vz) ? input.vz : 0;
    let ropeLength = Number.isFinite(input?.ropeLength)
      ? Math.max(arrivalRadius, input.ropeLength)
      : Math.max(arrivalRadius, hypot3(ax - px, ay - py, az - pz));

    const startDist = hypot3(ax - px, ay - py, az - pz);
    if (startDist <= arrivalRadius) {
      return {
        px, py, pz, vx, vy, vz, ropeLength,
        arrived: true,
        dx: 0, dy: 0, dz: 0
      };
    }

    vy -= gravity * dt;
    if (vy < -maxFall) vy = -maxFall;

    if (drag > 0 && dt > 0) {
      const damp = Math.exp(-drag * dt);
      vx *= damp;
      vy *= damp;
      vz *= damp;
    }

    {
      const mag = hypot3(vx, vy, vz);
      if (maxSpeed > 0 && mag > maxSpeed) {
        const scale = maxSpeed / mag;
        vx *= scale;
        vy *= scale;
        vz *= scale;
      }
    }

    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;

    const minRope = Math.max(0.05, arrivalRadius * 0.5);
    ropeLength = Math.max(minRope, ropeLength - reelSpeed * dt);

    let dx = ax - px;
    let dy = ay - py;
    let dz = az - pz;
    let dist = hypot3(dx, dy, dz);

    if (dist > ropeLength && dist > 1e-8) {
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      px = ax - nx * ropeLength;
      py = ay - ny * ropeLength;
      pz = az - nz * ropeLength;
      const radial = vx * nx + vy * ny + vz * nz;
      if (radial < 0) {
        vx -= radial * nx;
        vy -= radial * ny;
        vz -= radial * nz;
      }
      dx = ax - px;
      dy = ay - py;
      dz = az - pz;
      dist = hypot3(dx, dy, dz);
    }

    {
      const mag = hypot3(vx, vy, vz);
      if (maxSpeed > 0 && mag > maxSpeed) {
        const scale = maxSpeed / mag;
        vx *= scale;
        vy *= scale;
        vz *= scale;
      }
    }

    return {
      px, py, pz, vx, vy, vz, ropeLength,
      arrived: dist <= arrivalRadius,
      dx: px - (input?.px || 0),
      dy: py - (input?.py || 0),
      dz: pz - (input?.pz || 0)
    };
  }

  function releaseMomentum(velocity) {
    return {
      x: Number.isFinite(velocity?.x) ? velocity.x : (Number.isFinite(velocity?.vx) ? velocity.vx : 0),
      y: Number.isFinite(velocity?.y) ? velocity.y : (Number.isFinite(velocity?.vy) ? velocity.vy : 0),
      z: Number.isFinite(velocity?.z) ? velocity.z : (Number.isFinite(velocity?.vz) ? velocity.vz : 0)
    };
  }

  function decayRelease(momentum, dt, damp, options) {
    const seconds = Math.max(0, Number.isFinite(dt) ? dt : 0);
    const rate = Number.isFinite(damp) ? Math.max(0, damp) : DEFAULTS.releaseDamp;
    const blend = Math.min(1, seconds * rate);
    const x = (momentum?.x || 0) * (1 - blend);
    const keepVertical = Boolean(options && options.keepVertical);
    const y = keepVertical ? (momentum?.y || 0) * (1 - blend) : 0;
    const z = (momentum?.z || 0) * (1 - blend);
    return {
      x: Math.abs(x) < 0.04 ? 0 : x,
      y: keepVertical && Math.abs(y) >= 0.04 ? y : 0,
      z: Math.abs(z) < 0.04 ? 0 : z
    };
  }

  function shouldDetachOnCollision(state) {
    if (!state || !state.active) return false;
    return Boolean(state.collided || state.flyerHit);
  }

  function momentumActive(momentum) {
    return hypot3(momentum?.x || 0, momentum?.y || 0, momentum?.z || 0) > 0.05;
  }

  return {
    DEFAULTS,
    attach,
    step,
    releaseMomentum,
    decayRelease,
    momentumActive,
    clampSpeed,
    shouldDetachOnCollision
  };
});
