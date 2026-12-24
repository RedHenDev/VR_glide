const { marchingCubes } = require('isosurface');
const { config, createField, surfaceHeight, rockAt, landmarkArchAt, naturalArchAt } = require('./cave-field');

function buildChunk(origin, size, cells, edits = []) {
  const field = createField();
  edits.forEach((edit) => field.addEdit(edit));
  const dimensions = [cells + 1, cells + 1, cells + 1];
  const extent = size * (cells + 1) / cells;
  const stride = cells + 1;
  const samples = new Float64Array(stride * stride * stride);
  for (let z = 0; z < stride; z++) {
    for (let x = 0; x < stride; x++) {
      const worldX = origin[0] + x * size / cells;
      const worldZ = origin[2] + z * size / cells;
      const ground = surfaceHeight(worldX, worldZ);
      const column = field.prepareColumn(worldX, worldZ);
      for (let y = 0; y < stride; y++) {
        samples[x + stride * (y + stride * z)] = field.sample(worldX, origin[1] + y * size / cells, worldZ, ground, column);
      }
    }
  }
  const mesh = marchingCubes(dimensions, (x, y, z) => {
    const localX = Math.round((x - origin[0]) * cells / size);
    const localY = Math.round((y - origin[1]) * cells / size);
    const localZ = Math.round((z - origin[2]) * cells / size);
    return samples[localX + stride * (localY + stride * localZ)];
  }, [origin, origin.map((value) => value + extent)]);
  const positions = new Float32Array(mesh.positions.length * 3);
  const indices = new Uint32Array(mesh.cells.length * 3);
  mesh.positions.forEach((position, index) => positions.set(position.map((value, axis) => value - origin[axis]), index * 3));
  mesh.cells.forEach((cell, index) => indices.set(cell, index * 3));
  const rocks = [];
  const firstX = Math.floor(origin[0] / config.rockSpacing);
  const lastX = Math.floor((origin[0] + size) / config.rockSpacing);
  const firstZ = Math.floor(origin[2] / config.rockSpacing);
  const lastZ = Math.floor((origin[2] + size) / config.rockSpacing);
  for (let gridX = firstX; gridX <= lastX; gridX++) {
    for (let gridZ = firstZ; gridZ <= lastZ; gridZ++) {
      const rock = rockAt(gridX, gridZ);
      if (!rock || rock.x < origin[0] || rock.x >= origin[0] + size || rock.z < origin[2] || rock.z >= origin[2] + size) continue;
      if (rock.ground < origin[1] || rock.ground >= origin[1] + size || field.sample(rock.x, rock.ground - 1, rock.z, rock.ground) <= 0) continue;
      const sampleRadius = Math.max(3, Math.min(rock.scaleX, rock.scaleZ) * 0.5);
      const slopeX = (surfaceHeight(rock.x + sampleRadius, rock.z) - surfaceHeight(rock.x - sampleRadius, rock.z)) / (2 * sampleRadius);
      const slopeZ = (surfaceHeight(rock.x, rock.z + sampleRadius) - surfaceHeight(rock.x, rock.z - sampleRadius)) / (2 * sampleRadius);
      if (Math.hypot(slopeX, slopeZ) > config.rockMaxSlope) continue;
      rocks.push(rock);
    }
  }
  return { positions, indices, rocks };
}

