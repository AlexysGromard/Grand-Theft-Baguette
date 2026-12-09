// Connexion au serveur de jeu : envoi de l'état du joueur, réception et lissage des autres joueurs.
import { emit } from '../core/events.js';
import { S, player, pp } from '../core/state.js';
import { MODELS, makeCar } from '../entities/vehicles.js';
import { WEAP, WLABEL } from '../entities/player.js';
import { toast } from '../game/objectives.js';
import { INTERP_DELAY, ROOM, SEND_HZ } from './protocol.js';
import { Track } from './interp.js';
import { applySnapshot, releaseCar, resetMirror, takeCar } from './mirror.js';
import { CALL_OPS, readAnswer, readChat, readVoice } from './protocol.js';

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
// fil des éliminations : { s: texte, t: heure locale d'arrivée (ms) }
const feed = [];
const FEED_MS = 8000;
let room = null;
let lastSend = 0;
let lastCarAsk = 0;
let lastSync = 0;
let firing = false; // un clic bref entre deux envois compte quand même
let usedColors = 0;

// en dev, Vite relaie /ws vers le serveur local ; en ligne, c'est le proxy du VPS
const endpoint = () => `${location.protocol}//${location.host}/ws`;

/**
 * Connexion avec délai maximal. Une connexion qui aboutit après le délai est refermée aussitôt : sinon elle
 * occuperait une place avec un joueur fantôme que plus rien ne pilote.
 */
function joinWithTimeout(promise, ms) {
  let late = false;
  promise.then(
    (r) => late && r.leave(true),
    () => {},
  );
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => {
        late = true;
        reject(new Error('timeout'));
      }, ms),
    ),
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
    act: Number.isInteger(p.act) ? p.act : 0,
    hit: Number.isInteger(p.hit) ? p.hit : 0,
  };
}

