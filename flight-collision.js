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

  // Chunk cells are about 4.7 m, so a steep visible face can sit in front of the
  // analytic contact. Heightfield clearance is in density units, and a steep
  // wall gradient is often well above 1, so the extra gap is applied in metres.
  // Sliding along that face can still close on a protruding triangle, so the
  // margin is large enough to keep the camera about one metre outside.
  const VERTICAL_WALL_MARGIN = 1.85;
  const VERTICAL_WALL_NORMAL_Y = 0.8;

  function contact(sample, position, radius, proximity, options = {}) {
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
      if (!nearField) {
        return { clearance: density, normal: null, gradient: 1, rawClearance: density, rawNormal: null, rawGradient: 1 };
      }
    }

    const epsilon = 0.5;
    const center = gradientAt(sample, position, epsilon);
    let clearance = density + radius * center.length / (2 * epsilon);
    let point = position;
    let hitProbe = null;
    const margin = options.verticalMargin || 0;
    const normalLimit = options.verticalNormalY === undefined ? VERTICAL_WALL_NORMAL_Y : options.verticalNormalY;
    let steepClearance = -Infinity;
    let steepProbe = null;
    let steepField = null;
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
      // A floor can be the closest contact while a steep face is already
      // inside the wall buffer. A sideways probe only counts when the field
      // there is actually a steep face, not merely open floor beside the camera.
      if (margin > 0 && value > density + 0.02 && value > steepClearance) {
        const probeField = gradientAt(sample, candidate, epsilon);
        if (probeField.length > 0.00001 && Math.abs(probeField.y / probeField.length) < normalLimit) {
          steepClearance = value;
          steepProbe = probe;
          steepField = probeField;
        }
      }
    }
    const field = point === position ? center : gradientAt(sample, point, epsilon);
    const gradient = field.length / (2 * epsilon);
    // Terrace risers make heightfield gradients huge, so a probe hit uses the
    // opposite probe direction instead of that unstable finite difference.
    let hit;
    if (hitProbe && clearance > 0) {
      const length = Math.hypot(hitProbe[0], hitProbe[1], hitProbe[2]) || 1;
      hit = {
        clearance,
        normal: { x: -hitProbe[0] / length, y: -hitProbe[1] / length, z: -hitProbe[2] / length },
        gradient: Math.min(Math.max(gradient, 0.5), 3)
      };
    } else if (gradient < 0.00001) {
      hit = { clearance, normal: null, gradient: 0 };
    } else {
      hit = { clearance, normal: { x: -field.x / field.length, y: -field.y / field.length, z: -field.z / field.length }, gradient };
    }
    const raw = { clearance: hit.clearance, normal: hit.normal, gradient: hit.gradient };
    if (margin > 0) {
      let steep = null;
      if (hit.normal && Math.abs(hit.normal.y) < normalLimit) steep = hit;
      if (steepProbe && steepField) {
        const steepGradient = Math.min(Math.max(steepField.length / (2 * epsilon), 0.5), 3);
        const length = Math.hypot(steepProbe[0], steepProbe[1], steepProbe[2]) || 1;
        const probeSteep = {
          clearance: steepClearance,
          normal: { x: -steepProbe[0] / length, y: -steepProbe[1] / length, z: -steepProbe[2] / length },
          gradient: steepGradient
        };
        if (!steep || probeSteep.clearance + margin * probeSteep.gradient > steep.clearance + margin * Math.max(steep.gradient, 0.5)) {
          steep = probeSteep;
        }
      }
      if (steep) {
        const buffered = steep.clearance + margin * Math.max(steep.gradient, 0.5);
        if (buffered > hit.clearance) {
          hit = { clearance: buffered, normal: steep.normal, gradient: steep.gradient };
        }
      }
    }
    hit.rawClearance = raw.clearance;
    hit.rawNormal = raw.normal;
    hit.rawGradient = raw.gradient;
    return hit;
  }

  function rawContact(hit) {
    return { clearance: hit.rawClearance, normal: hit.rawNormal, gradient: hit.rawGradient };
  }

  // Buffered clearance is in density units. Dividing by the local gradient
  // turns "deeper into the wall buffer" into metres.
  function bufferDepthMetres(hit) {
    if (!hit.normal || !(hit.clearance > 0)) return 0;
    return hit.clearance / Math.max(hit.gradient || 0.5, 0.5);
  }

  function move(start, displacement, sample, options = {}) {
    const radius = options.radius === undefined ? 1.5 : options.radius;
    const maxStep = options.maxStep || 0.75;
    const proximity = options.proximity || 12;
    const skin = 0.01;
    const margin = options.verticalMargin === undefined ? VERTICAL_WALL_MARGIN : options.verticalMargin;
    const contactOptions = {
      verticalMargin: margin,
      verticalNormalY: options.verticalNormalY
    };
    const position = { x: start.x, y: start.y, z: start.z };
    const steps = Math.max(1, Math.ceil(Math.hypot(displacement.x, displacement.y, displacement.z) / maxStep));
    const step = { x: displacement.x / steps, y: displacement.y / steps, z: displacement.z / steps };
    let collided = false;
    // The steep-wall margin is a stopping distance. Only real solid overlap is
    // pushed out, so a pose that is merely inside the buffer is not yanked back.
    // One evaluation carries both the physical contact and the wall buffer.
    const readContact = (point) => contact(sample, point, radius, proximity, contactOptions);
    const solidContact = (point) => rawContact(readContact(point));
    const bufferContact = (point) => readContact(point);
    let recoveredSolid = false;
    const pushAlong = (readContact) => {
      let current = readContact(position);
      for (let attempt = 0; current.clearance > 0 && current.normal && attempt < 6; attempt++) {
        const push = Math.min(4, current.clearance / Math.max(current.gradient, 0.5) + skin);
        position.x += current.normal.x * push;
        position.y += current.normal.y * push;
        position.z += current.normal.z * push;
        current = readContact(position);
        collided = true;
      }
      return current;
    };
    const pushOutSolid = () => {
      let sawSolid = false;
      const current = pushAlong((point) => {
        const hit = solidContact(point);
        if (hit.clearance > 0) sawSolid = true;
        return hit;
      });
      if (sawSolid) recoveredSolid = true;
      // Restore the visible-wall gap only after a real solid overlap. A pose
      // that is merely inside the buffer is left in place.
      if (recoveredSolid && margin > 0) return pushAlong(bufferContact);
      return current;
    };
    let current = pushOutSolid();
    if (current.clearance > 0) return { position, collided: true };

    for (let index = 0; index < steps; index++) {
      let remaining = { ...step };
      for (let attempt = 0; attempt < 3; attempt++) {
        const target = { x: position.x + remaining.x, y: position.y + remaining.y, z: position.z + remaining.z };
        const next = readContact(target);
        const solidClearance = next.rawClearance;
        if (solidClearance <= 0 && next.clearance <= 0) {
          Object.assign(position, target);
          break;
        }
        const bufferedOnly = solidClearance <= 0;
        const here = bufferedOnly ? readContact(position) : null;
        const hereDepth = here ? bufferDepthMetres(here) : 0;
        const targetDepth = bufferDepthMetres(next);
        const normal = (here && here.normal) || next.normal;
        // Normal points out of the wall, so a negative dot is motion into it.
        // Reject that inward part before any depth slack. A 2 mm allowance
        // would otherwise accumulate across repeated glancing frames.
        const inwardMotion = normal
          ? remaining.x * normal.x + remaining.y * normal.y + remaining.z * normal.z
          : 0;
        // Already inside the buffer, a physically clear step may leave or slide
        // as long as it does not move deeper. Requiring the whole step to exit
        // the buffer traps ordinary retreat and tangent motion.
        if (bufferedOnly && hereDepth > 0 && inwardMotion >= -1e-6 && targetDepth <= hereDepth + 1e-6) {
          Object.assign(position, target);
          break;
        }
        collided = true;
        const hit = bufferedOnly ? next : rawContact(next);
        if (!hit.normal) break;
        let low = 0;
        let high = 1;
        const startedOutsideBuffer = bufferedOnly && hereDepth <= 0;
        for (let iteration = 0; iteration < 6; iteration++) {
          const middle = (low + high) / 2;
          const probe = { x: position.x + remaining.x * middle, y: position.y + remaining.y * middle, z: position.z + remaining.z * middle };
          if (bufferedOnly) {
            // Only a step that began outside the buffer searches for the entry
            // plane. An inward step that began inside stays at the current depth.
            if (startedOutsideBuffer && bufferContact(probe).clearance <= 0) low = middle;
            else if (!startedOutsideBuffer) break;
            else high = middle;
          } else {
            const centerDensity = sample(probe.x, probe.y, probe.z);
            const edgeDensity = sample(probe.x - hit.normal.x * radius, probe.y - hit.normal.y * radius, probe.z - hit.normal.z * radius);
            if (Math.max(edgeDensity, centerDensity + radius * hit.gradient) <= 0) low = middle;
            else high = middle;
          }
        }
        // A pose already inside the buffer stays put instead of taking an
        // outward skin step on every blocked frame.
        const alreadyBuffered = bufferedOnly && hereDepth > 0;
        const outward = alreadyBuffered ? 0 : skin;
        const nextNormal = hit;
        position.x += remaining.x * low + nextNormal.normal.x * outward;
        position.y += remaining.y * low + nextNormal.normal.y * outward;
        position.z += remaining.z * low + nextNormal.normal.z * outward;
        const left = 1 - low;
        const dot = remaining.x * nextNormal.normal.x + remaining.y * nextNormal.normal.y + remaining.z * nextNormal.normal.z;
        const inward = Math.min(0, dot);
        remaining = {
          x: (remaining.x - nextNormal.normal.x * inward) * left,
          y: (remaining.y - nextNormal.normal.y * inward) * left,
          z: (remaining.z - nextNormal.normal.z * inward) * left
        };
        if (Math.hypot(remaining.x, remaining.y, remaining.z) < 0.0001) break;
      }
    }
    if (collided || recoveredSolid) pushOutSolid();
    return { position, collided };
  }

  return { move, contact, VERTICAL_WALL_MARGIN };
});
