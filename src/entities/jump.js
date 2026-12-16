// Saut à pied : hauteur des pieds, gravité, et ce sur quoi on retombe (sol, muret, capot ou toit d'une voiture).
// La ville reste plane : on ne calcule la hauteur que pour les joueurs à pied, en plus de leur position (x, y).
// pl.z : hauteur des pieds au-dessus du sol (0 : on le touche) ; pl.feet : leur altitude, seulement quand on ne
// touche pas le sol (collideCircle s'en sert pour laisser passer au-dessus des obstacles bas).
import { sfxFor } from '../core/sfx.js';
import { S } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { boatUnder, deckY } from '../systems/boats.js';
import { standOn } from '../world/city.js';
import { groundY } from '../world/quais.js';
import { RIVER, bridgeAt } from '../world/seine.js';
import { carHeight } from './carLooks.js';

// en unités par image ; un saut monte de 20 (~1,4 m) : un parapet ou un capot, pas le toit d'un fourgon
const APEX = 20,
  G_UP = 0.166,
  G_DOWN = 0.25, // on retombe plus vite qu'on ne monte : le saut paraît moins flottant
  V0 = Math.sqrt(2 * G_UP * APEX),
  CUT = 0.45, // touche relâchée en montant : petit saut
  BUFFER = 7, // appui un peu avant de toucher le sol, ou juste après l'avoir quitté : on saute quand même
  COYOTE = 6,
  V_MAX = 9,
  STEP = 4, // on descend un trottoir ou une pente sans quitter le sol
  CARRY = 1.3; // au-delà (~20 km/h), on ne tient plus debout sur une voiture qui roule
// chute sans mal (~3,5 m), puis les dégâts par unité de hauteur
const SAFE_FALL = 50,
  FALL_DMG = 0.6;

/**
 * Altitude du sol sous un personnage : rue, quai bas, rampe, ou pont du bateau où il est monté. Seul le navigateur
 * du joueur connaît son bateau : pour les autres, c'est celui qui flotte sous ses pieds.
 */
function groundUnder(o) {
  const b =
    o.boat || (!o.low && o.y > RIVER.y0 && o.y < RIVER.y1 && !bridgeAt(o.x, o.y) && boatUnder(o.x, o.y));
  return b ? deckY(b) : groundY(o.x, o.y, o.low);
}
/** Altitude des pieds d'un joueur ou d'un passant. */
const feetOf = (o) => groundUnder(o) + (o.z || 0);

/** Position de (x, y) dans le repère de la voiture : le long et en travers. */
function inCar(c, x, y) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    dx = x - c.x,
    dy = y - c.y;
  return [dx * fx + dy * fy, dy * fx - dx * fy];
}
/** Altitude du dessus de la voiture `c` à la verticale de (x, y), ou au bord le plus proche. */
const carTopAt = (c, x, y) => groundY(c.x, c.y, c.low) + carHeight(c, inCar(c, x, y)[0]);
/** Les pieds du joueur passent-ils au-dessus de la voiture, là où il la touche ? */
const overCar = (pl, c) => pl.z > 0 && feetOf(pl) >= carTopAt(c, pl.x, pl.y) - STEP;

/**
 * Ce qui porte le joueur : { y, car }, l'altitude la plus haute où ses pieds (à `feet`) peuvent se poser, et la
 * voiture si c'en est une. pad : marge autour de la carrosserie.
 */
function supportOf(pl, feet, cars, pad = 2) {
  const y = groundUnder(pl);
  if (pl.boat) return { y, car: null };
  let best = { y: Math.max(y, standOn(pl.x, pl.y, !!pl.low, feet)), car: null };
  for (const c of cars) {
    if (!c.low !== !pl.low || c.m.moto || c.m.scooter) continue;
    if (Math.abs(c.x - pl.x) > c.m.l || Math.abs(c.y - pl.y) > c.m.l) continue;
    const [u, v] = inCar(c, pl.x, pl.y);
    if (Math.abs(u) > c.m.l / 2 + pad || Math.abs(v) > c.m.w / 2 + pad) continue;
    const top = carTopAt(c, pl.x, pl.y);
    if (top > best.y && feet >= top - STEP) best = { y: top, car: c };
  }
  return best;
}

/** Les pieds reposent au sol : plus de vitesse verticale ni de chute en cours (téléportation, voiture...). */
function ground(pl) {
  pl.z = pl.vz = pl.offT = 0;
  pl.air = pl.rising = false;
  pl.feet = undefined;
  pl.peak = undefined;
  pl.onCar = null;
}

