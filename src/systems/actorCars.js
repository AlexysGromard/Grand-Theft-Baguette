// Véhicules de mission : itinéraire par les rues, poursuite qui percute, fuite, et remise en route s'ils coincent.
// Vitesses des ordres en km/h. Chaque véhicule porte un crochet, car.actor, dont updCar appelle drive().
import { sfxNear } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { TAU, angDiff, clamp, hyp, rand, rnd } from '../core/utils.js';
import { carPhysics } from '../entities/carPhysics.js';
import { MODELS, carDamage, makeCar, wake } from '../entities/vehicles.js';
import { insideSolid, los } from '../world/city.js';
import { findRoute } from '../world/gps.js';
import { HALF_ROAD, KMH, LANE } from '../world/layout.js';
import { add, aliveTarget, isPlayer, leaderOf, room, spotOf, teamOf } from './actorCrew.js';
import { doorSide, engage, spawnPed } from './actorPeds.js';
import { popText, sparks } from './effects.js';

/* ---------- itinéraires ---------- */

/** Décale un itinéraire tracé sur l'axe des rues vers la voie de droite (x vers la droite, y vers le bas). */
function laneOffset(road) {
  const right = (a, b) => {
    const l = hyp(b.x - a.x, b.y - a.y) || 1;
    return { x: (-(b.y - a.y) / l) * LANE, y: ((b.x - a.x) / l) * LANE };
  };
  return road.map((p, i) => {
    const before = i > 0 ? right(road[i - 1], p) : null,
      after = i < road.length - 1 ? right(p, road[i + 1]) : null;
    if (!before && !after) return p;
    if (!before || !after) return { x: p.x + (before || after).x, y: p.y + (before || after).y };
    const corner = Math.abs(before.x * after.x + before.y * after.y) < 1;
    return corner
      ? { x: p.x + before.x + after.x, y: p.y + before.y + after.y }
      : { x: p.x + after.x, y: p.y + after.y };
  });
}
/** Itinéraire par les rues depuis `from` en passant par chaque point ; un point hors chaussée est rejoint droit. */
function roadPath(from, points) {
  const out = [];
  let cur = from;
  for (const q of points) {
    const { road } = findRoute(cur.x, cur.y, q.x, q.y),
      end = road[road.length - 1],
      lane = laneOffset(road);
    if (lane.length > 1) lane.shift(); // le départ, au milieu de la rue
    out.push(...lane);
    if (hyp(q.x - end.x, q.y - end.y) > HALF_ROAD || !out.length) {
      // un point hors chaussée qu'un mur sépare de la rue : on s'arrête au bord
      if (los(end.x, end.y, q.x, q.y) || !out.length) out.push({ x: q.x, y: q.y });
    } else out[out.length - 1] = { x: q.x, y: q.y };
    cur = q;
  }
  return out.filter(
    (p, i) => i === 0 || i === out.length - 1 || hyp(p.x - out[i - 1].x, p.y - out[i - 1].y) > 24,
  );
}
function setRoute(c, route) {
  const A = c.actor;
  A.route = route?.length ? route : null;
  A.path = A.route ? roadPath(c, A.route) : null;
  A.i = 0;
  A.arrived = false;
}

/* ---------- conduite ---------- */

/** Voiture (autre qu'`ignore`) devant c, à moins de `len`. */
function carAhead(c, len, ignore) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  let best = null,
    bd = len;
  for (const o of S.cars) {
    if (o === c || o === ignore || !o.low !== !c.low) continue;
    const rx = o.x - c.x,
      ry = o.y - c.y;
    if (Math.abs(rx) > len + 90 || Math.abs(ry) > len + 90) continue;
    const ah = rx * fx + ry * fy,
      side = -rx * fy + ry * fx,
      gap = ah - (c.m.l + o.m.l) / 2;
    if (ah <= 0 || gap > bd || Math.abs(side) > (c.m.w + o.m.w) / 2 + 3) continue;
    bd = gap;
    best = { o, gap, side };
  }
  return best;
}
/** Passant ou joueur à pied juste devant : un véhicule en route ne les écrase pas exprès. */
function walkerAhead(c, len) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    hit = (p) => {
      const rx = p.x - c.x,
        ry = p.y - c.y,
        ah = rx * fx + ry * fy - c.m.l / 2;
      return ah > 0 && ah < len && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 8;
    };
  return (
    S.peds.some((p) => p.type !== 'actor' && p.state !== 'dead' && !p.low === !c.low && hit(p)) ||
    S.players.some((pl) => !pl.car && !pl.over && hit(pl))
  );
}

