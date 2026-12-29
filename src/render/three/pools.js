// Réserves d'instances partagées par les armes, les projectiles et les petits objets : chaque objet est une liste de pièces (forme, couleur,
// transformation locale) calculée une fois ; à chaque image on les place dans les réserves (un appel GPU par
// réserve, pas par pièce).
import * as T from 'three';
import { glowing, lit } from './materials.js';
import { InstancePool, UNIT_BOX, UNIT_CYL, UNIT_SPHERE } from './instancing.js';

const POOL = {
  box: new InstancePool(UNIT_BOX, lit(), 8192),
  cyl: new InstancePool(UNIT_CYL, lit(), 2048),
  sphere: new InstancePool(UNIT_SPHERE, lit(), 1024),
  light: new InstancePool(UNIT_BOX, glowing('#fff', 3), 256, { shadow: false }), // flammes et traçantes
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
