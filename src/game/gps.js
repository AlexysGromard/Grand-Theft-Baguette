// GPS : repère posé sur la grande carte, joueur à rejoindre ou livraison en cours, itinéraire recalculé en
// continu, consignes vocales.
import { gpsSay } from '../audio/radio.js';
import { GPS_ARRIVED, gpsLine } from '../audio/radioScript.js';
import { S, player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { remotes } from '../net/client.js';
import { findRoute, nextTurn, snapToRoad } from '../world/gps.js';
import { offMap } from '../world/interiors.js';
import { UNITS_PER_METER } from '../world/layout.js';
import { toast } from './objectives.js';
import { streetPos } from '../systems/homes.js';

const RECALC_FRAMES = 12; // l'itinéraire suit le joueur : recalcul ~5 fois par seconde
const ANNOUNCE_AT = 650; // distance (unités du monde) à laquelle on annonce le prochain virage
const ARRIVED = 60;
const JOINED = 25 * UNITS_PER_METER; // un joueur bouge : on l'a rejoint quand on le voit à côté

const ROUTE_COLOR = { waypoint: '#c58cff', job: '#2ee86b', player: '#36c5f0' };

/**
 * État lu par la minimap, la grande carte et le rendu 3D. `follow` : id du joueur en ligne à rejoindre.
 * `version` change à chaque nouvel itinéraire.
 */
const gps = { waypoint: null, follow: null, route: null, turn: null, version: 0 };
let recalc = 0,
  announced = null,
  lastKind = null;

const meters = (d) => d / UNITS_PER_METER;

/** Distance lisible : « 350 m », « 1,2 km ». */
function distText(d) {
  const m = meters(d);
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Repère GPS ; `label` : nom du lieu visé, s'il y en a un. */
function setWaypoint(x, y, label = '') {
  const p = snapToRoad(x, y);
  gps.waypoint = { x: p.x, y: p.y, label };
  gps.follow = null;
  announced = null;
  refreshRoute(); // tout de suite : la grande carte (jeu en pause) doit afficher le trajet
}
/** GPS vers un lieu de la carte ({ x, y, label }), annoncé par un toast. */
function goToPlace(p, how = '') {
  setWaypoint(p.x, p.y, p.label);
  toast(`📍 GPS vers ${p.label}${how}`);
}
/** Guide vers un joueur en ligne (l'itinéraire suit ses déplacements), ou coupe le GPS si on le suivait déjà. */
function toggleFollow(id) {
  if (gps.follow === id) {
    clearWaypoint();
    return toast('📍 GPS coupé');
  }
  const r = remotes.get(id);
  if (!r) return;
  gps.follow = id;
  gps.waypoint = null;
  announced = null;
  refreshRoute();
  toast(`📍 GPS vers ${r.name}`);
}
function clearWaypoint() {
  gps.waypoint = gps.follow = null;
  refreshRoute();
}

/** Recalcule l'itinéraire vers la destination active (ou l'efface s'il n'y en a plus). */
function refreshRoute() {
  const t = gpsTarget(),
    P = streetPos(pp());
  recalc = RECALC_FRAMES;
  lastKind = t && t.kind;
  gps.route = t
    ? { ...findRoute(P.x, P.y, t.x, t.y, !player.car), to: { x: t.x, y: t.y }, kind: t.kind }
    : null;
  gps.turn = gps.route && nextTurn(gps.route.road, P.x, P.y);
  gps.version++;
}

/** Destination active : le repère ou le joueur choisi en priorité, sinon la livraison du grec. */
function gpsTarget() {
  if (gps.waypoint) return { ...gps.waypoint, kind: 'waypoint' };
  const v = gps.follow && remotes.get(gps.follow)?.view;
  if (v) return { x: v.x, y: v.y, kind: 'player' };
  // dans un monument, ou sur le quai avec le tableau, pas d'itinéraire : le repère à l'écran et sur la carte suffit
  const j = S.job;
  if (j && !offMap(j.x, j.y) && !(j.kind === 'joconde' && pp().low)) return { x: j.x, y: j.y, kind: 'job' };
  return null;
}

function updGps(dt) {
  const friend = gps.follow && remotes.get(gps.follow);
  if (gps.follow && !friend) {
    clearWaypoint();
    toast('📍 GPS coupé');
  }
  const t = gpsTarget(),
    P = streetPos(pp());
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
    if (player.car) gpsSay(GPS_ARRIVED);
    return;
  }
  if (t.kind === 'player' && hyp(t.x - P.x, t.y - P.y) < JOINED) {
    clearWaypoint();
    toast(`👥 Tu as rejoint ${friend.name}`);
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
      gpsSay(gpsLine(meters(turn.dist), turn.dir));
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

export { ROUTE_COLOR, clearWaypoint, distText, goToPlace, gps, gpsHint, setWaypoint, toggleFollow, updGps };
