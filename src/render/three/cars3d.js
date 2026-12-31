// Véhicules : une géométrie par modèle et par niveau de détail, construite par code, et tous les véhicules visibles
// dessinés en deux appels (carrosseries, vitres). Ce qui les distingue à l'image est dans vehicleMaterials.js.
import * as T from 'three';
import { S } from '../../core/state.js';
import { breathe, progress } from '../../core/loading.js';
import { PI, clamp } from '../../core/utils.js';
import { BODY } from '../../entities/carPhysics.js';
import { MODELS, lightsOn, signalLit } from '../../entities/vehicles.js';
import { groundY } from '../../world/quais.js';
import { seatOf } from './bikes3d.js';
import { camera, renderer, scene } from './engine.js';
import { color } from './instancing.js';
import { FIXED, MOVE, MeshBuilder, toGeometry } from './meshBuilder.js';
import { POOL } from './pools.js';
import { drawRider, plook, plookKey } from './people3d.js';
import { buildParts, doorOf } from './vehicleModels.js';
import { COLS, MAX, carTex, glassMaterial, paintMaterial, shadowMaterial } from './vehicleMaterials.js';

const LOD = [170, 480], // distances de la caméra où l'on change de niveau de détail
  VERTS = 1200000, // de quoi loger tous les modèles aux trois niveaux ; grandit au besoin (voitures tunées)
  INDICES = 3400000;
const batch = (material, k, order) => {
  const mesh = new T.BatchedMesh(MAX, VERTS * k, INDICES * k, material),
    dot = new MeshBuilder();
  mesh.frustumCulled = false; // tri fait véhicule par véhicule
  dot.face([[0, 0, 0], [0, 0, 0], [0, 0, 0]]); // prettier-ignore
  const none = mesh.addGeometry(toGeometry(dot.arrays()));
  for (let i = 0; i < MAX; i++) mesh._indirectTexture.image.data[mesh.addInstance(none)] = i;
  mesh._indirectTexture.needsUpdate = true;
  mesh.renderOrder = order;
  scene.add(mesh);
  return mesh;
};
const solids = batch(paintMaterial, 1, 0),
  glasses = batch(glassMaterial, 0.08, 3);
solids.castShadow = solids.receiveShadow = true;
solids.customDepthMaterial = shadowMaterial;

/*
 * Tri à la place de celui de three.js : il réécrit une texture au milieu de chaque passe, ce qui coupe le rendu en
 * deux (1 ms de GPU sur un Mac). Ici l'ordre est fixé une fois par image, avant le rendu (vitres : du plus loin au plus
 * près) ; un véhicule hors champ a simplement zéro triangle, et les ombres prennent le niveau de détail suivant.
 */
const paintId = new Int32Array(MAX),
  shadowId = new Int32Array(MAX),
  glassId = new Int32Array(MAX),
  bounds = Array.from({ length: MAX }, () => new T.Sphere()),
  _frustum = new T.Frustum(),
  _view = new T.Matrix4(),
  distance = new Float32Array(MAX),
  _range = {};
function aim(mesh, ids, cam) {
  _frustum.setFromProjectionMatrix(
    _view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    cam.coordinateSystem,
    cam.reversedDepth,
  );
  const order = mesh._indirectTexture.image.data;
  for (let k = 0; k < drawn; k++) {
    const i = order[k],
      { start, count } = mesh.getGeometryRangeAt(ids[i], _range);
    mesh._multiDrawStarts[k] = start * Uint32Array.BYTES_PER_ELEMENT;
    mesh._multiDrawCounts[k] = _frustum.intersectsSphere(bounds[i]) ? count : 0;
  }
  mesh._multiDrawCount = drawn;
}
solids.onBeforeShadow = (renderer, object, view, light) => aim(solids, shadowId, light);
solids.onBeforeRender = (renderer, world, view) => aim(solids, paintId, view);
glasses.onBeforeRender = (renderer, world, view) => aim(glasses, glassId, view);

/** Range une géométrie dans un lot, agrandi s'il est plein. */
function store(mesh, geometry) {
  const v = geometry.attributes.position.count,
    i = geometry.index.count;
  if (mesh.unusedVertexCount < v || mesh.unusedIndexCount < i) {
    const all = mesh.geometry;
    mesh.setGeometrySize(
      Math.round(all.attributes.position.count * 1.3) + v,
      Math.round(all.index.count * 1.3) + i,
    );
  }
  return mesh.addGeometry(geometry);
}
const shapes = new Map(), // [carrosserie, vitres, rayon des roues] de chaque modèle
  ready = new Map(), // maillages construits à l'avance, rangés un par image
  keyOf = (model, m, lod) => `${model}${m.spoiler ? '+' : ''}${lod}`;
