// Téléphone du joueur (flèche du haut) : écran d'accueil et applis, au clavier seulement (la souris reste au
// jeu). Surcouche DOM qui ne met rien en pause, même en solo : on peut conduire en regardant Wazo. Les achats
// et virements passent par les actions (act), que le serveur vérifie en ligne.
import { on } from '../core/events.js';
import { keyName, pad, padText } from '../core/pad.js';
import { S, player, posOf, pp } from '../core/state.js';
import { PI, TAU, angDiff, clamp, fmt, hyp } from '../core/utils.js';
import { isLaw } from '../entities/peds.js';
import { act } from '../game/act.js';
import {
  accountSecured,
  deleteAccount,
  isOnline,
  onlineAccount,
  onlineName,
  remotes,
  requestPasskeyOptions,
  requestRecoveryCode,
  sendPasskeyRegistration,
  sendPm,
} from '../net/client.js';
import { CHAT_MAX } from '../net/protocol.js';
import { toast } from '../game/objectives.js';
import { CONCESSION, costOf, isOwned, shopItems } from '../systems/shops.js';
import { AREA, VALET_TIP, carsOut, inGarage, streetPos } from '../systems/homes.js';
import { MODELS } from '../entities/vehicles.js';
import { HOURS_PER_FRAME, clockText } from '../systems/daynight.js';
import { LDDS_CAP, LIVRET_CAP } from '../systems/market.js';
import { KMH, UNITS_PER_METER, WORLD } from '../world/layout.js';
import { RADARS, RADAR_WARN, radarAhead } from '../world/places.js';
import { PERIPH_LIMIT, ROAD, ringNearest } from '../world/periph.js';
import { openMap } from './bigmap.js';
import { CALL, callKey, callPlayer, inCall, renderCall, updCall } from './call.js';
import { ringTone } from '../net/voice.js';
import { navMap } from './navmap.js';
import { distText, goToPlace, gps, toggleFollow } from '../game/gps.js';
import { missionList } from '../missions/progress.js';
import { light } from '../render/missionHud.js';
import { abortMission, askReplay, storyOf, talk } from './story.js';

const $ = (id) => document.getElementById(id);
const root = $('phone'),
  screen = $('phscreen'),
  clock = $('phclock');

// sel : appli choisie sur l'accueil ; row : ligne choisie dans l'appli ; rows : ses lignes (rangées au rendu)
const P = {
  auto: false,
  open: false,
  app: null,
  sel: 0,
  row: 0,
  rows: [],
  amount: 2, // montant choisi dans la Banque (place dans AMOUNTS)
  tick: 0,
  msg: null,
  confirm: -1,
  shown: '',
  thread: null, // pseudo du joueur dont la conversation est ouverte dans Messages
  col: 0, // dans Joueurs : appeler (0), écrire (1) ou y aller (2)
  byCall: false, // sorti tout seul pour un appel entrant : il se range à la fin de l'appel
  busy: false, // fenêtre de passkey ouverte : la souris libérée ne fait pas revenir en arrière
};
const COLS = 3; // icônes par rangée sur l'écran d'accueil
// notifications reçues pendant la partie, pour l'appli Messages (la plus récente en premier)
const inbox = [],
  seen = new WeakSet();
const POLICE_NEAR = 100 * UNITS_PER_METER;

const euros = (v) => fmt(v) + ' €';
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/**
 * Ligne qu'on choisit au clavier : `on` donne ce que font Entrée (enter), gauche et droite (left, right).
 * La ligne choisie porte la classe sel.
 */
function pick(box, e, on) {
  if (P.rows.length === P.row) e.classList.add('sel');
  P.rows.push(on);
  box.append(e);
  return e;
}
/** Bandeau de réponse d'une action ({ msg, kind } ou { ok, msg }). */
function note(box) {
  if (!P.msg) return;
  box.append(el('p', 'ph-note ' + (P.msg.kind || ''), P.msg.text));
}

/* ---------- applis ---------- */

/* Wazo : plan de GPS qui suit le joueur, cap en haut et incliné, redessiné à chaque image (updPhone). Par-dessus,
   comme sur une appli de navigation : la consigne en haut, le compteur et la limite en bas à gauche, une alerte
   radar ou police, et sous le plan l'heure d'arrivée. */
const WZ = {
  cv: null,
  turn: null,
  speed: null,
  lim: null,
  zone: null,
  zoneFill: null,
  alert: null,
  eta: null,
  rot: 0,
  r: 500,
};
const heading = () => (player.car ? player.car.a : player.a);
const night = () => S.clock < 7 || S.clock >= 20;
const ROUTE = ['#0062a3', '#0099ff']; // bord et coeur de l'itinéraire, bleu de Waze
const CITY_LIMIT = 50;
const AVG_SPEED = 45 / KMH; // vitesse moyenne supposée en ville, pour l'heure d'arrivée (unités par image)

function renderWazo(box) {
  const map = el('div', 'ph-map');
  WZ.cv = el('canvas');
  WZ.turn = el('div', 'wz-turn hidden');
  WZ.alert = el('div', 'wz-alert hidden');
  // limitation au-dessus de la vitesse, en bas à gauche ; la barre de la zone de contrôle longe le bord gauche
  const corner = el('div', 'wz-corner');
  WZ.speed = el('div', 'wz-speed');
  WZ.lim = el('div', 'wz-lim');
  corner.append(WZ.lim, WZ.speed);
  WZ.zone = el('div', 'wz-zone hidden');
  WZ.zoneFill = el('div', 'wz-zone-fill');
  WZ.zone.append(WZ.zoneFill);
  map.append(WZ.cv, WZ.turn, WZ.alert, WZ.zone, corner);
  WZ.eta = el('div', 'wz-eta');
  WZ.rot = -(heading() + PI / 2);
  box.append(map, WZ.eta);
  wazoInfo();
  drawWazo();
}