/** Avant le déplacement : impulsion du saut, et voiture qui emporte le joueur debout dessus. */
function startStep(pl, dt) {
  // déplacé d'un coup (porte, métro, réapparition) : ce saut-là est fini
  if (pl.stepX !== undefined && hyp(pl.x - pl.stepX, pl.y - pl.stepY) > 60) ground(pl);
  const j = !!pl.cmd.jump,
    c = pl.onCar;
  pl.jumpT = j && !pl.jumpHeld ? BUFFER : Math.max(0, (pl.jumpT || 0) - dt);
  pl.jumpHeld = j;
  if (c && !pl.air && hyp(c.vx, c.vy) < CARRY) {
    pl.x += c.vx * dt;
    pl.y += c.vy * dt;
  }
  if (pl.jumpT > 0 && (pl.offT || 0) < COYOTE && !pl.rising) {
    pl.vz = V0;
    pl.air = pl.rising = true;
    pl.jumpT = 0;
    pl.offT = COYOTE;
    sfxFor(pl, 'noise', 0.07, 0.1, 900);
  }
  const feet = feetOf(pl);
  if (pl.air) {
    if (pl.rising && !j && pl.vz > V0 * CUT) pl.vz = V0 * CUT;
    pl.vz = Math.max(-V_MAX, pl.vz - (pl.vz > 0 ? G_UP : G_DOWN) * dt);
    pl.feet = feet + pl.vz * dt;
  } else pl.feet = pl.z > 0 ? feet : undefined;
  return feet;
}
/** Après le déplacement et les collisions : on retombe sur ses pieds, ou on continue de voler. */
function endStep(pl, dt, from, cars) {
  pl.stepX = pl.x;
  pl.stepY = pl.y;
  const at = pl.feet ?? from,
    on = supportOf(pl, at, cars),
    g = groundUnder(pl);
  const landed = pl.air ? pl.vz <= 0 && at <= on.y : at - on.y <= STEP;
  if (landed) {
    if (pl.air && pl.vz < -1.5) sfxFor(pl, 'noise', 0.06, 0.14, 260);
    pl.air = pl.rising = false;
    pl.vz = 0;
    pl.offT = 0;
    pl.z = on.y - g;
    pl.onCar = on.car;
    pl.feet = pl.z > 0 ? on.y : undefined;
    return;
  }
  if (!pl.air) pl.air = true; // le sol se dérobe : on tombe
  pl.onCar = null;
  pl.offT = (pl.offT || 0) + dt;
  if (pl.vz <= 0) pl.rising = false;
  pl.z = Math.max(0, at - g);
  pl.feet = at;
}

/**
 * Hauteur de chute à l'atterrissage, sinon 0. Déduite de l'altitude, donc valable aussi sur le serveur, qui ne
 * reçoit que la position de chaque joueur. cars : voitures sur lesquelles on peut retomber.
 */
function fallOf(pl, cars) {
  const feet = feetOf(pl),
    up = feet - supportOf(pl, feet, cars).y > STEP;
  if (up) {
    pl.peak = Math.max(pl.peak ?? feet, feet);
    return 0;
  }
  const h = pl.peak === undefined ? 0 : pl.peak - feet;
  pl.peak = undefined;
  return h;
}

// le plus haut et le plus longtemps qu'un saut puisse mener, avec de la marge (latence, voiture qui bouge)
const MAX_RISE = APEX + 10,
  MAX_AIR = 110,
  CAR_LAG = 16;
/**
 * Sur le serveur : le joueur peut-il avoir les pieds à `feet`, après `frames` images ? Faux s'il monte plus haut
 * qu'un saut depuis son dernier appui, ou s'il ne redescend jamais. Retient ce dernier appui dans pl.foot.
 */
function canReach(pl, at, frames) {
  const feet = feetOf(at),
    on = supportOf(at, feet, S.cars, CAR_LAG).y;
  if (feet - on <= STEP) {
    pl.foot = { x: at.x, y: at.y, z: at.z, low: at.low, feet, t: 0 };
    return true;
  }
  const f = (pl.foot ??= { x: pl.x, y: pl.y, z: 0, low: !!pl.low, feet: groundUnder(pl), t: 0 });
  f.t += frames;
  return feet <= f.feet + MAX_RISE && f.t <= MAX_AIR;
}

const fallDamage = (h) => Math.max(0, h - SAFE_FALL) * FALL_DMG;

export {
  APEX,
  canReach,
  carTopAt,
  endStep,
  fallDamage,
  fallOf,
  feetOf,
  ground,
  groundUnder,
  inCar,
  overCar,
  startStep,
  supportOf,
};
