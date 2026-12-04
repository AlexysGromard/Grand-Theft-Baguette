// La ville du serveur : la même simulation qu'en solo (src/), qui tourne ici pour tous les joueurs.
// Chaque navigateur calcule les déplacements de son joueur ; le serveur les vérifie et décide de tout le reste.
import { on } from '../src/core/events.js';
import { S, makePlayer, posOf } from '../src/core/state.js';
import { nearDoor, vehicleAction } from '../src/entities/player.js';
import { advance, respawnWorld } from '../src/game/update.js';
import { collectFx, fxFor, soundFx } from '../src/net/fx.js';
import { personalOf } from '../src/net/personal.js';
import { makeView, snapshotFor } from '../src/net/snapshot.js';
import { BOATS } from '../src/systems/boats.js';
import { purchase } from '../src/systems/shops.js';
import { insideSolid } from '../src/world/city.js';

// vitesse max à pied (course, unités par image à 60 i/s), avec de la marge pour la gigue du réseau
const FOOT_MAX = 3.3 * 1.3;
const SLACK = 24; // arrondis, poussée d'une voiture, collisions
// en voiture : vitesse max du modèle, avec de quoi encaisser un rebond ou une poussée (choc, fourgon)
const CAR_MARGIN = 1.6;
const MAX_ELAPSED = 500; // ms : on ne « capitalise » pas de distance en restant immobile pour se téléporter ensuite

S.players.length = 0; // pas de joueur local sur le serveur
S.running = true;
respawnWorld();

// effets apparus depuis le dernier instantané (tirs, sons, explosions...), vidés à chaque envoi
let fx = [];
on('sfx', (name, args, at) => {
  const e = soundFx(name, args, at);
  if (e) fx.push(e);
});
on('explosion', (x, y) => fx.push(['b', Math.round(x * 4), Math.round(y * 4)]));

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

function addPlayer() {
  const pl = makePlayer();
  pl.remote = true;
  pl.view = makeView();
  pl.movedAt = performance.now();
  S.players.push(pl);
  return pl;
}

function removePlayer(pl) {
  const i = S.players.indexOf(pl);
  if (i >= 0) S.players.splice(i, 1);
  if (pl.car) {
    pl.car.player = false;
    pl.car.driver = false;
    pl.car = null;
  }
}

/**
 * Position envoyée par le navigateur du joueur. Acceptée si elle est atteignable depuis la dernière position
 * connue ; sinon refusée, et le serveur renvoie la sienne (renvoie alors { x, y, a, car }).
 */
function moveFromClient(pl, v) {
  const now = performance.now(),
    frames = Math.min(MAX_ELAPSED, now - pl.movedAt) / 16.667;
  pl.movedAt = now;
  if (pl.over) return null; // mort ou arrêté : le serveur décide où il réapparaît
  const c = pl.car;
  if (c) {
    const d = Math.hypot(v.x - c.x, v.y - c.y);
    if (d > c.m.max * CAR_MARGIN * frames + SLACK || insideSolid(v.x, v.y, false, v.low))
      return { x: c.x, y: c.y, a: c.a, car: c.id };
    c.x = pl.x = v.x;
    c.y = pl.y = v.y;
    c.a = v.a;
    c.vx = v.vx;
    c.vy = v.vy;
    c.fwd = v.vx * Math.cos(v.a) + v.vy * Math.sin(v.a);
    c.low = v.low;
    return null;
  }
  const d = Math.hypot(v.x - pl.x, v.y - pl.y);
  // l'eau est permise : sur un bateau, on est au-dessus de la Seine (au pire, un tricheur marche sur l'eau)
  if (d > FOOT_MAX * frames + SLACK || insideSolid(v.x, v.y, true, v.low)) return { x: pl.x, y: pl.y };
  pl.x = v.x;
  pl.y = v.y;
  pl.a = v.a;
  pl.moving = v.moving;
  pl.low = v.low;
  return null;
}

/**
 * Touche F : `want` dit si le joueur veut être en voiture (et non « inverser »), pour qu'un message répété
 * ou rejoué ne le fasse pas ressortir aussitôt. Renvoie ce qui a changé pour son navigateur, ou null.
 */
function carAction(pl, want) {
  if (want === !!pl.car) return null;
  vehicleAction(pl);
  const c = pl.car;
  if (want !== !!c) return null; // pas de voiture assez près
  if (c) return { id: c.id, x: c.x, y: c.y, a: c.a, vx: c.vx, vy: c.vy };
  return { id: 0, x: pl.x, y: pl.y, a: pl.a };
}

/** Instantané de la ville autour du joueur, depuis son précédent, avec son état et les effets proches. */
function snapshot(pl, t) {
  const P = posOf(pl),
    m = snapshotFor(pl.view, P, S, BOATS, t);
  m.me = personalOf(pl);
  m.fx = fxFor(fx, P, pl);
  return m;
}

/** Après l'envoi des instantanés à tous les joueurs : les effets ont été distribués. */
function clearFx() {
  fx = [];
}

/** Commandes du joueur reçues avec sa position : tir et arme choisie (seulement parmi celles qu'il a). */
function commandFromClient(pl, v) {
  pl.cmd.fire = v.fire;
  if (Object.hasOwn(pl.owned, v.weapon) && pl.owned[v.weapon]) pl.weapon = v.weapon;
}

/** Achat dans la boutique devant laquelle le serveur voit le joueur (et non celle qu'il prétend). */
function buy(pl, i) {
  const sh = pl.over ? null : nearDoor(pl);
  if (!sh) return { ok: false, msg: 'Approche-toi du comptoir.' };
  return purchase(pl, sh, i);
}

/** Joueur coupé du réseau : il ne garde pas le doigt sur la gâchette en attendant de revenir. */
function idle(pl) {
  pl.cmd.fire = false;
}

/** Après une reconnexion, le navigateur a tout oublié : on lui renverra toute la ville autour de lui. */
function resetView(pl) {
  pl.view = makeView();
}

export {
  addPlayer,
  buy,
  carAction,
  clearFx,
  commandFromClient,
  idle,
  moveFromClient,
  removePlayer,
  resetView,
  snapshot,
  takeSlowest,
  tick,
};
