(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function createFoliageTexture(THREE, kind) {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    const px = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); };
    const leaf = (x, y, c) => {
      px(x, y, c); px(x + 1, y, c); px(x - 1, y, c);
      px(x, y - 1, c); px(x, y + 1, c);
      px(x + 1, y - 1, c);
    };
    const vine = (x, y, len, c) => {
      for (let i = 0; i < len; i++) px(x + ((i * 3) % 5) - 2, y + i, c);
    };
    const greens = kind === 'mangrove'
      ? ['#1b4332', '#2d6a4f', '#40916c', '#95d5b2', '#1a3a2a']
      : ['#081c15', '#1b4332', '#2d6a4f', '#52b788', '#74c69d'];
    // Canopy of pixel leaves
    for (let i = 0; i < 28; i++) {
      const x = 6 + Math.random() * 36;
      const y = 4 + Math.random() * 28;
      leaf(x, y, greens[i % greens.length]);
    }
    // Hanging vines
    for (let i = 0; i < 6; i++) {
      vine(8 + i * 6, 18 + (i % 3) * 4, 10 + (i % 4) * 3, greens[i % 3]);
    }
    if (kind === 'mangrove') {
      // Prop roots
      ctx.fillStyle = '#5c4033';
      for (let i = 0; i < 5; i++) {
        const x = 18 + i * 3;
        ctx.fillRect(x, 36, 1, 10);
        ctx.fillRect(x - 2, 42, 1, 6);
        ctx.fillRect(x + 2, 40, 1, 8);
      }
    } else {
      // Extra dense leaf clusters for jungle
      for (let i = 0; i < 12; i++) leaf(10 + Math.random() * 28, 8 + Math.random() * 20, greens[(i + 2) % greens.length]);
    }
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

    return {
      update(time) {
        if (material.userData.shader) material.userData.shader.uniforms.time.value = time * 0.001;
        if (mangroveMat.userData.shader) mangroveMat.userData.shader.uniforms.time.value = time * 0.001;
      }
    };
  }

  return { createVegetation };
});
