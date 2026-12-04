// La ville du serveur : la même simulation qu'en solo (src/), qui tourne ici pour tous les joueurs.
// Chaque navigateur calcule les déplacements de son joueur ; le serveur les vérifie et décide de tout le reste.
import { S, makePlayer, posOf } from '../src/core/state.js';
import { advance, respawnWorld } from '../src/game/update.js';
import { makeView, snapshotFor } from '../src/net/snapshot.js';
import { BOATS } from '../src/systems/boats.js';
import { insideSolid } from '../src/world/city.js';

// vitesse max à pied (course, unités par image à 60 i/s), avec de la marge pour la gigue du réseau
const FOOT_MAX = 3.3 * 1.3;
const SLACK = 24; // arrondis, poussée d'une voiture, collisions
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
 * connue ; sinon refusée, et le serveur renvoie la sienne (renvoie alors { x, y }).
 */
function moveFromClient(pl, v) {
  const now = performance.now(),
    frames = Math.min(MAX_ELAPSED, now - pl.movedAt) / 16.667;
  pl.movedAt = now;
  if (pl.over) return null; // mort ou arrêté : le serveur décide où il réapparaît
  if (pl.car) return null; // en voiture : étape suivante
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

/** Instantané de la ville autour du joueur, depuis son précédent. */
function snapshot(pl, t) {
  return snapshotFor(pl.view, posOf(pl), S, BOATS, t);
}

/** Après une reconnexion, le navigateur a tout oublié : on lui renverra toute la ville autour de lui. */
function resetView(pl) {
  pl.view = makeView();
}

export { addPlayer, moveFromClient, removePlayer, resetView, snapshot, takeSlowest, tick };
