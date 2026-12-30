// Campagne dans la ville : la colonne de lumière sur la destination de l'étape, et le halo au sol des
// personnages qui ont une mission (eux sont des passants de la simulation, voir systems/missions.js).
// Colonne et halos : un seul pool, donc un seul appel de dessin.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { S, player, pp } from '../../core/state.js';
import { PI, hyp } from '../../core/utils.js';
import { missionMarkers } from '../../missions/progress.js';
import { missionTarget } from '../../ui/story.js';
import { InstancePool } from './instancing.js';

/** Anneau au sol et colonne de hauteur 1 ; la couleur et l'opacité baissent vers le haut. */
function beamGeometry() {
  const ring = new T.RingGeometry(8, 12, 32).rotateX(-PI / 2),
    column = new T.CylinderGeometry(7, 9, 1, 24, 8, true).translate(0, 0.5, 0);
  const paint = (g, alpha) => {
    const pos = g.attributes.position,
      c = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) c.set([1, 1, 1, alpha(pos.getY(i))], i * 4);
    g.setAttribute('color', new T.BufferAttribute(c, 4));
  };
  paint(ring, () => 0.85);
  paint(column, (y) => 0.38 * (1 - y) ** 1.5 + 0.07);
  return mergeGeometries([ring, column]);
}
const beams = new InstancePool(
  beamGeometry(),
  new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    fog: false, // la destination se voit de loin, par-dessus la brume
  }),
  12,
  { shadow: false },
);
// au-delà de 1 : un peu de lueur
const GOLD = new T.Color(2.6, 1.5, 0.08),
  GREY = new T.Color(0.55, 0.57, 0.6);
const _m = new T.Matrix4();
function beam(x, y, radius, height, col) {
  beams.push(_m.makeScale(radius, height, radius).setPosition(x, 0.9, y), col);
}

/** La colonne monte avec l'éloignement : de près, elle ne voile ni le personnage, ni la porte, ni la cible. */
const columnHeight = (d, max) => Math.min(max, Math.max(10, (d - 150) * 0.6));

/** À chaque image (entities3d.js). */
function drawStory3d() {
  beams.begin();
  const pulse = 1 + 0.12 * Math.sin(S.time * 0.1),
    P = pp();
  for (const f of missionMarkers(player)) {
    const d = hyp(P.x - f.x, P.y - f.y);
    if (f.locked) beam(f.x, f.y, 1.3, 1, GREY);
    else beam(f.x, f.y, 1.3 * pulse, columnHeight(d, 120), GOLD);
  }
  const t = missionTarget();
  if (t && !S.over) {
    const d = hyp(t.x - P.x, t.y - P.y);
    beam(t.x, t.y, 1.5 * pulse, Math.min(1100, Math.max(12, (d - 120) * 4)), GOLD);
  }
  beams.end();
}

export { drawStory3d };
