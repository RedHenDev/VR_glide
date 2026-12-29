function weldVertices(mesh, origin) {
  const positions = [];
  const indices = new Uint32Array(mesh.cells.length * 3);
  const unique = new Map();
  const remap = new Uint32Array(mesh.positions.length);
  mesh.positions.forEach((point, index) => {
    const x = point[0] - origin[0];
    const y = point[1] - origin[1];
    const z = point[2] - origin[2];
    const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
    let vertex = unique.get(key);
    if (vertex === undefined) {
      vertex = positions.length / 3;
      unique.set(key, vertex);
      positions.push(x, y, z);
    }
    remap[index] = vertex;
  });
  mesh.cells.forEach((cell, index) => {
    indices[index * 3] = remap[cell[0]];
    indices[index * 3 + 1] = remap[cell[1]];
    indices[index * 3 + 2] = remap[cell[2]];
  });
  return { positions: new Float32Array(positions), indices };
}

function computeVertexNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let index = 0; index < indices.length; index += 3) {
    const first = indices[index] * 3;
    const second = indices[index + 1] * 3;
    const third = indices[index + 2] * 3;
    const abX = positions[first] - positions[second];
    const abY = positions[first + 1] - positions[second + 1];
    const abZ = positions[first + 2] - positions[second + 2];
    const cbX = positions[third] - positions[second];
    const cbY = positions[third + 1] - positions[second + 1];
    const cbZ = positions[third + 2] - positions[second + 2];
    const normalX = cbY * abZ - cbZ * abY;
    const normalY = cbZ * abX - cbX * abZ;
    const normalZ = cbX * abY - cbY * abX;
    for (const vertex of [first, second, third]) {
      normals[vertex] += normalX;
      normals[vertex + 1] += normalY;
      normals[vertex + 2] += normalZ;
    }
  }
  for (let index = 0; index < normals.length; index += 3) {
    const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]) || 1;
    normals[index] /= length;
    normals[index + 1] /= length;
    normals[index + 2] /= length;
  }
  return normals;
}

function linearChannel(value) {
  value /= 255;
  return value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function biomesApi() {
  return require('./biomes');
}

function surfaceTint(worldX, worldZ, height, normalY) {
  const palette = biomesApi().paletteAt(worldX, worldZ);
  const rock = palette.rock.map(linearChannel);
  const grass = palette.cover.map(linearChannel);
  const cave = palette.cave.map(linearChannel);
  const moss = 0.75 + 0.25 * Math.sin(worldX * 0.036 + Math.sin(worldZ * 0.025));
  const blend = height < -25 ? 0 : Math.max(0, Math.min(0.82, (Math.abs(normalY) - 0.52) * 2.2 * moss));
  const shade = 0.9 + 0.1 * Math.sin(height * 0.11 + worldX * 0.012 + worldZ * 0.009);
  const base = height < -25 ? cave : rock;
  return {
    color: [0, 1, 2].map((channel) => (base[channel] + (grass[channel] - base[channel]) * blend) * shade),
    moss: palette.moss
  };
}

function computeChunkColors(positions, normals, origin) {
  const colors = new Float32Array(positions.length);
  for (let index = 0; index < positions.length; index += 3) {
    const worldX = positions[index] + origin[0];
    const height = positions[index + 1] + origin[1];
    const worldZ = positions[index + 2] + origin[2];
    const tint = surfaceTint(worldX, worldZ, height, normals[index + 1]);
    colors[index] = tint.color[0];
    colors[index + 1] = tint.color[1];
    colors[index + 2] = tint.color[2];
  }
  return colors;
}

function computeMossMask(positions, origin) {
  const mask = new Float32Array(positions.length / 3);
  const biomes = biomesApi();
  for (let index = 0, vertex = 0; index < positions.length; index += 3, vertex++) {
    mask[vertex] = biomes.paletteAt(positions[index] + origin[0], positions[index + 2] + origin[2]).moss;
  }
  return mask;
}

function tintHorizonColors(positions, colors, normals, origin) {
  for (let index = 0, color = 0; index < positions.length; index += 3, color += 4) {
    const worldX = positions[index] + origin[0];
    const height = positions[index + 1] + origin[1];
    const worldZ = positions[index + 2] + origin[2];
    const tint = surfaceTint(worldX, worldZ, height, normals[index + 1]);
    colors[color] = tint.color[0];
    colors[color + 1] = tint.color[1];
    colors[color + 2] = tint.color[2];
  }
  return colors;
}

module.exports = { weldVertices, computeVertexNormals, computeChunkColors, computeMossMask, tintHorizonColors };