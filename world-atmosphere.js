(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./loading-graphic'));
  else root.GlideAtmosphere = factory(root.GlideLoadingGraphic);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (loadingGraphic) {
  const NIGHT_SKY = (loadingGraphic && loadingGraphic.NIGHT_SKY) || {
    background: '#06101c',
    star: '#ffffff',
    shooterTailRgb: [120, 180, 255]
  };

  function hash(x, y) {
    let value = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function noise(x, y, period) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = hash(ix % period, iy) * (1 - sx) + hash((ix + 1) % period, iy) * sx;
    const bottom = hash(ix % period, iy + 1) * (1 - sx) + hash((ix + 1) % period, iy + 1) * sx;
    return top * (1 - sy) + bottom * sy;
  }

  function smoothstep(low, high, value) {
    const amount = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return amount * amount * (3 - 2 * amount);
  }

  function hexRgb(hex) {
    const value = String(hex || '#06101c').replace('#', '');
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  }

  function createSkyPixels(width, height) {
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const vertical = y / (height - 1);
      const elevation = Math.min(1, Math.abs(vertical - 0.5) * 2);
      const horizon = Math.exp(-Math.abs(vertical - 0.5) * 8);
      const cloudBand = smoothstep(0.05, 0.2, vertical) * (1 - smoothstep(0.58, 0.72, vertical));
      for (let x = 0; x < width; x++) {
        const horizontal = x / width;
        const broad = noise(horizontal * 6, vertical * 10, 6);
        const middle = noise(horizontal * 12, vertical * 22, 12);
        const fine = noise(horizontal * 24, vertical * 44, 24);
        const cloud = smoothstep(0.36, 0.64, broad * 0.58 + middle * 0.3 + fine * 0.12) * cloudBand * 0.8;
        const light = smoothstep(0.28, 0.74, middle * 0.65 + fine * 0.35);
        const base = [178 - elevation * 48 + horizon * 25, 205 - elevation * 48 + horizon * 12, 208 - elevation * 36 + horizon * 3];
        const cloudColor = [163 + light * 67 + horizon * 8, 183 + light * 46 + horizon * 3, 180 + light * 39];
        const index = (x + y * width) * 4;
        for (let channel = 0; channel < 3; channel++) pixels[index + channel] = Math.round(base[channel] * (1 - cloud) + cloudColor[channel] * cloud);
        pixels[index + 3] = 255;
      }
    }
    return pixels;
  }

  function createNightSkyPixels(width, height) {
    const pixels = new Uint8Array(width * height * 4);
    const background = hexRgb(NIGHT_SKY.background);
    for (let y = 0; y < height; y++) {
      const vertical = y / Math.max(1, height - 1);
      const horizon = Math.exp(-Math.abs(vertical - 0.5) * 7);
      for (let x = 0; x < width; x++) {
        const index = (x + y * width) * 4;
        pixels[index] = Math.round(background[0] + horizon * 6);
        pixels[index + 1] = Math.round(background[1] + horizon * 10);
        pixels[index + 2] = Math.round(background[2] + horizon * 16);
        pixels[index + 3] = 255;
      }
    }
    const starCount = Math.max(48, Math.round((width * height) / 2200));
    for (let i = 0; i < starCount; i++) {
      const x = Math.floor(hash(i + 3, 17) * width);
      const y = Math.floor(hash(i + 9, 41) * height);
      const brightness = 0.55 + hash(i + 5, 23) * 0.45;
      const radius = hash(i + 1, 11) > 0.82 ? 1 : 0;
      for (let oy = -radius; oy <= radius; oy++) {
        for (let ox = -radius; ox <= radius; ox++) {
          const px = (x + ox + width) % width;
          const py = y + oy;
          if (py < 0 || py >= height) continue;
          const falloff = ox === 0 && oy === 0 ? 1 : 0.35;
          const index = (px + py * width) * 4;
          const lift = Math.round(255 * brightness * falloff);
          pixels[index] = Math.min(255, pixels[index] + lift);
          pixels[index + 1] = Math.min(255, pixels[index + 1] + lift);
          pixels[index + 2] = Math.min(255, pixels[index + 2] + lift);
        }
      }
    }
    return pixels;
  }

  function makeSkyTexture(THREE, pixels, width, height) {
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  function spawnShooter() {
    const fromLeft = Math.random() < 0.5;
    const yaw = fromLeft ? -0.8 + Math.random() * 0.7 : 0.8 - Math.random() * 0.7;
    const pitch = 0.18 + Math.random() * 0.55;
    return {
      yaw,
      pitch,
      yawSpeed: (fromLeft ? 1 : -1) * (0.22 + Math.random() * 0.16),
      pitchSpeed: -(0.09 + Math.random() * 0.07),
      life: 1.05 + Math.random() * 0.4,
      age: 0
    };
  }

  function shooterPoint(shot, radius, age) {
    const yaw = shot.yaw + shot.yawSpeed * age;
    const pitch = shot.pitch + shot.pitchSpeed * age;
    const cp = Math.cos(pitch);
    return [Math.sin(yaw) * cp * radius, Math.sin(pitch) * radius, Math.cos(yaw) * cp * radius];
  }

  function createSky(THREE) {
    const width = 512;
    const height = 256;
    const nightWidth = 1024;
    const nightHeight = 512;
    const placeholder = makeSkyTexture(THREE, new Uint8Array([183, 208, 206, 255]), 1, 1);
    const geometry = new THREE.SphereGeometry(1200, 40, 20);
    const dayMaterial = new THREE.MeshBasicMaterial({ map: placeholder, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: true, transparent: true });
    const nightTexture = makeSkyTexture(THREE, createNightSkyPixels(nightWidth, nightHeight), nightWidth, nightHeight);
    const nightMaterial = new THREE.MeshBasicMaterial({ map: nightTexture, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: true, transparent: true });
    const dayMesh = new THREE.Mesh(geometry, dayMaterial);
    const nightMesh = new THREE.Mesh(geometry, nightMaterial);
    dayMesh.renderOrder = -1000;
    nightMesh.renderOrder = -1000;
    dayMesh.frustumCulled = false;
    nightMesh.frustumCulled = false;

    const group = new THREE.Group();
    group.add(dayMesh);
    group.add(nightMesh);

    const trailRgb = NIGHT_SKY.shooterTailRgb || [120, 180, 255];
    const trailPixels = new Uint8Array(32 * 4 * 4);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 32; x++) {
        const along = x / 31;
        const across = 1 - Math.abs(y / 3 * 2 - 1);
        const fade = along * along * across;
        const index = (x + y * 32) * 4;
        trailPixels[index] = Math.round((255 * along + trailRgb[0] * (1 - along)) * fade);
        trailPixels[index + 1] = Math.round((255 * along + trailRgb[1] * (1 - along)) * fade);
        trailPixels[index + 2] = Math.round((255 * along + trailRgb[2] * (1 - along)) * fade);
        trailPixels[index + 3] = Math.round(255 * fade);
      }
    }
    const trailTexture = new THREE.DataTexture(trailPixels, 32, 4, THREE.RGBAFormat);
    trailTexture.needsUpdate = true;
    const shooters = [];
    for (let i = 0; i < 3; i++) {
      const positions = new Float32Array(12);
      const uvs = new Float32Array([1, 1, 1, 0, 0, 0, 0, 1]);
      const trailGeometry = new THREE.BufferGeometry();
      trailGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      trailGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      trailGeometry.setIndex([0, 1, 2, 0, 2, 3]);
      const trailMaterial = new THREE.MeshBasicMaterial({
        map: trailTexture,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      const ribbon = new THREE.Mesh(trailGeometry, trailMaterial);
      ribbon.frustumCulled = false;
      ribbon.renderOrder = -999;
      ribbon.visible = false;
      nightMesh.add(ribbon);
      shooters.push({ shot: null, ribbon, positions });
    }

    let disposed = false;
    let fallback = null;
    let night = true;
    let underground = 0;
    let lastTime = 0;
    let nextShot = 0.15;
    let primedShooters = false;
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const panorama = new THREE.TextureLoader().load('sky-painted.jpg', (loaded) => {
      if (disposed) { loaded.dispose(); return; }
      if (THREE.SRGBColorSpace) loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = 2;
      dayMaterial.map = loaded;
      dayMaterial.needsUpdate = true;
    }, undefined, () => {
      if (disposed) return;
      fallback = makeSkyTexture(THREE, createSkyPixels(width, height), width, height);
      dayMaterial.map = fallback;
      dayMaterial.needsUpdate = true;
    });

    function applyVisibility() {
      const opacity = (1 - underground) * (1 - underground);
      dayMaterial.opacity = opacity;
      nightMaterial.opacity = opacity;
      dayMesh.visible = !night && opacity > 0.01;
      nightMesh.visible = night && opacity > 0.01;
    }

    function writeTrail(entry) {
      const shot = entry.shot;
      const fadeOut = Math.max(0, 1 - shot.age / shot.life);
      const head = shooterPoint(shot, 1180, shot.age);
      const tail = shooterPoint(shot, 1180, Math.max(0, shot.age - 0.32));
      const dx = head[0] - tail[0];
      const dy = head[1] - tail[1];
      const dz = head[2] - tail[2];
      let sx = dy * head[2] - dz * head[1];
      let sy = dz * head[0] - dx * head[2];
      let sz = dx * head[1] - dy * head[0];
      const sideLen = Math.hypot(sx, sy, sz) || 1;
      const width = 7.5 * fadeOut;
      sx = sx / sideLen * width;
      sy = sy / sideLen * width;
      sz = sz / sideLen * width;
      const corners = [
        [head[0] + sx, head[1] + sy, head[2] + sz],
        [head[0] - sx, head[1] - sy, head[2] - sz],
        [tail[0] - sx, tail[1] - sy, tail[2] - sz],
        [tail[0] + sx, tail[1] + sy, tail[2] + sz]
      ];
      for (let i = 0; i < 4; i++) {
        entry.positions[i * 3] = corners[i][0];
        entry.positions[i * 3 + 1] = corners[i][1];
        entry.positions[i * 3 + 2] = corners[i][2];
      }
      entry.ribbon.geometry.attributes.position.needsUpdate = true;
      entry.ribbon.material.opacity = 0.35 + fadeOut * 0.65;
      entry.ribbon.visible = fadeOut > 0.02;
    }

    applyVisibility();

    return {
      mesh: group,
      setNight(enabled) {
        night = Boolean(enabled);
        if (night) primedShooters = false;
        applyVisibility();
      },
      setUnderground(amount) {
        underground = amount;
        applyVisibility();
      },
      update(time) {
        if (!night || reduceMotion) {
          shooters.forEach((entry) => { entry.ribbon.visible = false; });
          lastTime = time;
          return;
        }
        const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0.016;
        lastTime = time;
        if (!primedShooters) {
          shooters[0].shot = spawnShooter();
          shooters[1].shot = spawnShooter();
          primedShooters = true;
        }
        nextShot -= dt;
        if (nextShot <= 0) {
          const idle = shooters.find((entry) => !entry.shot);
          if (idle) {
            idle.shot = spawnShooter();
            nextShot = 0.9 + Math.random() * 1.8;
          } else nextShot = 0.2;
        }
        for (const entry of shooters) {
          if (!entry.shot) {
            entry.ribbon.visible = false;
            continue;
          }
          entry.shot.age += dt;
          if (entry.shot.age >= entry.shot.life) {
            entry.shot = null;
            entry.ribbon.visible = false;
            continue;
          }
          writeTrail(entry);
        }
      },
      dispose() {
        disposed = true;
        geometry.dispose();
        dayMaterial.dispose();
        nightMaterial.dispose();
        placeholder.dispose();
        nightTexture.dispose();
        panorama.dispose();
        trailTexture.dispose();
        if (fallback) fallback.dispose();
        shooters.forEach((entry) => {
          entry.ribbon.geometry.dispose();
          entry.ribbon.material.dispose();
        });
      }
    };
  }

  return { createSkyPixels, createNightSkyPixels, createSky, NIGHT_SKY };
});
