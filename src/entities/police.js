// Voitures de police : apparition, navigation et poursuite.
import { S, nearestPlayer, posOf, viewR } from '../core/state.js';
import { angDiff, clamp, hyp, PI, pick, rand, ri, rnd } from '../core/utils.js';
import { COP_SAY, CRS_SAY, makePed, say } from './peds.js';
import { carPhysics } from './carPhysics.js';
import { makeCar } from './vehicles.js';
import { navTarget } from '../world/navigation.js';
import { collideCircle, insideSolid } from '../world/city.js';
import { LANE, NB, ORIGIN, RC, RING, WORLD } from '../world/layout.js';

/* police */
function roadPointNear(P, dmin, dmax) {
  for (let t = 0; t < 50; t++) {
    const h = rnd() < 0.5,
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
/** Le joueur que poursuit une voiture ou un agent, s'il est toujours en jeu et recherché. */
const chased = (e) => (e.target && e.target.wanted > 0 && S.players.includes(e.target) ? e.target : null);

function spawnCopCar(model, pl) {
  const P = posOf(pl);
  const q = roadPointNear(P, viewR() + 60, 1300);
  if (!q) return;
  const c = makeCar(model, q.x, q.y, q.a);
  c.cop = true;
  c.driver = true;
  c.siren = true;
  c.target = pl;
  c.vx = Math.cos(q.a) * 4;
  c.vy = Math.sin(q.a) * 4;
  S.cars.push(c);
}
function deploy(c) {
  c.deployed = true;
  const n = c.m.crs ? 3 : ri(1, 2),
    lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  for (let i = 0; i < n; i++) {
    const p = makePed(
      c.m.crs ? 'crs' : 'cop',
      c.x + lx * (c.m.w / 2 + 10) + rand(-10, 10),
      c.y + ly * (c.m.w / 2 + 10) + rand(-10, 10),
    );
    p.state = 'chase';
    p.van = true;
    p.target = c.target;
    collideCircle(p, 0, 0, 7);
    if (i === 0) say(p, pick(c.m.crs ? CRS_SAY : COP_SAY));
    S.peds.push(p);
  }
}
function updCopCar(c, dt) {
  const pl = chased(c);
  if (!pl) {
    c.siren = false;
    carPhysics(c, 0.5, 0, false, dt);
    const near = nearestPlayer(c.x, c.y);
    if (!near || hyp(posOf(near).x - c.x, posOf(near).y - c.y) > 1300) c.remove = true;
    return;
  }
  const P = posOf(pl);
  c.siren = true;
  const d = hyp(P.x - c.x, P.y - c.y),
    nav = navTarget(c, P),
    tx = nav ? nav.x : P.x,
    ty = nav ? nav.y : P.y;
  const diff = angDiff(c.a, Math.atan2(ty - c.y, tx - c.x));
  let thr = 1,
    steer = clamp(diff * 2.2, -1, 1);
  if (!pl.car && d < 170 && !nav) {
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

export { chased, deploy, spawnCopCar, updCopCar };
