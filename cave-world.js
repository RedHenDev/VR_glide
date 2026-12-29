/* global AFRAME, THREE, GlideCaveField, GlideStreaming, GlideMaterials, GlideAtmosphere, GlideLighting, GlideRockCollision, GlideLoadingGraphic */
AFRAME.registerComponent('cave-world', {
  init() {
    this.config = GlideCaveField.config;
    this.size = this.config.chunkSize;
    this.cells = this.config.cellsPerChunk;
    this.edits = [];
    this.editRevision = 0;
    this.chunks = new Map();
    this.proxies = new Map();
    this.transitions = new Map();
    this.revisions = new Map();
    this.desired = new Map();
    this.inFlight = null;
    this.lastCenter = '';
    this.center = [0, 0, 0];
    this.direction = [0, 0, -1];
    this.previousPosition = null;
    this.horizonKey = '';
    this.seed = window.glideSeed || 0;
    if (window.GlideCaveField && window.GlideCaveField.setSeed) window.GlideCaveField.setSeed(this.seed);
    this.horizon = null;
    this.lastCheck = 0;
    this.ready = false;
    this.loading = document.querySelector('#world-loading');
    this.setLoadingMessage = (text) => {
      if (window.GlideLoadingGraphic && window.GlideLoadingGraphic.setMessage) window.GlideLoadingGraphic.setMessage(text);
      else if (this.loading) this.loading.textContent = text;
    };
    this.rig = document.querySelector('#rig');
    this.night = Boolean(window.glideNight);
    this.sky = GlideAtmosphere.createSky(THREE);
    this.sky.setNight(this.night);
    this.rig.object3D.add(this.sky.mesh);
    this.caveLighting = GlideLighting.createCaveLighting(THREE);
    this.el.object3D.add(this.caveLighting.group);
    this.atmosphereFx = GlideLighting.createAtmosphereFx(THREE, this.el.object3D);
    this.atmosphereFx.setNight(this.night);
    this.lamp = document.querySelector('#cave-light');
    this.skyLight = document.querySelector('#sky-light');
    this.sunLight = document.querySelector('#sun-light');
    this.fillLight = document.querySelector('#fill-light');
    this.geologyTexture = GlideMaterials.createRockTexture(THREE);
    this.geologyUniform = { value: this.geologyTexture };
    this.geologyRemap = { value: new THREE.Vector2(1, 0) };
    this.mossUniform = { value: this.geologyTexture };
    this.texturesReady = { stone: false, moss: false };
    this.geologyImage = new THREE.TextureLoader().load('stone-detail.jpg', (texture) => {
      if (this.removed) { texture.dispose(); return; }
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 2;
      this.geologyUniform.value = texture;
      this.geologyRemap.value.set(4, -0.35);
      this.texturesReady.stone = true;
      if (this.rockMaterial) this.rockMaterial.needsUpdate = true;
      this.updateReady();
    }, undefined, () => { this.texturesReady.stone = true; this.updateReady(); });
    this.mossImage = new THREE.TextureLoader().load('moss-detail.jpg', (texture) => {
      if (this.removed) { texture.dispose(); return; }
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 2;
      this.mossUniform.value = texture;
      this.texturesReady.moss = true;
      this.updateReady();
    }, undefined, () => { this.texturesReady.moss = true; this.updateReady(); });
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => GlideMaterials.addRockDetail(shader, this.geologyUniform, this.geologyRemap, this.mossUniform);
    this.coverageCenter = new THREE.Vector3();
    this.coverageDirty = true;
    this.syncStreamingBuffers();
    this.horizonMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: true, alphaTest: 0.02, roughness: 1, flatShading: false, side: THREE.DoubleSide });
    this.horizonCoverageActive = { value: 0 };
    this.horizonMaterial.onBeforeCompile = (shader) => {
      this.horizonShader = shader;
      GlideMaterials.addRockDetail(shader, this.geologyUniform, this.geologyRemap, this.mossUniform);
      shader.uniforms.coverageMap = { value: this.coverageTexture };
      shader.uniforms.coverageCenter = { value: this.coverageCenter };
      shader.uniforms.chunkSize = { value: this.size };
      shader.uniforms.coverageWidth = { value: this.coverageWidth };
      shader.uniforms.coverageHeight = { value: this.coverageHeight };
      shader.uniforms.coverageActive = this.horizonCoverageActive;
      shader.vertexShader = 'varying vec3 horizonWorldPosition;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nhorizonWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'uniform sampler2D coverageMap; uniform vec3 coverageCenter; uniform float chunkSize; uniform float coverageWidth; uniform float coverageHeight; uniform float coverageActive; varying vec3 horizonWorldPosition;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (coverageActive < 0.5) return;\nvec3 coverageCell = floor(horizonWorldPosition / chunkSize) - coverageCenter + vec3((coverageWidth - 1.0) * 0.5, (coverageHeight - 1.0) * 0.5, (coverageWidth - 1.0) * 0.5);\nif (coverageCell.x >= 0.0 && coverageCell.x < coverageWidth && coverageCell.y >= 0.0 && coverageCell.y < coverageHeight && coverageCell.z >= 0.0 && coverageCell.z < coverageWidth) {\n  vec2 coverageUV = vec2((coverageCell.x + 0.5) / coverageWidth, (coverageCell.z + coverageCell.y * coverageWidth + 0.5) / (coverageWidth * coverageHeight));\n  float fadeThreshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\n  if (fadeThreshold < texture2D(coverageMap, coverageUV).r) discard;\n}');
    };
    const startLook = GlideLighting.lookFor(this.night);
    this.skyColor = new THREE.Color(startLook.sky);
    this.caveColor = new THREE.Color(startLook.cave);
    this.atmosphere = new THREE.Color();
    this.rockColor = new THREE.Color(0x7a7a78);
    this.grassColor = new THREE.Color(0x526e4a);
    this.caveRockColor = new THREE.Color(0x63797c);
    this.rockMaterial = new THREE.MeshStandardMaterial({
      color: 0x6e6e6c,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: false,
      transparent: true,
      alphaTest: 0.05
    });
    this.rockNormalMap = this.createRockNormalMap(THREE);
    this.rockRoughnessMap = this.createRockRoughnessMap(THREE);
    this.rockMetalnessMap = this.createRockMetalnessMap(THREE);
    this.rockMaterial.normalMap = this.rockNormalMap;
    this.rockMaterial.normalScale = new THREE.Vector2(2.2, 2.2);
    this.rockMaterial.roughnessMap = this.rockRoughnessMap;
    this.rockMaterial.metalnessMap = this.rockMetalnessMap;
    // Do not assign the brown stone texture as the base map; keep grey base colour.
    this.rockMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute float instanceFade; attribute float instanceGlow; varying float rockFade; varying float rockGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrockFade = instanceFade; rockGlow = instanceGlow;');
      shader.fragmentShader = 'varying float rockFade; varying float rockGlow;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(0.52), diffuseColor.rgb, 0.35);\ndiffuseColor.a *= rockFade;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.01, 0.05, 0.08) * rockGlow;');
    };
    this.rockVariants = this.createRockVariants(THREE);
    this.rocks = this.rockVariants.map((geometry) => {
      geometry.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(new Float32Array(this.config.maxVisibleRocks), 1).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute('instanceGlow', new THREE.InstancedBufferAttribute(new Float32Array(this.config.maxVisibleRocks), 1).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geometry, this.rockMaterial, this.config.maxVisibleRocks);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.el.object3D.add(mesh);
      return mesh;
    });
    this.rockMatrix = new THREE.Matrix4();
    this.rockPosition = new THREE.Vector3();
    this.rockScale = new THREE.Vector3();
    this.rockRotation = new THREE.Quaternion();
    this.rockSpin = new THREE.Quaternion();
    this.rockNormal = new THREE.Vector3();
    this.rockAxis = new THREE.Vector3(0, 1, 0);
    this.rockShade = new THREE.Color();
    this.crystalColor = new THREE.Color(0x78aeb5);
    this.rockSlots = [];
    this.rocksDirty = true;
    this.rockFadesDirty = false;
    this.worker = new Worker(new URL('cave-worker.bundle.js', document.baseURI));
    this.worker.onmessage = (event) => this.receiveChunk(event.data);
    this.worker.onerror = () => { this.failed = true; this.loading.hidden = false; this.setLoadingMessage('WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.'); };
    this.plantsDirty = false;
    if (window.GlideVegetation) {
      this.vegetation = GlideVegetation.createVegetation(THREE, this.el.object3D);
    }
    this.applyFog();
  },

  applyFog() {
    const fogLook = GlideLighting && GlideLighting.FOG;
    if (!fogLook) return;
    const sceneEl = this.el.sceneEl;
    const scene = sceneEl && sceneEl.object3D;
    const fog = scene && scene.fog;
    if (fog && fog.isFog && fog.near === fogLook.near && fog.far === fogLook.far && fog.color.getHex() === fogLook.color) return;
    const color = (GlideLighting.fogCssColor && GlideLighting.fogCssColor()) || '#6ec9c4';
    if (sceneEl && sceneEl.setAttribute) {
      sceneEl.setAttribute('fog', { type: 'linear', color, near: fogLook.near, far: fogLook.far });
    }
    if (!scene) return;
    if (!scene.fog || !scene.fog.isFog) scene.fog = new THREE.Fog(fogLook.color, fogLook.near, fogLook.far);
    else {
      scene.fog.color.setHex(fogLook.color);
      scene.fog.near = fogLook.near;
      scene.fog.far = fogLook.far;
    }
  },

  syncStreamingBuffers() {
    this.size = this.config.chunkSize;
    this.cells = this.config.cellsPerChunk;
    const coverageWidth = (this.config.retainChunkRadius + 1) * 2 + 1;
    const coverageHeight = (this.config.retainVerticalRadius + 1) * 2 + 1;
    if (this.coverageWidth !== coverageWidth || this.coverageHeight !== coverageHeight || !this.coverageTexture) {
      this.coverageWidth = coverageWidth;
      this.coverageHeight = coverageHeight;
      this.coveragePixels = new Uint8Array(coverageWidth * coverageWidth * coverageHeight * 4);
      if (this.coverageTexture) this.coverageTexture.dispose();
      this.coverageTexture = new THREE.DataTexture(this.coveragePixels, coverageWidth, coverageWidth * coverageHeight, THREE.RGBAFormat);
      this.coverageTexture.needsUpdate = true;
      this.coverageDirty = true;
    }
    if (this.horizonShader) {
      this.horizonShader.uniforms.coverageMap.value = this.coverageTexture;
      this.horizonShader.uniforms.coverageWidth.value = this.coverageWidth;
      this.horizonShader.uniforms.coverageHeight.value = this.coverageHeight;
      this.horizonShader.uniforms.chunkSize.value = this.size;
    }
  },

  setNight(enabled) {
    this.night = Boolean(enabled);
    window.glideNight = this.night;
    if (this.sky && this.sky.setNight) this.sky.setNight(this.night);
    if (this.atmosphereFx) this.atmosphereFx.setNight(this.night);
    const look = GlideLighting.lookFor(this.night);
    this.skyColor.setHex(look.sky);
    this.caveColor.setHex(look.cave);
    this.lastCheck = 0;
  },

  tick(time) {
    if (this.vegetation) this.vegetation.update(time);
    const positionNow = this.rig.object3D.position;
    if (this.sky && this.sky.update) this.sky.update(time);
    if (this.atmosphereFx) this.atmosphereFx.update(time, positionNow, this.underground || 0, this.el.sceneEl, GlideCaveField);
    this.updateTransitions();
    if (this.coverageDirty) this.updateHorizonCoverage();
    if (this.rocksDirty) this.updateRocks();
    else if (this.rockFadesDirty) this.updateRockFades();
    if (this.plantsDirty) this.updatePlants();
    if (typeof window !== 'undefined' && window.glideLandscapeApplied === false) return;
    this.syncStreamingBuffers();
    if (time - this.lastCheck < 400) return;
    this.lastCheck = time;
    const renderer = this.el.sceneEl.renderer;
    if (renderer && !this.el.sceneEl.is('vr-mode')) {
      const ratio = Math.min(window.devicePixelRatio || 1, this.config.maxPixelRatio);
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    }
    const position = this.rig.object3D.position;
    if (this.previousPosition) {
      const movement = [position.x - this.previousPosition[0], position.y - this.previousPosition[1], position.z - this.previousPosition[2]];
      const length = Math.hypot(...movement);
      if (length > 0.1) this.direction = movement.map((value) => value / length);
    }
    this.previousPosition = [position.x, position.y, position.z];
    const depth = GlideCaveField.surfaceHeight(position.x, position.z) - position.y;
    const underground = THREE.MathUtils.clamp((depth + 5) / 30, 0, 1);
    this.underground = underground;
    const opening = GlideLighting.nearbyOpening(position, GlideCaveField);
    const nearEntrance = opening.open ? opening.strength : 0;
    // Darken the view into entrances even from above ground so the sky does not show through
    const entranceDark = nearEntrance * (0.75 + 0.25 * underground);
    const caveDark = Math.max(underground * 0.7, entranceDark);
    const emerging = Math.max(0, 1 - underground) * nearEntrance;
    const dazzle = emerging * emerging * 1.6;
    this.sky.setUnderground(caveDark);
    this.caveLighting.update(position, underground, GlideCaveField);
    const look = GlideLighting.lookFor(this.night);
    this.lamp.setAttribute('light', 'intensity', 0.1 + 0.9 * caveDark);
    this.skyLight.setAttribute('light', 'intensity', (look.hemiIntensity - look.hemiIntensity * 0.7 * caveDark) + dazzle * 0.55);
    this.sunLight.setAttribute('light', 'intensity', (look.keyIntensity - look.keyIntensity * 0.82 * caveDark) + dazzle * 0.9);
    if (this.fillLight) this.fillLight.setAttribute('light', 'intensity', look.fillIntensity * (1 - 0.75 * caveDark));
    this.atmosphere.copy(this.skyColor).lerp(this.caveColor, caveDark);
    const scene = this.el.sceneEl.object3D;
    if (scene.background && scene.background.isColor) scene.background.copy(this.atmosphere);
    this.applyFog();
    const center = [position.x, position.y, position.z].map((value) => Math.floor(value / this.size));
    const centerKey = center.join(',');
    if (centerKey !== this.lastCenter) {
      this.lastCenter = centerKey;
      this.center = center;
      this.rocks.forEach((mesh) => mesh.position.set(center[0] * this.size, center[1] * this.size, center[2] * this.size));
      this.updateDesired(center);
      this.updateHorizonCoverage();
      this.rocksDirty = true;
      this.updateRocks();
    }
    this.requestNext();
  },

  updateDesired(center) {
    this.coverageDirty = true;
    this.desired = GlideStreaming.desiredChunks(center, this.config);
    for (const [key, chunk] of this.chunks) {
      const coordinates = key.split(',').map(Number);
      if (!GlideStreaming.retained(coordinates, center, this.config)) {
        if (this.ready && (chunk.active || chunk.transition)) this.fadeChunk(key, chunk, 0, true);
        else this.removeChunk(key, chunk, true);
      } else {
        const active = GlideStreaming.visible(coordinates, center, this.config);
        if (active && (!chunk.active || (chunk.transition && chunk.transition.retire))) {
          chunk.active = true;
          if (chunk.rocks.length) this.rocksDirty = true;
          if (chunk.plants && chunk.plants.length) this.plantsDirty = true;
          if (chunk.mesh) chunk.mesh.visible = true;
          this.fadeChunk(key, chunk, 1, false);
        } else if (!active && chunk.active) {
          chunk.active = false;
          if (chunk.rocks.length) this.rocksDirty = true;
          if (chunk.plants && chunk.plants.length) this.plantsDirty = true;
          if (this.ready) this.fadeChunk(key, chunk, 0, false);
          else {
            if (chunk.mesh) chunk.mesh.visible = false;
          }
        }
      }
    }
    for (const [key, proxy] of this.proxies) {
      if (!GlideStreaming.visible(key.split(',').map(Number), center, this.config)) this.removeProxy(key, proxy);
    }
  },

  updateHorizonCoverage() {
    GlideStreaming.horizonCoverage(this.chunks, this.center, this.config, this.coveragePixels, this.proxies);
    this.coverageCenter.set(...this.center);
    this.coverageTexture.needsUpdate = true;
    this.coverageDirty = false;
  },

  coreReady() {
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const key = [this.center[0] + x, this.center[1] + y, this.center[2] + z].join(',');
          const chunk = this.chunks.get(key);
          if (!chunk || chunk.revision !== (this.revisions.get(key) || 0)) return false;
        }
      }
    }
    return true;
  },

  requestNext() {
    if (this.inFlight || this.failed) return;
    if (typeof window !== 'undefined' && window.glideLandscapeApplied === false) return;
    if (this.syncStreamingBuffers) this.syncStreamingBuffers();
    else {
      this.size = this.config.chunkSize;
      this.cells = this.config.cellsPerChunk;
    }
    const pending = Array.from(this.desired.values()).filter((item) => {
      const current = this.chunks.get(item.key);
      return !current || current.revision !== (this.revisions.get(item.key) || 0);
    }).sort((first, second) => GlideStreaming.compareChunks(first, second, this.center, this.direction, this.config));
    const visiblePending = pending.length && GlideStreaming.visible(pending[0].coordinates, this.center, this.config);
    if (this.lastCenter && GlideStreaming.horizonNeedsRefresh(this.center, this.horizonCenter) && this.coreReady() && (!this.ready || !visiblePending || GlideStreaming.horizonNeedsRefresh(this.center, this.horizonCenter, 4))) {
      this.inFlight = 'horizon';
      this.worker.postMessage({ type: 'horizon', key: this.lastCenter, center: this.center.slice(), size: this.size, seed: this.seed, config: this.config });
      return;
    }
    if (!pending.length) return;
    const item = pending[0];
    const revision = this.revisions.get(item.key) || 0;
    this.inFlight = item.key;
    const proxy = this.ready && this.underground > 0.5 && this.proxies.size < 2 && GlideStreaming.visible(item.coordinates, this.center, this.config) && !this.chunks.has(item.key) && !this.proxies.has(item.key);
    this.worker.postMessage({ type: proxy ? 'proxy' : undefined, key: item.key, revision, editRevision: this.editRevision, origin: item.coordinates.map((value) => value * this.size), size: this.size, cells: this.cells, edits: this.edits, seed: this.seed, config: this.config });
  },

  receiveChunk(data) {
    this.inFlight = null;
    if (data.error) {
      this.failed = true;
      this.loading.hidden = false;
      this.setLoadingMessage('WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.');
      return;
    }
    if (data.type === 'horizon') {
      const horizonCenter = data.key.split(',').map(Number);
      if (!GlideStreaming.horizonNeedsRefresh(this.center, horizonCenter)) {
        if (this.horizon) {
          this.el.object3D.remove(this.horizon);
          this.horizon.geometry.dispose();
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 4));
        geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
        geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
        geometry.setAttribute('mossMask', new THREE.BufferAttribute(data.mossMask || new Float32Array(data.positions.length / 3).fill(1), 1));
        geometry.computeBoundingSphere();
        this.horizon = new THREE.Mesh(geometry, this.horizonMaterial);
        this.horizon.position.set(...data.origin);
        this.el.object3D.add(this.horizon);
        this.horizonKey = data.key;
        this.horizonCenter = horizonCenter;
        this.updateReady();
      }
      this.requestNext();
      return;
    }
    if (data.type === 'proxy') {
      if (GlideStreaming.visible(data.key.split(',').map(Number), this.center, this.config) && !this.chunks.has(data.key) && data.editRevision === this.editRevision && data.revision === (this.revisions.get(data.key) || 0)) {
        const origin = data.key.split(',').map((coordinate) => Number(coordinate) * this.size);
        const mesh = this.createChunkMesh(data, origin);
        this.proxies.set(data.key, { mesh, active: true, opacity: mesh ? 1 : 0, revision: data.revision });
        this.coverageDirty = true;
      }
      this.requestNext();
      return;
    }
    if (GlideStreaming.retained(data.key.split(',').map(Number), this.center, this.config) && data.editRevision === this.editRevision && data.revision === (this.revisions.get(data.key) || 0)) {
      const previous = this.chunks.get(data.key);
      if (previous) this.removeChunk(data.key, previous, false);
      const origin = data.key.split(',').map((coordinate) => Number(coordinate) * this.size);
      const mesh = this.createChunkMesh(data, origin);
      const active = GlideStreaming.visible(data.key.split(',').map(Number), this.center, this.config);
      if (mesh) mesh.visible = active;
      const chunk = { mesh, proxy: this.proxies.get(data.key) || null, rocks: data.rocks, plants: data.plants || [], active, revision: data.revision, opacity: !active || (this.ready && !previous) ? 0 : 1 };
      this.chunks.set(data.key, chunk);
      this.coverageDirty = true;
      if (chunk.rocks.length && active) this.rocksDirty = true;
      if (chunk.plants.length && active) this.plantsDirty = true;
      if (active && chunk.opacity === 0) this.fadeChunk(data.key, chunk, 1, false);
      this.updateReady();
    }
    this.requestNext();
  },

  createChunkMesh(data, origin) {
    if (!data.indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geometry.setAttribute('mossMask', new THREE.BufferAttribute(data.mossMask || new Float32Array(data.positions.length / 3).fill(1), 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(...origin);
    this.el.object3D.add(mesh);
    return mesh;
  },

  updateReady() {
    const texturesReady = this.texturesReady.stone && this.texturesReady.moss;
    if (!this.ready && typeof window !== 'undefined' && window.GlideLoadingGraphic && window.GlideLoadingGraphic.setProgress) {
      const radius = this.config.visibleChunkRadius;
      const vertical = this.config.visibleVerticalRadius;
      let loaded = 0;
      for (let x = -radius; x <= radius; x++) {
        for (let y = -vertical; y <= vertical; y++) {
          for (let z = -radius; z <= radius; z++) {
            const key = [this.center[0] + x, this.center[1] + y, this.center[2] + z].join(',');
            const chunk = this.chunks.get(key);
            if (chunk && chunk.revision === (this.revisions.get(key) || 0)) loaded++;
          }
        }
      }
      const total = (radius * 2 + 1) ** 2 * (vertical * 2 + 1);
      const extras = (this.texturesReady.stone ? 1 : 0) + (this.texturesReady.moss ? 1 : 0) + (this.horizon ? 1 : 0);
      window.GlideLoadingGraphic.setProgress((loaded / total) * 0.9 + (extras / 3) * 0.1);
    }
    let visibleSolid = true;
    if (texturesReady && this.horizon && !GlideStreaming.horizonNeedsRefresh(this.center, this.horizonCenter) && GlideStreaming.visibleReady(this.chunks, this.revisions, this.center, this.config)) {
      for (let x = -this.config.visibleChunkRadius; x <= this.config.visibleChunkRadius && visibleSolid; x++) {
        for (let y = -this.config.visibleVerticalRadius; y <= this.config.visibleVerticalRadius && visibleSolid; y++) {
          for (let z = -this.config.visibleChunkRadius; z <= this.config.visibleChunkRadius && visibleSolid; z++) {
            const key = [this.center[0] + x, this.center[1] + y, this.center[2] + z].join(',');
            const chunk = this.chunks.get(key);
            if (!chunk || chunk.opacity < 0.99 || chunk.transition) visibleSolid = false;
          }
        }
      }
    } else {
      visibleSolid = false;
    }
    if (!this.ready && texturesReady && visibleSolid) {
      this.ready = true;
      // Keep horizon as solid fill underneath detailed chunks to avoid startup gaps
      // this.horizonCoverageActive.value = 1;
      this.loading.hidden = true;
    }
  },

  fadeChunk(key, chunk, target, retire) {
    if (chunk.transition && chunk.transition.target === target && chunk.transition.retire === retire) return;
    if (!chunk.mesh && !chunk.rocks.length && !(chunk.proxy && chunk.proxy.mesh)) {
      this.setChunkOpacity(chunk, target);
      if (chunk.proxy) this.removeProxy(key, chunk.proxy);
      if (retire) this.removeChunk(key, chunk, true);
      return;
    }
    if (!chunk.fadeMaterials) {
      chunk.fadeMaterials = [];
      if (chunk.mesh) {
        const material = this.material.clone();
        material.onBeforeCompile = (shader) => {
          this.material.onBeforeCompile(shader);
          shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat fadeThreshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\nif (opacity <= fadeThreshold) discard;');
        };
        chunk.mesh.material = material;
        chunk.fadeMaterials.push(material);
      }
      if (chunk.proxy && chunk.proxy.mesh) {
        const material = this.material.clone();
        material.onBeforeCompile = (shader) => {
          this.material.onBeforeCompile(shader);
          shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat fadeThreshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\nif (opacity > fadeThreshold) discard;');
        };
        chunk.proxy.mesh.material = material;
        chunk.fadeMaterials.push(material);
      }
    }
    chunk.transition = { start: performance.now(), from: chunk.opacity, target, retire };
    this.transitions.set(key, chunk);
    this.setChunkOpacity(chunk, chunk.opacity);
  },

  setChunkOpacity(chunk, opacity) {
    if (chunk.opacity !== opacity) this.coverageDirty = true;
    chunk.opacity = opacity;
    if (chunk.mesh) chunk.mesh.material.opacity = opacity;
    if (chunk.proxy && chunk.proxy.mesh) chunk.proxy.mesh.material.opacity = opacity;
    if (chunk.rocks.length) this.rockFadesDirty = true;
  },

  createRockNormalMap(THREE) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        // Multi-octave noise for detailed bump
        let nx = 0, ny = 0;
        nx += Math.sin(u * 18 + v * 7) * 0.25;
        ny += Math.cos(v * 16 + u * 5) * 0.25;
        nx += Math.sin(u * 47 + v * 23) * 0.12;
        ny += Math.cos(v * 41 - u * 19) * 0.12;
        nx += Math.sin(u * 93 + v * 61) * 0.06;
        ny += Math.cos(v * 87 + u * 53) * 0.06;
        // Crack-like ridges
        const crack = Math.max(0, Math.sin(u * 31 + v * 17) * Math.sin(v * 29 - u * 11));
        nx += crack * 0.15;
        ny += crack * 0.1;
        const nz = 1;
        const len = Math.hypot(nx, ny, nz);
        const i = (x + y * size) * 4;
        image.data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
        image.data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
        image.data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  },

  createRockRoughnessMap(THREE) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = 0.65 + 0.25 * Math.sin(x * 0.15) * Math.cos(y * 0.12) + 0.1 * Math.sin(x * 0.8 + y * 0.6);
        const i = (x + y * size) * 4;
        const v = Math.round(Math.max(0, Math.min(1, n)) * 255);
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  },

  createRockMetalnessMap(THREE) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = 0.05 + 0.08 * Math.max(0, Math.sin(x * 0.3 + y * 0.2));
        const i = (x + y * size) * 4;
        const v = Math.round(Math.max(0, Math.min(1, n)) * 255);
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  },

  createRockVariants(THREE) {
    const variants = [];
    const makeSlab = (w, h, d) => new THREE.BoxGeometry(w, h, d, 2, 1, 2);
    const makeWedge = () => {
      const g = new THREE.CylinderGeometry(0.6, 1.1, 0.5, 5, 1);
      g.rotateX(Math.PI / 2);
      return g;
    };

    for (let v = 0; v < GlideRockCollision.variantCount; v++) {
      const parts = [];
      for (const part of GlideRockCollision.variantParts(v)) {
        const geometry = part.kind === 'wedge' ? makeWedge() : makeSlab(part.w, part.h, part.d);
        geometry.translate(part.x, part.y, part.z);
        parts.push(geometry);
      }
      const merged = this.mergeGeometries(THREE, parts);
      merged.computeVertexNormals();
      if (merged.attributes.uv) merged.computeTangents();
      variants.push(merged);
    }
    return variants;
  },

  mergeGeometries(THREE, geometries) {
    let vertexCount = 0;
    let indexCount = 0;
    for (const g of geometries) {
      vertexCount += g.attributes.position.count;
      indexCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(indexCount);
    let vOffset = 0;
    let iOffset = 0;
    for (const g of geometries) {
      const pos = g.attributes.position;
      const idx = g.index;
      const start = vOffset;
      for (let i = 0; i < pos.count; i++) {
        positions[(vOffset + i) * 3] = pos.getX(i);
        positions[(vOffset + i) * 3 + 1] = pos.getY(i);
        positions[(vOffset + i) * 3 + 2] = pos.getZ(i);
      }
      if (idx) {
        for (let i = 0; i < idx.count; i++) indices[iOffset + i] = idx.getX(i) + start;
        iOffset += idx.count;
      } else {
        for (let i = 0; i < pos.count; i++) indices[iOffset + i] = start + i;
        iOffset += pos.count;
      }
      vOffset += pos.count;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return geometry;
  },
  updateRocks() {
    const counts = this.rocks.map(() => 0);
    this.rockSlots = [];
    for (const chunk of this.chunks.values()) {
      if (!chunk.active && !chunk.transition) continue;
      for (const rock of chunk.rocks) {
        const variant = GlideRockCollision.variantIndex(rock, this.rocks.length);
        const mesh = this.rocks[variant];
        const count = counts[variant];
        if (count >= this.config.maxVisibleRocks) continue;
        this.rockPosition.set(rock.x - mesh.position.x, rock.y - mesh.position.y, rock.z - mesh.position.z);
        this.rockScale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
        if (typeof rock.normalY === 'number') {
          this.rockNormal.set(rock.normalX, rock.normalY, rock.normalZ);
          this.rockRotation.setFromUnitVectors(this.rockAxis, this.rockNormal);
          this.rockSpin.setFromAxisAngle(this.rockAxis, rock.rotation);
          this.rockRotation.multiply(this.rockSpin);
        } else {
          this.rockRotation.setFromAxisAngle(this.rockAxis, rock.rotation);
        }
        this.rockMatrix.compose(this.rockPosition, this.rockRotation, this.rockScale);
        mesh.setMatrixAt(count, this.rockMatrix);
        this.rockShade.copy(rock.mineral ? this.crystalColor : rock.moss ? this.grassColor : typeof rock.normalY === 'number' ? this.caveRockColor : this.rockColor).multiplyScalar(rock.shade);
        const firstColor = !mesh.instanceColor;
        mesh.setColorAt(count, this.rockShade);
        if (firstColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        const fade = mesh.geometry.getAttribute('instanceFade');
        const glow = mesh.geometry.getAttribute('instanceGlow');
        fade.setX(count, chunk.opacity);
        glow.setX(count, rock.mineral ? 1 : 0);
        counts[variant]++;
      }
    }
    this.rocks.forEach((mesh, i) => {
      mesh.count = counts[i];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.geometry.getAttribute('instanceFade').needsUpdate = true;
      mesh.geometry.getAttribute('instanceGlow').needsUpdate = true;
    });
    this.rocksDirty = false;
    this.rockFadesDirty = false;
  },

  updateRockFades() {
    for (const mesh of this.rocks) {
      const fade = mesh.geometry.getAttribute('instanceFade');
      if (fade) fade.needsUpdate = true;
    }
    this.rockFadesDirty = false;
  },

  updateTransitions() {
    const now = performance.now();
    for (const [key, chunk] of this.transitions) {
      const transition = chunk.transition;
      const progress = Math.min(1, (now - transition.start) / Math.max(1, this.config.chunkFadeMilliseconds));
      this.setChunkOpacity(chunk, THREE.MathUtils.lerp(transition.from, transition.target, progress));
      if (progress < 1) continue;
      if (transition.retire) {
        this.removeChunk(key, chunk, true);
      } else {
        if (transition.target === 0) {
          if (chunk.mesh) chunk.mesh.visible = false;
        }
        if (chunk.mesh) chunk.mesh.material = this.material;
        if (chunk.proxy) this.removeProxy(key, chunk.proxy);
        chunk.fadeMaterials.forEach((material) => material.dispose());
        chunk.fadeMaterials = null;
        chunk.transition = null;
        this.coverageDirty = true;
        if (chunk.rocks.length && transition.target === 0) this.rocksDirty = true;
        if (chunk.plants && chunk.plants.length && transition.target === 0) this.plantsDirty = true;
        this.transitions.delete(key);
      }
    }
  },

  removeChunk(key, chunk, clearRevision) {
    this.coverageDirty = true;
    this.transitions.delete(key);
    if (chunk.mesh) {
      this.el.object3D.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    }
    if (chunk.proxy) this.removeProxy(key, chunk.proxy);
    if (chunk.fadeMaterials) chunk.fadeMaterials.forEach((material) => material.dispose());
    if (chunk.rocks.length) this.rocksDirty = true;
    if (chunk.plants && chunk.plants.length) this.plantsDirty = true;
    if (this.chunks.get(key) === chunk) this.chunks.delete(key);
    if (clearRevision) this.revisions.delete(key);
  },

  removeProxy(key, proxy) {
    if (proxy.mesh) {
      this.el.object3D.remove(proxy.mesh);
      proxy.mesh.geometry.dispose();
    }
    if (this.proxies.get(key) === proxy) this.proxies.delete(key);
    const chunk = this.chunks.get(key);
    if (chunk && chunk.proxy === proxy) chunk.proxy = null;
    this.coverageDirty = true;
  },

  refreshTerrain() {
    this.editRevision++;
    this.horizonCenter = null;
    for (const item of this.desired.values()) {
      this.revisions.set(item.key, (this.revisions.get(item.key) || 0) + 1);
    }
    for (const [key, proxy] of this.proxies) this.removeProxy(key, proxy);
    this.requestNext();
  },

  applyEdit(edit) {
    if (!edit || !['carve', 'fill'].includes(edit.mode) || !['x', 'y', 'z', 'radius'].every((key) => Number.isFinite(edit[key])) || edit.radius <= 0 || edit.radius > 200) {
      throw new TypeError('Expected a carve or fill edit with finite coordinates and a radius from 0 to 200');
    }
    this.edits.push({ mode: edit.mode, x: edit.x, y: edit.y, z: edit.z, radius: edit.radius });
    this.editRevision++;
    for (const item of this.desired.values()) {
      const overlaps = item.coordinates.every((coordinate, axis) => {
        const value = [edit.x, edit.y, edit.z][axis];
        return value + edit.radius >= coordinate * this.size && value - edit.radius <= (coordinate + 1) * this.size;
      });
      if (overlaps) this.revisions.set(item.key, (this.revisions.get(item.key) || 0) + 1);
    }
    for (const [key, proxy] of this.proxies) {
      if (proxy.revision !== (this.revisions.get(key) || 0)) this.removeProxy(key, proxy);
    }
    this.requestNext();
  },

  remove() {
    this.removed = true;
    this.worker.terminate();
    this.chunks.forEach((chunk, key) => this.removeChunk(key, chunk, true));
    this.proxies.forEach((proxy, key) => this.removeProxy(key, proxy));
    if (this.horizon) this.horizon.geometry.dispose();
    this.material.dispose();
    this.geologyTexture.dispose();
    this.geologyImage.dispose();
    this.mossImage.dispose();
    this.rig.object3D.remove(this.sky.mesh);
    this.sky.dispose();
    this.el.object3D.remove(this.caveLighting.group);
    this.caveLighting.dispose();
    if (this.atmosphereFx) this.atmosphereFx.dispose();
    this.horizonMaterial.dispose();
    this.coverageTexture.dispose();
    this.rockVariants.forEach((g) => g.dispose());
    this.rocks.forEach((m) => m.dispose());
    this.rockMaterial.dispose();
    if (this.vegetation) this.vegetation.dispose();
  },

  updatePlants() {
    if (!this.vegetation) {
      this.plantsDirty = false;
      return;
    }
    const plants = [];
    for (const chunk of this.chunks.values()) {
      if (!chunk.active && !chunk.transition) continue;
      if (chunk.plants) plants.push(...chunk.plants);
    }
    this.vegetation.setPlants(plants);
    this.plantsDirty = false;
  }
});