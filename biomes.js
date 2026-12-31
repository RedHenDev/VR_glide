(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideBiomes = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const GOLDEN_ANGLE = 2.399963229728653;
  const DEFAULTS = {
    cellSize: 780,
    spawnRadius: 560,
    spawnFade: 180,
    blend: 110
  };

  // Opening biome 0 keeps the present Wilds geology and colour.
  // Later ids are geology and palette only: flora, rocks, volcano props, and water remain future work.
  const BIOMES = [
    {
      id: 0, key: 'wilds', name: 'The Wilds',
      rock: [0x8b, 0x89, 0x7f], cover: [0x52, 0x6e, 0x4a], cave: [0x63, 0x79, 0x7c], map: [46, 108, 98],
      moss: 1, geology: { broad: 1, mid: 1, ridge: 1, detail: 1, bump: 1, mountain: 1, cliff: 1, terrace: 0, terraceStep: 18 }
    },
    {
      id: 1, key: 'ochre', name: 'Ochre Shelf',
      rock: [0xc4, 0xa0, 0x6a], cover: [0xb5, 0x6a, 0x32], cave: [0x8a, 0x5a, 0x3a], map: [176, 112, 52],
      moss: 0.12, geology: { broad: 0.38, mid: 0.28, ridge: 0.18, detail: 0.4, bump: 0.22, mountain: 0.12, cliff: 0.22, terrace: 0.42, terraceStep: 30 }
    },
    {
      id: 2, key: 'glass', name: 'Glass Dunes',
      rock: [0xd5, 0xdd, 0xd8], cover: [0x9e, 0xc9, 0xc4], cave: [0x7a, 0xa8, 0xb0], map: [168, 206, 198],
      moss: 0.08, geology: { broad: 0.34, mid: 0.22, ridge: 1.35, detail: 0.28, bump: 0.12, mountain: 0.06, cliff: 0.08, terrace: 0, terraceStep: 18 }
    },
    {
      id: 3, key: 'violet', name: 'Violet Fault',
      rock: [0x6d, 0x5a, 0x78], cover: [0x8a, 0x4d, 0x7a], cave: [0x4a, 0x3d, 0x58], map: [112, 72, 128],
      moss: 0.1, geology: { broad: 0.7, mid: 1.15, ridge: 1.85, detail: 1.05, bump: 0.55, mountain: 1.35, cliff: 0.35, terrace: 0, terraceStep: 18 }
    },
    {
      id: 4, key: 'ashen', name: 'Ashen Caldera',
      rock: [0x4a, 0x45, 0x42], cover: [0x6b, 0x3a, 0x2a], cave: [0x3a, 0x33, 0x30], map: [78, 58, 50],
      moss: 0.05, geology: { broad: 0.32, mid: 0.28, ridge: 0.35, detail: 0.45, bump: 0.2, mountain: 0.18, cliff: 0.12, terrace: 0, terraceStep: 16 }
    },
    {
      id: 5, key: 'lumen', name: 'Lumen Terrace',
      rock: [0xd8, 0xd0, 0xb8], cover: [0xc4, 0xb0, 0x6a], cave: [0x8a, 0x84, 0x70], map: [196, 178, 112],
      moss: 0.16, geology: { broad: 0.42, mid: 0.28, ridge: 0.18, detail: 0.22, bump: 0.12, mountain: 0.16, cliff: 0.18, terrace: 0.94, terraceStep: 24 }
    },
    {
      id: 6, key: 'obsidian', name: 'Obsidian Rift',
      rock: [0x2c, 0x31, 0x38], cover: [0x3a, 0x4a, 0x52], cave: [0x1c, 0x24, 0x2c], map: [36, 44, 54],
      moss: 0.04, geology: { broad: 0.55, mid: 0.85, ridge: 1.95, detail: 1.05, bump: 0.4, mountain: 0.85, cliff: 0.28, terrace: 0, terraceStep: 18 }
    },
    {
      id: 7, key: 'coral', name: 'Coral Basin',
      rock: [0xd4, 0xa0, 0x90], cover: [0xc4, 0x6b, 0x78], cave: [0x7a, 0x9a, 0xa0], map: [196, 112, 118],
      moss: 0.22, geology: { broad: 0.28, mid: 0.4, ridge: 0.18, detail: 0.55, bump: 0.7, mountain: 0.08, cliff: 0.1, terrace: 0, terraceStep: 18 }
    },
    {
      id: 8, key: 'signal', name: 'Signal Mesa',
      rock: [0xb8, 0xc4, 0xc8], cover: [0x3e, 0xc4, 0xc0], cave: [0x2a, 0x6a, 0x72], map: [62, 168, 164],
      moss: 0.06, geology: { broad: 0.36, mid: 0.24, ridge: 0.28, detail: 0.22, bump: 0.12, mountain: 0.1, cliff: 0.2, terrace: 0.28, terraceStep: 32 }
    },
    {
      id: 9, key: 'gilded', name: 'Gilded Karst',
      rock: [0x8a, 0x7a, 0x48], cover: [0xa0, 0x90, 0x38], cave: [0x5a, 0x54, 0x38], map: [148, 132, 58],
      moss: 0.28, geology: { broad: 0.48, mid: 0.95, ridge: 0.7, detail: 1.15, bump: 1.55, mountain: 0.35, cliff: 0.22, terrace: 0, terraceStep: 14 }
    }
  ];

  const state = {
    seed: 0,
    preview: -1,
    cellSize: DEFAULTS.cellSize,
    spawnRadius: DEFAULTS.spawnRadius,
    spawnFade: DEFAULTS.spawnFade,
    blend: DEFAULTS.blend
  };

  function hash(x, z, salt) {
    let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495) ^ Math.imul(salt | 0, 0x27d4eb2d) ^ (state.seed | 0);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function noise(x, z, salt) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const top = hash(ix, iz, salt) * (1 - sx) + hash(ix + 1, iz, salt) * sx;
    const bottom = hash(ix, iz + 1, salt) * (1 - sx) + hash(ix + 1, iz + 1, salt) * sx;
    return (top * (1 - sz) + bottom * sz) * 2 - 1;
  }

  function smoothstep(low, high, value) {
    const amount = Math.max(0, Math.min(1, (value - low) / Math.max(1e-6, high - low)));
    return amount * amount * (3 - 2 * amount);
  }

  function setSeed(value) {
    state.seed = value | 0;
  }

  function setPreview(value) {
    const index = Number(value);
    state.preview = Number.isInteger(index) && index >= 0 && index < BIOMES.length ? index : -1;
    return state.preview;
  }

  function applyConfig(config) {
    if (!config || typeof config !== 'object') return state;
    if (Number.isFinite(config.seed)) setSeed(config.seed);
    if (config.biomePreview !== undefined) setPreview(config.biomePreview);
    if (Number.isFinite(config.biomeCellSize)) state.cellSize = Math.max(280, config.biomeCellSize);
    if (Number.isFinite(config.biomeSpawnRadius)) state.spawnRadius = Math.max(80, config.biomeSpawnRadius);
    return state;
  }

  function byIndex(index) {
    return BIOMES[index] || BIOMES[0];
  }

  function warp(x, z) {
    const scale = state.cellSize * 0.42;
    return [
      x + 0.38 * state.cellSize * noise(x / scale, z / scale, 11) + 0.16 * state.cellSize * noise(x / (scale * 0.45), z / (scale * 0.45), 17),
      z + 0.38 * state.cellSize * noise(x / scale + 19, z / scale - 7, 13) + 0.16 * state.cellSize * noise(x / (scale * 0.45) - 5, z / (scale * 0.45) + 3, 19)
    ];
  }

  function site(ix, iz) {
    return {
      x: (ix + 0.18 + 0.64 * hash(ix, iz, 23)) * state.cellSize,
      z: (iz + 0.18 + 0.64 * hash(ix, iz, 29)) * state.cellSize,
      biome: pickBiome(ix, iz)
    };
  }

  function pickBiome(ix, iz) {
    let id = Math.floor(hash(ix, iz, 41) * BIOMES.length);
    const west = Math.floor(hash(ix - 1, iz, 41) * BIOMES.length);
    const south = Math.floor(hash(ix, iz - 1, 41) * BIOMES.length);
    if (id === west || id === south) id = (id + 1 + Math.floor(hash(ix, iz, 43) * (BIOMES.length - 1))) % BIOMES.length;
    return id;
  }

  function neighborhoodSites(x, z) {
    const [wx, wz] = warp(x, z);
    const cx = Math.floor(wx / state.cellSize);
    const cz = Math.floor(wz / state.cellSize);
    const sites = [];
    for (let iz = cz - 1; iz <= cz + 1; iz++) {
      for (let ix = cx - 1; ix <= cx + 1; ix++) {
        const point = site(ix, iz);
        sites.push({ dist: Math.hypot(wx - point.x, wz - point.z), biome: point.biome });
      }
    }
    sites.sort((a, b) => a.dist - b.dist);
    return sites;
  }

  function emptyWeights() {
    return BIOMES.map(() => 0);
  }

  function weightsAt(x, z) {
    const weights = emptyWeights();
    if (state.preview >= 0) {
      weights[state.preview] = 1;
      return weights;
    }
    // Weight every nearby site by how much farther it is than the closest one.
    // Blending only the two closest let a third biome replace the runner-up in
    // one step, dropping Wilds geology from about 0.5 to 0 and raising a
    // near-vertical wall that the flight sphere and chunk mesh disagreed on.
    const sites = neighborhoodSites(x, z);
    const nearest = sites[0].dist;
    let total = 0;
    for (const entry of sites) {
      const raw = 1 - smoothstep(0, state.blend, entry.dist - nearest);
      if (raw <= 0) continue;
      weights[entry.biome] += raw;
      total += raw;
    }
    if (total > 0) {
      for (let i = 0; i < weights.length; i++) weights[i] /= total;
    } else {
      weights[0] = 1;
    }
    const spawn = 1 - smoothstep(state.spawnRadius, state.spawnRadius + state.spawnFade, Math.hypot(x, z));
    if (spawn > 0) {
      for (let i = 0; i < weights.length; i++) weights[i] *= 1 - spawn;
      weights[0] += spawn;
    }
    return weights;
  }

  function dominantAt(x, z) {
    const weights = weightsAt(x, z);
    let best = 0;
    for (let i = 1; i < weights.length; i++) if (weights[i] > weights[best]) best = i;
    return best;
  }

  function hexDistance(x, z, scale) {
    const q = (Math.sqrt(3) / 3 * x - 1 / 3 * z) / scale;
    const r = (2 / 3 * z) / scale;
    const s = -q - r;
    let rq = Math.round(q);
    let rr = Math.round(r);
    let rs = Math.round(s);
    const dq = Math.abs(rq - q);
    const dr = Math.abs(rr - r);
    const ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    else rs = -rq - rr;
    return Math.max(Math.abs(q - rq), Math.abs(r - rr), Math.abs(s - rs));
  }

  function caldera(x, z) {
    const spacing = 920;
    const ix = Math.round(x / spacing);
    const iz = Math.round(z / spacing);
    if (hash(ix, iz, 71) > 0.62) return 0;
    const cx = ix * spacing + (hash(ix, iz, 73) - 0.5) * 180;
    const cz = iz * spacing + (hash(ix, iz, 79) - 0.5) * 180;
    const radius = 150 + 70 * hash(ix, iz, 83);
    const dist = Math.hypot(x - cx, z - cz);
    const bowl = 1 - smoothstep(radius * 0.18, radius, dist);
    const rim = Math.exp(-(((dist - radius) / 28) ** 2));
    return rim * 38 - bowl * 62;
  }

  function dunes(x, z) {
    const warpX = x + 70 * noise(x / 180, z / 180, 91);
    return 28 * Math.sin(warpX * 0.012 + 0.6 * Math.sin(z * 0.008)) + 12 * Math.sin(z * 0.018 + warpX * 0.004);
  }

  function karst(x, z) {
    const pits = Math.pow(Math.max(0, noise(x / 34, z / 34, 97)), 2);
    const towers = Math.pow(Math.max(0, noise(x / 46 + 8, z / 46 - 5, 101)), 3);
    return towers * 54 - pits * 38;
  }

  function mesas(x, z) {
    const hex = hexDistance(x, z, 78);
    return (1 - smoothstep(0.18, 0.46, hex)) * 48;
  }

  function faultRidges(x, z) {
    return 36 * Math.abs(noise(x / 70, z / 70, 107)) + 22 * Math.pow(Math.abs(Math.sin(x * 0.018 + z * 0.011)), 3);
  }

  function riftCuts(x, z) {
    const cut = Math.abs(noise(x / 90, z / 210, 109));
    return -48 * Math.pow(1 - cut, 3);
  }

  function coralSwells(x, z) {
    return 16 * noise(x / 120, z / 120, 113) + 11 * Math.sin(x * 0.02) * Math.cos(z * 0.017);
  }

  function lumenSteps(x, z) {
    return 2.5 * Math.sin(hexDistance(x, z, 64) * Math.PI);
  }

  function ochreShelves(x, z) {
    return 18 * Math.pow(Math.max(0, noise(x / 210, z / 210, 141)), 1.4) - 8 * Math.max(0, -noise(x / 150, z / 150, 143));
  }

  // Sparse phyllotaxis nuclei: golden-angle spirals make rare, readable landmarks.
  function anomaly(x, z) {
    const n = Math.round(Math.hypot(x, z) / 210);
    if (n < 4 || hash(n, 17, 131) > 0.11) return 0;
    const radius = 210 * Math.sqrt(n + 1);
    const theta = n * GOLDEN_ANGLE + hash(n, 3, 137) * 0.4;
    const cx = Math.cos(theta) * radius;
    const cz = Math.sin(theta) * radius;
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist > 160) return 0;
    const falloff = 1 - smoothstep(70, 160, dist);
    const spiral = Math.sin(dist * 0.085 - Math.atan2(dz, dx) * 3);
    const rings = Math.cos(dist * 0.11);
    return falloff * (10 * spiral + 7 * rings);
  }

  function extraFor(id, x, z) {
    if (id === 1) return ochreShelves(x, z);
    if (id === 2) return dunes(x, z);
    if (id === 3) return faultRidges(x, z);
    if (id === 4) return caldera(x, z);
    if (id === 5) return lumenSteps(x, z);
    if (id === 6) return riftCuts(x, z) + 0.45 * faultRidges(x, z);
    if (id === 7) return coralSwells(x, z);
    if (id === 8) return mesas(x, z);
    if (id === 9) return karst(x, z);
    return 0;
  }

  function geologyAt(x, z) {
    const weights = weightsAt(x, z);
    const geology = { broad: 0, mid: 0, ridge: 0, detail: 0, bump: 0, mountain: 0, cliff: 0, terrace: 0, terraceStep: 0, extra: 0, moss: 0, wilds: weights[0], caves: weights[0] + weights[3] + weights[8] };
    for (let i = 0; i < BIOMES.length; i++) {
      const weight = weights[i];
      if (weight <= 0) continue;
      const biome = BIOMES[i];
      geology.broad += biome.geology.broad * weight;
      geology.mid += biome.geology.mid * weight;
      geology.ridge += biome.geology.ridge * weight;
      geology.detail += biome.geology.detail * weight;
      geology.bump += biome.geology.bump * weight;
      geology.mountain += biome.geology.mountain * weight;
      geology.cliff += biome.geology.cliff * weight;
      geology.terrace += biome.geology.terrace * weight;
      geology.terraceStep += biome.geology.terraceStep * weight;
      geology.moss += biome.moss * weight;
      geology.extra += extraFor(i, x, z) * weight;
    }
    if (state.preview < 0) geology.extra += anomaly(x, z) * (1 - weights[0]);
    if (geology.terraceStep < 1) geology.terraceStep = 18;
    return geology;
  }

  function paletteAt(x, z) {
    const weights = weightsAt(x, z);
    const palette = { rock: [0, 0, 0], cover: [0, 0, 0], cave: [0, 0, 0], map: [0, 0, 0], moss: 0, id: 0 };
    let best = 0;
    for (let i = 1; i < weights.length; i++) if (weights[i] > weights[best]) best = i;
    palette.id = best;
    for (let i = 0; i < BIOMES.length; i++) {
      const weight = weights[i];
      if (weight <= 0) continue;
      for (let c = 0; c < 3; c++) {
        palette.rock[c] += BIOMES[i].rock[c] * weight;
        palette.cover[c] += BIOMES[i].cover[c] * weight;
        palette.cave[c] += BIOMES[i].cave[c] * weight;
        palette.map[c] += BIOMES[i].map[c] * weight;
      }
      palette.moss += BIOMES[i].moss * weight;
    }
    return palette;
  }

  function cavesAt(x, z) {
    return geologyAt(x, z).caves >= 0.5;
  }

  function mapColor(x, z, heightT) {
    const palette = paletteAt(x, z);
    const shade = 0.52 + 0.7 * Math.max(0, Math.min(1, heightT));
    return [
      Math.round(Math.max(0, Math.min(255, palette.map[0] * shade))),
      Math.round(Math.max(0, Math.min(255, palette.map[1] * shade))),
      Math.round(Math.max(0, Math.min(255, palette.map[2] * shade)))
    ];
  }

  return {
    BIOMES,
    DEFAULTS,
    setSeed,
    setPreview,
    applyConfig,
    byIndex,
    weightsAt,
    dominantAt,
    geologyAt,
    cavesAt,
    paletteAt,
    mapColor,
    state
  };
});
