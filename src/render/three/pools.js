// Réserves d'instances partagées par tout ce qui bouge : chaque objet est une liste de pièces (forme, couleur,
// transformation locale) calculée une fois ; à chaque image on les place dans les réserves (un appel GPU par
// réserve, pas par pièce).
import * as T from 'three';
import { ctex } from './engine.js';
import { glowing, lit } from './materials.js';
import { InstancePool, UNIT_BOX, UNIT_CYL, UNIT_SPHERE } from './instancing.js';

const mStripe = lit({
  map: ctex(
    16,
    16,
    (g) => {
      g.fillStyle = '#f5f5f5';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#1d3f8f';
      for (let y = 0; y < 16; y += 5) g.fillRect(0, y, 16, 2);
    },
    true,
  ),
});
const POOL = {
  box: new InstancePool(UNIT_BOX, lit(), 8192),
  stripe: new InstancePool(UNIT_BOX, mStripe, 512), // marinières
  cyl: new InstancePool(UNIT_CYL, lit(), 2048),
  sphere: new InstancePool(UNIT_SPHERE, lit(), 1024),
  light: new InstancePool(UNIT_BOX, glowing('#fff', 3), 1024, { shadow: false }), // phares, feux, gyrophares
  neon: new InstancePool(
    UNIT_BOX,
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false }),
    64,
    { shadow: false },
  ),
  shield: new InstancePool(UNIT_BOX, lit({ transparent: true, opacity: 0.55 }), 64, {
    shadow: false,
  }),
};
const _p = new T.Vector3(),
  _s = new T.Vector3(),
  _q = new T.Quaternion(),
  _e = new T.Euler();
/** Transformation locale d'une pièce : position, taille, rotations éventuelles autour de x et z. */
function local(x, y, z, sx, sy, sz, rx = 0, rz = 0, out = new T.Matrix4()) {
  _q.setFromEuler(_e.set(rx, 0, rz));
  return out.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

export { POOL, local };
