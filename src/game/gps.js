// GPS : repère posé sur la grande carte (ou livraison en cours), itinéraire recalculé en continu, consignes vocales.
import { gpsSay } from '../audio/radio.js';
import { S, player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { findRoute, nextTurn, snapToRoad } from '../world/gps.js';
import { UNITS_PER_METER } from '../world/layout.js';
import { toast } from './objectives.js';

const RECALC_FRAMES = 12; // l'itinéraire suit le joueur : recalcul ~5 fois par seconde
const ANNOUNCE_AT = 650; // distance (unités du monde) à laquelle on annonce le prochain virage
const ARRIVED = 60;

/** État lu par la minimap, la grande carte et le rendu 3D. `version` change à chaque nouvel itinéraire. */
const gps = { waypoint: null, route: null, turn: null, version: 0 };
let recalc = 0,
  announced = null,
  lastKind = null;

const meters = (d) => d / UNITS_PER_METER;
const roundMeters = (d) => Math.max(10, Math.round(meters(d) / 10) * 10);

function setWaypoint(x, y) {
  const p = snapToRoad(x, y);
  gps.waypoint = { x: p.x, y: p.y };
  announced = null;
  refreshRoute(); // tout de suite : la grande carte (jeu en pause) doit afficher le trajet
}
function clearWaypoint() {
  gps.waypoint = null;
  refreshRoute();
}

/** Recalcule l'itinéraire vers la destination active (ou l'efface s'il n'y en a plus). */
function refreshRoute() {
  const t = gpsTarget(),
    P = pp();
  recalc = RECALC_FRAMES;
  lastKind = t && t.kind;
  gps.route = t
    ? { ...findRoute(P.x, P.y, t.x, t.y, !player.car), to: { x: t.x, y: t.y }, kind: t.kind }
    : null;
  gps.turn = gps.route && nextTurn(gps.route.road, P.x, P.y);
  gps.version++;
}

/** Destination active : le repère du joueur en priorité, sinon la livraison du grec. */
function gpsTarget() {
  if (gps.waypoint) return { ...gps.waypoint, kind: 'waypoint' };
  if (S.job) return { x: S.job.x, y: S.job.y, kind: 'job' };
  return null;
}

function updGps(dt) {
  const t = gpsTarget(),
    P = pp();
  if (!t) {
    if (gps.route) {
      gps.route = gps.turn = null;
      gps.version++;
    }
    return;
  }
  if (t.kind === 'waypoint' && hyp(t.x - P.x, t.y - P.y) < ARRIVED) {
    clearWaypoint(); // repasse sur la livraison s'il y en a une
    toast('📍 Vous êtes arrivé à destination.');
    if (player.car) gpsSay('Vous êtes arrivé.');
    return;
  }
  recalc -= dt;
  if (recalc <= 0 || t.kind !== lastKind || !gps.route) refreshRoute();
  else gps.turn = nextTurn(gps.route.road, P.x, P.y);

  // consigne vocale, une seule fois par virage, seulement en voiture
  const turn = gps.turn;
  if (player.car && turn.dir !== 'arrivée' && turn.dist < ANNOUNCE_AT && turn.dist > 90) {
    const key = `${Math.round(turn.at.x)},${Math.round(turn.at.y)}`;
    if (announced !== key) {
      announced = key;
      gpsSay(`Dans ${roundMeters(turn.dist)} mètres, tournez à ${turn.dir}.`);
    }
  }
}

/** Texte court de la prochaine consigne, pour le HUD : « ↱ 250 m ». */
function gpsHint() {
  const t = gps.turn;
  if (!t) return '';
  const icon = t.dir === 'droite' ? '↱' : t.dir === 'gauche' ? '↰' : '🏁';
  return `${icon} ${Math.round(meters(t.dist))} m`;
}

export { clearWaypoint, gps, gpsHint, setWaypoint, updGps };