/** Volant et pédales vers le point T à la vitesse v (unités par image), avec évitement et remise en route. */
function steerTo(c, T, v, dt, ignore = null) {
  const A = c.actor,
    ahead = carAhead(c, 30 + Math.abs(c.fwd) * 16, ignore);
  let { x: tx, y: ty } = T;
  if (ahead) {
    // on déboîte du côté opposé ; au contact, on pousse (la circulation figée redevient une voiture libre)
    const k = ahead.side > 0 ? -1 : 1,
      off = c.m.w + 16;
    tx -= Math.sin(c.a) * k * off;
    ty += Math.cos(c.a) * k * off;
    if (ahead.o.ai && ahead.gap < 14) wake(ahead.o);
    else if (ahead.gap < 10 && A.mode !== 'chase') v = Math.min(v, 2.5);
  }
  if (A.mode !== 'chase' && walkerAhead(c, 24 + Math.abs(c.fwd) * 18)) v = Math.min(v, 0.6);
  const diff = angDiff(c.a, Math.atan2(ty - c.y, tx - c.x));
  if (Math.abs(diff) > 1.2) v = Math.min(v, 2);
  let steer = clamp(diff * 2.5, -1, 1),
    thr = c.fwd < v - 0.2 ? 1 : c.fwd > v + 1 ? -0.8 : c.fwd > v ? 0 : 0.35;
  if (A.rev > 0) {
    A.rev -= dt;
    thr = -1;
    steer = -steer;
  } else if (Math.abs(diff) > 2.2 && Math.abs(c.fwd) < 2.5) {
    // la cible est derrière : on manoeuvre en marche arrière plutôt que de râcler le trottoir
    A.rev = 40;
  } else if (v > 0.5 && thr > 0 && Math.abs(c.fwd) < 0.35) {
    if ((A.stuck += dt) > 60) {
      A.stuck = 0;
      A.rev = 45;
      A.jams++;
      if (ahead?.o.ai) wake(ahead.o);
    }
  } else A.stuck = Math.max(0, A.stuck - dt);
  if (c.fwd > 3) A.jams = 0;
  if (A.jams >= 3) unstick(c, T);
  carPhysics(c, thr, steer, false, dt);
}
/** Vraiment coincé : on le repose sur sa route si personne ne regarde, sinon on bouscule ce qui le gêne. */
function unstick(c, T) {
  const A = c.actor;
  A.jams = 0;
  const q = A.path?.[A.i] || findRoute(c.x, c.y, T.x, T.y).road[1] || T,
    seen = (p) => S.players.some((pl) => hyp(posOf(pl).x - p.x, posOf(pl).y - p.y) < 700);
  if (seen(c) || seen(q) || insideSolid(q.x, q.y)) {
    for (const o of S.cars)
      if (o !== c && !o.player && hyp(o.x - c.x, o.y - c.y) < c.m.l) {
        wake(o);
        o.vx += (o.x - c.x) * 0.08;
        o.vy += (o.y - c.y) * 0.08;
      }
    return;
  }
  const next = A.path?.[A.i + 1] || T;
  Object.assign(c, { x: q.x, y: q.y, a: Math.atan2(next.y - q.y, next.x - q.x), vx: 0, vy: 0, fwd: 0 });
}

