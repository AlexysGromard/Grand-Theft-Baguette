// Pièces de décor répétées sur toute la carte : on n'envoie au GPU que celles à portée de la caméra.
import { cullTiles } from './staticMerge.js';

// Arbres, cheminées, paraboles : des milliers d'instances sur toute la carte, dessinées deux fois par image
// (vue et ombres). Au-delà du brouillard elles sont invisibles : on n'envoie au GPU que celles à portée,
// recalculées quand la caméra a assez bougé.
const NEAR_R = 3200, // fin du brouillard (2 900) plus une marge
  NEAR_STEP = 250,
  nearSets = [],
  watchers = [];
let nearX = Infinity,
  nearZ = Infinity;
/** Appelle fn(x, z) quand la caméra s'est déplacée d'au moins `step` (choix d'un niveau de détail). */
const whenMoved = (step, fn) => watchers.push({ step, fn, x: Infinity, z: Infinity });
/** r : distance où la pièce disparaît ; from : distance où elle apparaît (niveau de détail lointain). */
function nearOnly(mesh, r = NEAR_R, from = 0) {
  const n = mesh.count,
    all = mesh.instanceMatrix.array.slice(0, n * 16),
    col = mesh.instanceColor?.array.slice(0, n * 3);
  mesh.frustumCulled = false; // la sphère englobante couvrirait toute la ville
  nearSets.push({ mesh, all, col, n, r2: r * r, from2: from * from });
}
/** À chaque image, avec la position de la caméra. */
function cullStatic(x, z) {
  for (const w of watchers) {
    if (Math.hypot(x - w.x, z - w.z) < w.step) continue;
    w.x = x;
    w.z = z;
    w.fn(x, z);
  }
  if (Math.hypot(x - nearX, z - nearZ) < NEAR_STEP) return;
  nearX = x;
  nearZ = z;
  cullTiles(x, z, NEAR_R);
  for (const { mesh, all, col, n, r2, from2 } of nearSets) {
    const m = mesh.instanceMatrix,
      c = mesh.instanceColor;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const dx = all[i * 16 + 12] - x,
        dz = all[i * 16 + 14] - z,
        d2 = dx * dx + dz * dz;
      if (d2 > r2 || d2 < from2) continue;
      m.array.set(all.subarray(i * 16, i * 16 + 16), k * 16);
      if (c) c.array.set(col.subarray(i * 3, i * 3 + 3), k * 3);
      k++;
    }
    mesh.count = k;
    m.clearUpdateRanges();
    m.addUpdateRange(0, k * 16);
    m.needsUpdate = true;
    if (c) {
      c.clearUpdateRanges();
      c.addUpdateRange(0, k * 3);
      c.needsUpdate = true;
    }
  }
}

export { NEAR_R, NEAR_STEP, cullStatic, nearOnly, whenMoved };
