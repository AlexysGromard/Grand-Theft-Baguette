// Acteurs des missions : ennemis, gardiens, protégés, passants à filer, véhicules et objets (simulation).
// Le moteur (systems/missions.js) relaie m.foe, m.ally... vers ces fonctions, avec le contexte `m` de la partie :
// m.pl est le meneur, m.team les joueurs de l'équipe (ils peuvent changer en cours de route). Tout ce qui est créé
// porte `.mission = m`, n'est pas nettoyé par la distance, et part avec clear(m) ou clearActors(meneur).
//
// Options (en plus du contrat), toutes facultatives :
// - foe : speed, path, range (distance d'attaque), say [répliques], wanted (étoiles s'il meurt), boat, offset
// - guard : { path, range, fov, disguise } ; walker : wary ou guard (il se retourne), loop
// - car : speed (km/h), loop, target, weapon (conducteur), crew [{ weapon, look }] (descend près de l'équipe),
//   rider (tenue du conducteur), color
// - marker : 'target' | 'foe' | 'ally' | 'prop' | false, pour changer le repère affiché
// Vitesses : km/h pour les véhicules, unités par image à 60 i/s pour les piétons.
import { S } from '../core/state.js';
import { angDiff, hyp } from '../core/utils.js';
import { say } from '../entities/peds.js';
import { blast as explode, carDamage } from '../entities/vehicles.js';
import { KMH } from '../world/layout.js';
import {
  add,
  aliveTarget,
  crewOf,
  crews,
  discard,
  leaderOf,
  living,
  release,
  room,
  teamOf,
} from './actorCrew.js';
import { deployCrew, resolve, setRoute, spawnCar, unseat } from './actorCars.js';
import { ARMS, HOSTILE_T, engage, leaveCar, spawnPed } from './actorPeds.js';
import { breakObject, carsVsProps, makeProp } from './actorProps.js';

export { MAX_ACTORS, inFight } from './actorCrew.js';
export { pushOutOfProps } from './actorProps.js';

/* ---------- création ---------- */

const pedMaker = (role) => (m, key, opts) => {
  const crew = crewOf(m);
  return room(crew, key) ? add(crew, key, 'ped', spawnPed(crew, key, role, opts.at, opts)) : null;
};
/** Ennemi : { at, weapon, hp, look, aggressive = true, guard: { path, range, fov } }. */
export const foe = pedMaker('foe');
/** Protégé qui suit le meneur et monte dans son véhicule : { at, look, hp, follow = true }. */
export const ally = pedMaker('ally');
/** Piéton sur un itinéraire (filature) : { at, path, speed, look }. */
export const walker = pedMaker('walker');

/** Véhicule : { model, at, angle, route, speed, mode: 'parked'|'route'|'chase'|'flee', driver, hp, locked }. */
export function car(m, key, opts) {
  const crew = crewOf(m);
  if (!room(crew, key)) return null;
  const c = spawnCar(crew, key, opts);
  return c && add(crew, key, 'car', c);
}
/** Objet : { at, kind: 'crate'|'palette'|'coldunit'|'briefcase'|'mortar'|'cashbox', hp, solid }. */
export function prop(m, key, opts) {
  const crew = crewOf(m);
  return room(crew, key) ? add(crew, key, 'prop', makeProp(crew, key, opts)) : null;
}

/* ---------- lecture ---------- */

/** { x, y, hp, maxHp, alive, arrived, car } de l'acteur `key`, ou null. */
export function get(m, key) {
  const a = crews.get(m)?.list.get(key);
  if (!a) return null;
  const e = a.e,
    A = e.actor,
    at = a.kind === 'ped' && e.state === 'ride' ? A.car : e;
  return {
    x: at.x,
    y: at.y,
    hp: Math.max(0, e.hp),
    maxHp: e.maxHp || 100,
    alive: living(a),
    arrived: !!A?.arrived,
    car: a.kind === 'car' ? e : A?.car || null,
  };
}
/** Nombre d'acteurs vivants dont la clé commence par `prefix`. */
export function alive(m, prefix = '') {
  let n = 0;
  for (const a of crews.get(m)?.list.values() || []) if (a.key.startsWith(prefix) && living(a)) n++;
  return n;
}
/** Jauge de vue (0 à 1) des gardiens et des passants sur leurs gardes dont la clé commence par `prefix`. */
export function spotted(m, prefix = '') {
  let v = 0;
  for (const a of crews.get(m)?.list.values() || []) {
    const A = a.e.actor;
    if (a.kind !== 'ped' || !a.key.startsWith(prefix) || !living(a) || !A.guard) continue;
    v = Math.max(v, A.engaged ? 1 : A.sus || 0);
  }
  return v;
}

