(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideLandscapeConfig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const BOOLEAN_KEYS = new Set([
    'rocksEnabled',
    'mossEnabled',
    'treesEnabled',
    'vinesEnabled',
    'caveFormationsEnabled'
  ]);

  const KEYS = {
    terrain_broadAmplitude: 'terrainBroadAmplitude',
    terrain_broadScale: 'terrainBroadScale',
    terrain_midAmplitude: 'terrainMidAmplitude',
    terrain_midScale: 'terrainMidScale',
    terrain_ridgeAmplitude: 'terrainRidgeAmplitude',
    terrain_ridgeScale: 'terrainRidgeScale',
    terrain_detailAmplitude: 'terrainDetailAmplitude',
    terrain_detailOctaves: 'terrainDetailOctaves',
    terrain_detailScale: 'terrainDetailScale',
    terrain_bumpHeight: 'terrainBumpHeight',
    terrain_bumpScale: 'terrainBumpScale',
    mountains_height: 'mountainHeight',
    mountains_scale: 'mountainScale',
    mountains_power: 'mountainPower',
    mountains_threshold: 'mountainThreshold',
    valleys_canyonAmplitude: 'canyonAmplitude',
    valleys_canyonFrequency: 'canyonFrequency',
    valleys_canyonHarmonic: 'canyonHarmonic',
    valleys_canyonHarmonicFrequency: 'canyonHarmonicFrequency',
    valleys_cliffHeight: 'cliffHeight',
    valleys_cliffInner: 'cliffInner',
    valleys_cliffOuter: 'cliffOuter',
    spires_spacing: 'spireSpacing',
    spires_height: 'spireHeight',
    spires_chance: 'spireChance',
    spires_knotChance: 'spireKnotChance',
    caves_detailAmplitude: 'caveDetailAmplitude',
    caves_detailScale: 'caveDetailScale',
    caves_angularity: 'caveAngularity',
    caves_formationsPerChunk: 'caveFormationsPerChunk',
    caves_formationChance: 'caveFormationChance',
    caves_crystalChance: 'caveCrystalChance',
    caves_ribChance: 'caveRibChance',
    caves_chamberRadius: 'caveChamberRadius',
    caves_gridSpacing: 'caveGridSpacing',
    caves_entranceChance: 'caveEntranceChance',
    caves_radiusScale: 'caveRadiusScale',
    arches_gridSpacing: 'archGridSpacing',
    arches_chance: 'archChance',
    arches_twist: 'archTwist',
    arches_thicknessScale: 'archThicknessScale',
    arches_thicknessVariation: 'archThicknessVariation',
    arches_landmarkSpacing: 'landmarkSpacing',
    rocks_spacing: 'rockSpacing',
    rocks_chance: 'rockChance',
    rocks_size: 'rockSize',
    rocks_maxSlope: 'rockMaxSlope',
    rocks_mossChance: 'mossChance',
    streaming_chunkSize: 'chunkSize',
    streaming_cellsPerChunk: 'cellsPerChunk',
    streaming_generatedChunkRadius: 'generatedChunkRadius',
    streaming_visibleChunkRadius: 'visibleChunkRadius',
    streaming_visibleVerticalRadius: 'visibleVerticalRadius',
    streaming_prefetchChunkRadius: 'prefetchChunkRadius',
    streaming_retainChunkRadius: 'retainChunkRadius',
    streaming_horizonChunkRadius: 'horizonChunkRadius',
    streaming_chunkFadeMilliseconds: 'chunkFadeMilliseconds',
    streaming_maxVisibleRocks: 'maxVisibleRocks',
    biomes_cellSize: 'biomeCellSize',
    biomes_spawnRadius: 'biomeSpawnRadius',
    presence_rocks: 'rocksEnabled',
    presence_moss: 'mossEnabled',
    presence_trees: 'treesEnabled',
    presence_vines: 'vinesEnabled',
    presence_caveFormations: 'caveFormationsEnabled'
  };

  function parseValue(raw) {
    const lower = String(raw).trim().toLowerCase();
    if (lower === 'true' || lower === 'on' || lower === 'yes') return true;
    if (lower === 'false' || lower === 'off' || lower === 'no') return false;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
  }

  function coerce(configKey, value) {
    if (BOOLEAN_KEYS.has(configKey)) {
      if (value === true || value === 1) return true;
      if (value === false || value === 0) return false;
      return undefined;
    }
    return typeof value === 'number' ? value : undefined;
  }

  function parse(text) {
    const parsed = {};
    let section = '';
    for (const line of String(text).split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        section = trimmed.slice(1, -1);
        continue;
      }
      const split = trimmed.indexOf('=');
      if (split < 0) continue;
      const key = trimmed.slice(0, split).trim();
      const raw = trimmed.slice(split + 1).trim();
      if (!key || !raw) continue;
      const configKey = KEYS[section ? `${section}_${key}` : key];
      if (!configKey) continue;
      const value = coerce(configKey, parseValue(raw));
      if (value === undefined) continue;
      parsed[configKey] = value;
    }
    return parsed;
  }

  function applyGeneratedRadius(config) {
    const radius = Math.max(1, Math.round(config.generatedChunkRadius));
    config.generatedChunkRadius = radius;
    config.visibleChunkRadius = radius;
    config.prefetchChunkRadius = radius + 1;
    config.retainChunkRadius = radius + 2;
    config.horizonChunkRadius = Math.max(config.horizonChunkRadius || 0, radius + 9);
    return config;
  }

  function apply(config, text) {
    if (!config) return config;
    const parsed = parse(text);
    for (const key of Object.keys(parsed)) {
      if (config[key] === undefined) continue;
      config[key] = parsed[key];
    }
    if (parsed.generatedChunkRadius !== undefined || config.generatedChunkRadius !== undefined) {
      applyGeneratedRadius(config);
    }
    return config;
  }

  return { parse, apply, applyGeneratedRadius, KEYS };
});
