// Téléphone du joueur (touche N) : écran d'accueil et applis. Surcouche DOM qui ne met rien en pause, même en
// solo : on peut conduire en regardant Wazo. Les achats et virements passent par les actions (act), que le
// serveur vérifie en ligne.
import { on } from '../core/events.js';
import { S, mouse, player, posOf, pp } from '../core/state.js';
import { PI, TAU, angDiff, clamp, fmt, hyp } from '../core/utils.js';
import { isLaw } from '../entities/peds.js';
import { act } from '../game/act.js';
import { isOnline, onlineName, remotes } from '../net/client.js';
import { CONCESSION, costOf, isOwned, shopItems } from '../systems/shops.js';
import { HOURS_PER_FRAME, clockText } from '../systems/daynight.js';
import { LDDS_CAP, LIVRET_CAP } from '../systems/market.js';
import { KMH, UNITS_PER_METER, WORLD } from '../world/layout.js';
import { RADARS, radarAhead } from '../world/places.js';
import { openMap } from './bigmap.js';
import { navMap } from './navmap.js';
import { gps } from '../game/gps.js';

const $ = (id) => document.getElementById(id);
const root = $('phone'),
  screen = $('phscreen'),
  clock = $('phclock');

const P = { auto: false, open: false, app: null, sel: 0, tick: 0, msg: null, confirm: -1, shown: '' };
const COLS = 3; // icônes par rangée sur l'écran d'accueil
// notifications reçues pendant la partie, pour l'appli Messages (la plus récente en premier)
const inbox = [],
  seen = new WeakSet();
const POLICE_NEAR = 100 * UNITS_PER_METER;

