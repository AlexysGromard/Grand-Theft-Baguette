// Fumées, flammes, étincelles et gaz : des volutes face à la caméra, triées et dessinées en un seul appel, et les
// traces de pneus au sol. Les flammes sont plus claires que le blanc : la lueur (postfx.js) fait le reste.
import * as T from 'three';
import { S } from '../../core/state.js';
import { mulberry } from '../../core/utils.js';
import { LOW_Y } from '../../world/quais.js';
import { camera, ctex, scene, sun } from './engine.js';

const MAX = 1000,
  CELLS = 4; // 4 volutes différentes dans l'image, côte à côte
const rnd = mulberry(612);
// alpha : épaisseur de la volute ; gris : son relief (dessus clair, creux sombres)
const volutes = ctex(512, 128, (g) => {
  for (let c = 0; c < CELLS; c++)
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.283,
        d = Math.sqrt(rnd()) * 36,
        r = 12 + rnd() * 14 * (1 - d / 50),
        x = c * 128 + 64 + Math.cos(a) * d,
        y = 64 + Math.sin(a) * d,
        v = Math.round(168 + rnd() * 60 - (y - 64) * 0.9);
      const blob = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
      blob.addColorStop(0, `rgba(${v},${v},${v},.34)`);
      blob.addColorStop(0.6, `rgba(${v - 26},${v - 26},${v - 26},.16)`);
      blob.addColorStop(1, `rgba(${v - 40},${v - 40},${v - 40},0)`);
      g.fillStyle = blob;
      g.fillRect(c * 128, 0, 128, 128);
    }
});
volutes.colorSpace = T.NoColorSpace;

const geo = new T.InstancedBufferGeometry();
geo.setIndex([0, 1, 2, 2, 1, 3]);
geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
const attribute = (name, size) => {
  const at = new T.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(T.DynamicDrawUsage);
  geo.setAttribute(name, at);
  return at;
};
const aPlace = attribute('aPlace', 4), // centre et rayon
  aTint = attribute('aTint', 4), // couleur et opacité
  aLook = attribute('aLook', 4); // rotation, volute (-1 : étincelle ronde), part de lumière propre, avancée
const material = new T.ShaderMaterial({
  uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { map: { value: null } }]),
  vertexShader: `attribute vec4 aPlace, aTint;
attribute vec4 aLook;
varying vec4 vTint;
varying vec3 vUv;
varying float vGlow, vFogDepth, vHeight;
void main() {
  vec4 at = viewMatrix * vec4(aPlace.xyz, 1.0);
  float c = cos(aLook.x), s = sin(aLook.x), far = -at.z;
  vUv = vec3(position.xy, aLook.y);
  vTint = aTint;
  vTint.a *= smoothstep(4.0, 40.0, far); // une volute collée à la caméra cacherait tout l'écran
  vGlow = aLook.z;
  vFogDepth = far;
  at.xy += mat2(c, s, -s, c) * position.xy * aPlace.w;
  vHeight = dot(viewMatrix[1].xyz, at.xyz) + cameraPosition.y - (aPlace.y < 0.0 ? ${LOW_Y.toFixed(1)} : 0.0);
  at.z += aPlace.w * aLook.w;
  gl_Position = vTint.a > 0.004 ? projectionMatrix * at : vec4(0.0, 0.0, 2.0, 1.0);
}`,
  fragmentShader: `uniform sampler2D map;
uniform vec3 fogColor;
uniform float fogNear, fogFar;
varying vec4 vTint;
varying vec3 vUv;
varying float vGlow, vFogDepth, vHeight;
void main() {
  vec4 v = vUv.z < 0.0
    ? vec4(1.0, 1.0, 1.0, smoothstep(1.0, 0.1, length(vUv.xy)))
    : texture2D(map, vec2((vUv.x * 0.48 + 0.5 + vUv.z) / ${CELLS}.0, vUv.y * 0.48 + 0.5));
  float a = v.a * vTint.a * smoothstep(0.0, 6.0, vHeight); // s'efface au ras du sol, qui la couperait net
  // flamme : rouge sombre aux bords et dans les creux, jaune et bien plus vive là où elle est épaisse
  float heat = v.a * v.a * smoothstep(0.42, 0.85, v.r + 0.25 * v.a);
  vec3 col = vTint.rgb * mix(v.rgb * 1.15, vUv.z < 0.0 ? vec3(1.0) : vec3(0.12, 0.05, 0.02) + heat * vec3(1.0, 0.25 + 0.55 * heat, 0.05 + 0.35 * heat * heat), vGlow);
  col = mix(col, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * (1.0 - vGlow));
  gl_FragColor = vec4(col * a, a * (1.0 - vGlow * 0.75));
}`,
  fog: true,
  transparent: true,
  depthWrite: false,
  // couleur déjà multipliée par l'opacité : fumée qui cache et flamme qui s'ajoute dans le même dessin
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
});
material.uniforms.map.value = volutes;
const mesh = new T.Mesh(geo, material);
mesh.frustumCulled = false;
mesh.renderOrder = 5; // après l'eau, le ciel et les vitres des voitures
scene.add(mesh);

const list = [];
let used = 0;
const air = new T.Color(),
  LAMPS = new T.Color(0.13, 0.085, 0.05);
/** ahead : avancée vers la caméra, en rayons ; positive, la volute passe devant ce qu'elle enveloppe. */
function put(x, y, z, r, tint, k, alpha, turn, cell, glow, ahead = 0.35) {
  const p = (list[used++] ||= {}),
    e = camera.matrixWorldInverse.elements;
  p.z = e[2] * x + e[6] * y + e[10] * z;
  p.v = [x, y, z, r, tint.r * k, tint.g * k, tint.b * k, alpha, turn, cell, glow, ahead];
}
const SMOKE = new T.Color('#4a4744'),
  TIRE = new T.Color('#c9c7c2'),
  GAS = new T.Color('#e6ecdf'),
  SPARK = new T.Color('#ffcf70'),
  MUZZLE = new T.Color('#ffd9a0'),
  HOT = new T.Color(1, 0.95, 0.75),
  COOL = new T.Color(1, 0.5, 0.3);