function addRemote(p, id, cb) {
  const col = PALETTE[usedColors++ % PALETTE.length];
  const r = {
    id,
    name: p.name,
    color: col,
    // marinière comme notre héros, béret de la couleur de son nom : on ne le prend pas pour un passant
    look: {
      type: 'player',
      shirt: '#f5f5f5',
      stripes: true,
      skin: SKINS[usedColors % SKINS.length],
      pants: '#1f2a44',
      hat: 'beret',
      hatColor: col,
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

let sdk = null; // client Colyseus, chargé à la demande : le solo n'a pas à le télécharger
let myName = '';
const onlineName = () => myName;
let onlineMode = false; // partie en ligne choisie, même pendant une reconnexion
let leaving = false;
let rejoining = false; // une seule boucle de retour à la fois : jamais deux sessions pour un onglet

/** Ouvre une session : reprise de sa place avec `token` si le serveur la garde encore, sinon nouvelle place. */
async function connect(token) {
  const client = new sdk.Client(endpoint());
  const r = await joinWithTimeout(
    token ? client.reconnect(token) : client.joinById(ROOM, { name: myName }),
    8000,
  );
  if (room || leaving) {
    // une autre connexion a abouti entre-temps, ou l'onglet se ferme
    r.leave(true);
    return;
  }
  // le SDK insiste jusqu'à une minute par défaut ; ~6 s suffisent (la place est gardée 15 s), ensuite
  // rejoin() prend le relais, y compris quand le serveur a redémarré et ne connaît plus notre jeton
  r.reconnection.maxRetries = 5;
  room = r;
  remotes.clear();
  leaveCar(); // nouvelle session : le serveur nous connaît à pied
  resetMirror();
  r.onMessage('w', (m) => {
    const now = performance.now();
    if (applySnapshot(m, now) && now - lastSync > 1000) {
      lastSync = now;
      r.send('sync');
    }
    // sorti de voiture par le serveur (mort, arrestation, éjecté par un autre joueur) : à la place qu'il donne
    if (player.car && m?.me?.car === 0) {
      const { x, y } = m.me;
      if (Number.isFinite(x) && Number.isFinite(y)) leaveCar(x, y);
      else leaveCar();
    }
    emit('personal');
  });
  // le serveur mesure notre ping : on répond tout de suite
  r.onMessage('pi', (n) => {
    if (Number.isInteger(n)) r.send('po', n);
  });
  // élimination d'un joueur par un autre : [tueur, victime, arme]
  r.onMessage('k', (m) => {
    if (!Array.isArray(m) || m.length !== 3 || !m.every((v) => typeof v === 'string' && v.length <= 40))
      return;
    const [killer, victim, how] = m;
    const icon = how === 'car' ? '🚗' : WEAP.includes(how) ? WLABEL[how].split(' ')[0] : '💀';
    feed.push({ s: `${killer}  ${icon}  ${victim}`, t: performance.now() });
    if (feed.length > 5) feed.shift();
  });
  // réponse du vendeur à un achat
  r.onMessage('shop', (m) => {
    if (!m || typeof m !== 'object') return;
    const text = (v) => (typeof v === 'string' && v.length <= 200 ? v : undefined);
    emit('shopAnswer', { ok: m.ok === true, msg: text(m.msg), say: text(m.say), leave: m.leave === true });
  });
  // réponse à une action (requestAction) : chaque écran vérifie ce qu'il en lit
  r.onMessage('ar', (m) => {
    if (!m || typeof m !== 'object' || !pending.has(m.id)) return;
    const resolve = pending.get(m.id);
    pending.delete(m.id);
    resolve(readAnswer(m.r));
  });
  // message privé d'un autre joueur, et accusé de réception des nôtres (ok : false si refusé ou parti)
  r.onMessage('pm', (m) => {
    const text = readChat(m?.text);
    if (!text || typeof m.id !== 'string' || typeof m.from !== 'string' || m.from.length > 40) return;
    emit('pm', { id: m.id, from: m.from, text });
  });
  // appel audio (signalisation) et voix de l'autre pendant l'appel
  r.onMessage('call', (m) => {
    if (!m || typeof m.id !== 'string' || !CALL_OPS.includes(m.op)) return;
    const from = typeof m.from === 'string' && m.from.length <= 40 ? m.from : '';
    emit('call', { id: m.id, op: m.op, from });
  });
  r.onMessage('v', (m) => {
    const frames = readVoice(m);
    if (frames) voiceSink?.(frames);
  });
  r.onMessage('pmr', (m) => {
    if (m && typeof m.to === 'string') emit('pmSent', { to: m.to, ok: m.ok === true });
  });
  // le serveur a refusé notre position (trop loin, dans un mur) : on reprend la sienne
  r.onMessage('pos', (m) => {
    if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    const c = player.car;
    if (m.car !== undefined) {
      if (!c || c.id !== m.car) return;
      c.x = m.x;
      c.y = m.y;
      if (Number.isFinite(m.a)) c.a = m.a;
      c.vx = c.vy = 0;
    } else if (c) return;
    player.x = m.x;
    player.y = m.y;
  });
  r.onMessage('car', (m) => {
    if (!m || !Number.isInteger(m.id) || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    if (m.id === 0) return leaveCar(m.x, m.y);
    if (player.car) return;
    const c = takeCar(m.id);
    // voiture pas encore reçue (très rare) : on en redescend plutôt que de conduire à l'aveugle
    if (!c) return r.send('f', 0);
    const fin = (v) => (Number.isFinite(v) ? v : 0);
    Object.assign(c, { x: m.x, y: m.y, a: fin(m.a), vx: fin(m.vx), vy: fin(m.vy), fwd: 0 });
    c.player = player;
    c.driver = true;
    player.car = c;
    player.x = c.x;
    player.y = c.y;
    emit('vehicleChange', player);
  });
  const cb = sdk.Callbacks.get(r);
  cb.onAdd('players', (p, id) => {
    if (id !== r.sessionId) addRemote(p, id, cb);
  });
  cb.onRemove('players', (p, id) => {
    if (remotes.has(id)) toast(`${remotes.get(id).name} a quitté la partie`);
    remotes.delete(id);
  });
  r.onDrop((code) => {
    console.info(`[GTB] connexion coupée (code ${code}), reconnexion automatique`);
    toast('Connexion perdue, reconnexion...');
  });
  r.onReconnect(() => {
    // le serveur renvoie toute la ville autour de nous ; on repart à pied, lui aussi
    leaveCar();
    r.send('f', 0);
    resetMirror();
    toast('Reconnecté !');
  });
  r.onLeave((code) => {
    if (room !== r) return;
    room = null;
    remotes.clear();
    if (leaving || code === sdk.CloseCode.CONSENTED) return;
    // le SDK ne se reconnecte que sur une coupure réseau : on reprend la main pour les autres cas
    console.info(`[GTB] sorti de la partie (code ${code}), retour automatique`);
    rejoin(r.reconnectionToken, 0);
  });
}

/** Revient dans la partie après une déconnexion, sans intervention du joueur. */
function rejoin(token, attempt) {
  if (attempt === 0) {
    if (rejoining) return;
    rejoining = true;
    toast('Connexion perdue, on te remet dans la partie...');
  }
  setTimeout(
    async () => {
      if (leaving || room) {
        rejoining = false;
        return;
      }
      try {
        await connect(token);
        rejoining = false;
        if (room) toast('De retour en ligne !');
      } catch {
        if (attempt < 20) return rejoin(null, attempt + 1);
        rejoining = false;
        toast('Serveur de jeu injoignable : recharge la page pour revenir en ligne.');
      }
    },
    attempt === 0 ? 300 : 3000,
  );
}

// fermer ou recharger l'onglet : on prévient le serveur, qui libère la place et le pseudo tout de suite
// (sans cela, il garderait un fantôme 15 s en attendant une reconnexion)
addEventListener('pagehide', () => {
  leaving = true;
  room?.leave(true);
});
// page restaurée par le bouton retour (cache du navigateur) : on revient dans la partie
addEventListener('pageshow', (e) => {
  if (!e.persisted || !onlineMode) return;
  leaving = false;
  rejoin(null, 0);
});

/** Rejoint la partie en ligne. Rejette avec un message lisible par le joueur. */
async function joinOnline(name) {
  myName = name;
  sdk = await import('@colyseus/sdk');
  try {
    await connect();
    onlineMode = true;
  } catch (err) {
    room = null;
    const full = /locked|full/i.test(err?.message || '');
    throw new Error(
      full ? 'La partie est pleine (10 joueurs), réessaie plus tard.' : 'Serveur de jeu injoignable.',
      { cause: err },
    );
  }
}

/** Sort le joueur local de sa voiture, à la place donnée par le serveur s'il y en a une. */
function leaveCar(x, y) {
  const c = player.car;
  if (!c) return;
  c.player = false;
  c.driver = false;
  c.skid = null;
  releaseCar(c);
  player.car = null;
  if (x !== undefined) {
    player.x = x;
    player.y = y;
  } else {
    player.x = c.x;
    player.y = c.y;
  }
  const yaw = player.cmd.yaw;
  player.a = yaw;
  emit('vehicleChange', player, yaw);
}

/** Touche F en ligne : on demande au serveur de monter ou de descendre (il répond par « car »). */
function requestCar() {
  const now = performance.now();
  if (!room?.connection.isOpen || S.over || now - lastCarAsk < 250) return;
  lastCarAsk = now;
  room.send('f', player.car ? 0 : 1);
}

/** Envoie un message privé au joueur `to` (son identifiant de session). Renvoie le texte envoyé, ou null. */
function sendPm(to, text) {
  const t = readChat(text);
  if (!t || !room?.connection.isOpen || !remotes.has(to)) return null;
  room.send('pm', { to, text: t });
  return t;
}

let voiceSink = null;
/** Qui joue la voix reçue (net/voice.js), sans que ce module dépende de l'audio. */
const onVoice = (fn) => (voiceSink = fn);
/** Signalisation d'appel : ring (vers `to`), accept ou end. */
function sendCall(op, to) {
  if (room?.connection.isOpen) room.send('call', { op, to });
}
function sendVoice(frames) {
  if (room?.connection.isOpen) room.send('v', frames);
}

/**
 * Achat de l'article `i` (avec son libellé `l`) de la boutique ouverte : le serveur vérifie qu'on est à sa
 * porte, que l'article est bien celui-là et qu'on peut payer.
 */
function requestBuy(i, l) {
  if (room?.connection.isOpen && Number.isInteger(i)) room.send('buy', { i, l });
}

// actions en attente de la réponse du serveur, par numéro de demande
const pending = new Map();
let actSeq = 0;
/** Action du joueur (game/actions.js) jouée par le serveur : promesse de sa réponse (null sans réponse). */
function requestAction(name, arg) {
  if (!room?.connection.isOpen) return Promise.resolve(null);
  const id = ++actSeq % 1e6;
  return new Promise((resolve) => {
    pending.get(id)?.(null);
    pending.set(id, resolve);
    room.send('a', { id, n: name, v: arg ?? null });
    setTimeout(() => {
      if (pending.get(id) === resolve) {
        pending.delete(id);
        resolve(null);
      }
    }, 5000);
  });
}

/** Envoie l'état du joueur local, au rythme du protocole. */
function sendState(now) {
  // pendant une reconnexion, le socket n'est pas ouvert : un envoi lèverait une erreur à chaque image
  firing ||= player.cmd.fire;
  if (!room?.connection.isOpen || now - lastSend < 1000 / SEND_HZ - 2) return;
  lastSend = now;
  const P = pp(),
    car = player.car,
    cmd = player.cmd;
  room.send('s', {
    t: now,
    x: P.x,
    y: P.y,
    a: P.a,
    car: car ? car.model : '',
    color: car ? car.color : '',
    weapon: player.weapon,
    moving: car ? Math.hypot(car.vx, car.vy) > 0.05 : player.moving,
    vx: car ? car.vx : 0,
    vy: car ? car.vy : 0,
    fire: firing && !S.over,
    aim: !car && cmd.look ? Math.hypot(cmd.lookX - P.x, cmd.lookY - P.y) : 0,
    dead: S.over?.type === 'dead',
    low: !!P.low,
  });
  firing = false;
}

/** Position affichée de chaque joueur distant, recalculée une fois par image. */
function updRemotes(now, dt) {
  const players = room?.state?.players;
  for (const [id, r] of remotes) {
    // filet de sécurité : un retrait manqué (pendant une reconnexion par exemple) ne laisse pas de fantôme
    if (!players?.has(id)) {
      remotes.delete(id);
      continue;
    }
    const s = r.track.sample(now, INTERP_DELAY);
    if (!s) continue;
    if (!WEAP.includes(s.weapon)) s.weapon = 'fists';
    if (s.car) {
      // Object.hasOwn : un nom comme « constructor » viendrait sinon du prototype et ferait planter l'affichage
      const model = Object.hasOwn(MODELS, s.car) ? s.car : 'clio';
      if (!r.car || r.car.model !== model || (s.color && r.car.color !== s.color)) {
        r.car = makeCar(model, s.x, s.y, s.a, s.color || undefined);
        r.car.driver = true;
        r.car.mirrored = true; // ses dégâts sont comptés par le serveur, pas ici (voir carDamage)
      }
      const c = r.car;
      // vitesse affichée : un choc contre cette voiture tient compte de son élan
      c.vx = dt > 0 ? (s.x - c.x) / dt : 0;
      c.vy = dt > 0 ? (s.y - c.y) / dt : 0;
      // vitesse vers l'avant tirée du déplacement affiché : c'est elle qui fait tourner les roues
      c.fwd = dt > 0 ? ((s.x - c.x) * Math.cos(c.a) + (s.y - c.y) * Math.sin(c.a)) / dt : 0;
      c.x = s.x;
      c.y = s.y;
      c.a = s.a;
      c.low = s.low;
    } else r.car = null;
    if (s.moving && !s.car) r.walk += dt;
    // coup encaissé depuis l'état précédent : sursaut (ses tirs et ses coups se rejouent au rendu, depuis act)
    if (r.view && s.hit !== r.view.hit) r.hitT = 14;
    r.hitT = Math.max(0, (r.hitT || 0) - dt);
    r.view = s;
  }
}

const isOnline = () => onlineMode;

/** Éliminations récentes à afficher, de la plus ancienne à la plus récente. */
function killFeed(now) {
  while (feed.length && now - feed[0].t > FEED_MS) feed.shift();
  return feed;
}

/** Joueurs distants à pied, tels qu'affichés : les balles reçues s'arrêtent sur eux comme sur un passant. */
function remoteBodies() {
  const out = [];
  for (const r of remotes.values()) if (r.view && !r.view.car && !r.view.dead) out.push(r.view);
  return out;
}

/** Voitures des autres joueurs, telles qu'affichées : des obstacles pour nos pas et notre voiture. */
function remoteCars() {
  const out = [];
  for (const r of remotes.values()) if (r.car && r.view?.car) out.push(r.car);
  return out;
}

/** Joueur distant dont on peut prendre la voiture (assez près et presque arrêtée), ou null. */
function nearRemoteDriver() {
  if (player.car || S.over) return null;
  for (const r of remotes.values()) {
    const c = r.car;
    if (!c || !r.view?.car || Math.abs(c.fwd) > 1.2) continue;
    if (Math.hypot(c.x - player.x, c.y - player.y) < c.m.l / 2 + 20) return r;
  }
  return null;
}

export {
  FEED_MS,
  isOnline,
  joinOnline,
  killFeed,
  nearRemoteDriver,
  onVoice,
  onlineName,
  remoteBodies,
  remoteCars,
  remotes,
  requestAction,
  requestBuy,
  requestCar,
  sendCall,
  sendPm,
  sendState,
  sendVoice,
  updRemotes,
};
