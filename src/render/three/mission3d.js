// Campagne dans la ville : la colonne de lumière sur la destination de l'étape, et les personnages qui ont une
// mission, avec un halo au sol. Colonne et halos : un seul pool, donc un seul appel de dessin.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { S, player, pp } from '../../core/state.js';
import { PI, angDiff, hyp } from '../../core/utils.js';
import { missionTarget, storyFolk, storyOf } from '../../ui/story.js';
import { camLook } from './engine.js';
import { InstancePool } from './instancing.js';
import { drawPed } from './people3d.js';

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

// un « passant » par personnage, gardé d'une image à l'autre pour son animation
const actors = new Map();
/** La colonne monte avec l'éloignement : de près, elle ne voile ni le personnage, ni la porte, ni la cible. */
const columnHeight = (d, max) => Math.min(max, Math.max(10, (d - 150) * 0.6));
function drawFolk(f, pulse) {
  const s = storyOf(f.story),
    locked = !!f.locked,
    P = pp(),
    d = hyp(P.x - f.x, P.y - f.y);
  beam(f.x, f.y, 1.3 * (locked ? 1 : pulse), locked ? 1 : columnHeight(d, 120), locked ? GREY : GOLD);
  if (!s?.look || Math.abs(f.x - camLook.x) >= 1100 || Math.abs(f.y - camLook.z) >= 1100) return;
  let o = actors.get(f.story);
  if (!o) actors.set(f.story, (o = { x: f.x, y: f.y, a: PI / 2, moving: false }));
  o.x = f.x;
  o.y = f.y;
  // il se tourne vers toi quand tu approches
  if (d < 220) o.a += angDiff(o.a, Math.atan2(P.y - o.y, P.x - o.x)) * 0.08;
  drawPed(o, s.look, false, false, { key: s.look });
}

/** À chaque image, entre beginPeople et endPeople (entities3d.js). */
function drawStory3d() {
  beams.begin();
  const pulse = 1 + 0.12 * Math.sin(S.time * 0.1);
  for (const f of storyFolk()) drawFolk(f, pulse);
  const t = missionTarget();
  if (t && !S.over) {
    const d = hyp(t.x - player.x, t.y - player.y);
    beam(t.x, t.y, 1.5 * pulse, Math.min(1100, Math.max(12, (d - 120) * 4)), GOLD);
  }
  beams.end();
}

export { drawStory3d };