/* ---------- ordres ---------- */

function orderCar(crew, c, cmd) {
  const A = c.actor;
  if (cmd.say) Object.assign(c, { say: cmd.say, sayT: 110 });
  if (cmd.speed !== undefined) A.speed = cmd.speed / KMH;
  if (cmd.target !== undefined) A.target = resolve(crew, cmd.target);
  if (cmd.locked !== undefined) c.locked = cmd.locked;
  if (cmd.loop !== undefined) A.loop = cmd.loop;
  if (cmd.hp !== undefined) c.hp = cmd.hp;
  const mode = cmd.stop ? 'parked' : cmd.mode;
  if (mode) A.mode = mode;
  if (cmd.route) {
    setRoute(c, cmd.route);
    if (!mode && A.mode === 'parked') A.mode = 'route';
  } else if (mode === 'route' || mode === 'flee') setRoute(c, A.route);
}
function orderPed(crew, p, cmd) {
  const A = p.actor;
  if (cmd.say) say(p, cmd.say);
  if (cmd.hp !== undefined) p.hp = cmd.hp;
  if (cmd.weapon && Object.hasOwn(ARMS, cmd.weapon)) p.weapon = cmd.weapon;
  if (cmd.speed !== undefined) A.speed = cmd.speed;
  if (cmd.loop !== undefined) A.loop = cmd.loop;
  if (cmd.path) Object.assign(A, { path: cmd.path, i: 0, dir: 1, arrived: false, goto: null });
  if (cmd.go) Object.assign(A, { goto: cmd.go, path: null, arrived: false });
  if (cmd.follow !== undefined) {
    A.follow = cmd.follow;
    A.boarded = false;
    if (cmd.follow) Object.assign(A, { goto: null, path: null });
  }
  if (cmd.board) {
    const a = crew.list.get(cmd.board);
    if (a?.kind === 'car') A.boardCar = a.e;
  }
  if (cmd.exit && p.state === 'ride') leaveCar(p);
  if (cmd.flee) A.flee = leaderOf(crew);
  if (cmd.aggressive !== undefined) {
    A.aggressive = cmd.aggressive;
    if (!cmd.aggressive) Object.assign(A, { engaged: false, target: null, forced: null, token: null });
  }
  if (cmd.attack !== undefined && A.role === 'foe') {
    const t = resolve(crew, cmd.attack);
    A.forced = typeof cmd.attack === 'string' ? t : null;
    engage(p, t);
    if (t && aliveTarget(t)) A.target = t;
  }
}
/**
 * Nouvel ordre à l'acteur `key`. Tous : say, hp. Piétons : follow, go (point), path, speed, loop, attack (true,
 * joueur ou clé), aggressive, weapon, board (clé d'un véhicule), exit, flee. Véhicules : mode, route, speed (km/h),
 * target, loop, locked, stop. Objets : broken (ou sabotage).
 */
export function order(m, key, cmd) {
  const crew = crews.get(m),
    a = crew?.list.get(key);
  if (!a?.e.actor || !cmd) return false;
  if (a.kind === 'car') orderCar(crew, a.e, cmd);
  else if (a.kind === 'ped') orderPed(crew, a.e, cmd);
  else if (cmd.broken || cmd.sabotage) breakObject(a.e, 'sabotage');
  else if (cmd.hp !== undefined) a.e.hp = cmd.hp;
  return true;
}
export function remove(m, key) {
  const crew = crews.get(m),
    a = crew?.list.get(key);
  if (!a) return;
  discard(a);
  crew.list.delete(key);
}
/** Explosion en `at`, de rayon `radius`, sans coupable. */
export function blast(m, at, radius = 110) {
  explode(at.x, at.y, radius, null, null, false);
}

