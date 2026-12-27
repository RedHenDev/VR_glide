(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideLighting = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LOOKS = Object.freeze({
    day: Object.freeze({
      sky: 0x6ec9c4,
      cave: 0x1d343c,
      fogDensity: 0.0015,
      hemiSky: '#d7efe4',
      hemiGround: '#4d6460',
      hemiIntensity: 0.78,
      keyColor: '#ffe6c4',
      keyIntensity: 0.82,
      fillColor: '#f0c9a0',
      fillIntensity: 0.18,
      lampColor: '#a4dbe8',
      moteA: [1.0, 0.92, 0.72],
      moteB: [0.86, 0.94, 0.78]
    }),
    night: Object.freeze({
      sky: 0x0b1730,
      cave: 0x101824,
      fogDensity: 0.0019,
      hemiSky: '#8eadd8',
      hemiGround: '#1a2438',
      hemiIntensity: 0.54,
      keyColor: '#c9dcff',
      keyIntensity: 0.58,
      fillColor: '#c48ad4',
      fillIntensity: 0.2,
      lampColor: '#9fd4ea',
      moteA: [0.72, 0.86, 1.0],
      moteB: [0.92, 0.74, 1.0]
    })
  });

  function nearbyOpening(position, field) {
    const spacing = field.config.caveGridSpacing;
    const x = Math.round(position.x / spacing) * spacing;
    const z = Math.round(position.z / spacing) * spacing;
    const ground = field.surfaceHeight(x, z);
    const distance = Math.hypot(position.x - x, position.z - z);
    return { x, z, ground, strength: Math.max(0, 1 - distance / 160), open: field.baseDensity(x, ground - 5, z) < 0 };
  }

  function lookFor(night) {
    return night ? LOOKS.night : LOOKS.day;
  }

  function createCaveLighting(THREE) {
    const group = new THREE.Group();
    const light = new THREE.PointLight(0x81d0df, 0, 190, 1);
    group.add(light);
    const geometry = new THREE.CylinderGeometry(13, 24, 1, 16, 1, true);
    const material = new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0 } },
      vertexShader: 'varying vec2 shaftUv; void main() { shaftUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float strength; varying vec2 shaftUv; void main() { float vertical = sin(shaftUv.y * 3.14159265); float bands = 0.7 + 0.3 * sin(shaftUv.x * 31.0); gl_FragColor = vec4(0.46, 0.77, 0.82, vertical * bands * strength * 0.08); }',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const shaft = new THREE.Mesh(geometry, material);
    group.add(shaft);
    return {
      group,
      update(position, underground, field) {
        const opening = nearbyOpening(position, field);
        const strength = opening.open ? opening.strength * underground : 0;
        light.position.set(opening.x, opening.ground - 25, opening.z);
        light.intensity = strength * 1.2;
        const bottom = -135;
        const height = Math.max(1, opening.ground - bottom);
        shaft.position.set(opening.x, bottom + height * 0.5, opening.z);
        shaft.scale.set(1, height, 1);
        shaft.visible = strength > 0.01;
        material.uniforms.strength.value = strength;
      },
      dispose() { geometry.dispose(); material.dispose(); }
    };
  }

  function moteTexture(THREE) {
    const size = 32;
    const pixels = new Uint8Array(size * size * 4);
    const mid = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - mid) / mid;
        const dy = (y - mid) / mid;
        const falloff = Math.max(0, 1 - Math.hypot(dx, dy));
        const alpha = Math.round(255 * falloff * falloff);
        const index = (x + y * size) * 4;
        pixels[index] = 255;
        pixels[index + 1] = 255;
        pixels[index + 2] = 255;
        pixels[index + 3] = alpha;
      }
    }
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    texture.needsUpdate = true;
    return texture;
  }

  function createAtmosphereFx(THREE, scene) {
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seeds[i * 3] = Math.random();
      seeds[i * 3 + 1] = Math.random();
      seeds[i * 3 + 2] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const texture = moteTexture(THREE);
    const material = new THREE.PointsMaterial({
      map: texture,
      size: 0.34,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.72,
      sizeAttenuation: true,
      fog: false
    });
    const motes = new THREE.Points(geometry, material);
    motes.frustumCulled = false;
    motes.renderOrder = 2;
    scene.add(motes);

    const keyTarget = new THREE.Object3D();
    scene.add(keyTarget);
    let night = true;
    let shadowsReady = false;

    function applyLook(look) {
      const hemi = document.querySelector('#sky-light');
      const key = document.querySelector('#sun-light');
      const fill = document.querySelector('#fill-light');
      const lamp = document.querySelector('#cave-light');
      if (hemi) hemi.setAttribute('light', { type: 'hemisphere', color: look.hemiSky, groundColor: look.hemiGround, intensity: look.hemiIntensity });
      if (key) key.setAttribute('light', { type: 'directional', color: look.keyColor, intensity: look.keyIntensity, castShadow: true, shadowMapWidth: 512, shadowMapHeight: 512 });
      if (fill) fill.setAttribute('light', { type: 'directional', color: look.fillColor, intensity: look.fillIntensity });
      if (lamp) lamp.setAttribute('light', 'color', look.lampColor);
    }

    function configureShadows(sceneEl) {
      if (!sceneEl || !sceneEl.renderer) return;
      const renderer = sceneEl.renderer;
      if (!renderer.shadowMap.enabled) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
      }
      const keyEntity = document.querySelector('#sun-light');
      const light = keyEntity && keyEntity.getObject3D('light');
      if (!light) return;
      light.castShadow = true;
      if (light.shadow.mapSize.x !== 512) light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.00035;
      light.shadow.normalBias = 0.04;
      light.shadow.camera.near = 8;
      light.shadow.camera.far = 260;
      light.shadow.camera.left = -88;
      light.shadow.camera.right = 88;
      light.shadow.camera.top = 88;
      light.shadow.camera.bottom = -88;
      light.shadow.camera.updateProjectionMatrix();
      if (light.target !== keyTarget) light.target = keyTarget;
      shadowsReady = true;
    }

    function followLights(position, nightMode) {
      const key = document.querySelector('#sun-light');
      const fill = document.querySelector('#fill-light');
      const offset = nightMode ? { x: 36, y: 92, z: -28 } : { x: -50, y: 100, z: 30 };
      if (key) key.object3D.position.set(position.x + offset.x, position.y + offset.y, position.z + offset.z);
      if (fill) fill.object3D.position.set(position.x - offset.x * 0.7, position.y + 28, position.z - offset.z * 0.8);
      keyTarget.position.set(position.x, position.y, position.z);
      keyTarget.updateMatrixWorld();
    }

    return {
      motes,
      setNight(enabled) {
        night = Boolean(enabled);
        applyLook(lookFor(night));
      },
      look() { return lookFor(night); },
      update(time, position, caveDark, sceneEl) {
        configureShadows(sceneEl);
        followLights(position, night);
        const look = lookFor(night);
        const seconds = time * 0.001;
        const fade = Math.max(0, 1 - caveDark * 1.15);
        material.opacity = 0.22 + fade * 0.55;
        motes.visible = fade > 0.04;
        const radius = 28;
        for (let i = 0; i < count; i++) {
          const sx = seeds[i * 3];
          const sy = seeds[i * 3 + 1];
          const sz = seeds[i * 3 + 2];
          const drift = seconds * (0.07 + sx * 0.08);
          const x = position.x + Math.sin(drift + sx * 12.0) * radius * (0.35 + sy * 0.65);
          const y = position.y + Math.sin(drift * 0.7 + sy * 9.0) * 10 + (sz - 0.5) * 8;
          const z = position.z + Math.cos(drift * 0.85 + sz * 11.0) * radius * (0.35 + sx * 0.65);
          const wrapX = ((x - position.x + radius) % (radius * 2) + radius * 2) % (radius * 2) - radius;
          const wrapZ = ((z - position.z + radius) % (radius * 2) + radius * 2) % (radius * 2) - radius;
          positions[i * 3] = position.x + wrapX;
          positions[i * 3 + 1] = y;
          positions[i * 3 + 2] = position.z + wrapZ;
          const tint = sx > 0.5 ? look.moteA : look.moteB;
          const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(seconds * (1.1 + sy) + sx * 8));
          colors[i * 3] = tint[0] * pulse;
          colors[i * 3 + 1] = tint[1] * pulse;
          colors[i * 3 + 2] = tint[2] * pulse;
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
      },
      dispose() {
        scene.remove(motes);
        scene.remove(keyTarget);
        geometry.dispose();
        material.dispose();
        texture.dispose();
      }
    };
  }

  return { nearbyOpening, createCaveLighting, createAtmosphereFx, lookFor, LOOKS };
});
