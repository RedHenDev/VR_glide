(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function createFoliageTexture(THREE, kind) {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    const greens = kind === 'mangrove'
      ? ['#1a4a3a', '#2d6a4f', '#40916c', '#1b4332']
      : ['#1b4332', '#2d6a4f', '#52b788', '#081c15'];
    for (let i = 0; i < 18; i++) {
      const x = 8 + Math.random() * 48;
      const y = 6 + Math.random() * 40;
      const r = 4 + Math.random() * 10;
      ctx.fillStyle = greens[i % greens.length];
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 1.4, Math.random() * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Trunk / prop roots for mangrove
    if (kind === 'mangrove') {
      ctx.strokeStyle = '#3d2914';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, 60);
      ctx.lineTo(28, 40);
      ctx.moveTo(32, 60);
      ctx.lineTo(36, 42);
      ctx.moveTo(32, 58);
      ctx.lineTo(24, 48);
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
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
      alphaTest: 0.35,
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
