const { config, hash, noise, surfaceHeight } = require('./cave-field');
const { archDensity } = require('./formation-field');

// Reuse the worker's sampled vertical edges. Interpolating a sign change gives
// the same attachment point as marching cubes, including on a twisted arch.
function vegetationScatter(origin, size, cells, field, samples) {
  const plants = [];
  const stride = cells + 1;
  const step = size / cells;
  const edge = (i, a, b) => origin[1] + (i + a / (a - b)) * step;

  function scatter(ix, iz, ground, column) {
    // The next chunk owns the far edges.
    if (ix === cells || iz === cells) return;
    const x = origin[0] + ix * step;
    const z = origin[2] + iz * step;
    const base = ix + stride * stride * iz;
    const random = hash(x + 1907, z - 631);
    const onGround = ground >= origin[1] && ground < origin[1] + size;
    const belowArch = (column.landmark || column.natural) && random < 0.12 && origin[1] + size > ground + 13;
    if (random > 0.16 || (!onGround && !belowArch)) return;
    const scale = hash(x - 251, z + 733);
    const rotation = hash(x + 467, z + 809) * Math.PI;
    const shade = hash(x - 337, z - 541);

    if (belowArch) {
      for (let i = 0; i < cells; i++) {
        const a = samples[base + i * stride], b = samples[base + (i + 1) * stride];
        if (a > 0 || b <= 0) continue;
        const y = edge(i, a, b);
        if (y < origin[1] || y >= origin[1] + size || y - ground < 13) continue;
        const attached = (arch) => arch && archDensity(arch, x, y, z, config.archTwist, config.archThicknessScale) > -1;
        if (!attached(column.landmark) && !attached(column.natural)) continue;
        // Leave clearance above the ground and any lower strand of the arch.
        let height = Math.min(14 + scale * 22, y - ground - 4);
        for (let d = 3; d <= height; d += 3) {
          if (field.sample(x, y - d, z, ground, column) > 0) {
            height = d - 3;
            break;
          }
        }
        if (height >= 9) plants.push({ kind: 'vine', x, y, z, height, width: 4.2 + shade * 2.4, rotation, shade });
      }
    }

    if (!onGround) return;
    const i = Math.floor((ground - origin[1]) / step);
    if (i < 0 || i >= cells) return;
    const a = samples[base + i * stride], b = samples[base + (i + 1) * stride];
    if (a < 0 || b > 0 || a === b || Math.min(column.opening, column.shaft) < 2) return;
    const y = edge(i, a, b);
    if (Math.abs(y - ground) > 1) return;

    // World-space noise joins groves across chunk boundaries, leaving clearings
    // and a lighter scattering of undergrowth outside the forest.
    const forest = noise(x / 85 + 17, z / 85 + 9) + 0.35 * noise(x / 31, z / 31);
    if (random > 0.055 + 0.105 * forest) return;
    const tree = forest > 0.18 && random < Math.min(0.046, forest * 0.07);
    const dx = surfaceHeight(x + 3, z) - surfaceHeight(x - 3, z);
    const dz = surfaceHeight(x, z + 3) - surfaceHeight(x, z - 3);
    if (Math.hypot(dx, dz) > (tree ? 4.8 : 8)) return;
    const height = tree ? 28 + scale * 22 : 3.4 + scale * 5.2;
    if (column.landmark || column.natural || column.knot || field.edits.length) {
      for (let d = 2; d < height; d += 4) {
        if (field.sample(x, y + d, z, ground, column) > 0) return;
      }
    }
    const width = height * (tree ? 0.5 + shade * 0.12 : 1.2);
    plants.push({ kind: tree ? 'tree' : 'shrub', x, y, z, height, width, rotation, shade });
  }

  return { plants, scatter };
}

module.exports = { vegetationScatter };