function buildHorizon(center, size) {
  const radius = config.horizonChunkRadius;
  const divisions = 4;
  const cells = (radius * 2 + 1) * divisions;
  const step = size / divisions;
  const origin = [(center[0] - radius) * size, 0, (center[2] - radius) * size];
  const positions = [];
  const colors = [];
  const indices = [];
  for (let z = 0; z <= cells; z++) {
    for (let x = 0; x <= cells; x++) {
      const localX = x * step;
      const localZ = z * step;
      const height = surfaceHeight(origin[0] + localX, origin[2] + localZ);
      positions.push(localX, height, localZ);
      colors.push(1, 1, 1, 1);
    }
  }
  for (let z = 0; z < cells; z++) {
    for (let x = 0; x < cells; x++) {
      const chunkX = Math.floor(x / divisions) - radius;
      const chunkZ = Math.floor(z / divisions) - radius;
      const index = x + z * (cells + 1);
      const height = positions[index * 3 + 1];
      const nearSurface = height >= (center[1] - 1) * size && height <= (center[1] + 2) * size;
      if (Math.abs(chunkX) < config.visibleChunkRadius && Math.abs(chunkZ) < config.visibleChunkRadius && nearSurface) continue;
      indices.push(index, index + cells + 1, index + 1, index + 1, index + cells + 1, index + cells + 2);
    }
  }
  const addArch = (arch) => {
    const horizontalMargin = arch.radiusX * (1 + 0.23 * Math.abs(config.archTwist)) + arch.thickness * config.archThicknessScale;
    const depthMargin = 16 * Math.abs(config.archTwist) + arch.thickness * config.archThicknessScale;
    if (!arch.enabled || arch.x < origin[0] - horizontalMargin || arch.x > origin[0] + cells * step + horizontalMargin || arch.z < origin[2] - depthMargin || arch.z > origin[2] + cells * step + depthMargin) return;
    const segments = 24;
    const sides = 5;
    for (let strand = 0; strand < 2; strand++) {
      const start = positions.length / 3;
      for (let segment = 0; segment <= segments; segment++) {
        const angle = segment / segments * Math.PI * 2;
        const bend = config.archTwist * (0.17 * Math.sin(angle * 3 + arch.phase) + 0.06 * Math.sin(angle * 7 - arch.phase));
        const weave = config.archTwist * 16 * Math.sin(angle * 2 + arch.phase);
        const strandRadius = arch.thickness * config.archThicknessScale * (strand ? 0.7 : 1);
        for (let side = 0; side <= sides; side++) {
          const section = side / sides * Math.PI * 2;
          const radius = 1 + (strand ? -bend * 0.8 : bend) + strandRadius * Math.cos(section) / arch.radiusY;
          positions.push(arch.x - origin[0] + Math.cos(angle) * arch.radiusX * radius, arch.y + Math.sin(angle) * arch.radiusY * radius, arch.z - origin[2] + (strand ? -weave : weave) + strandRadius * Math.sin(section));
          colors.push(1, 1, 1, 1);
        }
      }
      for (let segment = 0; segment < segments; segment++) {
        for (let side = 0; side < sides; side++) {
          const index = start + segment * (sides + 1) + side;
          indices.push(index, index + sides + 1, index + 1, index + 1, index + sides + 1, index + sides + 2);
        }
      }
    }
  };
  const maximumDepth = 16 * Math.abs(config.archTwist) + 11 * (1 + config.archThicknessVariation * 1.5) * config.archThicknessScale;
  const firstLandmark = Math.ceil((origin[2] - maximumDepth + 95) / config.landmarkSpacing);
  const lastLandmark = Math.floor((origin[2] + cells * step + maximumDepth + 95) / config.landmarkSpacing);
  for (let index = firstLandmark; index <= lastLandmark; index++) addArch(landmarkArchAt(index));
  const firstArchX = Math.floor((origin[0] - 250) / config.archGridSpacing);
  const lastArchX = Math.ceil((origin[0] + cells * step) / config.archGridSpacing);
  const firstArchZ = Math.floor((origin[2] - 140) / config.archGridSpacing);
  const lastArchZ = Math.ceil((origin[2] + cells * step) / config.archGridSpacing);
  for (let x = firstArchX; x <= lastArchX; x++) {
    for (let z = firstArchZ; z <= lastArchZ; z++) addArch(naturalArchAt(x, z));
  }
  return { origin, positions: new Float32Array(positions), colors: new Float32Array(colors), indices: new Uint32Array(indices) };
}

module.exports = { buildChunk, buildHorizon };