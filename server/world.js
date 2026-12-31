// La ville du serveur : la même simulation qu'en solo (src/), qui tourne ici pour tous les joueurs.
// Chaque navigateur calcule les déplacements de son joueur ; le serveur les vérifie et décide de tout le reste.
import { on } from '../src/core/events.js';
import { S, makePlayer, posOf } from '../src/core/state.js';
import { canReach, feetOf } from '../src/entities/jump.js';
import { nearDoor, vehicleAction } from '../src/entities/player.js';
import { advance, callOffPursuit, respawn, respawnWorld } from '../src/game/update.js';
import { collectFx, fxFor, soundFx } from '../src/net/fx.js';
import { personalOf } from '../src/net/personal.js';
import { makeView, snapshotFor } from '../src/net/snapshot.js';
import { BOATS, boatUnder } from '../src/systems/boats.js';
import { purchase } from '../src/systems/shops.js';
import { hold } from '../src/systems/inventory.js';
import { runAction } from '../src/game/actions.js';
import { leaveMission } from '../src/systems/missions.js';
import { addShared } from '../src/net/shared.js';
import { RATE0 } from '../src/systems/finance.js';
import { COMPANIES } from '../src/systems/market.js';
// écrans du jeu dont les opérations sont jugées ici (chacun ajoute ses actions)
import '../src/game/bank.js';
import '../src/game/casino.js';
import '../src/game/metro.js';
import { insideSolid } from '../src/world/city.js';
import { INTERP_DELAY } from '../src/net/protocol.js';
import { recordTrail, rewindOf } from '../src/systems/rewind.js';

// Distance permise : un crédit qui se remplit à la vitesse max (unités par image à 60 i/s) et se dépense à
// chaque déplacement accepté. La moyenne ne dépasse donc jamais la vitesse max, quel que soit le nombre de
// messages ; la réserve absorbe la gigue du réseau (deux messages qui arrivent ensemble).
// course, avec de la marge, plus le bateau le plus rapide (on peut courir sur un bateau-mouche qui avance)
const FOOT_MAX = (3.3 + Math.max(...BOATS.map((b) => b.speed))) * 1.3;
const RUN_PACE = 2.6; // entre la marche (2,1) et la course (3,3)
const CAR_MARGIN = 1.6; // en voiture : vitesse max du modèle, plus un rebond ou une poussée (choc, fourgon)
const RESERVE = 30; // images de crédit au plus : on ne « capitalise » pas en restant immobile
const SLACK = 24; // arrondis, poussée d'une voiture, sortie de voiture
// vitesse annoncée par le navigateur, qui sert au serveur à prolonger la voiture et à juger un choc
const SPEED_MARGIN = 1.2;
// Le temps de chaque déplacement est celui que le navigateur annonce entre deux messages : des paquets groupés
// par le réseau, ou lus d'un coup par un serveur qui a pris du retard, gardent leur vrai écart. Le navigateur
// ne peut pas prendre plus de LEAD ms d'avance sur l'horloge du serveur (un tricheur ne s'accorde pas plus de
// temps qu'il n'en passe). Un retard se rattrape jusqu'à LAG ms (le serveur qui cale une seconde), pas plus :
// sinon un tricheur annoncerait moins de temps qu'il n'en passe, puis le réclamerait d'un coup pour sauter loin.
const LEAD = 250,
  LAG = 1000;
// message dans le mauvais mode (à pied ou en voiture) : au-delà de ce délai, ce n'est plus un message parti
// avant la réponse du serveur, c'est le navigateur qui s'est trompé
const MODE_LAG = 1000;

S.players.length = 0; // pas de joueur local sur le serveur
S.running = true;
respawnWorld();

// effets apparus depuis le dernier instantané (tirs, sons, explosions...), vidés à chaque envoi
let fx = [];
on('sfx', (name, args, at) => {
  const e = soundFx(name, args, at);
  if (e) fx.push(e);
});
on('explosion', (x, y, z) => fx.push(['b', Math.round(x * 4), Math.round(y * 4), Math.round(z * 4)]));
// éliminations entre joueurs, annoncées à toute la partie : [tueur, victime, arme]
let kills = [];
on('kill', (killer, victim, how) => kills.push([killer.name, victim.name, how]));
// réapparu ailleurs : ses anciennes positions ne servent plus à juger les tirs
on('respawn', (pl) => {
  pl.trail = null;
});

