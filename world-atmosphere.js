(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideAtmosphere = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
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

  function createSkyPixels(width, height) {
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const vertical = y / (height - 1);
      const horizon = Math.exp(-Math.abs(vertical - 0.51) * 5);
      const cloudBand = smoothstep(0.13, 0.3, vertical) * (1 - smoothstep(0.53, 0.68, vertical));
      for (let x = 0; x < width; x++) {
        const horizontal = x / width;
        const clouds = noise(horizontal * 8, vertical * 8, 8) * 0.55 + noise(horizontal * 16, vertical * 16, 16) * 0.3 + noise(horizontal * 32, vertical * 32, 32) * 0.15;
        const cloud = smoothstep(0.47, 0.72, clouds) * cloudBand * 0.8;
        const base = [139 + horizon * 54, 169 + horizon * 43, 182 + horizon * 25];
        const highlight = [241, 238, 221];
        const index = (x + y * width) * 4;
        for (let channel = 0; channel < 3; channel++) pixels[index + channel] = Math.round(base[channel] * (1 - cloud) + highlight[channel] * cloud);
        pixels[index + 3] = 255;
      }
    }
    return pixels;
  }

  function createSky(THREE) {
    const width = 512;
    const height = 256;
    const texture = new THREE.DataTexture(new Uint8Array([183, 208, 206, 255]), 1, 1, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const geometry = new THREE.SphereGeometry(1200, 40, 20);
    const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: true, transparent: true });
    let disposed = false;
    let fallback = null;
    const panorama = new THREE.TextureLoader().load('sky-clouds.jpg', (loaded) => {
      if (disposed) { loaded.dispose(); return; }
      if (THREE.SRGBColorSpace) loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = 2;
      material.map = loaded;
      material.needsUpdate = true;
    }, undefined, () => {
      if (disposed) return;
      fallback = new THREE.DataTexture(createSkyPixels(width, height), width, height, THREE.RGBAFormat);
      fallback.wrapS = THREE.RepeatWrapping;
      fallback.magFilter = THREE.LinearFilter;
      fallback.minFilter = THREE.LinearMipmapLinearFilter;
      fallback.generateMipmaps = true;
      if (THREE.SRGBColorSpace) fallback.colorSpace = THREE.SRGBColorSpace;
      fallback.needsUpdate = true;
      material.map = fallback;
      material.needsUpdate = true;
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = -1000;
    mesh.frustumCulled = false;
    return {
      mesh,
      setUnderground(amount) { material.opacity = (1 - amount) * (1 - amount); mesh.visible = material.opacity > 0.01; },
      dispose() { disposed = true; geometry.dispose(); material.dispose(); texture.dispose(); panorama.dispose(); if (fallback) fallback.dispose(); }
    };
  }

  return { createSkyPixels, createSky };
});