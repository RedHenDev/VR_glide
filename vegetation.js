(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CAPS = { tree: 520, vine: 280 };
  const TREE_VARIANTS = 6;

  // Olive, sage and warm bark sampled to sit with the moss and stone terrain.
  const PALETTE = {
    '.': null,
    '0': [36, 44, 32],
    '1': [46, 60, 38],
    '2': [64, 80, 48],
    '3': [82, 98, 58],
    '4': [104, 116, 70],
    '5': [126, 132, 84],
    '6': [148, 150, 96],
    b: [62, 42, 28],
    c: [86, 60, 38],
    d: [112, 80, 50],
    e: [142, 106, 68],
    f: [168, 128, 84],
    g: [188, 152, 108],
    h: [216, 186, 142],
    k: [38, 26, 18],
    m: [70, 78, 52]
  };

  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function rng(seed) {
    let state = seed | 0;
    return function () {
      state = state + 0x6D2B79F5 | 0;
      let t = Math.imul(state ^ state >>> 15, 1 | state);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function paintSprite(data, width, rows) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < width; x++) {
        const color = PALETTE[row[x]] || null;
        if (!color) continue;
        const i = (x + y * width) * 4;
        const fleck = hash(x * 1.7, y * 1.3);
        const lift = fleck > 0.82 ? 10 : fleck < 0.18 ? -8 : 0;
        data[i] = Math.max(0, Math.min(255, color[0] + lift));
        data[i + 1] = Math.max(0, Math.min(255, color[1] + lift));
        data[i + 2] = Math.max(0, Math.min(255, color[2] + lift * 0.6));
        data[i + 3] = 255;
      }
    }
  }

  function canvasTexture(THREE, canvas) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function pixelTexture(THREE, rows) {
    const width = rows[0].length;
    const height = rows.length;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const image = ctx.createImageData(width, height);
    paintSprite(image.data, width, rows);
    ctx.putImageData(image, 0, 0);
    return canvasTexture(THREE, canvas);
  }

  const VINE = [
    '......mmmm......',
    '.....m3223m.....',
    '.....m2112m.....',
    '......m22m......',
    '......m11m......',
    '.....2m11m2.....',
    '....23m11m32....',
    '....22m11m22....',
    '.....2m11m2.....',
    '......m11m......',
    '......m11m......',
    '.....m2112m.....',
    '....m322223m....',
    '....m211112m....',
    '.....m2112m.....',
    '......m11m......',
    '......m11m......',
    '.....2m11m......',
    '....23m11m2.....',
    '....22m11m32....',
    '.....2m11m22....',
    '......m11m2.....',
    '......m11m......',
    '......m11m......',
    '.....m2112m.....',
    '....m322223m....',
    '....m211112m....',
    '.....m2112m.....',
    '......m11m......',
    '......m11m......',
    '......m11m2.....',
    '.....2m11m32....',
    '....23m11m22....',
    '....22m11m2.....',
    '.....2m11m......',
    '......m11m......',
    '......m11m......',
    '.....m2112m.....',
    '....m322223m....',
    '.....m2112m.....',
    '......m11m......',
    '......m11m......',
    '......m11m......',
    '.....2m11m......',
    '....23m11m2.....',
    '.....2m11m2.....',
    '......m11m......',
    '......m11m......',
    '......m11m......',
    '.....m2112m.....',
    '......m11m......',
    '......m11m......',
    '......m11m......',
    '......m01m......',
    '......m00m......',
    '.......mm.......',
    '.......mm.......',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................'
  ];

  function setPixel(data, width, x, y, color, alpha) {
    if (x < 0 || y < 0 || x >= width) return;
    const i = (x + y * width) * 4;
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
    data[i + 3] = alpha;
  }

  function leafTone(rand, y, size) {
    const lift = y < size * 0.38 ? 1 : y > size * 0.72 ? -1 : 0;
    const pick = rand();
    if (pick > 0.82) return lift > 0 ? PALETTE['6'] : PALETTE['5'];
    if (pick > 0.55) return lift >= 0 ? PALETTE['4'] : PALETTE['3'];
    if (pick > 0.28) return PALETTE['2'];
    return lift < 0 ? PALETTE['0'] : PALETTE['1'];
  }

  function paintLeafCluster(data, atlas, ox, oy, size, seed) {
    const rand = rng(seed);
    const cx = size * 0.5;
    const cy = size * 0.52;
    const rx = size * (0.38 + rand() * 0.08);
    const ry = size * (0.34 + rand() * 0.08);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const wobble = (hash(x + seed, y - seed) - 0.5) * 0.28;
        if (nx * nx + ny * ny > 1 + wobble) continue;
        if (hash(x * 2.1 + seed, y * 1.7) < 0.08) continue;
        setPixel(data, atlas, ox + x, oy + y, leafTone(rand, y, size), 255);
      }
    }
    const holes = 4 + Math.floor(rand() * 3);
    for (let h = 0; h < holes; h++) {
      const hx = 5 + Math.floor(rand() * (size - 10));
      const hy = 5 + Math.floor(rand() * (size - 10));
      const hr = 2 + Math.floor(rand() * 2);
      for (let y = -hr; y <= hr; y++) {
        for (let x = -hr; x <= hr; x++) {
          if (x * x + y * y > hr * hr + 0.2) continue;
          setPixel(data, atlas, ox + hx + x, oy + hy + y, [0, 0, 0], 0);
        }
      }
    }
  }

  function paintBranch(data, atlas, ox, oy, size, seed) {
    const rand = rng(seed);
    const lean = (rand() - 0.5) * 0.35;
    for (let y = 1; y < size - 1; y++) {
      const t = y / (size - 1);
      const cx = size * 0.5 + lean * (y - size * 0.5);
      const half = 2.2 + (1 - t) * 2.4;
      for (let x = 0; x < size; x++) {
        const dx = Math.abs(x + 0.5 - cx);
        if (dx > half) continue;
        const grain = hash(x + seed, y * 0.7);
        let color = dx < half * 0.35 ? PALETTE.e : grain > 0.7 ? PALETTE.f : grain < 0.25 ? PALETTE.b : PALETTE.d;
        if (hash(x * 3.1, y + seed) > 0.93) color = PALETTE.k;
        setPixel(data, atlas, ox + x, oy + y, color, 255);
      }
      if (y > size * 0.18 && y < size * 0.82 && rand() > 0.62) {
        const side = rand() > 0.5 ? 1 : -1;
        const lx = Math.round(cx + side * (half + 1 + rand() * 3));
        const ly = y + Math.floor((rand() - 0.5) * 2);
        setPixel(data, atlas, ox + lx, oy + ly, leafTone(rand, ly, size), 255);
        setPixel(data, atlas, ox + lx + side, oy + ly, PALETTE['3'], 255);
      }
    }
  }

  function canopyAtlas(THREE) {
    const cell = 32;
    const cols = 4;
    const rows = 2;
    const canvas = document.createElement('canvas');
    canvas.width = cell * cols;
    canvas.height = cell * rows;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const image = ctx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < 4; i++) paintLeafCluster(image.data, canvas.width, i * cell, 0, cell, 40 + i * 17);
    for (let i = 0; i < 4; i++) paintBranch(image.data, canvas.width, i * cell, cell, cell, 90 + i * 13);
    ctx.putImageData(image, 0, 0);
    return { texture: canvasTexture(THREE, canvas), cell, cols, rows };
  }

  function atlasUv(atlas, index) {
    const col = index % atlas.cols;
    const row = Math.floor(index / atlas.cols);
    const u0 = col / atlas.cols;
    const v0 = 1 - (row + 1) / atlas.rows;
    const u1 = (col + 1) / atlas.cols;
    const v1 = 1 - row / atlas.rows;
    return [u0, v0, u1, v1];
  }

  function mixBark(a, b, t) {
    const u = Math.max(0, Math.min(1, t));
    return [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u,
      a[2] + (b[2] - a[2]) * u
    ];
  }

  function barkPixel(px, py, pz, knots, seed) {
    const wander = Math.sin(py * 0.42 + seed * 0.01) * 1.15 + Math.sin(py * 0.17 - px * 0.55) * 0.7;
    const grain = 0.5 + 0.5 * Math.sin((px + pz) * 2.4 + wander + Math.sin(py * 0.9 + pz) * 0.45);
    let color = mixBark(PALETTE.c, PALETTE.e, grain);
    if (grain > 0.62) color = mixBark(color, PALETTE.g, (grain - 0.62) / 0.38);
    if (grain > 0.86) color = mixBark(color, PALETTE.h, (grain - 0.86) / 0.14);
    if (grain < 0.3) color = mixBark(PALETTE.b, color, grain / 0.3);
    for (const knot of knots) {
      const dx = px - knot.x;
      const dy = (py - knot.y) * 0.78;
      const dz = pz - knot.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 2.2) continue;
      const whorl = 0.5 + 0.5 * Math.sin(d * 8.2 - Math.atan2(dz, dx) * 1.6 + knot.y);
      const fade = 1 - d / 2.2;
      if (d < 0.42) color = mixBark(color, PALETTE.k, 0.9);
      else color = mixBark(color, whorl > 0.52 ? PALETTE.h : PALETTE.d, 0.72 * fade);
    }
    return color;
  }

  function facePoint(corners, u, v) {
    const bottom = [
      corners[0][0] + (corners[1][0] - corners[0][0]) * u,
      corners[0][1] + (corners[1][1] - corners[0][1]) * u,
      corners[0][2] + (corners[1][2] - corners[0][2]) * u
    ];
    const top = [
      corners[3][0] + (corners[2][0] - corners[3][0]) * u,
      corners[3][1] + (corners[2][1] - corners[3][1]) * u,
      corners[3][2] + (corners[2][2] - corners[3][2]) * u
    ];
    return [
      bottom[0] + (top[0] - bottom[0]) * v,
      bottom[1] + (top[1] - bottom[1]) * v,
      bottom[2] + (top[2] - bottom[2]) * v
    ];
  }

  function occupy(voxels, x, y, z) {
    voxels.add(x + ',' + y + ',' + z);
  }

  function filled(voxels, x, y, z) {
    return voxels.has(x + ',' + y + ',' + z);
  }

  function growTrunk(seed) {
    const rand = rng(seed);
    const voxels = new Set();
    const height = 22 + Math.floor(rand() * 5);
    const base = 3.3 + rand() * 0.7;
    const leanX = (rand() - 0.5) * 0.18;
    const leanZ = (rand() - 0.5) * 0.18;
    for (let y = 0; y <= height; y++) {
      const t = y / height;
      const radius = Math.max(1.6, base * (1 - t * 0.38) + (y < 4 ? 0.9 : 0));
      const cx = leanX * y;
      const cz = leanZ * y;
      const reach = Math.ceil(radius);
      for (let z = -reach; z <= reach; z++) {
        for (let x = -reach; x <= reach; x++) {
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz <= radius * radius + 0.15) occupy(voxels, x, y, z);
        }
      }
    }
    const roots = 5 + Math.floor(rand() * 3);
    for (let i = 0; i < roots; i++) {
      const angle = (i / roots) * Math.PI * 2 + rand() * 0.4;
      const length = 4 + Math.floor(rand() * 3);
      for (let step = 1; step <= length; step++) {
        const x = Math.round(Math.cos(angle) * step);
        const z = Math.round(Math.sin(angle) * step);
        const y = step < 2 ? 0 : -Math.floor((step - 1) * 0.35);
        occupy(voxels, x, y, z);
        occupy(voxels, x, y + 1, z);
        if (step < 3) occupy(voxels, x + (Math.abs(x) > Math.abs(z) ? 0 : 1), y, z);
      }
    }
    const knots = [];
    const knotCount = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < knotCount; i++) {
      const angle = (i / knotCount) * Math.PI * 2 + rand() * 0.8;
      const y = 5 + Math.floor(rand() * (height - 10));
      const radius = 2.2 + rand() * 0.8;
      knots.push({
        x: Math.round(Math.cos(angle) * radius),
        y,
        z: Math.round(Math.sin(angle) * radius)
      });
    }
    return { voxels, height, knots, seed };
  }

  function trunkGeometry(THREE, seed) {
    const grown = growTrunk(seed);
    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];
    const faces = [
      { n: [1, 0, 0], d: [1, 0, 0], c: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
      { n: [-1, 0, 0], d: [-1, 0, 0], c: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]] },
      { n: [0, 1, 0], d: [0, 1, 0], c: [[0, 1, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1]] },
      { n: [0, -1, 0], d: [0, -1, 0], c: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
      { n: [0, 0, 1], d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
      { n: [0, 0, -1], d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }
    ];
    const voxel = 0.03;
    const pixels = 6;
    for (const key of grown.voxels) {
      const [x, y, z] = key.split(',').map(Number);
      for (const face of faces) {
        if (filled(grown.voxels, x + face.d[0], y + face.d[1], z + face.d[2])) continue;
        const shade = face.n[1] < 0 ? 0.74 : face.n[1] > 0 ? 1.06 : 0.94;
        for (let iv = 0; iv < pixels; iv++) {
          for (let iu = 0; iu < pixels; iu++) {
            const u0 = iu / pixels;
            const v0 = iv / pixels;
            const u1 = (iu + 1) / pixels;
            const v1 = (iv + 1) / pixels;
            const corners = [
              facePoint(face.c, u0, v0),
              facePoint(face.c, u1, v0),
              facePoint(face.c, u1, v1),
              facePoint(face.c, u0, v1)
            ];
            const mid = facePoint(face.c, (u0 + u1) * 0.5, (v0 + v1) * 0.5);
            const color = barkPixel(x + mid[0], y + mid[1], z + mid[2], grown.knots, grown.seed);
            const base = positions.length / 3;
            for (const corner of corners) {
              positions.push((x + corner[0] - 0.5) * voxel, (y + corner[1]) * voxel, (z + corner[2] - 0.5) * voxel);
              normals.push(face.n[0], face.n[1], face.n[2]);
              colors.push(
                Math.min(1, color[0] / 255 * shade),
                Math.min(1, color[1] / 255 * shade),
                Math.min(1, color[2] / 255 * shade)
              );
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.userData.trunkTop = (grown.height + 1) * voxel;
    return geometry;
  }

  function addCard(buffers, cx, cy, cz, width, height, yaw, pitch, uv) {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const uvs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    const base = buffers.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const lx = corners[i][0];
      const ly = corners[i][1];
      const py = ly * cp;
      const pz = ly * sp;
      buffers.positions.push(cx + lx * cyaw + pz * syaw, cy + py, cz - lx * syaw + pz * cyaw);
      buffers.uvs.push(uvs[i][0], uvs[i][1]);
    }
    buffers.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function addCluster(buffers, atlas, rand, x, y, z, size, index) {
    const cardYaw = rand() * Math.PI;
    const uv = atlasUv(atlas, index % 4);
    addCard(buffers, x, y, z, size, size * 0.9, cardYaw, 0.05, uv);
    addCard(buffers, x, y, z, size * 0.88, size, cardYaw + Math.PI * 0.5, -0.04, uv);
  }

  function canopyGeometry(THREE, atlas, seed, trunkTop) {
    const rand = rng(seed + 19);
    const buffers = { positions: [], uvs: [], indices: [] };
    const branches = 7 + Math.floor(rand() * 3);
    const crownY = Math.min(0.78, trunkTop - 0.02);
    for (let i = 0; i < branches; i++) {
      const yaw = (i / branches) * Math.PI * 2 + rand() * 0.35;
      const rise = 0.16 + rand() * 0.18;
      const length = 0.34 + rand() * 0.12;
      const startY = crownY - 0.04 + rand() * 0.04;
      const dirX = Math.cos(yaw);
      const dirZ = Math.sin(yaw);
      const mid = length * 0.5;
      addCard(
        buffers,
        dirX * mid,
        startY + rise * mid,
        dirZ * mid,
        0.11 + rand() * 0.03,
        length,
        Math.PI * 0.5 - yaw,
        Math.PI * 0.5 - rise,
        atlasUv(atlas, 4 + (i % 4))
      );
      for (let step = 1; step <= 3; step++) {
        const t = step / 3;
        const size = 0.22 + rand() * 0.08 + t * 0.04;
        addCluster(
          buffers,
          atlas,
          rand,
          dirX * length * t,
          Math.min(0.95, startY + rise * length * t + 0.04),
          dirZ * length * t,
          size,
          i + step
        );
      }
    }
    for (let i = 0; i < 6; i++) {
      const yaw = (i / 6) * Math.PI * 2 + rand() * 0.4;
      const radius = 0.08 + rand() * 0.12;
      addCluster(buffers, atlas, rand, Math.cos(yaw) * radius, 0.86 + rand() * 0.08, Math.sin(yaw) * radius, 0.26 + rand() * 0.08, i);
    }
    addCluster(buffers, atlas, rand, 0, Math.min(0.98, crownY + 0.2), 0, 0.3, 2);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2));
    geometry.setIndex(buffers.indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function hangingPlane(THREE) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.translate(0, -0.5, 0);
    return geometry;
  }

  function foliageMaterial(THREE, map, sway) {
    const material = new THREE.MeshLambertMaterial({
      map,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      depthWrite: true
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat sway = sin(time * ' + sway.speed + ' + instanceMatrix[3][0] * 0.07 + instanceMatrix[3][2] * 0.05) * ' + sway.amount + ' * max(transformed.y, 0.0);\ntransformed.x += sway;'
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'
      );
      material.userData.shader = shader;
    };
    return material;
  }

  function createLayer(THREE, scene, geometry, material, cap) {
    const mesh = new THREE.InstancedMesh(geometry, material, cap);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }

  function createVegetation(THREE, scene) {
    const atlas = canopyAtlas(THREE);
    const vineMap = pixelTexture(THREE, VINE);
    const canopyMat = foliageMaterial(THREE, atlas.texture, { speed: 0.72, amount: 0.03 });
    const vineMat = foliageMaterial(THREE, vineMap, { speed: 0.64, amount: 0.07 });
    const trunkMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const trees = [];
    for (let i = 0; i < TREE_VARIANTS; i++) {
      const seed = 1200 + i * 97;
      const trunk = trunkGeometry(THREE, seed);
      trees.push({
        trunk: createLayer(THREE, scene, trunk, trunkMat, CAPS.tree),
        canopy: createLayer(THREE, scene, canopyGeometry(THREE, atlas, seed, trunk.userData.trunkTop), canopyMat, CAPS.tree)
      });
    }
    const vine = createLayer(THREE, scene, hangingPlane(THREE), vineMat, CAPS.vine);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    function place(mesh, count, plant, color) {
      dummy.position.set(plant.x, plant.y, plant.z);
      dummy.rotation.set(0, plant.rotation, 0);
      dummy.scale.set(plant.width, plant.height, plant.width);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      mesh.setColorAt(count, color);
    }

    function setPlants(plants) {
      const treeCounts = trees.map(() => 0);
      let vineCount = 0;
      for (const plant of plants) {
        const shade = 0.86 + plant.shade * 0.2;
        if (plant.kind === 'vine') {
          if (vineCount >= CAPS.vine) continue;
          place(vine, vineCount, plant, tint.setRGB(shade * 0.96, shade, shade * 0.92));
          vineCount++;
          continue;
        }
        if (plant.kind !== 'tree') continue;
        const variant = ((plant.variant == null ? Math.floor(hash(plant.x, plant.z) * TREE_VARIANTS) : plant.variant) % TREE_VARIANTS + TREE_VARIANTS) % TREE_VARIANTS;
        const count = treeCounts[variant];
        if (count >= CAPS.tree) continue;
        place(trees[variant].trunk, count, plant, tint.setRGB(0.9 + plant.shade * 0.1, 0.84 + plant.shade * 0.1, 0.72 + plant.shade * 0.1));
        place(trees[variant].canopy, count, plant, tint.setRGB(shade * 0.96, shade, shade * 0.92));
        treeCounts[variant]++;
      }
      for (let i = 0; i < trees.length; i++) {
        for (const mesh of [trees[i].trunk, trees[i].canopy]) {
          mesh.count = treeCounts[i];
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
      }
      vine.count = vineCount;
      vine.instanceMatrix.needsUpdate = true;
      if (vine.instanceColor) vine.instanceColor.needsUpdate = true;
    }

    function update(time) {
      const seconds = time * 0.001;
      for (const material of [canopyMat, vineMat]) {
        if (material.userData.shader) material.userData.shader.uniforms.time.value = seconds;
      }
    }

    function dispose() {
      for (const tree of trees) {
        for (const mesh of [tree.trunk, tree.canopy]) {
          scene.remove(mesh);
          mesh.geometry.dispose();
        }
      }
      scene.remove(vine);
      vine.geometry.dispose();
      vine.material.map.dispose();
      vine.material.dispose();
      canopyMat.map.dispose();
      canopyMat.dispose();
      trunkMat.dispose();
    }

    return { setPlants, update, dispose };
  }

  return { createVegetation, CAPS, TREE_VARIANTS };
});