/**
 * Limitation affichée : celle du radar dans une zone de contrôle, celle du périph dessus, 50 ailleurs (le jeu
 * n'a pas de limitation par rue). Un pic de pollution les abaisse toutes.
 */
function speedLimit(me, ahead) {
  const base = ahead ? ahead.r.lim : ringNearest(me.x, me.y).d < ROAD ? PERIPH_LIMIT : CITY_LIMIT;
  return base + (S.event?.radar || 0);
}

/** Police la plus proche (voiture ou agent), en unités, ou Infinity. */
function nearestCop(me) {
  let d = Infinity;
  for (const c of S.cars) if (c.cop && !c.wreck) d = Math.min(d, hyp(c.x - me.x, c.y - me.y));
  for (const p of S.peds) if (isLaw(p) && p.state !== 'dead') d = Math.min(d, hyp(p.x - me.x, p.y - me.y));
  return d;
}

/** Textes de Wazo : compteur, limite, alerte, consigne et arrivée (quelques fois par seconde). */
function wazoInfo() {
  const c = player.car,
    me = posOf(player),
    ahead = c && radarAhead(c.x, c.y, c.a),
    lim = speedLimit(me, ahead),
    kmh = c ? Math.round(Math.abs(c.fwd) * KMH) : 0,
    fast = !!c && kmh > lim;
  WZ.speed.replaceChildren(el('b', '', c ? String(kmh) : '🚶'), el('small', '', c ? 'km/h' : 'à pied'));
  WZ.speed.classList.toggle('bad', fast);
  WZ.lim.classList.toggle('hidden', !c);
  WZ.lim.textContent = lim;
  // zone de contrôle : la barre se remplit jusqu'au radar, rouge si on roule trop vite
  WZ.zone.classList.toggle('hidden', !ahead);
  if (ahead) {
    WZ.zoneFill.style.height = `${Math.round((1 - ahead.d / RADAR_WARN) * 100)}%`;
    WZ.zone.classList.toggle('bad', fast);
  }
  // une alerte à la fois : la zone de contrôle d'abord, sinon la police proche
  const cop = nearestCop(me);
  let alert = null;
  if (ahead) alert = ['📷', 'Zone de contrôle', distText(ahead.d), 'radar'];
  else if (cop < POLICE_NEAR * 3) alert = ['👮', 'Police signalée', distText(cop), 'police'];
  WZ.alert.classList.toggle('hidden', !alert);
  if (alert) {
    WZ.alert.className = 'wz-alert ' + alert[3];
    WZ.alert.replaceChildren(el('span', 'wz-pin', alert[0]), el('b', '', alert[1]), el('span', '', alert[2]));
  }
  // consigne et heure d'arrivée
  const t = gps.route && gps.turn;
  WZ.turn.classList.toggle('hidden', !t);
  if (t) {
    const arrow = t.dir === 'droite' ? '↱' : t.dir === 'gauche' ? '↰' : '🏁',
      say = t.dir === 'droite' ? 'Tourne à droite' : t.dir === 'gauche' ? 'Tourne à gauche' : 'Arrivée';
    WZ.turn.replaceChildren(
      el('span', 'wz-arrow', arrow),
      el('b', '', distText(t.dist)),
      el('span', '', say),
    );
  }
  if (gps.route) {
    const pts = [streetPos(pp()), ...gps.route.road, gps.route.to];
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += hyp(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const hours = (d / AVG_SPEED) * HOURS_PER_FRAME;
    WZ.eta.replaceChildren(
      el('b', '', clockText(S.clock + hours)),
      el('span', '', `${Math.max(1, Math.round(hours * 60))} min`),
      el('span', '', distText(d)),
    );
  } else WZ.eta.replaceChildren(el('b', '', clockText(S.clock)));
  if (player.wanted > 0) WZ.eta.append(el('span', 'wz-stars', '★'.repeat(player.wanted)));
}

/** Épingle d'appli de navigation : une bulle ronde à pointe, l'emoji dedans, la pointe sur le lieu. */
function pin(g, x, y, emoji, bg, dpr) {
  const r = 12 * dpr,
    cy = y - r - 6 * dpr;
  g.fillStyle = bg;
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5 * dpr;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - r * 0.55, cy + r * 0.7);
  g.arc(x, cy, r, PI * 0.75, PI * 0.25);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#000';
  g.fillText(emoji, x, cy + dpr);
}

