(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlidePyramidAim = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const BASE_CONE = 0.034;
  const FAR_CONE = 0.028;
  const CLICK_SLACK = 8;
  const DWELL_MS = 1500;
  let activeDwellMs = DWELL_MS;
  const COOLDOWN_MS = 280;

  function setDwellMs(ms) {
    if (Number.isFinite(ms) && ms > 0) activeDwellMs = ms;
    return activeDwellMs;
  }

  function getDwellMs() {
    return activeDwellMs;
  }

  function coneFor(distance, radius) {
    const reach = Math.max(0.001, distance);
    const spread = Math.min(0.09, (radius || 0) / reach);
    const far = Math.min(FAR_CONE, Math.max(0, (distance - 18) * 0.0011));
    return BASE_CONE + spread + far;
  }

  // Instant view-cone pick. Targets are world-space points; no scene walk.
  function pick(eye, dir, targets, range) {
    let best = -1;
    let bestAngle = Infinity;
    let bestDist = Infinity;
    const maxRange = range || 160;
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (!t || !t.live) continue;
      const vx = t.x - eye.x;
      const vy = t.y - eye.y;
      const vz = t.z - eye.z;
      const dist = Math.hypot(vx, vy, vz);
      if (dist < 0.15 || dist > maxRange) continue;
      const inv = 1 / dist;
      const dot = (vx * dir.x + vy * dir.y + vz * dir.z) * inv;
      if (dot <= 0.15) continue;
      const angle = Math.acos(Math.min(1, dot));
      if (angle > coneFor(dist, t.radius)) continue;
      if (angle < bestAngle - 0.004 || (Math.abs(angle - bestAngle) <= 0.004 && dist < bestDist)) {
        best = i;
        bestAngle = angle;
        bestDist = dist;
      }
    }
    return best;
  }

  function createDwell() {
    return { id: null, held: 0, armed: true };
  }

  function stepDwell(dwell, targetId, dtMs, enabled, dwellMs) {
    if (!enabled || !targetId) {
      dwell.id = null;
      dwell.held = 0;
      dwell.armed = true;
      return { progress: 0, fired: false };
    }
    if (dwell.id !== targetId) {
      dwell.id = targetId;
      dwell.held = 0;
      dwell.armed = true;
    }
    if (!dwell.armed) return { progress: 1, fired: false };
    dwell.held += Math.max(0, dtMs || 0);
    const targetMs = Number.isFinite(dwellMs) && dwellMs > 0 ? dwellMs : activeDwellMs;
    const progress = Math.min(1, dwell.held / targetMs);
    if (progress < 1) return { progress, fired: false };
    dwell.armed = false;
    dwell.held = 0;
    return { progress: 1, fired: true };
  }

  function clickAllowed(dx, dy) {
    return Math.hypot(dx || 0, dy || 0) <= CLICK_SLACK;
  }

  function promptFor(kind, open, vr) {
    if (kind === 'portal' || kind === 'gate' || kind === 'crossing-portal') {
      if (open === false) return 'THE WAY IS CLOSED';
      return vr ? 'FLY THROUGH  ·  HOLD GAZE TO ENTER' : 'FLY THROUGH  ·  CLICK OR F TO ENTER';
    }
    if (kind === 'conjunction') {
      return vr ? 'HOLD GAZE WHEN THE STAR BRIGHTENS' : 'CLICK OR F WHEN THE STAR BRIGHTENS';
    }
    return vr ? 'HOLD GAZE TO TAP' : 'CLICK OR F TO TAP';
  }

  return {
    BASE_CONE,
    DWELL_MS,
    COOLDOWN_MS,
    setDwellMs,
    getDwellMs,
    coneFor,
    pick,
    createDwell,
    stepDwell,
    clickAllowed,
    promptFor
  };
});
