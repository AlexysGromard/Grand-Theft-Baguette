// Toits : zinc à joints debout, ardoise, tuiles, et souches de cheminée avec leurs mitrons.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from './engine.js';
import { lit, patchShader } from './materials.js';
import { nearOnly } from './nearOnly.js';
import { seeThrough } from './seeThrough.js';
import { textured } from './surfaces.js';

const RELIEF = {
  // une feuille de zinc tous les 60 cm, repliée en bourrelet sur la suivante
  seams: `
float su = SEAM / 8.4, sd = (fract(su) - 0.5) * 8.4, sw_ = max(fwidth(su) * 8.4, 1e-3);
float ridge = clamp((0.42 - abs(sd)) / sw_ + 0.5, 0.0, 1.0) * min(1.0, 0.84 / sw_);
diffuseColor.rgb *= (0.86 + 0.28 * fract(sin(floor(su + 0.5) * 91.7) * 4375.5)) * (1.0 - 0.3 * ridge);
diffuseColor.rgb *= 1.0 - 0.35 * clamp((0.9 - abs(sd - 0.9)) / 0.9, 0.0, 1.0) * sDetail;
normal = normalize(normal + (viewMatrix * vec4(SEAM_DIR * sign(sd) * ridge * sDetail * 0.8, 0.0)).xyz);`,
  tiles: `
vec2 tp = vec2(sp.x / 3.0, sp.y / 4.2);
tp.x += 0.5 * mod(floor(tp.y), 2.0);
float tw = clamp(max(fwidth(sp.x), fwidth(sp.y)) / 2.0, 0.0, 1.0), lip = fract(tp.y), across = fract(tp.x) - 0.5;
float worn = fract(sin(dot(floor(tp), vec2(12.98, 78.23))) * 43758.5);
diffuseColor.rgb *= mix((0.68 + 0.6 * worn) * (1.0 - 0.55 * smoothstep(0.78, 1.0, lip)) * (1.0 - 1.1 * across * across), 0.86, tw);`,
};
/** Couverture posée sur `textured` : relief propre à la matière ; axis : sens des pans pour les faces plates. */
function covering(name, color, relief, axis = 'x', params) {
  const m = textured(name, { color, ...params }, { dirt: 0.35 });
  if (relief)
    patchShader(m, `${relief} ${axis}`, (shader) => {
      // sur le plat, les joints suivent la pente ; sur les pans, ils montent
      const code = RELIEF[relief]
        .replace(
          'SEAM_DIR',
          '(sideFace && !flatFace ? vec3(0.0, 0.0, 1.0) : flatFace ? FLAT_DIR : vec3(1.0, 0.0, 0.0))',
        )
        .replaceAll('SEAM', axis === 'x' ? 'sp.x' : '(flatFace ? sp.y : sp.x)')
        .replace('FLAT_DIR', axis === 'x' ? 'vec3(1.0, 0.0, 0.0)' : 'vec3(0.0, 0.0, 1.0)');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `${code}\n#include <lights_physical_fragment>`,
      );
    });
  seeThrough(m, true);
  return m;
}
const METAL = { metalness: 0.35, roughness: 0.62 };
const zinc = {
    x: covering('zinc', '#8e9aa3', 'seams', 'x', METAL),
    y: covering('zinc', '#8e9aa3', 'seams', 'y', METAL),
  },
  slate = covering('slate', '#565d68'),
  tiles = covering('brick', '#8f5a44', 'tiles'),
  gravel = covering('gravel', '#7d766b');
/** Tôle nervurée des hangars. */
const sheet = (color) => covering('zinc', color, 'seams', 'x', METAL);

/** Matériaux d'un toit [pans, dessus] selon sa forme (world/buildings.js). */
function roofMats(p) {
  if (p.roof === 'flat') return [gravel, gravel];
  if (p.roof === 'tuile') return [tiles, tiles];
  // haussmannien : brisis en ardoise ou en zinc, terrasson en zinc
  return [p.roof === 'mansard' && p.tint !== 1 ? slate : zinc.x, zinc[p.axis]];
}

/** Souches de cheminée, [x, z, y, tournée d'un quart de tour] : un mur de brique enduit et sa rangée de mitrons en terre cuite. */
function buildChimneys(list) {
  const part = (g, color) => {
      const c = new T.Color(color),
        n = g.getAttribute('position').count,
        col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      return g.setAttribute('color', new T.BufferAttribute(col, 3));
    },
    box = (w, h, d, y, color) => part(new T.BoxGeometry(w, h, d).translate(0, y + h / 2, 0), color),
    pots = [-10.5, -3.5, 3.5, 10.5].map((x, i) =>
      part(new T.CylinderGeometry(1.5, 2, 6 + (i % 2) * 2.4, 8).translate(x, 24 + (i % 2), 0), '#b0603f'),
    ),
    stack = mergeGeometries([
      box(29, 19, 7, 0, '#b5a084'),
      box(31, 2, 9, 18.5, '#9b907f'),
      box(30, 1, 8, 6, '#a08d74'),
      ...pots,
    ]),
    mesh = new T.InstancedMesh(stack, lit({ vertexColors: true }), list.length),
    M4 = new T.Matrix4();
  list.forEach(([x, z, y, turned], i) =>
    mesh.setMatrixAt(i, M4.makeRotationY(turned ? Math.PI / 2 : 0).setPosition(x, y, z)),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  nearOnly(mesh);
}

export { buildChimneys, gravel, roofMats, sheet };
