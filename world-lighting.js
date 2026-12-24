(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideLighting = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function nearbyOpening(position, field) {
    const spacing = field.config.caveGridSpacing;
    const x = Math.round(position.x / spacing) * spacing;
    const z = Math.round(position.z / spacing) * spacing;
    const ground = field.surfaceHeight(x, z);
    const distance = Math.hypot(position.x - x, position.z - z);
    return { x, z, ground, strength: Math.max(0, 1 - distance / 160), open: field.baseDensity(x, ground - 5, z) < 0 };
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

  return { nearbyOpening, createCaveLighting };
});