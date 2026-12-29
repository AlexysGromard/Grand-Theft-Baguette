// Tout le mobilier de la ville en un seul appel de dessin : chaque modèle est une géométrie d'un BatchedMesh, chaque
// objet une instance. Peinture, matière et lumière sont dans les sommets ; les images viennent de kitAtlas.js.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from './engine.js';
import { atlas, mapUV } from './kitAtlas.js';
import { lit, patchShader } from './materials.js';
import { NEAR_R, whenMoved } from './nearOnly.js';
import { indexed, roundBox } from './shapes.js';
import { surfaceUniforms } from './surfaces.js';

/**
 * Peintures : c couleur, r rugosité, m métal, glow allumée la nuit, grain fil du bois (axe x, y ou z du modèle).
 * Un nom inconnu est une image de l'atlas.
 */
const paint = (c, r = 0.75, more) => ({ color: new T.Color(c), r, m: 0, glow: 0, grain: 0, ...more });
const PAINT = {
  fonte: paint('#1f2a25', 0.46),
  vert: paint('#16382a', 0.45),
  vertClair: paint('#35604a', 0.5),
  bronze: paint('#4d7263', 0.55),
  or: paint('#c29a35', 0.35, { m: 0.8 }),
  metal: paint('#a9aeb2', 0.38, { m: 0.75 }),
  gris: paint('#6c7074', 0.6),
  anthracite: paint('#33373b', 0.55),
  noir: paint('#1b1a19', 0.6),
  caoutchouc: paint('#161616', 0.85),
  eiffel: paint('#66523f', 0.65, { glow: 0.12 }),
  pierre: paint('#c6bda9', 0.85),
  pierreOmbre: paint('#a49b88', 0.88),
  marbre: paint('#dcd8ce', 0.25),
  blanc: paint('#e9e6dc', 0.6),
  creme: paint('#e4d6b0', 0.6),
  rouge: paint('#a8322a', 0.55),
  bordeaux: paint('#6b2521', 0.45),
  jaune: paint('#d79f2b', 0.55),
  bleu: paint('#2c5f8a', 0.5),
  marine: paint('#1f3342', 0.45),
  turquoise: paint('#2f8f86', 0.5),
  rose: paint('#cf7d92', 0.7),
  orange: paint('#b9633a', 0.85), // terre cuite
  terre: paint('#4a3727', 1),
  sable: paint('#dcc690', 1),
  stabilise: paint('#c2a573', 1),
  feuille: paint('#3a5626', 0.75),
  toile: paint('#cfc7b2', 0.95),
  papier: paint('#e6dcc3', 0.9),
  verre: paint('#2b3941', 0.06),
  verrine: paint('#cfe0dd', 0.1),
  vin: paint('#6d1524', 0.15),
  biere: paint('#d9962b', 0.15),
  eau: paint('#3d6a72', 0.05),
  ecume: paint('#eef6f8', 0.3),
  sac: paint('#a9c4b4', 0.3),
  plumage: paint('#747b88', 0.7),
  plumageSombre: paint('#3f4551', 0.6),
  irise: paint('#3c5b56', 0.3, { m: 0.3 }),
  lanterne: paint('#ffe2b4', 0.2, { glow: 1 }),
  ambre: paint('#f0a045', 0.2, { glow: 0.8 }),
};
for (const [name, c] of [
  ['bois', '#9b6f45'],
  ['boisClair', '#bf986a'],
  ['boisFonce', '#5b4027'],
  ['boisVert', '#234a36'],
])
  ['x', 'y', 'z'].forEach(
    (axis, i) => (PAINT[name + axis.toUpperCase()] = paint(c, 0.7, { grain: (i + 1) / 3 })),
  );
const PRINT = paint('#ffffff', 0.7);

