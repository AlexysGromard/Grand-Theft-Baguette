// La Seine : vaguelettes qui défilent, reflet du ciel et effet Fresnel (celui du matériau standard).
import * as T from 'three';
import { MAXANI } from './engine.js';
import { lit, patchShader } from './materials.js';
import { tileNoise } from './noise.js';
import { WORLD_POS } from './surfaces.js';

const SIZE = 256;
/** Pentes de la surface (x, z), tirées d'un bruit qui se raccorde. */
function rippleTexture() {
  const h = tileNoise(SIZE, { seed: 5, cells: 6, octaves: 5, gain: 0.55 }),
    data = new Uint8Array(SIZE * SIZE * 4),
    at = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      data[i] = 128 + (at(x - 1, y) - at(x + 1, y)) * 900;
      data[i + 1] = 128 + (at(x, y - 1) - at(x, y + 1)) * 900;
      data[i + 3] = 255;
    }
  const t = new T.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = MAXANI;
  t.needsUpdate = true;
  return t;
}
const uniforms = { uRipple: { value: rippleTexture() }, uFlow: { value: 0 } };

const waterMat = patchShader(lit({ color: '#39452f', roughness: 0.12 }), 'water', (shader) => {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform sampler2D uRipple;
uniform float uFlow;
vec2 ripple(vec2 uv) { return texture2D(uRipple, uv).xy * 2.0 - 1.0; }`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `vec3 wp = ${WORLD_POS};
float far = length(vViewPosition);
vec2 slope = ripple(wp.xz / 95.0 + vec2(uFlow, uFlow * 0.35)) * 0.5 +
  ripple(wp.zx / 41.0 + vec2(uFlow * 0.8, -uFlow * 1.6)) * 0.35 +
  ripple(wp.xz / 420.0 + vec2(uFlow * 0.4, 0.0)) * 0.45;
slope *= mix(0.34, 0.12, smoothstep(150.0, 1800.0, far));
normal = normalize((viewMatrix * vec4(slope.x, 1.0, slope.y, 0.0)).xyz);
roughnessFactor = mix(0.09, 0.3, smoothstep(200.0, 2200.0, far)); // au loin, les vaguelettes se confondent`,
    )
    .replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
{
  // au ras de l'horizon, ce sont les quais et les immeubles qui se reflètent, pas le ciel
  vec3 r = reflect(-geometryViewDir, normal) * mat3(viewMatrix);
  radiance *= mix(vec3(0.34, 0.33, 0.3), vec3(1.0), smoothstep(0.04, 0.4, r.y + abs(r.x) * 0.25));
}`,
    );
});
/** Fait couler la Seine vers l'ouest ; `time` est celui du jeu, en images. */
function flowWater(time) {
  uniforms.uFlow.value = (time * 0.0009) % 1000;
}

export { flowWater, waterMat };
