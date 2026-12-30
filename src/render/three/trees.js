// Végétation : platanes des rues, des places et des quais, buissons et lierre. Écorce et feuilles tiennent dans une
// texture à deux couches, donc un seul matériau ; les niveaux de détail se fondent l'un dans l'autre par tramage.
import * as T from 'three';
import { TAU, mulberry } from '../../core/utils.js';
import { MAXANI, renderer, scene } from './engine.js';
import { lit, patchShader } from './materials.js';
import { NEAR_R, NEAR_STEP, nearOnly, whenMoved } from './nearOnly.js';
import { pixels } from './pixels.js';
import { HEIGHT, LOD, RADIUS, bushGeometry, ivyGeometry, treeGeometry, treeShadow } from './treeModel.js';

const SEEDS = [1601, 1789, 1853, 1968];
const MID = 420, // distances où l'on passe au niveau de détail suivant
  FAR = 1100,
  BLEND = 70, // longueur du fondu
  STEP = 60, // la caméra bouge d'autant avant qu'on refasse le tri
  PLANT_R = 1500,
  SHADOW_R = 1500;

/* ---------- texture et matériau ---------- */
const SIZE = 1024;
function layered(size, data) {
  const t = new T.DataArrayTexture(data, size, size, 2);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = MAXANI;
  t.needsUpdate = true;
  return t;
}
const uniforms = {
  uTree: { value: layered(1, new Uint8Array([70, 88, 36, 255, 170, 168, 140, 128])) },
  uWind: { value: 0 },
};
/** Charge feuilles et écorce : couleur à gauche de l'image, opacité ou hauteur à droite. */
async function loadTrees() {
  const N = SIZE * SIZE * 4,
    data = new Uint8Array(N * 2);
  try {
    await Promise.all(
      ['leaves', 'bark'].map(async (file, i) => {
        const src = await pixels(`textures/${file}.webp`, SIZE * 2, SIZE);
        // la première ligne d'une texture est celle du bas de l'image
        for (let y = 0; y < SIZE; y++)
          for (let x = 0; x < SIZE; x++) {
            const d = N * i + ((SIZE - 1 - y) * SIZE + x) * 4,
              s = (y * SIZE * 2 + x) * 4;
            data[d] = src[s];
            data[d + 1] = src[s + 1];
            data[d + 2] = src[s + 2];
            data[d + 3] = src[s + SIZE * 4];
          }
      }),
    );
  } catch (e) {
    return console.warn('Textures des arbres illisibles', e);
  }
  const old = uniforms.uTree.value;
  uniforms.uTree.value = layered(SIZE, data);
  uniforms.uTree.value.onUpdate = (t) => (t.image.data = null); // comme surfaces.js
  old.dispose();
}
const treesReady = loadTrees();
renderer.domElement.addEventListener('webglcontextrestored', loadTrees);

const glsl = (v) => v.toFixed(1);
/** Trous du feuillage et fondus entre niveaux de détail. */
const HOLES = `
if (vLeaf.z > 0.0) {
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vSide.x > 0.0 ? dither < vLeaf.z : dither >= vLeaf.z) discard;
}
if (vTree.z < 0.5) {
  // un feuillage collé à la caméra s'efface, sinon il boucherait la vue
  if (vSide.y < 12.0 + 16.0 * fract(52.9829189 * fract(dot(gl_FragCoord.yx, vec2(0.06711056, 0.00583715))))) discard;
  // les versions réduites de la texture perdent de l'opacité : on la remonte pour garder la densité du feuillage
  // (niveau de réduction d'après le petit côté : le filtrage anisotrope garde les détails d'une feuille vue de biais)
  float px = length(dFdx(vTree.xy)), py = length(dFdy(vTree.xy)),
    lod = log2(max(min(px, py), max(px, py) / ${glsl(MAXANI)}) * ${glsl(SIZE)});
  if (texture(uTree, vTree).a * (1.0 + 0.32 * clamp(lod, 0.0, 6.0)) < 0.5) discard;
}`;
function treeVertex(shader) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute vec3 tree; // couche, prise au vent, niveau de détail
attribute float ao;
uniform float uWind;
varying vec3 vTree; // uv, couche
varying vec3 vLeaf; // ao, teinte de l'arbre, fondu
varying vec2 vSide; // côté du tramage, distance à la caméra
invariant gl_Position; // les deux passes tombent sur la même profondeur`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_BATCHING
  vec3 root = batchingMatrix[3].xyz;
#else
  vec3 root = instanceMatrix[3].xyz;