const _c = new T.Color(),
  shade = (tint) => _c.copy(tint).multiply(air);

let born = 0;
function drawPart(p) {
  p.__look ??= (born = (born + 1) % 997) * 0.618; // allure propre à chacune, gardée toute sa vie
  const left = p.life / p.max,
    age = p.max - p.life,
    cell = Math.floor(p.__look * 7) % CELLS,
    turn = p.__look * 9 + age * (cell % 2 ? 0.012 : -0.012),
    fade = Math.min(1, left * 1.8) * Math.min(1, 0.3 + age * 0.12);
  if (p.type === 'smoke') {
    const y = (p.z ?? 10) + age * (p.z === undefined ? 0.8 : 0.3);
    put(p.x, y, p.y, p.size * 1.15, shade(SMOKE), 1, 0.75 * fade, turn, cell, 0);
  } else if (p.type === 'fire') {
    _c.copy(COOL).lerp(HOT, left * left);
    put(p.x, (p.z ?? 6) + age * 0.5, p.y, p.size * (0.7 + 0.4 * left), _c, 1 + 7 * left, fade, turn, cell, 1);
  } else if (p.type === 'tire')
    // derrière la carrosserie : un burnout ne doit pas cacher la voiture
    put(p.x, 4 + age * 0.25, p.y, p.size, shade(TIRE), 1, 0.2 * fade, turn, cell, 0, -0.7);
  else if (p.type === 'gas') put(p.x, p.z ?? 14, p.y, p.size * 1.3, shade(GAS), 1, 0.4 * fade, turn, cell, 0);
  else if (p.type === 'muzzle') put(p.x, p.z ?? 6, p.y, p.size * 0.8, MUZZLE, 30 * left, 1, turn, cell, 1);
  else if (p.type === 'spark') put(p.x, p.z ?? 7, p.y, 0.7, SPARK, 14 * left, 1, 0, -1, 1);
}
/** Nuage de lacrymo : des volutes qui tournent lentement dans le disque où l'on respire le gaz. */
function drawGas(g) {
  const alpha = Math.min(1, g.life / 120) * 0.5;
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4 + S.time * 0.002 * (i % 2 ? 1 : -1.4),
      d = Math.sqrt((i + 0.5) / 16) * g.r * 0.72,
      y = (g.z || 0) + g.r * (0.16 + 0.22 * ((i * 0.618) % 1) * (1.2 - d / g.r));
    put(
      g.x + Math.cos(a) * d,
      y,
      g.y + Math.sin(a) * d,
      g.r * 0.42,
      shade(GAS),
      1,
      alpha,
      a * 0.7,
      i % CELLS,
      0,
    );
  }
}

/* traces de pneus : un ruban de la largeur d'un pneu par segment */
const SKIDS = 700,
  TYRE = 1.5; // demi-largeur
const skidGeo = new T.BufferGeometry();
skidGeo.setAttribute(
  'position',
  new T.BufferAttribute(new Float32Array(SKIDS * 12), 3).setUsage(T.DynamicDrawUsage),
);
skidGeo.setIndex(Array.from({ length: SKIDS }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k)).flat());
const skids = new T.Mesh(
  skidGeo,
  new T.MeshBasicMaterial({
    color: '#0b0b0c',
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  }),
);
skids.frustumCulled = false;
skids.renderOrder = 4; // le sol se dessine après le décor (ground.js)
scene.add(skids);
function drawSkids() {
  const at = skidGeo.attributes.position,
    n = Math.min(S.skids.length, SKIDS);
  for (let i = 0; i < n; i++) {
    const [x0, y0, x1, y1] = S.skids[S.skids.length - n + i],
      k = TYRE / (Math.hypot(x1 - x0, y1 - y0) || 1),
      ox = (y0 - y1) * k,
      oy = (x1 - x0) * k;
    at.setXYZ(i * 4, x0 - ox, 0.4, y0 - oy);
    at.setXYZ(i * 4 + 1, x0 + ox, 0.4, y0 + oy);
    at.setXYZ(i * 4 + 2, x1 - ox, 0.4, y1 - oy);
    at.setXYZ(i * 4 + 3, x1 + ox, 0.4, y1 + oy);
  }
  skids.visible = n > 0;
  skidGeo.setDrawRange(0, n * 6);
  if (n) at.needsUpdate = true;
}

function drawParticles() {
  used = 0;
  // la fumée prend la lumière du lieu : celle de l'horizon, un peu de soleil, et les réverbères la nuit
  air.copy(sun.color).multiplyScalar(0.12).add(scene.fog.color).add(LAMPS);
  for (const p of S.parts) drawPart(p);
  for (const g of S.gas) drawGas(g);
  const seen = list.slice(0, used).sort((a, b) => a.z - b.z),
    n = Math.min(used, MAX);
  for (let i = 0; i < n; i++) {
    const { v } = seen[i + used - n];
    aPlace.setXYZW(i, v[0], v[1], v[2], v[3]);
    aTint.setXYZW(i, v[4], v[5], v[6], v[7]);
    aLook.setXYZW(i, v[8], v[9], v[10], v[11]);
  }
  geo.instanceCount = n;
  mesh.visible = n > 0;
  if (n)
    for (const at of [aPlace, aTint, aLook]) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * at.itemSize);
      at.needsUpdate = true;
    }
  drawSkids();
}

export { drawParticles };
