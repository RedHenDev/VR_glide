(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideStreaming = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function desiredChunks(center, config) {
    const desired = new Map();
    for (let x = -config.prefetchChunkRadius; x <= config.prefetchChunkRadius; x++) {
      for (let y = -config.prefetchVerticalRadius; y <= config.prefetchVerticalRadius; y++) {
        for (let z = -config.prefetchChunkRadius; z <= config.prefetchChunkRadius; z++) {
          const coordinates = [center[0] + x, center[1] + y, center[2] + z];
          const key = coordinates.join(',');
          desired.set(key, { key, coordinates });
        }
      }
    }
    return desired;
  }

  function retained(coordinates, center, config) {
    return Math.abs(coordinates[0] - center[0]) <= config.retainChunkRadius &&
      Math.abs(coordinates[1] - center[1]) <= config.retainVerticalRadius &&
      Math.abs(coordinates[2] - center[2]) <= config.retainChunkRadius;
  }

  function visible(coordinates, center, config) {
    return Math.abs(coordinates[0] - center[0]) <= config.visibleChunkRadius &&
      Math.abs(coordinates[1] - center[1]) <= config.visibleVerticalRadius &&
      Math.abs(coordinates[2] - center[2]) <= config.visibleChunkRadius;
  }

  function priority(coordinates, center, direction, config) {
    const offset = coordinates.map((value, axis) => value - center[axis]);
    const distance = offset[0] ** 2 + offset[1] ** 2 * 1.5 + offset[2] ** 2;
    if (Math.max(...offset.map(Math.abs)) <= 1) return distance;
    return distance - config.prefetchAheadChunks * (offset[0] * direction[0] + offset[1] * direction[1] + offset[2] * direction[2]);
  }

  return { desiredChunks, retained, visible, priority };
});