/** Suit A.path à la vitesse vmax, en freinant avant les virages et à l'arrivée. Vrai une fois arrivé. */
function drivePath(c, vmax, dt, ignore) {
  const A = c.actor,
    path = A.path;
  if (!path?.length) return true;
  while (A.i < path.length - 1) {
    const p = path[A.i],
      prev = path[A.i - 1] || c,
      d = hyp(p.x - c.x, p.y - c.y),
      passed = (c.x - p.x) * (p.x - prev.x) + (c.y - p.y) * (p.y - prev.y) > 0;
    if (d < 24 + Math.abs(c.fwd) * 10 || (passed && d < 200)) A.i++;
    else break;
  }
  const p = path[A.i],
    next = path[A.i + 1],
    d = hyp(p.x - c.x, p.y - c.y),
    last = A.i === path.length - 1;
  // arrivé, ou tout près d'un point qu'il n'arrive pas à atteindre
  if (last && (d < 36 || (A.jams >= 2 && d < 600))) return true;
  let v = vmax;
  if (last) v = Math.min(v, Math.sqrt(2 * 0.04 * d) + 0.4);
  else if (next) {
    const bend = angDiff(Math.atan2(p.y - c.y, p.x - c.x), Math.atan2(next.y - p.y, next.x - p.x));
    if (Math.abs(bend) > 0.5) v = Math.min(v, Math.sqrt(4 + 2 * 0.04 * Math.max(0, d - 50)));
  }
  // encore en train de tourner : pas d'accélération
  if (Math.abs(angDiff(c.a, Math.atan2(p.y - c.y, p.x - c.x))) > 0.4) v = Math.min(v, 2.2);
  steerTo(c, p, v, dt, ignore);
  // poussé loin de sa route : on recalcule d'ici
  A.lost = d > 1100 ? (A.lost || 0) + dt : 0;
  if (A.lost > 60) {
    A.lost = 0;
    setRoute(c, A.route);
  }
  return false;
}

/** Fonce sur la cible : par les rues de loin, droit dessus de près, percute, recule et recommence. */
function chase(c, dt) {
  const A = c.actor,
    crew = A.crew;
  let t = A.target && aliveTarget(A.target) ? A.target : null;
  if (!t) {
    const team = teamOf(crew).filter((pl) => !pl.over);
    t = team.includes(leaderOf(crew)) ? leaderOf(crew) : team[0];
  }
  if (!t) {
    carPhysics(c, 0, 0, true, dt);
    return;
  }
  const P = spotOf(t),
    car = isPlayer(t) ? t.car : null,
    d = hyp(P.x - c.x, P.y - c.y),
    vmax = Math.min(c.m.max * 1.15, A.speed || c.m.max);
  if (d < 320 && los(c.x, c.y, P.x, P.y)) {
    // on vise un peu en avant de la cible ; arrêtée, pas la peine d'arriver à fond
    const k = Math.min(30, d / Math.max(2, Math.abs(c.fwd))),
      T = { x: P.x + (P.vx || 0) * k, y: P.y + (P.vy || 0) * k },
      v = car && hyp(car.vx, car.vy) < 1 ? Math.min(vmax, 4) : vmax;
    A.path = null;
    steerTo(c, T, v, dt, car);
  } else {
    if ((A.replan -= dt) <= 0 || !A.path) {
      A.replan = 60;
      A.path = roadPath(c, [P]);
      A.i = 0;
    }
    drivePath(c, vmax, dt, car);
  }
  A.ramCd -= dt;
  if (car && A.ramCd <= 0 && d < (c.m.l + car.m.l) / 2 + 8 && hyp(c.vx - car.vx, c.vy - car.vy) > 0.6) {
    // coup d'aile : le pare-chocs fait mal même avec peu d'écart de vitesse
    A.ramCd = 150;
    A.rams++;
    carDamage(car, c.m.scooter ? 2 : 5);
    car.vx += c.vx * 0.25;
    car.vy += c.vy * 0.25;
    if (car.player) car.player.shake = Math.max(car.player.shake, 5);
    sfxNear(c.x, c.y, 500, 'crash', 3);
    sparks((c.x + car.x) / 2, (c.y + car.y) / 2, 3);
    A.rev = 30;
  }
}

