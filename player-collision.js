(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlidePlayerCollision = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = {
    radius: 2.35,
    harpoonRadius: 2.75,
    minBump: 18,
    maxBump: 32,
    closingGain: 0.45,
    harpoonScale: 0.5,
    cooldownMs: 360,
    decay: 3.1,
    shove: 2.6,
    skin: 0.06,
    rayMin: 2.2
  };

  function hypot3(x, y, z) {
    return Math.hypot(x, y, z);
  }

  function awayNormal(self, other) {
    const x = self.x - other.x;
    const y = self.y - other.y;
    const z = self.z - other.z;
    const length = hypot3(x, y, z);
    if (length < 0.00001) return { x: 1, y: 0, z: 0 };
    return { x: x / length, y: y / length, z: z / length };
  }

  function distance(a, b) {
    return hypot3(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  function overlapping(a, b, radius = DEFAULTS.radius) {
    const reach = radius * 2;
    return distance(a, b) < reach;
  }

  function closingSpeed(selfVel, otherVel, away) {
    const vx = (selfVel?.x || 0) - (otherVel?.x || 0);
    const vy = (selfVel?.y || 0) - (otherVel?.y || 0);
    const vz = (selfVel?.z || 0) - (otherVel?.z || 0);
    return Math.max(0, -(vx * away.x + vy * away.y + vz * away.z));
  }

  function bumpForce(closing, scale = 1) {
    const speed = Number.isFinite(closing) ? Math.max(0, closing) : 0;
    const magnitude = Math.min(DEFAULTS.maxBump, DEFAULTS.minBump + speed * DEFAULTS.closingGain);
    return magnitude * scale;
  }

  function harpoonForce(closing) {
    return bumpForce(closing === undefined ? 12 : closing, DEFAULTS.harpoonScale);
  }

  function separate(self, other, radius = DEFAULTS.radius) {
    const normal = awayNormal(self, other);
    const dist = distance(self, other);
    const minDist = radius * 2 + DEFAULTS.skin;
    if (dist >= minDist) {
      return { position: { x: self.x, y: self.y, z: self.z }, separated: false, normal, overlap: 0 };
    }
    const push = minDist - dist;
    return {
      position: {
        x: self.x + normal.x * push,
        y: self.y + normal.y * push,
        z: self.z + normal.z * push
      },
      separated: true,
      normal,
      overlap: push
    };
  }

  function raySphere(origin, dir, center, radius = DEFAULTS.harpoonRadius, maxRange = 1000) {
    const ox = origin.x - center.x;
    const oy = origin.y - center.y;
    const oz = origin.z - center.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z;
    const c = ox * ox + oy * oy + oz * oz - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    let t = -b - root;
    if (t < DEFAULTS.rayMin) t = -b + root;
    if (t < DEFAULTS.rayMin || t > maxRange) return null;
    return {
      distance: t,
      point: {
        x: origin.x + dir.x * t,
        y: origin.y + dir.y * t,
        z: origin.z + dir.z * t
      }
    };
  }

  function decay(velocity, seconds, rate = DEFAULTS.decay) {
    const factor = Math.exp(-rate * Math.max(0, seconds));
    return {
      x: (velocity?.x || 0) * factor,
      y: (velocity?.y || 0) * factor,
      z: (velocity?.z || 0) * factor
    };
  }

  function shouldBump({ overlapping: hit, wasOverlapping, seenApart, now, lastBumpAt, cooldownMs = DEFAULTS.cooldownMs }) {
    if (!hit || !seenApart || wasOverlapping) return false;
    if (Number.isFinite(lastBumpAt) && now - lastBumpAt < cooldownMs) return false;
    return true;
  }

  function knockVector(normal, force) {
    return { x: normal.x * force, y: normal.y * force, z: normal.z * force };
  }

  function shovePoint(position, normal, distance = DEFAULTS.shove) {
    return {
      x: position.x + normal.x * distance,
      y: position.y + normal.y * distance,
      z: position.z + normal.z * distance
    };
  }

  function bumpTravel(force, rate = DEFAULTS.decay) {
    return Math.max(0, force) / Math.max(0.001, rate);
  }

  return {
    DEFAULTS,
    awayNormal,
    distance,
    overlapping,
    closingSpeed,
    bumpForce,
    harpoonForce,
    separate,
    raySphere,
    decay,
    shouldBump,
    knockVector,
    shovePoint,
    bumpTravel
  };
});
