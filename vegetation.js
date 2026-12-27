(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CAPS = { shrub: 1800, tree: 520, vine: 280 };

  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function pixelTexture(THREE, width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const image = ctx.createImageData(width, height);
    paint(image.data, width, height);
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function createShrubTexture(THREE) {
    return pixelTexture(THREE, 32, 32, (data, width, height) => {
      const greens = [[27, 67, 50], [45, 106, 79], [64, 145, 108], [82, 183, 136], [116, 198, 157]];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const nx = x / width, ny = y / height;
          const canopy = hash(nx * 7, ny * 6);
          const leaf = hash(nx * 15 + 2, ny * 13);
          const inBush = ny > 0.18 && ny < 0.92 && Math.abs(nx - 0.5) < 0.42 - ny * 0.08;
          if (!inBush || canopy < 0.28 || leaf < 0.22) continue;
          const [r, g, b] = greens[Math.floor(hash(x * 0.4, y * 0.4) * greens.length)];
          const i = (x + y * width) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = 255;
        }
      }
    });
  }

  function createTreeTexture(THREE) {
    return pixelTexture(THREE, 32, 48, (data, width, height) => {
      const greens = [[18, 52, 36], [34, 92, 58], [52, 128, 74], [86, 168, 98], [124, 186, 112]];
      const bark = [[74, 48, 28], [96, 64, 36], [58, 38, 22]];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const nx = x / width, ny = 1 - y / height;
          const i = (x + y * width) * 4;
          const trunk = Math.abs(nx - 0.5) < 0.08 && ny < 0.42;
          const canopy = ny > 0.28 && Math.abs(nx - 0.5) < 0.18 + (ny - 0.28) * 0.7 && hash(nx * 9, ny * 8) > 0.22;
          if (trunk) {
            const [r, g, b] = bark[Math.floor(hash(x, y) * bark.length)];
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
          } else if (canopy) {
            const [r, g, b] = greens[Math.floor(hash(x * 0.5, y * 0.5) * greens.length)];
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
          }
        }
      }
    });
  }

  function createVineTexture(THREE) {
    return pixelTexture(THREE, 16, 64, (data, width, height) => {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const mid = width * 0.5;
          const wobble = Math.sin(y * 0.35) * 1.6;
          const dist = Math.abs(x - mid - wobble);
          const leaf = dist > 1.4 && dist < 3.4 && hash(x, y) > 0.45 && y % 5 < 3;
          if (dist > 1.6 && !leaf) continue;
          const i = (x + y * width) * 4;
          data[i] = leaf ? 52 : 38;
          data[i + 1] = leaf ? 118 : 86 + (y % 7);
          data[i + 2] = leaf ? 64 : 48;
          data[i + 3] = 255;
        }
      }
    });
  }

  function crossedPlanes(THREE) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array([
      -0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0,
      0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5
    ]);
    const uvs = new Float32Array([
      0, 0, 1, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1, 0, 1
    ]);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    geometry.computeVertexNormals();
    return geometry;
  }

  function hangingPlane(THREE) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.translate(0, -0.5, 0);
    return geometry;
  }

  function foliageMaterial(THREE, map, sway) {
    const material = new THREE.MeshBasicMaterial({
      map,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      depthWrite: true
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat sway = sin(time * ' + sway.speed + ' + instanceMatrix[3][0] * 0.07 + instanceMatrix[3][2] * 0.05) * ' + sway.amount + ' * max(transformed.y, 0.0);\ntransformed.x += sway;'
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
    const shrubMap = createShrubTexture(THREE);
    const treeMap = createTreeTexture(THREE);
    const vineMap = createVineTexture(THREE);
    const shrubMat = foliageMaterial(THREE, shrubMap, { speed: 1.15, amount: 0.05 });
    const treeMat = foliageMaterial(THREE, treeMap, { speed: 0.85, amount: 0.035 });
    const vineMat = foliageMaterial(THREE, vineMap, { speed: 0.7, amount: 0.08 });
    const layers = {
      shrub: createLayer(THREE, scene, crossedPlanes(THREE), shrubMat, CAPS.shrub),
      tree: createLayer(THREE, scene, crossedPlanes(THREE), treeMat, CAPS.tree),
      vine: createLayer(THREE, scene, hangingPlane(THREE), vineMat, CAPS.vine)
    };
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    function setPlants(plants) {
      const counts = { shrub: 0, tree: 0, vine: 0 };
      for (const plant of plants) {
        const mesh = layers[plant.kind];
        if (!mesh) continue;
        const count = counts[plant.kind];
        if (count >= CAPS[plant.kind]) continue;
        dummy.position.set(plant.x, plant.y, plant.z);
        dummy.rotation.set(0, plant.rotation, 0);
        dummy.scale.set(plant.width, plant.height, plant.width);
        dummy.updateMatrix();
        mesh.setMatrixAt(count, dummy.matrix);
        const shade = 0.78 + plant.shade * 0.34;
        if (plant.kind === 'vine') tint.setRGB(0.55 * shade, 0.85 * shade, 0.58 * shade);
        else if (plant.kind === 'tree') tint.setRGB(0.72 * shade, 0.95 * shade, 0.62 * shade);
        else tint.setRGB(0.7 * shade, shade, 0.68 * shade);
        mesh.setColorAt(count, tint);
        counts[plant.kind]++;
      }
      for (const kind of Object.keys(layers)) {
        const mesh = layers[kind];
        mesh.count = counts[kind];
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    function update(time) {
      const seconds = time * 0.001;
      for (const material of [shrubMat, treeMat, vineMat]) {
        if (material.userData.shader) material.userData.shader.uniforms.time.value = seconds;
      }
    }

    function dispose() {
      for (const mesh of Object.values(layers)) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
    }

    return { setPlants, update, dispose };
  }

  return { createVegetation, CAPS };
});