function shapeOf(model, m, lod) {
  const key = keyOf(model, m, lod),
    parts = ready.get(key),
    stock = MODELS[model];
  if (shapes.has(key)) return shapes.get(key);
  if (!parts && m.spoiler && !stock.spoiler && !broken) {
    // voiture tunée : on la montre d'origine le temps que son kit soit construit à côté
    order(model, m);
    return shapeOf(model, stock, lod);
  }
  return keep(key, parts || buildParts(model, m, lod));
}
/** Rayon des roues d'un maillage : la hauteur de leur centre (voir MOVE). */
function rollOf({ aMove }) {
  for (let i = 0; i < aMove.length; i += 4)
    if (aMove[i + 3] >= MOVE.rear && aMove[i + 3] <= MOVE.bikeFront) return aMove[i + 1] / FIXED;
  return BODY.wheelR;
}
function keep(key, parts) {
  const ids = [store(solids, toGeometry(parts[0])), store(glasses, toGeometry(parts[1])), rollOf(parts[0])];
  shapes.set(key, ids);
  ready.delete(key);
  return ids;
}
const worker = new Worker(new URL('./vehicleWorker.js', import.meta.url), { type: 'module' });
const ordered = new Set(),
  doors = new Map();
/** Portière d'un modèle (voir doorOf), calculée d'avance : à la demande, elle prendrait jusqu'à 90 ms. */
const entryDoor = (c) => doors.get(c.model) || doorOf(c.model, c.m);
let received = 0,
  broken = false, // le constructeur n'a pas pu démarrer : les maillages sont faits ici, au premier besoin
  onShape = null; // attente de stockVehicles
worker.onmessage = ({ data: { key, parts, model, door } }) => {
  received++;
  if (door) doors.set(model, door);
  if (!shapes.has(key)) ready.set(key, parts);
  onShape?.();
};
worker.onerror = (e) => {
  console.warn('Véhicules : construction à part impossible', e.message);
  broken = true;
  onShape?.();
};
function order(model, m) {
  if (ordered.has(keyOf(model, m, 0))) return;
  ordered.add(keyOf(model, m, 0));
  for (const lod of [1, 0, 2]) worker.postMessage({ key: keyOf(model, m, lod), model, m, lod });
}
for (const model in MODELS) order(model, MODELS[model]);
/** Pendant le chargement : range tous les modèles d'origine, au lieu d'un par image. */
async function stockVehicles() {
  const all = ordered.size * 3; // niveaux de détail
  while ((received < all && !broken) || ready.size) {
    const [next] = ready;
    if (next) keep(...next);
    else await new Promise((ok) => (onShape = ok));
    progress('vehicles', (received - ready.size) / all);
    await breathe();
  }
  onShape = null;
}

const data = carTex.image.data,
  _p = new T.Vector3(),
  _q = new T.Quaternion(),
  _one = new T.Vector3(1, 1, 1),
  _up = new T.Vector3(0, 1, 0),
  _base = new T.Matrix4(),
  _lean = new T.Matrix4(),
  _e = new T.Euler();
let n = 0,
  drawn = 0;
const fleet = {
  begin() {
    n = 0;
  },
  end() {
    drawn = n;
    const sorted = glasses._indirectTexture;
    for (let i = 0; i < drawn; i++) sorted.image.data[i] = i;
    sorted.image.data.subarray(0, drawn).sort((a, b) => distance[b] - distance[a]);
    carTex.needsUpdate = sorted.needsUpdate = true;
    for (const texture of [carTex, sorted, solids._matricesTexture, glasses._matricesTexture])
      renderer.initTexture(texture);
    const [next] = ready;
    if (next) keep(...next);
  },
};
POOL.vehicles = fleet; // ouvert et fermé à chaque image avec les autres réserves (entities3d.js)

const SHIRTS = ['#2c3e50', '#7f8c8d', '#e8e2d4', '#6b2f2a', '#3c5a47', '#22262b', '#8a7a5c'],
  SKINS = ['#f1c9a5', '#e0ac80', '#c68863', '#8d5a3b'];
const someone = SHIRTS.flatMap((shirt) => SKINS.map((skin) => ({ shirt, skin, pants: '#2c3440' })));
/** Tenue du joueur au volant, gardée tant qu'il n'en change pas ; casque à moto, béret à vélo. */
const worn = new Map();
function playerLook(m) {
  const key = plookKey() + (m.scooter ? m.moto : '');
  if (!worn.has(key)) worn.set(key, { ...plook(), helmet: m.scooter && m.moto !== 'velo' && '#1a1a1a' });
  return worn.get(key);
}
/** Tenue de qui conduit : le joueur, un autre joueur, le pilote d'un deux-roues, ou quelqu'un au hasard. */
const riderOf = (c) =>
  c.player && c.cabin !== 'owner'
    ? playerLook(c.m)
    : (c.cabin !== 'owner' && c.driverLook) || c.rider || someone[(c.id * 7) % someone.length] || someone[0];
