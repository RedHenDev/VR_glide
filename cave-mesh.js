const { marchingCubes } = require('isosurface');
const { config, createField, surfaceHeight, rockAt, landmarkArchAt, naturalArchAt, spireKnotAt } = require('./cave-field');
const biomes = require('./biomes');
const biomeFeatures = require('./biome-formations');
const { strandCount, strandAt, knotStrandAt, knotStrandEnd, knotStrandRadius } = require('./formation-field');
const { caveFormations } = require('./cave-formations');
const { vegetationScatter } = require('./cave-vegetation');
const { weldVertices } = require('./geometry-utils');

function buildChunk(origin, size, cells, edits = [], includeDecorations = true, coarseInterior = false) {
  const field = createField();
  edits.forEach((edit) => field.addEdit(edit));
  const dimensions = [cells + 1, cells + 1, cells + 1];
  const extent = size * (cells + 1) / cells;
  const stride = cells + 1;
  const samples = new Float64Array(stride * stride * stride);
  const vegetation = includeDecorations && !coarseInterior && vegetationScatter(origin, size, cells, field, samples);
  for (let z = 0; z < stride; z++) {
    for (let x = 0; x < stride; x++) {
      const worldX = origin[0] + x * size / cells;
      const worldZ = origin[2] + z * size / cells;
      const ground = surfaceHeight(worldX, worldZ);
      const column = field.prepareColumn(worldX, worldZ);
      for (let y = 0; y < stride; y++) {
        if (!coarseInterior || x === 0 || x === cells || y === 0 || y === cells || z === 0 || z === cells || (x % 2 === 0 && y % 2 === 0 && z % 2 === 0)) {
          samples[x + stride * (y + stride * z)] = field.sample(worldX, origin[1] + y * size / cells, worldZ, ground, column);
        }
      }
      if (vegetation) vegetation.scatter(x, z, ground, column);
    }
  }
  if (coarseInterior) {
    const value = (sampleX, sampleY, sampleZ) => samples[sampleX + stride * (sampleY + stride * sampleZ)];
    for (let z = 1; z < cells; z++) {
      const lowZ = z - z % 2;
      const highZ = Math.min(lowZ + 2, cells);
      const weightZ = (z - lowZ) / (highZ - lowZ);
      for (let x = 1; x < cells; x++) {
        const lowX = x - x % 2;
        const highX = Math.min(lowX + 2, cells);
        const weightX = (x - lowX) / (highX - lowX);
        for (let y = 1; y < cells; y++) {
          if (x % 2 === 0 && y % 2 === 0 && z % 2 === 0) continue;
          const lowY = y - y % 2;
          const highY = Math.min(lowY + 2, cells);
          const weightY = (y - lowY) / (highY - lowY);
          const lowerFront = value(lowX, lowY, lowZ) * (1 - weightX) + value(highX, lowY, lowZ) * weightX;
          const upperFront = value(lowX, highY, lowZ) * (1 - weightX) + value(highX, highY, lowZ) * weightX;
          const lowerBack = value(lowX, lowY, highZ) * (1 - weightX) + value(highX, lowY, highZ) * weightX;
          const upperBack = value(lowX, highY, highZ) * (1 - weightX) + value(highX, highY, highZ) * weightX;
          samples[x + stride * (y + stride * z)] = (lowerFront * (1 - weightY) + upperFront * weightY) * (1 - weightZ) + (lowerBack * (1 - weightY) + upperBack * weightY) * weightZ;
        }
      }
    }
  }
  const mesh = marchingCubes(dimensions, (x, y, z) => {
    const localX = Math.round((x - origin[0]) * cells / size);
    const localY = Math.round((y - origin[1]) * cells / size);
    const localZ = Math.round((z - origin[2]) * cells / size);
    return samples[localX + stride * (localY + stride * localZ)];
  }, [origin, origin.map((value) => value + extent)]);
  const { positions, indices } = weldVertices(mesh, origin);
  const rocks = [];
  if (!includeDecorations) return { positions, indices, rocks, plants: [] };
  const scatter = (spacing, create) => {
    const firstX = Math.floor(origin[0] / spacing);
    const lastX = Math.floor((origin[0] + size) / spacing);
    const firstZ = Math.floor(origin[2] / spacing);
    const lastZ = Math.floor((origin[2] + size) / spacing);
    for (let gridX = firstX; gridX <= lastX; gridX++) {
      for (let gridZ = firstZ; gridZ <= lastZ; gridZ++) {
        const rock = create(gridX, gridZ);
        if (!rock || rock.x < origin[0] || rock.x >= origin[0] + size || rock.z < origin[2] || rock.z >= origin[2] + size) continue;
        if (rock.ground < origin[1] || rock.ground >= origin[1] + size || field.sample(rock.x, rock.ground - 1, rock.z, rock.ground) <= 0) continue;
        const sampleRadius = Math.max(3, Math.min(rock.scaleX, rock.scaleZ) * 0.5);
        const slopeX = (surfaceHeight(rock.x + sampleRadius, rock.z) - surfaceHeight(rock.x - sampleRadius, rock.z)) / (2 * sampleRadius);
        const slopeZ = (surfaceHeight(rock.x, rock.z + sampleRadius) - surfaceHeight(rock.x, rock.z - sampleRadius)) / (2 * sampleRadius);
        if (Math.hypot(slopeX, slopeZ) > config.rockMaxSlope) continue;
        rocks.push(rock);
      }
    }
  };
  if (config.rocksEnabled) scatter(config.rockSpacing, rockAt);
  if (config.caveFormationsEnabled && biomes.cavesAt(origin[0] + size * 0.5, origin[2] + size * 0.5)) rocks.push(...caveFormations(positions, indices, origin, field));
  return { positions, indices, rocks, plants: vegetation ? vegetation.plants : [] };
}

