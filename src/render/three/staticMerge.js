// Fusion de la ville statique : tous les morceaux qui partagent un matériau deviennent un seul maillage,
// donc un seul appel GPU (au lieu d'un par morceau, voire un par face pour les boîtes multi-matériaux).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sun } from './engine.js';
import { cloneMaterial, knownShader, materialKey } from './materials.js';
import { watchWalls } from './seeThrough.js';
import { SEG } from '../../world/layout.js';

/** Extrait les sommets [start, start+count) d'une géométrie non indexée, avec tous ses attributs. */
function slice(geo, start, count) {
  const out = new T.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes))
    out.setAttribute(
      name,
      new T.BufferAttribute(
        a.array.slice(start * a.itemSize, (start + count) * a.itemSize),
        a.itemSize,
        a.normalized,
      ),
    );
  return out;
}

/**
 * Une couleur unie n'a pas besoin de son propre matériau : elle passe dans les sommets, et toutes les couleurs
 * d'une même matière partagent un seul maillage. Un matériau éclairé et uni ne doit donc pas changer en jeu.
 */
const plainColor = (m) =>
  m.isMeshStandardMaterial && !m.map && !m.emissiveMap && !m.vertexColors && !m.transparent;
const WHITE = new T.Color(1, 1, 1),
  plain = new Map();
function plainMaterial(m) {
  if (!plain.has(m)) {
    const w = cloneMaterial(m);
    w.color.copy(WHITE);
    w.vertexColors = true;
    plain.set(m, w);
  }
  return plain.get(m);
}
/** Couleur par sommet, sur 16 bits : sur 8, les teintes sombres (en linéaire) se verraient par paliers. */
function paint(geo, color) {
  const n = geo.getAttribute('position').count,
    rgba = [color.r, color.g, color.b, 1].map((v) => Math.min(1, v) * 65535),
    c = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) {
    c.set(rgba, i * 4);
  }
  geo.setAttribute('color', new T.BufferAttribute(c, 4, true));
}

/** Donne les mêmes attributs à toutes les géométries d'un lot (à zéro quand ils manquent). */
function sameAttributes(geos) {
  const all = {};
  for (const g of geos) for (const [k, a] of Object.entries(g.attributes)) all[k] ??= a;
  for (const g of geos)
    for (const [k, a] of Object.entries(all))
      if (!g.attributes[k]) {
        const n = g.getAttribute('position').count * a.itemSize;
        g.setAttribute(k, new T.BufferAttribute(new a.array.constructor(n), a.itemSize, a.normalized));
      }
  return geos;
}

