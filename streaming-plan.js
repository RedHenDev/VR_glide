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

  function compareChunks(first, second, center, direction, config) {
    const visibility = Number(visible(second.coordinates, center, config)) - Number(visible(first.coordinates, center, config));
    return visibility || priority(first.coordinates, center, direction, config) - priority(second.coordinates, center, direction, config);
  }

  function visibleReady(chunks, revisions, center, config) {
    for (let x = -config.visibleChunkRadius; x <= config.visibleChunkRadius; x++) {
      for (let y = -config.visibleVerticalRadius; y <= config.visibleVerticalRadius; y++) {
        for (let z = -config.visibleChunkRadius; z <= config.visibleChunkRadius; z++) {
          const key = [center[0] + x, center[1] + y, center[2] + z].join(',');
          const chunk = chunks.get(key);
          if (!chunk || chunk.revision !== (revisions.get(key) || 0)) return false;
        }
      }
    }
    return true;
  }

  function horizonNeedsRefresh(center, horizonCenter, distance = 2) {
    return !horizonCenter || Math.max(Math.abs(center[0] - horizonCenter[0]), Math.abs(center[2] - horizonCenter[2])) >= distance;
  }

  function horizonCoverage(chunks, center, config, pixels, proxies = new Map()) {
    const horizontalRadius = config.retainChunkRadius + 1;
    const verticalRadius = config.retainVerticalRadius + 1;
    const width = horizontalRadius * 2 + 1;
    const height = verticalRadius * 2 + 1;
    pixels.fill(0);
    for (const source of [chunks, proxies]) {
      for (const [key, chunk] of source) {
        if (!chunk.active && !chunk.transition) continue;
        const coordinates = key.split(',').map(Number);
        const x = coordinates[0] - center[0] + horizontalRadius;
        const y = coordinates[1] - center[1] + verticalRadius;
        const z = coordinates[2] - center[2] + horizontalRadius;
        if (x < 0 || x >= width || y < 0 || y >= height || z < 0 || z >= width) continue;
        const index = (x + (z + y * width) * width) * 4;
        pixels[index] = Math.max(pixels[index], Math.round(Math.max(0, Math.min(1, chunk.opacity)) * 255));
      }
    }
  }

  return { desiredChunks, retained, visible, priority, compareChunks, visibleReady, horizonNeedsRefresh, horizonCoverage };
});