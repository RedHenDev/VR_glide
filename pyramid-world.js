/* global AFRAME, THREE, GlidePyramidConfig, GlidePyramidLogic, GlidePyramidSpace */
(function () {
  const config = GlidePyramidConfig;
  const logic = GlidePyramidLogic;
  const space = GlidePyramidSpace;
  const ASSET = 'assets/pyramid/';

  function loadTexture(loader, name, repeat) {
    const texture = loader.load(ASSET + name);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    if (repeat) texture.repeat.set(repeat[0], repeat[1]);
    return texture;
  }

  function mat(map, options) {
    return new THREE.MeshStandardMaterial(Object.assign({
      map,
      roughness: 0.86,
      metalness: 0.04,
      color: 0xffffff
    }, options || {}));
  }

  function goldMat(map) {
    return new THREE.MeshStandardMaterial({
      map,
      color: 0xe0c070,
      roughness: 0.32,
      metalness: 0.82
    });
  }

  function azureMat(intensity) {
    return new THREE.MeshBasicMaterial({
      color: 0x4ecbff,
      transparent: true,
      opacity: intensity == null ? 0.95 : intensity
    });
  }

  function addMesh(parent, geometry, material, position, rotation, scale) {
    const mesh = new THREE.Mesh(geometry, material);
    if (position) mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    parent.add(mesh);
    return mesh;
  }

  function inscription(parent, texture, position, rotation, width) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width || 18, (width || 18) * 0.156),
      new THREE.MeshBasicMaterial({ map: texture, transparent: false })
    );
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    parent.add(mesh);
    return mesh;
  }

  function sunbeam(parent, position, rotation, length, radius, color) {
    const geometry = new THREE.ConeGeometry(radius, length, 12, 1, true);
    const material = new THREE.MeshBasicMaterial({
      color: color || 0xf0d48a,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    parent.add(mesh);
    return mesh;
  }

  function pointedArch(width, height, depth, material) {
    const shape = new THREE.Shape();
    const hw = width / 2;
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, height * 0.52);
    shape.quadraticCurveTo(-hw * 0.92, height * 0.92, 0, height);
    shape.quadraticCurveTo(hw * 0.92, height * 0.92, hw, height * 0.52);
    shape.lineTo(hw, 0);
    shape.lineTo(hw - 0.45, 0);
    shape.lineTo(hw - 0.45, height * 0.5);
    shape.quadraticCurveTo(hw * 0.7, height * 0.82, 0, height - 0.55);
    shape.quadraticCurveTo(-hw * 0.7, height * 0.82, -hw + 0.45, height * 0.5);
    shape.lineTo(-hw + 0.45, 0);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geometry.translate(0, 0, -depth / 2);
    return new THREE.Mesh(geometry, material);
  }

  function ribVault(parent, material, gold, width, depth, y, zCenter) {
    const group = new THREE.Group();
    for (let i = -2; i <= 2; i += 1) {
      const z = zCenter + i * (depth / 5);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-width / 2, y - 6, z),
        new THREE.Vector3(0, y + 5.5, z),
        new THREE.Vector3(width / 2, y - 6, z)
      );
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.18, 6, false), material));
    }
    for (let i = -2; i <= 2; i += 1) {
      const x = i * (width / 5);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x, y - 6, zCenter - depth / 2),
        new THREE.Vector3(x, y + 5.2, zCenter),
        new THREE.Vector3(x, y - 6, zCenter + depth / 2)
      );
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.16, 6, false), material));
    }
    for (let i = -2; i <= 2; i += 1) {
      addMesh(group, new THREE.BoxGeometry(0.22, 0.22, depth), gold, [i * (width / 5), y + 4.6, zCenter]);
    }
    parent.add(group);
    return group;
  }

  function lincolnImp(materials) {
    const group = new THREE.Group();
    const stone = materials.grey;
    addMesh(group, new THREE.SphereGeometry(0.58, 14, 10), stone, [0, 0.52, 0], null, [1.2, 0.92, 0.95]);
    addMesh(group, new THREE.SphereGeometry(0.42, 14, 10), stone, [0.06, 1.14, 0.14]);
    addMesh(group, new THREE.SphereGeometry(0.22, 10, 8), stone, [0.1, 1.02, 0.42], null, [0.85, 0.7, 1.1]);
    addMesh(group, new THREE.ConeGeometry(0.11, 0.62, 7), stone, [-0.2, 1.58, 0.04], [0.15, 0, 0.45]);
    addMesh(group, new THREE.ConeGeometry(0.11, 0.62, 7), stone, [0.34, 1.58, 0.04], [0.15, 0, -0.45]);
    addMesh(group, new THREE.SphereGeometry(0.18, 10, 8), stone, [-0.3, 1.26, 0.16], null, [0.45, 1.15, 0.35]);
    addMesh(group, new THREE.SphereGeometry(0.18, 10, 8), stone, [0.4, 1.26, 0.16], null, [0.45, 1.15, 0.35]);
    addMesh(group, new THREE.SphereGeometry(0.055, 8, 6), materials.obsidian, [-0.06, 1.18, 0.5]);
    addMesh(group, new THREE.SphereGeometry(0.055, 8, 6), materials.obsidian, [0.22, 1.18, 0.5]);
    addMesh(group, new THREE.BoxGeometry(0.22, 0.05, 0.08), stone, [0.08, 1.28, 0.48], [0.2, 0, 0]);
    addMesh(group, new THREE.SphereGeometry(0.24, 10, 8), stone, [-0.46, 0.26, 0.2]);
    addMesh(group, new THREE.SphereGeometry(0.24, 10, 8), stone, [0.4, 0.26, 0.24]);
    addMesh(group, new THREE.BoxGeometry(0.78, 0.14, 0.14), stone, [0.58, 0.74, 0.3], [0, 0.35, 0.55]);
    addMesh(group, new THREE.ConeGeometry(0.08, 0.42, 6), stone, [-0.18, 0.42, -0.42], [1.1, 0, 0.2]);
    group.scale.setScalar(1.45);
    return group;
  }

  function grotesque(materials) {
    const group = new THREE.Group();
    addMesh(group, new THREE.SphereGeometry(0.28, 8, 6), materials.grey, [0, 0, 0]);
    addMesh(group, new THREE.ConeGeometry(0.08, 0.32, 5), materials.grey, [-0.16, 0.28, 0], [0, 0, 0.5]);
    addMesh(group, new THREE.ConeGeometry(0.08, 0.32, 5), materials.grey, [0.16, 0.28, 0], [0, 0, -0.5]);
    addMesh(group, new THREE.BoxGeometry(0.36, 0.12, 0.22), materials.grey, [0, -0.22, 0.08]);
    return group;
  }

  function octahedronSwitch(materials, prime) {
    const group = new THREE.Group();
    const shell = addMesh(group, new THREE.OctahedronGeometry(0.85, 0), materials.obsidian);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(shell.geometry),
      new THREE.LineBasicMaterial({ color: 0xd4b15a })
    );
    group.add(edges);
    const core = addMesh(group, new THREE.OctahedronGeometry(0.28, 0), azureMat(0.95));
    group.userData.switch = { kind: 'sieve', prime, core };
    group.userData.hit = true;
    return group;
  }

  function createPyramid(sceneRoot) {
    const loader = new THREE.TextureLoader();
    const textures = {
      grey: loadTexture(loader, 'limestone-grey.png', [3, 3]),
      cream: loadTexture(loader, 'limestone-cream.png', [3, 3]),
      travertine: loadTexture(loader, 'travertine.png', [2, 2]),
      slate: loadTexture(loader, 'slate-gold.png', [4, 4]),
      dome: loadTexture(loader, 'dome-geometry.png', [1, 1]),
      gold: loadTexture(loader, 'gold-brushed.png', [2, 2]),
      obsidian: loadTexture(loader, 'obsidian.png', [1, 2]),
      alabaster: loadTexture(loader, 'alabaster.png', [2, 3]),
      gothic: loadTexture(loader, 'gothic-wall.png', [2, 1]),
      wings: loadTexture(loader, 'winged-relief.png', [1, 1]),
      lightmap: loadTexture(loader, 'lightmap-nave.png', [1, 1])
    };
    const plates = {};
    config.QUOTATIONS.forEach((quote) => {
      plates[quote.id] = loadTexture(loader, quote.plate, [1, 1]);
      plates[quote.id].wrapS = THREE.ClampToEdgeWrapping;
      plates[quote.id].wrapT = THREE.ClampToEdgeWrapping;
    });

    const materials = {
      grey: mat(textures.grey, { roughness: 0.9 }),
      cream: mat(textures.cream, { roughness: 0.84 }),
      travertine: mat(textures.travertine, { roughness: 0.8 }),
      slate: mat(textures.slate, { roughness: 0.28, metalness: 0.18 }),
      dome: mat(textures.dome, { roughness: 0.55, metalness: 0.2, emissive: 0x1a1408, emissiveIntensity: 0.25 }),
      gold: goldMat(textures.gold),
      obsidian: mat(textures.obsidian, { roughness: 0.22, metalness: 0.35, color: 0x222226 }),
      alabaster: mat(textures.alabaster, { roughness: 0.7 }),
      gothic: mat(textures.gothic, { roughness: 0.88 }),
      wings: mat(textures.wings, { roughness: 0.82 }),
      azure: azureMat(),
      beam: new THREE.MeshBasicMaterial({ color: 0x5ad4ff, transparent: true, opacity: 0.85 })
    };

    const root = new THREE.Group();
    root.position.set(config.PYRAMID.origin.x, config.PYRAMID.origin.y, config.PYRAMID.origin.z);
    root.scale.setScalar(config.PYRAMID.scale || 1);
    sceneRoot.add(root);

    const interactives = [];
    const animated = { astrolabeA: null, astrolabeB: null, scale: null, beams: [], chimneyNodes: [], silencePlate: null, maatPortal: null, sieveGate: null };
    const state = logic.createState();

    // Plaza, pool, exterior shell
    const plazaRadius = config.PYRAMID.plazaRadius / (config.PYRAMID.scale || 1);
    addMesh(root, new THREE.CylinderGeometry(plazaRadius, plazaRadius + 4, 3.2, 64), materials.grey, [0, -1.6, 0]);
    addMesh(root, new THREE.BoxGeometry(28, 0.35, 18), materials.slate, [0, 0.2, 92]);
    const localHalf = config.PYRAMID.halfBase / (config.PYRAMID.scale || 1);
    const localHeight = config.PYRAMID.height / (config.PYRAMID.scale || 1);
    const pyramidGeo = new THREE.ConeGeometry(localHalf * 1.42, localHeight, 4, 1);
    materials.cream.side = THREE.DoubleSide;
    materials.grey.side = THREE.DoubleSide;
    const shell = addMesh(root, pyramidGeo, materials.cream, [0, localHeight / 2, 0], [0, Math.PI / 4, 0]);
    shell.material = materials.cream;
    addMesh(root, new THREE.ConeGeometry(7.5, 10, 4), materials.gold, [0, localHeight + 3.2, 0], [0, Math.PI / 4, 0]);
    addMesh(root, new THREE.BoxGeometry(16, 16, 8), materials.obsidian, [0, 8, 74]);
    const entrance = pointedArch(14, 16, 1.4, materials.gold);
    entrance.position.set(0, 0.2, 72.6);
    root.add(entrance);
    inscription(root, plates.threshold, [0, 18.4, 73.6], [0, 0, 0], 22);
    inscription(root, plates.apex, [0, localHeight - 2, 0], [-Math.PI / 2, 0, 0], 14);

    const fill = new THREE.PointLight(0xffe2b0, 1.4, 90, 1.4);
    fill.position.set(0, 18, 20);
    root.add(fill);
    const warm = new THREE.HemisphereLight(0xffe6c4, 0x2a241c, 0.55);
    root.add(warm);

    function roomShell(bounds, wallMat, floorMat, ceilMat, omit) {
      const skip = omit || {};
      const group = new THREE.Group();
      const w = bounds.max.x - bounds.min.x;
      const h = bounds.max.y - bounds.min.y;
      const d = bounds.max.z - bounds.min.z;
      const cx = (bounds.min.x + bounds.max.x) / 2;
      const cy = (bounds.min.y + bounds.max.y) / 2;
      const cz = (bounds.min.z + bounds.max.z) / 2;
      addMesh(group, new THREE.BoxGeometry(w, 0.4, d), floorMat, [cx, bounds.min.y, cz]);
      addMesh(group, new THREE.BoxGeometry(w, 0.4, d), ceilMat, [cx, bounds.max.y, cz]);
      if (!skip.west) addMesh(group, new THREE.BoxGeometry(0.5, h, d), wallMat, [bounds.min.x, cy, cz]);
      if (!skip.east) addMesh(group, new THREE.BoxGeometry(0.5, h, d), wallMat, [bounds.max.x, cy, cz]);
      if (!skip.south) addMesh(group, new THREE.BoxGeometry(w, h, 0.5), wallMat, [cx, cy, bounds.min.z]);
      if (!skip.north) addMesh(group, new THREE.BoxGeometry(w, h, 0.5), wallMat, [cx, cy, bounds.max.z]);
      root.add(group);
      return group;
    }

    // Threshold + nave / vestibule
    roomShell(space.ROOMS.threshold, materials.gothic, materials.slate, materials.grey, { south: true });
    roomShell(space.ROOMS.vestibule, materials.gothic, materials.slate, materials.grey, { north: true, south: true, east: true });
    ribVault(root, materials.grey, materials.gold, 40, 32, 27, 36);
    for (let i = 0; i < 5; i += 1) {
      const z = 28 + i * 7;
      const left = pointedArch(5.2, 12, 0.6, materials.cream);
      left.position.set(-21.2, 0.6, z);
      left.rotation.y = Math.PI / 2;
      root.add(left);
      const right = pointedArch(5.2, 12, 0.6, materials.cream);
      right.position.set(21.2, 0.6, z);
      right.rotation.y = -Math.PI / 2;
      root.add(right);
      sunbeam(root, [-16, 16, z], [0.7, 0, 0.55], 18, 1.6);
    }
    const naveSwitch = octahedronSwitch(materials, 0);
    naveSwitch.position.set(0, 8.5, 40);
    naveSwitch.userData.switch = { kind: 'nave', core: naveSwitch.children[2] };
    root.add(naveSwitch);
    interactives.push(naveSwitch);
    const naveBeam = addMesh(root, new THREE.CylinderGeometry(0.035, 0.035, 1, 6), materials.beam, [0, 4, 40]);
    naveBeam.userData.naveBeam = true;
    const naveImp = lincolnImp(materials);
    naveImp.position.set(16.2, 12.5, 30);
    naveImp.rotation.y = -0.8;
    root.add(naveImp);
    addMesh(root, new THREE.BoxGeometry(2.2, 0.5, 1.6), materials.grey, [16.4, 12.1, 30]);
    inscription(root, plates.vestibule, [0, 16.5, 18.4], [0, 0, 0], 22);

    config.GATES.forEach((gate, index) => {
      const x = -15 + index * 6;
      const arch = pointedArch(4.2, 8.5, 0.7, gate.prime ? materials.gold : materials.grey);
      arch.position.set(x, 0.5, 19.2);
      root.add(arch);
      const dots = gate.prime ? gate.n : gate.n;
      for (let d = 0; d < Math.min(dots, 9); d += 1) {
        addMesh(root, new THREE.SphereGeometry(0.08, 6, 6), materials.gold, [x - 0.8 + (d % 3) * 0.8, 9.4 + Math.floor(d / 3) * 0.5, 19.6]);
      }
      const trigger = addMesh(root, new THREE.BoxGeometry(3.6, 7, 1.2), new THREE.MeshBasicMaterial({ visible: false }), [x, 4.2, 18.4]);
      trigger.userData.switch = { kind: 'gate', id: gate.id };
      trigger.userData.hit = true;
      interactives.push(trigger);
    });

    // Aqueduct slide
    roomShell(space.ROOMS.aqueduct, materials.cream, materials.slate, materials.grey, { west: true });
    inscription(root, plates.aqueduct, [28, 8, 45.4], [0, Math.PI, 0], 16);
    const slideCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(20, 3, 22),
      new THREE.Vector3(34, 4, 34),
      new THREE.Vector3(36, 3.5, 10),
      new THREE.Vector3(28, 3, -4),
      new THREE.Vector3(18, 3, 8)
    ]);
    addMesh(root, new THREE.TubeGeometry(slideCurve, 48, 1.6, 8, false), materials.obsidian);
    animated.slideCurve = slideCurve;

    // Sieve of Light
    roomShell(space.ROOMS.sieve, materials.travertine, materials.slate, materials.cream, { north: true });
    const pillarGeo = new THREE.CylinderGeometry(0.85, 0.95, 22, 10);
    const pillars = new THREE.InstancedMesh(pillarGeo, materials.obsidian, 12);
    const dummy = new THREE.Object3D();
    let p = 0;
    for (let row = 0; row < 6; row += 1) {
      [-12, 12].forEach((x) => {
        dummy.position.set(x, 11, 14 - row * 4);
        dummy.updateMatrix();
        pillars.setMatrixAt(p, dummy.matrix);
        p += 1;
      });
    }
    root.add(pillars);
    for (let i = 0; i < 6; i += 1) sunbeam(root, [-8 + i * 3, 20, 16 - i * 4], [0.85, 0, 0.4], 20, 1.3);
    inscription(root, plates.sieve, [0, 18, -9.6], [0, 0, 0], 18);
    config.SIEVE_PRIMES.forEach((prime, index) => {
      const tap = octahedronSwitch(materials, prime);
      tap.position.set(-9 + index * 6, 7.5, 8);
      root.add(tap);
      interactives.push(tap);
    });
    config.SIEVE_BEAMS.forEach((n, index) => {
      const beam = addMesh(
        root,
        new THREE.BoxGeometry(0.42, 16, 0.42),
        new THREE.MeshBasicMaterial({ color: 0xf0d48a, transparent: true, opacity: 0.55 }),
        [-12 + (index % 7) * 4, 10, 2 - Math.floor(index / 7) * 6]
      );
      beam.userData.sieveBeam = n;
      animated.beams.push(beam);
    });
    const sieveGate = pointedArch(8, 12, 0.8, materials.gold);
    sieveGate.position.set(0, 0.6, -9.4);
    root.add(sieveGate);
    animated.sieveGate = sieveGate;

    // Hall of Ma'at
    roomShell(space.ROOMS.maat, materials.wings, materials.slate, materials.obsidian, { north: true });
    inscription(root, plates.maat, [0, 34, -9], [0, Math.PI, 0], 16);
    const silence = inscription(root, plates.silence, [0, 28, -39.4], [0, 0, 0], 16);
    silence.visible = false;
    animated.silencePlate = silence;
    const scale = new THREE.Group();
    addMesh(scale, new THREE.CylinderGeometry(0.18, 0.28, 16, 8), materials.gold, [0, 8, 0]);
    addMesh(scale, new THREE.BoxGeometry(16, 0.22, 0.22), materials.gold, [0, 15.2, 0]);
    [-6.5, 6.5].forEach((x) => {
      addMesh(scale, new THREE.TorusGeometry(1.5, 0.08, 8, 20), materials.gold, [x, 13.4, 0], [Math.PI / 2, 0, 0]);
      addMesh(scale, new THREE.ConeGeometry(0.55, 1.6, 8), materials.obsidian, [x, 11.6, 0]);
    });
    scale.position.set(0, 16, -26);
    root.add(scale);
    animated.scale = scale;
    [-10, 0, 10].forEach((x, index) => {
      const portal = pointedArch(6.5, 11, 0.7, index === 1 ? materials.gold : materials.grey);
      portal.position.set(x, 10.4, -39.2);
      root.add(portal);
      if (index === 1) {
        const rim = addMesh(root, new THREE.TorusGeometry(2.6, 0.08, 8, 24), materials.azure, [0, 18.2, -39.0]);
        rim.visible = false;
        animated.maatPortal = rim;
      }
    });
    config.MAAT_OUTLIERS.forEach((id, index) => {
      const weight = addMesh(root, new THREE.OctahedronGeometry(0.7, 0), materials.gold, [-9 + index * 6, 14.5, -20]);
      weight.userData.switch = { kind: 'outlier', id };
      weight.userData.hit = true;
      interactives.push(weight);
    });
    const maatImp = lincolnImp(materials);
    maatImp.position.set(20, 24, -30);
    maatImp.rotation.y = -1.2;
    root.add(maatImp);

    // Quiet crossing
    roomShell(space.ROOMS.crossing, materials.gothic, materials.cream, materials.grey, { west: true });
    addMesh(root, new THREE.BoxGeometry(16, 0.2, 12), materials.slate, [28, 16.3, -4]);
    const crossingImp = lincolnImp(materials);
    crossingImp.position.set(20, 22, -2);
    crossingImp.rotation.y = 0.9;
    root.add(crossingImp);
    addMesh(root, new THREE.CylinderGeometry(1.3, 1.5, 5, 10), materials.grey, [20, 18.5, -2]);
    const crossingPortal = pointedArch(6, 10, 0.6, materials.gold);
    crossingPortal.position.set(28, 16.4, -15.2);
    root.add(crossingPortal);
    addMesh(root, new THREE.TorusGeometry(2.4, 0.07, 8, 20), materials.azure, [28, 23.2, -15.0]);
    inscription(root, plates.crossing, [28, 32, 9.4], [0, Math.PI, 0], 16);
    const crossingTrigger = addMesh(root, new THREE.BoxGeometry(4, 8, 1), new THREE.MeshBasicMaterial({ visible: false }), [28, 21, -14.6]);
    crossingTrigger.userData.switch = { kind: 'crossing-portal' };
    crossingTrigger.userData.hit = true;
    interactives.push(crossingTrigger);

    // Conjunction vault
    roomShell(space.ROOMS.conjunction, materials.gothic, materials.slate, materials.dome, { south: true });
    const dome = addMesh(root, new THREE.SphereGeometry(22, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), materials.dome, [0, 52, -10]);
    dome.scale.y = 0.85;
    const astrolabeA = new THREE.Group();
    const astrolabeB = new THREE.Group();
    addMesh(astrolabeA, new THREE.TorusGeometry(8.5, 0.18, 8, 48), materials.gold, [0, 0, 0]);
    addMesh(astrolabeA, new THREE.TorusGeometry(5.2, 0.12, 8, 40), materials.gold, [0, 0, 0]);
    addMesh(astrolabeB, new THREE.TorusGeometry(6.8, 0.14, 8, 40), materials.gold, [0, 0, 0]);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(astrolabeA, new THREE.BoxGeometry(0.12, 0.12, 8.2), materials.gold, [Math.cos(a) * 4, Math.sin(a) * 4, 0], [0, 0, a]);
    }
    astrolabeA.position.set(0, 64, -10);
    astrolabeB.position.set(0, 64, -10);
    astrolabeA.rotation.x = Math.PI / 2;
    astrolabeB.rotation.x = Math.PI / 2;
    root.add(astrolabeA);
    root.add(astrolabeB);
    animated.astrolabeA = astrolabeA;
    animated.astrolabeB = astrolabeB;
    const star = addMesh(root, new THREE.OctahedronGeometry(0.7, 0), materials.azure, [0, 64, -10]);
    star.userData.switch = { kind: 'conjunction' };
    star.userData.hit = true;
    interactives.push(star);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      sunbeam(root, [Math.cos(a) * 3, 60, -10 + Math.sin(a) * 3], [0.9, a, 0], 16, 1.1);
    }
    for (let i = 0; i < 6; i += 1) {
      const g = grotesque(materials);
      g.position.set(-18 + i * 7, 50, 8.6);
      root.add(g);
    }
    inscription(root, plates.conjunction, [0, 50, 7.4], [0, Math.PI, 0], 18);

    // Benben chimney
    const chimney = new THREE.Group();
    materials.alabaster.side = THREE.DoubleSide;
    addMesh(chimney, new THREE.CylinderGeometry(9.8, 10.4, 64, 24, 1, true), materials.alabaster, [0, 101, 0]);
    for (let i = 0; i < 18; i += 1) {
      const y = 70 + i * 3.4;
      const creamBand = i % 2 === 0;
      addMesh(chimney, new THREE.CylinderGeometry(9.2 - i * 0.12, 9.4 - i * 0.12, 3.2, 20, 1, true), creamBand ? materials.alabaster : materials.obsidian, [0, y, 0]);
      const rib = addMesh(chimney, new THREE.TorusGeometry(9.0 - i * 0.12, 0.08, 6, 28), materials.gold, [0, y, 0], [Math.PI / 2, 0, 0]);
      rib.rotation.z = i * 0.35;
    }
    root.add(chimney);
    inscription(root, plates.chimney, [0, 78, 9.4], [0, Math.PI, 0], 12);
    config.CHIMNEY_NODES.forEach((id, index) => {
      const node = addMesh(root, new THREE.OctahedronGeometry(0.45, 0), materials.azure, [Math.cos(index * 2.1) * 6.5, 86 + index * 14, Math.sin(index * 2.1) * 6.5]);
      node.userData.switch = { kind: 'chimney', id };
      node.userData.hit = true;
      interactives.push(node);
      animated.chimneyNodes.push(node);
    });

    const laser = addMesh(root, new THREE.CylinderGeometry(0.045, 0.045, 1, 6), materials.beam, [0, 0, 0]);
    laser.visible = false;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(0, 0);
    let hover = null;
    let slideT = 0;
    let sliding = false;

    function worldCamera() {
      const camera = document.querySelector('#camera');
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      camera.object3D.getWorldPosition(pos);
      camera.object3D.getWorldQuaternion(quat);
      return { pos, quat, dir: new THREE.Vector3(0, 0, -1).applyQuaternion(quat) };
    }

    function activate(object) {
      if (!object || !object.userData.switch) return null;
      const sw = object.userData.switch;
      if (sw.kind === 'sieve') {
        const result = logic.tapSieve(state, sw.prime);
        animated.beams.forEach((beam) => {
          beam.visible = !state.dissolved[beam.userData.sieveBeam];
        });
        if (result.open) animated.sieveGate.position.y = -8;
        return result.event;
      }
      if (sw.kind === 'gate') {
        const result = logic.applyGate(state, sw.id);
        if (result.event === 'composite-slide') {
          sliding = true;
          slideT = 0;
        }
        return result.event;
      }
      if (sw.kind === 'outlier') {
        const result = logic.tagOutlier(state, sw.id);
        animated.scale.rotation.z = (logic.maatVariance(state) - 2) * 0.08;
        if (result.balanced) {
          animated.silencePlate.visible = true;
          animated.maatPortal.visible = true;
        }
        return result.event;
      }
      if (sw.kind === 'conjunction') {
        const aligned = Math.abs(Math.sin(performance.now() * 0.0007)) > 0.92;
        return logic.tryConjunction(state, aligned, performance.now()).event;
      }
      if (sw.kind === 'chimney') return logic.sweepNode(state, sw.id).event;
      if (sw.kind === 'crossing-portal') {
        logic.enterRoom(state, 'conjunction');
        return 'crossing-portal';
      }
      if (sw.kind === 'nave') return 'nave-focus';
      return null;
    }

    function updateLaser(time) {
      const cam = worldCamera();
      const localRoom = space.roomAt(cam.pos);
      const inside = localRoom !== 'exterior' && localRoom !== 'plaza';
      laser.visible = inside;
      shell.visible = !inside;
      if (!inside) {
        hover = null;
        return { inside: false, room: localRoom };
      }
      raycaster.set(cam.pos, cam.dir);
      raycaster.far = config.PYRAMID.rayRange;
      const hits = raycaster.intersectObjects(interactives, true);
      hover = hits.length ? hits[0].object : null;
      while (hover && !hover.userData.hit && hover.parent) hover = hover.parent;
      const length = hits.length ? hits[0].distance : 18 * (config.PYRAMID.scale || 1);
      const mid = cam.pos.clone().add(cam.dir.clone().multiplyScalar(length * 0.5));
      laser.position.copy(root.worldToLocal(mid.clone()));
      laser.scale.set(1, length / (config.PYRAMID.scale || 1), 1);
      const localDir = cam.dir.clone().transformDirection(root.matrixWorld.clone().invert());
      laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), localDir);
      if (hover && hover.userData.switch && hover.userData.switch.kind === 'chimney') {
        logic.sweepNode(state, hover.userData.switch.id);
      }
      if (animated.naveBeam) {
        animated.naveBeam.position.set(0, 4.2, 40);
        animated.naveBeam.scale.set(1, 8.4, 1);
      }
      animated.astrolabeA.rotation.z = time * 0.00035;
      animated.astrolabeB.rotation.z = -time * 0.00028;
      animated.scale.rotation.z = Math.sin(time * 0.0012) * 0.12 * (logic.maatBalanced(state) ? 0.08 : 1);
      return { inside: true, room: localRoom, hover };
    }

    function applySlide(rig, delta) {
      if (!sliding) return false;
      slideT += delta * 0.00035;
      if (slideT >= 1) {
        sliding = false;
        const end = space.toWorld({ x: 0, y: 4, z: 30 });
        rig.object3D.position.set(end.x, end.y, end.z);
        logic.enterRoom(state, 'vestibule');
        return true;
      }
      const point = animated.slideCurve.getPoint(slideT);
      const world = space.toWorld(point);
        rig.object3D.position.set(world.x, world.y + 1.4 * (config.PYRAMID.scale || 1), world.z);
      return true;
    }

    return {
      root,
      state,
      materials,
      updateLaser,
      activateHover() { return activate(hover); },
      applySlide,
      sliding() { return sliding; },
      warp(name) {
        const warp = config.WARPS[name] || config.WARPS.exterior;
        return warp;
      }
    };
  }

  AFRAME.registerComponent('pyramid-world', {
    init() {
      this.api = createPyramid(this.el.object3D);
      window.GlidePyramid = this.api;
    },
    tick(time) {
      if (this.api) this.api.updateLaser(time);
    }
  });
})();
