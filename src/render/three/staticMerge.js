// Fusion de la ville statique : tous les morceaux qui partagent un matériau deviennent un seul maillage,
// donc un seul appel GPU (au lieu d'un par morceau, voire un par face pour les boîtes multi-matériaux).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

/**
 * Remplace les maillages statiques de `objects` par un maillage fusionné par matériau.
 * Les objets marqués userData.keep (animés) et les maillages instanciés sont laissés tels quels.
 * Renvoie { before, after } : nombre de maillages avant et après.
 */
function mergeStatic(scene, objects) {
  const buckets = new Map(),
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
        const key = `${mat.uuid}|${m.castShadow}|${m.receiveShadow}`;
        if (!buckets.has(key))
          buckets.set(key, { mat, cast: m.castShadow, receive: m.receiveShadow, geos: [], n: 0, marks: [] });
        const bk = buckets.get(key);
        if (id !== undefined) bk.marks.push([id, bk.n, gr.count]);
        bk.n += gr.count;
        bk.geos.push(slice(g, gr.start, gr.count));
      }
      merged.push(m);
    });
  }
  for (const m of merged) m.removeFromParent();
  for (const b of buckets.values()) {
    const mesh = new T.Mesh(mergeGeometries(b.geos), b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false; // déjà en coordonnées du monde
    const pos = mesh.geometry.getAttribute('position');
    for (const [id, start, count] of b.marks) {
      if (!PIECES.has(id)) PIECES.set(id, []);
      PIECES.get(id).push({ pos, start, count });
    }
    scene.add(mesh);
  }
  return { before: merged.length, after: buckets.size };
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
