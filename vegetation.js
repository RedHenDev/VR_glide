(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
  }
  function fbm(x, y) {
    return noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.2;
  }

  function createFoliageTexture(THREE, kind) {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const image = ctx.createImageData(size, size);
    const greens = kind === 'mangrove'
      ? [[27, 67, 50], [45, 106, 79], [64, 145, 108], [149, 213, 178]]
      : [[8, 28, 21], [27, 67, 50], [45, 106, 79], [82, 183, 136], [116, 198, 157]];
    const seed = kind === 'mangrove' ? 3.7 : 1.2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = x / size, ny = y / size;
        const canopy = fbm(nx * 6 + seed, ny * 5 + seed);
        const vine = Math.abs(Math.sin(nx * 18 + fbm(nx * 3, ny * 2) * 4));
        const leaf = fbm(nx * 14 + seed * 2, ny * 12);
        let density = 0;
        if (ny < 0.65 && canopy > 0.42 && leaf > 0.38) density = canopy;
        if (vine > 0.82 && ny > 0.25) density = Math.max(density, 0.7);
        if (kind === 'mangrove' && ny > 0.72 && Math.abs(nx - 0.5) < 0.18 && hash(x, y) > 0.4) density = 0.5;
        if (density <= 0) continue;
        const gi = Math.floor(hash(x * 0.3, y * 0.3) * greens.length);
        const [r, g, b] = greens[gi];
        const i = (x + y * size) * 4;
        image.data[i] = r;
        image.data[i + 1] = g;
        image.data[i + 2] = b;
        image.data[i + 3] = Math.round(density * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function createVegetation(THREE, scene, sampleHeight) {
    const COUNT = 800;
    const geometry = new THREE.PlaneGeometry(1, 1.6);
    const mangroveMap = createFoliageTexture(THREE, 'mangrove');
    const jungleMap = createFoliageTexture(THREE, 'jungle');

    const material = new THREE.MeshBasicMaterial({
      map: jungleMap,
      transparent: true,
      alphaTest: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.vertexShader = 'uniform float time;\nvarying float vKind;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = instanceMatrix[3][3] > 0.5 ? 1.0 : 0.0;\nfloat sway = sin(time * 1.2 + position.x * 0.4) * 0.06 * position.y;\ntransformed.x += sway;');
      material.userData.shader = shader;
    };

    const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);

    const dummy = new THREE.Object3D();
    const kinds = new Float32Array(COUNT);
    let placed = 0;

    function placeCluster(originX, originZ, kind, radius, density) {
      for (let i = 0; i < density && placed < COUNT; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * radius;
        const x = originX + Math.cos(angle) * dist;
        const z = originZ + Math.sin(angle) * dist;
        const y = sampleHeight(x, z);
        dummy.position.set(x, y + 0.8, z);
        dummy.scale.set(2.2 + Math.random() * 2.4, 3.2 + Math.random() * 2.8, 1);
        dummy.rotation.y = Math.random() * Math.PI;
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        kinds[placed] = kind === 'mangrove' ? 0 : 1;
        placed++;
      }
    }

    // Seed a few dense patches
    placeCluster(40, 80, 'jungle', 28, 180);
    placeCluster(-30, 140, 'mangrove', 22, 160);
    placeCluster(90, 40, 'jungle', 24, 140);
    placeCluster(10, 180, 'mangrove', 18, 120);
    placeCluster(-60, 60, 'jungle', 20, 100);
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;

    // Swap texture per-instance via a second mesh for mangrove, or tint in shader
    // For simplicity, create a second instanced mesh for mangrove
    const mangroveMat = material.clone();
    mangroveMat.map = mangroveMap;
    mangroveMat.onBeforeCompile = material.onBeforeCompile;
    const mangroveMesh = new THREE.InstancedMesh(geometry, mangroveMat, 400);
    mangroveMesh.frustumCulled = false;
    let mPlaced = 0;
    function placeMangrove(originX, originZ, radius, density) {
      for (let i = 0; i < density && mPlaced < 400; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * radius;
        const x = originX + Math.cos(angle) * dist;
        const z = originZ + Math.sin(angle) * dist;
        const y = sampleHeight(x, z);
        dummy.position.set(x, y + 0.6, z);
        dummy.scale.set(1.8 + Math.random() * 1.6, 2.4 + Math.random() * 2.0, 1);
        dummy.rotation.y = Math.random() * Math.PI;
        dummy.updateMatrix();
        mangroveMesh.setMatrixAt(mPlaced, dummy.matrix);
        mPlaced++;
      }
    }
    placeMangrove(-30, 140, 22, 160);
    placeMangrove(10, 180, 18, 120);
    mangroveMesh.count = mPlaced;
    mangroveMesh.instanceMatrix.needsUpdate = true;
    scene.add(mangroveMesh);

    // Long vines hanging from arches — dedicated clear texture
    function createVineTexture(THREE) {
      const size = 16;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size * 4;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const image = ctx.createImageData(size, size * 4);
      for (let y = 0; y < size * 4; y++) {
        for (let x = 0; x < size; x++) {
          const mid = size * 0.5;
          const wobble = Math.sin(y * 0.4) * 1.5;
          const dist = Math.abs(x - mid - wobble);
          if (dist > 2.2) continue;
          const i = (x + y * size) * 4;
          image.data[i] = 45;
          image.data[i + 1] = 90 + (y % 8);
          image.data[i + 2] = 55;
          image.data[i + 3] = 230;
        }
      }
      ctx.putImageData(image, 0, 0);
      const texture = new THREE.CanvasTexture(canvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.needsUpdate = true;
      return texture;
    }
    const vineGeometry = new THREE.PlaneGeometry(1, 6);
    const vineTexture = createVineTexture(THREE);
    const vineMat = new THREE.MeshBasicMaterial({
      map: vineTexture,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    vineMat.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.vertexShader = 'uniform float time;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sway = sin(time * 0.7 + position.x * 1.5) * 0.15 * (position.y + 3.0);\ntransformed.x += sway;');
      vineMat.userData.shader = shader;
    };
    const vineMesh = new THREE.InstancedMesh(vineGeometry, vineMat, 40);
    vineMesh.frustumCulled = false;
    let vPlaced = 0;
    function hangVines(archX, archY, archZ) {
      for (let i = 0; i < 5 && vPlaced < 40; i++) {
        dummy.position.set(archX + (i - 2) * 2.4, archY - 3, archZ);
        dummy.scale.set(1.2, 2.2 + (i % 2) * 0.6, 1);
        dummy.rotation.y = i * 0.6;
        dummy.updateMatrix();
        vineMesh.setMatrixAt(vPlaced, dummy.matrix);
        vPlaced++;
      }
    }
    // Place near the starting area so they are easy to find
    const startY = sampleHeight(0, 120);
    hangVines(12, startY + 18, 110);
    hangVines(-18, startY + 16, 135);
    hangVines(30, startY + 20, 95);
    vineMesh.count = vPlaced;
    vineMesh.instanceMatrix.needsUpdate = true;
    scene.add(vineMesh);

    return {
      update(time) {
        if (material.userData.shader) material.userData.shader.uniforms.time.value = time * 0.001;
        if (mangroveMat.userData.shader) mangroveMat.userData.shader.uniforms.time.value = time * 0.001;
        if (vineMat.userData.shader) vineMat.userData.shader.uniforms.time.value = time * 0.001;
      }
    };
  }

  return { createVegetation };
});
