// Équipes d'acteurs : une par partie de mission (`m`), avec ses joueurs, ses acteurs et le plafond commun.
import { S, posOf } from '../core/state.js';
import { hyp } from '../core/utils.js';

// personnages, véhicules et objets vivants d'une même partie. Le plafond est propre à chaque mission : une
// création ne dépend pas des autres parties, sinon une vague jamais apparue passerait pour vaincue. Le total reste
// borné par le moteur (une partie par histoire).
const MAX_ACTORS = 48;

const crews = new Map(); // partie -> { m, list: clé -> { key, kind, e }, hostile, trail }

function crewOf(m) {
  let crew = crews.get(m);
  if (!crew) {
    crew = { m, list: new Map(), hostile: new Map(), trail: [], jumpT: 0 };
    crews.set(m, crew);
  }
  return crew;
}
/** Le meneur du moment (il peut changer en cours de partie). */
const leaderOf = (crew) => crew.m.pl;
/** Équipiers en jeu, meneur compris. */
const teamOf = (crew) => (crew.m.team || [crew.m.pl]).filter((pl) => S.players.includes(pl));
const inTeam = (crew, pl) => teamOf(crew).includes(pl);

/** `pl` est-il visé par cette équipe d'ennemis ? L'équipe de la partie, et les extérieurs qui les attaquent. */
const isFoeTarget = (crew, pl) => inTeam(crew, pl) || crew.hostile.has(pl);

const isPlayer = (t) => S.players.includes(t);
/** Cible (joueur, personnage ou objet) toujours là. */
const aliveTarget = (t) =>
  isPlayer(t) ? !t.over : t.broken !== undefined ? !t.broken && !t.remove : t.hp > 0 && !t.remove;
/** Point visé : la voiture d'un joueur ou d'un protégé qui roule. */
const spotOf = (t) => (isPlayer(t) ? posOf(t) : t.actor?.car || t);

function living(a) {
  const e = a.e;
  if (e.remove) return false;
  if (a.kind === 'ped') return e.state !== 'dead' && e.hp > 0;
  if (a.kind === 'prop') return !e.broken;
  return !e.wreck && !e.actor?.out;
}
const liveCount = (crew) => [...crew.list.values()].filter(living).length;
/** Retire un acteur de la ville ; un véhicule qu'un joueur conduit redevient un véhicule ordinaire. */
function discard(a) {
  const e = a.e;
  if (a.kind === 'car' && e.player) {
    release(e);
    return;
  }
  e.remove = true;
  if (a.kind === 'car') S.cars = S.cars.filter((c) => c !== e);
  else if (a.kind === 'ped') S.peds = S.peds.filter((p) => p !== e);
  else S.missionProps = S.missionProps.filter((o) => o !== e);
}
function release(c) {
  c.actor = null;
  c.mission = null;
}
/** Retire l'ancien acteur de même clé, puis dit s'il reste de la place sous le plafond. */
function room(crew, key) {
  const old = crew.list.get(key);
  if (old) {
    discard(old);
    crew.list.delete(key);
  }
  return liveCount(crew) < MAX_ACTORS;
}
function add(crew, key, kind, e) {
  e.mission = crew.m;
  crew.list.set(key, { key, kind, e });
  return e;
}

/** `pl` se bat-il contre des acteurs en ce moment ? Pas d'étoiles pour qui se défend. */
function inFight(pl) {
  const P = posOf(pl),
    close = (e) => hyp(e.x - P.x, e.y - P.y) < 900;
  for (const crew of crews.values()) {
    if (!inTeam(crew, pl) && !crew.hostile.has(pl)) continue;
    for (const a of crew.list.values()) {
      const A = a.e.actor;
      if (!living(a) || !close(a.e)) continue;
      if ((a.kind === 'ped' && A.engaged) || (a.kind === 'car' && A?.mode === 'chase')) return true;
    }
  }
  return false;
}

export {
  MAX_ACTORS,
  add,
  aliveTarget,
  crewOf,
  crews,
  discard,
  inFight,
  inTeam,
  isFoeTarget,
  isPlayer,
  leaderOf,
  living,
  release,
  room,
  spotOf,
  teamOf,
};
