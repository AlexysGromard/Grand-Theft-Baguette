// Fusion de la ville statique : tous les morceaux qui partagent un matériau deviennent un seul maillage,
// donc un seul appel GPU (au lieu d'un par morceau, voire un par face pour les boîtes multi-matériaux).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sun } from './engine.js';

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
        const piece = slice(g, gr.start, gr.count);
        const proxy = m.castShadow && plainDepth(mat),
          s = sig(mat);
        // les pièces sans ombre (ou qui en ont une dans le maillage d'ombre) partagent le même maillage
        const key = `${s}|${m.receiveShadow}|${m.castShadow && !proxy}`;
        if (!buckets.has(key))
          buckets.set(key, {
            mat,
            cast: m.castShadow && !proxy,
            receive: m.receiveShadow,
            geos: [],
            n: 0,
            marks: [],
          });
        const bk = buckets.get(key);
        if (id !== undefined) bk.marks.push([id, bk.n, gr.count]);
        bk.n += gr.count;
        bk.geos.push(piece);
        if (proxy) {
          const side = mat.shadowSide ?? SHADOW_SIDE[mat.side];
          if (!shadows.has(side)) shadows.set(side, { geos: [], n: 0, marks: [] });
          const sh = shadows.get(side);
          if (id !== undefined) sh.marks.push([id, sh.n, gr.count]);
          sh.n += gr.count;
          sh.geos.push(piece);
        }
      }
      merged.push(m);
    });
  }
  for (const m of merged) m.removeFromParent();
  const add = (b, material) => {
    const mesh = new T.Mesh(mergeGeometries(b.geos), material);
    mesh.matrixAutoUpdate = false; // déjà en coordonnées du monde
    const pos = mesh.geometry.getAttribute('position');
    for (const [id, start, count] of b.marks) {
      if (!PIECES.has(id)) PIECES.set(id, []);
      PIECES.get(id).push({ pos, start, count });
    }
    scene.add(mesh);
    return mesh;
  };
  for (const b of buckets.values()) {
    const mesh = add(b, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
  }
  for (const [side, b] of shadows) {
    const mesh = add(b, new T.MeshBasicMaterial({ shadowSide: side }));
    mesh.castShadow = true;
    mesh.layers.set(SHADOW_LAYER);
  }
  if (shadows.size) sun.shadow.camera.layers.enable(SHADOW_LAYER);
  return { before: merged.length, after: buckets.size, shadow: shadows.size };
}

/** Efface un objet fusionné (mobilier renversé) : ses sommets sont écrasés sur un point sous le sol. */
function hideStatic(id) {
  for (const { pos, start, count } of PIECES.get(id) || []) {
    for (let i = start; i < start + count; i++) pos.setXYZ(i, pos.getX(start), -50, pos.getZ(start));
    pos.addUpdateRange(start * 3, count * 3);
    pos.needsUpdate = true;
  }
}

export { hideStatic, mergeStatic };