/* ---------- matériau ---------- */
const uGlow = { value: 0 };
const kitMat = patchShader(lit({ map: atlas, vertexColors: true }), 'kit', (shader) => {
  shader.uniforms.uGlow = uGlow;
  shader.uniforms.uNoise = surfaceUniforms.uNoise;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute vec4 finish; // rugosité, métal, lumière, fil du bois
varying vec4 vFinish;
varying vec3 vModel;`,
    )
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;\nvModel = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform float uGlow;
uniform sampler2D uNoise;
varying vec4 vFinish;
varying vec3 vModel;`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float wear = texture2D(uNoise, vModel.xy / 47.0 + vModel.z / 31.0).r;
diffuseColor.rgb *= 0.8 + 0.36 * wear;
if (vFinish.w > 0.1) {
  vec3 q = vFinish.w < 0.5 ? vModel : vFinish.w < 0.8 ? vModel.yzx : vModel.zxy; // q.x : le long du fil
  diffuseColor.rgb *= 0.62 + 0.76 * texture2D(uNoise, vec2(q.x / 120.0, (q.y + q.z * 1.7) / 9.0)).r;
}`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x * mix(0.8, 1.2, wear);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
    .replace(
      '#include <emissivemap_fragment>',
      'totalEmissiveRadiance += vColor.rgb * vColor.rgb * vFinish.z * uGlow * 3.0;',
    );
});
/** Lanternes, globes du métro et guirlandes : k = 0 éteints (jour), 1 allumés (nuit). */
const lightKit = (k) => (uGlow.value = k);

/* ---------- modèles ---------- */
const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _p = new T.Vector3(),
  _s = new T.Vector3(),
  ONE = [1, 1, 1],
  ZERO = [0, 0, 0];
/** Un modèle en construction : des formes peintes, fondues en une seule géométrie. */
class Model {
  parts = [];
  frame = null;
  /** Ajoute une forme : peinture ou image, position, rotations (x, y, z ; y d'abord), échelle. */
  add(geo, look, at = ZERO, turn = ZERO, scale = ONE) {
    const f = PAINT[look],
      g = indexed(geo.clone()),
      n = g.attributes.position.count,
      { color, r, m, glow, grain } = f || PRINT,
      c = new Uint16Array(n * 4),
      fin = new Uint8Array(n * 4),
      rgba = [color.r, color.g, color.b, 1].map((v) => v * 65535),
      mat = [r, m, glow, grain].map((v) => v * 255);
    for (let i = 0; i < n; i++) {
      c.set(rgba, i * 4);
      fin.set(mat, i * 4);
    }
    mapUV(g, f ? null : look);
    g.setAttribute('color', new T.BufferAttribute(c, 4, true));
    g.setAttribute('finish', new T.BufferAttribute(fin, 4, true));
    if (typeof scale === 'number') _s.setScalar(scale);
    else _s.fromArray(scale);
    _q.setFromEuler(_e.set(...turn, 'YXZ'));
    g.applyMatrix4(_m.compose(_p.fromArray(at), _q, _s));
    if (_m.determinant() < 0) {
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
    }
    if (this.frame) g.applyMatrix4(this.frame);
    this.parts.push(g);
    return this;
  }
  /** Exécute draw avec un repère posé en `pos`, tourné de ry et mis à l'échelle k. */
  group(pos, ry, draw, k = 1) {
    const outer = this.frame,
      m = new T.Matrix4()
        .makeRotationY(ry)
        .setPosition(...pos)
        .scale(_s.setScalar(k));
    this.frame = outer ? outer.clone().multiply(m) : m;
    draw(this);
    this.frame = outer;
    return this;
  }
  /** Boîte aux arêtes adoucies : le cas le plus courant. */
  box(look, at, size, turn, bevel) {
    return this.add(roundBox(...size, bevel), look, at, turn);
  }
  geometry() {
    return mergeGeometries(this.parts);
  }
}
const modelOf = (build, ...args) => {
  const p = new Model();
  build(p, ...args);
  return p.geometry();
};

function batchOf(geos, count) {
  const sum = (f) => geos.reduce((n, g) => n + f(g), 0),
    mesh = new T.BatchedMesh(
      count,
      sum((g) => g.attributes.position.count),
      sum((g) => g.index.count),
      kitMat,
    );
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // chaque instance est triée à part
  mesh.userData.keep = true; // déjà en un seul maillage : la fusion du décor n'y touche pas
  scene.add(mesh);
  return mesh;
}

/* ---------- décor posé ---------- */
const MODELS = new Map(), // clé -> { near, far, reach, close }
  ITEMS = [], // { model, matrix, id }
  BY_ID = new Map(), // breakId -> objets
  STEP = 60;
let mesh = null;
/**
 * Pose un objet. key : nom du modèle ; build(p, fin) le construit une fois en détail et, si `close` est donné, une
 * fois simplifié pour les distances au-delà ; reach : distance où il disparaît. id : objet cassable (hideKit).
 */
function place(key, build, matrix, { id, close = 0, reach = NEAR_R } = {}) {
  let model = MODELS.get(key);
  if (!model) {
    const near = modelOf(build, true);
    MODELS.set(key, (model = { near, far: close ? modelOf(build, false) : near, close, reach }));
  }
  const item = { model, matrix, x: matrix.elements[12], z: matrix.elements[14], hidden: false };
  ITEMS.push(item);
  if (id !== undefined) BY_ID.set(id, item);
}
/** Repère d'un objet posé en (x, y), tourné de ry, à l'altitude h. */
const at = (x, y, ry = 0, h = 0) => new T.Matrix4().makeRotationY(ry).setPosition(x, h, y);

function assemble() {
  const geos = [...new Set([...MODELS.values()].flatMap((m) => [m.near, m.far]))];
  mesh = batchOf(geos, ITEMS.length);
  const ids = new Map(geos.map((g) => [g, mesh.addGeometry(g)]));
  for (const m of MODELS.values()) {
    m.nearId = ids.get(m.near);
    m.farId = ids.get(m.far);
  }
  for (const it of ITEMS) {
    it.i = mesh.addInstance(it.model.farId);
    mesh.setMatrixAt(it.i, it.matrix);
  }
  for (const g of geos) g.dispose();
}
// le tout premier passage assemble le lot : à ce moment-là, la ville entière est posée
whenMoved(STEP, (x, z) => {
  if (!mesh) assemble();
  for (const it of ITEMS) {
    const d = Math.hypot(it.x - x, it.z - z),
      { model } = it;
    it.inReach = d < model.reach;
    mesh.setVisibleAt(it.i, it.inReach && !it.hidden);
    if (it.inReach) mesh.setGeometryIdAt(it.i, d < model.close ? model.nearId : model.farId);
  }
});
/** Efface un objet cassé, ou le remet (id donné à `place`). */
function hideKit(id, hidden) {
  const it = BY_ID.get(id);
  if (!it) return;
  it.hidden = hidden;
  mesh?.setVisibleAt(it.i, it.inReach && !hidden);
}

/* ---------- objets qui bougent ---------- */
const WHITE = new T.Color(1, 1, 1);
/** Lot d'objets mobiles, replacés à chaque image : begin(), put(modèle, repère, teinte), end(). */
class Movers {
  constructor(builders, max) {
    const geos = Object.entries(builders).map(([k, b]) => [k, modelOf(b, true)]);
    this.max = max;
    this.mesh = batchOf(
      geos.map(([, g]) => g),
      max,
    );
    this.ids = Object.fromEntries(geos.map(([k, g]) => [k, this.mesh.addGeometry(g)]));
    for (let i = 0; i < max; i++) this.mesh.setVisibleAt(this.mesh.addInstance(0), false);
    this.n = this.shown = 0;
  }
  begin() {
    this.n = 0;
  }
  put(model, matrix, color = WHITE) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.mesh.setGeometryIdAt(i, this.ids[model]);
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, color);
    this.mesh.setVisibleAt(i, true);
  }
  end() {
    for (let i = this.n; i < this.shown; i++) this.mesh.setVisibleAt(i, false);
    this.shown = this.n;
    this.mesh.visible = this.n > 0;
  }
}

export { Movers, at, hideKit, lightKit, place };