let last = performance.now();
let slowest = 0;
/** Fait avancer la ville ; elle reste figée tant que personne n'est connecté. */
function tick() {
  const now = performance.now(),
    dt = Math.min(4, (now - last) / 16.667);
  last = now;
  if (!S.players.length) return;
  advance(dt);
  collectFx(S, fx);
  // filet de sécurité si personne ne reçoit d'instantané (le serveur reste seul avec un joueur coupé)
  if (fx.length > 5000) fx = [];
  slowest = Math.max(slowest, performance.now() - now);
}

/** Durée du pas de simulation le plus lent depuis le dernier appel (ms), pour le journal. */
function takeSlowest() {
  const s = slowest;
  slowest = 0;
  return s;
}

// Places d'arrivée : le point de départ habituel, puis le long du trottoir, assez loin (plus que le crédit de
// déplacement) pour que la première position envoyée par le navigateur soit refusée et corrigée par le
// serveur : c'est ainsi que le joueur apprend où il apparaît.
const SPAWN_STEP = 40,
  SPAWN_FAR = 200;
function spawnSpot() {
  const { x: x0, y: y0 } = makePlayer();
  const spots = [[x0, y0]];
  for (let i = 0; i < 12; i++) {
    const d = SPAWN_FAR + i * SPAWN_STEP;
    spots.push([x0 + d, y0], [x0, y0 + d]);
  }
  const free = ([x, y]) =>
    !insideSolid(x, y) && S.players.every((o) => Math.hypot(o.x - x, o.y - y) > SPAWN_STEP / 2);
  return spots.find(free) || spots[0];
}

// avant la première mesure du ping : un aller-retour moyen
const RTT0 = 80;
// Colyseus envoie l'état des joueurs 20 fois par seconde : en moyenne une demi-période de retard en plus
const PATCH_DELAY = 25;

function addPlayer(name = 'Anonyme') {
  const [x, y] = spawnSpot();
  const pl = makePlayer(x, y);
  pl.name = name;
  pl.remote = true;
  pl.rewind = rewindOf(RTT0, INTERP_DELAY + PATCH_DELAY);
  pl.view = makeView();
  pl.movedAt = performance.now();
  S.players.push(pl);
  return pl;
}

/**
 * Le joueur s'en va mort ou arrêté : il réapparaît d'abord (facture de l'hôpital, amende), sinon sa progression,
 * qui ne s'enregistre pas pendant ce temps, reviendrait à un état d'avant (argent perdu en mourant compris : il
 * serait alors à la fois chez lui et ramassé par son tueur).
 */
function leaving(pl) {
  if (pl.over) respawn(pl);
}

function removePlayer(pl) {
  leaveMission(pl, true); // son équipe continue avec un nouveau meneur, ou la mission échoue
  const i = S.players.indexOf(pl);
  if (i >= 0) S.players.splice(i, 1);
  if (pl.car) {
    pl.car.player = false;
    pl.car.driver = false;
    pl.car.accepted = null;
    pl.car = null;
  }
  // ses voitures achetées partent avec lui, sauf celle qu'un autre joueur conduit (elle devient la sienne)
  for (const c of S.cars) {
    if (c.rentedBy === pl && !c.player) c.remove = true;
    if (c.owner !== pl) continue;
    if (c.player) c.owner = null;
    else c.remove = true;
  }
  callOffPursuit(pl); // la police ne poursuit pas un joueur parti
}

/** Taille de la ville, pour le journal : un nombre qui ne fait que monter trahit une fuite. */
function census() {
  return { cars: S.cars.length, peds: S.peds.length };
}

/**
 * Position envoyée par le navigateur du joueur. Acceptée si elle est atteignable depuis la dernière position
 * connue ; sinon refusée, et le serveur renvoie la sienne (renvoie alors { x, y, a, car }).
 */