function drawWazo() {
  const cv = WZ.cv;
  if (!cv?.isConnected) return;
  // densité plafonnée : le plan est grand et le lointain, écrasé par l'inclinaison, n'a pas besoin de détail
  const dpr = Math.min(devicePixelRatio || 1, 1.5),
    w = Math.round(cv.clientWidth * dpr),
    h = Math.round(cv.clientHeight * dpr);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const g = cv.getContext('2d'),
    P = pp(),
    car = player.car,
    a = heading(),
    dark = night();
  WZ.rot += angDiff(WZ.rot, -(a + PI / 2)) * 0.1;
  const range = car ? 650 + clamp(Math.abs(car.fwd) / 7, 0, 1) * 600 : 500; // dézoom avec la vitesse
  WZ.r += (range - WZ.r) * 0.05;
  const k = w / 2 / WZ.r,
    cx = w / 2,
    cy = h * 0.86, // le joueur en bas de l'écran (le plan dépasse en haut) : on voit surtout ce qui arrive
    cos = Math.cos(WZ.rot),
    sin = Math.sin(WZ.rot);
  const at = (x, y) => {
    const dx = (x - P.x) * k,
      dy = (y - P.y) * k;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  };
  const seen = (x, y) => x > -30 && x < w + 30 && y > -30 && y < h + 30;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = dark ? '#1b202a' : '#e8e9eb';
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(cx, cy);
  g.rotate(WZ.rot);
  g.scale(k, k);
  g.translate(-P.x, -P.y);
  g.drawImage(navMap(dark), 0, 0, WORLD, WORLD);
  if (gps.route) {
    const pts = [P, ...gps.route.road, gps.route.to];
    g.lineJoin = g.lineCap = 'round';
    ROUTE.forEach((col, i) => {
      g.strokeStyle = col;
      g.lineWidth = ((i ? 7 : 11) * dpr) / k;
      g.beginPath();
      pts.forEach((p, n) => (n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    });
  }
  g.restore();
  // autres joueurs, puis épingles radar et police, toujours droites
  for (const r of remotes.values())
    if (r.view) {
      const [x, y] = at(r.view.x, r.view.y);
      g.fillStyle = r.color;
      g.strokeStyle = '#fff';
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.arc(x, y, 6 * dpr, 0, TAU);
      g.fill();
      g.stroke();
    }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${13 * dpr}px system-ui`;
  for (const r of RADARS) {
    const [x, y] = at(r.x, r.y);
    if (seen(x, y)) pin(g, x, y, '📷', '#ff9f1c', dpr);
  }
  for (const c of S.cars)
    if (c.cop && !c.wreck) {
      const [x, y] = at(c.x, c.y);
      if (seen(x, y)) pin(g, x, y, '👮', '#3d8bff', dpr);
    }
  // le joueur : une flèche bleue cerclée de blanc
  g.save();
  g.translate(cx, cy);
  g.rotate(a + WZ.rot + PI / 2);
  g.fillStyle = '#0099ff';
  g.strokeStyle = '#fff';
  g.lineWidth = 3 * dpr;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -12 * dpr);
  g.lineTo(9 * dpr, 9 * dpr);
  g.lineTo(0, 4 * dpr);
  g.lineTo(-9 * dpr, 9 * dpr);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
}

/* Messages : les conversations avec les autres joueurs (rangées par pseudo, qui reste unique dans la partie et
   survit à une reconnexion), puis les notifications du jeu. */
const chats = new Map(); // pseudo -> { msgs: [{ me, text, at, wait, fail }], unread }
const chatOf = (name) => {
  if (!chats.has(name)) chats.set(name, { msgs: [], unread: 0 });
  return chats.get(name);
};
const remoteNamed = (name) => [...remotes].find(([, r]) => r.name === name)?.[0];
const unread = () => [...chats.values()].reduce((n, c) => n + c.unread, 0);
const chatInput = el('input', 'ph-input');
chatInput.type = 'text';
chatInput.maxLength = CHAT_MAX;
chatInput.placeholder = 'Message';
chatInput.autocomplete = 'off';
chatInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.code === 'Escape') {
    e.preventDefault();
    phoneBack();
  } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    // relire le haut de la conversation sans quitter la saisie
    e.preventDefault();
    const list = screen.querySelector('.ph-chat');
    if (list) list.scrollTop += e.code === 'ArrowUp' ? -60 : 60;
  } else if (e.code === 'Enter') {
    e.preventDefault();
    const id = remoteNamed(P.thread),
      text = id && sendPm(id, chatInput.value);
    if (!text) return;
    chatOf(P.thread).msgs.push({ me: true, text, at: clockText(S.clock), wait: id });
    chatInput.value = '';
    render();
  }
});

function openThread(name) {
  P.app = APPS.find((a) => a.id === 'messages');
  P.thread = name;
  chatOf(name).unread = 0;
  render();
}
function renderThread(box) {
  const c = chatOf(P.thread);
  c.unread = 0;
  const list = el('div', 'ph-chat');
  if (!c.msgs.length) list.append(el('p', 'ph-fine', `Dis bonjour à ${P.thread}.`));
  for (const m of c.msgs) {
    const b = el('div', 'ph-msg' + (m.me ? ' me' : '') + (m.fail ? ' fail' : ''));
    b.append(el('span', '', m.text), el('span', 'ph-time', m.fail ? 'Non distribué' : m.at));
    list.append(b);
  }
  box.append(list);
  if (remoteNamed(P.thread)) {
    box.append(chatInput);
    chatInput.focus({ preventScroll: true });
  } else box.append(el('p', 'ph-fine', `${P.thread} n'est plus en ligne.`));
  list.scrollTop = list.scrollHeight; // le dernier message en bas, au-dessus de la saisie
}
function renderMessages(box) {
  if (P.thread) return renderThread(box);
  if (isOnline()) {
    const names = new Set([...remotes.values()].map((r) => r.name));
    for (const n of chats.keys()) names.add(n);
    const last = (n) => chats.get(n)?.msgs.length || 0;
    const sorted = [...names].sort(
      (a, b) => (chats.get(b)?.unread || 0) - (chats.get(a)?.unread || 0) || last(b) - last(a),
    );
    if (!sorted.length) box.append(el('p', 'ph-fine', "Personne d'autre en ligne pour l'instant."));
    for (const n of sorted) {
      const c = chats.get(n),
        m = c?.msgs.at(-1),
        row = el('div', 'ph-item ph-conv' + (remoteNamed(n) ? '' : ' off')),
        info = el('div', 'ph-carinfo');
      info.append(
        el('span', 'ph-name', n),
        el('span', 'ph-fine', m ? (m.me ? 'Toi : ' : '') + m.text : 'Nouveau message'),
      );
      row.append(info);
      if (c?.unread) row.append(el('span', 'ph-badge', String(c.unread)));
      pick(box, row, { enter: () => openThread(n) });
    }
  }
  if (talk.log.length) {
    box.append(el('div', 'ph-sub', 'Répliques'));
    for (const l of [...talk.log].reverse()) {
      const b = el('div', 'ph-bubble ph-line'),
        how = { sms: ' 💬', call: ' 📞' }[l.kind] || '',
        who = el('b', '', `${l.emoji} ${l.name}${how}`);
      who.style.color = light(l.color);
      b.append(who, el('span', '', l.text), el('span', 'ph-time', l.at));
      box.append(b);
    }
  }
  if (!inbox.length) {
    if (!isOnline() && !talk.log.length)
      box.append(el('p', 'ph-fine', "Aucun message. Même ta mère ne t'écrit plus."));
    return;
  }
  box.append(el('div', 'ph-sub', 'Notifications'));
  for (const m of inbox) {
    const b = el('div', 'ph-bubble');
    b.append(el('span', 'ph-time', m.at), el('span', '', padText(m.s)));
    box.append(b);
  }
}
/* Notification d'un message reçu, comme sur un vrai téléphone : une bannière avec un petit son, en haut de
   l'écran si le téléphone est sorti, juste au-dessus de sa place s'il est rangé. */
const banner = el('div', 'ph-notif hidden');
document.body.append(banner);
let bannerUntil = 0;
function notify(title, text) {
  banner.replaceChildren(el('b', '', title), el('span', '', text));
  const frame = P.open && root.querySelector('.ph-frame')?.getBoundingClientRect();
  Object.assign(
    banner.style,
    frame
      ? {
          top: `${frame.top + 42}px`,
          left: `${frame.left + 10}px`,
          width: `${frame.width - 20}px`,
          bottom: 'auto',
          right: 'auto',
        }
      : { top: '', left: '', width: '', bottom: '', right: '' },
  );
  banner.classList.remove('hidden');
  bannerUntil = performance.now() + 4500;
  ringTone('msg');
}
on('pm', ({ from, text }) => {
  const c = chatOf(from),
    reading = P.open && P.thread === from;
  c.msgs.push({ me: false, text, at: clockText(S.clock) });
  if (c.msgs.length > 60) c.msgs.shift();
  if (!reading) {
    c.unread++;
    notify(`💬 ${from}`, text);
  }
  if (P.open && (P.app?.id === 'messages' || !P.app)) render();
});
// SMS et appels des personnages de la campagne (ui/story.js) : bannière, et la sonnerie au début d'un appel
let callAt = -Infinity;
on('talkPhone', (l) => {
  const call = l.kind === 'call';
  notify(`${call ? '📞' : '💬'} ${l.emoji} ${l.name}`, l.text);
  if (call && performance.now() - callAt > 8000) ringTone('in');
  if (call) callAt = performance.now();
  if (P.open && (P.app?.id === 'messages' || !P.app)) render();
});
on('pmSent', ({ to, ok }) => {
  // le premier message encore en route vers ce joueur (les accusés reviennent dans l'ordre d'envoi)
  for (const [name, c] of chats) {
    const m = c.msgs.find((x) => x.wait === to);
    if (!m) continue;
    m.wait = false;
    m.fail = !ok;
    if (P.open && P.thread === name && !ok) render();
    return;
  }
});

function renderPlayers(box) {
  if (!isOnline()) {
    box.append(el('p', 'ph-fine', 'Tu joues en solo. Passe en ligne pour voir les autres joueurs.'));
    return;
  }
  const me = posOf(player),
    n = remotes.size;
  box.append(el('div', 'ph-sub', `${n + 1} joueur${n ? 's' : ''} en ligne`));
  const mine = el('div', 'ph-item');
  mine.append(el('span', 'ph-name', `${onlineName()} (toi)`));
  box.append(mine);
  for (const [id, r] of remotes) {
    const row = el('div', 'ph-item'),
      dot = el('span', 'ph-dot'),
      sel = P.rows.length === P.row;
    dot.style.background = r.color;
    const act = (icon, i) => el('span', 'ph-act2' + (sel && P.col === i ? ' on' : ''), icon);
    const go = act('📍', 2);
    if (gps.follow === id) go.classList.add('gps');
    row.append(
      dot,
      el('span', 'ph-name', r.name),
      el('span', 'ph-val', r.view ? distText(hyp(r.view.x - me.x, r.view.y - me.y)) : '...'),
      act('📞', 0),
      act('💬', 1),
      go,
    );
    const side = (d) => () => {
      P.col = Math.max(0, Math.min(2, P.col + d));
      render();
    };
    pick(box, row, {
      enter: () => [() => callPlayer(id), () => openThread(r.name), () => toggleFollow(id)][P.col](),
      left: side(-1),
      right: side(1),
    });
  }
  box.append(el('p', 'ph-fine', `◀ ▶ puis ${keyName('Entrée', 'a')} : 📞 appeler, 💬 écrire, 📍 y aller`));
}

const ACCOUNTS = [
  ['livret', 'Livret A', LIVRET_CAP],
  ['ldds', 'LDDS', LDDS_CAP],
];
const AMOUNTS = [100, 500, 1000, 5000, 10000, 50000, 0]; // 0 : tout ce qu'il y a sur le compte de départ
const bankState = () => JSON.stringify([player.money, player.bank, player.livret, player.ldds]);
function renderBank(box) {
  P.shown = bankState();
  const line = (name, v, cap) => {
    const row = el('div', 'ph-item');
    row.append(el('span', 'ph-name', name), el('span', 'ph-val', euros(v) + (cap ? ` / ${fmt(cap)}` : '')));
    box.append(row);
  };
  line('💳 Compte courant', player.bank);
  for (const [k, name, cap] of ACCOUNTS) line('🇫🇷 ' + name, player[k], cap);
  line('💶 Liquide', player.money);
  const amount = AMOUNTS[P.amount];
  const step = (d) => () => {
    P.amount = Math.max(0, Math.min(AMOUNTS.length - 1, P.amount + d));
    render();
  };
  const sum = el('div', 'ph-item ph-amount');
  sum.append(el('span', '', '◀'), el('b', '', amount ? euros(amount) : 'Tout'), el('span', '', '▶'));
  pick(box, sum, { left: step(-1), right: step(1) });
  const move = (from, to) => async () => {
    const v = amount || Math.floor(player[from]);
    if (!(v > 0)) {
      P.msg = { text: 'Rien à virer.', kind: 'lose' };
      return render();
    }
    const r = await act('bank', { op: 'move', from, to, v });
    P.msg = { text: r?.msg || 'La banque ne répond pas.', kind: r?.kind || 'lose' };
    render();
  };
  for (const [k, name] of ACCOUNTS) {
    pick(box, el('div', 'ph-item ph-act', `Compte → ${name}`), { enter: move('bank', k) });
    pick(box, el('div', 'ph-item ph-act', `${name} → Compte`), { enter: move(k, 'bank') });
  }
  note(box);
  box.append(el('p', 'ph-fine', 'Espèces, Bourse et crédits : au guichet.'));
}

/* Voiturier : il amène une de ses voitures (du garage ou du dépôt) au bord du trottoir le plus proche. */
function renderValet(box) {
  if (!player.cars.length) {
    box.append(
      el('p', 'ph-fine', "Pas encore de voiture à toi. L'appli Concession en vend, livrées au garage."),
    );
    return;
  }
  box.append(el('div', 'ph-sub', `Il te l'amène en quelques secondes · pourboire ${VALET_TIP} €`));
  if (player.wanted > 0) box.append(el('p', 'ph-fine', '🚔 Il ne se déplace pas pour un fugitif.'));
  note(box);
  const out = isOnline() ? player.out || [] : carsOut(player);
  for (const k of player.cars) {
    const m = MODELS[k],
      home = inGarage(player, k),
      driving = player.car?.owner === player && player.car.model === k,
      outside = out.includes(k),
      row = el('div', 'ph-car'),
      info = el('div', 'ph-carinfo');
    info.append(
      el('span', 'ph-name', m.name),
      el(
        'span',
        'ph-fine',
        driving
          ? 'Tu es dedans'
          : outside
            ? 'Dehors (sur ta carte) · il peut la ramener'
            : home
              ? `Au garage · ${AREA[home]}`
              : 'Au dépôt',
      ),
    );
    row.append(info, el('span', 'ph-val', driving ? '' : outside ? 'Ramener' : 'Amener'));
    pick(box, row, {
      enter: async () => {
        if (driving) return;
        const r = await act('valet', k);
        P.msg = r?.ok
          ? { text: r.msg, kind: 'win' }
          : { text: r?.msg || 'Le voiturier ne répond pas.', kind: 'lose' };
        render();
      },
    });
  }
}

/* Interphone : quelqu'un sonne chez toi (en ligne) ; on lui ouvre d'ici. */
const ringNames = () => (isOnline() ? player.ringNames || [] : []);
function renderDoor(box) {
  if (!isOnline()) {
    box.append(
      el('p', 'ph-fine', 'En solo, personne ne sonne. En ligne, tes amis sonnent en bas de chez toi.'),
    );
    return;
  }
  const names = ringNames();
  box.append(el('div', 'ph-sub', names.length ? 'À ta porte' : 'Personne à la porte'));
  note(box);
  for (const name of names) {
    const row = el('div', 'ph-item');
    row.append(el('span', 'ph-name', `🔔 ${name}`), el('span', 'ph-val', 'Ouvrir'));
    pick(box, row, {
      enter: async () => {
        const r = await act('door', name);
        P.msg = r?.ok ? { text: r.msg, kind: 'win' } : { text: r?.msg || 'Pas de réponse.', kind: 'lose' };
        render();
      },
    });
  }
  box.append(el('p', 'ph-fine', "Tu dois être chez toi pour l'accueillir : il monte directement."));
}

function renderCars(box) {
  box.append(
    el(
      'div',
      'ph-sub',
      `Payée par virement (compte courant : ${euros(player.bank)}). Livrée dans ton garage s'il reste une place, sinon devant la concession`,
    ),
  );
  note(box);
  shopItems(player, 'concession').forEach((it, i) => {
    if (!it.ownCar) return;
    const row = el('div', 'ph-car'),
      price = costOf(it, CONCESSION.kind).ttc,
      owned = isOwned(it, player),
      sure = P.confirm === i,
      info = el('div', 'ph-carinfo');
    info.append(el('span', 'ph-name', it.l), el('span', 'ph-fine', `${it.tab} · ${it.d}`));
    row.append(
      info,
      el(
        'span',
        'ph-val' + (sure ? ' ph-sure' : ''),
        owned ? '✔ À toi' : sure ? `Acheter ${euros(price)} ?` : euros(price),
      ),
    );
    pick(box, row, {
      enter: async () => {
        if (owned) return;
        if (!sure) {
          P.confirm = i;
          return render();
        }
        P.confirm = -1;
        const r = await act('phoneCar', { i, l: it.l });
        P.msg = r?.ok ? { text: r.msg, kind: 'win' } : { text: r?.msg || 'Achat refusé.', kind: 'lose' };
        P.row = 0;
        render();
      },
    });
  });
}

/* Compte : la progression en ligne est gardée par le serveur. Passkey et code de récupération ouvrent le
   compte sur un autre ordinateur. Le défi de la passkey est demandé dès l'ouverture de l'appli : Safari ne
   crée une passkey que tout de suite après l'appui sur une touche. */
const ACC = { options: null, want: false, code: null };
let webauthn = null;
const loadWebauthn = () => (webauthn ||= import('@simplewebauthn/browser'));
function accountMsg(ok, text) {
  P.msg = { kind: ok ? 'win' : 'lose', text };
  if (P.app?.id === 'compte') render();
}
async function createPasskey() {
  if (P.busy) return; // fenêtre déjà ouverte : un second appui l'annulerait
  const o = ACC.options;
  if (!o) {
    ACC.want = true;
    requestPasskeyOptions();
    return accountMsg(true, 'Préparation de la passkey...');
  }
  ACC.want = false;
  P.busy = true;
  let response;
  try {
    const { startRegistration } = await loadWebauthn();
    response = await startRegistration({ optionsJSON: o });
  } catch {
    // annulée : le même défi reste valable pour réessayer (le serveur ne l'efface qu'à la réponse)
    accountMsg(false, 'Passkey non créée.');
    return;
  } finally {
    P.busy = false;
  }
  ACC.options = null;
  sendPasskeyRegistration(response);
}
on('passkeyOptions', (o) => {
  ACC.options = o;
  if (ACC.want) createPasskey();
});
on('passkeyRegistered', (ok) => {
  accountMsg(ok, ok ? '🔑 Passkey créée.' : 'Passkey refusée (déjà enregistrée ?).');
});
on('recoveryCode', (code) => {
  ACC.code = code;
  if (P.app?.id === 'compte') render();
});
// « aujourd'hui », « hier » ou « le 9 déc. » (avec l'année si ce n'est pas celle-ci)
function dayOf(t) {
  const d = new Date(t),
    today = new Date();
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== today.getFullYear()) opts.year = 'numeric';
  return 'le ' + d.toLocaleDateString('fr-FR', opts);
}
// une passkey : son gestionnaire (iCloud, Google, Windows Hello...), synchronisée ou non, et ses dates
function passkeyCard(p) {
  const kind = p.synced === true ? 'synchronisée' : p.synced === false ? 'non synchronisée' : '';
  const head = el('div', 'ph-pkname');
  head.append(el('b', '', p.by || 'Passkey'), kind ? ` · ${kind}` : '');
  const when = [p.created && `créée ${dayOf(p.created)}`, p.used && `utilisée ${dayOf(p.used)}`].filter(
    Boolean,
  );
  const card = el('div', 'ph-pk');
  card.append(head, el('div', 'ph-fine', when.join(' · ')));
  return card;
}
function renderAccount(box) {
  const acc = onlineAccount();
  if (!isOnline() || !acc) {
    box.append(el('p', 'ph-fine', 'Joue en ligne pour avoir un compte : ta progression y est gardée.'));
    return;
  }
  const n = acc.passkeys.length;
  box.append(
    el('div', 'ph-accname', acc.name),
    el('div', 'ph-sub', n ? `🔑 ${n} passkey${n > 1 ? 's' : ''}` : 'Aucune passkey'),
  );
  for (const p of acc.passkeys) box.append(passkeyCard(p));
  if (n)
    box.append(
      el(
        'p',
        'ph-fine',
        "Une passkey synchronisée suit tous tes appareils. N'en ajoute une que pour un appareil qui ne la voit pas.",
      ),
    );
  else if (!accountSecured())
    box.append(
      el(
        'p',
        'ph-fine',
        "Ton compte n'est gardé que par ce navigateur. Crée une passkey ou note un code pour le retrouver ailleurs.",
      ),
    );
  const row = (label, enter) => pick(box, el('div', 'ph-item', label), { enter });
  row(n ? '🔑 Ajouter une passkey' : '🔑 Créer une passkey', createPasskey);
  row('🧾 Code de récupération', () => {
    ACC.code = null;
    requestRecoveryCode();
  });
  const del = P.rows.length;
  row(
    P.confirm === del ? `Supprimer ? ${keyName('Entrée', 'a')} pour confirmer` : '🗑️ Supprimer mon compte',
    () => {
      if (P.confirm !== del) {
        P.confirm = del;
        return render();
      }
      deleteAccount();
    },
  );
  if (ACC.code) {
    box.append(
      el('div', 'ph-code', ACC.code),
      el(
        'p',
        'ph-fine',
        "Note-le : il ouvre ton compte sur un autre ordinateur. L'ancien code ne marche plus.",
      ),
    );
  }
  note(box);
}

/* Missions : la mission en cours (GPS, abandon), puis la progression de chaque histoire et les missions à
   rejouer. */
function missionRow(box, name, detail, value, enter) {
  const row = el('div', 'ph-car ph-mission' + (enter ? '' : ' off')),
    head = el('div', 'ph-item-line');
  head.append(el('span', 'ph-name', name), el('span', 'ph-val', value));
  row.append(head, el('span', 'ph-fine', detail));
  if (enter) pick(box, row, { enter });
  else box.append(row);
}
const answer = (text) => {
  P.msg = { text, kind: 'win' };
  render();
};
function renderMissions(box) {
  note(box);
  const m = player.mission;
  if (m) {
    const s = storyOf(m.story);
    box.append(el('div', 'ph-sub', 'En cours'));
    const card = el('div', 'ph-car ph-mission');
    card.append(
      el('span', 'ph-name', `${s?.emoji ?? ''} ${m.title}`),
      el('span', 'ph-fine', `Étape ${m.n}/${m.total} : ${m.text}`),
    );
    box.append(card);
    if (m.target)
      pick(box, el('div', 'ph-item ph-act', `📍 GPS : ${m.target.label || 'destination'}`), {
        enter: () => {
          goToPlace(m.target);
          answer('GPS lancé.');
        },
      });
    const i = P.rows.length;
    pick(
      box,
      el(
        'div',
        'ph-item ph-act',
        P.confirm === i ? `Abandonner ? ${keyName('Entrée', 'a')} pour confirmer` : '✖ Abandonner',
      ),
      {
        enter: async () => {
          if (P.confirm !== i) {
            P.confirm = i;
            return render();
          }
          P.confirm = -1;
          const r = await abortMission();
          P.row = 0;
          answer(r?.msg || 'Mission abandonnée.');
        },
      },
    );
  }
  const stories = missionList(player).filter((s) => s.missions.length);
  if (!stories.length) {
    box.append(el('p', 'ph-fine', "Personne n'a de mission pour toi pour l'instant."));
    return;
  }
  const all = stories.flatMap((s) => s.missions),
    done = all.filter((x) => x.state === 'done').length;
  box.append(el('div', 'ph-sub', `Progression : ${done}/${all.length} missions`));
  for (const s of stories) {
    const n = s.missions.filter((x) => x.state === 'done').length;
    box.append(el('div', 'ph-sub', `${s.emoji} ${s.name} · ${n}/${s.missions.length}`));
    for (const x of s.missions) {
      if (x.state === 'done')
        missionRow(box, `✔ ${x.title}`, x.locked || `Rejouer : ${euros(x.reward)}`, 'Rejouer', async () =>
          answer(await askReplay(x.id)),
        );
      else if (x.state === 'next')
        missionRow(box, x.title, x.locked || `Disponible · ${euros(x.reward)}`, '📍', () => {
          goToPlace({ x: s.x, y: s.y, label: s.name });
          answer('GPS lancé.');
        });
      else missionRow(box, `🔒 ${x.title}`, x.locked || 'Plus tard', '', null);
    }
  }
}

const APPS = [
  { id: 'wazo', name: 'Wazo', icon: '🐦', bg: '#33ccff', render: renderWazo },
  { id: 'messages', name: 'Messages', icon: '💬', bg: '#2fb350', render: renderMessages, live: true },
  { id: 'missions', name: 'Missions', icon: '🎯', bg: '#e8862b', render: renderMissions, live: true },
  { id: 'plans', name: 'Plans', icon: '🗺️', bg: '#e9e4d8', run: () => (closePhone(), openMap()) },
  { id: 'joueurs', name: 'Joueurs', icon: '👥', bg: '#5a55d6', render: renderPlayers, live: true },
  { id: 'banque', name: 'Banque', icon: '🏦', bg: '#000091', render: renderBank },
  { id: 'auto', name: 'Concession', icon: '🏎️', bg: '#1b1b1b', render: renderCars },
  { id: 'voiturier', name: 'Voiturier', icon: '🚗', bg: '#b8873b', render: renderValet, live: true },
  { id: 'interphone', name: 'Interphone', icon: '🔔', bg: '#6b4f3a', render: renderDoor, live: true },
  { id: 'compte', name: 'Compte', icon: '🔐', bg: '#3a3d46', render: renderAccount },
];

/* ---------- écran ---------- */

function renderHome() {
  const grid = el('div', 'ph-apps');
  APPS.forEach((a, i) => {
    const b = el('div', 'ph-app' + (i === P.sel ? ' sel' : ''));
    const ic = el('span', 'ph-icon', a.icon);
    ic.style.background = a.bg;
    const n = a.id === 'messages' ? unread() : a.id === 'interphone' ? ringNames().length : 0;
    if (n) ic.append(el('span', 'ph-badge', String(n)));
    // compte gardé par ce seul navigateur : une pastille tant qu'il n'a ni passkey ni code
    if (a.id === 'compte' && isOnline() && !accountSecured()) ic.append(el('span', 'ph-badge', '!'));
    b.append(ic, el('span', 'ph-label', a.name));
    grid.append(b);
  });
  screen.append(grid);
}
function render() {
  screen.replaceChildren();
  P.rows = [];
  // un appel passe par-dessus toutes les applis
  if (inCall()) {
    screen.className = '';
    const box = el('div', 'ph-body');
    screen.append(box);
    return renderCall(box, el);
  }
  const a = P.app;
  // Wazo prend tout l'écran, comme une appli de navigation
  // Wazo prend tout l'écran ; une conversation garde son titre et sa saisie, seuls les messages défilent
  screen.className = a?.id === 'wazo' ? 'full' : P.thread ? 'chat' : '';
  if (!a) return renderHome();
  const box = el('div', 'ph-body');
  if (a.id !== 'wazo')
    screen.append(el('div', 'ph-title', P.thread ? `💬 ${P.thread}` : `${a.icon} ${a.name}`));
  screen.append(box);
  a.render(box);
  screen.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}
function openApp(a) {
  if (a.run) return a.run();
  P.app = a;
  P.thread = null;
  P.msg = null;
  if (a.id === 'compte' && isOnline()) {
    ACC.code = null;
    loadWebauthn();
    requestPasskeyOptions();
  }
  P.confirm = -1;
  P.row = 0;
  render();
}
function goHome() {
  P.app = null;
  P.thread = null;
  render();
}

function openPhone() {
  if (!S.running || S.over || S.shop || S.mapOpen) return;
  // il se rallume sur la dernière appli : Wazo reste à portée d'une touche en voiture
  P.open = true;
  P.msg = null;
  P.confirm = -1;
  if (pad.on) P.row = 0; // A sert aussi à courir : pas de ligne « acheter » déjà choisie
  root.classList.remove('hidden');
  render();
}
function closePhone() {
  chatInput.blur();
  P.open = false;
  P.byCall = false;
  P.auto = false;
  root.classList.add('hidden');
}
const phoneOpen = () => P.open;
/** Wazo ou un appel affiché : rien à y choisir, la croix et les boutons de la manette restent au jeu. */
const phoneHandsFree = () => P.open && (P.app?.id === 'wazo' || inCall());
/**
 * Échap ou Retour arrière : de l'appli à l'accueil, puis on range le téléphone. Quand la souris est capturée,
 * Échap arrive à la fois en touche et en perte de capture : un seul retour par appui.
 */
let backAt = -Infinity;
function phoneBack(unlocked = false) {
  if (unlocked && P.busy) return;
  const now = performance.now();
  if (now - backAt < 250) return;
  backAt = now;
  // pendant un appel, Échap range le téléphone sans raccrocher ; la souris libérée (fenêtre du micro) ne
  // range rien
  if (inCall()) {
    if (!unlocked) closePhone();
  } else if (P.thread) {
    chatInput.blur();
    P.thread = null;
    render();
  } else if (P.app) goHome();
  else closePhone();
}
// mode voiture : en montant en voiture, le téléphone se pose sur Wazo ; il se range en descendant s'il
// s'était ouvert tout seul (le joueur qui l'a fermé en route ne le revoit qu'à la voiture suivante)
on('vehicleChange', (pl) => {
  if (pl !== player) return;
  if (player.car) {
    if (P.open) return;
    P.app = APPS[0];
    P.thread = null;
    openPhone();
    P.auto = P.open;
  } else if (P.auto) closePhone();
});
/**
 * Touche du clavier, téléphone sorti. Accueil : les flèches choisissent l'appli, Entrée l'ouvre, Retour
 * arrière (ou Échap) range le téléphone. Dans une appli : haut et bas choisissent la ligne (ou font défiler), gauche et
 * droite changent sa valeur, Entrée la valide, Retour arrière revient à l'accueil. Renvoie true si la touche
 * a servi.
 */
function phoneKey(code) {
  if (inCall()) return callKey(code);
  if (!P.app) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[code];
    if (move) {
      const n = P.sel + move;
      if (n >= 0 && n < APPS.length) P.sel = n;
      render();
    } else if (code === 'Enter') openApp(APPS[P.sel]);
    else if (code === 'Backspace') phoneBack();
    else return false;
    return true;
  }
  const row = P.rows[P.row];
  if (code === 'Backspace') phoneBack();
  else if (code === 'ArrowUp' || code === 'ArrowDown') {
    const d = code === 'ArrowUp' ? -1 : 1;
    if (P.rows.length) {
      P.row = Math.max(0, Math.min(P.rows.length - 1, P.row + d));
      P.confirm = -1;
      render();
    } else (screen.querySelector('.ph-chat') ?? screen).scrollTop += d * 60;
  } else if (code === 'ArrowLeft') row?.left?.();
  else if (code === 'ArrowRight') row?.right?.();
  else if (code === 'Enter') {
    if (P.thread)
      render(); // la saisie a perdu la main (clic) : on la lui rend
    else row?.enter?.();
  } else return false;
  return true;
}

