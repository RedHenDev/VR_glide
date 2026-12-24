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

module.exports = { weldVertices };