(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideCaveField = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const WORLD_CONFIG = {
    seed: 0,
    terrainDetailAmplitude: 7,
    terrainDetailOctaves: 3,
    terrainDetailScale: 38,
    terrainBumpHeight: 28,
    terrainBumpScale: 65,
    rockSpacing: 30,
    rockChance: 0.7,
    largeRockChance: 0.22,
    rockSize: 5,
    rockMaxSlope: 0.8,
    maxVisibleRocks: 600,
    cliffHeight: 72,
    mountainHeight: 45,
    caveDetailAmplitude: 10,
    caveDetailScale: 22,
    caveAngularity: 0.9,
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
    visibleChunkRadius: 2,
    visibleVerticalRadius: 1,
    prefetchChunkRadius: 3,
    retainChunkRadius: 4,
    prefetchVerticalRadius: 2,
    retainVerticalRadius: 3,
    prefetchAheadChunks: 1.5,
    chunkFadeMilliseconds: 700,
    horizonChunkRadius: 8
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
    return 32 * Math.sin(z * 0.003) + 14 * Math.sin(z * 0.009);
  }

  function surfaceHeight(x, z) {
    const distance = Math.abs(x - canyonCenter(z));
    const cliffs = WORLD_CONFIG.cliffHeight * smoothstep(34, 88, distance);
    const broad = 24 * noise(x / 330, z / 330) + 15 * noise(x / 150, z / 150);
    const ridges = 15 * Math.abs(noise(x / 90, z / 90));
    let detail = 0;
    for (let octave = 0; octave < WORLD_CONFIG.terrainDetailOctaves; octave++) {
      const frequency = 2 ** octave / WORLD_CONFIG.terrainDetailScale;
      detail += WORLD_CONFIG.terrainDetailAmplitude / (2 ** octave) * noise(x * frequency, z * frequency);
    }
    const mountains = WORLD_CONFIG.mountainHeight * Math.pow(Math.max(0, noise(x / 240 + 5, z / 240 - 7) + 0.35), 1.4);
    const bumps = WORLD_CONFIG.terrainBumpHeight * Math.pow(Math.max(0, noise(x / WORLD_CONFIG.terrainBumpScale + 17, z / WORLD_CONFIG.terrainBumpScale - 23) + 0.2), 1.7);
    const mainTerrain = -8 + cliffs + broad + ridges + detail + mountains + bumps;
    const branchIndex = Math.round(z / 620);
    const branchCenter = branchIndex * 620 + 55 * Math.sin(x * 0.004 + branchIndex);
    const sideCanyon = -3 + 75 * smoothstep(22, 75, Math.abs(z - branchCenter)) + broad + ridges + detail + bumps;
    return Math.min(mainTerrain, sideCanyon);
  }

  function featureAt(index) {
    const z = -130 + index * WORLD_CONFIG.landmarkSpacing;
    const x = canyonCenter(z);
    return { x, z, y: surfaceHeight(x, z), index };
  }

  function rockAt(gridX, gridZ) {
    if (hash(gridX + 401, gridZ - 271) >= WORLD_CONFIG.rockChance) return null;
    const x = (gridX + hash(gridX + 37, gridZ - 91)) * WORLD_CONFIG.rockSpacing;
    const z = (gridZ + hash(gridX - 143, gridZ + 67)) * WORLD_CONFIG.rockSpacing;
    const large = hash(gridX + 503, gridZ + 197) < WORLD_CONFIG.largeRockChance;
    const size = WORLD_CONFIG.rockSize * (large ? 2.2 : 1) * (0.65 + 0.7 * hash(gridX - 17, gridZ + 263));
    const ground = surfaceHeight(x, z);
    return {
      x, y: ground - size * 0.4, z, ground,
      scaleX: size * (0.8 + 0.5 * hash(gridX + 311, gridZ)),
      scaleY: size * (0.55 + 0.45 * hash(gridX, gridZ + 353)),
      scaleZ: size * (0.8 + 0.5 * hash(gridX - 379, gridZ)),
      rotation: hash(gridX + 43, gridZ + 59) * Math.PI * 2,
      shade: 0.8 + 0.35 * hash(gridX - 83, gridZ + 109)
    };
  }

  function braidedArch(x, y, z, centerX, centerY, centerZ, radiusX, radiusY, thickness, phase) {
    thickness *= WORLD_CONFIG.archThicknessScale;
    const horizontal = (x - centerX) / radiusX;
    const vertical = (y - centerY) / radiusY;
    const angle = Math.atan2(vertical, horizontal);
    const radius = Math.hypot(horizontal, vertical);
    const twist = WORLD_CONFIG.archTwist;
    const bend = twist * (0.17 * Math.sin(angle * 3 + phase) + 0.06 * Math.sin(angle * 7 - phase));
    const weave = twist * 16 * Math.sin(angle * 2 + phase);
    const first = thickness - Math.hypot((radius - 1 - bend) * radiusY, z - centerZ - weave);
    const second = thickness * 0.7 - Math.hypot((radius - 1 + bend * 0.8) * radiusY, z - centerZ + weave);
    return Math.max(first, second);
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
    const landmark = WORLD_CONFIG.archChance > 0 && hash(featureIndex + 317, 41) < WORLD_CONFIG.archChance && Math.abs(z - archZ) < archDepth ? landmarkArchAt(featureIndex) : null;
    const natural = hash(archGridX + 113, archGridZ - 53) < WORLD_CONFIG.archChance && Math.abs(x - naturalX) < naturalRadius * (1 + 0.23 * Math.abs(WORLD_CONFIG.archTwist)) + archDepth && Math.abs(z - naturalZ) < archDepth ? naturalArchAt(archGridX, archGridZ) : null;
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
      natural
    };
  }

  function baseDensity(x, y, z, ground = surfaceHeight(x, z), column = prepareColumn(x, z)) {
    let density = ground - y;
    const passage = caveCrossSection(column.passageX, (y - column.passageY) * 1.1, column.passageRotation) - column.passageRadius;
    const branch = caveCrossSection(column.branchZ, (y + column.branchY) * 1.15, column.branchRotation) - 25 * WORLD_CONFIG.caveRadiusScale;
    const chamber = caveChamber(column.chamberX, (y + 95) * 1.05, column.chamberZ) - 65 * WORLD_CONFIG.caveRadiusScale;
    const crossPassage = caveCrossSection(column.crossX, (y + 100) * 1.1, column.crossXRotation) - 26 * WORLD_CONFIG.caveRadiusScale;
    const crossBranch = caveCrossSection(column.crossZ, (y + 100) * 1.1, column.crossZRotation) - 26 * WORLD_CONFIG.caveRadiusScale;
    const crossChamber = caveChamber(column.crossChamberX, y + 100, column.crossChamberZ) - 58 * WORLD_CONFIG.caveRadiusScale;
    density = Math.min(density, passage, branch, chamber, crossPassage, crossBranch, crossChamber, Math.max(column.opening, -140 - y), Math.max(column.shaft, -110 - y));

    if (y < ground - 8 && Math.abs(density) < 20) {
      const scale = WORLD_CONFIG.caveDetailScale;
      const fractures = 1 - 2 * Math.abs(noise(x / (scale * 0.55) - z / (scale * 2), y / (scale * 0.7) + z / (scale * 3)));
      const broad = noise(x / scale + y / (scale * 2), z / scale - y / (scale * 3));
      density += WORLD_CONFIG.caveDetailAmplitude * (0.65 * broad + 0.35 * fractures);
    }

    if (column.landmark) {
      const arch = column.landmark;
      density = Math.max(density, braidedArch(x, y, z, arch.x, arch.y, arch.z, arch.radiusX, arch.radiusY, arch.thickness, arch.phase));
    }
    if (column.natural) {
      const arch = column.natural;
      density = Math.max(density, braidedArch(x, y, z, arch.x, arch.y, arch.z, arch.radiusX, arch.radiusY, arch.thickness, arch.phase));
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

  return { config: WORLD_CONFIG, baseDensity, createField, surfaceHeight, canyonCenter, featureAt, rockAt, landmarkArchAt, naturalArchAt };
});