function buildHorizon(center, size) {
  const radius = config.horizonChunkRadius;
  const divisions = 6;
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
      const index = x + z * (cells + 1);
      indices.push(index, index + cells + 1, index + 1, index + 1, index + cells + 1, index + cells + 2);
    }
  }
  const addArch = (arch) => {
    const horizontalMargin = arch.radiusX * (1 + 0.23 * Math.abs(config.archTwist)) + arch.thickness * config.archThicknessScale;
    const depthMargin = 16 * Math.abs(config.archTwist) + arch.thickness * config.archThicknessScale;
    if (!arch.enabled || biomes.geologyAt(arch.x, arch.z).wilds < 0.5 || arch.x < origin[0] - horizontalMargin || arch.x > origin[0] + cells * step + horizontalMargin || arch.z < origin[2] - depthMargin || arch.z > origin[2] + cells * step + depthMargin) return;
    const segments = 24;
    const sides = 5;
    for (let strand = 0; strand < strandCount; strand++) {
      const start = positions.length / 3;
      for (let segment = 0; segment <= segments; segment++) {
        const angle = segment / segments * Math.PI * 2;
        const point = strandAt(arch, angle, strand, config.archTwist, config.archThicknessScale);
        for (let side = 0; side <= sides; side++) {
          const section = side / sides * Math.PI * 2;
          const radial = point.thickness * Math.cos(section);
          positions.push(point.x - origin[0] + Math.cos(angle) * arch.radiusX / arch.radiusY * radial, point.y + Math.sin(angle) * radial, point.z - origin[2] + point.thickness * Math.sin(section));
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
  const firstSpireX = Math.floor((origin[0] - 160) / config.spireSpacing);
  const lastSpireX = Math.ceil((origin[0] + cells * step) / config.spireSpacing);
  const firstSpireZ = Math.floor((origin[2] + 140) / config.spireSpacing);
  const lastSpireZ = Math.ceil((origin[2] + cells * step + 300) / config.spireSpacing);
  for (let gridX = firstSpireX; gridX <= lastSpireX; gridX++) {
    for (let gridZ = firstSpireZ; gridZ <= lastSpireZ; gridZ++) {
      const knot = spireKnotAt(gridX, gridZ);
      if (!knot.enabled || biomes.geologyAt(knot.x, knot.z).wilds < 0.5 || knot.x < origin[0] - 90 || knot.x > origin[0] + cells * step + 90 || knot.z < origin[2] - 90 || knot.z > origin[2] + cells * step + 90) continue;
      const segments = 20;
      const sides = 5;
      for (let strand = 0; strand < strandCount; strand++) {
        const start = positions.length / 3;
        const end = knotStrandEnd(knot, strand);
        for (let segment = 0; segment <= segments; segment++) {
          const progress = segment / segments * end;
          const point = knotStrandAt(knot, progress, strand);
          const strandRadius = knotStrandRadius(knot, progress, strand);
          for (let side = 0; side <= sides; side++) {
            const angle = side / sides * Math.PI * 2;
            positions.push(point.x - origin[0] + Math.cos(angle) * strandRadius, point.y, point.z - origin[2] + Math.sin(angle) * strandRadius);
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
    }
  }
  const addBox = (box) => {
    const yaw = box.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const hx = box.sx * 0.5;
    const hy = box.sy * 0.5;
    const hz = box.sz * 0.5;
    const corners = [];
    for (const ix of [-1, 1]) {
      for (const iy of [-1, 1]) {
        for (const iz of [-1, 1]) {
          const lx = ix * hx;
          const lz = iz * hz;
          corners.push([
            box.x - origin[0] + lx * cy - lz * sy,
            box.y + iy * hy,
            box.z - origin[2] + lx * sy + lz * cy
          ]);
        }
      }
    }
    const start = positions.length / 3;
    corners.forEach((point) => {
      positions.push(point[0], point[1], point[2]);
      colors.push(1, 1, 1, 1);
    });
    const faces = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
    faces.forEach((index) => indices.push(start + index));
  };
  for (let biomeId = 1; biomeId <= 9; biomeId++) {
    const spacing = biomeFeatures.SPACING[biomeId];
    const firstX = Math.floor((origin[0] - spacing) / spacing);
    const lastX = Math.ceil((origin[0] + cells * step + spacing) / spacing);
    const firstZ = Math.floor((origin[2] - spacing) / spacing);
    const lastZ = Math.ceil((origin[2] + cells * step + spacing) / spacing);
    for (let gx = firstX; gx <= lastX; gx++) {
      for (let gz = firstZ; gz <= lastZ; gz++) {
        const feature = biomeFeatures.featureAt(biomeId, gx, gz, config.seed, surfaceHeight);
        if (!feature || biomes.dominantAt(feature.x, feature.z) !== biomeId) continue;
        if (feature.x < origin[0] - 80 || feature.x > origin[0] + cells * step + 80 || feature.z < origin[2] - 80 || feature.z > origin[2] + cells * step + 80) continue;
        biomeFeatures.horizonBoxes(feature).forEach(addBox);
      }
    }
  }
  return { origin, positions: new Float32Array(positions), colors: new Float32Array(colors), indices: new Uint32Array(indices) };
}

module.exports = { buildChunk, buildHorizon };