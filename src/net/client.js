// Connexion au serveur de jeu : envoi de l'état du joueur, réception et lissage des autres joueurs.
import { emit } from '../core/events.js';
import { S, player, pp } from '../core/state.js';
import { fromOctant } from '../core/utils.js';
import { MODELS, makeCar } from '../entities/vehicles.js';
import { ground } from '../entities/jump.js';
import { WEAP, WLABEL } from '../entities/player.js';
import { toast } from '../game/objectives.js';
import { isFood } from '../systems/inventory.js';
import { isEmote } from '../systems/emotes.js';
import { LOOKS } from '../systems/poi.js';
import { INTERP_DELAY, ROOM, SEND_HZ } from './protocol.js';
import { Track } from './interp.js';
import { applySnapshot, releaseCar, resetMirror, takeCar } from './mirror.js';
import { CALL_OPS, readAnswer, readChat, readVoice } from './protocol.js';
import { forgetAccount, savedAccount, storeAccount } from './account.js';
import { sanitizeName } from '../game/saveFormat.js';
import { CARRY } from '../missions/progress.js';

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

const count = (v) => (Number.isInteger(v) ? v : 0);
function snapshotOf(p) {
  return {
    t: p.t,
    x: p.x,
    y: p.y,
    a: p.a,
    car: p.car,
    color: p.color,
    weapon: p.weapon,
    item: p.item,
    eat: !!p.eat,
    emote: p.emote,
    vest: !!p.vest,
    outfit: Object.hasOwn(LOOKS, p.outfit) ? p.outfit : '',
    moving: p.moving,
    dead: p.dead,
    low: p.low,
    z: p.z,
    up: p.up,
    act: count(p.act),
    hit: count(p.hit),
    door: count(p.door),
    pick: count(p.pick),
    art: !!p.art,
    carry: CARRY.includes(p.carry) ? p.carry : '',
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
// compte : la clé retenue aussi en mémoire (stockage parfois indisponible), le moyen choisi pour la première
// connexion (code ou passkey), le compte en jeu, et l'attente de son arrivée pendant joinOnline
let accountKey = null;
let joinHow = null;
let account = null;
let ready = null;
let pendingLogin = null; // défi de passkey à signer, si le navigateur a demandé un clic
// fins de session décidées par le serveur (server/room.js) : on ne revient pas tout seul
const CLOSE = { replaced: 4100, passkey: 4101, deleted: 4103 };
// le pseudo part avec la clé : si le serveur ne connaît plus le compte (supprimé, base remise à zéro), il en
// crée un nouveau à ce nom plutôt qu'un « Anonyme »
const joinOptions = () => {
  if (joinHow) return joinHow;
  const key = accountKey || savedAccount()?.key;
  return key ? { key, name: myName } : { name: myName };
};
let leaving = false;
let rejoining = false; // une seule boucle de retour à la fois : jamais deux sessions pour un onglet

/** Ouvre une session : reprise de sa place avec `token` si le serveur la garde encore, sinon nouvelle place. */
async function connect(token) {
  const client = new sdk.Client(endpoint());
  const r = await joinWithTimeout(
    token ? client.reconnect(token) : client.joinById(ROOM, joinOptions()),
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
    followServerCar(m?.me);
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
    emit('shopAnswer', {
      ok: m.ok === true,
      msg: text(m.msg),
      leave: m.leave === true,
      gesture: m.gesture === 'scratch' ? 'scratch' : undefined,
      food: isFood(m.food) ? m.food : undefined,
      now: m.now === true,
    });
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
  // notre compte : son pseudo, sa clé quand elle est nouvelle, et où le serveur nous fait entrer
  r.onMessage('acct', (m) => {
    const name = sanitizeName(m?.name);
    if (!name || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    const key =
      typeof m.key === 'string' && /^[\w-]{43}$/.test(m.key) ? m.key : accountKey || savedAccount()?.key;
    if (key) {
      accountKey = key;
      storeAccount(key, name);
    }
    myName = name;
    joinHow = null;
    account = { name, passkeys: readPasskeys(m.passkeys), code: m.code === true };
    if (ready) {
      ready.resolve({ name, back: m.back === true, x: m.x, y: m.y, secured: accountSecured() });
      ready = null;
    } else {
      // retour après une coupure : là où le serveur nous a remis
      player.x = m.x;
      player.y = m.y;
    }
    emit('account', account);
  });
  r.onMessage('pk', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.step === 'login' && m.options) passkeyLogin(r, m.options);
    else if (m.step === 'fail') {
      if (m.unknown === true) forgetPasskey();
      ready?.reject(new Error('Passkey inconnue ou refusée.'));
    } else if (m.step === 'register' && m.options) emit('passkeyOptions', m.options);
    else if (m.step === 'registered') {
      if (account && Array.isArray(m.passkeys)) account.passkeys = readPasskeys(m.passkeys);
      emit('passkeyRegistered', m.ok === true);
    }
  });
  r.onMessage('rc', (code) => {
    if (typeof code !== 'string' || !/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(code)) return;
    if (account) account.code = true;
    emit('recoveryCode', code);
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
    if (c) return;
    // refusé en plein saut : on retombe de là où le serveur nous a vu
    ground(player);
    if (Number.isFinite(m.z)) player.z = m.z;
    if (typeof m.low === 'boolean') player.low = m.low;
  });
  r.onMessage('car', (m) => {
    if (!m || !Number.isInteger(m.id) || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    if (m.id === 0) return leaveCar(m.x, m.y);
    if (player.car) return;
    // voiture pas encore reçue (très rare) : on en redescend plutôt que de conduire à l'aveugle
    if (!driveCar(m.id, m)) r.send('f', 0);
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
    if (Object.values(CLOSE).includes(code)) return closedByServer(code);
    // le SDK ne se reconnecte que sur une coupure réseau : on reprend la main pour les autres cas
    console.info(`[GTB] sorti de la partie (code ${code}), retour automatique`);
    rejoin(r.reconnectionToken, 0);
  });
}

/**
 * Session fermée par le serveur : passkey refusée pendant la connexion, ou compte ouvert ailleurs ou supprimé
 * en pleine partie. Dans ces deux derniers cas, on revient au menu, qui dit pourquoi.
 */
function closedByServer(code) {
  if (ready) {
    ready.reject(
      new Error(
        code === CLOSE.passkey
          ? 'Passkey refusée ou trop lente : réessaie.'
          : 'Ton compte vient de se connecter ailleurs.',
      ),
    );
    ready = null;
    return;
  }
  // connexion déjà abandonnée (passkey refusée, annulée) : le menu a déjà dit pourquoi
  if (!onlineMode || code === CLOSE.passkey) return;
  if (code === CLOSE.deleted) forgetAccount();
  try {
    sessionStorage.setItem('gtb.bye', code === CLOSE.deleted ? 'deleted' : 'replaced');
  } catch {
    /* le menu ne dira pas pourquoi */
  }
  location.reload();
}

/** Signe le défi de connexion avec une passkey. Safari exige parfois un clic : le menu propose alors retryPasskey. */
async function passkeyLogin(r, options) {
  pendingLogin = { r, options };
  try {
    const { startAuthentication } = await import('@simplewebauthn/browser');
    const response = await startAuthentication({ optionsJSON: options });
    if (pendingLogin?.r !== r) return; // connexion abandonnée entre-temps
    pendingLogin = null;
    lastPasskey = response.id;
    r.send('pka', response);
  } catch {
    if (pendingLogin?.r === r) emit('passkeyRetry');
  }
}
/**
 * Passkey que le serveur ne connaît pas (compte supprimé) : les navigateurs récents l'effacent alors de
 * l'appareil, pour qu'elle ne soit plus proposée (API Signal de WebAuthn).
 */
let lastPasskey = null;
function forgetPasskey() {
  const signal = globalThis.PublicKeyCredential?.signalUnknownCredential;
  if (!lastPasskey || typeof signal !== 'function') return;
  signal.call(PublicKeyCredential, { rpId: location.hostname, credentialId: lastPasskey }).catch(() => {});
  lastPasskey = null;
}
const retryPasskey = () => pendingLogin && passkeyLogin(pendingLogin.r, pendingLogin.options);
/** Abandonne la connexion en cours (passkey qu'on ne veut plus signer, par exemple). */
const cancelJoin = () => ready?.reject(new Error('Connexion annulée.'));

/** Passkeys du compte décrites par le serveur : [{ by, synced, created, used }], gestionnaire et dates. */
function readPasskeys(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 10)
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      by: typeof p.by === 'string' ? p.by.slice(0, 30) : null,
      synced: typeof p.synced === 'boolean' ? p.synced : null,
      created: Number.isFinite(p.created) ? p.created : null,
      used: Number.isFinite(p.used) ? p.used : null,
    }));
}
/** Compte en jeu ({ name, passkeys, code }), ou null hors ligne. */
const onlineAccount = () => account;
/** Le compte peut-il s'ouvrir ailleurs que dans ce navigateur (passkey ou code de récupération) ? */
const accountSecured = () => !account || account.passkeys.length > 0 || account.code;
const requestPasskeyOptions = () => room?.connection.isOpen && room.send('pkr');
/**
 * Réponse du navigateur à la création d'une passkey, sans ce que le serveur recalcule lui-même (clé publique,
 * données de l'authentificateur) : les messages du jeu sont limités à 4 Ko.
 */