#endif
vTree = vec3(uv, tree.x);
vLeaf = vec3(ao, fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453), 0.0);
float gap = distance(cameraPosition.xz, root.xz);
// fondu : 0 à 1 selon la distance ; vSide.x dit de quel côté du tramage on se trouve
vec2 fade = smoothstep(vec2(${glsl(MID - BLEND)}, ${glsl(FAR - BLEND)}), vec2(${glsl(MID)}, ${glsl(FAR)}), vec2(gap));
bool gone = tree.z < 0.5 ? fade.x >= 1.0 : tree.z < 1.5 ? fade.x <= 0.0 || fade.y >= 1.0 : tree.z < 2.5 && fade.y <= 0.0;
bool leaving = tree.z < 0.5 || (tree.z < 1.5 && fade.x >= 1.0);
vLeaf.z = tree.z > 2.5 ? 0.0 : tree.z > 1.5 || leaving && tree.z > 0.5 ? fade.y : fade.x;
vSide.x = leaving || tree.z > 2.5 ? 1.0 : -1.0;
// le vent : l'arbre entier penche un peu, chaque touffe tremble
float phase = dot(root.xz, vec2(0.013, 0.017)), big = sin(uWind * 0.9 + phase) + 0.5 * sin(uWind * 2.1 + phase * 1.7);
vec3 flutter = sin(uWind * vec3(3.1, 2.7, 3.7) + dot(position, vec3(0.31, 0.23, 0.29)) + phase * 9.0);
transformed += tree.y * (vec3(0.55, 0.0, 0.35) * big + flutter * vec3(0.22, 0.16, 0.22));`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
vSide.y = length(mvPosition.xyz);
if (gone) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // hors champ : rien à remplir`,
    );
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <common>',
    `#include <common>
uniform mediump sampler2DArray uTree;
varying vec3 vTree, vLeaf;
varying vec2 vSide;`,
  );
}
function treeColor(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <color_fragment>',
      `vec4 texel = texture(uTree, vTree);
bool isLeaf = vTree.z < 0.5;
if (isLeaf) {
  diffuseColor.rgb = texel.rgb * mix(vec3(0.72, 0.86, 0.8), vec3(0.95, 0.98, 0.8), vLeaf.y);
} else diffuseColor.rgb = texel.rgb * mix(vec3(0.3, 0.27, 0.21), vec3(0.62, 0.58, 0.48), smoothstep(0.25, 0.75, texel.a));
diffuseColor.rgb *= vLeaf.x;`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = isLeaf ? 0.62 : 0.9;')
    .replace(
      '#include <normal_fragment_begin>',
      `vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; // pas retournée au dos des cartes
if (!isLeaf) {
  vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  normal = normalize(abs(det) * normal + 0.5 * sign(det) * (dFdx(texel.a) * r1 + dFdy(texel.a) * r2));
}`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
// une feuille vue de biais ne devient pas un miroir du ciel
material.specularColorBlended *= isLeaf ? 0.5 : 0.7;
material.specularF90 = 0.12;`,
    )
    .replace(
      '#include <lights_fragment_begin>',
      `#include <lights_fragment_begin>
#if NUM_SUN_LIGHTS > 0
if (isLeaf) {
  // soleil à travers les feuilles : diffus partout, plus vif quand on regarde vers lui
  float through = 0.14 + 0.8 * pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0);
  reflectedLight.directDiffuse += directLight.color * through * vLeaf.x * vec3(0.95, 1.1, 0.4) * BRDF_Lambert(material.diffuseColor);
}
#endif`,
    );
}
function treeHoles(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    HOLES + '\n#include <color_fragment>',
  );
}
const LOOK = { side: T.DoubleSide, roughness: 0.8, envMapIntensity: 1 };
const shape = (m) => patchShader(m, 'tree', treeVertex),
  holed = (m) => patchShader(shape(m), 'treeHoles', treeHoles),
  colored = (m) => patchShader(m, 'treeColor', treeColor);
/**
 * De près, les feuilles se superposent : une première passe ne pose que la profondeur, trous compris, et la seconde
 * n'éclaire que la feuille visible. Au loin, une seule passe suffit.
 */
const CLOSE = [
    holed(new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false })),
    // décalée d'un rien vers la caméra : les deux shaders peuvent ne pas arrondir la profondeur pareil
    // elle garde ses trous : devant un mur, rien n'arrêterait le reste du carré
    colored(
      holed(
        lit({
          ...LOOK,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: 0,
          polygonOffsetUnits: -2,
        }),
      ),
    ),
  ],
  treeMat = colored(holed(lit(LOOK)));
