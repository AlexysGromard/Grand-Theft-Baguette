// Fusion de la ville statique : tous les morceaux qui partagent un matériau deviennent un seul maillage,
// donc un seul appel GPU (au lieu d'un par morceau, voire un par face pour les boîtes multi-matériaux).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sun } from './engine.js';
import { SEG } from '../../world/layout.js';

const ATTRS = ['position', 'normal', 'uv'];
// sommets de chaque objet cassable (userData.breakId) dans les maillages fusionnés
const PIECES = new Map();

/** Extrait les sommets [start, start+count) d'une géométrie non indexée, avec seulement position/normal/uv. */
function slice(geo, start, count) {
  const out = new T.BufferGeometry();
  for (const name of ATTRS) {
    const a = geo.getAttribute(name);
    const size = name === 'uv' ? 2 : 3;
    const arr = a
      ? a.array.slice(start * a.itemSize, (start + count) * a.itemSize)
      : new Float32Array(count * size);
    out.setAttribute(name, new T.BufferAttribute(arr, size));
  }
  return out;
}

// Matériaux identiques créés séparément (même couleur, même texture...) : un seul maillage pour tous.
const SIG = [
  'type',
  'side',
  'shadowSide',
  'transparent',
  'opacity',
  'alphaTest',
  'alphaToCoverage',
  'depthWrite',
  'depthTest',
  'colorWrite',
  'blending',
  'vertexColors',
  'fog',
  'toneMapped',
  'flatShading',
  'wireframe',
  'polygonOffset',
  'polygonOffsetFactor',
  'polygonOffsetUnits',
  'emissiveIntensity',
];
function sig(m) {
  // un shader modifié autrement que par la vue au travers : on ne prend pas de risque
  const custom = m.onBeforeCompile !== T.Material.prototype.onBeforeCompile && !m.userData.seeThrough;
  return custom
    ? m.uuid
    : [
        ...SIG.map((k) => m[k]),
        m.color?.getHex(),
        m.emissive?.getHex(),
        m.map?.uuid,
        m.alphaMap?.uuid,
        m.emissiveMap?.uuid,
        !!m.userData.seeThrough,
      ].join('|');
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
  BATCHABLE = new Set([
    'MeshLambertMaterial',
    'MeshBasicMaterial',
    'MeshPhongMaterial',
    'MeshStandardMaterial',
  ]),
  TILED = []; // { mesh, cx, cz, r } par tuile
const tileOf = (g) => {
  const p = g.getAttribute('position');
  return `${Math.floor(p.getX(0) / TILE)},${Math.floor(p.getZ(0) / TILE)}`;
};
const batchable = (m) =>
  BATCHABLE.has(m.type) &&
  (m.onBeforeCompile === T.Material.prototype.onBeforeCompile || m.userData.seeThrough);

/**
 * Remplace les maillages statiques de `objects` par un maillage fusionné par matériau.
 * Les objets marqués userData.keep (animés) et les maillages instanciés sont laissés tels quels.
 * Renvoie { before, after } : nombre de maillages avant et après.
 */
function mergeStatic(scene, objects) {
  const buckets = new Map(),
    shadows = new Map(),
    merged = [];
  for (const root of objects) {
    root.updateMatrixWorld(true);
    root.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || m.userData.keep) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(
        m.matrixWorld,
      );
      let id;
      for (let o = m; o && id === undefined; o = o.parent) id = o.userData.breakId;
      const groups =
        Array.isArray(m.material) && g.groups.length
          ? g.groups
          : [{ start: 0, count: g.getAttribute('position').count, materialIndex: 0 }];
      for (const gr of groups) {
        const mat = mats[gr.materialIndex];
        if (!mat) continue;
        const piece = { geo: slice(g, gr.start, gr.count), id, count: gr.count };
        const proxy = m.castShadow && plainDepth(mat),
          s = sig(mat);
        // les pièces sans ombre (ou qui en ont une dans le maillage d'ombre) partagent le même maillage
        const key = `${s}|${m.receiveShadow}|${m.castShadow && !proxy}`;
        if (!buckets.has(key))
          buckets.set(key, { mat, cast: m.castShadow && !proxy, receive: m.receiveShadow, pieces: [], n: 0 });
        const bk = buckets.get(key);
        bk.n += gr.count;
        bk.pieces.push(piece);
        if (proxy) {
          const side = mat.shadowSide ?? SHADOW_SIDE[mat.side];
          if (!shadows.has(side)) shadows.set(side, { side, pieces: [], n: 0 });
          const sh = shadows.get(side);
          sh.n += gr.count;
          sh.pieces.push(piece);
        }
      }
      merged.push(m);
    });
  }
  for (const m of merged) m.removeFromParent();
  const mark = (pos, list, start) => {
    for (const p of list) {
      if (p.id !== undefined) {
        if (!PIECES.has(p.id)) PIECES.set(p.id, []);
        PIECES.get(p.id).push({ pos, start, count: p.count });
      }
      start += p.count;
    }
  };
  const add = (b, material) => {
    const tiles = new Map();
    for (const p of b.pieces) {
      const k = tileOf(p.geo);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(p);
    }
    let mesh;
    if (tiles.size > 1 && batchable(material)) {
      mesh = new T.BatchedMesh(tiles.size, b.n, 0, material);
      const ranges = [];
      for (const list of tiles.values()) {
        const g = mergeGeometries(list.map((p) => p.geo)),
          gid = mesh.addGeometry(g),
          i = mesh.addInstance(gid),
          s = mesh.getBoundingSphereAt(gid, new T.Sphere());
        ranges.push([list, mesh.getGeometryRangeAt(gid).vertexStart]);
        TILED.push({ mesh, i, cx: s.center.x, cz: s.center.z, r: s.radius });
        g.dispose();
      }
      const pos = mesh.geometry.getAttribute('position');
      for (const [list, start] of ranges) mark(pos, list, start);
    } else {
      mesh = new T.Mesh(mergeGeometries(b.pieces.map((p) => p.geo)), material);
      mark(mesh.geometry.getAttribute('position'), b.pieces, 0);
    }
    mesh.matrixAutoUpdate = false; // déjà en coordonnées du monde
    scene.add(mesh);
    return mesh;
  };
  for (const b of buckets.values()) {
    const mesh = add(b, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
  }
  for (const b of shadows.values()) {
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

// Effacer un objet du décor fusionné : ses sommets sont repliés sous le sol. On garde leur position
// d'origine pour pouvoir le remettre (mobilier réparé, voir systems/repair.js).
function hideStatic(id) {
  for (const piece of PIECES.get(id) || []) {
    const { pos, start, count } = piece;
    piece.orig ??= pos.array.slice(start * 3, (start + count) * 3);
    for (let i = start; i < start + count; i++) pos.setXYZ(i, pos.getX(start), -50, pos.getZ(start));
    pos.addUpdateRange(start * 3, count * 3);
    pos.needsUpdate = true;
  }
}

function showStatic(id) {
  for (const { pos, start, count, orig } of PIECES.get(id) || []) {
    if (!orig) continue;
    pos.array.set(orig, start * 3);
    pos.addUpdateRange(start * 3, count * 3);
    pos.needsUpdate = true;
  }
}

export { cullTiles, hideStatic, mergeStatic, showStatic };
