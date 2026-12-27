(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideTopoMap = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  function lerpEdge(a, b, va, vb, level) {
    const denom = vb - va;
    const t = Math.abs(denom) < 1e-12 ? 0.5 : (level - va) / denom;
    return a + (b - a) * clamp01(t);
  }

  function sampleGrid(heights, cols, rows, u, v) {
    const x = Math.max(0, Math.min(cols - 1, u));
    const y = Math.max(0, Math.min(rows - 1, v));
    const i = Math.min(cols - 2, Math.floor(x));
    const j = Math.min(rows - 2, Math.floor(y));
    const fx = x - i;
    const fy = y - j;
    const h00 = heights[j * cols + i];
    const h10 = heights[j * cols + i + 1];
    const h01 = heights[(j + 1) * cols + i];
    const h11 = heights[(j + 1) * cols + i + 1];
    return h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy;
  }

  function edgePoint(edge, x0, y0, cellW, cellH, h00, h10, h01, h11, level) {
    if (edge === 'top') return [lerpEdge(x0, x0 + cellW, h00, h10, level), y0];
    if (edge === 'right') return [x0 + cellW, lerpEdge(y0, y0 + cellH, h10, h11, level)];
    if (edge === 'bottom') return [lerpEdge(x0, x0 + cellW, h01, h11, level), y0 + cellH];
    return [x0, lerpEdge(y0, y0 + cellH, h00, h01, level)];
  }

  function cellSegments(code, h00, h10, h01, h11, level) {
    if (code === 5) {
      const highCenter = (h00 + h10 + h01 + h11) / 4 >= level;
      return highCenter ? [['top', 'right'], ['bottom', 'left']] : [['left', 'top'], ['right', 'bottom']];
    }
    if (code === 10) {
      const highCenter = (h00 + h10 + h01 + h11) / 4 >= level;
      return highCenter ? [['left', 'top'], ['right', 'bottom']] : [['top', 'right'], ['bottom', 'left']];
    }
    const table = {
      1: [['left', 'top']],
      2: [['top', 'right']],
      3: [['left', 'right']],
      4: [['right', 'bottom']],
      6: [['top', 'bottom']],
      7: [['left', 'bottom']],
      8: [['bottom', 'left']],
      9: [['top', 'bottom']],
      11: [['right', 'bottom']],
      12: [['left', 'right']],
      13: [['top', 'right']],
      14: [['top', 'left']]
    };
    return table[code] || [];
  }

  function contourSegments(heights, cols, rows, width, height, level) {
    const segments = [];
    if (cols < 2 || rows < 2) return segments;
    const cellW = width / (cols - 1);
    const cellH = height / (rows - 1);
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const h00 = heights[j * cols + i];
        const h10 = heights[j * cols + i + 1];
        const h01 = heights[(j + 1) * cols + i];
        const h11 = heights[(j + 1) * cols + i + 1];
        const code = (h00 >= level ? 1 : 0) | (h10 >= level ? 2 : 0) | (h11 >= level ? 4 : 0) | (h01 >= level ? 8 : 0);
        if (code === 0 || code === 15) continue;
        const x0 = i * cellW;
        const y0 = j * cellH;
        cellSegments(code, h00, h10, h01, h11, level).forEach((pair) => {
          segments.push([
            edgePoint(pair[0], x0, y0, cellW, cellH, h00, h10, h01, h11, level),
            edgePoint(pair[1], x0, y0, cellW, cellH, h00, h10, h01, h11, level)
          ]);
        });
      }
    }
    return segments;
  }

  function contourLevels(minH, maxH, count = 7) {
    const span = Math.max(1, maxH - minH);
    const levels = [];
    for (let k = 1; k <= count; k++) levels.push(minH + span * (k / (count + 1)));
    return levels;
  }

  function formatAxis(value) {
    const rounded = Math.round(value);
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }

  function formatLocation(x, y, z) {
    return `X ${formatAxis(x)}   Y ${formatAxis(y)}   Z ${formatAxis(z)}`;
  }

  function mapRange(baseRange, from, to, pad = 1.28) {
    if (!from || !to) return baseRange;
    const span = Math.hypot(to.x - from.x, to.z - from.z) * pad;
    return Math.max(baseRange, span);
  }

  function separation(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }

  function headingTo(from, to) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    if (Math.hypot(dx, dz) < 1e-6) return 0;
    return (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  }

  function formatLink(distance, heading) {
    const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
    const degrees = String(Math.round(heading) % 360).padStart(3, '0');
    return `${Math.round(distance)} M   HDG ${compass} ${degrees}°`;
  }

  return { sampleGrid, contourSegments, contourLevels, formatLocation, mapRange, separation, headingTo, formatLink };
});