function sendPasskeyRegistration(r) {
  if (!room?.connection.isOpen) return;
  const { clientDataJSON, attestationObject, transports } = r.response;
  room.send('pkv', {
    id: r.id,
    rawId: r.rawId,
    type: r.type,
    authenticatorAttachment: r.authenticatorAttachment,
    clientExtensionResults: r.clientExtensionResults,
    response: { clientDataJSON, attestationObject, transports },
  });
}
const requestRecoveryCode = () => room?.connection.isOpen && room.send('rc');
const deleteAccount = () => room?.connection.isOpen && room.send('del', 'supprimer');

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

/**
 * Rejoint la partie en ligne avec le compte de ce navigateur, ou un nouveau au pseudo `name`. `how` choisit un
 * autre compte : { code } (code de récupération) ou { passkey: true }. Renvoie { name, back, x, y } une fois
 * le compte ouvert ; rejette avec un message lisible par le joueur.
 */
async function joinOnline(name, how = null) {
  myName = name;
  joinHow = how;
  sdk = await import('@colyseus/sdk');
  const arrived = new Promise((resolve, reject) => (ready = { resolve, reject }));
  try {
    await connect();
  } catch (err) {
    room = null;
    ready = null;
    const full = /locked|full/i.test(err?.message || ''),
      told = err?.code === 401 || err?.code === 429; // code inconnu, trop d'essais : le serveur explique
    throw new Error(
      full
        ? 'La partie est pleine (10 joueurs), réessaie plus tard.'
        : told
          ? err.message
          : 'Serveur de jeu injoignable.',
      { cause: err },
    );
  }
  // la passkey laisse le temps de poser le doigt ; le serveur abandonne au bout de 2 minutes
  const wait = how?.passkey ? 125_000 : 8000;
  let timer;
  try {
    const info = await Promise.race([
      arrived,
      new Promise(
        (_, reject) => (timer = setTimeout(() => reject(new Error('Le serveur ne répond pas.')), wait)),
      ),
    ]);
    onlineMode = true;
    return info;
  } catch (err) {
    ready = null;
    pendingLogin = null;
    const r = room;
    room = null;
    r?.leave(true);
    throw err;
  } finally {
    clearTimeout(timer);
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
  ground(player);
  player.low = !!c.low; // sous un pont, on descend en bas (voir exitCar)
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

/** Le navigateur prend le volant de la voiture `id` que le serveur lui a confiée. Faux si elle n'est pas reçue. */
function driveCar(id, at) {
  const c = takeCar(id);
  if (!c) return false;
  const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
  Object.assign(c, {
    x: fin(at.x, c.x),
    y: fin(at.y, c.y),
    a: fin(at.a, c.a),
    vx: fin(at.vx),
    vy: fin(at.vy),
    fwd: 0,
  });
  c.player = player;
  c.driver = true;
  player.car = c;
  ground(player);
  player.x = c.x;
  player.y = c.y;
  emit('vehicleChange', player);
  return true;
}

/**
 * La voiture du joueur selon le serveur (me.car, 0 à pied). Il l'en sort (mort, arrestation, éjecté par un
 * autre joueur) ou l'y fait monter sans qu'il appuie sur F : un boulot (VTC, course) donne un véhicule de service.
 * Sans ce second cas, le navigateur restait à pied et le serveur finissait par le faire descendre : course annulée.
 */
function followServerCar(me) {
  const id = me?.car;
  if (!Number.isInteger(id) || (player.car && player.car.id === id)) return;
  if (player.car) {
    if (id === 0 && Number.isFinite(me.x) && Number.isFinite(me.y)) return leaveCar(me.x, me.y);
    leaveCar();
  }
  // voiture pas encore reçue : on réessaie au prochain instantané ; elle garde la place que le serveur lui donne
  if (id) driveCar(id, {});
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
function requestBuy(i, l, now = false) {
  if (room?.connection.isOpen && Number.isInteger(i)) room.send('buy', { i, l, n: now });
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
    item: player.held,
    moving: car ? Math.hypot(car.vx, car.vy) > 0.05 : player.moving,
    vx: car ? car.vx : 0,
    vy: car ? car.vy : 0,
    fire: firing && !S.over,
    use: cmd.use && !S.over,
    aimHeld: !car && !!cmd.aimHeld && !S.over,
    aim: !car && cmd.look ? Math.hypot(cmd.lookX - P.x, cmd.lookY - P.y) : 0,
    up: car ? null : cmd.up,
    dead: S.over?.type === 'dead',
    low: !!P.low,
    z: car ? 0 : player.z,
    door: player.doorN || 0,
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
    if (!isFood(s.item)) s.item = '';
    if (!isEmote(s.emote)) s.emote = '';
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
    // en l'air : sa hauteur change (debout sur une voiture, non). Si elle stagne après une montée, c'est le sommet du
    // saut, qu'un état reçu en retard peut allonger ; après une descente, il s'est posé
    const dz = r.view && !s.car ? (s.z || 0) - (r.view.z || 0) : 0;
    if (Math.abs(dz) > 0.2 * dt) {
      r.level = 0;
      r.apex = dz > 0;
    } else r.level = (r.level ?? 99) + dt;
    r.air = !s.car && (r.level === 0 || (s.z > 0.5 && r.level < (r.apex ? 20 : 4)));
    // coup encaissé depuis l'état précédent : sursaut (ses tirs et ses coups se rejouent au rendu, depuis act)
    if (r.view && s.hit !== r.view.hit) {
      r.hitT = 14;
      r.push = fromOctant(s.hit & 15);
    }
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
  accountSecured,
  cancelJoin,
  deleteAccount,
  onlineAccount,
  requestPasskeyOptions,
  requestRecoveryCode,
  retryPasskey,
  sendPasskeyRegistration,
  isOnline,
  joinOnline,
  killFeed,
  leaveCar,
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