function moveFromClient(pl, v) {
  const now = performance.now(),
    frames = elapsed(pl, v.t, now);
  if (pl.over) return null; // mort ou arrêté : le serveur décide où il réapparaît
  // monter ou descendre de voiture prend un aller-retour : les messages partis entre-temps décrivent l'autre
  // mode (la position du piéton appliquée à la voiture la ferait sauter et pivoter chez les autres)
  if (!v.car !== !pl.car) {
    pl.modeAt ??= now;
    if (now - pl.modeAt < MODE_LAG || !pl.car) return null; // à pied pour le serveur : l'instantané le dit
    // le navigateur se croit à pied depuis trop longtemps : le serveur le fait descendre là où il est
    carAction(pl, false);
    pl.modeAt = null;
    return { x: pl.x, y: pl.y };
  }
  pl.modeAt = null;
  const c = pl.car,
    max = c ? c.m.max * CAR_MARGIN : FOOT_MAX;
  pl.budget = Math.min(max * RESERVE + SLACK, (pl.budget ?? SLACK) + max * frames);
  if (c) {
    // écart mesuré depuis la dernière position acceptée : le serveur prolonge la voiture entre deux messages,
    // ce trajet-là ne doit pas s'ajouter au crédit
    const from = c.accepted || c,
      d = Math.hypot(v.x - from.x, v.y - from.y);
    if (d > pl.budget || insideSolid(v.x, v.y, false, v.low)) {
      c.accepted = { x: c.x, y: c.y };
      return { x: c.x, y: c.y, a: c.a, car: c.id };
    }
    pl.budget -= d;
    const k = Math.min(1, (c.m.max * SPEED_MARGIN) / (Math.hypot(v.vx, v.vy) || 1));
    c.x = pl.x = v.x;
    c.y = pl.y = v.y;
    c.accepted = { x: v.x, y: v.y };
    c.a = v.a;
    c.vx = v.vx * k;
    c.vy = v.vy * k;
    c.fwd = c.vx * Math.cos(v.a) + c.vy * Math.sin(v.a);
    c.low = v.low;
    pl.pace = 0;
    pl.cmd.run = false;
    recordTrail(pl, S.time, v.x, v.y);
    return null;
  }
  const d = Math.hypot(v.x - pl.x, v.y - pl.y);
  // l'eau est permise : sur un bateau, on est au-dessus de la Seine (au pire, un tricheur marche sur l'eau)
  if (d > pl.budget || insideSolid(v.x, v.y, true, v.low, v.z > 0 ? feetOf(v) : undefined))
    return { x: pl.x, y: pl.y, z: pl.z, low: !!pl.low };
  if (!canReach(pl, v, frames)) {
    // trop haut ou trop longtemps en l'air : il revient à son dernier appui
    const { x, y, z, low } = pl.foot;
    pl.foot.t = 0;
    Object.assign(pl, { x, y, z, low });
    return { x, y, z, low: !!low };
  }
  pl.budget -= d;
  judgePace(pl, v, frames);
  pl.x = v.x;
  pl.y = v.y;
  pl.a = v.a;
  pl.moving = v.moving;
  pl.low = v.low;
  pl.z = v.z || 0;
  recordTrail(pl, S.time, v.x, v.y, feetOf(pl));
  return null;
}

/**
 * Il court ou il marche : les gardes des missions s'en méfient. Jugé sur la vitesse des déplacements acceptés, pas
 * sur ce qu'annonce le navigateur ; à bord, sans compter celle du bateau.
 */
function judgePace(pl, v, frames) {
  if (frames <= 0) return;
  const b = boatUnder(v.x, v.y),
    dx = v.x - pl.x - (b ? b.dir * b.speed * frames : 0),
    pace = Math.hypot(dx, v.y - pl.y) / frames;
  pl.pace = (pl.pace || 0) + (Math.min(pace, 5) - (pl.pace || 0)) * Math.min(1, frames / 12);
  pl.cmd.run = v.moving && pl.pace > RUN_PACE;
}

/** Temps écoulé depuis le message précédent du joueur, en images à 60 i/s (voir LEAD). */
function elapsed(pl, t, now) {
  const server = now - pl.movedAt;
  pl.movedAt = now;
  if (!Number.isFinite(t)) return server / 16.667;
  const client = pl.sentAt === undefined ? server : Math.min(1000, Math.max(0, t - pl.sentAt));
  pl.sentAt = Math.max(pl.sentAt ?? t, t);
  pl.lead = (pl.lead ?? 0) + client - server;
  const over = Math.max(0, pl.lead - LEAD);
  pl.lead = Math.max(-LAG, pl.lead - over);
  return (client - over) / 16.667;
}

/** Aller-retour réseau mesuré par le serveur (ms) : il règle de combien juger les tirs du joueur dans le passé. */
function setPing(pl, rtt) {
  pl.rtt = pl.rtt === undefined ? rtt : pl.rtt * 0.7 + rtt * 0.3;
  pl.rewind = rewindOf(pl.rtt, INTERP_DELAY + PATCH_DELAY);
}

/** Éliminations depuis le dernier appel, à annoncer à tous. */
function takeKills() {
  const k = kills;
  kills = [];
  return k;
}

