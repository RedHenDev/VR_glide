const { config, surfaceHeight } = require('./cave-field');

function randomAt(x, y, z) {
  const value = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + config.seed) * 43758.5453;
  return value - Math.floor(value);
}

function caveFormations(positions, indices, origin, field) {
  const formations = [];
  for (let triangle = 0; triangle < indices.length && formations.length < config.caveFormationsPerChunk; triangle += 39) {
    const first = indices[triangle] * 3;
    const second = indices[triangle + 1] * 3;
    const third = indices[triangle + 2] * 3;
    const x = origin[0] + (positions[first] + positions[second] + positions[third]) / 3;
    const y = origin[1] + (positions[first + 1] + positions[second + 1] + positions[third + 1]) / 3;
    const z = origin[2] + (positions[first + 2] + positions[second + 2] + positions[third + 2]) / 3;
    if (y > -20 || randomAt(x, y, z) > config.caveFormationChance) continue;
    const ground = surfaceHeight(x, z);
    if (y > ground - 20) continue;
    const abX = positions[second] - positions[first];
    const abY = positions[second + 1] - positions[first + 1];
    const abZ = positions[second + 2] - positions[first + 2];
    const acX = positions[third] - positions[first];
    const acY = positions[third + 1] - positions[first + 1];
    const acZ = positions[third + 2] - positions[first + 2];
    let normalX = abY * acZ - abZ * acY;
    let normalY = abZ * acX - abX * acZ;
    let normalZ = abX * acY - abY * acX;
    const length = Math.hypot(normalX, normalY, normalZ);
    if (length < 0.001 || Math.abs(normalY / length) < 0.65) continue;
    normalX /= length;
    normalY /= length;
    normalZ /= length;
    if (field.sample(x + normalX * 3, y + normalY * 3, z + normalZ * 3) > 0) {
      normalX = -normalX;
      normalY = -normalY;
      normalZ = -normalZ;
    }
    if (field.sample(x + normalX * 3, y + normalY * 3, z + normalZ * 3) >= 0) continue;
    if (formations.some((formation) => Math.hypot(formation.x - x, formation.y - y, formation.z - z) < 12)) continue;
    const mineral = randomAt(y, z, x) < config.caveCrystalChance;
    const size = (6 + randomAt(z, x, y) * 11) * (mineral ? 0.65 : 1);
    formations.push({
      x: x + normalX * size * 0.32,
      y: y + normalY * size * 0.32,
      z: z + normalZ * size * 0.32,
      scaleX: size * (mineral ? 0.18 : 0.24),
      scaleY: size,
      scaleZ: size * (mineral ? 0.2 : 0.28),
      normalX, normalY, normalZ,
      rotation: randomAt(z, y, x) * Math.PI * 2,
      shade: 0.7 + randomAt(x, z, y) * 0.35,
      mineral
    });
  }
  return formations;
}

module.exports = { caveFormations };