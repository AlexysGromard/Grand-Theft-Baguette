// Protocole du multijoueur, partagé par le navigateur et le serveur (pur : ni DOM ni three.js).
import { sanitizeName } from '../game/saveFormat.js';
import { WORLD } from '../world/layout.js';

const ROOM = 'paris';
const MAX_PLAYERS = 10;
const SEND_HZ = 15;
// retard d'affichage des autres joueurs : il faut toujours deux états reçus pour interpoler entre eux
const INTERP_DELAY = 110;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const MODEL_RE = /^[a-z0-9]{1,12}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const WEAPON_RE = /^[a-z]{1,12}$/;
const MAX_SPEED = 20;

/** Pseudo propre, ou un nom par défaut. */
function playerName(raw) {
  return sanitizeName(raw) || 'Anonyme';
}

/** Pseudo libre parmi `taken` : « Zoé », puis « Zoé 2 »... pour qu'on ne puisse pas se faire passer pour un autre. */
function uniqueName(name, taken) {
  const used = new Set(Array.from(taken, (n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const base = Array.from(name).slice(0, 13).join('');
  for (let i = 2; ; i++) {
    const n = `${base} ${i}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

/**
 * État envoyé par un joueur, nettoyé avant d'être relayé aux autres. Renvoie null si le message est
 * inutilisable. Le modèle de véhicule et l'arme ne sont vérifiés que sur leur forme : le client qui
 * affiche retombe sur une valeur connue s'il ne les reconnaît pas.
 */
function sanitizeState(m) {
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return null;
  if (!num(m.t) || !num(m.x) || !num(m.y) || !num(m.a)) return null;
  const clamp = (v) => Math.min(WORLD, Math.max(0, v));
  const a = Math.atan2(Math.sin(m.a), Math.cos(m.a));
  const car = typeof m.car === 'string' && MODEL_RE.test(m.car) ? m.car : '';
  // vitesse de la voiture (unités par image) : bornée, la plus rapide dépasse à peine 10
  const speed = (v) => (num(v) ? Math.min(MAX_SPEED, Math.max(-MAX_SPEED, v)) : 0);
  return {
    t: m.t,
    x: clamp(m.x),
    y: clamp(m.y),
    a,
    car,
    color: car && typeof m.color === 'string' && COLOR_RE.test(m.color) ? m.color : '',
    weapon: typeof m.weapon === 'string' && WEAPON_RE.test(m.weapon) ? m.weapon : 'fists',
    moving: m.moving === true,
    fire: m.fire === true,
    dead: m.dead === true,
    low: m.low === true, // sur un quai bas
    vx: speed(m.vx),
    vy: speed(m.vy),
  };
}

export { INTERP_DELAY, MAX_PLAYERS, ROOM, SEND_HZ, playerName, sanitizeState, uniqueName };