/**
 * Touche F : `want` dit si le joueur veut être en voiture (et non « inverser »), pour qu'un message répété
 * ou rejoué ne le fasse pas ressortir aussitôt. Renvoie ce qui a changé pour son navigateur, ou null.
 */
function carAction(pl, want) {
  if (want === !!pl.car) return null;
  const before = pl.car;
  vehicleAction(pl);
  const c = pl.car;
  if (want !== !!c) return null; // pas de voiture assez près
  if (before) before.accepted = null;
  if (c) {
    c.accepted = null;
    return { id: c.id, x: c.x, y: c.y, a: c.a, vx: c.vx, vy: c.vy };
  }
  return { id: 0, x: pl.x, y: pl.y, a: pl.a };
}

/** Instantané de la ville autour du joueur, depuis son précédent, avec son état et les effets proches. */
function snapshot(pl, t) {
  const P = posOf(pl),
    m = snapshotFor(pl.view, P, S, BOATS, t, pl);
  m.me = personalOf(pl);
  addShared(m, pl, P, S);
  m.fx = fxFor(fx, P, pl);
  return m;
}

/** Après l'envoi des instantanés à tous les joueurs : les effets ont été distribués. */
function clearFx() {
  fx = [];
}

/** Commandes du joueur reçues avec sa position : tir, point visé et arme choisie (parmi celles qu'il a). */
function commandFromClient(pl, v) {
  const cmd = pl.cmd;
  cmd.fire = v.fire;
  cmd.use = v.use;
  cmd.aimHeld = v.aimHeld;
  cmd.look = v.aim > 0;
  cmd.up = v.up;
  cmd.lookX = pl.x + Math.cos(pl.a) * v.aim;
  cmd.lookY = pl.y + Math.sin(pl.a) * v.aim;
  if (Object.hasOwn(pl.owned, v.weapon) && pl.owned[v.weapon]) pl.weapon = v.weapon;
  hold(pl, v.item);
}

/** Achat dans la boutique devant laquelle le serveur voit le joueur (et non celle qu'il prétend). */
function buy(pl, i, l, now = false) {
  const sh = pl.over ? null : nearDoor(pl);
  if (!sh) return { ok: false, msg: 'Approche-toi du comptoir.' };
  return purchase(pl, sh, i, l, { now });
}

/** Action d'un joueur (touches, menus) : refusée s'il est mort ou arrêté. */
function action(pl, name, arg) {
  if (pl.over) return null;
  return runAction(pl, name, arg);
}

/** Joueur coupé du réseau : il ne garde pas le doigt sur la gâchette en attendant de revenir. */
function idle(pl) {
  pl.cmd.fire = pl.cmd.use = pl.cmd.aimHeld = pl.cmd.run = false;
}

/**
 * Le navigateur a tout oublié (reconnexion, instantané perdu) : on lui renverra toute la ville autour de lui,
 * au plus une fois par seconde (un instantané complet pèse ~16 Ko).
 */
function resetView(pl) {
  const now = performance.now();
  if (now - (pl.syncAt || -Infinity) < 1000) return;
  pl.syncAt = now;
  pl.view = makeView();
  pl.sharedSent = null;
  pl.assetsSent = null;
  pl.liveSent = null;
}

/**
 * Bourse et taux directeur, gardés entre deux redémarrages du serveur : sans eux, chaque déploiement remettait
 * les cours à leur prix de référence et les actions achetées plus haut perdaient d'un coup.
 */
const marketState = () => (S.market ? { price: S.market.price, rate: S.rate } : null);
function restoreMarket(o) {
  if (!o || typeof o !== 'object') return;
  const price = o.price && typeof o.price === 'object' ? o.price : {};
  S.marketSaved = Object.fromEntries(
    COMPANIES.filter((c) => Number.isFinite(price[c.id]) && price[c.id] >= 0.01 && price[c.id] <= 1e7).map(
      (c) => [c.id, price[c.id]],
    ),
  );
  S.market = null;
  S.rate = Number.isFinite(o.rate) && o.rate >= 0.005 && o.rate <= 0.09 ? o.rate : RATE0;
}

export {
  FOOT_MAX,
  marketState,
  restoreMarket,
  action,
  addPlayer,
  buy,
  carAction,
  census,
  clearFx,
  commandFromClient,
  idle,
  leaving,
  moveFromClient,
  removePlayer,
  resetView,
  setPing,
  snapshot,
  takeKills,
  takeSlowest,
  tick,
};