/** Fuite sans itinéraire : un carrefour de la ville loin de l'équipe. */
function fleePoint(c) {
  const team = teamOf(c.actor.crew),
    threat = team.length ? posOf(team[0]) : c;
  let best = c,
    bd = 0;
  for (let k = 0; k < 8; k++) {
    const a = rnd() * TAU,
      q = findRoute(c.x, c.y, threat.x + Math.cos(a) * 2500, threat.y + Math.sin(a) * 2500).road.at(-1),
      d = hyp(q.x - threat.x, q.y - threat.y);
    if (d > bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}

function drive(c, dt) {
  const A = c.actor;
  if (!c.driver || A.out || A.mode === 'parked' || (A.arrived && A.mode !== 'chase')) {
    carPhysics(c, 0, 0, true, dt);
    return;
  }
  if (A.mode === 'chase') return chase(c, dt);
  const vmax = Math.min(c.m.max * 1.1, A.speed || c.m.max * (A.mode === 'route' ? 0.5 : 0.85));
  if (A.mode === 'flee' && !A.path?.length) {
    A.path = roadPath(c, [fleePoint(c)]);
    A.i = 0;
  }
  if (!drivePath(c, vmax, dt)) return;
  if (A.loop && A.route) setRoute(c, A.route);
  else if (A.mode === 'flee' && !A.route) A.path = null;
  else A.arrived = true;
}

/* ---------- conducteur et équipage à pied ---------- */

/** Le conducteur devient un ennemi à pied (joueur qui vole le véhicule, incendie). */
function driverPed(c, at) {
  const A = c.actor,
    key = `${A.key}.pilote`;
  A.out = true;
  c.driver = false;
  return add(
    A.crew,
    key,
    'ped',
    spawnPed(A.crew, key, 'foe', at, { weapon: A.weapon, hp: 50, look: c.rider }),
  );
}
function eject(c, pl) {
  if (!c.driver || c.actor.out || !c.actor.manned) return;
  engage(driverPed(c, doorSide(c, -1.4)), pl);
}
/** Deux-roues touché : le pilote est couché, hors combat. */
function unseat(c) {
  const p = driverPed(c, c);
  p.hp = 0;
  p.state = 'knock';
  p.vx = c.vx * 0.8 + rand(-2, 2);
  p.vy = c.vy * 0.8 + rand(-2, 2);
  p.spin = rand(-0.2, 0.2);
  p.timer = 60;
  popText(c.x, c.y - 20, 'PATATRAS !', '#ffd93b', 20);
  sfxNear(c.x, c.y, 600, 'crash', 3);
  c.vx *= 0.5;
  c.vy *= 0.5;
}
/** Équipage d'un fourgon : il descend quand le véhicule est immobilisé près de l'équipe, ou brûle. */
function deployCrew(c, dt) {
  const A = c.actor;
  if (!A.troop?.length || c.player) return;
  const team = teamOf(A.crew),
    near = team.some((pl) => hyp(posOf(pl).x - c.x, posOf(pl).y - c.y) < 260);
  A.stopT = near && Math.abs(c.fwd) < 0.6 ? (A.stopT || 0) + dt : 0;
  if (A.stopT < 45 && !(c.burning > 0) && !c.wreck) return;
  const troop = A.troop;
  A.troop = null;
  troop.forEach((o, i) => {
    const q = doorSide(c, i % 2 ? 1.3 : -1.3),
      key = `${A.key}.${i}`,
      at = { x: q.x - Math.cos(c.a) * i * 8, y: q.y - Math.sin(c.a) * i * 8 };
    if (room(A.crew, key)) engage(add(A.crew, key, 'ped', spawnPed(A.crew, key, 'foe', at, o)), team[0], 0);
  });
}

/** Cible désignée par une mission : un joueur, une clé d'acteur, ou true pour le meneur. */
function resolve(crew, t) {
  if (t === true) return leaderOf(crew);
  if (typeof t === 'string') return crew.list.get(t)?.e || null;
  return t || null;
}

function spawnCar(crew, key, o) {
  if (!Object.hasOwn(MODELS, o.model)) return null;
  const c = makeCar(o.model, o.at.x, o.at.y, o.angle ?? o.at.a ?? 0, o.color),
    manned = o.driver !== false,
    hp = o.hp || 100;
  // loan : ni le garage ni le receleur ne la rachètent
  Object.assign(c, { driver: manned, locked: !!o.locked, loan: true, hp, maxHp: hp });
  if (o.rider) c.rider = { ...c.rider, ...o.rider };
  c.actor = {
    crew,
    key,
    manned,
    marker: o.marker,
    mode: o.mode || (o.route?.length ? 'route' : 'parked'),
    speed: o.speed ? o.speed / KMH : 0,
    loop: !!o.loop,
    troop: o.crew || null,
    weapon: o.weapon || 'fists',
    target: o.target ? resolve(crew, o.target) : null,
    fallAt: hp * 0.7,
    stuck: 0,
    jams: 0,
    rev: 0,
    ramCd: 0,
    rams: 0,
    replan: 0,
    drive,
    eject,
  };
  setRoute(c, o.route);
  S.cars.push(c);
  return c;
}

export { deployCrew, resolve, setRoute, spawnCar, unseat };
