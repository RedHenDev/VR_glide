/* global AFRAME, THREE, GlideCaveField, GlideStreaming */
AFRAME.registerComponent('cave-world', {
  init() {
    this.config = GlideCaveField.config;
    this.size = this.config.chunkSize;
    this.cells = this.config.cellsPerChunk;
    this.edits = [];
    this.editRevision = 0;
    this.chunks = new Map();
    this.transitions = new Map();
    this.revisions = new Map();
    this.desired = new Map();
    this.inFlight = null;
    this.lastCenter = '';
    this.center = [0, 0, 0];
    this.direction = [0, 0, -1];
    this.previousPosition = null;
    this.horizonKey = '';
    this.horizon = null;
    this.lastCheck = 0;
    this.ready = false;
    this.loading = document.querySelector('#world-loading');
    this.rig = document.querySelector('#rig');
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    this.horizonMaterial = new THREE.MeshStandardMaterial({ color: 0x879a81, vertexColors: true, transparent: true, depthWrite: true, alphaTest: 0.02, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    this.horizonMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.pilotPosition = { value: this.rig.object3D.position };
      shader.uniforms.nearDistance = { value: (this.config.visibleChunkRadius - 1) * this.size };
      shader.uniforms.farDistance = { value: this.config.visibleChunkRadius * this.size };
      shader.uniforms.verticalDistance = { value: (this.config.visibleVerticalRadius + 1) * this.size };
      shader.vertexShader = 'varying vec3 horizonWorldPosition;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nhorizonWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'uniform vec3 pilotPosition; uniform float nearDistance; uniform float farDistance; uniform float verticalDistance; varying vec3 horizonWorldPosition;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat horizontalDistance = max(abs(horizonWorldPosition.x - pilotPosition.x), abs(horizonWorldPosition.z - pilotPosition.z));\nfloat horizontalFade = smoothstep(nearDistance, farDistance, horizontalDistance);\nfloat verticalFade = smoothstep(verticalDistance * 0.7, verticalDistance, abs(horizonWorldPosition.y - pilotPosition.y));\ndiffuseColor.a *= mix(horizontalFade, 1.0, verticalFade);');
    };
    this.skyColor = new THREE.Color(0xb7d9d4);
    this.caveColor = new THREE.Color(0x263e3a);
    this.atmosphere = new THREE.Color();
    this.rockColor = new THREE.Color(0xa69b85);
    this.grassColor = new THREE.Color(0x728f75);
    this.caveRockColor = new THREE.Color(0x73847b);
    this.rockMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, alphaTest: 0.02 });
    this.rockMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute float instanceFade; varying float rockFade;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrockFade = instanceFade;');
      shader.fragmentShader = 'varying float rockFade;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= rockFade;');
    };
    this.rockGeometry = new THREE.IcosahedronGeometry(1, 0);
    this.rockGeometry.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(new Float32Array(this.config.maxVisibleRocks), 1).setUsage(THREE.DynamicDrawUsage));
    this.rocks = new THREE.InstancedMesh(this.rockGeometry, this.rockMaterial, this.config.maxVisibleRocks);
    this.rocks.count = 0;
    this.rocks.frustumCulled = false;
    this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.el.object3D.add(this.rocks);
    this.rockMatrix = new THREE.Matrix4();
    this.rockPosition = new THREE.Vector3();
    this.rockScale = new THREE.Vector3();
    this.rockRotation = new THREE.Quaternion();
    this.rockAxis = new THREE.Vector3(0, 1, 0);
    this.rockShade = new THREE.Color();
    this.rockSlots = [];
    this.rocksDirty = true;
    this.rockFadesDirty = false;
    this.worker = new Worker(new URL('cave-worker.bundle.js', document.baseURI));
    this.worker.onmessage = (event) => this.receiveChunk(event.data);
    this.worker.onerror = () => { this.failed = true; this.loading.hidden = false; this.loading.textContent = 'WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.'; };
  },

  tick(time) {
    this.updateTransitions();
    if (this.rocksDirty) this.updateRocks();
    else if (this.rockFadesDirty) this.updateRockFades();
    if (time - this.lastCheck < 400) return;
    this.lastCheck = time;
    const position = this.rig.object3D.position;
    if (this.previousPosition) {
      const movement = [position.x - this.previousPosition[0], position.y - this.previousPosition[1], position.z - this.previousPosition[2]];
      const length = Math.hypot(...movement);
      if (length > 0.1) this.direction = movement.map((value) => value / length);
    }
    this.previousPosition = [position.x, position.y, position.z];
    const depth = GlideCaveField.surfaceHeight(position.x, position.z) - position.y;
    const underground = THREE.MathUtils.clamp((depth + 5) / 30, 0, 1);
    this.atmosphere.copy(this.skyColor).lerp(this.caveColor, underground);
    const scene = this.el.sceneEl.object3D;
    if (scene.background && scene.background.isColor) scene.background.copy(this.atmosphere);
    if (scene.fog) {
      scene.fog.color.copy(this.atmosphere);
      scene.fog.density = THREE.MathUtils.lerp(0.0018, 0.008, underground);
    }
    const center = [position.x, position.y, position.z].map((value) => Math.floor(value / this.size));
    const centerKey = center.join(',');
    if (centerKey !== this.lastCenter) {
      this.lastCenter = centerKey;
      this.center = center;
      this.rocks.position.set(center[0] * this.size, center[1] * this.size, center[2] * this.size);
      this.updateDesired(center);
      this.rocksDirty = true;
      this.updateRocks();
    }
    this.requestNext();
  },

  updateDesired(center) {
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
          if (chunk.mesh) chunk.mesh.visible = true;
          this.fadeChunk(key, chunk, 1, false);
        } else if (!active && chunk.active) {
          chunk.active = false;
          if (chunk.rocks.length) this.rocksDirty = true;
          if (this.ready) this.fadeChunk(key, chunk, 0, false);
          else {
            if (chunk.mesh) chunk.mesh.visible = false;
          }
        }
      }
    }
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
    if (this.lastCenter && this.horizonKey !== this.lastCenter && this.coreReady()) {
      this.inFlight = 'horizon';
      this.worker.postMessage({ type: 'horizon', key: this.lastCenter, center: this.lastCenter.split(',').map(Number), size: this.size });
      return;
    }
    const pending = Array.from(this.desired.values()).filter((item) => {
      const current = this.chunks.get(item.key);
      return !current || current.revision !== (this.revisions.get(item.key) || 0);
    }).sort((first, second) => GlideStreaming.priority(first.coordinates, this.center, this.direction, this.config) - GlideStreaming.priority(second.coordinates, this.center, this.direction, this.config));
    if (!pending.length) return;
    const item = pending[0];
    const revision = this.revisions.get(item.key) || 0;
    this.inFlight = item.key;
    this.worker.postMessage({ key: item.key, revision, editRevision: this.editRevision, origin: item.coordinates.map((value) => value * this.size), size: this.size, cells: this.cells, edits: this.edits });
  },

  receiveChunk(data) {
    this.inFlight = null;
    if (data.error) {
      this.failed = true;
      this.loading.hidden = false;
      this.loading.textContent = 'WORLD COULD NOT LOAD. RELOAD TO TRY AGAIN.';
      return;
    }
    if (data.type === 'horizon') {
      if (data.key === this.lastCenter) {
        if (this.horizon) {
          this.el.object3D.remove(this.horizon);
          this.horizon.geometry.dispose();
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 4));
        geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        this.horizon = new THREE.Mesh(geometry, this.horizonMaterial);
        this.horizon.position.set(...data.origin);
        this.el.object3D.add(this.horizon);
        this.horizonKey = data.key;
        if (!this.ready && this.coreReady()) {
          this.ready = true;
          this.loading.hidden = true;
        }
      }
      this.requestNext();
      return;
    }
    if (GlideStreaming.retained(data.key.split(',').map(Number), this.center, this.config) && data.editRevision === this.editRevision && data.revision === (this.revisions.get(data.key) || 0)) {
      const previous = this.chunks.get(data.key);
      if (previous) this.removeChunk(data.key, previous, false);
      let mesh = null;
      const origin = data.key.split(',').map((coordinate) => Number(coordinate) * this.size);
      if (data.indices.length) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
        geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
        geometry.computeVertexNormals();
        const colors = new Float32Array(data.positions.length);
        const normal = geometry.getAttribute('normal');
        const color = new THREE.Color();
        for (let index = 0; index < normal.count; index++) {
          const height = data.positions[index * 3 + 1] + origin[1];
          color.copy(height < -25 ? this.caveRockColor : this.rockColor);
          if (height >= -25) color.lerp(this.grassColor, THREE.MathUtils.clamp((Math.abs(normal.getY(index)) - 0.55) * 1.8, 0, 0.75));
          colors[index * 3] = color.r;
          colors[index * 3 + 1] = color.g;
          colors[index * 3 + 2] = color.b;
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeBoundingSphere();
        mesh = new THREE.Mesh(geometry, this.material);
        mesh.position.set(...origin);
        this.el.object3D.add(mesh);
      }
      const active = GlideStreaming.visible(data.key.split(',').map(Number), this.center, this.config);
      if (mesh) mesh.visible = active;
      const chunk = { mesh, rocks: data.rocks, active, revision: data.revision, opacity: !active || (this.ready && !previous) ? 0 : 1 };
      this.chunks.set(data.key, chunk);
      if (chunk.rocks.length && active) this.rocksDirty = true;
      if (active && chunk.opacity === 0) this.fadeChunk(data.key, chunk, 1, false);
    }
    this.requestNext();
  },

  fadeChunk(key, chunk, target, retire) {
    if (chunk.transition && chunk.transition.target === target && chunk.transition.retire === retire) return;
    if (!chunk.mesh && !chunk.rocks.length) {
      if (retire) this.removeChunk(key, chunk, true);
      return;
    }
    if (!chunk.fadeMaterials) {
      chunk.fadeMaterials = [];
      if (chunk.mesh) {
        const material = this.material.clone();
        material.transparent = true;
        material.depthWrite = false;
        chunk.mesh.material = material;
        chunk.fadeMaterials.push(material);
      }
    }
    chunk.transition = { start: performance.now(), from: chunk.opacity, target, retire };
    this.transitions.set(key, chunk);
    this.setChunkOpacity(chunk, chunk.opacity);
  },

  setChunkOpacity(chunk, opacity) {
    chunk.opacity = opacity;
    if (chunk.mesh) chunk.mesh.material.opacity = opacity;
    if (chunk.rocks.length) this.rockFadesDirty = true;
  },

  updateRocks() {
    const fade = this.rockGeometry.getAttribute('instanceFade');
    let count = 0;
    this.rockSlots = [];
    for (const chunk of this.chunks.values()) {
      if (!chunk.active && !chunk.transition) continue;
      const start = count;
      for (const rock of chunk.rocks) {
        if (count >= this.config.maxVisibleRocks) break;
        this.rockPosition.set(rock.x - this.rocks.position.x, rock.y - this.rocks.position.y, rock.z - this.rocks.position.z);
        this.rockScale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
        this.rockRotation.setFromAxisAngle(this.rockAxis, rock.rotation);
        this.rockMatrix.compose(this.rockPosition, this.rockRotation, this.rockScale);
        this.rocks.setMatrixAt(count, this.rockMatrix);
        this.rockShade.copy(this.rockColor).multiplyScalar(rock.shade);
        const firstColor = !this.rocks.instanceColor;
        this.rocks.setColorAt(count, this.rockShade);
        if (firstColor) this.rocks.instanceColor.setUsage(THREE.DynamicDrawUsage);
        fade.setX(count, chunk.opacity);
        count++;
      }
      if (count > start) this.rockSlots.push({ chunk, start, count: count - start });
    }
    this.rocks.count = count;
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
    fade.needsUpdate = true;
    this.rocksDirty = false;
    this.rockFadesDirty = false;
  },

  updateRockFades() {
    const fade = this.rockGeometry.getAttribute('instanceFade');
    for (const slot of this.rockSlots) {
      for (let index = slot.start; index < slot.start + slot.count; index++) fade.setX(index, slot.chunk.opacity);
    }
    fade.needsUpdate = true;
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
        chunk.fadeMaterials.forEach((material) => material.dispose());
        chunk.fadeMaterials = null;
        chunk.transition = null;
        if (chunk.rocks.length && transition.target === 0) this.rocksDirty = true;
        this.transitions.delete(key);
      }
    }
  },

  removeChunk(key, chunk, clearRevision) {
    this.transitions.delete(key);
    if (chunk.mesh) {
      this.el.object3D.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    }
    if (chunk.fadeMaterials) chunk.fadeMaterials.forEach((material) => material.dispose());
    if (chunk.rocks.length) this.rocksDirty = true;
    if (this.chunks.get(key) === chunk) this.chunks.delete(key);
    if (clearRevision) this.revisions.delete(key);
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
    this.requestNext();
  },

  remove() {
    this.worker.terminate();
    this.chunks.forEach((chunk, key) => this.removeChunk(key, chunk, true));
    if (this.horizon) this.horizon.geometry.dispose();
    this.material.dispose();
    this.horizonMaterial.dispose();
    this.rockGeometry.dispose();
    this.rockMaterial.dispose();
  }
});