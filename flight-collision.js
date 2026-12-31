(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideCollision = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const EDGE = Math.SQRT1_2;
  // Axis samples miss diagonal terrace risers and thin landform corners, so the
  // sphere also probes the twelve edge directions.
  const SPHERE_PROBES = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [EDGE, EDGE, 0], [EDGE, -EDGE, 0], [-EDGE, EDGE, 0], [-EDGE, -EDGE, 0],
    [EDGE, 0, EDGE], [EDGE, 0, -EDGE], [-EDGE, 0, EDGE], [-EDGE, 0, -EDGE],
    [0, EDGE, EDGE], [0, EDGE, -EDGE], [0, -EDGE, EDGE], [0, -EDGE, -EDGE]
  ];

  function gradientAt(sample, position, epsilon) {
    const x = sample(position.x + epsilon, position.y, position.z) - sample(position.x - epsilon, position.y, position.z);
    const y = sample(position.x, position.y + epsilon, position.z) - sample(position.x, position.y - epsilon, position.z);
    const z = sample(position.x, position.y, position.z + epsilon) - sample(position.x, position.y, position.z - epsilon);
    return { x, y, z, length: Math.hypot(x, y, z) };
  }

  function contact(sample, position, radius, proximity) {
    const density = sample(position.x, position.y, position.z);
    // Heightfield density is vertical separation, not distance to nearby rock.
    // A camera more than `proximity` above the ground can still overlap a lid,
    // blade, or terrace riser, so the far-field skip has to inspect the sphere.
    if (density < -proximity) {
      let nearField = false;
      for (let index = 0; index < SPHERE_PROBES.length; index++) {
        const probe = SPHERE_PROBES[index];
        const value = sample(position.x + probe[0] * radius, position.y + probe[1] * radius, position.z + probe[2] * radius);
        if (value >= -proximity) { nearField = true; break; }
      }
      if (!nearField) return { clearance: density, normal: null, gradient: 1 };
    }

    const epsilon = 0.5;
    const center = gradientAt(sample, position, epsilon);
    let clearance = density + radius * center.length / (2 * epsilon);
    let point = position;
    let hitProbe = null;
    for (let index = 0; index < SPHERE_PROBES.length; index++) {
      const probe = SPHERE_PROBES[index];
      const candidate = {
        x: position.x + probe[0] * radius,
        y: position.y + probe[1] * radius,
        z: position.z + probe[2] * radius
      };
      const value = sample(candidate.x, candidate.y, candidate.z);
      if (value > clearance) {
        clearance = value;
        point = candidate;
        hitProbe = probe;
      }
    }
    const field = point === position ? center : gradientAt(sample, point, epsilon);
    const gradient = field.length / (2 * epsilon);
    // Terrace risers make heightfield gradients huge, so a probe hit uses the
    // opposite probe direction instead of that unstable finite difference.
    if (hitProbe && clearance > 0) {
      const length = Math.hypot(hitProbe[0], hitProbe[1], hitProbe[2]) || 1;
      return {
        clearance,
        normal: { x: -hitProbe[0] / length, y: -hitProbe[1] / length, z: -hitProbe[2] / length },
        gradient: Math.min(Math.max(gradient, 0.5), 3)
      };
    }
    if (gradient < 0.00001) return { clearance, normal: null, gradient: 0 };
    return { clearance, normal: { x: -field.x / field.length, y: -field.y / field.length, z: -field.z / field.length }, gradient };
  }

  function move(start, displacement, sample, options = {}) {
    const radius = options.radius === undefined ? 1.5 : options.radius;
    const maxStep = options.maxStep || 0.75;
    const proximity = options.proximity || 12;
    const skin = 0.01;
    const position = { x: start.x, y: start.y, z: start.z };
    const steps = Math.max(1, Math.ceil(Math.hypot(displacement.x, displacement.y, displacement.z) / maxStep));
    const step = { x: displacement.x / steps, y: displacement.y / steps, z: displacement.z / steps };
    let collided = false;
    const pushOut = () => {
      let current = contact(sample, position, radius, proximity);
      for (let attempt = 0; current.clearance > 0 && current.normal && attempt < 6; attempt++) {
        const push = Math.min(4, current.clearance / Math.max(current.gradient, 0.5) + skin);
        position.x += current.normal.x * push;
        position.y += current.normal.y * push;
        position.z += current.normal.z * push;
        current = contact(sample, position, radius, proximity);
        collided = true;
      }
      return current;
    };
    let current = pushOut();
    if (current.clearance > 0) return { position, collided: true };

    for (let index = 0; index < steps; index++) {
      let remaining = { ...step };
      for (let attempt = 0; attempt < 3; attempt++) {
        const target = { x: position.x + remaining.x, y: position.y + remaining.y, z: position.z + remaining.z };
        const next = contact(sample, target, radius, proximity);
        if (next.clearance <= 0) { Object.assign(position, target); break; }
        collided = true;
        if (!next.normal) break;
        let low = 0;
        let high = 1;
        for (let iteration = 0; iteration < 6; iteration++) {
          const middle = (low + high) / 2;
          const probe = { x: position.x + remaining.x * middle, y: position.y + remaining.y * middle, z: position.z + remaining.z * middle };
          const centerDensity = sample(probe.x, probe.y, probe.z);
          const edgeDensity = sample(probe.x - next.normal.x * radius, probe.y - next.normal.y * radius, probe.z - next.normal.z * radius);
          if (Math.max(edgeDensity, centerDensity + radius * next.gradient) <= 0) low = middle;
          else high = middle;
        }
        position.x += remaining.x * low + next.normal.x * skin;
        position.y += remaining.y * low + next.normal.y * skin;
        position.z += remaining.z * low + next.normal.z * skin;
        const left = 1 - low;
        const dot = remaining.x * next.normal.x + remaining.y * next.normal.y + remaining.z * next.normal.z;
        const inward = Math.min(0, dot);
        remaining = {
          x: (remaining.x - next.normal.x * inward) * left,
          y: (remaining.y - next.normal.y * inward) * left,
          z: (remaining.z - next.normal.z * inward) * left
        };
        if (Math.hypot(remaining.x, remaining.y, remaining.z) < 0.0001) break;
      }
    }
    if (collided) pushOut();
    return { position, collided };
  }

  return { move, contact };
});
