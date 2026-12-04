// Véhicules de police : apparition, navigation, poursuite, fouille et barrages.
import { S, player, pp, viewR } from '../core/state.js';
import { PI, angDiff, clamp, hyp, pick, rand, ri } from '../core/utils.js';
import { COP_SAY, CRS_SAY, MIL_SAY, makePed, say } from './peds.js';
import { FLASH_COL, lightFlash, spawnBullet } from '../systems/effects.js';
import { sfxBoom } from '../audio/audio.js';
import { carPhysics } from './carPhysics.js';
import { MODELS, makeCar } from './vehicles.js';
import { navTarget } from '../world/navigation.js';
import { collideCircle, insideSolid } from '../world/city.js';
import { HALF_ROAD, LANE, NB, ORIGIN, RC, RING, SEG, WORLD } from '../world/layout.js';
import { searchPoint, searchSpread } from '../systems/wanted.js';

/* police */
function roadPointNear(P, dmin, dmax) {
  for (let t = 0; t < 50; t++) {
    const h = Math.random() < 0.5,
      k = ri(0, NB),
      al = rand(80, WORLD - 80),
      lane = pick([-1, 1]) * LANE;
    const x = h ? al : RC(k) + lane,
      y = h ? RC(k) + lane : al;
    const d = hyp(x - P.x, y - P.y);
    if (d < dmin || d > dmax) continue;
    if (Math.abs(y - RC(RING + 2)) < 70 && x > 1650 + ORIGIN && x < 2320 + ORIGIN) continue; // la manif
    if (insideSolid(x, y)) continue;
    return { x, y, a: h ? (P.x > x ? 0 : PI) : P.y > y ? PI / 2 : -PI / 2 };
  }
  return null;
}
function spawnCopCar(model) {
  const P = pp();
  const q = roadPointNear(P, viewR() + 60, 1300);
  if (!q) return;
  const c = makeCar(model, q.x, q.y, q.a);
  c.cop = true;
  c.driver = true;
  c.siren = true;
  c.vx = Math.cos(q.a) * 4;
  c.vy = Math.sin(q.a) * 4;
  S.cars.push(c);
  return c;
}
/** Agents à bord : quatre du RAID, trois CRS, ou un ou deux policiers. */
const crewOf = (m) => (m.army ? 'mil' : m.raid ? 'raid' : m.crs ? 'crs' : 'cop');
function deploy(c) {
  c.deployed = true;
  const type = crewOf(c.m),
    n = type === 'mil' ? 6 : type === 'raid' ? 4 : type === 'crs' ? 3 : ri(1, 2),
    lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  for (let i = 0; i < n; i++) {
    const p = makePed(
      type,
      c.x + lx * (c.m.w / 2 + 10) + rand(-10, 10),
      c.y + ly * (c.m.w / 2 + 10) + rand(-10, 10),
    );
    p.state = 'chase';
    p.van = true;
    collideCircle(p, 0, 0, 7);
    if (i === 0) say(p, pick(c.m.army ? MIL_SAY : c.m.crs ? CRS_SAY : COP_SAY));
    S.peds.push(p);
  }
}
function updCopCar(c, dt) {
  const real = pp();
  if (c.block) {
    // barrage : la voiture reste en travers, gyrophares allumés, jusqu'à ce que le joueur soit loin
    c.siren = S.wanted > 0 && !c.m.army && !c.m.beton;
    carPhysics(c, 0, 0, true, dt);
    if (hyp(real.x - c.x, real.y - c.y) > (S.wanted ? 1800 : 1300)) c.remove = true;
    return;
  }
  if (S.wanted === 0 && S.patrolT > 0 && !c.m.army) {
    // patrouille après t'avoir perdu : les voitures ratissent le quartier au pas, sans sirène
    c.siren = false;
    const P = searchPoint(c, S.lkx, S.lky, Math.random, 900),
      nav = navTarget(c, P),
      tx = nav ? nav.x : P.x,
      ty = nav ? nav.y : P.y;
    carPhysics(c, 0.42, clamp(angDiff(c.a, Math.atan2(ty - c.y, tx - c.x)) * 2.2, -1, 1), false, dt);
    return;
  }
  if (S.wanted === 0) {
    c.siren = false;
    carPhysics(c, 0.5, 0, false, dt);
    if (hyp(real.x - c.x, real.y - c.y) > 1300) c.remove = true;
    return;
  }
  c.siren = !c.m.army;
  if (c.m.tank) tankFire(c, real, dt);
  // fouille : chaque voiture tourne autour de la dernière position connue, sans foncer sur le joueur
  const P = S.search ? searchPoint(c, S.lkx, S.lky, Math.random, searchSpread(S.calm)) : real;
  const d = hyp(P.x - c.x, P.y - c.y),
    nav = navTarget(c, P),
    tx = nav ? nav.x : P.x,
    ty = nav ? nav.y : P.y;
  const diff = angDiff(c.a, Math.atan2(ty - c.y, tx - c.x));
  let thr = 1,
    steer = clamp(diff * 2.2, -1, 1);
  if (S.search) thr = 0.55;
  else if (c.m.tank && d < 420 && !nav)
    thr = c.fwd > 0.2 ? -1 : 0; // le char s'arrête pour tirer
  else if (!player.car && d < 170 && !nav) {
    thr = c.fwd > 0.3 ? -1 : 0;
    if (Math.abs(c.fwd) < 0.7 && !c.deployed) deploy(c);
  } else if (Math.abs(diff) > 1.4 && d < 260) thr = 0.4;
  if (c.rev > 0) {
    c.rev -= dt;
    thr = -1;
    steer = -steer;
  } else if (thr > 0.5 && Math.abs(c.fwd) < 0.4) {
    c.stuck += dt;
    if (c.stuck > 70) {
      c.rev = 50;
      c.stuck = 0;
    }
  } else c.stuck = 0;
  carPhysics(c, thr, steer, false, dt);
}