/** Fait bouger le feuillage ; `time` est celui du jeu, en images. */
function sway(time) {
  uniforms.uWind.value = (time / 60) % 10000;
}

/* ---------- plantation ---------- */
const plants = []; // buissons et lierre : { model, matrix }
const BUSH = [bushGeometry(31), bushGeometry(47)],
  IVY = [ivyGeometry(7), ivyGeometry(19)];
const _q = new T.Quaternion(),
  _p = new T.Vector3(),
  _s = new T.Vector3(),
  UP = new T.Vector3(0, 1, 0);
const placed = (x, h, y, a, sx, sy, sz) =>
  new T.Matrix4().compose(_p.set(x, h, y), _q.setFromAxisAngle(UP, a), _s.set(sx, sy, sz));
/** Buisson de rayon r posé à l'altitude h ; matrix : repère du meuble qui le porte. */
function addBush(matrix, x, h, z, r, k = 0) {
  plants.push({ model: BUSH[k % 2], matrix: placed(x, h, z, k * 2.4, r, r, r).premultiply(matrix) });
}
/** Lierre large de w, qui tombe de `drop` depuis l'altitude h ; ry : cap du mur. */
function addIvy(x, h, y, ry, w, drop, k = 0) {
  plants.push({ model: IVY[k % 2], matrix: placed(x, h, y, ry, w, drop, 34) });
}

function instanced(geo, material, matrices) {
  const m = new T.InstancedMesh(geo, material, matrices.length);
  matrices.forEach((q, i) => m.setMatrixAt(i, q));
  scene.add(m);
  return m;
}
/** trees : [x, y, taille, altitude du pied (0), hauteur du tronc sur les quais] */
function buildTrees(trees) {
  const rnd = mulberry(1607),
    spots = trees.map(([x, y, size, base = 0, tall]) => {
      const k = Math.floor(rnd() * SEEDS.length),
        h = (tall ? 52 + tall * 0.75 : 34 + size * 2.7) / HEIGHT,
        w = (size * (tall ? 1.55 : 1.35)) / RADIUS;
      return { k, x, y, matrix: placed(x, base, y, rnd() * TAU, w, h * (0.95 + rnd() * 0.1), w) };
    });
  // au loin, une seule silhouette, tournée au hasard ; pour le soleil, une forme simple (calque 1)
  const matrices = spots.map((s) => s.matrix),
    far = instanced(treeGeometry(SEEDS[1], LOD.far), treeMat, matrices),
    shadow = instanced(
      treeShadow(SEEDS[1]),
      new T.MeshBasicMaterial({ side: T.DoubleSide, shadowSide: T.DoubleSide }),
      matrices,
    );
  far.receiveShadow = true;
  nearOnly(far, NEAR_R, FAR - BLEND - NEAR_STEP);
  shadow.castShadow = true;
  shadow.layers.set(1);
  nearOnly(shadow, SHADOW_R);

  const near = SEEDS.map((s) => treeGeometry(s, LOD.near)),
    mid = SEEDS.map((s) => treeGeometry(s, LOD.mid)),
    all = [...near, ...mid, ...BUSH, ...IVY],
    sum = (f) => all.reduce((n, g) => n + f(g), 0),
    batch = new T.BatchedMesh(
      spots.length * 2 + plants.length,
      sum((g) => g.attributes.position.count),
      sum((g) => g.index.count),
      CLOSE,
    ),
    ids = new Map(all.map((g) => [g, batch.addGeometry(g)])),
    put = (geo, matrix, from, to) => {
      const i = batch.addInstance(ids.get(geo));
      batch.setMatrixAt(i, matrix);
      return { i, x: matrix.elements[12], z: matrix.elements[14], from, to };
    },
    items = [
      ...spots.flatMap((s) => [put(near[s.k], s.matrix, 0, MID), put(mid[s.k], s.matrix, MID - BLEND, FAR)]),
      ...plants.map((p) => put(p.model, p.matrix, 0, PLANT_R)),
    ];
  CLOSE.forEach((_, i) => batch.geometry.addGroup(0, Infinity, i));
  batch.receiveShadow = true;
  batch.userData.keep = true; // rien à fusionner
  batch.frustumCulled = false;
  scene.add(batch);
  whenMoved(STEP, (x, z) => {
    for (const { i, x: tx, z: tz, from, to } of items) {
      const d = Math.hypot(tx - x, tz - z);
      batch.setVisibleAt(i, d > from - STEP && d < to + STEP);
    }
  });
}

export { addBush, addIvy, buildTrees, sway, treesReady };
