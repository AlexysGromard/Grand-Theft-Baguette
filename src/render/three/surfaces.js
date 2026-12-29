// Matières photographiées (public/textures, voir CREDITS.md) : deux textures en couches partagées par toute la
// ville, une pour la couleur, une pour le relief et la rugosité. Un shader pioche sa couche avec `surface()`.
import * as T from 'three';
import { MAXANI, renderer } from './engine.js';
import { lit, patchShader } from './materials.js';
import { noiseTex } from './noise.js';

const SIZE = 1024;
// nom, taille réelle d'un motif en unités (14 = 1 m), couleur moyenne de la texture
const LAYER = Object.fromEntries(
  [
    ['asphalt', 34, '#42423e'],
    ['asphalt-worn', 44, '#484843'],
    ['paves', 24, '#78736a'],
    ['slabs', 34, '#6e6558'],
    ['grass', 26, '#535e2a'],
    ['gravel', 30, '#9d8f79'],
    ['stone', 40, '#998875'],
    ['plaster', 40, '#aba498'],
    ['brick', 18, '#87614c'],
    ['slate', 46, '#63615b'],
    ['zinc', 44, '#bec1c0'],
    ['wood', 14, '#4b594f'],
  ].map(([name, size, mean], i) => [name, { i, size, mean: new T.Color(mean), file: name }]),
);
const COUNT = Object.keys(LAYER).length;

/** Texture en couches ; d'ici la fin du chargement, un seul texel gris par couche. */
function layers(size, data, colorSpace) {
  const t = new T.DataArrayTexture(data, size, size, COUNT);
  t.colorSpace = colorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = MAXANI;
  t.needsUpdate = true;
  return t;
}
const flat = (rgba) => Uint8Array.from({ length: COUNT * 4 }, (_, i) => rgba[i % 4]);

const surfaceUniforms = {
  uAlbedo: { value: layers(1, flat([120, 118, 112, 255]), T.SRGBColorSpace) },
  uRelief: { value: layers(1, flat([128, 128, 220, 255]), T.NoColorSpace) },
  uNoise: { value: noiseTex },
};

/**
 * surface(couche, position en unités, taille du motif) lit la matière à l'échelle réelle ; uvDx et uvDy sont les
 * dérivées de la position, pour pouvoir l'appeler dans une branche. n : pente du relief (x, y) dans le plan.
 */
const SURFACE_GLSL = `
uniform sampler2DArray uAlbedo, uRelief;
uniform sampler2D uNoise;
struct Surface { vec3 color; vec2 n; float rough; };
Surface surface(float layer, vec2 p, float size, vec2 dx, vec2 dy, float detail) {
  Surface s;
  vec3 uv = vec3(p / size, layer);
  s.color = textureGrad(uAlbedo, uv, dx / size, dy / size).rgb;
  s.n = vec2(0.0);
  s.rough = 0.85;
  if (detail > 0.0) {
    vec3 r = textureGrad(uRelief, uv, dx / size, dy / size).rgb;
    s.n = (r.xy * 2.0 - 1.0) * detail;
    s.rough = mix(0.85, r.z, detail);
  }
  return s;
}
Surface blendSurface(Surface a, Surface b, float k) {
  a.color = mix(a.color, b.color, k);
  a.n = mix(a.n, b.n, k);
  a.rough = mix(a.rough, b.rough, k);
  return a;
}`;
/** Position dans le monde du pixel, à partir de ce que fournit le shader standard. */
const WORLD_POS = 'cameraPosition - vViewPosition * mat3(viewMatrix)';

const glsl = (v) => v.toFixed(4);
/**
 * Matériau éclairé couvert d'une matière, posée en coordonnées du monde sur l'axe dominant de la face. La couleur
 * du matériau reste sa teinte moyenne : la texture n'apporte que ses variations, son relief et sa rugosité.
 * dirt : force des salissures (coulures et plaques).
 */
function textured(name, params, { size = LAYER[name].size, dirt = 0.5 } = {}) {
  const { i, mean } = LAYER[name];
  return patchShader(lit(params), `surface ${name} ${size} ${dirt}`, (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 sw = ${WORLD_POS}, sn = vNormal * mat3(viewMatrix), sa = abs(sn);
bool flatFace = sa.y > max(sa.x, sa.z), sideFace = sa.x > sa.z;
vec2 sp = flatFace ? sw.xz : vec2(sideFace ? sw.z : sw.x, -sw.y);
float sDetail = smoothstep(900.0, 250.0, length(vViewPosition));
Surface sf = surface(${glsl(i)}, sp, ${glsl(size)}, dFdx(sp), dFdy(sp), sDetail);
diffuseColor.rgb *= sf.color / vec3(${mean.toArray().map(glsl)});
{
  // coulures : un bruit étiré vers le bas ; plaques : le même, à l'échelle de la façade
  float run = texture2D(uNoise, flatFace ? sp / 90.0 : vec2(sp.x / 34.0, sp.y / 420.0)).r,
    stain = texture2D(uNoise, sp / 330.0 + 0.21).r;
  diffuseColor.rgb *= 1.0 - ${glsl(dirt)} * (0.55 * smoothstep(0.5, 0.85, run) + 0.5 * smoothstep(0.45, 0.8, stain));
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = roughness * mix(0.75, 1.2, sf.rough);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 up = flatFace ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0),
    side = flatFace || !sideFace ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  normal = normalize(normal + (viewMatrix * vec4(side * sf.n.x + up * sf.n.y, 0.0)).xyz);
}`,
      );
  });
}
const cache = {};
/** Pierre d'une couleur donnée (quais, ponts, monuments) : un seul matériau par couleur. */
const stoneOf = (color) => (cache[color] ??= textured('stone', { color }));

async function pixels(file, w, h) {
  const img = new Image();
  img.src = `${import.meta.env?.BASE_URL ?? '/'}textures/${file}.webp`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}
/** Charge les matières et les met en place d'un coup ; si une image manque, sa couche reste grise. */
async function loadSurfaces() {
  const N = SIZE * SIZE * 4,
    albedo = new Uint8Array(N * COUNT).fill(128),
    relief = new Uint8Array(N * COUNT).fill(128);
  await Promise.all(
    Object.values(LAYER).map(async ({ i, file }) => {
      try {
        albedo.set(await pixels(file, SIZE, SIZE), N * i);
        // relief : x, y de la normale et rugosité, trois images grises côte à côte (la compression les garde nets)
        const src = await pixels(file + '-n', SIZE * 3, SIZE);
        for (let y = 0, d = N * i; y < SIZE; y++)
          for (let x = 0; x < SIZE; x++, d += 4)
            for (let k = 0; k < 3; k++) relief[d + k] = src[(y * SIZE * 3 + x + k * SIZE) * 4];
      } catch (e) {
        console.warn(`Texture ${file} illisible`, e);
      }
    }),
  );
  for (const [name, data, space] of [
    ['uAlbedo', albedo, T.SRGBColorSpace],
    ['uRelief', relief, T.NoColorSpace],
  ]) {
    const u = surfaceUniforms[name],
      old = u.value;
    u.value = layers(SIZE, data, space);
    // les pixels ne servent plus une fois sur la carte graphique
    u.value.onUpdate = (t) => (t.image.data = null);
    old.dispose();
  }
}
const surfacesReady = loadSurfaces();
// les pixels ne sont gardés que sur la carte graphique : on les relit si elle les a perdus
renderer.domElement.addEventListener('webglcontextrestored', loadSurfaces);

export { LAYER, SURFACE_GLSL, WORLD_POS, pixels, stoneOf, textured, surfaceUniforms, surfacesReady };