/** À chaque image : relève les notifications, range le téléphone si la partie s'arrête, rafraîchit l'appli. */
function updPhone() {
  updCall();
  if (bannerUntil && performance.now() > bannerUntil) {
    bannerUntil = 0;
    banner.classList.add('hidden');
  }
  for (const t of player.toasts)
    if (!seen.has(t)) {
      seen.add(t);
      inbox.unshift({ s: t.s, at: clockText(S.clock) });
      if (inbox.length > 40) inbox.pop();
    }
  if (!P.open) return;
  if (!S.running || S.over || S.shop || S.paused) return closePhone();
  const wazo = P.app?.id === 'wazo' && !inCall();
  if (wazo) drawWazo();
  if (++P.tick % 12) return;
  clock.textContent = clockText(S.clock);
  if (inCall()) render();
  else if (wazo) wazoInfo();
  else if (P.app?.live && !P.thread) render();
}
// argent changé (achat, virement, ou instantané du serveur) : la banque ouverte suit
on('personal', () => {
  if (P.open && P.app?.id === 'banque' && bankState() !== P.shown) render();
});
// appel qui commence ou qui finit : le téléphone sort tout seul pour un appel entrant, et se range après
on('phoneCall', (kind) => {
  if (kind === 'ring' && !P.open) {
    openPhone();
    P.byCall = P.open;
    if (!P.open) toast(`📞 ${CALL.name} t'appelle`);
  } else if (!inCall() && P.byCall) {
    P.byCall = false;
    closePhone();
  } else if (P.open) render();
});
export { closePhone, openPhone, phoneBack, phoneHandsFree, phoneKey, phoneOpen, updPhone };
