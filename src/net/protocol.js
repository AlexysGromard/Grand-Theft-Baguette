// Protocole du multijoueur, partagé par le navigateur et le serveur (pur : ni DOM ni three.js).
import { sanitizeName } from '../game/saveFormat.js';
import { WORLD } from '../world/layout.js';
import { offMap } from '../world/interiors.js';

const ROOM = 'paris';
const MAX_PLAYERS = 10;
const SEND_HZ = 15;
// retard d'affichage des autres joueurs : il faut toujours deux états reçus pour interpoler entre eux
const INTERP_DELAY = 110;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const MODEL_RE = /^[a-z0-9]{1,12}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const WEAPON_RE = /^[a-z][a-z0-9]{0,11}$/; // frf2, aa52 : des chiffres aussi
const ITEM_RE = /^[a-z]{1,16}$/;
const MAX_SPEED = 20;
const MAX_Z = 400; // hauteur des pieds : bien plus que le plus haut des sauts
const MAX_UP = 1.55; // presque à la verticale
const MAX_AIM = 2500; // au-delà, aucune arme ne porte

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
  // dans Notre-Dame ou un appartement, on est hors de la carte (voir world/interiors.js)
  const inside = offMap(m.x, m.y),
    clamp = (v) => (inside ? v : Math.min(WORLD, Math.max(0, v)));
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
    use: m.use === true, // E maintenue (action d'une étape de mission)
    aimHeld: m.aimHeld === true, // arme braquée (clic droit ou LT)
    // distance du point visé, pour les armes de jet (0 : le joueur ne vise pas)
    aim: num(m.aim) ? Math.min(MAX_AIM, Math.max(0, m.aim)) : 0,
    // montée du tir, en radians (null : vue du dessus, on ne vise pas en hauteur)
    up: num(m.up) ? Math.min(MAX_UP, Math.max(-MAX_UP, m.up)) : null,
    dead: m.dead === true,
    low: m.low === true, // sur un quai bas
    // aliment tenu en main (vérifié par le serveur contre le sac)
    item: typeof m.item === 'string' && ITEM_RE.test(m.item) ? m.item : '',
    z: !car && num(m.z) ? Math.min(MAX_Z, Math.max(0, m.z)) : 0, // pieds au-dessus du sol (saut)
    door: Number.isInteger(m.door) ? m.door & 0xffff : 0, // compteur de portes ouvertes, pour le geste
    vx: speed(m.vx),
    vy: speed(m.vy),
  };
}

/**
 * Valeur simple venue du réseau : null, booléen, nombre fini, texte court, ou tableau et objet de ces valeurs
 * (profondeur et taille bornées). Tout le reste devient null : à l'action ou à l'écran de juger le contenu.
 */
function readPlain(v, depth, maxStr, maxLen) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.length <= maxStr ? v : null;
  if (typeof v !== 'object' || depth <= 0) return null;
  if (Array.isArray(v)) {
    if (v.length > maxLen) return null;
    return v.map((x) => readPlain(x, depth - 1, maxStr, maxLen));
  }
  const keys = Object.keys(v);
  if (keys.length > maxLen) return null;
  const o = {};
  for (const k of keys) if (/^[a-zA-Z]\w{0,23}$/.test(k)) o[k] = readPlain(v[k], depth - 1, maxStr, maxLen);
  return o;
}
/** Argument d'une action envoyé par un navigateur. */
const readArg = (v) => readPlain(v, 2, 80, 16);
/** Réponse du serveur à une action. */
const readAnswer = (v) => readPlain(v, 4, 600, 64);

const CHAT_MAX = 140;
// caractères de contrôle et d'inversion de sens d'écriture : ils servent à maquiller un message
// eslint-disable-next-line no-control-regex
const CHAT_BAD = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;
/** Texte d'un message entre joueurs, ou null s'il est vide ou trop long. */
function readChat(v) {
  if (typeof v !== 'string' || v.length > CHAT_MAX * 4) return null;
  const s = v.replace(CHAT_BAD, ' ').replace(/\s+/g, ' ').trim();
  return s && Array.from(s).length <= CHAT_MAX ? s : null;
}

// voix d'un appel : des paquets Opus de 20 ms, envoyés par trois (moins de messages par seconde)
const VOICE_BATCH = 3;
const VOICE_PACKET_MAX = 400; // octets : bien plus qu'un paquet Opus de 20 ms à 24 kbit/s (~60)
/** Paquets de voix reçus du réseau, ou null s'ils n'en ont pas la forme. */
function readVoice(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > VOICE_BATCH * 2) return null;
  return v.every((p) => p instanceof Uint8Array && p.length > 0 && p.length <= VOICE_PACKET_MAX) ? v : null;
}
const CALL_OPS = ['ring', 'accept', 'end', 'busy', 'gone', 'missed'];

export {
  CALL_OPS,
  CHAT_MAX,
  INTERP_DELAY,
  MAX_PLAYERS,
  ROOM,
  SEND_HZ,
  playerName,
  readAnswer,
  readArg,
  readChat,
  readVoice,
  sanitizeState,
  uniqueName,
  VOICE_BATCH,
};
