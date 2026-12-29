(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideCloneView = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const TRANSITION_MS = 720;

  // Menu choices that stay available while watching another flyer.
  const ALLOWED_ACTIONS = new Set([
    'release', 'close', 'map', 'menu-back', 'prev', 'next', 'follow',
    'day', 'night', 'quick-gaze', 'rename', 'voice'
  ]);

  function actionAllowed(choice) {
    return ALLOWED_ACTIONS.has(choice);
  }

  function transition(elapsedMs, durationMs = TRANSITION_MS) {
    const t = Math.max(0, Math.min(1, elapsedMs / durationMs));
    const peak = Math.sin(Math.PI * t);
    const wobble = Math.sin(t * Math.PI * 7) * peak;
    return { t, amount: peak, wobble, swapped: t >= 0.5, done: t >= 1 };
  }

  function wrapAngle(angle) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }

  function damp(current, target, rate, seconds) {
    return current + (target - current) * (1 - Math.exp(-rate * seconds));
  }

  function dampAngle(current, target, rate, seconds) {
    return current + wrapAngle(target - current) * (1 - Math.exp(-rate * seconds));
  }

  // Camera-style yaw and pitch for a direction, with -Z as forward.
  function viewAngles(dx, dy, dz) {
    const flat = Math.hypot(dx, dz);
    if (flat < 1e-6 && Math.abs(dy) < 1e-6) return { yaw: 0, pitch: 0 };
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, flat) };
  }

  return { TRANSITION_MS, actionAllowed, transition, wrapAngle, damp, dampAngle, viewAngles };
});