/* ---------- boucle et fin ---------- */

/** Un pas de simulation de la partie : traces du meneur, joueurs hostiles, deux-roues, équipages et objets. */
export function update(m, dt) {
  const crew = crews.get(m);
  if (!crew) return;
  for (const [pl, t] of crew.hostile)
    if (!S.players.includes(pl) || S.time - t > HOSTILE_T) crew.hostile.delete(pl);
  const lead = leaderOf(crew),
    P = lead.car || lead,
    last = crew.trail.at(-1),
    step = last ? hyp(P.x - last.x, P.y - last.y) : Infinity;
  if (step > 24) {
    if (last && step > 220) {
      crew.trail = [];
      crew.jumpT = S.time;
    }
    crew.trail.push({ x: P.x, y: P.y });
    if (crew.trail.length > 80) crew.trail.shift();
  }
  for (const a of crew.list.values()) {
    const c = a.e;
    if (a.kind !== 'car' || c.remove || !c.actor) continue;
    if (c.m.scooter && c.driver && !c.player && !c.actor.out && c.hp < c.actor.fallAt) unseat(c);
    if (c.driver) deployCrew(c, dt);
  }
  carsVsProps(crew);
}

/** Repères des acteurs vivants, pour la carte et le monde. */
export function markers(m) {
  const out = [];
  for (const a of crews.get(m)?.list.values() || []) {
    const e = a.e,
      A = e.actor;
    if (!A || !living(a) || (a.kind === 'ped' && e.state === 'ride')) continue;
    let kind = A.marker;
    if (kind === undefined) {
      if (a.kind === 'prop') kind = 'prop';
      else if (a.kind === 'ped') kind = A.role === 'walker' ? 'target' : A.role;
      else kind = A.mode === 'chase' ? 'foe' : A.mode !== 'parked' && 'target';
    }
    if (!kind) continue;
    const max = e.maxHp || 100;
    out.push({ x: e.x, y: e.y, kind, ...(e.hp < max && { hp: Math.max(0, e.hp / max) }) });
  }
  return out;
}

/** Fin de partie : retire tous les acteurs, cadavres et conducteurs éjectés compris. */
export function clear(m) {
  const crew = crews.get(m);
  if (crew) {
    for (const a of crew.list.values()) discard(a);
    crews.delete(m);
  }
  for (const c of S.cars)
    if (c.mission === m) {
      if (c.player) release(c);
      else c.remove = true;
    }
  S.cars = S.cars.filter((c) => !c.remove);
  S.peds = S.peds.filter((p) => p.mission !== m);
  S.missionProps = S.missionProps.filter((o) => o.actor.crew.m !== m);
}
/** Retire les acteurs de toutes les parties menées par `owner`. */
export function clearActors(owner) {
  for (const m of [...crews.keys()]) if (m.pl === owner) clear(m);
}

/* ---------- coups de mêlée ---------- */

/** Coup d'un joueur sur les objets de mission et les deux-roues d'ennemis devant lui. Vrai s'il touche. */
export function meleeActors(pl, reach, dmg) {
  let hit = false;
  const front = (o, r) => {
    const dx = o.x - pl.x,
      dy = o.y - pl.y;
    return hyp(dx, dy) < reach + r && Math.abs(angDiff(pl.a, Math.atan2(dy, dx))) < 1;
  };
  for (const o of S.missionProps)
    if (!o.broken && front(o, o.r)) {
      o.hit(dmg, pl);
      hit = true;
    }
  for (const c of S.cars) {
    const A = c.actor;
    if (!A || !c.m.scooter || !c.driver || c.player || A.out || !front(c, c.m.l / 2)) continue;
    c.lastHitBy = pl;
    c.lastHitT = S.time;
    carDamage(c, dmg);
    if (!teamOf(A.crew).includes(pl)) A.crew.hostile.set(pl, S.time);
    unseat(c);
    hit = true;
  }
  return hit;
}
