// Connexion au serveur de jeu : envoi de l'état du joueur, réception et lissage des autres joueurs.
import { S, player, pp } from '../core/state.js';
import { MODELS, makeCar } from '../entities/vehicles.js';
import { WEAP } from '../entities/player.js';
import { toast } from '../game/objectives.js';
import { INTERP_DELAY, ROOM, SEND_HZ } from './protocol.js';
import { Track } from './interp.js';

// couleurs de maillot des autres joueurs (le joueur local garde sa marinière)
const PALETTE = [
  '#e74c3c',
  '#27ae60',
  '#f1c40f',
  '#8e44ad',
  '#e67e22',
  '#16a085',
  '#d35400',
  '#2980b9',
  '#c2185b',
];
const SKINS = ['#f1c9a5', '#e0ac80', '#c68863', '#8d5a3b'];

const remotes = new Map();
let room = null;
let lastSend = 0;
let usedColors = 0;

// en dev, Vite relaie /ws vers le serveur local ; en ligne, c'est le proxy du VPS
const endpoint = () => `${location.protocol}//${location.host}/ws`;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

function snapshotOf(p) {
  return {
    t: p.t,
    x: p.x,
    y: p.y,
    a: p.a,
    car: p.car,
    color: p.color,
    weapon: p.weapon,
    moving: p.moving,
    dead: p.dead,
    low: p.low,
  };
}

function addRemote(p, id, cb) {
  const col = PALETTE[usedColors++ % PALETTE.length];
  const r = {
    id,
    name: p.name,
    color: col,
    look: {
      type: 'player',
      shirt: col,
      skin: SKINS[usedColors % SKINS.length],
      pants: '#1f2a44',
      hat: 'beret',
    },
    track: new Track(),
    view: null,
    walk: 0,
    car: null,
  };
  remotes.set(id, r);
  const push = () => r.track.push(snapshotOf(p), performance.now());
  if (p.t) push();
  cb.onChange(p, push);
}

/** Rejoint la partie en ligne. Rejette avec un message lisible par le joueur. */
async function joinOnline(name) {
  // chargé à la demande : le solo n'a pas à télécharger le client réseau
  const { Callbacks, Client } = await import('@colyseus/sdk');
  try {
    room = await withTimeout(new Client(endpoint()).joinById(ROOM, { name }), 8000);
  } catch (err) {
    room = null;
    const full = /locked|full/i.test(err?.message || '');
    throw new Error(
      full ? 'La partie est pleine (10 joueurs), réessaie plus tard.' : 'Serveur de jeu injoignable.',
      { cause: err },
    );
  }
  const cb = Callbacks.get(room);
  cb.onAdd('players', (p, id) => {
    if (id !== room.sessionId) addRemote(p, id, cb);
  });
  cb.onRemove('players', (p, id) => {
    if (remotes.has(id)) toast(`${remotes.get(id).name} a quitté la partie`);
    remotes.delete(id);
  });
  room.onDrop(() => toast('Connexion perdue, reconnexion...'));
  room.onReconnect(() => toast('Reconnecté !'));
  room.onLeave(() => {
    remotes.clear();
    room = null;
    toast('Déconnecté du serveur de jeu');
  });
}

/** Envoie l'état du joueur local, au rythme du protocole. */
function sendState(now) {
  // pendant une reconnexion, le socket n'est pas ouvert : un envoi lèverait une erreur à chaque image
  if (!room?.connection.isOpen || now - lastSend < 1000 / SEND_HZ - 2) return;
  lastSend = now;
  const P = pp(),
    car = player.car;
  room.send('s', {
    t: now,
    x: P.x,
    y: P.y,
    a: P.a,
    car: car ? car.model : '',
    color: car ? car.color : '',
    weapon: player.weapon,
    moving: car ? Math.hypot(car.vx, car.vy) > 0.05 : player.moving,
    dead: S.over?.type === 'dead',
    low: !!P.low,
  });
}

/** Position affichée de chaque joueur distant, recalculée une fois par image. */
function updRemotes(now, dt) {
  for (const r of remotes.values()) {
    const s = r.track.sample(now, INTERP_DELAY);
    if (!s) continue;
    if (!WEAP.includes(s.weapon)) s.weapon = 'fists';
    if (s.car) {
      // Object.hasOwn : un nom comme « constructor » viendrait sinon du prototype et ferait planter l'affichage
      const model = Object.hasOwn(MODELS, s.car) ? s.car : 'clio';
      if (!r.car || r.car.model !== model || (s.color && r.car.color !== s.color)) {
        r.car = makeCar(model, s.x, s.y, s.a, s.color || undefined);
        r.car.driver = true;
      }
      const c = r.car,
        moved = Math.hypot(s.x - c.x, s.y - c.y);
      c.wheelSpin = (c.wheelSpin || 0) + moved / 3.6; // roue de rayon ~3.6
      c.x = s.x;
      c.y = s.y;
      c.a = s.a;
      c.low = s.low;
    } else r.car = null;
    if (s.moving && !s.car) r.walk += dt;
    r.view = s;
  }
}

export { joinOnline, remotes, sendState, updRemotes };
