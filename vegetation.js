(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVegetation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CAPS = { shrub: 1800, tree: 520, vine: 280 };

  // Olive, sage and warm bark sampled to sit with the moss and stone terrain.
  const PALETTE = {
    '.': null,
    '0': [36, 44, 32],
    '1': [46, 60, 38],
    '2': [64, 80, 48],
    '3': [82, 98, 58],
    '4': [104, 116, 70],
    '5': [126, 132, 84],
    b: [58, 46, 34],
    c: [84, 66, 46],
    d: [112, 90, 62],
    m: [70, 78, 52]
  };

  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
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
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  const SHRUB = [
    '................................',
    '................................',
    '..........33......333...........',
    '........33443...334443..........',
    '.......3345433.33445433.........',
    '......23344543334445532.........',
    '.....233344544334454332.........',
    '....22333444544334443322........',
    '...1223333444544333433221.......',
    '...1122333334443333332211.......',
    '..011222333333333333222110......',
    '..011122233333333322221110......',
    '.00111222233333332222211100.....',
    '.00111122222333222222111100.....',
    '0001111222222222222211111000....',
    '0001111122222222222111111000....',
    '.000111111222222221111111000....',
    '.0000111111mm1111mm111110000....',
    '..00011111mmmm11mmmm1111000.....',
    '..0000111mmmmmmmmmmm111000......',
    '...000111mmmmmmmmmmm11000.......',
    '...0000111mmmmmmmmm110000.......',
    '....0001111mmmmmmm111000........',
    '.....0001111mmmmm111000.........',
    '......0001111111111000..........',
    '.......00001111110000...........',
    '.........0001110000.............',
    '...........00000................',
    '................................',
    '................................',
    '................................',
    '................................'
  ];

  const TREE = [
    '..................3333333333....................',
    '...............333444444444333..................',
    '.............334445555555444433.................',
    '............33444555555555544433................',
    '...........2334445555555555444332...............',
    '..........23334445555555555444332...............',
    '.........2233344445555555544443322..............',
    '........22233334444555555444433322..............',
    '.......1222333334444555544443333221.............',
    '......12222333333444455444433332221.............',
    '.....112222333333344444443333322211.............',
    '....1112222333333334444333333222211.............',
    '...11112222233333333333333322222111.............',
    '..111112222223333333333332222221111.............',
    '..011112222222333333333322222221110.............',
    '.0011112222222233333333222222211100.............',
    '.0011111222222223333332222222211100.............',
    '000111112222222223332222222221111000............',
    '000111111222222222222222222211111000............',
    '.00011111112222222222222222111111000............',
    '.00001111111222222222222221111110000............',
    '..000111111112222222222211111111000.............',
    '..000011111111222222222111111110000.............',
    '...0001111111112222222111111111000..............',
    '...000011111111122222111111111000...............',
    '....0001111111111222111111111000................',
    '.....00111111111111111111111000.................',
    '......00111111111cc11111111000..................',
    '.......011111111cccc111111000...................',
    '........01111111cccc11111000....................',
    '.........0111111cccc1111000.....................',
    '..........011111cccc111000......................',
    '...........01111bccb11000.......................',
    '............0111bccb1000........................',
    '.............01bbccbb10.........................',
    '.............01bbccbb10.........................',
    '.............01bbccbb10.........................',
    '.............01bbccbb10.........................',
    '.............01bbccbb10.........................',
    '.............01bbccbb10.........................',
    '............001bbccbb100........................',
    '............01bbbccbbb10........................',
    '............01bbbccbbb10........................',
    '...........001bbbccbbb100.......................',
    '...........01bbbbccbbbb10.......................',
    '...........01bbbbccbbbb10.......................',
    '..........001bbbbccbbbb100......................',
    '..........01bbbbccccbbbb10......................',
    '..........01bbbbccccbbbb10......................',
    '.........001bbbbccccbbbb100.....................',
    '.........01bbbbbccccbbbbb10.....................',
    '.........01bbbbbccccbbbbb10.....................',
    '........001bbbbbbccbbbbbb100....................',
    '........01bbbbbbbccbbbbbbb10....................',
    '........01bbbbbbbccbbbbbbb10....................',
    '.......001bbbbbbbccbbbbbbb100...................',
    '.......01bbbbbbbbccbbbbbbbb10...................',
    '.......0bbbbbbbbbccbbbbbbbbb0...................',
    '......00bbbbbbbbbccbbbbbbbbb00..................',
    '......0bbbbbbbbbbccbbbbbbbbbb0..................',
    '.....00bbbbbbbbbbccbbbbbbbbbb00.................',
    '.....0bbbbbbbbbbbccbbbbbbbbbbb0.................',
    '....00bbbbbbbbbbbccbbbbbbbbbbb00................',
    '....0bbbbbbbbbbbbccbbbbbbbbbbbb0................'
  ];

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
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }

  function createVegetation(THREE, scene) {
    const shrubMap = pixelTexture(THREE, SHRUB);
    const treeMap = pixelTexture(THREE, TREE);
    const vineMap = pixelTexture(THREE, VINE);
    const shrubMat = foliageMaterial(THREE, shrubMap, { speed: 1.05, amount: 0.04 });
    const treeMat = foliageMaterial(THREE, treeMap, { speed: 0.72, amount: 0.028 });
    const vineMat = foliageMaterial(THREE, vineMap, { speed: 0.64, amount: 0.07 });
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
        const shade = 0.86 + plant.shade * 0.2;
        tint.setRGB(shade * 0.96, shade, shade * 0.92);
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
