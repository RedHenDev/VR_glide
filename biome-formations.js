(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideBiomeFormations = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function hash(seed, x, z, salt) {
    let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495) ^ Math.imul(salt | 0, 0x27d4eb2d) ^ (seed | 0);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function capsule(x, y, z, ax, ay, az, bx, by, bz, radius) {
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const length = abx * abx + aby * aby + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby + (z - az) * abz) / length));
    return radius - Math.hypot(x - (ax + abx * t), y - (ay + aby * t), z - (az + abz * t));
  }

  function cylinder(x, y, z, cx, cz, radius, y0, y1) {
    return Math.min(radius - Math.hypot(x - cx, z - cz), y - y0, y1 - y);
  }

  const SPACING = {
    1: 340,
    2: 300,
    3: 280,
    4: 380,
    5: 360,
    6: 300,
    7: 290,
    8: 330,
    9: 310
  };

  function featureAt(biomeId, gridX, gridZ, seed, surfaceHeight) {
    const spacing = SPACING[biomeId];
    if (!spacing) return null;
    if (hash(seed, gridX + biomeId * 17, gridZ - biomeId * 9, 201) > 0.78) return null;
    const x = gridX * spacing + (hash(seed, gridX, gridZ, 211) - 0.5) * spacing * 0.35;
    const z = gridZ * spacing + (hash(seed, gridX, gridZ, 223) - 0.5) * spacing * 0.35;
    const ground = surfaceHeight(x, z);
    const phase = hash(seed, gridX, gridZ, 227) * Math.PI * 2;
    const scale = 0.85 + 0.4 * hash(seed, gridX, gridZ, 233);
    return { biomeId, x, z, y: ground, phase, scale, gridX, gridZ };
  }

  function featuresNear(biomeId, x, z, seed, surfaceHeight) {
    const spacing = SPACING[biomeId];
    if (!spacing) return [];
    const cx = Math.round(x / spacing);
    const cz = Math.round(z / spacing);
    const found = [];
    for (let gz = cz - 1; gz <= cz + 1; gz++) {
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        const feature = featureAt(biomeId, gx, gz, seed, surfaceHeight);
        if (!feature) continue;
        if (Math.abs(x - feature.x) < spacing * 0.55 && Math.abs(z - feature.z) < spacing * 0.55) found.push(feature);
      }
    }
    return found;
  }

  function hangingTable(feature, x, y, z) {
    const stemR = 7 * feature.scale;
    const capR = 28 * feature.scale;
    const stemTop = feature.y + 34 * feature.scale;
    const capY = stemTop + 4;
    let density = cylinder(x, y, z, feature.x, feature.z, stemR, feature.y - 8, stemTop);
    const cap = Math.min(capR - Math.hypot((x - feature.x) * 0.92, (z - feature.z) * 1.05), 7 * feature.scale - Math.abs(y - capY));
    return Math.max(density, cap);
  }

  function crestBlade(feature, x, y, z) {
    const along = (x - feature.x) * Math.cos(feature.phase) + (z - feature.z) * Math.sin(feature.phase);
    const across = -(x - feature.x) * Math.sin(feature.phase) + (z - feature.z) * Math.cos(feature.phase);
    const length = 46 * feature.scale;
    const taper = Math.min(1, (along / length) ** 2);
    const crest = feature.y + 8 + 26 * feature.scale * (1 - taper);
    const curve = 7 * Math.sin(along * 0.07 + feature.phase);
    const thickness = 5.5 * feature.scale;
    return Math.min(
      thickness - Math.abs(across - curve),
      y - (feature.y - 4),
      crest - y,
      length - Math.abs(along)
    );
  }

  function faultNeedles(feature, x, y, z) {
    let density = -Infinity;
    for (let i = 0; i < 5; i++) {
      const angle = feature.phase + i * 1.256;
      const lean = 10 + i * 2.4;
      const baseX = feature.x + Math.cos(angle) * (8 + i * 3);
      const baseZ = feature.z + Math.sin(angle) * (8 + i * 3);
      const height = (48 + i * 9) * feature.scale;
      density = Math.max(density, capsule(
        x, y, z,
        baseX, feature.y - 4, baseZ,
        baseX + Math.cos(angle) * lean, feature.y + height, baseZ + Math.sin(angle) * lean,
        (5.2 - i * 0.35) * feature.scale
      ));
    }
    return density;
  }

  function calderaChimney(feature, x, y, z) {
    const outer = 13 * feature.scale;
    const inner = 7.5 * feature.scale;
    const top = feature.y + 42 * feature.scale;
    const radial = Math.hypot(x - feature.x, z - feature.z);
    return Math.min(outer - radial, radial - inner, y - (feature.y - 6), top - y);
  }

  function terraceDrum(feature, x, y, z) {
    let density = -Infinity;
    const hole = 9 * feature.scale;
    for (let step = 0; step < 4; step++) {
      const radius = (26 - step * 4.5) * feature.scale;
      const y0 = feature.y + step * 9 * feature.scale;
      const y1 = y0 + 8 * feature.scale;
      const radial = Math.hypot(x - feature.x, z - feature.z);
      density = Math.max(density, Math.min(radius - radial, radial - hole, y - y0, y1 - y));
    }
    return density;
  }

  function shardSail(feature, x, y, z) {
    let density = -Infinity;
    for (let i = 0; i < 3; i++) {
      const angle = feature.phase + i * 0.7;
      const nx = Math.cos(angle);
      const nz = Math.sin(angle);
      const along = (x - feature.x) * -nz + (z - feature.z) * nx;
      const across = (x - feature.x) * nx + (z - feature.z) * nz;
      const height = (36 + i * 10) * feature.scale;
      const width = (18 - i * 3) * feature.scale;
      const taper = Math.max(0.08, 1 - (y - feature.y) / height);
      density = Math.max(density, Math.min(
        width * taper - Math.abs(along),
        4.8 * feature.scale - Math.abs(across),
        y - (feature.y - 3),
        feature.y + height - y
      ));
    }
    return density;
  }

  function stoneFan(feature, x, y, z) {
    let density = -Infinity;
    for (let i = 0; i < 6; i++) {
      const angle = feature.phase + (i - 2.5) * 0.28;
      const reach = (22 + (i % 3) * 5) * feature.scale;
      density = Math.max(density, capsule(
        x, y, z,
        feature.x, feature.y - 2, feature.z,
        feature.x + Math.cos(angle) * reach, feature.y + 16 * feature.scale + (i % 2) * 6, feature.z + Math.sin(angle) * reach,
        3.8 * feature.scale
      ));
    }
    return density;
  }

  function hexFrame(feature, x, y, z) {
    let density = -Infinity;
    const radius = 24 * feature.scale;
    const cy = feature.y + 22 * feature.scale;
    for (let i = 0; i < 6; i++) {
      const a0 = feature.phase + i * Math.PI / 3;
      const a1 = feature.phase + (i + 1) * Math.PI / 3;
      density = Math.max(density, capsule(
        x, y, z,
        feature.x + Math.cos(a0) * radius, cy + Math.sin(a0) * radius, feature.z,
        feature.x + Math.cos(a1) * radius, cy + Math.sin(a1) * radius, feature.z,
        4.6 * feature.scale
      ));
    }
    density = Math.max(density, capsule(x, y, z, feature.x, feature.y - 4, feature.z, feature.x, cy - radius, feature.z, 5.2 * feature.scale));
    return density;
  }

  function karstLattice(feature, x, y, z) {
    let density = -Infinity;
    const height = 46 * feature.scale;
    for (let i = 0; i < 4; i++) {
      const angle = feature.phase + i * Math.PI / 2;
      const px = feature.x + Math.cos(angle) * 11 * feature.scale;
      const pz = feature.z + Math.sin(angle) * 11 * feature.scale;
      density = Math.max(density, cylinder(x, y, z, px, pz, 3.6 * feature.scale, feature.y - 4, feature.y + height));
    }
    for (let ring = 0; ring < 3; ring++) {
      const cy = feature.y + 12 * feature.scale + ring * 12 * feature.scale;
      const radial = Math.hypot(x - feature.x, z - feature.z);
      density = Math.max(density, Math.min(
        14 * feature.scale - radial,
        radial - 8 * feature.scale,
        3.4 * feature.scale - Math.abs(y - cy)
      ));
    }
    return density;
  }

  function density(feature, x, y, z) {
    if (!feature) return -Infinity;
    if (feature.biomeId === 1) return hangingTable(feature, x, y, z);
    if (feature.biomeId === 2) return crestBlade(feature, x, y, z);
    if (feature.biomeId === 3) return faultNeedles(feature, x, y, z);
    if (feature.biomeId === 4) return calderaChimney(feature, x, y, z);
    if (feature.biomeId === 5) return terraceDrum(feature, x, y, z);
    if (feature.biomeId === 6) return shardSail(feature, x, y, z);
    if (feature.biomeId === 7) return stoneFan(feature, x, y, z);
    if (feature.biomeId === 8) return hexFrame(feature, x, y, z);
    if (feature.biomeId === 9) return karstLattice(feature, x, y, z);
    return -Infinity;
  }

  function horizonBoxes(feature) {
    const s = feature.scale;
    if (feature.biomeId === 1) {
      return [
        { x: feature.x, y: feature.y + 16 * s, z: feature.z, sx: 8 * s, sy: 34 * s, sz: 8 * s },
        { x: feature.x, y: feature.y + 36 * s, z: feature.z, sx: 52 * s, sy: 10 * s, sz: 46 * s }
      ];
    }
    if (feature.biomeId === 2) return [{ x: feature.x, y: feature.y + 16 * s, z: feature.z, sx: 10 * s, sy: 32 * s, sz: 70 * s, yaw: feature.phase }];
    if (feature.biomeId === 3) return [{ x: feature.x, y: feature.y + 28 * s, z: feature.z, sx: 18 * s, sy: 56 * s, sz: 18 * s }];
    if (feature.biomeId === 4) return [{ x: feature.x, y: feature.y + 20 * s, z: feature.z, sx: 24 * s, sy: 42 * s, sz: 24 * s }];
    if (feature.biomeId === 5) return [{ x: feature.x, y: feature.y + 16 * s, z: feature.z, sx: 44 * s, sy: 32 * s, sz: 44 * s }];
    if (feature.biomeId === 6) return [{ x: feature.x, y: feature.y + 20 * s, z: feature.z, sx: 8 * s, sy: 42 * s, sz: 28 * s, yaw: feature.phase }];
    if (feature.biomeId === 7) return [{ x: feature.x, y: feature.y + 12 * s, z: feature.z, sx: 36 * s, sy: 24 * s, sz: 10 * s, yaw: feature.phase }];
    if (feature.biomeId === 8) return [{ x: feature.x, y: feature.y + 22 * s, z: feature.z, sx: 48 * s, sy: 48 * s, sz: 8 * s }];
    if (feature.biomeId === 9) return [{ x: feature.x, y: feature.y + 22 * s, z: feature.z, sx: 26 * s, sy: 46 * s, sz: 26 * s }];
    return [];
  }

  return { SPACING, featureAt, featuresNear, density, horizonBoxes };
});
