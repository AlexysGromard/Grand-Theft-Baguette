// Téléphone du joueur (touche N) : écran d'accueil et applis. Surcouche DOM qui ne met rien en pause, même en
// solo : on peut conduire en regardant Wazo. Les achats et virements passent par les actions (act), que le
// serveur vérifie en ligne.
import { on } from '../core/events.js';
import { S, mouse, player, posOf } from '../core/state.js';
import { fmt, hyp } from '../core/utils.js';
import { isLaw } from '../entities/peds.js';
import { act } from '../game/act.js';
import { isOnline, onlineName, remotes } from '../net/client.js';
import { CONCESSION, costOf, isOwned, shopItems } from '../systems/shops.js';
import { clockText } from '../systems/daynight.js';
import { LDDS_CAP, LIVRET_CAP } from '../systems/market.js';
import { KMH, UNITS_PER_METER, WORLD } from '../world/layout.js';
import { RADARS, radarAhead } from '../world/places.js';
import { openMap } from './bigmap.js';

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

function renderWazo(box) {
  const c = player.car;
  box.append(el('div', 'ph-speed', c ? `${Math.round(Math.abs(c.fwd) * KMH)}` : '🚶'));
  box.append(el('div', 'ph-sub', c ? 'km/h' : 'À pied'));
  const ahead = c && radarAhead(c.x, c.y, c.a);
  if (ahead) {
    const lim = ahead.r.lim + (S.event?.radar || 0),
      fast = Math.abs(c.fwd) * KMH > lim;
    box.append(el('div', 'ph-alert' + (fast ? ' bad' : ''), `📸 Radar ${lim} dans ${meters(ahead.d)}`));
  } else {
    const me = posOf(player),
      r = RADARS.reduce((a, b) => (hyp(a.x - me.x, a.y - me.y) < hyp(b.x - me.x, b.y - me.y) ? a : b));
    const side = r.y < WORLD / 2 ? 'périph nord' : 'périph sud';
    box.append(el('div', 'ph-row', `📸 Prochain radar : ${side}, à ${meters(hyp(r.x - me.x, r.y - me.y))}`));
  }
  const me = posOf(player);
  const cops =
    S.cars.filter((k) => k.cop && !k.wreck && hyp(k.x - me.x, k.y - me.y) < POLICE_NEAR).length +
    S.peds.filter((p) => isLaw(p) && p.state !== 'dead' && hyp(p.x - me.x, p.y - me.y) < POLICE_NEAR).length;
  box.append(
    el(
      'div',
      'ph-row',
      cops ? `🚓 ${cops} policier${cops > 1 ? 's' : ''} à moins de 100 m` : '🚓 Pas de police dans le coin',
    ),
  );
  box.append(
    el(
      'div',
      'ph-row',
      player.wanted > 0 ? `⭐ Recherché : ${'★'.repeat(player.wanted)}` : '😇 Personne ne te cherche',
    ),
  );
  if (S.event?.radar) box.append(el('div', 'ph-row', `⚠️ ${S.event.text}`));
  box.append(el('p', 'ph-fine', 'Wazo : la communauté des pigeons qui roulent.'));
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
  { id: 'wazo', name: 'Wazo', icon: '🐦', bg: '#2bb5f0', render: renderWazo, live: true },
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
  P.open = true;
  P.app = null;
  mouse.down = false;
  render();
  root.classList.remove('hidden');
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
  if (++P.tick % 12) return;
  clock.textContent = clockText(S.clock);
  if (P.app?.live && document.activeElement?.tagName !== 'INPUT') render();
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
