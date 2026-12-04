// La ville du serveur : la même simulation qu'en solo (src/), qui tourne ici pour tous les joueurs.
// Chaque navigateur calcule les déplacements de son joueur ; le serveur les vérifie et décide de tout le reste.
import { S, makePlayer, posOf } from '../src/core/state.js';
import { vehicleAction } from '../src/entities/player.js';
import { advance, respawnWorld } from '../src/game/update.js';
import { makeView, snapshotFor } from '../src/net/snapshot.js';
import { BOATS } from '../src/systems/boats.js';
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

let last = performance.now();
let slowest = 0;
/** Fait avancer la ville ; elle reste figée tant que personne n'est connecté. */
function tick() {
  const now = performance.now(),
    dt = Math.min(4, (now - last) / 16.667);
  last = now;
  if (!S.players.length) return;
  advance(dt);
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

/** Instantané de la ville autour du joueur, depuis son précédent. */
function snapshot(pl, t) {
  return snapshotFor(pl.view, posOf(pl), S, BOATS, t);
}

/** Après une reconnexion, le navigateur a tout oublié : on lui renverra toute la ville autour de lui. */
function resetView(pl) {
  pl.view = makeView();
}

export { addPlayer, carAction, moveFromClient, removePlayer, resetView, snapshot, takeSlowest, tick };