// Ombres : la profondeur ne dépend ni de la couleur ni de la texture d'un matériau opaque. Tout le décor
// qui projette une ombre est donc refondu en un maillage d'ombre par face dessinée, visible seulement du
// soleil (calque 1) : deux appels dans la passe d'ombre au lieu d'un par matériau.
const SHADOW_LAYER = 1;
const SHADOW_SIDE = { [T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide };
const plainDepth = (m) =>
  !m.alphaTest && !m.alphaToCoverage && !m.alphaMap && !m.displacementMap && !m.wireframe;

// Tuiles : chaque maillage fusionné couvre toute la ville, donc le GPU transformait tous ses sommets même hors
// champ. Découpé en tuiles dans un BatchedMesh, il reste un seul appel de dessin (multi-draw) mais three
// écarte les tuiles hors du champ de la caméra, et de celui du soleil pour les ombres ; cullTiles écarte
// en plus celles noyées dans le brouillard.
const TILE = 2 * SEG,
  BATCHABLE = new Set(['MeshBasicMaterial', 'MeshStandardMaterial']),
  TILED = []; // { mesh, cx, cz, r } par tuile
const tileOf = (g) => {
  const p = g.getAttribute('position');
  return `${Math.floor(p.getX(0) / TILE)},${Math.floor(p.getZ(0) / TILE)}`;
};
const batchable = (m) => BATCHABLE.has(m.type) && knownShader(m);

/**
 * Remplace les maillages statiques de `objects` par un maillage fusionné par matériau.
 * Les objets marqués userData.keep (animés) et les maillages instanciés sont laissés tels quels.
 * pause(k) est attendue de temps en temps, avec l'avancement de 0 à 1.
 * Renvoie { before, after } : nombre de maillages avant et après.
 */
async function mergeStatic(scene, objects, pause) {
  const buckets = new Map(),
    shadows = new Map(),
    merged = [],
    keys = new Map();
  // les matériaux ne changent pas pendant la fusion : une seule clé à calculer pour chacun
  const keyOf = (m) => keys.get(m) ?? keys.set(m, materialKey(m)).get(m);
  for (const [i, root] of objects.entries()) {
    await pause((i / objects.length) * 0.6);
    root.updateMatrixWorld(true);
    root.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || m.userData.keep) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(
        m.matrixWorld,
      );
      const groups =
        Array.isArray(m.material) && g.groups.length
          ? g.groups
          : [{ start: 0, count: g.getAttribute('position').count, materialIndex: 0 }];
      for (const gr of groups) {
        let mat = mats[gr.materialIndex];
        if (!mat) continue;
        const geo = slice(g, gr.start, gr.count);
        if (plainColor(mat)) {
          paint(geo, mat.color);
          mat = plainMaterial(mat);
        }
        const proxy = m.castShadow && plainDepth(mat),
          s = keyOf(mat);
        // les pièces sans ombre (ou qui en ont une dans le maillage d'ombre) partagent le même maillage
        const key = `${s}|${m.receiveShadow}|${m.castShadow && !proxy}|${m.renderOrder}`;
        if (!buckets.has(key))
          buckets.set(key, {
            mat,
            cast: m.castShadow && !proxy,
            receive: m.receiveShadow,
            order: m.renderOrder,
            pieces: [],
            n: 0,
          });
        const bk = buckets.get(key);
        bk.n += gr.count;
        bk.pieces.push(geo);
        if (proxy) {
          const side = mat.shadowSide ?? SHADOW_SIDE[mat.side];
          if (!shadows.has(side)) shadows.set(side, { side, pieces: [], n: 0 });
          const sh = shadows.get(side);
          sh.n += gr.count;
          const flat = new T.BufferGeometry(); // la profondeur n'a besoin que des positions
          flat.setAttribute('position', geo.getAttribute('position'));
          sh.pieces.push(flat);
        }
      }
      merged.push(m);
    });
  }
  // un par un, removeFromParent() relirait toute la scène pour chaque maillage
  const gone = new Set(merged);
  for (const p of new Set(merged.map((m) => m.parent))) p.children = p.children.filter((c) => !gone.has(c));
  for (const m of merged) m.parent = null;
  let built = 0;
  const step = () => pause(0.6 + (0.4 * built++) / (buckets.size + shadows.size));
  const add = (b, material) => {
    sameAttributes(b.pieces);
    const tiles = new Map();
    for (const p of b.pieces) {
      const k = tileOf(p);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(p);
    }
    let mesh;
    if (tiles.size > 1 && batchable(material)) {
      mesh = new T.BatchedMesh(tiles.size, b.n, 0, material);
      for (const list of tiles.values()) {
        const g = mergeGeometries(list),
          gid = mesh.addGeometry(g),
          i = mesh.addInstance(gid),
          s = mesh.getBoundingSphereAt(gid, new T.Sphere());
        TILED.push({ mesh, i, cx: s.center.x, cz: s.center.z, r: s.radius });
        g.dispose();
      }
    } else mesh = new T.Mesh(mergeGeometries(b.pieces), material);
    mesh.matrixAutoUpdate = false; // déjà en coordonnées du monde
    scene.add(mesh);
    return mesh;
  };
  for (const b of buckets.values()) {
    await step();
    const mesh = add(b, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.renderOrder = b.order;
    watchWalls(mesh);
  }
  for (const b of shadows.values()) {
    await step();
    const mesh = add(b, new T.MeshBasicMaterial({ shadowSide: b.side }));
    mesh.castShadow = true;
    mesh.layers.set(SHADOW_LAYER);
  }
  if (shadows.size) sun.shadow.camera.layers.enable(SHADOW_LAYER);
  return { before: merged.length, after: buckets.size, shadow: shadows.size, tiles: TILED.length };
}

/** Cache les tuiles au-delà de r (fin du brouillard) autour de (x, z) ; appelé quand la caméra a bougé. */
function cullTiles(x, z, r) {
  for (const t of TILED) t.mesh.setVisibleAt(t.i, Math.hypot(t.cx - x, t.cz - z) - t.r < r);
}

export { cullTiles, mergeStatic };
