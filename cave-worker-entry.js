const { buildChunk, buildHorizon } = require('./cave-mesh');

self.onmessage = ({ data }) => {
  try {
    const mesh = data.type === 'horizon' ? buildHorizon(data.center, data.size) : buildChunk(data.origin, data.size, data.cells, data.edits);
    const buffers = [mesh.positions.buffer, mesh.indices.buffer];
    if (mesh.colors) buffers.push(mesh.colors.buffer);
    self.postMessage({ type: data.type, key: data.key, revision: data.revision, editRevision: data.editRevision, ...mesh }, buffers);
  } catch (error) {
    self.postMessage({ type: data.type, key: data.key, revision: data.revision, editRevision: data.editRevision, error: error.message });
  }
};