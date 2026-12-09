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
import { clockText } from '../systems/daynight.js';
import { LDDS_CAP, LIVRET_CAP } from '../systems/market.js';
import { KMH, UNITS_PER_METER, WORLD } from '../world/layout.js';
import { RADARS, radarAhead } from '../world/places.js';
import { openMap } from './bigmap.js';
import { MAPC, ROUTE_COLOR } from './minimap.js';
import { gps, gpsHint } from '../game/gps.js';

const $ = (id) => document.getElementById(id);
const root = $('phone'),
  screen = $('phscreen'),
  clock = $('phclock');

const P = { open: false, app: null, sel: 0, tick: 0, msg: null, confirm: -1, shown: '' };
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

/* Wazo : un plan qui suit le joueur, cap en haut et incliné comme un GPS, redessiné à chaque image (updPhone),
   et sous le plan la vitesse et les alertes, rafraîchies quelques fois par seconde */
const WZ = { cv: null, hint: null, info: null, rot: 0, r: 500 };
const heading = () => (player.car ? player.car.a : player.a);

function renderWazo(box) {
  const map = el('div', 'ph-map');
  WZ.cv = el('canvas');
  WZ.hint = el('div', 'ph-hint hidden');
  map.append(WZ.cv, WZ.hint);
  WZ.info = el('div', 'ph-body');
  WZ.rot = -(heading() + PI / 2);
  box.append(map, WZ.info);
  wazoInfo();
  drawWazo();
}

function wazoInfo() {
  const box = WZ.info,
    c = player.car,
    me = posOf(player);
  box.replaceChildren();
  const ahead = c && radarAhead(c.x, c.y, c.a),
    lim = ahead && ahead.r.lim + (S.event?.radar || 0),
    kmh = c ? Math.round(Math.abs(c.fwd) * KMH) : 0;
  const bar = el('div', 'ph-wbar'),
    speed = el('div', 'ph-wspeed' + (lim && kmh > lim ? ' bad' : ''));
  speed.append(el('b', '', c ? String(kmh) : '🚶'), el('small', '', c ? 'km/h' : 'à pied'));
  bar.append(speed);
  if (ahead) bar.append(el('div', 'ph-wlim', String(lim)));
  const cops =
    S.cars.filter((k) => k.cop && !k.wreck && hyp(k.x - me.x, k.y - me.y) < POLICE_NEAR).length +
    S.peds.filter((p) => isLaw(p) && p.state !== 'dead' && hyp(p.x - me.x, p.y - me.y) < POLICE_NEAR).length;
  const lines = el('div', 'ph-wlines');
  if (ahead)
    lines.append(el('div', 'ph-alert' + (kmh > lim ? ' bad' : ''), `📸 Radar dans ${meters(ahead.d)}`));
  else {
    const r = RADARS.reduce((p, q) => (hyp(p.x - me.x, p.y - me.y) < hyp(q.x - me.x, q.y - me.y) ? p : q));
    lines.append(
      el(
        'div',
        'ph-fine',
        `📸 Radar ${r.y < WORLD / 2 ? 'périph nord' : 'périph sud'} : ${meters(hyp(r.x - me.x, r.y - me.y))}`,
      ),
    );
  }
  lines.append(
    el('div', 'ph-fine', cops ? `🚓 ${cops} policier${cops > 1 ? 's' : ''} à 100 m` : '🚓 Pas de police'),
  );
  if (player.wanted > 0) lines.append(el('div', 'ph-fine', `⭐ Recherché ${'★'.repeat(player.wanted)}`));
  if (S.event?.radar) lines.append(el('div', 'ph-fine', `⚠️ ${S.event.name}`));
  bar.append(lines);
  box.append(bar);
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
    a = heading();
  WZ.rot += angDiff(WZ.rot, -(a + PI / 2)) * 0.1;
  const range = car ? 380 + clamp(Math.abs(car.fwd) / 7, 0, 1) * 420 : 260; // dézoom avec la vitesse
  WZ.r += (range - WZ.r) * 0.05;
  const k = w / 2 / WZ.r,
    cx = w / 2,
    cy = h * 0.7, // le joueur en bas du plan : on voit surtout ce qui arrive
    cos = Math.cos(WZ.rot),
    sin = Math.sin(WZ.rot);
  const at = (x, y) => {
    const dx = (x - P.x) * k,
      dy = (y - P.y) * k;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#56664a';
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(cx, cy);
  g.rotate(WZ.rot);
  g.scale(k, k);
  g.translate(-P.x, -P.y);
  g.drawImage(MAPC, 0, 0, WORLD, WORLD);
  if (gps.route) {
    const pts = [P, ...gps.route.road, gps.route.to];
    g.lineJoin = g.lineCap = 'round';
    for (const [lw, col] of [
      [11, 'rgba(0,0,0,.5)'],
      [7, ROUTE_COLOR[gps.route.kind]],
    ]) {
      g.strokeStyle = col;
      g.lineWidth = (lw * dpr) / k;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
  }
  g.restore();
  // radars, police et autres joueurs, toujours droits
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${14 * dpr}px system-ui`;
  for (const r of RADARS) g.fillText('📸', ...at(r.x, r.y));
  const dot = (x, y, col, rad) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, rad * dpr, 0, TAU);
    g.fill();
  };
  const blink = Math.floor(S.time / 8) % 2 ? '#3d7bff' : '#ff3b3b';
  for (const c of S.cars) if (c.cop && !c.wreck) dot(...at(c.x, c.y), blink, 4);
  for (const r of remotes.values()) if (r.view) dot(...at(r.view.x, r.view.y), r.color, 5);
  // le joueur : une flèche bleue dans un rond blanc, comme sur les GPS
  dot(cx, cy, '#fff', 11);
  g.save();
  g.translate(cx, cy);
  g.rotate(a + WZ.rot + PI / 2);
  g.fillStyle = '#1e6bff';
  g.beginPath();
  g.moveTo(0, -8 * dpr);
  g.lineTo(6 * dpr, 6 * dpr);
  g.lineTo(0, 3 * dpr);
  g.lineTo(-6 * dpr, 6 * dpr);
  g.closePath();
  g.fill();
  g.restore();
  // prochaine consigne du GPS, en bandeau
  const txt = gps.turn && gps.route ? gpsHint() : '';
  WZ.hint.classList.toggle('hidden', !txt);
  if (txt && WZ.hint.textContent !== txt) WZ.hint.textContent = txt;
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
  { id: 'banque', name: 'Banque', icon: '🏦', bg: '#000091', render: renderBank },
  { id: 'auto', name: 'Concession', icon: '🏎️', bg: '#1b1b1b', render: renderCars },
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
  root.classList.add('hidden');
}
const phoneOpen = () => P.open;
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
export { closePhone, openPhone, phoneKey, phoneOpen, updPhone };
