// Acteurs de mission à l'écran : protégés assis dans les véhicules et objets (caisses, palettes, groupe froid,
// mallette, mortier, caisse enregistreuse). Les objets passent par les réserves communes : aucun appel de dessin en
// plus. Les personnages debout sont dessinés comme les autres passants.
import * as T from 'three';
import { S } from '../../core/state.js';
import { PI, hyp } from '../../core/utils.js';
import { remotes } from '../../net/client.js';
import { groundY } from '../../world/quais.js';
import { floorUnder } from '../../systems/ballistics.js';
import { seatOf } from './bikes3d.js';
import { entryDoor } from './cars3d.js';
import { color } from './instancing.js';
import { drawRider } from './people3d.js';
import { POOL, local } from './pools.js';

const _base = new T.Matrix4(),
  _world = new T.Matrix4(),
  _shift = new T.Matrix4(),
  _q = new T.Quaternion(),
  _up = new T.Vector3(0, 1, 0),
  _one = new T.Vector3(1, 1, 1),
  _p = new T.Vector3();

/** La voiture affichée d'un passager : la sienne par identifiant, sinon celle d'un autre joueur, tout près. */
function carOf(p) {
  if (p.actor?.car) return p.actor.car;
  const c = S.cars.find((c) => c.id === p.carId);
  if (c) return c;
  for (const r of remotes.values())
    if (r.car && r.view?.car && hyp(r.car.x - p.x, r.car.y - p.y) < 90) return r.car;
  return null;
}
/** Où s'assoit le passager de la place `i`, dans le repère du véhicule, ou null s'il n'a pas de place visible. */
function seatIn(c, i) {
  if (c.m.scooter) {
    const s = seatOf(c.m),
      [x, y] = s.seat;
    return { seat: [x - 7, y + 0.8], bars: [x - 0.5, y + 10, 2.4], pegs: [x - 4, s.pegs[1] + 0.6, s.pegs[2] + 0.4], lean: 0.2, z: 0 }; // prettier-ignore
  }
  const door = entryDoor(c);
  if (door.kind === 'none' || door.sill > 20) return null;
  const [x, y, z] = door.seat,
    back = i > 0 ? 9 : 0;
  // à droite du conducteur, puis derrière lui et derrière le passager
  return {
    seat: [x - 0.5 - back, y - 2.8],
    bars: [x + 2.5 - back, y + 0.6, 1.3],
    pegs: [x + 8 - back, door.sill, 1.6],
    lean: -0.3,
    z: i === 1 ? z : -z,
  };
}
function drawPassenger(p) {
  const c = carOf(p);
  if (!c || c.wreck) return;
  const seat = seatIn(c, p.seat || 0);
  if (!seat) return;
  _base.compose(_p.set(c.x, groundY(c.x, c.y, c.low), c.y), _q.setFromAxisAngle(_up, -c.a), _one);
  drawRider(p, _base.multiply(_shift.makeTranslation(0, 0, seat.z)), p, seat);
}

/* ---------- objets ---------- */

const box = (col, x, y, z, sx, sy, sz) => ({ pool: 'box', col: color(col), m: local(x, y, z, sx, sy, sz) }),
  cyl = (col, x, y, z, r, h, rx = 0, rz = 0) => ({
    pool: 'cyl',
    col: color(col),
    m: local(x, y, z, r, h, r, rx, rz),
  });
const WOOD = '#a8763e',
  DARK = '#6e4a24',
  STEEL = '#aab2bb';
/** Pièces de chaque objet, dans son repère (x vers l'avant, y vers le haut). */
const MODELS = {
  crate: [
    box(WOOD, 0, 9, 0, 18, 18, 18),
    box(DARK, 0, 3, 0, 18.6, 2.2, 18.6),
    box(DARK, 0, 15, 0, 18.6, 2.2, 18.6),
    box(DARK, 0, 18.2, 0, 3, 0.6, 18.4),
  ],
  palette: [
    box(DARK, 0, 1.5, -10, 28, 3, 4),
    box(DARK, 0, 1.5, 10, 28, 3, 4),
    box(WOOD, 0, 3.5, 0, 28, 1.2, 24),
    box('#c9a46a', -6, 9, -4, 13, 10, 14),
    box('#d8b77d', 7, 8, 3, 12, 8, 15),
    box('#e2c48d', -2, 16, 0, 16, 4, 16),
    box('#1d6fb8', -6, 9, -4, 13.3, 2, 14.3),
  ],
  coldunit: [
    box('#e8ecef', 0, 17, 0, 24, 34, 18),
    box(STEEL, 0, 34.5, 0, 25, 1.4, 19),
    box('#2b3138', 12.2, 12, 0, 0.6, 16, 14),
    cyl('#3a424c', 12.3, 25, 0, 5, 1, 0, PI / 2),
    box('#2ee86b', 12.4, 31, -5, 0.6, 1.6, 1.6),
    box('#1d6fb8', 0, 26, 9.3, 14, 7, 0.4),
  ],
  briefcase: [
    box('#3b2416', 0, 4, 0, 12, 8, 3.4),
    box('#c9a227', 0, 7, 1.9, 2, 1.4, 0.4),
    box('#1c1a19', 0, 9, 0, 5, 1.2, 1),
  ],
  mortar: [
    box('#2e3238', 0, 1, 0, 14, 2, 14),
    cyl('#4b5320', 1.5, 10, 0, 3.6, 18, 0, -0.18),
    cyl('#1c1a19', 3.3, 19.4, 0, 4, 1.6, 0, -0.18),
    box('#c8102e', 0, 2.4, 6, 10, 1, 2),
    box('#f2f2f2', 0, 2.4, 0, 10, 1, 2),
    box('#1d3f8f', 0, 2.4, -6, 10, 1, 2),
  ],
  cashbox: [
    box('#2f6b46', 0, 3, 0, 13, 6, 10),
    box('#245238', 0, 6.6, 0, 13.4, 1.4, 10.4),
    box(STEEL, 0, 8, 0, 5, 1, 1.4),
    box('#c9a227', 6.7, 4, 0, 0.5, 2, 2),
  ],
};
/** Débris d'un objet détruit : quelques planches et morceaux à plat. */
const RUBBLE = [
  box(DARK, -6, 0.8, 3, 14, 1.4, 3),
  box(WOOD, 4, 0.8, -5, 3, 1.2, 13),
  box('#5d6066', 6, 1.6, 4, 7, 3, 6),
  box('#2b2f38', -3, 1.2, -3, 8, 2, 7),
];
/** À chaque image, entre l'ouverture et la fermeture des réserves. */
function drawMissionProps(look) {
  for (const o of S.missionProps) {
    if (Math.abs(o.x - look.x) > 1100 || Math.abs(o.y - look.z) > 1100) continue;
    _q.setFromAxisAngle(_up, -o.a);
    _base.compose(_p.set(o.x, floorUnder(o.x, o.y, 0), o.y), _q, _one);
    for (const part of o.broken ? RUBBLE : MODELS[o.kind])
      POOL[part.pool].push(_world.multiplyMatrices(_base, part.m), part.col);
  }
}

export { drawMissionProps, drawPassenger };