const euros = (v) => fmt(v) + ' €';
const meters = (d) => {
  const m = d / UNITS_PER_METER;
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
};
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(text, cls, fn) {
  const b = el('button', cls, text);
  b.onclick = fn;
  return b;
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
const WZ = { cv: null, turn: null, speed: null, lim: null, alert: null, eta: null, rot: 0, r: 500 };
const heading = () => (player.car ? player.car.a : player.a);
const night = () => S.clock < 7 || S.clock >= 20;
const ROUTE = ['#1a6fc4', '#3cb4ff']; // bord et coeur de l'itinéraire
const AVG_SPEED = 45 / KMH; // vitesse moyenne supposée en ville, pour l'heure d'arrivée (unités par image)

function renderWazo(box) {
  const map = el('div', 'ph-map');
  WZ.cv = el('canvas');
  WZ.turn = el('div', 'wz-turn hidden');
  WZ.alert = el('div', 'wz-alert hidden');
  const corner = el('div', 'wz-corner');
  WZ.speed = el('div', 'wz-speed');
  WZ.lim = el('div', 'wz-lim hidden');
  corner.append(WZ.speed, WZ.lim);
  map.append(WZ.cv, WZ.turn, WZ.alert, corner);
  WZ.eta = el('div', 'wz-eta');
  WZ.rot = -(heading() + PI / 2);
  box.append(map, WZ.eta);
  wazoInfo();
  drawWazo();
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
    lim = ahead && ahead.r.lim + (S.event?.radar || 0),
    kmh = c ? Math.round(Math.abs(c.fwd) * KMH) : 0;
  WZ.speed.replaceChildren(el('b', '', c ? String(kmh) : '🚶'), el('small', '', c ? 'km/h' : 'à pied'));
  WZ.speed.classList.toggle('bad', !!lim && kmh > lim);
  WZ.lim.classList.toggle('hidden', !lim);
  if (lim) WZ.lim.textContent = lim;
  // une alerte à la fois : le radar devant soi d'abord, sinon la police proche
  const cop = nearestCop(me);
  let alert = null;
  if (ahead) alert = ['📷', 'Radar', meters(ahead.d), 'radar'];
  else if (cop < POLICE_NEAR * 3) alert = ['👮', 'Police signalée', meters(cop), 'police'];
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
    WZ.turn.replaceChildren(el('span', 'wz-arrow', arrow), el('b', '', meters(t.dist)), el('span', '', say));
  }
  if (gps.route) {
    const pts = [pp(), ...gps.route.road, gps.route.to];
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += hyp(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const hours = (d / AVG_SPEED) * HOURS_PER_FRAME;
    WZ.eta.replaceChildren(
      el('b', '', clockText(S.clock + hours)),
      el('span', '', `${Math.max(1, Math.round(hours * 60))} min`),
      el('span', '', meters(d)),
    );
  } else WZ.eta.replaceChildren(el('span', 'ph-fine', 'Où va-t-on ? Pose une destination sur la carte (G).'));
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
  const dpr = devicePixelRatio || 1,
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
  const range = car ? 380 + clamp(Math.abs(car.fwd) / 7, 0, 1) * 420 : 260; // dézoom avec la vitesse
  WZ.r += (range - WZ.r) * 0.05;
  const k = w / 2 / WZ.r,
    cx = w / 2,
    cy = h * 0.72, // le joueur en bas du plan : on voit surtout ce qui arrive
    cos = Math.cos(WZ.rot),
    sin = Math.sin(WZ.rot);
  const at = (x, y) => {
    const dx = (x - P.x) * k,
      dy = (y - P.y) * k;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  };
  const seen = (x, y) => x > -30 && x < w + 30 && y > -30 && y < h + 30;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = dark ? '#1c2230' : '#efebe1';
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
  g.fillStyle = '#1e6bff';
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

function renderMessages(box) {
  if (!inbox.length) {
    box.append(el('p', 'ph-fine', "Aucun message. Même ta mère ne t'écrit plus."));
    return;
  }
  for (const m of inbox) {
    const b = el('div', 'ph-bubble');
    b.append(el('span', 'ph-time', m.at), el('span', '', m.s));
    box.append(b);
  }
}

function renderPlayers(box) {
  if (!isOnline()) {
    box.append(el('p', 'ph-fine', 'Tu joues en solo. Passe en ligne pour voir les autres joueurs.'));
    return;
  }
  const me = posOf(player),
    list = [...remotes.values()];
  box.append(el('div', 'ph-sub', `${list.length + 1} joueur${list.length ? 's' : ''} en ligne`));
  const mine = el('div', 'ph-item');
  mine.append(el('span', 'ph-name', `${onlineName()} (toi)`));
  box.append(mine);
  for (const r of list) {
    const row = el('div', 'ph-item'),
      dot = el('span', 'ph-dot');
    dot.style.background = r.color;
    row.append(
      dot,
      el('span', 'ph-name', r.name),
      el('span', 'ph-val', r.view ? meters(hyp(r.view.x - me.x, r.view.y - me.y)) : '...'),
    );
    box.append(row);
  }
}

const ACCOUNTS = [
  ['livret', 'Livret A', LIVRET_CAP],
  ['ldds', 'LDDS', LDDS_CAP],
];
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
  const input = el('input', 'ph-input');
  input.type = 'text'; // le clavier du jeu ignore les champs texte
  input.inputMode = 'numeric';
  input.placeholder = 'Montant en €';
  box.append(input);
  const grid = el('div', 'ph-grid');
  const move = (from, to) => async () => {
    const v = Math.floor(Number(input.value.replace(/\s/g, '').replace(',', '.')));
    if (!(v > 0)) {
      P.msg = { text: 'Indique un montant.', kind: 'lose' };
      return render();
    }
    const r = await act('bank', { op: 'move', from, to, v });
    P.msg = { text: r?.msg || 'La banque ne répond pas.', kind: r?.kind || 'lose' };
    render();
  };
  for (const [k, name] of ACCOUNTS) {
    grid.append(button(`Compte → ${name}`, 'ph-btn', move('bank', k)));
    grid.append(button(`${name} → Compte`, 'ph-btn', move(k, 'bank')));
  }
  box.append(grid);
  note(box);
  box.append(el('p', 'ph-fine', "Dépôts et retraits d'espèces, Bourse et crédits : au guichet."));
}

function renderCars(box) {
  box.append(el('div', 'ph-sub', 'Livraison devant la concession, à Neuilly'));
  note(box);
  shopItems(player, 'concession').forEach((it, i) => {
    if (!it.ownCar) return;
    const row = el('div', 'ph-car'),
      price = costOf(it, CONCESSION.kind).ttc,
      owned = isOwned(it, player),
      info = el('div', 'ph-carinfo');
    info.append(el('span', 'ph-name', it.l), el('span', 'ph-fine', `${it.tab} · ${it.d}`));
    row.append(info);
    if (owned) row.append(el('span', 'ph-val', '✔ À toi'));
    else {
      const sure = P.confirm === i;
      row.append(
        button(
          sure ? `Confirmer ${euros(price)}` : euros(price),
          'ph-btn' + (sure ? ' ok' : ''),
          async () => {
            if (!sure) {
              P.confirm = i;
              return render();
            }
            P.confirm = -1;
            const r = await act('phoneCar', { i, l: it.l });
            P.msg = r?.ok ? { text: r.msg, kind: 'win' } : { text: r?.msg || 'Achat refusé.', kind: 'lose' };
            render();
            screen.scrollTop = 0;
          },
        ),
      );
    }
    box.append(row);
  });
}

const APPS = [
  { id: 'wazo', name: 'Wazo', icon: '🐦', bg: '#2bb5f0', render: renderWazo },
  { id: 'messages', name: 'Messages', icon: '💬', bg: '#2fb350', render: renderMessages, live: true },
  { id: 'plans', name: 'Plans', icon: '🗺️', bg: '#e9e4d8', run: () => (closePhone(), openMap()) },
  { id: 'joueurs', name: 'Joueurs', icon: '👥', bg: '#5a55d6', render: renderPlayers, live: true },
  // mouse : appli qui se manipule à la souris (champs, boutons) ; les autres laissent la souris au jeu
  { id: 'banque', name: 'Banque', icon: '🏦', bg: '#000091', render: renderBank, mouse: true },
  { id: 'auto', name: 'Concession', icon: '🏎️', bg: '#1b1b1b', render: renderCars, mouse: true },
];

/* ---------- écran ---------- */

function renderHome() {
  const grid = el('div', 'ph-apps');
  APPS.forEach((a, i) => {
    const b = el('button', 'ph-app' + (i === P.sel ? ' sel' : ''));
    const ic = el('span', 'ph-icon', a.icon);
    ic.style.background = a.bg;
    b.append(ic, el('span', 'ph-label', a.name));
    b.onclick = () => openApp(a);
    grid.append(b);
  });
  screen.append(grid);
}
function render() {
  screen.replaceChildren();
  const a = P.app;
  if (!a) return renderHome();
  const head = el('div', 'ph-head');
  head.append(button('‹', 'ph-back', goHome), el('span', 'ph-title', `${a.icon} ${a.name}`));
  const box = el('div', 'ph-body');
  screen.append(head, box);
  a.render(box);
}
function openApp(a) {
  if (a.run) return a.run();
  P.app = a;
  P.msg = null;
  P.confirm = -1;
  render();
}
function goHome() {
  P.app = null;
  render();
}

function openPhone() {
  if (!S.running || S.over || S.shop || S.mapOpen) return;
  // il se rallume sur la dernière appli : Wazo reste à portée d'une touche en voiture
  P.open = true;
  P.msg = null;
  P.confirm = -1;
  mouse.down = false;
  root.classList.remove('hidden');
  render();
}
function closePhone() {
  P.open = false;
  P.auto = false;
  root.classList.add('hidden');
}
const phoneOpen = () => P.open;
/** Le téléphone a besoin du pointeur (Banque, Concession) : la souris ne pilote plus la caméra. */
const phoneNeedsMouse = () => P.open && !!P.app?.mouse;
/** Clic dans la ville pendant une appli à la souris : retour à l'accueil, la souris revient au jeu. */
function phoneHome() {
  if (P.app) goHome();
}
// mode voiture : en montant en voiture, le téléphone se pose sur Wazo ; il se range en descendant s'il
// s'était ouvert tout seul (le joueur qui l'a fermé en route ne le revoit qu'à la voiture suivante)
on('vehicleChange', (pl) => {
  if (pl !== player) return;
  if (player.car) {
    if (P.open) return;
    P.app = APPS[0];
    openPhone();
    P.auto = P.open;
  } else if (P.auto) closePhone();
});
/**
 * Touche du clavier, téléphone sorti. Accueil : les flèches choisissent l'appli, Entrée l'ouvre, Retour
 * arrière range le téléphone. Dans une appli : haut et bas font défiler, gauche ou Retour arrière reviennent
 * à l'accueil. Renvoie true si la touche a servi.
 */
function phoneKey(code) {
  if (!P.app) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[code];
    if (move) {
      const n = P.sel + move;
      if (n >= 0 && n < APPS.length) P.sel = n;
      render();
    } else if (code === 'Enter') openApp(APPS[P.sel]);
    else if (code === 'Backspace') closePhone();
    else return false;
    return true;
  }
  if (code === 'ArrowUp' || code === 'ArrowDown') screen.scrollTop += code === 'ArrowUp' ? -60 : 60;
  else if (code === 'ArrowLeft' || code === 'Backspace') goHome();
  else return false;
  return true;
}

/** À chaque image : relève les notifications, range le téléphone si la partie s'arrête, rafraîchit l'appli. */
function updPhone() {
  for (const t of player.toasts)
    if (!seen.has(t)) {
      seen.add(t);
      inbox.unshift({ s: t.s, at: clockText(S.clock) });
      if (inbox.length > 40) inbox.pop();
    }
  if (!P.open) return;
  if (!S.running || S.over || S.shop || S.paused) return closePhone();
  const wazo = P.app?.id === 'wazo';
  if (wazo) drawWazo();
  if (++P.tick % 12) return;
  clock.textContent = clockText(S.clock);
  if (wazo) wazoInfo();
  else if (P.app?.live && document.activeElement?.tagName !== 'INPUT') render();
}
// argent changé (achat, virement, ou instantané du serveur) : la banque ouverte suit
on('personal', () => {
  if (
    P.open &&
    P.app?.id === 'banque' &&
    bankState() !== P.shown &&
    document.activeElement?.tagName !== 'INPUT'
  )
    render();
});
export { closePhone, openPhone, phoneHome, phoneKey, phoneNeedsMouse, phoneOpen, updPhone };
