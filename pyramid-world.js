/* global AFRAME, THREE, GlidePyramidConfig, GlidePyramidLogic, GlidePyramidSpace, GlidePyramidMaterials */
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
    const star = starTexture();
    const interactives = [];
    const animated = { beams: [], nodes: [], switches: [], sieveRim: null, maatRim: null, silence: null, slide: null };
    const chambers = {};
    let props = null;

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
      interactives.push(m);
      return m;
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
      const target = hitTarget(g, [0, 0, 0], [1.9, 2.6, 1.9], data);
      target.userData.owner = g;
      animated.switches.push(g);
      return g;
    }

    // ------------------------------------------------------------ chamber furniture
    const furnish = {
      nave(c) {
        octahedron(c, [0, 11.6, 40], 1.75, { kind: 'nave' });
        config.GATES.forEach((gate) => {
          hitTarget(c.group, [gate.side * 13, 3.4, gate.z], [2.4, 6.8, 4.6], { kind: 'gate', id: gate.id });
        });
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
      },
      maat(c) {
        const beam = prop(c.group, 'scale', c.shared);
        beam.position.set(0, 20.2, -44);
        animated.scale = beam;
        const at = [[-13.5, 7.5, -38], [-7.4, 11.2, -36], [7.4, 11.2, -36], [13.5, 7.5, -38]];
        config.MAAT_OUTLIERS.forEach((id, i) => octahedron(c, at[i], 1.0, { kind: 'outlier', id }));
        animated.maatRim = c.glows.azure;
        animated.silence = c.decals['quote-silence'];
      },
      crossing(c) {
        hitTarget(c.group, [35, 16, -35], [7.4, 12, 1.6], { kind: 'crossing-portal' });
      },
      conjunction(c) {
        const centre = [0, 61.5, 0];
        const tilt = new THREE.Group();
        tilt.position.set(...centre);
        tilt.rotation.x = -0.22;
        c.group.add(tilt);
        animated.astrolabe = ['astro-outer', 'astro-mid', 'astro-inner'].map((name) => prop(tilt, name, c.shared));
        hitTarget(c.group, centre, [3.4, 3.4, 3.4], { kind: 'conjunction' });
        flare(c.group, centre, 7.5, 1);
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
          hitTarget(g, [0, 0, 0], [2.6, 3.2, 2.6], { kind: 'chimney', id: config.CHIMNEY_NODES[i] });
          animated.nodes.push(g);
        });
      },
      aqueduct(c) {
        if (c.meta.slide) animated.slide = new THREE.CatmullRomCurve3(c.meta.slide.map((p) => new THREE.Vector3(...p)));
      },
      exterior() {}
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

    function activate(object) {
      if (!object || !object.userData.switch) return null;
      const sw = object.userData.switch;
      if (sw.kind === 'sieve') {
        const result = logic.tapSieve(state, sw.prime);
        animated.beams.forEach((beam) => { beam.visible = !state.dissolved[beam.userData.sieveBeam]; });
        return result.event;
      }
      if (sw.kind === 'gate') {
        const result = logic.applyGate(state, sw.id);
        if (result.event === 'composite-slide') {
          sliding = true;
          slideT = 0;
          load('aqueduct').catch(() => {});
        }
        return result.event;
      }
      if (sw.kind === 'outlier') {
        const result = logic.tagOutlier(state, sw.id);
        if (result.balanced && animated.silence) animated.silence.visible = true;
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
      if (animated.sieveRim) animated.sieveRim.uniforms.uPower.value = logic.sieveOpen(state) ? 7 : 1.6;
      if (animated.maatRim) animated.maatRim.uniforms.uPower.value = logic.maatBalanced(state) ? 7 : 2.2;
    }

    function update(time) {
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
        active.shared.uFogDensity.value = fog ? fog.density : 0;
        if (fog) active.shared.uFogColor.value.copy(fog.color);
      }
      animate(t);

      laser.visible = inside && Boolean(active);
      if (!laser.visible) {
        hover = null;
        spark.visible = false;
        return { inside, room };
      }

      raycaster.camera = camera;
      raycaster.set(eye, gaze);
      raycaster.far = config.PYRAMID.rayRange;
      const hits = raycaster.intersectObjects(interactives.filter(shown), false);
      hover = hits.length ? hits[0].object : null;

      // The ray leaves from below the eye line, so it reads as a slender upright thread of light.
      from.copy(eye).addScaledVector(up, -0.62 * S).addScaledVector(gaze, 1.1 * S).applyMatrix4(toRoom);
      if (hover) to.setFromMatrixPosition(hover.matrixWorld).applyMatrix4(toRoom);
      else to.copy(eye).addScaledVector(gaze, 24 * S).applyMatrix4(toRoom);
      span.subVectors(to, from);
      const length = Math.max(0.1, span.length());
      laser.position.copy(from).addScaledVector(span, 0.5);
      laser.quaternion.setFromUnitVectors(UP, span.normalize());
      rayCore.scale.set(0.0085, length, 0.0085);
      const width = hover ? 0.075 : 0.045;
      rayHalo.scale.set(width, length, width);
      spark.visible = Boolean(hover);
      if (hover) {
        spark.position.copy(to);
        if (hover.userData.switch.kind === 'chimney') logic.sweepNode(state, hover.userData.switch.id);
      }
      return { inside, room, hover };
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
        return true;
      }
      const world = space.toWorld(animated.slide.getPoint(slideT));
      rig.object3D.position.set(world.x, world.y + 1.4 * S, world.z);
      return true;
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
      sliding() { return sliding; }
    };
  }

  AFRAME.registerComponent('pyramid-world', {
    init() {
      this.api = null;
    },
    // Nothing is built or downloaded until the pilot asks for the pyramid.
    spawn() {
      if (!this.api) {
        this.api = createPyramid(this.el.object3D, this.el.sceneEl);
        window.GlidePyramid = this.api;
      }
      return this.api;
    },
    tick(time) {
      if (this.api) this.api.updateLaser(time);
    }
  });
})();
