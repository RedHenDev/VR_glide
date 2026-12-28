/* global THREE */
// Shading for the pre-lit pyramid. Every surface multiplies scanned stone by path-traced
// light baked in Blender, then adds one box-projected probe reflection. There are no
// runtime lights, so the cost per pixel stays flat in VR.
(function () {
  const COMMON = `
    precision highp float;
    uniform float uExposure;
    vec3 filmic(vec3 x) {
      x *= uExposure;
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  `;

  const VERTEX = `
    uniform vec3 uMin, uSpan;
    uniform vec4 uUv;
    attribute vec2 uv2;
    attribute vec4 light;
    varying vec2 vUv;
    varying vec3 vLocal, vNormalL, vLight, vEye;
    varying vec2 vUv2;
    void main() {
      // cameraPosition is per eye in WebXR, so reflections stay stereo-correct.
      vEye = (uToRoom * vec4(cameraPosition, 1.0)).xyz;
      vUv = uv * uUv.zw + uUv.xy;
      #ifdef PROP
        vec4 local = uToRoom * modelMatrix * vec4(uMin + position * uSpan, 1.0);
        vLocal = local.xyz;
        vNormalL = normalize(mat3(uToRoom) * mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(uMin + position * uSpan, 1.0);
      #else
        vLocal = uMin + position * uSpan;
        vNormalL = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vLocal, 1.0);
      #endif
      #ifdef LIGHTMAP
        vUv2 = uv2;
      #endif
      #ifdef VERTEXLIGHT
        vLight = light.rgb;
      #endif
    }
  `;

  const FRAGMENT = `
    uniform sampler2D uMap, uNormal, uLightMap, uProbe;
    uniform vec3 uBoxMin, uBoxMax, uProbePos, uKey, uHaze, uFogColor, uTint;
    uniform vec3 uAmbient, uKeyColor;
    uniform float uLimit, uRough, uMetal, uHazeDensity, uFogNear, uFogFar, uRelief, uProbeLimit, uScale;
    varying vec2 vUv, vUv2;
    varying vec3 vLocal, vNormalL, vLight, vEye;

    vec3 probe(vec3 p, vec3 r, float lod) {
      vec3 far = max((uBoxMax - p) / r, (uBoxMin - p) / r);
      vec3 d = p + r * min(far.x, min(far.y, far.z)) - uProbePos;
      d = normalize(d);
      vec2 at = vec2(0.5 + atan(d.z, d.x) * 0.15915494, 0.5 + asin(clamp(d.y, -1.0, 1.0)) * 0.31830989);
      vec3 c = textureLod(uProbe, at, lod).rgb;
      return c * c * uProbeLimit;
    }

    void main() {
      vec4 tex = texture2D(uMap, vUv);
      vec3 albedo = tex.rgb * uTint;
      vec3 N = normalize(vNormalL) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 V = vEye - vLocal;
      float dist = length(V);
      V /= dist;

      #ifdef PROP
        vec3 light = uAmbient * (0.65 + 0.35 * N.y) + uKeyColor * max(0.0, dot(N, uKey));
      #elif defined(LIGHTMAP)
        vec3 light = texture2D(uLightMap, vUv2).rgb;
        light = light * light * uLimit;
      #else
        vec3 light = vLight * vLight * uLimit;
      #endif

      vec3 M = N;
      #ifdef RELIEF
        vec3 t = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
        vec3 q0 = dFdx(vLocal), q1 = dFdy(vLocal);
        vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
        vec3 a = cross(q1, N), b = cross(N, q0);
        vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
        float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
        M = normalize(T * (t.x * uRelief * inv) + B * (t.y * uRelief * inv) + N * t.z);
        // Baked light has no direction, so relight the relief from the room's key side.
        vec3 K = normalize(N * 0.75 + uKey);
        light *= clamp(max(0.0, dot(M, K)) / max(0.12, dot(N, K)), 0.25, 1.9);
      #endif

      float metal = uMetal, rough = uRough, polish = 1.0;
      #ifdef INLAY
        metal = smoothstep(0.5, 0.72, tex.a);
        polish = metal > 0.0 ? 1.0 : 0.35 + 1.3 * tex.a;
        rough = mix(uRough, 0.30, metal);
      #endif

      float nv = clamp(dot(M, V), 0.0, 1.0);
      vec3 F0 = mix(vec3(0.045), albedo * 1.25, metal);
      vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
      vec3 R = reflect(-V, M);
      float lum = dot(light, vec3(0.3, 0.6, 0.1));
      float open = clamp(0.30 + lum * 1.6, 0.0, 1.0);
      vec3 spec = probe(vLocal, R, rough * 7.5) * F * polish * mix(1.0, open, metal);
      vec3 col = albedo * light * (1.0 - metal * 0.42) + spec;

      col = mix(col, uHaze, 1.0 - exp(-dist * uHazeDensity));
      #ifdef DECAL
        float alpha = tex.a;
      #else
        float alpha = 1.0;
      #endif
      vec3 outc = filmic(col);
      float fog = clamp((dist * uScale - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
      outc = mix(outc, uFogColor, fog) + (grain(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(outc, alpha);
      #include <colorspace_fragment>
    }
  `;

  const GLOW = `
    uniform sampler2D uMap;
    uniform vec3 uColor;
    uniform float uPower;
    varying vec2 vUv;
    void main() {
      vec3 c = uColor * uPower;
      #ifdef TEXTURED
        c *= texture2D(uMap, vUv).rgb;
      #endif
      gl_FragColor = vec4(filmic(c), 1.0);
      #include <colorspace_fragment>
    }
  `;

  // Sunlight integrated along each view ray: every step is traced back along the sun to the
  // window wall, so the shafts share the exact openings that cast the baked floor pattern.
  const SHAFT = `
    uniform vec3 uBoxMin, uBoxMax, uSun, uColor;
    uniform float uPlane, uStart, uPitch, uCount, uStrength, uDecay;
    uniform vec4 uWindow;   // half width, sill, spring, apex
    uniform float uBars;
    varying vec3 vLocal, vEye;
    float opening(vec2 p, float soft) {
      float bay = (p.x - uStart) / uPitch;
      float inside = step(0.0, bay) * step(bay, uCount);
      float x = (fract(bay) - 0.5) * uPitch;
      float head = clamp((p.y - uWindow.z) / (uWindow.w - uWindow.z), 0.0, 1.0);
      float half_ = uWindow.x * sqrt(max(0.0, 1.0 - head * head * 0.96)) * (1.0 - 0.25 * head);
      float m = smoothstep(-soft, soft, half_ - abs(x)) * smoothstep(-soft, soft, p.y - uWindow.y) * smoothstep(-soft, soft, uWindow.w - p.y);
      float bars = uBars > 0.0 ? mix(1.0, smoothstep(0.02, 0.24, abs(fract((x / (2.0 * uWindow.x) + 0.5) * uBars) - 0.5) * 2.0 * -1.0 + 1.0), exp(-soft * 5.0)) : 1.0;
      return inside * m * bars;
    }
    void main() {
      vec3 dir = normalize(vLocal - vEye);
      vec3 a = (uBoxMin - vEye) / dir, b = (uBoxMax - vEye) / dir;
      vec3 n = min(a, b), f = max(a, b);
      float t0 = max(0.0, max(n.x, max(n.y, n.z))), t1 = min(f.x, min(f.y, f.z));
      float len = t1 - t0;
      if (len <= 0.0) discard;
      float stepLen = len / float(STEPS);
      float t = t0 + stepLen * grain(gl_FragCoord.xy);
      float sum = 0.0;
      for (int i = 0; i < STEPS; i += 1) {
        vec3 p = vEye + dir * t;
        float back = (p.x - uPlane) / uSun.x;
        vec3 q = p - uSun * back;
        float soft = 0.10 + back * 0.022;
        sum += opening(vec2(q.z, q.y), soft) * exp(-back * uDecay);
        t += stepLen;
      }
      // Forward scattering: shafts brighten when you look towards the windows.
      float phase = 0.55 + 0.75 * pow(0.5 + 0.5 * dot(dir, -normalize(uSun)), 3.0);
      vec3 c = uColor * (1.0 - exp(-sum * stepLen * uStrength)) * phase;
      gl_FragColor = vec4(filmic(c), 1.0);
      #include <colorspace_fragment>
    }
  `;

  // Soft additive cone, for light that falls from a point instead of a window wall.
  const BEAM_VERTEX = `
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `;
  const BEAM = `
    uniform vec3 uColor;
    uniform float uPower;
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
      float fall = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.93, vUv.y);
      gl_FragColor = vec4(uColor * uPower * edge * fall, 1.0);
      #include <colorspace_fragment>
    }
  `;

  // roughness, metalness, flags
  const SURFACES = {
    stone: { rough: 0.9, relief: 1.0 },
    carved: { rough: 0.85, relief: 0.8 },
    frieze: { rough: 0.85, relief: 1.2 },
    plaster: { rough: 0.7, relief: 0.6 },
    glyphs: { rough: 0.6, relief: 1.1 },
    wings: { rough: 0.7, relief: 1.2 },
    cream: { rough: 0.32 },
    alabaster: { rough: 0.36 },
    obsidian: { rough: 0.16 },
    water: { rough: 0.03, map: 'obsidian', sharp: true },
    gold: { rough: 0.30, metal: 1 },
    gilded: { rough: 0.36, metal: 0.9, relief: 1.1 },
    vault: { rough: 0.42, inlay: true },
    dome: { rough: 0.42, inlay: true },
    'floor-nave': { rough: 0.11, inlay: true, sharp: true },
    'floor-flag': { rough: 0.10, inlay: true, sharp: true },
    'floor-cream': { rough: 0.16, inlay: true, sharp: true },
    'floor-maat': { rough: 0.17, inlay: true, sharp: true }
  };

  function createLibrary(basePath) {
    const loader = new THREE.TextureLoader();
    const cache = new Map();

    function texture(name, options) {
      const o = options || {};
      const key = name + (o.data ? ':data' : '');
      if (cache.has(key)) return cache.get(key);
      const tex = loader.load(basePath + name + '.webp');
      tex.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      if (o.wrapX) tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = o.sharp ? 8 : 4;
      if (o.flat) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
      }
      cache.set(key, tex);
      return tex;
    }

    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;

    // Uniforms shared by every surface in one chamber.
    function chamber(look) {
      return {
        uExposure: { value: look.exposure },
        uProbe: { value: look.probe ? texture(look.probe, { data: true, clamp: true, wrapX: true }) : blank },
        uProbeLimit: { value: 6 },
        uProbePos: { value: new THREE.Vector3() },
        uBoxMin: { value: new THREE.Vector3(...look.box[0]) },
        uBoxMax: { value: new THREE.Vector3(...look.box[1]) },
        uKey: { value: new THREE.Vector3(...look.key).normalize() },
        uHaze: { value: new THREE.Vector3(...look.haze) },
        uHazeDensity: { value: look.hazeDensity },
        uAmbient: { value: new THREE.Vector3(...(look.ambient || [0.5, 0.4, 0.27])) },
        uKeyColor: { value: new THREE.Vector3(...(look.keyColor || [1.6, 1.2, 0.72])) },
        uFogColor: { value: new THREE.Color(0, 0, 0) },
        uFogNear: { value: 1e6 },
        uFogFar: { value: 1e6 + 1 },
        uScale: { value: 1 },
        uToRoom: { value: new THREE.Matrix4() }
      };
    }

    function surface(name, shared, options) {
      const o = options || {};
      const decal = name.startsWith('quote-');
      const s = decal ? { rough: 0.4, metal: 0.35 } : SURFACES[name];
      const defines = {};
      if (o.kind === 'lm') defines.LIGHTMAP = 1;
      if (o.kind === 'vc' || o.kind === 'de') defines.VERTEXLIGHT = 1;
      if (o.kind === 'pr') defines.PROP = 1;
      if (s.relief) defines.RELIEF = 1;
      if (s.inlay) defines.INLAY = 1;
      if (decal) defines.DECAL = 1;
      return new THREE.ShaderMaterial({
        defines,
        uniforms: Object.assign({}, shared, {
          uMap: { value: texture(s.map || name, { sharp: s.sharp || decal, clamp: decal }) },
          uNormal: { value: s.relief ? texture(name + '-n', { data: true }) : blank },
          uLightMap: { value: o.lightMap || blank },
          uLimit: { value: o.limit || 1 },
          uRough: { value: s.rough },
          uMetal: { value: s.metal || 0 },
          uRelief: { value: s.relief || 0 },
          uTint: { value: new THREE.Vector3(1, 1, 1) },
          uMin: { value: new THREE.Vector3(...o.min) },
          uSpan: { value: new THREE.Vector3(...o.span) },
          uUv: { value: new THREE.Vector4(...o.uv) }
        }),
        vertexShader: 'uniform mat4 uToRoom;\n' + VERTEX,
        fragmentShader: COMMON + FRAGMENT,
        side: THREE.DoubleSide,
        transparent: decal,
        depthWrite: !decal,
        polygonOffset: decal,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2
      });
    }

    function glow(color, power, options) {
      const o = options || {};
      return new THREE.ShaderMaterial({
        defines: o.map ? { TEXTURED: 1 } : {},
        uniforms: {
          uExposure: { value: 1 },
          uMap: { value: o.map ? texture(o.map) : blank },
          uColor: { value: new THREE.Vector3(...color) },
          uPower: { value: power },
          uMin: { value: new THREE.Vector3(...(o.min || [0, 0, 0])) },
          uSpan: { value: new THREE.Vector3(...(o.span || [1, 1, 1])) },
          uUv: { value: new THREE.Vector4(...(o.uv || [0, 0, 1, 1])) }
        },
        vertexShader: `
          uniform vec3 uMin, uSpan;
          uniform vec4 uUv;
          varying vec2 vUv;
          void main() {
            vUv = uv * uUv.zw + uUv.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(uMin + position * uSpan, 1.0);
          }
        `,
        fragmentShader: COMMON + GLOW,
        side: THREE.DoubleSide
      });
    }

    function shafts(shared, s) {
      return new THREE.ShaderMaterial({
        defines: { STEPS: s.steps || 14 },
        uniforms: {
          uExposure: shared.uExposure,
          uToRoom: shared.uToRoom,
          uBoxMin: shared.uBoxMin,
          uBoxMax: shared.uBoxMax,
          uSun: { value: new THREE.Vector3(...s.sun) },
          uColor: { value: new THREE.Vector3(...s.color) },
          uPlane: { value: s.plane },
          uStart: { value: s.start },
          uPitch: { value: s.pitch },
          uCount: { value: s.count },
          uStrength: { value: s.strength },
          uDecay: { value: s.decay },
          uWindow: { value: new THREE.Vector4(...s.window) },
          uBars: { value: s.bars || 0 }
        },
        vertexShader: 'uniform mat4 uToRoom;\nvarying vec3 vLocal, vEye;\nvoid main() { vEye = (uToRoom * vec4(cameraPosition, 1.0)).xyz; vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: COMMON + SHAFT,
        side: THREE.BackSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneMinusDstColorFactor,
        blendDst: THREE.OneFactor
      });
    }

    function beam(color, power) {
      return new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Vector3(...color) }, uPower: { value: power } },
        vertexShader: BEAM_VERTEX,
        fragmentShader: 'precision highp float;\n' + BEAM,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
    }

    return { texture, chamber, surface, glow, shafts, beam };
  }

  window.GlidePyramidMaterials = { createLibrary };
})();
