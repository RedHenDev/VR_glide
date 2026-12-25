(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideCollision = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function contact(sample, position, radius, proximity) {
    const density = sample(position.x, position.y, position.z);
    if (density < -proximity) return { clearance: density, normal: null, gradient: 1 };
    const epsilon = 0.5;
    const centerX = sample(position.x + epsilon, position.y, position.z) - sample(position.x - epsilon, position.y, position.z);
    const centerY = sample(position.x, position.y + epsilon, position.z) - sample(position.x, position.y - epsilon, position.z);
    const centerZ = sample(position.x, position.y, position.z + epsilon) - sample(position.x, position.y, position.z - epsilon);
    const centerLength = Math.hypot(centerX, centerY, centerZ);
    let clearance = density + radius * centerLength / (2 * epsilon);
    let point = position;
    for (const [x, y, z] of [[radius, 0, 0], [-radius, 0, 0], [0, radius, 0], [0, -radius, 0], [0, 0, radius], [0, 0, -radius]]) {
      const candidate = { x: position.x + x, y: position.y + y, z: position.z + z };
      const value = sample(candidate.x, candidate.y, candidate.z);
      if (value > clearance) { clearance = value; point = candidate; }
    }
    const x = point === position ? centerX : sample(point.x + epsilon, point.y, point.z) - sample(point.x - epsilon, point.y, point.z);
    const y = point === position ? centerY : sample(point.x, point.y + epsilon, point.z) - sample(point.x, point.y - epsilon, point.z);
    const z = point === position ? centerZ : sample(point.x, point.y, point.z + epsilon) - sample(point.x, point.y, point.z - epsilon);
    const gradient = Math.hypot(x, y, z) / (2 * epsilon);
    if (gradient < 0.00001) return { clearance, normal: null, gradient: 0 };
    const length = Math.hypot(x, y, z);
    return { clearance, normal: { x: -x / length, y: -y / length, z: -z / length }, gradient };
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
    let current = contact(sample, position, radius, proximity);
    for (let attempt = 0; current.clearance > 0 && current.normal && attempt < 4; attempt++) {
      const push = Math.min(4, current.clearance / current.gradient + skin);
      position.x += current.normal.x * push;
      position.y += current.normal.y * push;
      position.z += current.normal.z * push;
      current = contact(sample, position, radius, proximity);
      collided = true;
    }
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
    return { position, collided };
  }

  return { move, contact };
});