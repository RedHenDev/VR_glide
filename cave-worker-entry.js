const { buildChunk, buildHorizon } = require('./cave-mesh');
const { computeVertexNormals, computeChunkColors, computeMossMask, tintHorizonColors } = require('./geometry-utils');
const field = require('./cave-field');

self.onmessage = ({ data }) => {
  try {
    if (typeof data.seed === 'number') field.setSeed(data.seed);
    if (data.config) field.applyConfig(data.config);
    const mesh = data.type === 'horizon' ? buildHorizon(data.center, data.size) : buildChunk(data.origin, data.size, data.cells, data.edits, data.type !== 'proxy', data.type === 'proxy');
    mesh.normals = computeVertexNormals(mesh.positions, mesh.indices);
    if (data.type === 'horizon') tintHorizonColors(mesh.positions, mesh.colors, mesh.normals, mesh.origin);
    else mesh.colors = computeChunkColors(mesh.positions, mesh.normals, data.origin);
    mesh.mossMask = computeMossMask(mesh.positions, data.type === 'horizon' ? mesh.origin : data.origin);
    const buffers = [mesh.positions.buffer, mesh.indices.buffer, mesh.normals.buffer, mesh.mossMask.buffer];
    if (mesh.colors) buffers.push(mesh.colors.buffer);
    self.postMessage({ type: data.type, key: data.key, revision: data.revision, editRevision: data.editRevision, ...mesh }, buffers);
  } catch (error) {
    self.postMessage({ type: data.type, key: data.key, revision: data.revision, editRevision: data.editRevision, error: error.message });
  }
};