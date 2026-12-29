(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideMaterials = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function hash(x, y) {
    let value = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function periodicNoise(x, y, period) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = hash(ix % period, iy % period) * (1 - sx) + hash((ix + 1) % period, iy % period) * sx;
    const bottom = hash(ix % period, (iy + 1) % period) * (1 - sx) + hash((ix + 1) % period, (iy + 1) % period) * sx;
    return top * (1 - sy) + bottom * sy;
  }

  function createRockPixels(size) {
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const broad = periodicNoise(x * 8 / size, y * 8 / size, 8);
        const grain = periodicNoise(x * 32 / size, y * 32 / size, 32);
        const layer = Math.abs(Math.sin((y / size * 16 + Math.sin(x / size * Math.PI * 4) * 0.45 + broad * 0.7) * Math.PI));
        const value = Math.round(75 + broad * 65 + grain * 55 + layer * 45);
        const index = (x + y * size) * 4;
        pixels[index] = value;
        pixels[index + 1] = value;
        pixels[index + 2] = value;
        pixels[index + 3] = 255;
      }
    }
    return pixels;
  }

  function createRockTexture(THREE) {
    const size = 256;
    const texture = new THREE.DataTexture(createRockPixels(size), size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 2;
    texture.needsUpdate = true;
    return texture;
  }

  function addRockDetail(shader, texture, remap, mossTexture) {
    shader.uniforms.geologyMap = texture;
    shader.uniforms.geologyRemap = remap;
    shader.uniforms.mossMap = mossTexture;
    shader.vertexShader = 'attribute float mossMask; varying float vMossMask; varying vec3 geologyPosition; varying vec3 geologyNormal;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMossMask = mossMask;\ngeologyPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\ngeologyNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = 'uniform sampler2D geologyMap; uniform sampler2D mossMap; uniform vec2 geologyRemap; varying float vMossMask; varying vec3 geologyPosition; varying vec3 geologyNormal;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  vec3 surfaceNormal = normalize(geologyNormal);
  vec3 geologyWeights = pow(abs(surfaceNormal), vec3(4.0));
  geologyWeights /= max(dot(geologyWeights, vec3(1.0)), 0.0001);
  vec3 geologyUV = geologyPosition * 0.045;
  float geology = texture2D(geologyMap, geologyUV.zy).r * geologyWeights.x + texture2D(geologyMap, geologyUV.xz).r * geologyWeights.y + texture2D(geologyMap, geologyUV.xy).r * geologyWeights.z;
  geology = clamp(geology * geologyRemap.x + geologyRemap.y, 0.0, 1.0);
  float broadStone = texture2D(geologyMap, geologyPosition.xz * 0.009 + vec2(0.17, 0.31)).g;
  float layering = 0.5 + 0.5 * sin(geologyPosition.y * 0.12 + sin(geologyPosition.x * 0.018) * 1.4 + sin(geologyPosition.z * 0.021));
  vec3 stoneTint = mix(vec3(0.82, 0.84, 0.8), vec3(1.12, 1.08, 0.98), broadStone);
  diffuseColor.rgb *= stoneTint * mix(0.76, 1.16, geology) * mix(0.93, 1.04, layering);
  vec3 mossDetail = texture2D(mossMap, geologyPosition.xz * 0.035).rgb;
  float moss = vMossMask * smoothstep(0.18, 0.68, abs(surfaceNormal.y)) * (0.35 + 0.65 * smoothstep(0.16, 0.42, mossDetail.g)) * smoothstep(-30.0, -10.0, geologyPosition.y);
  vec3 mossTint = mix(vec3(0.65, 1.05, 0.65), mossDetail * vec3(1.7, 2.0, 1.5), 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mossTint, moss * 0.7);`);
  }

  return { createRockPixels, createRockTexture, addRockDetail };
});