const hex = (c) => color(c).getHex();

/** Place un véhicule dans l'image. */
function drawCar(c, blink, night) {
  if (n >= MAX) return;
  const x = c.x,
    y = groundY(c.x, c.y, c.low),
    z = c.y,
    far = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) - c.m.l * 0.5,
    lod = far < LOD[0] ? 0 : far < LOD[1] ? 1 : 2,
    ids = shapeOf(c.model, c.m, lod);
  _base.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, -c.a), _one);
  solids.setMatrixAt(n, _base);
  glasses.setMatrixAt(n, _base);
  paintId[n] = ids[0];
  shadowId[n] = lod < 2 ? shapeOf(c.model, c.m, lod + 1)[0] : ids[0];
  glassId[n] = ids[1];
  distance[n] = far;
  bounds[n].center.set(x, y + 15, z);
  bounds[n].radius = c.m.l * 0.78 + 14; // canon du char et passager compris

  const sig = signalLit(c) && !c.wreck ? c.sig : 0,
    tail = c.wreck ? 0 : c.brake ? 1.7 : night ? 0.35 : 0,
    head = lightsOn(c) ? (c.beam ? 2 : 1) : 0,
    rider = riderOf(c),
    manned = !c.wreck && !!(c.driver || c.player) && c.cabin !== 'empty',
    pitch = (c.pitch || 0) + (c.wheelie || 0),
    pivotX = c.wheelie ? -c.m.l * 0.36 : 0, // en wheeling, la moto se cabre autour de sa roue arrière
    blur = spinWheels(c, ids[2]);
  c.__manned = manned; // pour qui monterait dans cette voiture (boarding3d.js)
  data.set(
    [
      c.roll || 0,
      pitch,
      pivotX,
      c.m.scooter ? 0 : BODY.wheelR, // un deux-roues se couche autour de ses points de contact au sol
      c.spinShown,
      c.wheelSteer || 0,
      blur,
      c.wreck ? 1 : 0,
      head,
      tail,
      sig === -1 || sig === 2 ? 1 : 0,
      sig === 1 || sig === 2 ? 1 : 0,
      c.siren && blink ? 1 : 0,
      c.siren && !blink ? 1 : 0,
      manned ? 1 : 0,
      !c.wreck && c.tuned ? 1 : 0,
      hex(c.color),
      hex(c.color2 || c.color),
      hex(rider.shirt),
      hex(rider.pants),
      hex(rider.skin),
      dirtOf(c),
      rider.stripes ? 1 : 0,
      c.doorShown || 0,
    ],
    n++ * COLS * 4,
  );
  if (c.m.scooter && manned) {
    // le pilote suit la machine : mêmes roulis et cabrage que dans vehicleMaterials.js
    _lean.makeRotationFromEuler(_e.set(c.roll || 0, 0, pitch)).setPosition(pivotX, 0, 0);
    drawRider(c, _base.multiply(_lean).multiply(_lean.makeTranslation(-pivotX, 0, 0)), rider, seatOf(c.m));
  }
}
/** Saleté, de 0 à 1 : stable pour une même voiture, moindre sur les belles autos, pire avec les chocs. */
const dirtOf = (c) =>
  clamp((c.m.tier >= 3 ? 0.12 : 0.35) + ((c.id * 37) % 40) / 100 + (100 - (c.hp ?? 100)) / 250, 0, 1);

/**
 * Rotation affichée des roues, depuis la vitesse et le temps écoulé depuis la dernière image. Une jante à cinq
 * branches se ressemble tous les 72 degrés : au-delà d'un demi-secteur par image, l'oeil la verrait tourner à
 * l'envers (effet stroboscopique). On plafonne donc la rotation, et un disque flou recouvre les branches.
 * Renvoie ce flou, de 0 à 1.
 */
function spinWheels(c, radius) {
  const step = ((S.time - (c.spinT ?? S.time)) * (c.burn ? 2.5 : c.fwd || 0)) / radius;
  c.spinT = S.time;
  c.spinShown = ((c.spinShown || 0) + clamp(step, -0.5, 0.5)) % (PI * 2);
  if (step) c.spinBlur = clamp((Math.abs(step) - 0.3) / 0.6, 0, 1);
  return c.wreck ? 0 : c.spinBlur || 0;
}

export { drawCar, entryDoor, stockVehicles };
