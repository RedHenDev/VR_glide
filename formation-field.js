(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideFormations = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const strandCount = 3;

  function strandAt(arch, angle, strand, twist, thicknessScale) {
    const phase = arch.phase;
    const bend = twist * (0.13 * Math.sin(angle * 3 + phase) + 0.045 * Math.sin(angle * 7 - phase));
    const weave = twist * 14 * Math.sin(angle * 2 + phase);
    const radialOffset = strand === 0 ? bend : strand === 1 ? -bend * 0.75 : 0.08 * Math.sin(angle * 4 + phase * 1.7);
    const depthOffset = strand === 0 ? weave : strand === 1 ? -weave : 8 * Math.sin(angle * 3 - phase);
    const taper = 0.82 + 0.15 * Math.sin(angle * 3 + phase + strand) + 0.08 * Math.sin(angle * 8 - phase);
    const thickness = arch.thickness * thicknessScale * (strand === 0 ? 1 : strand === 1 ? 0.78 : 0.55) * Math.max(0.35, taper);
    const radius = 1 + radialOffset;
    return {
      x: arch.x + Math.cos(angle) * arch.radiusX * radius,
      y: arch.y + Math.sin(angle) * arch.radiusY * radius,
      z: arch.z + depthOffset,
      thickness
    };
  }

  function archDensity(arch, x, y, z, twist, thicknessScale) {
    const horizontal = (x - arch.x) / arch.radiusX;
    const vertical = (y - arch.y) / arch.radiusY;
    const angle = Math.atan2(vertical, horizontal);
    const radius = Math.hypot(horizontal, vertical);
    const bend = twist * (0.13 * Math.sin(angle * 3 + arch.phase) + 0.045 * Math.sin(angle * 7 - arch.phase));
    const weave = twist * 14 * Math.sin(angle * 2 + arch.phase);
    let density = -Infinity;
    for (let strand = 0; strand < strandCount; strand++) {
      const radialOffset = strand === 0 ? bend : strand === 1 ? -bend * 0.75 : 0.08 * Math.sin(angle * 4 + arch.phase * 1.7);
      const depthOffset = strand === 0 ? weave : strand === 1 ? -weave : 8 * Math.sin(angle * 3 - arch.phase);
      const taper = 0.82 + 0.15 * Math.sin(angle * 3 + arch.phase + strand) + 0.08 * Math.sin(angle * 8 - arch.phase);
      const thickness = arch.thickness * thicknessScale * (strand === 0 ? 1 : strand === 1 ? 0.78 : 0.55) * Math.max(0.35, taper);
      const radialDistance = (radius - 1 - radialOffset) * arch.radiusY;
      const striation = 1.2 * Math.sin(angle * 13 + strand * 2 + arch.phase) * Math.sin((z - arch.z) * 0.18 + angle * 5);
      density = Math.max(density, thickness - Math.hypot(radialDistance, z - arch.z - depthOffset) + striation);
    }
    return density;
  }

  function knotStrandAt(knot, progress, strand) {
    const angle = knot.phase + [0, 2.15, 4.65][strand] + progress * Math.PI * (1.15 + strand * 0.12) + 0.55 * Math.sin(progress * Math.PI * 2 + strand * 1.4 + knot.phase);
    const spread = knot.radius * (0.7 + 0.22 * Math.sin(progress * Math.PI + strand)) * (1 - 0.32 * progress);
    const driftX = knot.radius * 0.22 * Math.sin(progress * Math.PI * 1.4 + knot.phase);
    const driftZ = knot.radius * 0.17 * Math.sin(progress * Math.PI * 2.1 - knot.phase);
    return {
      x: knot.x + driftX + Math.cos(angle) * spread,
      y: knot.y + progress * knot.height,
      z: knot.z + driftZ + Math.sin(angle) * spread,
      thickness: knot.thickness * [1.3, 1.05, 0.8][strand] * (1 - 0.3 * progress) * (0.9 + 0.18 * Math.sin(progress * Math.PI * 5 + strand + knot.phase))
    };
  }

  function knotStrandEnd(knot, strand) {
    if (strand === 0) return 1;
    if (strand === 1) return 0.76 + 0.1 * (0.5 + 0.5 * Math.sin(knot.phase));
    return 0.55 + 0.12 * (0.5 + 0.5 * Math.cos(knot.phase));
  }

  function knotStrandRadius(knot, progress, strand) {
    const end = knotStrandEnd(knot, strand);
    if (progress < 0 || progress > end) return 0;
    return Math.max(0, Math.min(knotStrandAt(knot, progress, strand).thickness, progress * knot.height + 5, (end - progress) * knot.height));
  }

  function knotDensity(knot, x, y, z) {
    const progress = (y - knot.y) / knot.height;
    if (progress < 0 || progress > 1) return -Infinity;
    let density = -Infinity;
    for (let strand = 0; strand < strandCount; strand++) {
      const end = knotStrandEnd(knot, strand);
      if (progress > end) continue;
      const point = knotStrandAt(knot, progress, strand);
      const tip = Math.min(progress * knot.height + 5, (end - progress) * knot.height);
      const erosion = 1.1 * Math.sin(y * 0.17 + strand * 2 + knot.phase) * Math.sin((x + z) * 0.09);
      density = Math.max(density, Math.min(tip, point.thickness - Math.hypot(x - point.x, z - point.z) + erosion));
    }
    return density;
  }

  return { strandCount, strandAt, archDensity, knotStrandAt, knotStrandEnd, knotStrandRadius, knotDensity };
});