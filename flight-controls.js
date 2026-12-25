(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideFlightControls = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function orientation(quaternion) {
    const { x, y, z, w } = quaternion;
    const rightY = 2 * (x * y + z * w);
    const upY = 1 - 2 * (x * x + z * z);
    const forwardY = 2 * (x * w - y * z);
    return { roll: Math.atan2(rightY, upY) * 180 / Math.PI, forwardY };
  }

  function createRollController(options = {}) {
    const threshold = options.threshold || 40;
    const neutral = options.neutral || 15;
    const holdMilliseconds = options.holdMilliseconds === undefined ? 300 : options.holdMilliseconds;
    let armed = true;
    let candidate = null;
    let started = 0;
    return {
      reset() { armed = true; candidate = null; started = 0; },
      update(quaternion, time) {
        const { roll, forwardY } = orientation(quaternion);
        if (Math.abs(roll) < neutral) { armed = true; candidate = null; return null; }
        if (!armed || Math.abs(forwardY) >= 0.85 || Math.abs(roll) <= threshold) { candidate = null; return null; }
        const direction = roll > 0 ? 'thrust' : 'brake';
        if (candidate !== direction) { candidate = direction; started = time; return null; }
        if (time - started < holdMilliseconds) return null;
        armed = false;
        candidate = null;
        return direction;
      }
    };
  }

  function panelPlacement(head, forward) {
    const horizontal = Math.hypot(forward.x, forward.z);
    const x = horizontal < 0.0001 ? 0 : forward.x / horizontal;
    const z = horizontal < 0.0001 ? -1 : forward.z / horizontal;
    return { position: { x: head.x + x * 1.8, y: head.y + 0.18, z: head.z + z * 1.8 }, yaw: Math.atan2(-x, -z) };
  }

  return { orientation, createRollController, panelPlacement };
});