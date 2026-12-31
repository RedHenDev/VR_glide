(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./formation-field'), require('./biomes'), require('./biome-formations'));
  else root.GlideCaveField = factory(root.GlideFormations, root.GlideBiomes, root.GlideBiomeFormations);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (formations, biomes, biomeFeatures) {
  const WORLD_CONFIG = {
    seed: 0,
    terrainBroadAmplitude: 24,
    terrainBroadScale: 330,
    terrainMidAmplitude: 15,
    terrainMidScale: 150,
    terrainRidgeAmplitude: 15,
    terrainRidgeScale: 90,
    terrainDetailAmplitude: 9,
    terrainDetailOctaves: 3,
    terrainDetailScale: 38,
    terrainBumpHeight: 34,
    terrainBumpScale: 65,
    rockSpacing: 30,
    rockChance: 0.7,
    largeRockChance: 0.22,
    rockSize: 5,
    rockMaxSlope: 0.8,
    mossChance: 0.58,
    rocksEnabled: true,
    mossEnabled: true,
    treesEnabled: true,
    vinesEnabled: true,
    caveFormationsEnabled: true,
    maxVisibleRocks: 600,
    maxPixelRatio: 1.5,
    collisionRadius: 1.5,
    cliffHeight: 72,
    cliffInner: 34,
    cliffOuter: 88,
    canyonAmplitude: 32,
    canyonFrequency: 0.003,
    canyonHarmonic: 14,
    canyonHarmonicFrequency: 0.009,
    mountainHeight: 45,
    mountainScale: 240,
    mountainPower: 1.4,
    mountainThreshold: 0.35,
    spireSpacing: 340,
    spireHeight: 190,
    spireChance: 0.8,
    spireKnotChance: 0.7,
    caveDetailAmplitude: 10,
    caveDetailScale: 22,
    caveAngularity: 0.9,
    caveFormationsPerChunk: 3,
    caveFormationChance: 0.35,
    caveCrystalChance: 0.18,
    caveRibChance: 0.8,
    caveChamberRadius: 85,
    caveGridSpacing: 360,
    caveEntranceChance: 1,
    caveRadiusScale: 1,
    archGridSpacing: 320,
    archChance: 1,
    archTwist: 0.9,
    archThicknessScale: 1.15,
    archThicknessVariation: 0.65,
    landmarkSpacing: 480,
    cellsPerChunk: 28,
    chunkSize: 96,
    generatedChunkRadius: 3,
    visibleChunkRadius: 3,
    visibleVerticalRadius: 2,
    prefetchChunkRadius: 4,
    retainChunkRadius: 5,
    prefetchVerticalRadius: 3,
    retainVerticalRadius: 4,
    prefetchAheadChunks: 2,
    chunkFadeMilliseconds: 1600,
    horizonChunkRadius: 12,
    biomePreview: -1,
    biomeCellSize: 780,
    biomeSpawnRadius: 560
  };

  function hash(x, z) {
    let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495) ^ (WORLD_CONFIG.seed | 0);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function noise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const top = hash(ix, iz) * (1 - sx) + hash(ix + 1, iz) * sx;
    const bottom = hash(ix, iz + 1) * (1 - sx) + hash(ix + 1, iz + 1) * sx;
    return (top * (1 - sz) + bottom * sz) * 2 - 1;
  }

  function smoothstep(low, high, value) {
    const amount = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return amount * amount * (3 - 2 * amount);
  }

  function canyonCenter(z) {
    return WORLD_CONFIG.canyonAmplitude * Math.sin(z * WORLD_CONFIG.canyonFrequency) + WORLD_CONFIG.canyonHarmonic * Math.sin(z * WORLD_CONFIG.canyonHarmonicFrequency);
  }

  function spireAt(gridX, gridZ) {
    return {
      x: gridX * WORLD_CONFIG.spireSpacing + 85 + 42 * (hash(gridX + 719, gridZ + 431) - 0.5),
      z: gridZ * WORLD_CONFIG.spireSpacing - 220 + 42 * (hash(gridX - 229, gridZ + 601) - 0.5),
      radius: 65 + 22 * hash(gridX + 59, gridZ + 89),
      height: WORLD_CONFIG.spireHeight * (0.7 + 0.6 * hash(gridX + 167, gridZ - 193)),
      enabled: hash(gridX + 317, gridZ + 727) < WORLD_CONFIG.spireChance
    };
  }

  function spireKnotAt(gridX, gridZ) {
    const spire = spireAt(gridX, gridZ);
    return {
      x: spire.x, y: surfaceHeight(spire.x, spire.z) - 110, z: spire.z,
      radius: 35 + 12 * hash(gridX + 929, gridZ + 223),
      height: 155 + 45 * hash(gridX + 937, gridZ - 227),
      thickness: 14 + 5 * hash(gridX + 941, gridZ + 239),
      phase: hash(gridX + 947, gridZ - 241) * Math.PI * 2,
      enabled: spire.enabled && (gridX === 0 && gridZ === 0 ? 0 : hash(gridX + 953, gridZ + 251)) < WORLD_CONFIG.spireKnotChance
    };
  }

  function surfaceHeight(x, z) {
    const geo = biomes.geologyAt(x, z);
    const distance = Math.abs(x - canyonCenter(z));
    const cliffs = WORLD_CONFIG.cliffHeight * geo.cliff * geo.wilds * smoothstep(WORLD_CONFIG.cliffInner, WORLD_CONFIG.cliffOuter, distance);
    const broad = WORLD_CONFIG.terrainBroadAmplitude * geo.broad * noise(x / WORLD_CONFIG.terrainBroadScale, z / WORLD_CONFIG.terrainBroadScale) + WORLD_CONFIG.terrainMidAmplitude * geo.mid * noise(x / WORLD_CONFIG.terrainMidScale, z / WORLD_CONFIG.terrainMidScale);
    const ridges = WORLD_CONFIG.terrainRidgeAmplitude * geo.ridge * Math.abs(noise(x / WORLD_CONFIG.terrainRidgeScale, z / WORLD_CONFIG.terrainRidgeScale));
    let detail = 0;
    for (let octave = 0; octave < WORLD_CONFIG.terrainDetailOctaves; octave++) {
      const frequency = 2 ** octave / WORLD_CONFIG.terrainDetailScale;
      detail += WORLD_CONFIG.terrainDetailAmplitude * geo.detail / (2 ** octave) * noise(x * frequency, z * frequency);
    }
    const mountains = WORLD_CONFIG.mountainHeight * geo.mountain * Math.pow(Math.max(0, noise(x / WORLD_CONFIG.mountainScale + 5, z / WORLD_CONFIG.mountainScale - 7) + WORLD_CONFIG.mountainThreshold), WORLD_CONFIG.mountainPower);
    const bumps = WORLD_CONFIG.terrainBumpHeight * geo.bump * Math.pow(Math.max(0, noise(x / WORLD_CONFIG.terrainBumpScale + 17, z / WORLD_CONFIG.terrainBumpScale - 23) + 0.2), 1.7);
    const spireX = Math.round((x - 85) / WORLD_CONFIG.spireSpacing);
    const spireZ = Math.round((z + 220) / WORLD_CONFIG.spireSpacing);
    const spire = spireAt(spireX, spireZ);
    let spires = 0;
    if (spire.enabled && Math.abs(x - spire.x) < spire.radius && Math.abs(z - spire.z) < spire.radius) {
      const dx = (x - spire.x) / spire.radius;
      const dz = (z - spire.z) / spire.radius;
      const core = Math.max(0, 1 - Math.hypot(dx * 1.1, dz));
      const shoulder = Math.max(0, 1 - Math.hypot((dx + 0.37) * 1.9, (dz - 0.16) * 1.7));
      const crest = 0.75 + 0.65 * Math.abs(noise(x / 19, z / 19));
      spires = spire.height * geo.wilds * Math.max(Math.pow(core, 1.45) * crest, Math.pow(shoulder, 1.2) * 0.55);
    }
    const mainTerrain = -8 + cliffs + broad + ridges + detail + mountains + bumps + spires;
    const branchIndex = Math.round(z / 620);
    const branchCenter = branchIndex * 620 + 55 * Math.sin(x * 0.004 + branchIndex);
    const sideCanyon = -3 + 75 * geo.cliff * geo.wilds * smoothstep(22, 75, Math.abs(z - branchCenter)) + broad + ridges + detail + bumps + spires;
    let height = Math.min(mainTerrain, sideCanyon) + geo.extra;
    if (geo.terrace > 0.001) {
      const terraced = Math.round(height / geo.terraceStep) * geo.terraceStep;
      height = height * (1 - geo.terrace) + terraced * geo.terrace;
    }
    return height;
  }

  function featureAt(index) {
    const z = -130 + index * WORLD_CONFIG.landmarkSpacing;
    const x = canyonCenter(z);
    return { x, z, y: surfaceHeight(x, z), index };
  }

  function applyConfig(next) {
    if (!next || typeof next !== 'object') return WORLD_CONFIG;
    for (const key of Object.keys(WORLD_CONFIG)) {
      if (key === 'seed') continue;
      const value = next[key];
      if (typeof WORLD_CONFIG[key] === 'boolean') {
        if (typeof value === 'boolean') WORLD_CONFIG[key] = value;
      } else if (typeof WORLD_CONFIG[key] === 'number' && Number.isFinite(value)) {
        WORLD_CONFIG[key] = value;
      }
    }
    biomes.applyConfig(WORLD_CONFIG);
    return WORLD_CONFIG;
  }

  function rockAt(gridX, gridZ) {
    if (!WORLD_CONFIG.rocksEnabled || hash(gridX + 401, gridZ - 271) >= WORLD_CONFIG.rockChance) return null;
    const x = (gridX + hash(gridX + 37, gridZ - 91)) * WORLD_CONFIG.rockSpacing;
    const z = (gridZ + hash(gridX - 143, gridZ + 67)) * WORLD_CONFIG.rockSpacing;
    const smallest = WORLD_CONFIG.rockSize * 0.4;
    const t = hash(gridX + 503, gridZ + 197);
    // Size range: smallest to 12x smallest
    const size = smallest * (1 + 11 * t);
    const ground = surfaceHeight(x, z);
    return {
      x, y: ground - size * 0.35, z, ground,
      scaleX: size * (0.8 + 0.4 * hash(gridX + 311, gridZ)),
      scaleY: size * (0.5 + 0.4 * hash(gridX, gridZ + 353)),
      scaleZ: size * (0.8 + 0.4 * hash(gridX - 379, gridZ)),
      rotation: hash(gridX + 43, gridZ + 59) * Math.PI * 2,
      shade: 0.75 + 0.4 * hash(gridX - 83, gridZ + 109),
      moss: WORLD_CONFIG.mossEnabled && hash(gridX + 1009, gridZ - 997) < WORLD_CONFIG.mossChance
    };
  }

  function caveRotation(phase) {
    const angle = 0.3 * Math.sin(phase);
    return [Math.cos(angle), Math.sin(angle)];
  }

  function caveCrossSection(horizontal, vertical, rotation) {
    const first = Math.abs(horizontal * rotation[0] - vertical * rotation[1]);
    const second = Math.abs(horizontal * rotation[1] + vertical * rotation[0]);
    const faceted = Math.max(first, second) + 0.41421356 * Math.min(first, second);
    return Math.hypot(horizontal, vertical) * (1 - WORLD_CONFIG.caveAngularity) + faceted * WORLD_CONFIG.caveAngularity;
  }

  function caveChamber(horizontal, vertical, depth) {
    const first = Math.abs(horizontal);
    const second = Math.abs(vertical);
    const third = Math.abs(depth);
    const largest = Math.max(first, second, third);
    const faceted = largest + 0.3 * (first + second + third - largest);
    return Math.hypot(horizontal, vertical, depth) * (1 - WORLD_CONFIG.caveAngularity) + faceted * WORLD_CONFIG.caveAngularity;
  }

  function landmarkArchAt(index) {
    const z = -95 + index * WORLD_CONFIG.landmarkSpacing;
    const x = canyonCenter(z);
    const thickness = 11 * (1 + WORLD_CONFIG.archThicknessVariation * (2 * hash(index, 211) - 0.5));
    return { x, y: surfaceHeight(x, z) + 5, z, radiusX: 82, radiusY: 76, thickness, phase: hash(index, 103) * Math.PI * 2, enabled: hash(index + 317, 41) < WORLD_CONFIG.archChance };
  }

  function naturalArchAt(gridX, gridZ) {
    const x = gridX * WORLD_CONFIG.archGridSpacing + 130 + 20 * (hash(gridX, gridZ) - 0.5);
    const z = gridZ * WORLD_CONFIG.archGridSpacing + 100;
    const radius = 35 + 20 * hash(gridZ, gridX);
    const thickness = 8 * (1 + WORLD_CONFIG.archThicknessVariation * (2 * hash(gridX + 131, gridZ + 97) - 0.5));
    return { x, y: surfaceHeight(x, z) + 2, z, radiusX: radius, radiusY: radius * 1.1, thickness, phase: hash(gridX, gridZ + 39) * Math.PI * 2, enabled: hash(gridX + 113, gridZ - 53) < WORLD_CONFIG.archChance };
  }

  function caveRibAt(gridX, gridZ, index) {
    const x = gridX * WORLD_CONFIG.caveGridSpacing + 12 * (hash(gridX + 811, gridZ + index) - 0.5);
    const z = gridZ * WORLD_CONFIG.caveGridSpacing + (index === 0 ? -18 : 20);
    return { x, y: -110, z, radiusX: 68, radiusY: 65, thickness: 7 + 4 * hash(gridX + index, gridZ + 547), phase: hash(gridX + 823, gridZ + index) * Math.PI * 2, enabled: hash(gridX + 853, gridZ + index) < WORLD_CONFIG.caveRibChance };
  }

  function prepareColumn(x, z) {
    const passageX = canyonCenter(z) + 24 * Math.sin(z * 0.007);
    const branchIndex = Math.round(z / 320);
    const branchZ = branchIndex * 320;
    const gridX = Math.round(x / WORLD_CONFIG.caveGridSpacing);
    const gridZ = Math.round(z / WORLD_CONFIG.caveGridSpacing);
    const caveX = gridX * WORLD_CONFIG.caveGridSpacing;
    const caveZ = gridZ * WORLD_CONFIG.caveGridSpacing;
    const featureIndex = Math.round((z + 130) / WORLD_CONFIG.landmarkSpacing);
    const featureZ = -130 + featureIndex * WORLD_CONFIG.landmarkSpacing;
    const featureX = canyonCenter(featureZ);
    const archZ = featureZ + 35;
    const archDepth = 11 * (1 + WORLD_CONFIG.archThicknessVariation * 1.5) * WORLD_CONFIG.archThicknessScale + 16 * Math.abs(WORLD_CONFIG.archTwist) + 3;
    const archGridX = Math.round((x - 130) / WORLD_CONFIG.archGridSpacing);
    const archGridZ = Math.round((z - 100) / WORLD_CONFIG.archGridSpacing);
    const naturalX = archGridX * WORLD_CONFIG.archGridSpacing + 130 + 20 * (hash(archGridX, archGridZ) - 0.5);
    const naturalZ = archGridZ * WORLD_CONFIG.archGridSpacing + 100;
    const naturalRadius = 35 + 20 * hash(archGridZ, archGridX);
    const wilds = biomes.geologyAt(x, z).wilds;
    const landmark = wilds >= 0.5 && WORLD_CONFIG.archChance > 0 && hash(featureIndex + 317, 41) < WORLD_CONFIG.archChance && Math.abs(z - archZ) < archDepth ? landmarkArchAt(featureIndex) : null;
    const natural = wilds >= 0.5 && hash(archGridX + 113, archGridZ - 53) < WORLD_CONFIG.archChance && Math.abs(x - naturalX) < naturalRadius * (1 + 0.23 * Math.abs(WORLD_CONFIG.archTwist)) + archDepth && Math.abs(z - naturalZ) < archDepth ? naturalArchAt(archGridX, archGridZ) : null;
    const ribs = [];
    if (Math.abs(x - caveX) < 105 && Math.abs(z - caveZ) < 55) {
      for (let index = 0; index < 2; index++) {
        const rib = caveRibAt(gridX, gridZ, index);
        if (rib.enabled && Math.abs(z - rib.z) < 30) ribs.push(rib);
      }
    }
    const spireGridX = Math.round((x - 85) / WORLD_CONFIG.spireSpacing);
    const spireGridZ = Math.round((z + 220) / WORLD_CONFIG.spireSpacing);
    const spire = spireAt(spireGridX, spireGridZ);
    const knot = wilds >= 0.5 && spire.enabled && Math.abs(x - spire.x) < 90 && Math.abs(z - spire.z) < 90 ? spireKnotAt(spireGridX, spireGridZ) : null;
    const biomeForms = [];
    const biomeWeights = biomes.weightsAt(x, z);
    for (let biomeId = 1; biomeId <= 9; biomeId++) {
      if (biomeWeights[biomeId] < 0.02) continue;
      const nearby = biomeFeatures.featuresNear(biomeId, x, z, WORLD_CONFIG.seed, surfaceHeight);
      for (const feature of nearby) {
        if (biomes.dominantAt(feature.x, feature.z) === biomeId) biomeForms.push(feature);
      }
    }
    return {
      passageX: x - passageX,
      passageY: -88 + 15 * Math.sin(z * 0.004),
      passageRadius: (31 + 8 * Math.sin(z * 0.01)) * WORLD_CONFIG.caveRadiusScale,
      passageRotation: caveRotation(z * 0.012),
      branchZ: (z - branchZ) * 1.1,
      branchY: 96 + 8 * Math.sin(x * 0.006),
      branchRotation: caveRotation(x * 0.01 + branchIndex),
      chamberX: (x - canyonCenter(branchZ)) * 0.8,
      chamberZ: (z - branchZ) * 0.8,
      crossX: x - caveX - 10 * Math.sin(z * 0.006 + gridX),
      crossZ: z - caveZ - 10 * Math.sin(x * 0.006 + gridZ),
      crossXRotation: caveRotation(z * 0.01 + gridX),
      crossZRotation: caveRotation(x * 0.01 + gridZ),
      crossChamberX: (x - caveX) * 0.85,
      crossChamberZ: (z - caveZ) * 0.85,
      opening: hash(gridX + 71, gridZ - 19) < WORLD_CONFIG.caveEntranceChance ? Math.hypot(x - caveX, z - caveZ) - (13 + 19 * hash(gridX, gridZ)) : Infinity,
      shaft: hash(featureIndex + 271, 41) < WORLD_CONFIG.caveEntranceChance ? Math.hypot(x - featureX, z - featureZ) - (19 + 10 * hash(featureIndex, 31)) : Infinity,
      landmark,
      natural,
      ribs,
      knot,
      biomeForms
    };
  }

  function baseDensity(x, y, z, ground = surfaceHeight(x, z), column = prepareColumn(x, z)) {
    let density = ground - y;
    const caves = biomes.cavesAt(x, z);
    if (caves) {
      const passage = caveCrossSection(column.passageX, (y - column.passageY) * 1.1, column.passageRotation) - column.passageRadius;
      const branch = caveCrossSection(column.branchZ, (y + column.branchY) * 1.15, column.branchRotation) - 25 * WORLD_CONFIG.caveRadiusScale;
      const chamber = caveChamber(column.chamberX, (y + 95) * 1.05, column.chamberZ) - 65 * WORLD_CONFIG.caveRadiusScale;
      const crossPassage = caveCrossSection(column.crossX, (y + 100) * 1.1, column.crossXRotation) - 26 * WORLD_CONFIG.caveRadiusScale;
      const crossBranch = caveCrossSection(column.crossZ, (y + 100) * 1.1, column.crossZRotation) - 26 * WORLD_CONFIG.caveRadiusScale;
      const crossChamber = caveChamber(column.crossChamberX, y + 100, column.crossChamberZ) - WORLD_CONFIG.caveChamberRadius * WORLD_CONFIG.caveRadiusScale;
      density = Math.min(density, passage, branch, chamber, crossPassage, crossBranch, crossChamber, Math.max(column.opening, -140 - y), Math.max(column.shaft, -110 - y));

      if (y < ground - 8 && Math.abs(density) < 20) {
        const scale = WORLD_CONFIG.caveDetailScale;
        const fractures = 1 - 2 * Math.abs(noise(x / (scale * 0.55) - z / (scale * 2), y / (scale * 0.7) + z / (scale * 3)));
        const broad = noise(x / scale + y / (scale * 2), z / scale - y / (scale * 3));
        density += WORLD_CONFIG.caveDetailAmplitude * (0.65 * broad + 0.35 * fractures);
      }
    }

    if (column.landmark) {
      const arch = column.landmark;
      density = Math.max(density, formations.archDensity(arch, x, y, z, WORLD_CONFIG.archTwist, WORLD_CONFIG.archThicknessScale));
    }
    if (column.natural) {
      const arch = column.natural;
      density = Math.max(density, formations.archDensity(arch, x, y, z, WORLD_CONFIG.archTwist, WORLD_CONFIG.archThicknessScale));
    }
    if (column.knot && column.knot.enabled) density = Math.max(density, formations.knotDensity(column.knot, x, y, z));
    if (column.biomeForms) {
      for (const feature of column.biomeForms) density = Math.max(density, biomeFeatures.density(feature, x, y, z));
    }
    if (caves && y < ground - 20) {
      for (const rib of column.ribs) density = Math.max(density, formations.archDensity(rib, x, y, z, WORLD_CONFIG.archTwist, WORLD_CONFIG.archThicknessScale));
      density = Math.min(density, Math.max(column.opening, -140 - y), Math.max(column.shaft, -110 - y));
    }
    return density;
  }

  function createField() {
    const edits = [];
    return {
      edits,
      prepareColumn,
      sample(x, y, z, ground, column) {
        let density = baseDensity(x, y, z, ground, column);
        for (const edit of edits) {
          const sphere = Math.hypot(x - edit.x, y - edit.y, z - edit.z) - edit.radius;
          density = edit.mode === 'carve' ? Math.min(density, sphere) : Math.max(density, -sphere);
        }
        return density;
      },
      addEdit(edit) {
        if (!edit || !['carve', 'fill'].includes(edit.mode) || !['x', 'y', 'z', 'radius'].every((key) => Number.isFinite(edit[key])) || edit.radius <= 0) {
          throw new TypeError('Expected a carve or fill edit with finite coordinates and a positive radius');
        }
        edits.push({ mode: edit.mode, x: edit.x, y: edit.y, z: edit.z, radius: edit.radius });
      }
    };
  }

  function setSeed(value) {
    WORLD_CONFIG.seed = value | 0;
    biomes.setSeed(WORLD_CONFIG.seed);
  }

  biomes.applyConfig(WORLD_CONFIG);

  return { config: WORLD_CONFIG, setSeed, applyConfig, hash, noise, baseDensity, createField, surfaceHeight, canyonCenter, featureAt, spireAt, spireKnotAt, rockAt, landmarkArchAt, naturalArchAt, caveRibAt, biomeFeatureAt: biomeFeatures.featureAt };
});
