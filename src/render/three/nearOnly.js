// Pièces de décor répétées sur toute la carte : on n'envoie au GPU que celles à portée de la caméra.
import { cullTiles } from './staticMerge.js';

// Arbres, cheminées, paraboles : des milliers d'instances sur toute la carte, dessinées deux fois par image
// (vue et ombres). Au-delà du brouillard elles sont invisibles : on n'envoie au GPU que celles à portée,
// recalculées quand la caméra a assez bougé.
const NEAR_R = 3200, // fin du brouillard (2 900) plus une marge
  NEAR_STEP = 250,
  nearSets = [];
let nearX = Infinity,
  nearZ = Infinity;
function nearOnly(mesh, r = NEAR_R) {
  const n = mesh.count,
    all = mesh.instanceMatrix.array.slice(0, n * 16),
    col = mesh.instanceColor?.array.slice(0, n * 3);
  mesh.frustumCulled = false; // la sphère englobante couvrirait toute la ville
  nearSets.push({ mesh, all, col, n, r2: r * r });
}
/** À chaque image, avec la position de la caméra. */
function cullStatic(x, z) {
  if (Math.hypot(x - nearX, z - nearZ) < NEAR_STEP) return;
  nearX = x;
  nearZ = z;
  cullTiles(x, z, NEAR_R);
  for (const { mesh, all, col, n, r2 } of nearSets) {
    const m = mesh.instanceMatrix,
      c = mesh.instanceColor;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const dx = all[i * 16 + 12] - x,
        dz = all[i * 16 + 14] - z;
      if (dx * dx + dz * dz > r2) continue;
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

export { cullStatic, nearOnly };