/** Char : obus explosif quand le joueur est dans l'axe du canon, à portée et en vue. */
function tankFire(c, P, dt) {
  c.gunCd = (c.gunCd ?? 120) - dt;
  const d = hyp(P.x - c.x, P.y - c.y),
    aim = Math.atan2(P.y - c.y, P.x - c.x);
  if (c.gunCd > 0 || S.search || d > 950 || d < 90 || Math.abs(angDiff(c.a, aim)) > 0.3) return;
  c.gunCd = rand(200, 260);
  const mx = c.x + Math.cos(c.a) * c.m.l * 0.75,
    my = c.y + Math.sin(c.a) * c.m.l * 0.75;
  spawnBullet(mx, my, aim + rand(-0.03, 0.03), 13, 'cop', 80, 80);
  S.bullets[S.bullets.length - 1].boom = 150;
  lightFlash(mx, my, 160, 12, FLASH_COL.fire);
  if (d < 1200) sfxBoom(Math.max(0.3, 1 - d / 1200));
  S.shake = Math.max(S.shake || 0, 6);
}

/**
 * Barrage devant le joueur : deux véhicules en travers de sa rue, avant le prochain carrefour
 * à bonne distance, et leurs agents postés derrière.
 */
function roadblock(model) {
  const c = player.car;
  if (!c) return false;
  const horiz = Math.abs(Math.cos(c.a)) > Math.abs(Math.sin(c.a)),
    dir = Math.sign(horiz ? Math.cos(c.a) : Math.sin(c.a)) || 1,
    along = horiz ? c.x : c.y,
    across = horiz ? c.y : c.x,
    k = Math.round((across - HALF_ROAD) / SEG);
  if (Math.abs(across - RC(k)) > HALF_ROAD) return false; // pas dans une rue droite
  for (let i = 0; i <= NB; i++) {
    const at = RC(i) - dir * (HALF_ROAD + 40),
      d = (at - along) * dir;
    if (d < 600 || d > 1450) continue; // plus large qu'un pâté (768) : il y a toujours un carrefour candidat
    const bx = horiz ? at : RC(k),
      by = horiz ? RC(k) : at;
    if (Math.abs(by - RC(RING + 2)) < 90 && bx > 1600 + ORIGIN && bx < 2350 + ORIGIN) return false; // pas en travers de la manif
    if (insideSolid(bx, by)) return false; // périph, Seine : pas une rue de la grille
    const a = horiz ? PI / 2 : 0;
    for (const s of [-1, 1]) {
      const v = makeCar(model, bx + (horiz ? 0 : s * 32), by + (horiz ? s * 32 : 0), a + (s > 0 ? PI : 0));
      Object.assign(v, { cop: true, siren: true, block: true, deployed: true });
      S.cars.push(v);
    }
    // barrage militaire : une rangée de blocs de béton en travers de la rue, devant les véhicules
    if (MODELS[model].army)
      for (let q = -2; q <= 2; q++) {
        const g = makeCar(
          'beton',
          horiz ? at - dir * 70 : RC(k) + q * 30,
          horiz ? RC(k) + q * 30 : at - dir * 70,
          horiz ? PI / 2 : 0,
        );
        Object.assign(g, { cop: true, block: true, deployed: true, locked: true, siren: false });
        S.cars.push(g);
      }
    const type = crewOf(MODELS[model]);
    for (const s of [-1, 1]) {
      const p = makePed(type, bx + (horiz ? dir * 30 : s * 45), by + (horiz ? s * 45 : dir * 30));
      Object.assign(p, { state: 'chase', van: true, post: true });
      collideCircle(p, 0, 0, 7);
      S.peds.push(p);
    }
    return true;
  }
  return false;
}

export { crewOf, deploy, roadblock, spawnCopCar, updCopCar };
