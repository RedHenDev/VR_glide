/* global AFRAME, THREE, GlidePyramidConfig, GlidePyramidLogic, GlidePyramidSpace */
(function () {
  const config = GlidePyramidConfig;
  const logic = GlidePyramidLogic;
  const space = GlidePyramidSpace;
  const ASSET = 'assets/pyramid/';

  function loadTexture(loader, name, repeat, isData) {
    const texture = loader.load(ASSET + name);
    texture.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    if (repeat) texture.repeat.set(repeat[0], repeat[1]);
    return texture;
  }

  function createCathedralEnvMap(renderer) {
    if (!renderer || !THREE.PMREMGenerator) return null;
    const w = 128;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      const v = y / (h - 1); // 0 bottom, 1 top
      for (let x = 0; x < w; x += 1) {
        const u = x / w;
        const az = u * Math.PI * 2;
        // Warm obsidian-gold cathedral IBL: bright golden clerestory strips + warm stone bounce
        const clerestory = Math.exp(-Math.pow((v - 0.72) / 0.11, 2)) * (0.55 + 0.45 * Math.pow(Math.max(0, Math.cos(az * 4)), 4));
        const zenith = Math.exp(-Math.pow((v - 0.96) / 0.08, 2)) * 1.1;
        const horizon = Math.exp(-Math.pow((v - 0.48) / 0.22, 2)) * 0.36;
        const floorBounce = (1 - v) * 0.14;
        const r = Math.min(255, Math.round((0.08 + floorBounce * 0.7 + horizon * 0.9 + clerestory * 1.35 + zenith * 1.15) * 255));
        const g = Math.min(255, Math.round((0.07 + floorBounce * 0.58 + horizon * 0.72 + clerestory * 1.05 + zenith * 0.92) * 255));
        const b = Math.min(255, Math.round((0.06 + floorBounce * 0.42 + horizon * 0.48 + clerestory * 0.55 + zenith * 0.52) * 255));
        const idx = (y * w + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    const equirect = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    equirect.colorSpace = THREE.SRGBColorSpace;
    equirect.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envTex = pmrem.fromEquirectangular(equirect).texture;
    equirect.dispose();
    pmrem.dispose();
    return envTex;
  }

  function createGlowTexture(innerHex, outerHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.28, outerHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createGodRayMaterial(colorHex, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex || 0xf4d284) },
        uOpacity: { value: opacity == null ? 0.16 : opacity },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vViewNormal;',
        'varying vec3 vViewPos;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  vViewPos = -mvPos.xyz;',
        '  vViewNormal = normalize(normalMatrix * normal);',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'varying vec3 vViewNormal;',
        'varying vec3 vViewPos;',
        'void main() {',
        '  vec3 N = normalize(vViewNormal);',
        '  vec3 V = normalize(vViewPos);',
        '  float fresnel = pow(abs(dot(N, V)), 2.0);',
        '  float endFade = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);',
        '  float shimmer = 0.82 + 0.18 * sin(vUv.x * 18.8495 + uTime * 0.35);',
        '  float alpha = fresnel * endFade * shimmer * uOpacity;',
        '  if (alpha < 0.002) discard;',
        '  gl_FragColor = vec4(uColor, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
  }

  function createSieveCurtainMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xf5d482) },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'void main() {',
        '  float horiz = pow(sin(vUv.x * 3.14159265), 2.2);',
        '  float vert = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.10, vUv.y);',
        '  float core = exp(-pow((vUv.x - 0.5) / 0.14, 2.0)) * 0.65;',
        '  float pulse = 0.88 + 0.12 * sin(uTime * 1.4 + vUv.y * 6.0);',
        '  float alpha = (horiz * 0.22 + core * 0.28) * vert * pulse;',
        '  gl_FragColor = vec4(uColor, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
  }

  function createEveningSkyMaterial() {
    return new THREE.ShaderMaterial({
      vertexShader: [
        'varying vec3 vLocal;',
        'void main() {',
        '  vLocal = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vLocal;',
        'void main() {',
        '  float h = clamp(vLocal.y, 0.0, 1.0);',
        '  vec3 horizon = vec3(0.96, 0.84, 0.60);',
        '  vec3 mid = vec3(0.94, 0.89, 0.76);',
        '  vec3 zenith = vec3(0.76, 0.81, 0.84);',
        '  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.45, h));',
        '  col = mix(col, zenith, smoothstep(0.42, 1.0, h));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n'),
      side: THREE.BackSide,
      fog: false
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

  function addGlowSprite(parent, texture, position, size, opacity) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: opacity == null ? 0.85 : opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    }));
    sprite.position.set(position[0], position[1], position[2]);
    sprite.scale.set(size, size, 1);
    sprite.raycast = function noopRaycast() {};
    parent.add(sprite);
    return sprite;
  }

  function addGodRay(parent, material, position, rotation, topR, botR, length) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, length, 20, 1, true), material);
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    parent.add(mesh);
    return mesh;
  }

  function pointedArchCurve(width, height) {
    const hw = width * 0.5;
    const springY = height * 0.54;
    const pts = [];
    pts.push(new THREE.Vector2(-hw, 0));
    pts.push(new THREE.Vector2(-hw, springY));
    const steps = 10;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = -hw * Math.pow(1 - t, 1.35);
      const y = springY + (height - springY) * Math.sin(t * Math.PI * 0.5);
      pts.push(new THREE.Vector2(x, y));
    }
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = hw * Math.pow(t, 1.35);
      const y = springY + (height - springY) * Math.cos(t * Math.PI * 0.5);
      pts.push(new THREE.Vector2(x, y));
    }
    pts.push(new THREE.Vector2(hw, 0));
    return pts;
  }

  const archGeoCache = new Map();
  function pointedArchGeometry(width, height, thickness, depth) {
    const key = [width, height, thickness, depth].map((n) => n.toFixed(2)).join(':');
    if (archGeoCache.has(key)) return archGeoCache.get(key);
    const outer = pointedArchCurve(width, height);
    const inner = pointedArchCurve(Math.max(0.4, width - thickness * 2), Math.max(0.4, height - thickness * 1.15));
    const shape = new THREE.Shape();
    shape.moveTo(outer[0].x, outer[0].y);
    for (let i = 1; i < outer.length; i += 1) shape.lineTo(outer[i].x, outer[i].y);
    for (let i = inner.length - 1; i >= 0; i -= 1) shape.lineTo(inner[i].x, inner[i].y);
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: Math.min(0.08, thickness * 0.16),
      bevelSize: Math.min(0.07, thickness * 0.14),
      bevelSegments: 1
    });
    geom.translate(0, 0, -depth * 0.5);
    archGeoCache.set(key, geom);
    return geom;
  }

  function pointedArchOutlineTube(width, height, tubeRadius) {
    const pts2 = pointedArchCurve(width, height);
    const pts3 = pts2.map((p) => new THREE.Vector3(p.x, p.y, 0));
    const curve = new THREE.CatmullRomCurve3(pts3);
    return new THREE.TubeGeometry(curve, 36, tubeRadius, 8, false);
  }

  function buildClusteredPier(parent, materials, x, y0, z, height, radius) {
    const r = radius || 0.72;
    const g = new THREE.Group();
    g.position.set(x, y0, z);
    // Stepped octagonal base plinth
    addMesh(g, new THREE.CylinderGeometry(r * 1.55, r * 1.75, 0.9, 8), materials.grey, [0, 0.45, 0]);
    addMesh(g, new THREE.CylinderGeometry(r * 1.28, r * 1.48, 0.55, 8), materials.cream, [0, 1.15, 0]);
    addMesh(g, new THREE.TorusGeometry(r * 1.22, 0.09, 6, 16), materials.gold, [0, 1.45, 0], [Math.PI / 2, 0, 0]);
    // Main shaft + 4 engaged Gothic colonnettes
    const shaftH = height - 2.6;
    addMesh(g, new THREE.CylinderGeometry(r * 0.88, r * 0.96, shaftH, 12), materials.grey, [0, 1.45 + shaftH * 0.5, 0]);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addMesh(g, new THREE.CylinderGeometry(r * 0.28, r * 0.30, shaftH, 8), materials.cream, [Math.cos(a) * r * 0.82, 1.45 + shaftH * 0.5, Math.sin(a) * r * 0.82]);
    }
    // Moulded Gothic capital + abacus + gold necking ring
    const capY = height - 1.15;
    addMesh(g, new THREE.TorusGeometry(r * 0.98, 0.08, 6, 16), materials.gold, [0, capY - 0.12, 0], [Math.PI / 2, 0, 0]);
    addMesh(g, new THREE.CylinderGeometry(r * 1.48, r * 0.94, 0.78, 8), materials.cream, [0, capY + 0.32, 0]);
    addMesh(g, new THREE.BoxGeometry(r * 2.8, 0.38, r * 2.8), materials.grey, [0, height - 0.19, 0]);
    parent.add(g);
    return g;
  }

  function buildRecessedPortal(parent, materials, position, rotation, width, height, opts) {
    const o = opts || {};
    const g = new THREE.Group();
    g.position.set(position[0], position[1], position[2]);
    if (rotation) g.rotation.set(rotation[0], rotation[1], rotation[2]);
    const outerMat = o.outerMat || materials.grey;
    const innerMat = o.innerMat || materials.gold;
    const backingMat = o.backingMat || materials.portalVoid;
    // Deep recessed obsidian portal interior (positioned cleanly in front of backing wall)
    const backShape = new THREE.Shape(pointedArchCurve(width - 0.65, height - 0.42));
    addMesh(g, new THREE.ShapeGeometry(backShape), backingMat, [0, 0, 0.04]);
    // Multi-order stepped Gothic archivolts projecting in bold 3D relief
    addMesh(g, pointedArchGeometry(width + 1.1, height + 0.8, 0.65, 1.0), outerMat, [0, 0, 0.42]);
    addMesh(g, pointedArchGeometry(width + 0.25, height + 0.25, 0.48, 0.82), materials.cream, [0, 0, 0.26]);
    addMesh(g, pointedArchGeometry(width - 0.45, height - 0.25, 0.30, 0.64), innerMat, [0, 0, 0.14]);
    // Flanking obsidian colonnettes with gold caps
    [-width * 0.5 - 0.25, width * 0.5 + 0.25].forEach((x) => {
      const ch = height * 0.56;
      addMesh(g, new THREE.CylinderGeometry(0.18, 0.21, ch, 10), materials.obsidian, [x, ch * 0.5, 0.72]);
      addMesh(g, new THREE.CylinderGeometry(0.32, 0.20, 0.35, 8), materials.gold, [x, ch + 0.12, 0.72]);
      addMesh(g, new THREE.CylinderGeometry(0.28, 0.34, 0.38, 8), materials.gold, [x, 0.19, 0.72]);
    });
    // Optional restrained glowing azure inner pointed outline
    let azureRim = null;
    if (o.azureRim) {
      azureRim = addMesh(g, pointedArchOutlineTube(width - 0.84, height - 0.50, 0.11), materials.azure, [0, 0, 0.20]);
      if (o.azureHidden) azureRim.visible = false;
    }
    parent.add(g);
    return { group: g, azureRim };
  }

  function buildFramedInscription(parent, texture, materials, position, rotation, width) {
    const w = width || 18;
    const h = w * 0.156;
    const g = new THREE.Group();
    g.position.set(position[0], position[1], position[2]);
    if (rotation) g.rotation.set(rotation[0], rotation[1], rotation[2]);
    // 3D carved stone & gold entablature backing
    addMesh(g, new THREE.BoxGeometry(w + 1.2, h + 0.72, 0.55), materials.obsidian, [0, 0, -0.32]);
    addMesh(g, new THREE.BoxGeometry(w + 1.6, 0.28, 0.85), materials.grey, [0, h * 0.5 + 0.42, -0.18]);
    addMesh(g, new THREE.BoxGeometry(w + 1.4, 0.14, 0.75), materials.gold, [0, h * 0.5 + 0.26, -0.12]);
    addMesh(g, new THREE.BoxGeometry(w + 1.4, 0.14, 0.75), materials.gold, [0, -h * 0.5 - 0.26, -0.12]);
    // Engraved plate face (MeshStandardMaterial with subtle emissive boost for warm legibility)
    const plateMat = new THREE.MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: new THREE.Color(0xffe09c),
      emissiveIntensity: 0.26,
      roughness: 0.72,
      metalness: 0.18
    });
    addMesh(g, new THREE.PlaneGeometry(w, h), plateMat, [0, 0, 0.02]);
    parent.add(g);
    return g;
  }

  function buildOctahedronSwitch(materials, glowTex, switchData, radius) {
    const r = radius || 1.05;
    const g = new THREE.Group();
    // Polished black obsidian octahedral body
    addMesh(g, new THREE.OctahedronGeometry(r, 0), materials.obsidian);
    // Real 3D brushed-gold wireframe cage edges
    const verts = [
      new THREE.Vector3(r * 1.03, 0, 0),
      new THREE.Vector3(-r * 1.03, 0, 0),
      new THREE.Vector3(0, r * 1.03, 0),
      new THREE.Vector3(0, -r * 1.03, 0),
      new THREE.Vector3(0, 0, r * 1.03),
      new THREE.Vector3(0, 0, -r * 1.03)
    ];
    const edgePairs = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [4, 3], [3, 5], [5, 2]
    ];
    edgePairs.forEach(([a, b]) => {
      const curve = new THREE.LineCurve3(verts[a], verts[b]);
      addMesh(g, new THREE.TubeGeometry(curve, 1, r * 0.042, 6, false), materials.gold);
    });
    // Equatorial brushed-gold gimbal ring
    const ring = addMesh(g, new THREE.TorusGeometry(r * 1.32, r * 0.04, 8, 32), materials.gold, [0, 0, 0], [Math.PI * 0.35, 0.25, 0]);
    // Restrained glowing azure crystal core visible at the facets & halo
    const core = addMesh(g, new THREE.OctahedronGeometry(r * 0.34, 0), materials.azure);
    addGlowSprite(g, glowTex, [0, 0, 0], r * 1.9, 0.65);
    g.userData.switch = Object.assign({ core, ring }, switchData);
    g.userData.hit = true;
    return g;
  }

  function buildPointedVaultCeiling(parent, material, width, depth, springY, apexY, cx, cz) {
    // True curved Gothic pointed barrel vault extruded cleanly along Z (100% sealed!)
    const hw = width * 0.5;
    const h = apexY - springY;
    const shape = new THREE.Shape();
    const steps = 14;
    // Outer shell thickness 0.6
    shape.moveTo(-hw - 0.6, 0);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = -(hw + 0.6) * Math.pow(1 - t, 1.32);
      const y = (h + 0.6) * Math.sin(t * Math.PI * 0.5);
      shape.lineTo(x, y);
    }
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = (hw + 0.6) * Math.pow(t, 1.32);
      const y = (h + 0.6) * Math.cos(t * Math.PI * 0.5);
      shape.lineTo(x, y);
    }
    shape.lineTo(hw, 0);
    for (let i = steps - 1; i >= 0; i -= 1) {
      const t = i / steps;
      const x = hw * Math.pow(t, 1.32);
      const y = h * Math.cos(t * Math.PI * 0.5);
      shape.lineTo(x, y);
    }
    for (let i = steps - 1; i >= 0; i -= 1) {
      const t = i / steps;
      const x = -hw * Math.pow(1 - t, 1.32);
      const y = h * Math.sin(t * Math.PI * 0.5);
      shape.lineTo(x, y);
    }
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geom.translate(0, 0, -depth * 0.5);
    addMesh(parent, geom, material, [cx, springY, cz]);
  }

  function buildVaultRibsAndBeams(parent, materials, width, depth, springY, apexY, cx, cz, bays) {
    const hw = width * 0.5 - 0.35;
    const h = apexY - springY - 0.25;
    const bayD = depth / bays;
    const zStart = cz - depth * 0.5;
    const archPt = (side, t) => ({
      x: cx + side * hw * Math.pow(1 - t, 1.32),
      y: springY + h * Math.sin(t * Math.PI * 0.5)
    });

    for (let i = 0; i <= bays; i += 1) {
      const z = zStart + i * bayD;
      // Transverse stone vault rib
      const pts = [];
      for (let s = 0; s <= 10; s += 1) { const p = archPt(-1, s / 10); pts.push(new THREE.Vector3(p.x, p.y, z)); }
      for (let s = 9; s >= 0; s -= 1) { const p = archPt(1, s / 10); pts.push(new THREE.Vector3(p.x, p.y, z)); }
      addMesh(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.26, 8, false), materials.cream);
      // Black-and-gold pyramid structural tie-beam & angled struts fused into Gothic vault!
      addMesh(parent, new THREE.BoxGeometry(width - 1.2, 0.52, 0.62), materials.obsidian, [cx, springY + 0.3, z]);
      addMesh(parent, new THREE.BoxGeometry(width - 1.0, 0.14, 0.70), materials.gold, [cx, springY + 0.02, z]);
      [-1, 1].forEach((side) => {
        const strut = new THREE.LineCurve3(
          new THREE.Vector3(cx + side * hw * 0.68, springY + 0.4, z),
          new THREE.Vector3(cx, apexY - 0.55, z)
        );
        addMesh(parent, new THREE.TubeGeometry(strut, 1, 0.18, 6, false), materials.obsidian);
        const trim = new THREE.LineCurve3(
          new THREE.Vector3(cx + side * hw * 0.66, springY + 0.25, z + 0.14),
          new THREE.Vector3(cx, apexY - 0.72, z + 0.14)
        );
        addMesh(parent, new THREE.TubeGeometry(trim, 1, 0.055, 6, false), materials.gold);
      });
      // Gilded keystone boss
      addMesh(parent, new THREE.OctahedronGeometry(0.55, 0), materials.gold, [cx, apexY - 0.42, z]);
    }
    // Diagonal groin ribs + central gilded ridge rib
    addMesh(parent, new THREE.BoxGeometry(0.45, 0.36, depth), materials.obsidian, [cx, apexY - 0.32, cz]);
    addMesh(parent, new THREE.BoxGeometry(0.18, 0.16, depth), materials.gold, [cx, apexY - 0.52, cz]);
    for (let i = 0; i < bays; i += 1) {
      const z0 = zStart + i * bayD;
      const z1 = z0 + bayD;
      const zm = (z0 + z1) * 0.5;
      const diagA = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(cx - hw, springY, z0),
        new THREE.Vector3(cx, apexY - 0.2, zm),
        new THREE.Vector3(cx + hw, springY, z1)
      );
      const diagB = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(cx + hw, springY, z0),
        new THREE.Vector3(cx, apexY - 0.2, zm),
        new THREE.Vector3(cx - hw, springY, z1)
      );
      addMesh(parent, new THREE.TubeGeometry(diagA, 18, 0.19, 7, false), materials.grey);
      addMesh(parent, new THREE.TubeGeometry(diagB, 18, 0.19, 7, false), materials.grey);
      addMesh(parent, new THREE.OctahedronGeometry(0.44, 0), materials.gold, [cx, apexY - 0.38, zm]);
    }
  }

  function loadSculptedGeometry(name, onReady) {
    fetch(ASSET + name + '.bin')
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const header = new Uint32Array(buf, 0, 2);
        const numVerts = header[0];
        const numIndices = header[1];
        let offset = 8;
        const pos = new Float32Array(buf, offset, numVerts * 3); offset += numVerts * 12;
        const nrm = new Float32Array(buf, offset, numVerts * 3); offset += numVerts * 12;
        const col = new Float32Array(buf, offset, numVerts * 3); offset += numVerts * 12;
        const idx = new Uint32Array(buf, offset, numIndices);
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geom.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geom.setIndex(new THREE.BufferAttribute(idx, 1));
        geom.computeBoundingSphere();
        onReady(geom);
      })
      .catch(() => {});
  }

  function createPyramid(sceneRoot, sceneEl) {
    const renderer = sceneEl && sceneEl.renderer;
    const envMap = createCathedralEnvMap(renderer);
    const loader = new THREE.TextureLoader();

    const textures = {
      grey: loadTexture(loader, 'limestone-grey.png', [3, 2]),
      greyNrm: loadTexture(loader, 'limestone-grey-nrm.png', [3, 2], true),
      cream: loadTexture(loader, 'limestone-cream.png', [3, 2]),
      creamNrm: loadTexture(loader, 'limestone-cream-nrm.png', [3, 2], true),
      extCream: loadTexture(loader, 'limestone-cream.png', [16, 12]),
      extCreamNrm: loadTexture(loader, 'limestone-cream-nrm.png', [16, 12], true),
      travertine: loadTexture(loader, 'travertine.png', [2, 2]),
      travertineNrm: loadTexture(loader, 'travertine-nrm.png', [2, 2], true),
      slate: loadTexture(loader, 'slate-gold.png', [5, 5]),
      slateRough: loadTexture(loader, 'slate-gold-rough.png', [5, 5], true),
      slateMetal: loadTexture(loader, 'slate-gold-metal.png', [5, 5], true),
      dome: loadTexture(loader, 'dome-geometry.png', [1, 1]),
      gold: loadTexture(loader, 'gold-brushed.png', [2, 2]),
      goldNrm: loadTexture(loader, 'gold-brushed-nrm.png', [2, 2], true),
      obsidian: loadTexture(loader, 'obsidian.png', [2, 2]),
      obsidianNrm: loadTexture(loader, 'obsidian-nrm.png', [2, 2], true),
      alabaster: loadTexture(loader, 'alabaster.png', [3, 5]),
      alabasterNrm: loadTexture(loader, 'alabaster-nrm.png', [3, 5], true),
      gothic: loadTexture(loader, 'gothic-wall.png', [2, 1]),
      gothicNrm: loadTexture(loader, 'gothic-wall-nrm.png', [2, 1], true),
      wings: loadTexture(loader, 'winged-relief.png', [1, 1]),
      wingsNrm: loadTexture(loader, 'winged-relief-nrm.png', [1, 1], true)
    };

    const plates = {};
    config.QUOTATIONS.forEach((quote) => {
      plates[quote.id] = loadTexture(loader, quote.plate, [1, 1]);
      plates[quote.id].wrapS = THREE.ClampToEdgeWrapping;
      plates[quote.id].wrapT = THREE.ClampToEdgeWrapping;
    });

    const azureGlowTex = createGlowTexture('rgba(195,244,255,0.95)', 'rgba(56,198,255,0.38)');
    const goldGlowTex = createGlowTexture('rgba(255,244,205,0.9)', 'rgba(242,196,94,0.28)');

    const std = (opts) => new THREE.MeshStandardMaterial(Object.assign({ envMap, envMapIntensity: 0.7 }, opts));
    const materials = {
      grey: std({ map: textures.grey, normalMap: textures.greyNrm, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.88, metalness: 0.04 }),
      cream: std({ map: textures.cream, normalMap: textures.creamNrm, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.82, metalness: 0.04 }),
      extCream: std({ map: textures.extCream, normalMap: textures.extCreamNrm, normalScale: new THREE.Vector2(1.15, 1.15), roughness: 0.84, metalness: 0.05 }),
      travertine: std({ map: textures.travertine, normalMap: textures.travertineNrm, normalScale: new THREE.Vector2(0.95, 0.95), roughness: 0.78, metalness: 0.05 }),
      slate: std({
        map: textures.slate,
        roughnessMap: textures.slateRough,
        metalnessMap: textures.slateMetal,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 1.55
      }),
      pool: std({ color: 0x090b0f, roughness: 0.05, metalness: 0.88, envMapIntensity: 2.1 }),
      dome: std({
        map: textures.dome,
        emissiveMap: textures.dome,
        emissive: new THREE.Color(0xcfa34c),
        emissiveIntensity: 0.28,
        roughness: 0.42,
        metalness: 0.35,
        side: THREE.BackSide,
        envMapIntensity: 1.1
      }),
      gold: std({
        map: textures.gold,
        normalMap: textures.goldNrm,
        normalScale: new THREE.Vector2(0.45, 0.45),
        color: 0xf4d68c,
        roughness: 0.24,
        metalness: 0.92,
        envMapIntensity: 1.9
      }),
      obsidian: std({
        map: textures.obsidian,
        normalMap: textures.obsidianNrm,
        normalScale: new THREE.Vector2(0.55, 0.55),
        color: 0x1c1e24,
        roughness: 0.16,
        metalness: 0.48,
        envMapIntensity: 1.45
      }),
      portalVoid: new THREE.MeshBasicMaterial({ color: 0x070709 }),
      alabaster: std({
        map: textures.alabaster,
        normalMap: textures.alabasterNrm,
        normalScale: new THREE.Vector2(0.75, 0.75),
        emissive: new THREE.Color(0x3a2e1c),
        emissiveIntensity: 0.08,
        roughness: 0.68,
        metalness: 0.04,
        side: THREE.DoubleSide
      }),
      gothic: std({ map: textures.gothic, normalMap: textures.gothicNrm, normalScale: new THREE.Vector2(1.35, 1.35), roughness: 0.86, metalness: 0.04 }),
      wings: std({ map: textures.wings, normalMap: textures.wingsNrm, normalScale: new THREE.Vector2(1.45, 1.45), roughness: 0.78, metalness: 0.12 }),
      sculptedStone: std({ color: 0xa49c8e, vertexColors: true, roughness: 0.88, metalness: 0.04, envMapIntensity: 0.55 }),
      azure: new THREE.MeshBasicMaterial({ color: 0x56d8ff, fog: false }),
      beam: new THREE.MeshBasicMaterial({ color: 0x62deff, transparent: true, opacity: 0.92, fog: false }),
      godRay: createGodRayMaterial(0xf6d586, 0.10),
      godRayStrong: createGodRayMaterial(0xfae09b, 0.13),
      sieveCurtain: createSieveCurtainMaterial()
    };

    const S = config.PYRAMID.scale || 1;
    const root = new THREE.Group();
    root.position.set(config.PYRAMID.origin.x, config.PYRAMID.origin.y, config.PYRAMID.origin.z);
    root.scale.setScalar(S);
    sceneRoot.add(root);

    const interactives = [];
    const animated = {
      astrolabeOuter: null,
      astrolabeMid: null,
      astrolabeInner: null,
      scaleBeam: null,
      beams: [],
      chimneyNodes: [],
      switches: [],
      silencePlate: null,
      maatPortal: null,
      sieveGate: null,
      slideCurve: null
    };
    const state = logic.createState();

    // Sculpted statue anchors (filled asynchronously as binary meshes arrive)
    const impAnchors = [];
    const grotesqueAnchors = [];
    function placeImp(parent, position, rotationY, scaleVal) {
      const anchor = new THREE.Group();
      anchor.position.set(position[0], position[1], position[2]);
      anchor.rotation.y = rotationY || 0;
      anchor.scale.setScalar(scaleVal || 2.1);
      parent.add(anchor);
      impAnchors.push(anchor);
      return anchor;
    }
    function placeGrotesque(parent, position, rotationY, scaleVal) {
      const anchor = new THREE.Group();
      anchor.position.set(position[0], position[1], position[2]);
      anchor.rotation.y = rotationY || 0;
      anchor.scale.setScalar(scaleVal || 1.65);
      parent.add(anchor);
      grotesqueAnchors.push(anchor);
      return anchor;
    }

    loadSculptedGeometry('lincoln-imp', (geom) => {
      impAnchors.forEach((a) => a.add(new THREE.Mesh(geom, materials.sculptedStone)));
    });
    loadSculptedGeometry('grotesque', (geom) => {
      grotesqueAnchors.forEach((a) => a.add(new THREE.Mesh(geom, materials.sculptedStone)));
    });

    // =========================================================================
    // 1. MONUMENTAL EXTERIOR PYRAMID, CITADEL PLINTH & CEREMONIAL CAUSEWAY
    // =========================================================================
    const exteriorGroup = new THREE.Group();
    root.add(exteriorGroup);

    const plazaR = config.PYRAMID.plazaRadius / S;
    const localHalf = config.PYRAMID.halfBase / S;
    const localHeight = config.PYRAMID.height / S;

    // Deep tapered stone citadel base so terrace never floats above canyon hills
    addMesh(exteriorGroup, new THREE.CylinderGeometry(plazaR, plazaR + 22, 42, 48), materials.grey, [0, -21.2, 0]);
    addMesh(exteriorGroup, new THREE.CylinderGeometry(plazaR - 1.5, plazaR, 1.2, 48), materials.extCream, [0, -0.4, 0]);
    // Grand ceremonial approach causeway & sunken mirror-black reflection basin
    addMesh(exteriorGroup, new THREE.BoxGeometry(34, 0.8, 92), materials.grey, [0, 0.2, 114]);
    addMesh(exteriorGroup, new THREE.BoxGeometry(20, 0.45, 72), materials.gold, [0, 0.56, 114]);
    addMesh(exteriorGroup, new THREE.BoxGeometry(18.6, 0.52, 70.5), materials.pool, [0, 0.62, 114]);
    // Twin colonnade of fluted obsidian-and-gold obelisks flanking the causeway
    for (let i = 0; i < 6; i += 1) {
      const z = 84 + i * 12;
      [-15.5, 15.5].forEach((x) => {
        addMesh(exteriorGroup, new THREE.BoxGeometry(2.6, 1.4, 2.6), materials.grey, [x, 0.7, z]);
        addMesh(exteriorGroup, new THREE.CylinderGeometry(0.55, 0.92, 12.5, 4), materials.obsidian, [x, 7.6, z], [0, Math.PI / 4, 0]);
        addMesh(exteriorGroup, new THREE.ConeGeometry(0.58, 1.8, 4), materials.gold, [x, 14.7, z], [0, Math.PI / 4, 0]);
        addMesh(exteriorGroup, new THREE.BoxGeometry(1.7, 0.24, 1.7), materials.gold, [x, 1.45, z]);
      });
    }

    // Stepped / battered 10-tier monumental limestone pyramid shell (truncated at apex oculus!)
    const tiers = 10;
    const tierH = (localHeight - 10) / tiers;
    for (let i = 0; i < tiers; i += 1) {
      const y0 = i * tierH;
      const y1 = y0 + tierH;
      const rBot = localHalf * (1 - y0 / localHeight) * Math.SQRT2;
      const rTop = localHalf * (1 - y1 / localHeight) * Math.SQRT2 * 0.985;
      addMesh(exteriorGroup, new THREE.CylinderGeometry(rTop, rBot, tierH, 4, 1), materials.extCream, [0, y0 + tierH * 0.5, 0], [0, Math.PI / 4, 0]);
      // Fine architectural shadow-reveal gold-and-obsidian stringcourse at every second tier
      if (i % 2 === 1) {
        addMesh(exteriorGroup, new THREE.CylinderGeometry(rTop * 1.006, rTop * 1.012, 0.7, 4, 1), materials.obsidian, [0, y1 - 0.35, 0], [0, Math.PI / 4, 0]);
        addMesh(exteriorGroup, new THREE.CylinderGeometry(rTop * 1.009, rTop * 1.009, 0.22, 4, 1), materials.gold, [0, y1, 0], [0, Math.PI / 4, 0]);
      }
    }
    // Four colossal gilded corner buttress ribs rising to the crown
    for (let c = 0; c < 4; c += 1) {
      const a = c * Math.PI * 0.5 + Math.PI * 0.25;
      const p0 = new THREE.Vector3(Math.cos(a) * localHalf * 1.40, 0, Math.sin(a) * localHalf * 1.40);
      const p1 = new THREE.Vector3(Math.cos(a) * 10.5, localHeight - 9, Math.sin(a) * 10.5);
      addMesh(exteriorGroup, new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 1, 1.45, 6, false), materials.grey);
      const p0g = p0.clone().multiplyScalar(1.012);
      const p1g = p1.clone().multiplyScalar(1.04);
      addMesh(exteriorGroup, new THREE.TubeGeometry(new THREE.LineCurve3(p0g, p1g), 1, 0.42, 6, false), materials.gold);
    }
    // Truncated Open Gilded Benben Capstone Crown (frames the open chimney oculus!)
    addMesh(exteriorGroup, new THREE.CylinderGeometry(7.8, 12.6, 10.5, 4, 1, true), materials.gold, [0, localHeight - 4.8, 0], [0, Math.PI / 4, 0]);
    addMesh(exteriorGroup, new THREE.TorusGeometry(7.8, 0.65, 8, 4), materials.gold, [0, localHeight + 0.4, 0], [Math.PI / 2, 0, Math.PI / 4]);

    // Monumental Battered Pylon Entrance Porch on +Z face (replaces crude black box!)
    [-12.5, 12.5].forEach((x) => {
      addMesh(exteriorGroup, new THREE.CylinderGeometry(5.0, 6.8, 26, 4), materials.grey, [x, 13, 75.5], [0, Math.PI / 4, 0]);
      addMesh(exteriorGroup, new THREE.BoxGeometry(8.6, 0.75, 8.6), materials.gold, [x, 26.2, 75.5]);
      addMesh(exteriorGroup, new THREE.BoxGeometry(9.2, 1.2, 9.2), materials.obsidian, [x, 27.1, 75.5]);
    });
    // Spanning lintel bridge + deeply recessed Gothic-Egyptian pointed entrance portal
    addMesh(exteriorGroup, new THREE.BoxGeometry(24, 6.5, 9.5), materials.grey, [0, 21.8, 74.5]);
    addMesh(exteriorGroup, new THREE.BoxGeometry(25.2, 0.55, 10.2), materials.gold, [0, 25.2, 74.5]);
    buildRecessedPortal(exteriorGroup, materials, [0, 0.4, 77.6], [0, 0, 0], 13.5, 18.2, { outerMat: materials.cream, innerMat: materials.gold });
    buildFramedInscription(exteriorGroup, plates.threshold, materials, [0, 21.8, 79.4], [0, 0, 0], 21);

    // =========================================================================
    // 2. CATHEDRAL-PYRAMID NAVE & THRESHOLD (CONCEPT ART #1)
    // =========================================================================
    const naveGroup = new THREE.Group();
    root.add(naveGroup);
    // Floor + solid side walls + sealed pointed vaulted ceiling (z: 14..56, x: -20..20)
    addMesh(naveGroup, new THREE.BoxGeometry(40.8, 0.6, 44), materials.slate, [0, 0.1, 35]);
    addMesh(naveGroup, new THREE.BoxGeometry(0.8, 21, 44), materials.gothic, [-20.2, 10.5, 35]);
    addMesh(naveGroup, new THREE.BoxGeometry(0.8, 21, 44), materials.gothic, [20.2, 10.5, 35]);
    // Sealed entrance back wall (z = 56.2) with portal opening
    addMesh(naveGroup, new THREE.BoxGeometry(41, 32, 0.8), materials.gothic, [0, 16, 56.4]);
    buildRecessedPortal(naveGroup, materials, [0, 0.4, 55.6], [0, Math.PI, 0], 12, 16, { outerMat: materials.grey, innerMat: materials.gold });
    // Sealed rood screen far wall (z = 13.8)
    addMesh(naveGroup, new THREE.BoxGeometry(41, 32, 0.8), materials.gothic, [0, 16, 13.8]);
    // True curved Gothic pointed barrel vault ceiling (100% enclosed, zero sky leaks!)
    buildPointedVaultCeiling(naveGroup, materials.grey, 40.4, 43.2, 20.4, 31.2, 0, 35);
    buildVaultRibsAndBeams(naveGroup, materials, 40.2, 42.0, 20.4, 31.0, 0, 35, 5);

    // Clustered Gothic piers + multi-order pointed lancet side arcades + angled volumetric god-rays
    for (let i = 0; i <= 5; i += 1) {
      const z = 17 + i * 7.6;
      buildClusteredPier(naveGroup, materials, -17.6, 0.4, z, 20.2, 0.74);
      buildClusteredPier(naveGroup, materials, 17.6, 0.4, z, 20.2, 0.74);
      if (i < 5) {
        const zm = z + 3.8;
        buildRecessedPortal(naveGroup, materials, [-19.4, 0.4, zm], [0, Math.PI / 2, 0], 5.8, 15.2, { outerMat: materials.grey, innerMat: materials.cream, backingMat: materials.obsidian });
        buildRecessedPortal(naveGroup, materials, [19.4, 0.4, zm], [0, -Math.PI / 2, 0], 5.8, 15.2, { outerMat: materials.grey, innerMat: materials.cream, backingMat: materials.obsidian });
        // Diagonal golden volumetric sunbeams streaming from left clerestory into the nave
        addGodRay(naveGroup, materials.godRay, [-4.5, 13.8, zm], [0.12, 0, -0.58], 1.2, 3.6, 28);
      }
    }
    // Central gold-bordered nave runner inlay accent
    addMesh(naveGroup, new THREE.BoxGeometry(0.18, 0.08, 41), materials.gold, [-4.2, 0.42, 35]);
    addMesh(naveGroup, new THREE.BoxGeometry(0.18, 0.08, 41), materials.gold, [4.2, 0.42, 35]);

    // Hero floating black-and-gold octahedron switch in central nave (azure raycast target!)
    const naveSwitch = buildOctahedronSwitch(materials, azureGlowTex, { kind: 'nave' }, 1.25);
    naveSwitch.position.set(0, 10.2, 34);
    naveGroup.add(naveSwitch);
    interactives.push(naveSwitch);
    animated.switches.push(naveSwitch);

    // Sculpted Lincoln Imp perched high on right Gothic pier corbel!
    addMesh(naveGroup, new THREE.BoxGeometry(2.6, 0.55, 2.6), materials.cream, [15.4, 13.1, 35]);
    addMesh(naveGroup, new THREE.BoxGeometry(2.8, 0.16, 2.8), materials.gold, [15.4, 13.42, 35]);
    placeImp(naveGroup, [15.4, 14.3, 35], -0.95, 2.2);

    // Engraved gold-serif rood-screen frieze: WHERE MIND AND DESIRE END, IN THAT DARKNESS...
    buildFramedInscription(naveGroup, plates.vestibule, materials, [0, 16.4, 14.6], [0, 0, 0], 28);

    // Tier I Prime & Composite Recessed Gothic Portals along the rood screen (z = 14.5)
    config.GATES.forEach((gate, idx) => {
      const x = -14.5 + idx * 5.8;
      buildRecessedPortal(naveGroup, materials, [x, 0.4, 14.5], [0, 0, 0], 4.2, 10.6, {
        outerMat: materials.grey,
        innerMat: gate.prime ? materials.gold : materials.cream,
        azureRim: false
      });
      // Subtle gold dot-constellation above each gate encoding its integer n
      const cols = Math.min(gate.n, 5);
      for (let d = 0; d < gate.n; d += 1) {
        const row = Math.floor(d / cols);
        const col = d % cols;
        addMesh(
          naveGroup,
          new THREE.SphereGeometry(0.11, 8, 8),
          materials.gold,
          [x + (col - (cols - 1) * 0.5) * 0.52, 11.7 + row * 0.52, 14.9]
        );
      }
      const trigger = addMesh(naveGroup, new THREE.BoxGeometry(4.0, 10.0, 1.4), new THREE.MeshBasicMaterial({ visible: false }), [x, 5.4, 14.8]);
      trigger.userData.switch = { kind: 'gate', id: gate.id };
      trigger.userData.hit = true;
      interactives.push(trigger);
    });

    // =========================================================================
    // 3. FLOODED AQUEDUCT SLIDE (ENCLOSED EASTERN WING, x: 22..44, z: 14..54)
    // =========================================================================
    const aqGroup = new THREE.Group();
    root.add(aqGroup);
    addMesh(aqGroup, new THREE.BoxGeometry(22.4, 0.6, 40.4), materials.slate, [33, 0.1, 34]);
    addMesh(aqGroup, new THREE.BoxGeometry(0.8, 14.4, 40.4), materials.cream, [21.8, 7.2, 34]);
    addMesh(aqGroup, new THREE.BoxGeometry(0.8, 14.4, 40.4), materials.cream, [44.2, 7.2, 34]);
    addMesh(aqGroup, new THREE.BoxGeometry(22.4, 14.4, 0.8), materials.cream, [33, 7.2, 13.8]);
    addMesh(aqGroup, new THREE.BoxGeometry(22.4, 14.4, 0.8), materials.cream, [33, 7.2, 54.2]);
    buildPointedVaultCeiling(aqGroup, materials.grey, 22.2, 40.4, 11.5, 16.2, 33, 34);
    buildFramedInscription(aqGroup, plates.aqueduct, materials, [33, 10.4, 14.6], [0, 0, 0], 17);
    const slideCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(26, 3.2, 49),
      new THREE.Vector3(38, 3.8, 40),
      new THREE.Vector3(39, 3.0, 26),
      new THREE.Vector3(28, 2.4, 18),
      new THREE.Vector3(26, 3.0, 32)
    ]);
    addMesh(aqGroup, new THREE.TubeGeometry(slideCurve, 64, 1.8, 12, false), materials.obsidian);
    addMesh(aqGroup, new THREE.TubeGeometry(slideCurve, 64, 0.12, 6, false), materials.gold, [0, 1.75, 0]);
    animated.slideCurve = slideCurve;

    // =========================================================================
    // 4. SIEVE OF LIGHT COLONNADE (CONCEPT ART #4, x: -18..18, z: -22..12)
    // =========================================================================
    const sieveGroup = new THREE.Group();
    root.add(sieveGroup);
    addMesh(sieveGroup, new THREE.BoxGeometry(36.8, 0.6, 34.8), materials.slate, [0, 0.1, -5]);
    addMesh(sieveGroup, new THREE.BoxGeometry(36.8, 0.8, 34.8), materials.obsidian, [0, 26.2, -5]);
    addMesh(sieveGroup, new THREE.BoxGeometry(0.8, 26.4, 34.8), materials.travertine, [-18.2, 13.2, -5]);
    addMesh(sieveGroup, new THREE.BoxGeometry(0.8, 26.4, 34.8), materials.travertine, [18.2, 13.2, -5]);
    addMesh(sieveGroup, new THREE.BoxGeometry(36.8, 26.4, 0.8), materials.travertine, [0, 13.2, 12.2]);
    addMesh(sieveGroup, new THREE.BoxGeometry(36.8, 26.4, 0.8), materials.travertine, [0, 13.2, -22.2]);
    // Coffered cream-and-gold ceiling beams + warm recessed skylight slots
    for (let i = 0; i <= 6; i += 1) {
      const z = -20 + i * 5.2;
      addMesh(sieveGroup, new THREE.BoxGeometry(36, 1.2, 0.9), materials.travertine, [0, 25.4, z]);
      addMesh(sieveGroup, new THREE.BoxGeometry(36, 0.18, 1.0), materials.gold, [0, 24.75, z]);
      // Side travertine wall pilasters
      [-17.4, 17.4].forEach((x) => {
        addMesh(sieveGroup, new THREE.BoxGeometry(1.1, 25, 1.2), materials.cream, [x, 12.8, z]);
        addMesh(sieveGroup, new THREE.BoxGeometry(1.3, 0.28, 1.4), materials.gold, [x, 24.2, z]);
      });
    }
    // Double colonnade of monumental fluted black-obsidian columns with gilded capitals & plinths
    for (let row = 0; row < 6; row += 1) {
      const z = 8 - row * 5.2;
      [-10.8, 10.8].forEach((x) => {
        addMesh(sieveGroup, new THREE.BoxGeometry(3.0, 1.1, 3.0), materials.travertine, [x, 0.85, z]);
        addMesh(sieveGroup, new THREE.BoxGeometry(2.6, 0.26, 2.6), materials.gold, [x, 1.52, z]);
        addMesh(sieveGroup, new THREE.CylinderGeometry(0.92, 1.08, 22.0, 16), materials.obsidian, [x, 12.6, z]);
        addMesh(sieveGroup, new THREE.TorusGeometry(0.98, 0.11, 8, 20), materials.gold, [x, 23.4, z], [Math.PI / 2, 0, 0]);
        addMesh(sieveGroup, new THREE.CylinderGeometry(1.55, 0.96, 1.15, 12), materials.gold, [x, 24.1, z]);
      });
      // Angled volumetric golden sunbeams streaming across the obsidian colonnade
      addGodRay(sieveGroup, materials.godRayStrong, [-3.2, 14.5, z - 1.2], [0.08, 0, -0.52], 0.9, 2.9, 27);
    }
    // Four floating black-and-gold Prism-Tap Octahedron switches (primes 2, 3, 5, 7)
    config.SIEVE_PRIMES.forEach((prime, idx) => {
      const positions = [
        [-5.6, 8.6, 2.0],
        [0.0, 9.2, -1.5],
        [5.6, 8.6, 2.0],
        [0.0, 8.4, -8.5]
      ];
      const tap = buildOctahedronSwitch(materials, azureGlowTex, { kind: 'sieve', prime }, 0.95);
      tap.position.set(positions[idx][0], positions[idx][1], positions[idx][2]);
      sieveGroup.add(tap);
      interactives.push(tap);
      animated.switches.push(tap);
    });
    // Soft luminous shader-faded golden Prime-Sieve curtains
    config.SIEVE_BEAMS.forEach((n, idx) => {
      const x = -8.4 + (idx % 7) * 2.8;
      const z = -6.0 - Math.floor(idx / 7) * 6.5;
      const curtain = new THREE.Group();
      addMesh(curtain, new THREE.PlaneGeometry(1.35, 23.5), materials.sieveCurtain, [0, 12.2, 0]);
      addMesh(curtain, new THREE.PlaneGeometry(1.35, 23.5), materials.sieveCurtain, [0, 12.2, 0], [0, Math.PI / 2, 0]);
      curtain.position.set(x, 0, z);
      curtain.userData.sieveBeam = n;
      sieveGroup.add(curtain);
      animated.beams.push(curtain);
    });
    // Far gilded portal & engraved inscription: A SPIRIT IS A LOGIC THAT LIVES
    const sievePortal = buildRecessedPortal(sieveGroup, materials, [0, 0.4, -21.5], [0, 0, 0], 9.2, 15.2, { outerMat: materials.cream, innerMat: materials.gold });
    animated.sieveGate = sievePortal.group;
    buildFramedInscription(sieveGroup, plates.sieve, materials, [0, 18.8, -21.4], [0, 0, 0], 24);

    // =========================================================================
    // 5. HALL OF MA'AT (CONCEPT ART #5, x: -22..22, y: 0..30, z: -60..-24)
    // =========================================================================
    const maatGroup = new THREE.Group();
    root.add(maatGroup);
    // Fully enclosed monumental hall: matte-black gold-inlaid floor & coffered black-gold ceiling
    addMesh(maatGroup, new THREE.BoxGeometry(44.8, 0.6, 36.8), materials.slate, [0, 0.1, -42]);
    addMesh(maatGroup, new THREE.BoxGeometry(44.8, 0.8, 36.8), materials.obsidian, [0, 30.2, -42]);
    // Warm cream travertine enclosure walls
    addMesh(maatGroup, new THREE.BoxGeometry(0.8, 30.4, 36.8), materials.travertine, [-22.2, 15.2, -42]);
    addMesh(maatGroup, new THREE.BoxGeometry(0.8, 30.4, 36.8), materials.travertine, [22.2, 15.2, -42]);
    addMesh(maatGroup, new THREE.BoxGeometry(44.8, 30.4, 0.8), materials.travertine, [0, 15.2, -23.8]);
    addMesh(maatGroup, new THREE.BoxGeometry(44.8, 30.4, 0.8), materials.travertine, [0, 15.2, -60.2]);

    // Coffered matte-black & brushed-gold ceiling grid
    for (let i = 0; i <= 4; i += 1) {
      const z = -58 + i * 8;
      addMesh(maatGroup, new THREE.BoxGeometry(44, 1.1, 0.9), materials.obsidian, [0, 29.4, z]);
      addMesh(maatGroup, new THREE.BoxGeometry(44, 0.16, 1.02), materials.gold, [0, 28.8, z]);
    }
    [-11, 0, 11].forEach((x) => {
      addMesh(maatGroup, new THREE.BoxGeometry(0.9, 1.1, 36), materials.obsidian, [x, 29.4, -42]);
      addMesh(maatGroup, new THREE.BoxGeometry(1.02, 0.16, 36), materials.gold, [x, 28.8, -42]);
    });

    // Monumental Carved Winged Bas-Relief Panels framed by fluted obsidian pilasters on side & back walls!
    [-1, 1].forEach((side) => {
      const wx = side * 21.6;
      const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      for (let b = 0; b < 3; b += 1) {
        const bz = -30 - b * 11.5;
        // Carved winged bas-relief panel
        addMesh(maatGroup, new THREE.PlaneGeometry(9.6, 14.5), materials.wings, [wx, 14.5, bz], [0, rotY, 0]);
        // Flanking obsidian pilasters with gold trim
        addMesh(maatGroup, new THREE.BoxGeometry(0.95, 29, 1.2), materials.obsidian, [side * 21.5, 14.8, bz - 5.75]);
        addMesh(maatGroup, new THREE.BoxGeometry(1.12, 0.3, 1.4), materials.gold, [side * 21.5, 27.6, bz - 5.75]);
      }
      addMesh(maatGroup, new THREE.BoxGeometry(0.95, 29, 1.2), materials.obsidian, [side * 21.5, 14.8, -24.5]);
      // Horizontal gold cornice & dado bands
      addMesh(maatGroup, new THREE.BoxGeometry(0.5, 0.25, 36), materials.gold, [side * 21.5, 25.5, -42]);
      addMesh(maatGroup, new THREE.BoxGeometry(0.5, 0.25, 36), materials.gold, [side * 21.5, 4.2, -42]);
    });
    // Monumental carved winged relief spanning the upper far wall above the three portals
    addMesh(maatGroup, new THREE.PlaneGeometry(34, 11.5), materials.wings, [0, 21.8, -59.55]);

    // Stepped octagonal obsidian-and-gold mandala dais beneath the colossal Balance Scale
    addMesh(maatGroup, new THREE.CylinderGeometry(8.2, 9.2, 0.7, 8), materials.obsidian, [0, 0.55, -45]);
    addMesh(maatGroup, new THREE.TorusGeometry(8.6, 0.14, 8, 32), materials.gold, [0, 0.92, -45], [Math.PI / 2, 0, 0]);
    addMesh(maatGroup, new THREE.CylinderGeometry(4.4, 5.2, 0.65, 8), materials.obsidian, [0, 1.2, -45]);
    addMesh(maatGroup, new THREE.TorusGeometry(4.6, 0.12, 8, 32), materials.gold, [0, 1.54, -45], [Math.PI / 2, 0, 0]);

    // Colossal Brushed-Gold Balance Scale (Hero Centerpiece!)
    const scaleBase = new THREE.Group();
    scaleBase.position.set(0, 1.5, -45);
    // Fluted gilded central pillar + ornamental crown finial
    addMesh(scaleBase, new THREE.CylinderGeometry(0.52, 0.88, 17.5, 16), materials.gold, [0, 8.75, 0]);
    addMesh(scaleBase, new THREE.TorusGeometry(0.92, 0.16, 8, 24), materials.gold, [0, 1.2, 0], [Math.PI / 2, 0, 0]);
    addMesh(scaleBase, new THREE.TorusGeometry(0.75, 0.14, 8, 24), materials.gold, [0, 17.4, 0], [Math.PI / 2, 0, 0]);
    addMesh(scaleBase, new THREE.OctahedronGeometry(1.15, 0), materials.gold, [0, 19.2, 0]);
    addMesh(scaleBase, new THREE.ConeGeometry(0.32, 2.2, 8), materials.gold, [0, 21.0, 0]);

    // Oscillating balance beam with decorative gold filigree struts, brass rings, & black-gold crystal plumb-bobs!
    const scaleBeam = new THREE.Group();
    scaleBeam.position.set(0, 17.5, 0);
    addMesh(scaleBeam, new THREE.BoxGeometry(22.0, 0.44, 0.44), materials.gold, [0, 0, 0]);
    addMesh(scaleBeam, new THREE.TorusGeometry(1.65, 0.12, 8, 32), materials.gold, [0, 0.2, 0]);
    [-1, 1].forEach((side) => {
      // Tapered spear finials at beam tips
      addMesh(scaleBeam, new THREE.ConeGeometry(0.32, 1.6, 8), materials.gold, [side * 11.7, 0, 0], [0, 0, -side * Math.PI / 2]);
      // Filigree diagonal truss strut
      const strut = new THREE.LineCurve3(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(side * 9.8, 0.1, 0));
      addMesh(scaleBeam, new THREE.TubeGeometry(strut, 1, 0.08, 6, false), materials.gold);
      // Suspension hanger + twin brass balance rings + faceted black-and-gold plumb-bob!
      const px = side * 9.8;
      addMesh(scaleBeam, new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), materials.gold, [px, -1.8, 0]);
      addMesh(scaleBeam, new THREE.TorusGeometry(2.35, 0.12, 10, 36), materials.gold, [px, -5.0, 0], [Math.PI / 2, 0, 0]);
      addMesh(scaleBeam, new THREE.TorusGeometry(1.85, 0.07, 8, 32), materials.gold, [px, -5.0, 0]);
      // Triple golden chains from hanger to ring
      for (let c = 0; c < 3; c += 1) {
        const ca = (c / 3) * Math.PI * 2;
        const ch = new THREE.LineCurve3(
          new THREE.Vector3(px, -3.5, 0),
          new THREE.Vector3(px + Math.cos(ca) * 2.3, -5.0, Math.sin(ca) * 2.3)
        );
        addMesh(scaleBeam, new THREE.TubeGeometry(ch, 1, 0.04, 6, false), materials.gold);
      }
      // Faceted obsidian & gold crystal plumb-bob suspended below the brass ring
      addMesh(scaleBeam, new THREE.ConeGeometry(1.05, 2.8, 6), materials.obsidian, [px, -7.8, 0], [Math.PI, 0, 0]);
      addMesh(scaleBeam, new THREE.ConeGeometry(1.05, 1.2, 6), materials.gold, [px, -5.8, 0]);
      addMesh(scaleBeam, new THREE.TorusGeometry(1.06, 0.07, 6, 12), materials.gold, [px, -6.4, 0], [Math.PI / 2, 0, 0]);
    });
    scaleBase.add(scaleBeam);
    maatGroup.add(scaleBase);
    animated.scaleBeam = scaleBeam;

    // Three Monumental Recessed Pointed Portals on the far wall (z = -59.5); central true portal softly glowing azure!
    [-12.2, 0, 12.2].forEach((x, idx) => {
      const isCenter = idx === 1;
      const portal = buildRecessedPortal(maatGroup, materials, [x, 0.4, -59.5], [0, 0, 0], isCenter ? 8.0 : 6.8, isCenter ? 15.6 : 13.8, {
        outerMat: materials.grey,
        innerMat: isCenter ? materials.gold : materials.cream,
        azureRim: isCenter,
        azureHidden: false
      });
      if (isCenter) animated.maatPortal = portal.azureRim;
    });

    // Four Floating Black-and-Gold Outlier Counterweight Switches
    config.MAAT_OUTLIERS.forEach((id, idx) => {
      const ox = [-11.5, -4.6, 4.6, 11.5][idx];
      const oy = [8.8, 10.6, 9.6, 11.4][idx];
      const oz = [-35.5, -37.2, -37.2, -35.5][idx];
      const sw = buildOctahedronSwitch(materials, azureGlowTex, { kind: 'outlier', id }, 0.82);
      sw.position.set(ox, oy, oz);
      maatGroup.add(sw);
      interactives.push(sw);
      animated.switches.push(sw);
    });

    // Golden overhead skylight shafts illuminating the balance scale
    addGodRay(maatGroup, materials.godRay, [-5, 16, -45], [0.06, 0, -0.22], 1.4, 4.2, 28);
    addGodRay(maatGroup, materials.godRay, [5, 16, -45], [0.06, 0, 0.22], 1.4, 4.2, 28);

    // Sculpted Lincoln Imp perched high on right wall corbel gazing toward the outlier weights
    addMesh(maatGroup, new THREE.BoxGeometry(2.4, 0.5, 2.4), materials.cream, [19.8, 16.5, -40]);
    placeImp(maatGroup, [19.8, 17.6, -40], -1.35, 2.0);

    // Engraved inscriptions: BY LOVE IT PERCEIVES (above scale) + WITHIN THAT SILENCE YOU ARE FREE (central portal)
    buildFramedInscription(maatGroup, plates.maat, materials, [0, 26.8, -59.2], [0, 0, 0], 24);
    const silence = buildFramedInscription(maatGroup, plates.silence, materials, [0, 17.4, -59.1], [0, 0, 0], 17);
    silence.visible = false;
    animated.silencePlate = silence;

    // =========================================================================
    // 6. QUIET CROSSING ALCOVE (CONCEPT ART #3, x: 24..46, y: 10..32, z: -36..-8)
    // =========================================================================
    const crossGroup = new THREE.Group();
    root.add(crossGroup);
    // Fully enclosed vaulted Gothic limestone sanctuary (ZERO intersecting walls!)
    addMesh(crossGroup, new THREE.BoxGeometry(22.8, 0.6, 28.8), materials.cream, [35, 10.1, -22]);
    addMesh(crossGroup, new THREE.BoxGeometry(0.8, 16, 28.8), materials.gothic, [23.8, 18.0, -22]);
    addMesh(crossGroup, new THREE.BoxGeometry(0.8, 16, 28.8), materials.gothic, [46.2, 18.0, -22]);
    addMesh(crossGroup, new THREE.BoxGeometry(22.8, 22.8, 0.8), materials.gothic, [35, 21.4, -7.8]);
    addMesh(crossGroup, new THREE.BoxGeometry(22.8, 22.8, 0.8), materials.gothic, [35, 21.4, -36.2]);
    buildPointedVaultCeiling(crossGroup, materials.grey, 22.4, 28.4, 24.5, 32.4, 35, -22);
    buildVaultRibsAndBeams(crossGroup, materials, 22.0, 28.0, 24.5, 32.2, 35, -22, 3);

    // Side Gothic clustered piers & recessed blind lancets
    for (let i = 0; i <= 3; i += 1) {
      const z = -34 + i * 8.0;
      buildClusteredPier(crossGroup, materials, 25.2, 10.4, z, 14.2, 0.58);
      buildClusteredPier(crossGroup, materials, 44.8, 10.4, z, 14.2, 0.58);
    }

    // Sunken Mirror-Black Reflection Pool bordered with brushed gold & cream curb
    addMesh(crossGroup, new THREE.BoxGeometry(12.2, 0.45, 14.6), materials.gold, [35.4, 10.45, -23.5]);
    addMesh(crossGroup, new THREE.BoxGeometry(11.4, 0.50, 13.8), materials.pool, [35.4, 10.52, -23.5]);

    // Carved Foreground Gothic Column & Capital with the Sculpted Lincoln Imp gazing at the Azure Portal!
    buildClusteredPier(crossGroup, materials, 30.8, 10.4, -20.8, 6.2, 0.64);
    placeImp(crossGroup, [30.8, 17.65, -20.8], 2.02, 2.25);

    // Restrained Glowing Azure-Rimmed Pointed Gothic Portal on far wall (z = -35.4)
    buildRecessedPortal(crossGroup, materials, [35.0, 10.4, -35.4], [0, 0, 0], 7.4, 12.6, {
      outerMat: materials.grey,
      innerMat: materials.gold,
      azureRim: true
    });
    const crossingTrigger = addMesh(crossGroup, new THREE.BoxGeometry(6.8, 11.5, 1.4), new THREE.MeshBasicMaterial({ visible: false }), [35.0, 16.0, -34.8]);
    crossingTrigger.userData.switch = { kind: 'crossing-portal' };
    crossingTrigger.userData.hit = true;
    interactives.push(crossingTrigger);

    // Warm golden diagonal light beam illuminating the Lincoln Imp and reflection pool
    addGodRay(crossGroup, materials.godRay, [33.0, 21.0, -22.5], [0.18, 0, -0.42], 0.95, 3.2, 22);
    buildFramedInscription(crossGroup, plates.crossing, materials, [35.0, 25.0, -35.3], [0, 0, 0], 19);

    // =========================================================================
    // 7. CONJUNCTION ROSE-ASTROLABE VAULT (CONCEPT ART #2, y: 34..72, rotunda!)
    // =========================================================================
    const conjGroup = new THREE.Group();
    root.add(conjGroup);
    // Circular matte-black gold-inlaid rotunda floor
    addMesh(conjGroup, new THREE.CylinderGeometry(22.2, 22.2, 0.8, 36), materials.slate, [0, 34.0, 0]);
    addMesh(conjGroup, new THREE.TorusGeometry(14.5, 0.14, 8, 48), materials.gold, [0, 34.45, 0], [Math.PI / 2, 0, 0]);
    addMesh(conjGroup, new THREE.TorusGeometry(8.5, 0.12, 8, 40), materials.gold, [0, 34.45, 0], [Math.PI / 2, 0, 0]);

    // 12-Sided Weathered Grey Limestone Gothic Triforium Drum (100% enclosed circular rotunda!)
    const drumR = 20.8;
    const drumBays = 12;
    addMesh(conjGroup, new THREE.CylinderGeometry(drumR + 0.9, drumR + 0.9, 18.5, 24, 1, true), materials.gothic, [0, 43.2, 0]);
    // Make outer drum cylinder inward-facing too by adding a clean inner back wall
    const drumBackMat = materials.gothic.clone();
    drumBackMat.side = THREE.BackSide;
    addMesh(conjGroup, new THREE.CylinderGeometry(drumR + 0.75, drumR + 0.75, 18.5, 24, 1, true), drumBackMat, [0, 43.2, 0]);

    for (let i = 0; i < drumBays; i += 1) {
      const a = (i / drumBays) * Math.PI * 2;
      const aNext = ((i + 1) / drumBays) * Math.PI * 2;
      const aMid = (a + aNext) * 0.5;
      // Clustered Gothic pier at each vertex of the 12-gon
      buildClusteredPier(conjGroup, materials, Math.sin(a) * (drumR - 0.5), 34.4, Math.cos(a) * (drumR - 0.5), 17.6, 0.66);
      // Recessed Gothic triforium pointed arch bay facing inward toward center
      buildRecessedPortal(
        conjGroup,
        materials,
        [Math.sin(aMid) * (drumR - 0.1), 34.4, Math.cos(aMid) * (drumR - 0.1)],
        [0, aMid + Math.PI, 0],
        8.2,
        15.6,
        { outerMat: materials.grey, innerMat: materials.cream, backingMat: materials.obsidian }
      );
      // Sculpted 3D Gothic Grotesque Corbel Head perched beneath the dome cornice!
      placeGrotesque(
        conjGroup,
        [Math.sin(a) * (drumR - 1.35), 51.0, Math.cos(a) * (drumR - 1.35)],
        a + Math.PI,
        1.75
      );
    }
    // Moulded stone & brushed-gold circular cornice ring at base of dome
    addMesh(conjGroup, new THREE.TorusGeometry(drumR - 0.3, 0.52, 10, 48), materials.grey, [0, 52.0, 0], [Math.PI / 2, 0, 0]);
    addMesh(conjGroup, new THREE.TorusGeometry(drumR - 0.7, 0.18, 8, 48), materials.gold, [0, 52.45, 0], [Math.PI / 2, 0, 0]);

    // Soaring Matte-Black Hemispherical Dome Inlaid with Gold Geometry (NO chimney clipping!)
    const dome = addMesh(conjGroup, new THREE.SphereGeometry(drumR + 0.5, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), materials.dome, [0, 51.5, 0]);
    dome.scale.y = 0.94;
    // 12 real 3D curved brushed-gold meridian ribs arching up the interior of the black dome
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const pts = [];
      for (let s = 0; s <= 12; s += 1) {
        const phi = (s / 12) * Math.PI * 0.48;
        const r = (drumR - 0.15) * Math.cos(phi);
        const y = 51.8 + (drumR - 0.15) * 0.94 * Math.sin(phi);
        pts.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
      }
      addMesh(conjGroup, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.14, 6, false), materials.gold);
    }

    // Colossal Brushed-Gold Gothic Rose-Window Astrolabe suspended cleanly inside the dome!
    const astroCenter = [0, 58.2, 0];
    const astroOuter = new THREE.Group();
    const astroMid = new THREE.Group();
    const astroInner = new THREE.Group();
    [astroOuter, astroMid, astroInner].forEach((gr) => {
      gr.position.set(astroCenter[0], astroCenter[1], astroCenter[2]);
      gr.rotation.x = Math.PI * 0.44; // tilted slightly toward the viewer for dramatic perspective!
      conjGroup.add(gr);
    });
    // Outer Gothic Rose-Window Frame: double moulded gold rings + 12 rose petals + 24 radial spokes
    addMesh(astroOuter, new THREE.TorusGeometry(10.6, 0.32, 10, 64), materials.gold);
    addMesh(astroOuter, new THREE.TorusGeometry(9.6, 0.16, 8, 64), materials.gold);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      // Gothic petal medallions around the rose perimeter
      addMesh(astroOuter, new THREE.TorusGeometry(1.18, 0.10, 8, 20), materials.gold, [Math.cos(a) * 8.4, Math.sin(a) * 8.4, 0]);
      // Primary radial tracery spokes
      const sp = new THREE.LineCurve3(new THREE.Vector3(Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0), new THREE.Vector3(Math.cos(a) * 10.5, Math.sin(a) * 10.5, 0));
      addMesh(astroOuter, new THREE.TubeGeometry(sp, 1, 0.09, 6, false), materials.gold);
    }
    // Counter-rotating Mid Astrolabe Ring: graduated degree ticks + offset ecliptic circle
    addMesh(astroMid, new THREE.TorusGeometry(7.2, 0.22, 10, 56), materials.gold);
    addMesh(astroMid, new THREE.TorusGeometry(5.6, 0.14, 8, 48), materials.gold, [1.1, 0.4, 0.2]);
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      addMesh(astroMid, new THREE.BoxGeometry(0.10, 0.55, 0.14), materials.gold, [Math.cos(a) * 6.9, Math.sin(a) * 6.9, 0], [0, 0, a + Math.PI / 2]);
    }
    // Counter-rotating Inner Astrolabe Ring + ornate spear-tipped pointer alidade
    addMesh(astroInner, new THREE.TorusGeometry(3.8, 0.18, 8, 40), materials.gold);
    addMesh(astroInner, new THREE.BoxGeometry(14.8, 0.22, 0.18), materials.gold);
    addMesh(astroInner, new THREE.ConeGeometry(0.35, 1.4, 6), materials.gold, [7.9, 0, 0], [0, 0, -Math.PI / 2]);
    addMesh(astroInner, new THREE.ConeGeometry(0.35, 1.4, 6), materials.gold, [-7.9, 0, 0], [0, 0, Math.PI / 2]);
    animated.astrolabeOuter = astroOuter;
    animated.astrolabeMid = astroMid;
    animated.astrolabeInner = astroInner;

    // Single Restrained Glowing Azure Star Core at the exact center of the Rose-Window Astrolabe!
    const star = addMesh(conjGroup, new THREE.OctahedronGeometry(0.95, 0), materials.azure, astroCenter);
    addGlowSprite(conjGroup, azureGlowTex, astroCenter, 5.2, 0.88);
    star.userData.switch = { kind: 'conjunction' };
    star.userData.hit = true;
    interactives.push(star);

    // Crisp Golden Volumetric God-Ray Shafts fanning downward from the astrolabe!
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      addGodRay(conjGroup, materials.godRayStrong, [Math.cos(a) * 4.2, 47.5, Math.sin(a) * 4.2], [Math.sin(a) * 0.26, 0, -Math.cos(a) * 0.26], 0.75, 2.8, 25);
    }
    addGodRay(conjGroup, materials.godRayStrong, [0, 47.2, 0], [0, 0, 0], 1.2, 4.4, 26);

    // Engraved Cornice Inscription: BEFORE MAN, GOD WAS MAN
    buildFramedInscription(conjGroup, plates.conjunction, materials, [0, 50.6, -18.8], [0, 0, 0], 22);

    // =========================================================================
    // 8. BENBEN APEX CHIMNEY (CONCEPT ART #6, y: 74..134, open golden evening sky!)
    // =========================================================================
    const chimGroup = new THREE.Group();
    root.add(chimGroup);
    // Floor seal at base of chimney (y = 74)
    addMesh(chimGroup, new THREE.CylinderGeometry(10.8, 10.8, 0.6, 48), materials.slate, [0, 74.0, 0]);
    addMesh(chimGroup, new THREE.TorusGeometry(6.2, 0.14, 8, 48), materials.gold, [0, 74.35, 0], [Math.PI / 2, 0, 0]);

    // Smooth 64-segment slightly tapered backlit cream alabaster shaft (y = 74..132)
    addMesh(chimGroup, new THREE.CylinderGeometry(7.0, 10.6, 58, 64, 1, true), materials.alabaster, [0, 103, 0]);

    // 14 Crisp Recessed Matte-Black Concentric Collar Bands (stepped inward cleanly, zero Z-fighting!)
    for (let i = 0; i < 14; i += 1) {
      const t = i / 13;
      const y = 76.5 + t * 52.5;
      const r = 10.5 - t * 3.55;
      addMesh(chimGroup, new THREE.TorusGeometry(r - 0.18, 0.34, 8, 56), materials.obsidian, [0, y, 0], [Math.PI / 2, 0, 0]);
      addMesh(chimGroup, new THREE.TorusGeometry(r - 0.42, 0.06, 6, 56), materials.gold, [0, y + 0.36, 0], [Math.PI / 2, 0, 0]);
      addMesh(chimGroup, new THREE.TorusGeometry(r - 0.42, 0.06, 6, 56), materials.gold, [0, y - 0.36, 0], [Math.PI / 2, 0, 0]);
    }

    // 6 Continuous Sweeping 3D Brushed-Gold Helical Spiral Ribs ascending to the open sky!
    for (let s = 0; s < 6; s += 1) {
      const baseAngle = (s / 6) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 72; k += 1) {
        const t = k / 72;
        const y = 74.5 + t * 57.5;
        const r = 10.25 - t * 3.4;
        const a = baseAngle + t * Math.PI * 3.4;
        pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      addMesh(chimGroup, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 84, 0.13, 7, false), materials.gold);
    }

    // Open Golden-Cream Evening Sky Dome crowning the apex oculus (NO ugly grey square plug!)
    const skyCap = addMesh(chimGroup, new THREE.SphereGeometry(22, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), createEveningSkyMaterial(), [0, 128, 0]);
    skyCap.visible = false; // shown only when inside the chimney so exterior sky stays natural!
    // Golden crown oculus ring + descending warm evening god-ray shaft
    addMesh(chimGroup, new THREE.TorusGeometry(6.8, 0.42, 10, 48), materials.gold, [0, 132.0, 0], [Math.PI / 2, 0, 0]);
    addGodRay(chimGroup, materials.godRayStrong, [0, 108, 0], [0, 0, 0], 5.6, 2.2, 54);
    addGlowSprite(chimGroup, goldGlowTex, [0, 133, 0], 22, 0.72);

    // Three Small Restrained Glowing Azure Crystal Sweep-Nodes spiraling upward!
    config.CHIMNEY_NODES.forEach((id, idx) => {
      const t = (idx + 1) / 4;
      const a = 0.6 + idx * 1.95;
      const r = (9.6 - t * 2.8) * 0.62;
      const y = 89 + idx * 13.5;
      const node = new THREE.Group();
      node.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      addMesh(node, new THREE.OctahedronGeometry(0.62, 0), materials.azure);
      addMesh(node, new THREE.TorusGeometry(1.05, 0.06, 8, 28), materials.gold, [0, 0, 0], [Math.PI * 0.35, idx, 0]);
      addGlowSprite(node, azureGlowTex, [0, 0, 0], 3.2, 0.82);
      node.userData.switch = { kind: 'chimney', id };
      node.userData.hit = true;
      chimGroup.add(node);
      interactives.push(node);
      animated.chimneyNodes.push(node);
    });

    // Engraved inscriptions: BE AT PEACE, THE LADDER TO THE KINGDOM IS THERE. + Apex rim quote
    buildFramedInscription(chimGroup, plates.chimney, materials, [0, 96.5, -7.8], [0.28, 0, 0], 11.2);
    buildFramedInscription(chimGroup, plates.apex, materials, [0, 129.5, -6.2], [0.35, 0, 0], 9.2);

    // =========================================================================
    // 9. VR-OPTIMIZED 3-LIGHT DYNAMIC CHAMBER RIG + ROOM VISIBILITY CULLING
    // =========================================================================
    const roomGroups = {
      threshold: naveGroup,
      vestibule: naveGroup,
      aqueduct: aqGroup,
      sieve: sieveGroup,
      maat: maatGroup,
      crossing: crossGroup,
      conjunction: conjGroup,
      chimney: chimGroup
    };
    [naveGroup, aqGroup, sieveGroup, maatGroup, crossGroup, conjGroup, chimGroup].forEach((g) => {
      g.visible = false;
    });

    const lightPool = [
      new THREE.PointLight(0xffe0a3, 0, 72 * S, 1.45),
      new THREE.PointLight(0xffd280, 0, 62 * S, 1.45),
      new THREE.PointLight(0xe4d4ba, 0, 60 * S, 1.45)
    ];
    lightPool.forEach((l) => root.add(l));

    const chamberLighting = {
      threshold: [[0xffe0a3, 1.25, 66, [0, 18, 52]], [0xffd280, 0.85, 56, [0, 14, 32]], [0xdccbb0, 0.45, 56, [0, 14, 62]]],
      vestibule: [[0xffe0a3, 1.35, 70, [0, 22, 36]], [0xffd280, 0.95, 58, [0, 14, 18]], [0xdccbb0, 0.48, 62, [0, 16, 48]]],
      aqueduct: [[0xffe0a3, 1.15, 54, [33, 10, 34]], [0xffd280, 0.75, 48, [33, 8, 18]], [0xdccbb0, 0.45, 48, [33, 10, 48]]],
      sieve: [[0xffe4aa, 1.05, 64, [0, 20, -4]], [0xffd584, 0.75, 54, [0, 12, -18]], [0xe6d6bc, 0.38, 52, [0, 14, 8]]],
      maat: [[0xffe2a8, 1.15, 68, [0, 22, -40]], [0xffcf7a, 0.85, 58, [0, 15, -55]], [0xe6d6bc, 0.42, 54, [0, 14, -29]]],
      crossing: [[0xffe0a2, 1.20, 56, [34, 24, -22]], [0xffd68e, 0.78, 48, [35, 16, -33]], [0xe4d4ba, 0.45, 44, [36, 18, -14]]],
      conjunction: [[0xffd688, 1.30, 68, [0, 56, 0]], [0xe6d4b8, 0.65, 64, [0, 44, 14]], [0xffcf78, 0.65, 64, [0, 44, -14]]],
      chimney: [[0xffecc0, 1.05, 76, [0, 124, 0]], [0xffd896, 0.72, 64, [0, 96, 0]], [0xffe0a8, 0.45, 56, [0, 80, 0]]]
    };

    const interiorHemi = new THREE.HemisphereLight(0xffe8c2, 0x221b14, 0.0);
    root.add(interiorHemi);

    // =========================================================================
    // 10. SLEEK RAZOR-THIN GLOWING AZURE RAYCAST LASER (NO ARMS OR HANDS)
    // =========================================================================
    const laserGroup = new THREE.Group();
    const laserCore = addMesh(laserGroup, new THREE.CylinderGeometry(0.009, 0.009, 1, 8), materials.azure);
    const laserHalo = addMesh(laserGroup, new THREE.CylinderGeometry(0.024, 0.024, 1, 8), new THREE.MeshBasicMaterial({
      color: 0x38c8ff,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    }));
    laserGroup.visible = false;
    root.add(laserGroup);
    const hitSpark = addGlowSprite(root, azureGlowTex, [0, 0, 0], 1.65, 0.95);
    hitSpark.visible = false;

    const raycaster = new THREE.Raycaster();
    let hover = null;
    let slideT = 0;
    let sliding = false;
    let lastRoom = null;

    // Preserve outdoor atmosphere defaults for clean restoration
    const outdoorFogColor = new THREE.Color(0xb7d9d4);
    const interiorFogColor = new THREE.Color(0x16120d);
    const chimneyFogColor = new THREE.Color(0x524531);

    function applyAtmosphere(roomName) {
      if (roomName === lastRoom) return;
      lastRoom = roomName;
      const inside = roomName !== 'exterior' && roomName !== 'plaza';
      exteriorGroup.visible = !inside;
      skyCap.visible = roomName === 'chimney';

      // Room visibility culling: render ONLY the active chamber for 90+ FPS VR!
      const activeGroup = roomGroups[roomName] || null;
      [naveGroup, aqGroup, sieveGroup, maatGroup, crossGroup, conjGroup, chimGroup].forEach((g) => {
        g.visible = inside && g === activeGroup;
      });

      // Position shared 3-light chamber rig (zero shader recompilation!)
      const rigLights = inside ? chamberLighting[roomName] : null;
      lightPool.forEach((light, idx) => {
        if (rigLights && rigLights[idx]) {
          const [hex, intensity, dist, pos] = rigLights[idx];
          light.color.setHex(hex);
          light.intensity = intensity;
          light.distance = dist * S;
          light.position.set(pos[0], pos[1], pos[2]);
        } else {
          light.intensity = 0;
        }
      });
      interiorHemi.intensity = inside ? (roomName === 'chimney' ? 0.30 : 0.18) : 0.0;

      // Adjust outdoor fog & cyan sky lights so interiors have rich golden-obsidian contrast
      const threeScene = sceneEl && sceneEl.object3D;
      if (threeScene && threeScene.fog) {
        if (!inside) {
          threeScene.fog.color.copy(outdoorFogColor);
          threeScene.fog.density = 0.0018;
        } else if (roomName === 'chimney') {
          threeScene.fog.color.copy(chimneyFogColor);
          threeScene.fog.density = 0.0010;
        } else {
          threeScene.fog.color.copy(interiorFogColor);
          threeScene.fog.density = 0.0022;
        }
      }
      const skyLightEl = document.querySelector('#sky-light');
      const sunLightEl = document.querySelector('#sun-light');
      if (skyLightEl && skyLightEl.components && skyLightEl.components.light) {
        const l = skyLightEl.getObject3D('light');
        if (l) {
          l.intensity = inside ? 0.14 : 0.85;
          l.color.setHex(inside ? 0xffe6c0 : 0xc9e6d9);
        }
      }
      if (sunLightEl && sunLightEl.components && sunLightEl.components.light) {
        const l = sunLightEl.getObject3D('light');
        if (l) l.intensity = inside ? 0.25 : 0.90;
      }
    }

    function worldCamera() {
      const camera = document.querySelector('#camera');
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      camera.object3D.getWorldPosition(pos);
      camera.object3D.getWorldQuaternion(quat);
      return {
        pos,
        quat,
        dir: new THREE.Vector3(0, 0, -1).applyQuaternion(quat),
        up: new THREE.Vector3(0, 1, 0).applyQuaternion(quat)
      };
    }

    function activate(object) {
      if (!object || !object.userData.switch) return null;
      const sw = object.userData.switch;
      if (sw.kind === 'sieve') {
        const result = logic.tapSieve(state, sw.prime);
        animated.beams.forEach((beam) => {
          beam.visible = !state.dissolved[beam.userData.sieveBeam];
        });
        if (result.open) animated.sieveGate.position.y = -12;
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
      const tSec = time * 0.001;
      materials.godRay.uniforms.uTime.value = tSec;
      materials.godRayStrong.uniforms.uTime.value = tSec;
      materials.sieveCurtain.uniforms.uTime.value = tSec;

      const cam = worldCamera();
      const localRoom = space.roomAt(cam.pos);
      applyAtmosphere(localRoom);
      const inside = localRoom !== 'exterior' && localRoom !== 'plaza';
      laserGroup.visible = inside;
      if (!inside) {
        hover = null;
        hitSpark.visible = false;
        return { inside: false, room: localRoom };
      }

      if (sceneEl && sceneEl.camera) raycaster.camera = sceneEl.camera;
      raycaster.set(cam.pos, cam.dir);
      raycaster.far = config.PYRAMID.rayRange;
      const visibleInteractives = interactives.filter((obj) => {
        let cur = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      });
      const hits = raycaster.intersectObjects(visibleInteractives, true);
      hover = hits.length ? hits[0].object : null;
      while (hover && !hover.userData.hit && hover.parent) hover = hover.parent;

      const targetPoint = hits.length
        ? hits[0].point.clone()
        : cam.pos.clone().add(cam.dir.clone().multiplyScalar(22 * S));
      // Emanate slender azure beam slightly below eye-line (disembodied, no arms/hands!)
      const startWorld = cam.pos.clone()
        .add(cam.up.clone().multiplyScalar(-0.68 * S))
        .add(cam.dir.clone().multiplyScalar(1.4 * S));
      const startLocal = root.worldToLocal(startWorld);
      const endLocal = root.worldToLocal(targetPoint.clone());
      const span = endLocal.clone().sub(startLocal);
      const len = Math.max(0.1, span.length());
      laserGroup.position.copy(startLocal).addScaledVector(span, 0.5);
      laserGroup.scale.set(1, len, 1);
      laserGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
      laserCore.material.color.setHex(hover ? 0x8be9ff : 0x4ecbff);
      laserHalo.material.opacity = hover ? 0.52 : 0.28;

      hitSpark.visible = Boolean(hover);
      if (hover) hitSpark.position.copy(endLocal);

      if (hover && hover.userData.switch && hover.userData.switch.kind === 'chimney') {
        logic.sweepNode(state, hover.userData.switch.id);
      }

      // Smooth subtle kinetic life for hero mechanisms
      animated.astrolabeOuter.rotation.z = tSec * 0.09;
      animated.astrolabeMid.rotation.z = -tSec * 0.16;
      animated.astrolabeInner.rotation.z = tSec * 0.24;
      const varianceTilt = (logic.maatVariance(state) / config.MAAT_OUTLIERS.length);
      animated.scaleBeam.rotation.z = Math.sin(tSec * 0.85) * 0.11 * Math.max(0.05, varianceTilt);
      animated.switches.forEach((sw, i) => {
        sw.rotation.y = tSec * 0.45 + i * 0.8;
        if (sw.userData.switch && sw.userData.switch.ring) {
          sw.userData.switch.ring.rotation.z = -tSec * 0.75 + i;
        }
      });
      animated.chimneyNodes.forEach((node, i) => {
        node.rotation.y = tSec * 0.6 + i;
      });
      return { inside: true, room: localRoom, hover };
    }

    function applySlide(rig, delta) {
      if (!sliding) return false;
      slideT += delta * 0.00035;
      if (slideT >= 1) {
        sliding = false;
        const end = space.toWorld({ x: 0, y: 8, z: 42 });
        rig.object3D.position.set(end.x, end.y, end.z);
        logic.enterRoom(state, 'vestibule');
        return true;
      }
      const point = animated.slideCurve.getPoint(slideT);
      const world = space.toWorld(point);
      rig.object3D.position.set(world.x, world.y + 1.4 * S, world.z);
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
        return config.WARPS[name] || config.WARPS.exterior;
      }
    };
  }

  AFRAME.registerComponent('pyramid-world', {
    init() {
      this.api = createPyramid(this.el.object3D, this.el.sceneEl);
      window.GlidePyramid = this.api;
    },
    tick(time) {
      if (this.api) this.api.updateLaser(time);
    }
  });
})();
