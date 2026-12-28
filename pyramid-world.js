/* global AFRAME, THREE, GlidePyramidConfig, GlidePyramidLogic, GlidePyramidSpace, GlidePyramidMaterials, GlidePyramidAim, GlidePyramidPortals */
(function () {
  const config = GlidePyramidConfig;
  const logic = GlidePyramidLogic;
  const space = GlidePyramidSpace;
  const ASSET = 'assets/pyramid/';
  const AZURE = [0.10, 0.42, 1.0];
  const UNLIT = { halo: [0.62, 0.80, 1.0], ember: [1.0, 0.62, 0.28] };
  const NAVE_SUN = [1.0, -0.37, 0.24];

  // How each baked chamber is graded: tone, haze, probe box and sun shafts. Local units.
  const CHAMBERS = {
    exterior: { box: [[-400, 0, -400], [400, 400, 400]], exposure: 1.0, key: [-0.42, 0.62, 0.66], haze: [0.7, 0.8, 0.78], hazeDensity: 0 },
    nave: {
      box: [[-13, 0, 14], [13, 34, 72]], exposure: 1.25, key: [-1, 0.42, 0.1], haze: [0.115, 0.078, 0.042], hazeDensity: 0.0075,
      shafts: [
        { sun: NAVE_SUN, plane: -13, start: 14, pitch: 58 / 6, count: 6, window: [2.7, 12.7, 18.6, 23.4], bars: 4, color: [1.0, 0.74, 0.42], strength: 0.020, decay: 0.030 }
      ]
    },
    sieve: {
      box: [[-18, 0, -22], [18, 26, 12]], exposure: 1.15, key: [-1, 0.5, 0.35], haze: [0.30, 0.20, 0.10], hazeDensity: 0.0045,
      shafts: [
        { sun: [1.0, -0.62, 0.42], plane: -18, start: -22, pitch: 34 / 6, count: 6, window: [1.35, 1.5, 19.0, 21.0], color: [1.0, 0.72, 0.38], strength: 0.018, decay: 0.035 }
      ]
    },
    maat: { box: [[-22, 0, -60], [22, 30, -24]], exposure: 1.2, key: [0.1, 1, 0.5], haze: [0.10, 0.07, 0.04], hazeDensity: 0.003 },
    crossing: {
      box: [[24, 10, -36], [46, 32, -8]], exposure: 1.25, key: [-0.8, 0.7, -0.3], haze: [0.16, 0.105, 0.05], hazeDensity: 0.010,
      shafts: [
        { sun: [1.0, -0.62, 0.30], plane: 24, start: -36, pitch: 28 / 3, count: 3, window: [2.3, 19.5, 24.0, 28.0], bars: 2, color: [1.0, 0.76, 0.44], strength: 0.034, decay: 0.035 }
      ]
    },
    conjunction: { box: [[-22, 34, -22], [22, 72, 22]], exposure: 1.45, key: [0.2, 1, 0.4], haze: [0.10, 0.075, 0.045], hazeDensity: 0.003 },
    chimney: { box: [[-11, 74, -11], [11, 134, 11]], exposure: 1.1, key: [0.1, 1, 0.1], haze: [0.5, 0.36, 0.18], hazeDensity: 0.0022 },
    aqueduct: { box: [[22, 0, 14], [44, 14, 54]], exposure: 1.25, key: [-0.4, 1, 0.2], haze: [0.05, 0.055, 0.06], hazeDensity: 0.010 }
  };
  const PACK_FOR_ROOM = { vestibule: 'nave', sieve: 'sieve', maat: 'maat', crossing: 'crossing', conjunction: 'conjunction', chimney: 'chimney', aqueduct: 'aqueduct' };

  async function inflate(response) {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const raw = await response.arrayBuffer();
    const head = new Uint8Array(raw, 0, 2);
    // Some hosts already undo the gzip through Content-Encoding.
    if (head[0] !== 0x1f || head[1] !== 0x8b) return raw;
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }

  function parsePack(buffer) {
    const size = new Uint32Array(buffer, 0, 1)[0];
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
    const base = 4 + size;
    head.groups.forEach((g) => {
      const geometry = new THREE.BufferGeometry();
      const attribute = (Type, offset, stored, used) => new THREE.InterleavedBufferAttribute(
        new THREE.InterleavedBuffer(new Type(buffer, base + offset, g.verts * stored), stored), used, 0, true);
      geometry.setAttribute('position', attribute(Uint16Array, g.pos, 4, 3));
      geometry.setAttribute('normal', attribute(Int8Array, g.nrm, 4, 3));
      geometry.setAttribute('uv', attribute(Uint16Array, g.uv, 2, 2));
      if (g.uv2 != null) geometry.setAttribute('uv2', attribute(Uint16Array, g.uv2, 2, 2));
      if (g.light != null) geometry.setAttribute('light', attribute(Uint8Array, g.light, 4, 4));
      geometry.setIndex(new THREE.BufferAttribute(new (g.wide ? Uint32Array : Uint16Array)(buffer, base + g.index, g.count), 1));
      g.geometry = geometry;
    });
    return head;
  }

  function starTexture() {
    const n = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d');
    const halo = ctx.createRadialGradient(64, 64, 1, 64, 64, 62);
    halo.addColorStop(0, 'rgba(235,248,255,1)');
    halo.addColorStop(0.10, 'rgba(120,196,255,0.85)');
    halo.addColorStop(0.32, 'rgba(28,104,255,0.24)');
    halo.addColorStop(1, 'rgba(0,20,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, n, n);
    ctx.globalCompositeOperation = 'lighter';
    [[1, 0.10], [0.10, 1]].forEach(([sx, sy]) => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.scale(sx, sy);
      const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
      flare.addColorStop(0, 'rgba(210,238,255,0.9)');
      flare.addColorStop(1, 'rgba(40,120,255,0)');
      ctx.fillStyle = flare;
      ctx.fillRect(-64, -64, n, n);
      ctx.restore();
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createPyramid(sceneRoot, sceneEl) {
    const S = config.PYRAMID.scale || 1;
    const library = GlidePyramidMaterials.createLibrary(ASSET);
    const root = new THREE.Group();
    root.position.set(config.PYRAMID.origin.x, config.PYRAMID.origin.y, config.PYRAMID.origin.z);
    root.scale.setScalar(S);
    sceneRoot.add(root);
    root.updateMatrixWorld(true);
    const toRoom = root.matrixWorld.clone().invert();

    const state = logic.createState();
    const aim = GlidePyramidAim;
    const portals = GlidePyramidPortals;
    const star = starTexture();
    const interactives = [];
    const aimTargets = [];
    const portalViews = [];
    const animated = { beams: [], nodes: [], switches: [], sieveRim: null, maatRim: null, silence: null, slide: null, star: null };
    const chambers = {};
    const dwell = aim.createDwell();
    const transit = portals.createTransit();
    let props = null;
    let hoverPrompt = '';
    let confirmUntil = 0;
    let lastPulse = 0;
    let lastDwellAt = 0;
    let heldClosed = null;
    let dwellEvent = null;

    // ------------------------------------------------------------ helpers
    function mesh(parent, geometry, material, order) {
      const m = new THREE.Mesh(geometry, material);
      m.frustumCulled = false;
      if (order) m.renderOrder = order;
      parent.add(m);
      return m;
    }

    function flare(parent, position, size, opacity) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
      sprite.position.set(...position);
      sprite.scale.set(size, size, 1);
      sprite.raycast = function noopRaycast() {};
      sprite.renderOrder = 6;
      parent.add(sprite);
      return sprite;
    }

    function hitTarget(parent, position, size, data) {
      const m = mesh(parent, new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(...position);
      m.userData.switch = data;
      m.userData.hit = true;
      m.userData.aimId = data.id || (data.kind + (data.prime != null ? '-' + data.prime : ''));
      m.userData.aimRadius = Math.max(size[0], size[1], size[2]) * 0.62;
      interactives.push(m);
      aimTargets.push({ mesh: m, x: 0, y: 0, z: 0, radius: 1, live: true });
      return m;
    }

    function pointedPath(w, spring, rise, n, base) {
      const h = w / 2;
      const R = (h * h + rise * rise) / (2 * h);
      let a1 = Math.asin(Math.min(1, rise / R));
      if (R < h) a1 = Math.PI - a1;
      const y0 = base || 0;
      const pts = [];
      for (let i = 0; i <= 4; i += 1) pts.push([-h, y0 + (spring - y0) * (i / 4)]);
      for (let i = 1; i <= n; i += 1) {
        const a = a1 * i / n;
        pts.push([-h + R - R * Math.cos(a), spring + R * Math.sin(a)]);
      }
      pts[pts.length - 1] = [0, spring + rise];
      for (let i = pts.length - 2; i >= 0; i -= 1) pts.push([-pts[i][0], pts[i][1]]);
      return pts;
    }

    function roundedPath(w, spring, n, base) {
      const h = w / 2;
      const y0 = base || 0;
      const pts = [];
      for (let i = 0; i <= 4; i += 1) pts.push([-h, y0 + (spring - y0) * (i / 4)]);
      for (let i = 1; i < n; i += 1) {
        const a = Math.PI * i / n;
        pts.push([-h * Math.cos(a), spring + h * Math.sin(a)]);
      }
      for (let i = 0; i <= 4; i += 1) pts.push([h, spring - (spring - y0) * (i / 4)]);
      return pts;
    }

    function rimGeometry(path, radius) {
      const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(p[0], p[1], 0)));
      return new THREE.TubeGeometry(curve, Math.max(28, path.length), radius, 5, false);
    }

    function veilMaterial() {
      return new THREE.ShaderMaterial({
        uniforms: { uOpen: { value: 0 }, uAim: { value: 0 }, uPulse: { value: 0 }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        vertexShader: 'varying vec2 vUv; varying float vDist; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vDist=length(mv.xyz); gl_Position=projectionMatrix*mv; }',
        fragmentShader: [
          'uniform float uOpen,uAim,uPulse,uTime;',
          'varying vec2 vUv; varying float vDist;',
          'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
          'float softStar(vec2 uv,float scale,vec2 drift,float t,float radius,float keep){',
          '  vec2 p=uv*scale+drift*t;',
          '  vec2 cell=floor(p); vec2 f=fract(p)-0.5;',
          '  float d=length(f);',
          '  float core=smoothstep(radius,radius*0.18,d);',
          '  float glow=smoothstep(radius*2.1,0.0,d)*0.42;',
          '  return (core+glow)*step(keep,hash(cell))*(0.62+0.38*hash(cell+3.4));',
          '}',
          'void main(){',
          '  float far=smoothstep(18.0,95.0,vDist);',
          '  vec2 uv=vUv;',
          '  float t=uTime;',
          '  uv.x+=0.120*sin(uv.y*2.20+t*0.34);',
          '  uv.y+=0.095*sin(uv.x*1.90-t*0.27);',
          '  uv.x+=0.055*sin(uv.y*3.6-t*0.20+1.6);',
          '  uv.y+=0.045*cos(uv.x*2.9+t*0.23);',
          '  float band=0.5+0.5*sin(uv.y*7.6+uv.x*2.4+t*0.38);',
          '  float band2=0.5+0.5*sin(uv.x*5.6-uv.y*3.8-t*0.29);',
          '  vec3 azure=vec3(0.04,0.30,0.95);',
          '  vec3 violet=vec3(0.40,0.16,0.96);',
          '  vec3 deep=mix(azure,violet,band);',
          '  deep=mix(deep,vec3(0.10,0.58,1.0),band2*0.38);',
          '  float large=softStar(uv,3.4,vec2(0.030,0.015),t,0.20,0.62);',
          '  float mid=softStar(uv+1.8,5.6,vec2(-0.050,0.024),t,0.14,0.70);',
          '  float small=softStar(uv+3.3,8.8,vec2(0.076,-0.036),t,0.09,0.78);',
          '  small*=1.0-far;',
          '  float stars=large*1.20+mid*0.95+small*0.70;',
          '  vec3 starCol=vec3(0.78,0.92,1.0)*stars;',
          '  vec3 opened=deep*(0.82+0.42*band+0.12*uPulse)+starCol*(1.10+0.20*uOpen);',
          '  opened+=vec3(0.12,0.46,1.0)*(0.10+0.16*uAim);',
          '  vec3 closed=mix(azure,violet,0.42)*0.46+deep*0.38+starCol*0.92+vec3(0.10,0.26,0.64)*band*0.36;',
          '  vec3 color=mix(closed,opened,uOpen);',
          '  float alpha=mix(0.88,0.66,uOpen)+0.05*stars;',
          '  gl_FragColor=vec4(color,alpha);',
          '}'
        ].join('\n')
      });
    }

    function tuckPath(path, pad) {
      return path.map((p) => [p[0] + (p[0] === 0 ? 0 : Math.sign(p[0]) * pad), p[1] + (p[1] > 0.2 ? pad * 0.45 : 0)]);
    }

    function curtainGeometry(portal) {
      if (portal.shape === 'oculus') return new THREE.CircleGeometry(3.35 + 0.08, 28);
      const pad = portal.kind === 'gate' ? 0.04 : (portal.id === 'entrance' ? 0.09 : 0.055);
      const path = portal.shape === 'rounded'
        ? roundedPath(portal.width, portal.spring, 16, 0)
        : pointedPath(portal.width, portal.spring, portal.rise, 14, 0);
      const tucked = tuckPath(path, pad);
      const shape = new THREE.Shape();
      shape.moveTo(tucked[0][0], tucked[0][1]);
      for (let i = 1; i < tucked.length; i += 1) shape.lineTo(tucked[i][0], tucked[i][1]);
      const geometry = new THREE.ShapeGeometry(shape);
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      const uv = geometry.attributes.uv;
      const pos = geometry.attributes.position;
      const spanX = Math.max(1e-4, box.max.x - box.min.x);
      const spanY = Math.max(1e-4, box.max.y - box.min.y);
      for (let i = 0; i < uv.count; i += 1) {
        uv.setXY(i, (pos.getX(i) - box.min.x) / spanX, (pos.getY(i) - box.min.y) / spanY);
      }
      uv.needsUpdate = true;
      return geometry;
    }

    function rimMaterial() {
      return new THREE.ShaderMaterial({
        uniforms: { uPower: { value: 2.2 } },
        toneMapped: false,
        vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform float uPower; void main(){ gl_FragColor=vec4(vec3(0.16,0.52,1.0)*uPower,1.0); }'
      });
    }

    function placePortal(chamber, portal) {
      const g = new THREE.Group();
      const rim = rimMaterial();
      const veil = veilMaterial();
      let rimMesh;
      let veilMesh = null;
      if (portal.shape === 'oculus') {
        g.position.set(portal.position.x, portal.position.y, portal.position.z);
        g.rotation.x = Math.PI / 2;
        rimMesh = mesh(g, new THREE.TorusGeometry(3.35, 0.065, 6, 28), rim);
        veilMesh = mesh(g, curtainGeometry(portal), veil, 3);
        veilMesh.position.z = -0.02;
      } else {
        const base = portal.kind === 'gate' ? 0 : (portal.base || 0);
        g.position.set(portal.position.x, base, portal.position.z);
        g.rotation.y = portal.yaw || 0;
        const path = portal.shape === 'rounded'
          ? roundedPath(portal.width, portal.spring, 16, 0)
          : pointedPath(portal.width, portal.spring, portal.rise, 14, 0);
        rimMesh = mesh(g, rimGeometry(path, portal.kind === 'gate' ? 0.038 : (portal.id === 'entrance' ? 0.08 : 0.05)), rim);
        veilMesh = mesh(g, curtainGeometry(portal), veil, 3);
        veilMesh.position.z = -0.02;
      }
      const haloSize = portal.id === 'entrance' ? 7.2 : (portal.kind === 'gate' ? 2.4 : 3.6);
      const halo = flare(g, portal.shape === 'oculus' ? [0, 0, 0] : [0, portal.spring * 0.55, 0.2], haloSize, portal.id === 'entrance' ? 0.55 : 0.35);
      const target = hitTarget(chamber.group, [portal.position.x, portal.position.y, portal.position.z], [portal.halfWidth * 2.1, portal.halfHeight * 2.05, 1.8], {
        kind: portal.kind === 'gate' ? 'gate' : 'portal',
        id: portal.id
      });
      target.userData.portal = portal.id;
      chamber.group.add(g);
      portalViews.push({ portal, group: g, rim, veil, rimMesh, veilMesh, halo, target });
      return g;
    }

    function paintPortals(t, aimedId) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.7);
      for (let i = 0; i < portalViews.length; i += 1) {
        const view = portalViews[i];
        const open = portals.isOpen(view.portal, state);
        const aimed = aimedId === view.portal.id;
        const maatPair = view.portal.room === 'maat';
        const showAzure = open || (!maatPair && !view.portal.closedAlways) || (view.portal.closedAlways && view.portal.id === 'nave-far');
        view.rim.uniforms.uPower.value = (showAzure ? (open ? 5.6 : 2.3) : 0.55) + (aimed ? 1.5 : 0) + pulse * (open ? 0.45 : 0.12);
        view.veil.uniforms.uOpen.value = open ? 1 : 0;
        view.veil.uniforms.uAim.value = aimed ? 1 : 0;
        view.veil.uniforms.uPulse.value = pulse;
        view.veil.uniforms.uTime.value = t;
        view.halo.material.opacity = (open ? 0.72 : 0.22) + (aimed ? 0.28 : 0);
        const outside = lastRoom === 'plaza' || lastRoom === 'exterior';
        view.group.visible = view.portal.room === lastRoom
          || (view.portal.room === 'vestibule' && lastRoom === 'vestibule')
          || (view.portal.room === 'exterior' && outside);
      }
    }

    function prop(parent, name, shared) {
      const g = new THREE.Group();
      props.groups.filter((p) => p.part === name).forEach((p) => {
        const options = { kind: 'pr', min: props.min, span: props.span, uv: [...p.uvOffset, ...p.uvScale] };
        const material = p.mat === 'azure'
          ? library.glow(AZURE, 5, { min: props.min, span: props.span })
          : library.surface(p.mat, shared, options);
        mesh(g, p.geometry, material);
      });
      parent.add(g);
      return g;
    }

    function octahedron(chamber, position, radius, data) {
      const g = prop(chamber.group, 'switch', chamber.shared);
      g.position.set(...position);
      g.scale.setScalar(radius);
      const f = flare(chamber.group, position, radius * 1.5, 1);
      f.material.depthTest = false;
      const target = hitTarget(g, [0, 0, 0], [2.3, 3.0, 2.3], data);
      target.userData.owner = g;
      target.userData.flare = f;
      g.userData.flare = f;
      animated.switches.push(g);
      return g;
    }

    // ------------------------------------------------------------ chamber furniture
    const furnish = {
      nave(c) {
        octahedron(c, [0, 11.6, 40], 1.75, { kind: 'nave' });
        portals.PORTALS.forEach((portal) => { if (portal.room === 'vestibule') placePortal(c, portal); });
      },
      sieve(c) {
        const at = [[0, 5.4, -1.5], [-5.4, 7.6, -5.0], [5.4, 7.6, -5.0], [0, 10.4, -9.0]];
        config.SIEVE_PRIMES.forEach((prime, i) => octahedron(c, at[i], i ? 1.05 : 1.5, { kind: 'sieve', prime }));
        const string = new THREE.CylinderGeometry(0.075, 0.075, 1, 6, 1, true);
        const halo = new THREE.CylinderGeometry(0.42, 0.42, 1, 10, 1, true);
        const core = library.glow([1.0, 0.70, 0.30], 1.6);
        const veil = library.beam([1.0, 0.62, 0.24], 0.20);
        config.SIEVE_BEAMS.forEach((n, i) => {
          const g = new THREE.Group();
          const x = -4.55 + i * 0.7;
          const height = 15.4 - Math.abs(x) * 1.05;
          mesh(g, string, core).scale.y = height;
          mesh(g, halo, veil, 5).scale.y = height;
          g.position.set(x, height / 2, -17.5 - (i % 2) * 0.8);
          g.userData.sieveBeam = n;
          c.group.add(g);
          animated.beams.push(g);
        });
        animated.sieveRim = c.glows.azure;
        portals.PORTALS.forEach((portal) => { if (portal.room === 'sieve') placePortal(c, portal); });
      },
      maat(c) {
        const beam = prop(c.group, 'scale', c.shared);
        beam.position.set(0, 20.2, -44);
        animated.scale = beam;
        const at = [[-13.5, 7.5, -38], [-7.4, 11.2, -36], [7.4, 11.2, -36], [13.5, 7.5, -38]];
        config.MAAT_OUTLIERS.forEach((id, i) => octahedron(c, at[i], 1.0, { kind: 'outlier', id }));
        animated.maatRim = c.glows.azure;
        animated.silence = c.decals['quote-silence'];
        portals.PORTALS.forEach((portal) => { if (portal.room === 'maat') placePortal(c, portal); });
      },
      crossing(c) {
        portals.PORTALS.forEach((portal) => { if (portal.room === 'crossing') placePortal(c, portal); });
      },
      conjunction(c) {
        const centre = [0, 61.5, 0];
        const tilt = new THREE.Group();
        tilt.position.set(...centre);
        tilt.rotation.x = -0.22;
        c.group.add(tilt);
        animated.astrolabe = ['astro-outer', 'astro-mid', 'astro-inner'].map((name) => prop(tilt, name, c.shared));
        const starHit = hitTarget(c.group, centre, [4.2, 4.2, 4.2], { kind: 'conjunction' });
        animated.star = flare(c.group, centre, 7.5, 1);
        starHit.userData.flare = animated.star;
        portals.PORTALS.forEach((portal) => { if (portal.room === 'conjunction') placePortal(c, portal); });
        const cone = new THREE.CylinderGeometry(0.35, 2.6, 26, 18, 1, true);
        cone.translate(0, -13, 0);
        const material = library.beam([1.0, 0.72, 0.36], 0.42);
        for (let i = 0; i < 7; i += 1) {
          const a = (i / 7) * Math.PI * 2 + 0.35;
          const m = mesh(c.group, cone, material, 5);
          m.position.set(Math.cos(a) * 1.6, centre[1] - 0.6, Math.sin(a) * 1.6);
          m.rotation.set(-Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42);
        }
      },
      chimney(c) {
        (c.meta.nodes || []).forEach((p, i) => {
          const g = prop(c.group, 'crystal', c.shared);
          g.position.set(...p);
          flare(c.group, p, 4.2, 0.9);
          const nodeHit = hitTarget(g, [0, 0, 0], [3.1, 3.6, 3.1], { kind: 'chimney', id: config.CHIMNEY_NODES[i] });
          nodeHit.userData.flare = null;
          animated.nodes.push(g);
        });
        portals.PORTALS.forEach((portal) => { if (portal.room === 'chimney') placePortal(c, portal); });
      },
      aqueduct(c) {
        if (c.meta.slide) animated.slide = new THREE.CatmullRomCurve3(c.meta.slide.map((p) => new THREE.Vector3(...p)));
      },
      exterior(c) {
        portals.PORTALS.forEach((portal) => { if (portal.room === 'exterior') placePortal(c, portal); });
      }
    };

    // ------------------------------------------------------------ loading
    function assemble(name, pack) {
      const look = CHAMBERS[name];
      const c = { name, group: new THREE.Group(), glows: {}, decals: {}, meta: pack };
      const shared = library.chamber(Object.assign({ probe: name + '-probe' }, look));
      shared.uProbePos.value.set(...pack.probe);
      shared.uScale.value = S;
      shared.uToRoom.value.copy(toRoom);
      c.shared = shared;
      const lightMap = pack.groups.some((g) => g.kind === 'lm') ? library.texture(name + '-light', { data: true, clamp: true, flat: true }) : null;
      pack.groups.forEach((g) => {
        const placed = { min: pack.min, span: pack.span, uv: [...g.uvOffset, ...g.uvScale] };
        let material;
        if (g.mat === 'azure') material = library.glow(AZURE, 5.5, placed);
        else if (g.mat === 'glass') material = library.glow([1.0, 0.80, 0.52], 1.7, Object.assign({ map: 'glass' }, placed));
        else if (g.mat === 'sky') material = library.glow([1.0, 0.94, 0.80], 1.25, Object.assign({ map: 'sky' }, placed));
        else if (UNLIT[g.mat]) material = library.glow(UNLIT[g.mat], 3, placed);
        else if (g.mat === 'void') material = library.glow([0.0035, 0.005, 0.010], 1, placed);
        else material = library.surface(g.mat, shared, Object.assign({ kind: g.kind, lightMap, limit: pack.limit }, placed));
        const m = mesh(c.group, g.geometry, material, g.kind === 'de' ? 2 : 0);
        if (g.kind === 'un') c.glows[g.mat] = material;
        if (g.kind === 'de') c.decals[g.mat] = m;
      });
      (look.shafts || []).forEach((s) => {
        const [lo, hi] = look.box;
        const box = new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
        box.translate((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
        mesh(c.group, box, library.shafts(shared, s), 4);
      });
      c.group.visible = false;
      root.add(c.group);
      chambers[name] = c;
      furnish[name](c);
      if (animated.silence) animated.silence.visible = state.silenceRevealed;
      return c;
    }

    const pending = {};
    function load(name) {
      if (!pending[name]) {
        pending[name] = Promise.all([fetch(ASSET + name + '.room.gz').then(inflate), propsReady])
          .then(([buffer]) => assemble(name, parsePack(buffer)))
          .catch((error) => {
            delete pending[name];
            console.error('Pyramid chamber failed to load: ' + name, error);
            throw error;
          });
      }
      return pending[name];
    }

    const propsReady = fetch(ASSET + 'props.room.gz').then(inflate).then((buffer) => { props = parsePack(buffer); });
    // The approach first, then every chamber in walking order while the pilot flies in.
    const ready = load('exterior');
    ready.catch(() => {}).then(async () => {
      for (const name of ['nave', 'sieve', 'maat', 'crossing', 'conjunction', 'chimney', 'aqueduct']) await load(name).catch(() => {});
    });

    // ------------------------------------------------------------ azure ray (no arms or hands)
    const laser = new THREE.Group();
    const rayGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    const rayCore = mesh(laser, rayGeometry, library.glow([0.30, 0.62, 1.0], 6), 7);
    const rayHalo = mesh(laser, rayGeometry, library.beam([0.08, 0.32, 1.0], 0.75), 7);
    laser.visible = false;
    root.add(laser);
    const spark = flare(root, [0, 0, 0], 1.5, 0.95);
    spark.visible = false;

    const raycaster = new THREE.Raycaster();
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();
    const up = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const span = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    let hover = null;
    let slideT = 0;
    let sliding = false;
    let lastRoom = null;

    function isInside(room) { return room !== 'exterior' && room !== 'plaza'; }

    function enter(room) {
      lastRoom = room;
      const inside = isInside(room);
      const active = inside ? PACK_FOR_ROOM[room] : 'exterior';
      if (!chambers[active]) load(active).catch(() => {});
      Object.keys(chambers).forEach((name) => { chambers[name].group.visible = name === active; });
      // Chambers are sealed, so the landscape outside never needs drawing from within.
      const world = document.querySelector('#world');
      if (world) world.object3D.visible = !(inside && chambers[active]);
    }

    function enterPortal(portal) {
      if (!portal) return 'unknown-portal';
      if (!portals.isOpen(portal, state)) return 'portal-closed';
      const dest = portals.destination(portal, state);
      if (!dest) return 'portal-closed';
      if (portal.kind === 'gate') {
        const result = logic.applyGate(state, portal.gateId);
        if (result.event === 'composite-slide') {
          sliding = true;
          slideT = 0;
          load('aqueduct').catch(() => {});
          return result.event;
        }
        portals.beginTransit(transit, portal, dest);
        load(dest.room).catch(() => {});
        return result.event;
      }
      logic.enterRoom(state, dest.room);
      if (dest.room !== 'exterior') load(dest.room).catch(() => {});
      portals.beginTransit(transit, portal, dest);
      return portal.id === 'chimney-launch' ? 'chimney-launch' : 'portal-enter';
    }

    function activate(object) {
      if (!object || !object.userData.switch) return null;
      const sw = object.userData.switch;
      confirmUntil = performance.now() + 420;
      if (sw.kind === 'sieve') {
        const result = logic.tapSieve(state, sw.prime);
        animated.beams.forEach((beam) => { beam.visible = !state.dissolved[beam.userData.sieveBeam]; });
        return result.event;
      }
      if (sw.kind === 'gate' || sw.kind === 'portal') return enterPortal(portals.byId(sw.id));
      if (sw.kind === 'outlier') {
        const result = logic.tagOutlier(state, sw.id);
        if (result.balanced && animated.silence) animated.silence.visible = true;
        return result.event;
      }
      if (sw.kind === 'conjunction') {
        const timeMs = performance.now();
        const aligned = Math.sin(timeMs * 0.0022) > 0.92;
        return logic.tryConjunction(state, aligned, timeMs).event;
      }
      if (sw.kind === 'chimney') return logic.sweepNode(state, sw.id).event;
      if (sw.kind === 'nave') return 'nave-focus';
      return null;
    }

    function setHoverLook(object, on) {
      if (!object) return;
      const flareSprite = object.userData.flare;
      if (flareSprite) {
        if (!flareSprite.userData.base) flareSprite.userData.base = flareSprite.scale.x;
        flareSprite.material.opacity = on ? 1 : 0.85;
        flareSprite.scale.setScalar(flareSprite.userData.base * (on ? 1.28 : 1));
      }
      if (object.userData.owner) object.userData.owner.scale.multiplyScalar(on ? 1.08 : 1 / 1.08);
    }

    function shown(object) {
      for (let o = object; o; o = o.parent) if (!o.visible) return false;
      return true;
    }

    function animate(t) {
      if (animated.astrolabe) {
        animated.astrolabe[0].rotation.y = t * 0.05;
        animated.astrolabe[1].rotation.y = -t * 0.09;
        animated.astrolabe[2].rotation.y = t * 0.14;
      }
      if (animated.scale) {
        const unrest = logic.maatVariance(state) / config.MAAT_OUTLIERS.length;
        animated.scale.rotation.z = Math.sin(t * 0.85) * 0.09 * Math.max(0.05, unrest);
      }
      animated.switches.forEach((sw, i) => { sw.rotation.y = Math.PI / 4 + Math.sin(t * 0.35 + i) * 0.35; });
      animated.nodes.forEach((node, i) => { node.rotation.y = t * 0.6 + i; });
      lastPulse = Math.sin(performance.now() * 0.0022);
      if (animated.star) animated.star.material.opacity = lastPulse > 0.92 ? 1 : 0.28 + Math.max(0, lastPulse) * 0.35;
      if (animated.sieveRim) animated.sieveRim.uniforms.uPower.value = logic.sieveOpen(state) ? 7 : 1.6;
      if (animated.maatRim) animated.maatRim.uniforms.uPower.value = logic.maatBalanced(state) ? 7 : 0.35;
      paintPortals(t, hover && hover.userData.portal);
    }

    function update(time, delta) {
      const t = time * 0.001;
      const camera = sceneEl.camera;
      if (!camera) return { inside: false, room: 'exterior' };
      camera.getWorldPosition(eye);
      camera.getWorldQuaternion(turn);
      gaze.set(0, 0, -1).applyQuaternion(turn);
      up.set(0, 1, 0).applyQuaternion(turn);
      const room = space.roomAt(eye);
      const inside = isInside(room);
      const wanted = inside ? PACK_FOR_ROOM[room] : 'exterior';
      if (room !== lastRoom || (chambers[wanted] && !chambers[wanted].group.visible)) enter(room);

      const active = chambers[wanted];
      if (active) {
        const fog = !inside && sceneEl.object3D.fog;
        active.shared.uFogNear.value = fog && fog.isFog ? fog.near : 1e6;
        active.shared.uFogFar.value = fog && fog.isFog ? fog.far : 1e6 + 1;
        if (fog) active.shared.uFogColor.value.copy(fog.color);
      }

      laser.visible = inside && Boolean(active);
      if (!laser.visible) {
        if (hover) setHoverLook(hover, false);
        hover = null;
        spark.visible = false;
        hoverPrompt = '';
        animate(t);
        return { inside, room, prompt: '', dwell: 0 };
      }

      for (let i = 0; i < aimTargets.length; i += 1) {
        const target = aimTargets[i];
        const meshTarget = target.mesh;
        target.live = shown(meshTarget);
        if (!target.live) continue;
        meshTarget.getWorldPosition(to);
        target.x = to.x;
        target.y = to.y;
        target.z = to.z;
        target.radius = meshTarget.userData.aimRadius * S;
      }
      const index = aim.pick(eye, gaze, aimTargets, config.PYRAMID.rayRange);
      const next = index >= 0 ? aimTargets[index].mesh : null;
      if (next !== hover) {
        setHoverLook(hover, false);
        setHoverLook(next, true);
      }
      hover = next;
      animate(t);

      // The ray follows the view centre so the crosshair and the hit agree.
      from.copy(eye).addScaledVector(gaze, 0.85 * S).applyMatrix4(toRoom);
      if (hover) to.setFromMatrixPosition(hover.matrixWorld).applyMatrix4(toRoom);
      else to.copy(eye).addScaledVector(gaze, 24 * S).applyMatrix4(toRoom);
      span.subVectors(to, from);
      const length = Math.max(0.1, span.length());
      laser.position.copy(from).addScaledVector(span, 0.5);
      laser.quaternion.setFromUnitVectors(UP, span.normalize());
      rayCore.scale.set(0.0085, length, 0.0085);
      const width = hover ? 0.078 : 0.042;
      rayHalo.scale.set(width, length, width);
      spark.visible = Boolean(hover);
      if (hover) spark.position.copy(to);

      const vr = sceneEl.is('vr-mode');
      let prompt = '';
      if (hover) {
        const sw = hover.userData.switch;
        const portal = hover.userData.portal ? portals.byId(hover.userData.portal) : null;
        const open = portal ? portals.isOpen(portal, state) : true;
        prompt = aim.promptFor(portal ? (portal.kind === 'gate' ? 'gate' : 'portal') : sw.kind, open, vr);
      }
      hoverPrompt = prompt;
      const dwellTarget = hover && !(hover.userData.portal && !portals.isOpen(portals.byId(hover.userData.portal), state))
        ? hover.userData.aimId
        : null;
      const now = performance.now();
      const dwellDt = lastDwellAt ? Math.min(40, now - lastDwellAt) : 16;
      lastDwellAt = now;
      const dwellStep = aim.stepDwell(dwell, dwellTarget, dwellDt, vr);
      dwellEvent = dwellStep.fired ? activate(hover) : null;
      return { inside, room, hover, prompt, dwell: dwellStep.progress, confirm: now < confirmUntil, activated: dwellEvent };
    }

    function applySlide(rig, delta) {
      if (!sliding) return false;
      if (!animated.slide) return true;
      slideT += delta * 0.00035;
      if (slideT >= 1) {
        sliding = false;
        const end = space.toWorld({ x: 0, y: 4, z: 60 });
        rig.object3D.position.set(end.x, end.y, end.z);
        logic.enterRoom(state, 'vestibule');
        transit.lockUntilLeave = true;
        transit.lockX = 0;
        transit.lockY = 4;
        transit.lockZ = 60;
        return true;
      }
      const world = space.toWorld(animated.slide.getPoint(slideT));
      rig.object3D.position.set(world.x, world.y + 1.4 * S, world.z);
      return true;
    }

    function portalStep(dtMs) {
      const camera = sceneEl.camera;
      if (!camera) return { active: false, fade: 0 };
      if (transit.phase !== 'idle') return portals.stepTransit(transit, dtMs);
      camera.getWorldPosition(eye);
      const local = space.toLocal(eye);
      portals.releaseLock(transit, local);
      if (transit.lockUntilLeave || sliding) return { active: false, fade: 0 };
      const room = space.roomAt(eye);
      const here = (room === 'plaza' || room === 'exterior') ? 'exterior' : room;
      for (let i = 0; i < portals.PORTALS.length; i += 1) {
        const portal = portals.PORTALS[i];
        if (portal.room !== here) continue;
        if (!portals.insideTrigger(portal, local)) {
          if (heldClosed === portal.id) heldClosed = null;
          continue;
        }
        if (!portals.isOpen(portal, state)) {
          if (heldClosed === portal.id) return { active: false, fade: 0 };
          heldClosed = portal.id;
          return { active: false, fade: 0, closed: portal };
        }
        const eventName = enterPortal(portal);
        return { active: transit.phase !== 'idle', fade: transit.fade, event: eventName, sliding };
      }
      heldClosed = null;
      return { active: false, fade: 0 };
    }

    return {
      root,
      state,
      ready,
      load,
      chambers,
      updateLaser: update,
      activateHover() { return activate(hover); },
      applySlide,
      portalStep,
      sliding() { return sliding; },
      transitioning() { return transit.phase !== 'idle'; },
      hoverPrompt() { return hoverPrompt; }
    };
  }

  AFRAME.registerComponent('pyramid-world', {
    init() {
      this.api = null;
    },
    // The approach loads first; chambers follow one at a time while the pilot flies.
    spawn() {
      if (!this.api) {
        this.api = createPyramid(this.el.object3D, this.el.sceneEl);
        window.GlidePyramid = this.api;
      }
      return this.api;
    },
    tick(time, delta) {
      if (this.api) this.api.updateLaser(time, delta);
    }
  });
})();
