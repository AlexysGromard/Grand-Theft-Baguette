// Trajectoires en hauteur (pur) : ce qu'une balle, une roquette ou une grenade rencontre à l'altitude z (0 : la rue).
// Partagé par la simulation, par l'affichage des tirs reçus en ligne et par le viseur : tous trois doivent voir
// la même chose.
import { S } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { carHeight } from '../entities/carLooks.js';
import { inCar } from '../entities/jump.js';
import { wallAt } from '../world/city.js';
import { offMap } from '../world/interiors.js';
import { WORLD } from '../world/layout.js';
import { WATER_Y, groundY, levelAt } from '../world/quais.js';
import { RIVER, bridgeAt } from '../world/seine.js';

const MUZZLE = 13; // hauteur du canon au-dessus des pieds
const TALL = 24, // un personnage debout
  CROUCHED = 16,
  BODY_R = 10;

/**
 * Altitude de la première surface sous un point d'altitude z : la rue ou un pont, sinon le quai bas, une rampe,
 * la tranchée du périph ou l'eau.
 */
function floorUnder(x, y, z) {
  if (offMap(x, y)) return 0;
  const river = y > RIVER.y0 && y < RIVER.y1,
    deck = river && !!bridgeAt(x, y),
    street = !levelAt(x, y, false) && (!river || deck);
  if (street && z >= 0) return 0;
  if (levelAt(x, y, true)) return groundY(x, y, true);
  return river ? WATER_Y : 0;
}

/** Un projectile qui passe de l'altitude z0 à z en arrivant en (x, y) heurte-t-il le sol, un pont ou un mur ? */
function hitsWorld(x, y, z, z0 = z) {
  if (z <= floorUnder(x, y, z0)) return true;
  // d'en bas, on ne traverse pas le tablier d'un pont
  if (z0 < 0 && z >= 0 && floorUnder(x, y, 0) === 0) return true;
  return wallAt(x, y, z);
}

/** Le personnage `o`, les pieds à l'altitude `feet`, est-il sur la trajectoire au point (x, y, z) ? */
function hitsBody(o, feet, x, y, z) {
  // un passager est protégé par la voiture
  if (o.state === 'ride' || Math.abs(o.x - x) >= BODY_R || Math.abs(o.y - y) >= BODY_R) return false;
  const tall = (o.state === 'cower' || o.state === 'sit' ? CROUCHED : TALL) * (o.size || 1);
  return z > feet - 1 && z < feet + tall && hyp(o.x - x, o.y - y) < BODY_R;
}

/** Et pour un objet de mission (systems/actorProps.js), de rayon r et de hauteur h. */
function hitsProp(o, x, y, z) {
  if (Math.abs(o.x - x) >= o.r || Math.abs(o.y - y) >= o.r) return false;
  const g = floorUnder(o.x, o.y, 0);
  return z > g - 1 && z < g + o.h;
}

/** Même question pour la voiture `c`, selon la hauteur de sa carrosserie à cet endroit. */
function hitsCar(c, x, y, z) {
  if (Math.abs(c.x - x) > c.m.l || Math.abs(c.y - y) > c.m.l) return false;
  const [u, v] = inCar(c, x, y);
  if (Math.abs(u) > c.m.l / 2 + 1 || Math.abs(v) > c.m.w / 2 + 1) return false;
  const g = groundY(c.x, c.y, c.low);
  return z > g - 1 && z < g + carHeight(c, u) + 1;
}

/** Direction d'un tir : cap a, montée up (0 : à plat), vitesse sp. */
const velocity = (a, up, sp) => ({
  vx: Math.cos(a) * Math.cos(up) * sp,
  vy: Math.sin(a) * Math.cos(up) * sp,
  vz: Math.sin(up) * sp,
});
/** Montée pour aller d'un canon à l'altitude z jusqu'à une cible à l'altitude `to`, à la distance d. */
const climb = (z, to, d) => Math.atan2(to - z, Math.max(1, d));

const STEP = 5,
  FAR = 1600;
/**
 * Premier point touché le long d'un regard partant de `o` dans la direction `dir` (unitaire), à partir de la
 * distance `from` : { x, y, z }, au plus à FAR ; body : vrai si c'est quelqu'un. bodies : [personnage, altitude des pieds] ; cars : voitures.
 */
function traceAim(o, dir, from, bodies, cars) {
  const at = (t) => ({ x: o.x + dir.x * t, y: o.y + dir.y * t, z: o.z + dir.z * t });
  // seuls les corps et les voitures proches de la ligne de visée comptent
  const near = (p, r) => {
      const dx = p.x - o.x,
        dy = p.y - o.y,
        flat = hyp(dir.x, dir.y) || 1,
        along = (dx * dir.x + dy * dir.y) / flat;
      return along > 0 && Math.abs(dx * dir.y - dy * dir.x) / flat < r;
    },
    B = bodies.filter(([p]) => near(p, BODY_R)),
    C = cars.filter((c) => !c.wreck && near(c, c.m.l));
  let z0 = o.z + dir.z * from;
  for (let t = from; t < FAR; t += STEP) {
    const { x, y, z } = at(t);
    if (x < -WORLD || hitsWorld(x, y, z, z0)) return at(Math.max(from, t - STEP / 2));
    if (B.some(([p, feet]) => hitsBody(p, feet, x, y, z))) return { ...at(t), body: true };
    if (C.some((c) => hitsCar(c, x, y, z))) return at(t);
    z0 = z;
  }
  return at(FAR);
}

/** Position d'une grenade en vol : une cloche de z0 à z1, haute de h. */
function nadeAt(n, time = n.t) {
  const t = Math.min(1, time / n.dur);
  return {
    x: n.x0 + (n.x1 - n.x0) * t,
    y: n.y0 + (n.y1 - n.y0) * t,
    z: n.z0 * (1 - t) + n.z1 * t + Math.sin(t * Math.PI) * n.h,
  };
}
/**
 * Fait avancer une grenade. Contre un mur, elle s'arrête là : n.x1, n.y1 et n.z1 deviennent le point d'impact.
 * Renvoie vrai quand elle est arrivée.
 */
function stepNade(n, dt) {
  const from = nadeAt(n);
  n.t += dt;
  if (n.t >= n.dur) return true;
  const to = nadeAt(n);
  if (n.t / n.dur < 0.08 || !hitsWorld(to.x, to.y, to.z, from.z)) return false;
  n.x1 = from.x;
  n.y1 = from.y;
  n.z1 = from.z;
  n.t = n.dur;
  return true;
}

/** Personnages que le viseur d'un joueur peut accrocher dans S : les passants debout. */
const livePeds = () => S.peds.filter((p) => p.state !== 'dead');

export {
  MUZZLE,
  climb,
  floorUnder,
  hitsBody,
  hitsCar,
  hitsProp,
  hitsWorld,
  livePeds,
  nadeAt,
  stepNade,
  traceAim,
  velocity,
};
