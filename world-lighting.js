(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideLighting = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LOOKS = Object.freeze({
    day: Object.freeze({
      sky: 0x6ec9c4,
      cave: 0x1d343c,
      hemiSky: '#d7efe4',
      hemiGround: '#4d6460',
      hemiIntensity: 0.78,
      keyColor: '#ffe6c4',
      keyIntensity: 0.72,
      fillColor: '#f0c9a0',
      fillIntensity: 0.16,
      lampColor: '#a4dbe8',
      lampScale: 0.55
    }),
    night: Object.freeze({
      sky: 0x000000,
      cave: 0x07090d,
      hemiSky: '#6f86b0',
      hemiGround: '#121722',
      hemiIntensity: 0.34,
      keyColor: '#b7c8ea',
      keyIntensity: 0.28,
      fillColor: '#8a6aa8',
      fillIntensity: 0.1,
      lampColor: '#9fd4ea',
      lampScale: 1
    })
  });

  // Day and night share one linear fog in the daytime sky colour.
  const FOG = Object.freeze({
    color: 0x6ec9c4,
    near: 220,
    far: 400
  });

  function fogCssColor() {
    return '#' + FOG.color.toString(16).padStart(6, '0');
  }

  const LAMP_COLORS = Object.freeze([0x7ec8ff, 0xffc48a, 0xd7a0ff, 0x8ee0c8, 0xffb0c8, 0xffe6a8]);
  const LAMP_SPACING = 96;
  const LAMP_COUNT = 5;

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

  function hash(x, z) {
    let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function lampAt(cellX, cellZ, field) {
    if (hash(cellX, cellZ) < 0.46) return null;
    const jitterX = (hash(cellX + 19, cellZ - 7) - 0.5) * LAMP_SPACING * 0.55;
    const jitterZ = (hash(cellX - 11, cellZ + 23) - 0.5) * LAMP_SPACING * 0.55;
    const x = cellX * LAMP_SPACING + jitterX;
    const z = cellZ * LAMP_SPACING + jitterZ;
    const ground = field && field.surfaceHeight ? field.surfaceHeight(x, z) : 20;
    const color = LAMP_COLORS[Math.floor(hash(cellX + 3, cellZ + 5) * LAMP_COLORS.length) % LAMP_COLORS.length];
    return {
      x,
      y: ground + 7 + hash(cellX + 8, cellZ + 2) * 10,
      z,
      color,
      intensity: 0.85 + hash(cellX - 4, cellZ + 9) * 0.55,
      distance: 62 + hash(cellX + 14, cellZ - 3) * 28
    };
  }

  function nearbyLamps(position, field, count) {
    const originX = Math.round(position.x / LAMP_SPACING);
    const originZ = Math.round(position.z / LAMP_SPACING);
    const found = [];
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const lamp = lampAt(originX + dx, originZ + dz, field);
        if (!lamp) continue;
        lamp.range = Math.hypot(lamp.x - position.x, lamp.z - position.z);
        found.push(lamp);
      }
    }
    found.sort((a, b) => a.range - b.range);
    return found.slice(0, count || LAMP_COUNT);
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

  function createAtmosphereFx(THREE, scene) {
    const lamps = [];
    for (let i = 0; i < LAMP_COUNT; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 80, 1.6);
      light.castShadow = false;
      scene.add(light);
      lamps.push(light);
    }
    let night = false;

    function applyLook(look) {
      const hemi = document.querySelector('#sky-light');
      const key = document.querySelector('#sun-light');
      const fill = document.querySelector('#fill-light');
      const lamp = document.querySelector('#cave-light');
      if (hemi) hemi.setAttribute('light', { type: 'hemisphere', color: look.hemiSky, groundColor: look.hemiGround, intensity: look.hemiIntensity });
      if (key) key.setAttribute('light', { type: 'directional', color: look.keyColor, intensity: look.keyIntensity, castShadow: false });
      if (fill) fill.setAttribute('light', { type: 'directional', color: look.fillColor, intensity: look.fillIntensity, castShadow: false });
      if (lamp) lamp.setAttribute('light', 'color', look.lampColor);
    }

    function disableShadows(sceneEl) {
      if (!sceneEl || !sceneEl.renderer) return;
      sceneEl.renderer.shadowMap.enabled = false;
      const keyEntity = document.querySelector('#sun-light');
      const light = keyEntity && keyEntity.getObject3D('light');
      if (light) light.castShadow = false;
    }

    function followLights(position, nightMode) {
      const key = document.querySelector('#sun-light');
      const fill = document.querySelector('#fill-light');
      const offset = nightMode ? { x: 36, y: 92, z: -28 } : { x: -50, y: 100, z: 30 };
      if (key) key.object3D.position.set(position.x + offset.x, position.y + offset.y, position.z + offset.z);
      if (fill) fill.object3D.position.set(position.x - offset.x * 0.7, position.y + 28, position.z - offset.z * 0.8);
    }

    return {
      setNight(enabled) {
        night = Boolean(enabled);
        applyLook(lookFor(night));
      },
      look() { return lookFor(night); },
      update(time, position, caveDark, sceneEl, field) {
        disableShadows(sceneEl);
        followLights(position, night);
        const look = lookFor(night);
        const fade = Math.max(0, 1 - caveDark * 1.15) * look.lampScale;
        const nearby = nearbyLamps(position, field, LAMP_COUNT);
        for (let i = 0; i < lamps.length; i++) {
          const light = lamps[i];
          const lamp = nearby[i];
          if (!lamp || fade < 0.04) {
            light.intensity = 0;
            light.visible = false;
            continue;
          }
          light.visible = true;
          light.position.set(lamp.x, lamp.y, lamp.z);
          light.color.setHex(lamp.color);
          light.distance = lamp.distance;
          light.intensity = lamp.intensity * fade;
        }
      },
      dispose() {
        lamps.forEach((light) => scene.remove(light));
      }
    };
  }

  return { nearbyOpening, createCaveLighting, createAtmosphereFx, lookFor, LOOKS, FOG, fogCssColor, lampAt, nearbyLamps, LAMP_SPACING };
});
