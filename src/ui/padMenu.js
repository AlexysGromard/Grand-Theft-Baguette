// Menus à la manette (écran titre, pause, boutiques, banque, casino, guide) : la croix ou le stick gauche passe
// d'un bouton à l'autre, A valide, B ferme, LB et RB changent d'onglet. L'élément choisi porte la classe pad-sel ;
// il n'a pas le focus du navigateur, pour ne rien changer au clavier.
import { stickDir } from '../core/pad.js';
import { closeBank } from './bank.js';
import { casinoPad, closeCasino } from './casino.js';
import { closeGuide } from './guide.js';
import { setPaused } from './menu.js';
import { nearest, neighbor, nudge } from './padFocus.js';
import { closeShop } from './shop.js';

const $ = (id) => document.getElementById(id);
// du plus haut au plus bas : le guide s'ouvre par-dessus la pause. first : bouton choisi à l'ouverture
const MENUS = [
  { id: 'guide', close: closeGuide },
  { id: 'casino', close: closeCasino, first: 'cplay' },
  { id: 'bank', close: closeBank },
  { id: 'shop', close: closeShop },
  { id: 'pause', close: () => setPaused(false), first: 'resume', list: true },
  { id: 'start', first: 'play' },
];
const DIRS = ['up', 'down', 'left', 'right'];

let sel = null, // élément choisi
  at = null, // sa place à l'écran : les boutiques recréent leurs boutons après un achat
  menu = null,
  lockUntil = 0, // A attend : le choix vient de changer tout seul
  editing = false; // montant en cours de changement : la croix agit sur lui, A ou B termine
const LOCK_MS = 350;

/** Menu affiché, ou undefined. */
const openMenu = () => MENUS.find((m) => !$(m.id).classList.contains('hidden'));

const shown = (e) => !e.disabled && e.getClientRects().length > 0;
const choices = () => [...$(menu.id).querySelectorAll('button, input, select')].filter(shown);
function rect(e) {
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

function edit(on) {
  editing = on;
  sel?.classList.toggle('pad-edit', on);
  // la banque ne recrée pas ses champs tant que l'un d'eux a le focus : le montant reste jusqu'au bouton d'achat
  if (on) sel.focus({ preventScroll: true });
}
function select(e) {
  if (sel !== e) {
    if (editing) edit(false);
    sel?.classList.remove('pad-sel');
  }
  sel = e;
  if (!e) return;
  e.classList.add('pad-sel');
  e.scrollIntoView({ block: 'nearest' });
  at = rect(e);
}
function resetFocus() {
  select(null);
  menu = null;
}
/** Même bouton après un nouveau rendu : seuls ses chiffres (prix, stock) ont pu changer. */
const same = (a, b) => a.textContent.replace(/[\d\s.,]/g, '') === b.textContent.replace(/[\d\s.,]/g, '');
/** L'élément choisi, ou le plus proche de sa place s'il a disparu (achat, onglet, nouvelle main au casino). */
function keepFocus(now) {
  if (sel?.isConnected && shown(sel)) {
    at = rect(sel);
    return;
  }
  const all = choices(),
    first = !at && menu.first && $(menu.first);
  if (first && shown(first)) return select(first);
  const body = all.filter((e) => !e.classList.contains('tab')),
    from = body.length ? body : all;
  if (!at) return select(from[0] ?? null);
  const old = sel,
    next = from[nearest(from.map(rect), at)] ?? null;
  // A appuyé plusieurs fois ne doit pas acheter ce qui a pris la place du premier article
  if (old && next && !same(old, next)) lockUntil = now + LOCK_MS;
  select(next);
}

const fire = (e, type) => e.dispatchEvent(new Event(type, { bubbles: true }));
/** Gauche ou droite sur un réglage : change sa valeur. Faux si l'élément n'en a pas. */
function adjust(e, d) {
  if (e instanceof HTMLSelectElement) {
    e.selectedIndex = (e.selectedIndex + d + e.options.length) % e.options.length;
    fire(e, 'change');
  } else if (e.type === 'range') {
    if (d > 0) e.stepUp();
    else e.stepDown();
    fire(e, 'input');
  } else return false;
  return true;
}

function move(dir) {
  const d = dir === 'left' || dir === 'up' ? -1 : 1,
    side = dir === 'left' || dir === 'right';
  if (editing) {
    const up = dir === 'right' || dir === 'up';
    sel.value = nudge(Number(sel.value), up ? 1 : -1, Number(sel.min || 1), Number(sel.max || Infinity));
    fire(sel, 'input');
    return;
  }
  if (side && sel && adjust(sel, d)) return;
  const all = choices();
  if (menu.list) {
    // la pause est une longue liste : on la parcourt dans l'ordre, sans rien sauter
    const next = all[all.indexOf(sel) + d];
    if (!side && next) select(next);
    return;
  }
  if (sel) at = rect(sel);
  const next = at && all[neighbor(all.map(rect), at, dir)];
  if (next) select(next);
}

function turnTab(d) {
  const tabs = [...$(menu.id).querySelectorAll('.tab')].filter(shown),
    i = tabs.findIndex((t) => t.classList.contains('on'));
  if (tabs.length > 1) tabs[(i + d + tabs.length) % tabs.length].click();
}

/** Parties du menu qui défilent, de la plus large à la plus petite. */
const scrollers = () =>
  [$(menu.id), ...$(menu.id).querySelectorAll('.card, .titlecard, [id$="body"], #slist, #cside')].filter(
    (e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY),
  );
function scroll(dy) {
  const box = scrollers().at(-1);
  if (box) box.scrollTop += dy;
}
/** Faux si le stick droit a fait défiler le menu au-delà de l'élément choisi. */
function inSight(e) {
  const r = rect(e),
    y = r.y + r.h / 2;
  return scrollers()
    .filter((box) => box.contains(e))
    .every((box) => {
      const b = rect(box);
      return y >= b.y && y <= b.y + b.h;
    });
}

function confirm() {
  if (!sel) return;
  if (!inSight(sel)) return select(sel); // on y revient avant de le valider
  if (sel.type === 'number') edit(!editing);
  else if (sel instanceof HTMLSelectElement) adjust(sel, 1);
  else if (sel instanceof HTMLInputElement && sel.type !== 'checkbox') sel.focus();
  else sel.click();
}

/** Une image de manette dans le menu affiché. */
function menuPad(track, repeat, s, now, dt) {
  const m = openMenu();
  if (m !== menu) {
    if (menu) menu.last = sel;
    const back = menu?.id === 'guide' && m.last?.isConnected ? m.last : null; // du guide à la pause
    select(null);
    at = null;
    menu = m;
    if (back) select(back);
  }
  keepFocus(now);
  const dir = repeat.step(DIRS.find(track.hold) ?? stickDir(s.left), now);
  if (m.id === 'casino') {
    const used = ['a', 'b', 'x', 'y'].find((b) => track.hit(b) && casinoPad(b));
    if (used) return;
  }
  if (dir) move(dir);
  if (s.right.y) scroll(s.right.y * 14 * dt);
  if (track.hit('lb')) turnTab(-1);
  else if (track.hit('rb')) turnTab(1);
  else if (track.hit('x') && m.id === 'shop') {
    // X en boutique : acheter et consommer tout de suite, comme Maj + clic
    if (sel && now >= lockUntil)
      sel.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));
  } else if (track.hit('a')) {
    if (now >= lockUntil) confirm();
  } else if (editing && track.hit('b')) edit(false);
  else if (m.close && (track.hit('b') || (m.id === 'pause' && track.hit('start')))) m.close();
}

export { menuPad, openMenu, resetFocus };
