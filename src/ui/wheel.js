// Roues de sélection (armes : Tab maintenu ; sac : R maintenu à pied ; radio : R maintenu en voiture).
// La roue ralentit le temps ; on vise un secteur à la souris puis on relâche la touche (ou on clique).
import { STATIONS, currentStation, cycleStation, setStation } from '../audio/radio.js';
import { H, W, ctx } from '../core/canvas.js';
import { keyName, pad } from '../core/pad.js';
import { S, mouse, player } from '../core/state.js';
import { PI, TAU, clamp, hyp } from '../core/utils.js';
import { WDEF, WEAP, WLABEL, cycleWeapon, selectWeapon } from '../entities/player.js';
import { toast } from '../game/objectives.js';
import { AF, otext } from '../render/draw2d.js';
import { FOOD, carried, countOf, describe, hold, toggleHeld } from '../systems/inventory.js';
import { isLocked } from './pointer.js';

const SLOW_MO = 0.25; // vitesse du jeu pendant la sélection
const TAP_MS = 180; // en dessous : appui bref -> élément suivant, comme avant
const DEADZONE = 28; // px autour du centre où la souris ne change pas la sélection

let wheel = null;

const KEYS = { weapon: 'Tab', bag: 'R', radio: 'R' };
const TITLES = { weapon: 'ARMES', bag: 'TON SAC', radio: 'RADIO' };

function weaponItems() {
  return WEAP.map((w) => {
    const [icon, ...rest] = WLABEL[w].split(' ');
    const owned = !!player.owned[w];
    let sub;
    if (w === 'fists') sub = 'Corps à corps';
    else if (w === 'baguette') sub = owned ? `Usure ${player.bagDur}/15` : '🔒 Boulangerie';
    else if (WDEF[w].melee) sub = owned ? 'Corps à corps' : '🔒 Armurerie';
    else if (owned) sub = `${player.ammo[w]} ${WDEF[w].unit}`;
    else sub = '🔒 Armurerie';
    return { id: w, icon, label: rest.join(' '), sub, enabled: owned };
  });
}
function radioItems() {
  return STATIONS.map((s) => ({ id: s.id, icon: s.icon, label: s.label, sub: s.desc, enabled: true }));
}
function bagItems() {
  return carried(player).map((id) => ({
    id,
    icon: FOOD[id].icon,
    label: FOOD[id].name,
    count: countOf(player, id),
    sub: describe(id),
    enabled: true,
  }));
}

const ITEMS = { weapon: weaponItems, bag: bagItems, radio: radioItems };
const items = () => ITEMS[wheel.kind]();
function currentId() {
  if (wheel.kind === 'bag') return player.held;
  return wheel.kind === 'weapon' ? player.weapon : currentStation();
}

function openWheel(kind) {
  if (wheel) return;
  if (kind === 'bag' && !carried(player).length) return toast('🎒 Ton sac est vide. Une boulangerie, vite.');
  if (isLocked() || pad.on) {
    mouse.x = W / 2;
    mouse.y = H / 2;
  }
  wheel = { kind, openedAt: performance.now(), moved: false, hover: null, ox: mouse.x, oy: mouse.y };
  const list = items();
  wheel.hover = Math.max(
    0,
    list.findIndex((it) => it.id === currentId()),
  );
  mouse.down = false; // pas de tir pendant la sélection
}

/** Vise un secteur dans la direction (x, y) : stick de la manette. */
function pointWheel(x, y) {
  const { cx, cy, R } = geometry();
  mouse.x = cx + x * R;
  mouse.y = cy + y * R;
}

function applyHover() {
  const it = items()[wheel.hover];
  if (!it || !it.enabled) return;
  if (wheel.kind === 'weapon') selectWeapon(player, it.id);
  else if (wheel.kind === 'bag') hold(player, it.id);
  else setStation(it.id);
}

const TAPS = {
  weapon: () => cycleWeapon(player, 1),
  bag: () => toggleHeld(player),
  radio: cycleStation,
};
/** Relâchement de la touche : appui bref -> suivant (sac : arme <-> objet) ; sinon -> élément visé. */
function releaseWheel(kind) {
  if (!wheel || wheel.kind !== kind) return;
  const tap = performance.now() - wheel.openedAt < TAP_MS && !wheel.moved;
  if (tap) TAPS[kind]();
  else applyHover();
  wheel = null;
}
/** Clic pendant que la roue est ouverte : valide la sélection. Renvoie true si le clic est consommé. */
function clickWheel() {
  if (!wheel) return false;
  applyHover();
  wheel = null;
  return true;
}
function closeWheel() {
  wheel = null;
}
const wheelOpen = () => !!wheel;
const timeScale = () => (wheel ? SLOW_MO : 1);

function geometry() {
  const R = clamp(Math.min(W, H) * 0.3, 150, 240);
  return { cx: W / 2, cy: H / 2, R, r0: R * 0.44 };
}

function updateHover(n) {
  const { cx, cy } = geometry();
  const dx = mouse.x - cx,
    dy = mouse.y - cy;
  if (hyp(mouse.x - wheel.ox, mouse.y - wheel.oy) > 6) wheel.moved = true;
  if (hyp(dx, dy) < DEADZONE) return;
  const span = TAU / n;
  // l'élément 0 est en haut, puis sens horaire
  const a = (Math.atan2(dy, dx) + PI / 2 + span / 2 + TAU) % TAU;
  wheel.hover = Math.floor(a / span) % n;
}

function segment(cx, cy, R, r0, a0, a1) {
  const g = 0.035; // espacement entre secteurs
  ctx.beginPath();
  ctx.arc(cx, cy, R, a0 + g, a1 - g);
  ctx.arc(cx, cy, r0, a1 - (g * R) / r0, a0 + (g * R) / r0, true);
  ctx.closePath();
}

function drawWheel() {
  if (!wheel) return;
  const list = items(),
    n = list.length;
  // la roue peut perdre sa raison d'être (sortie ou entrée de voiture, mort, sac vidé...)
  if (!n || (wheel.kind !== 'weapon' && (wheel.kind === 'radio') !== !!player.car) || S.over || !S.running) {
    wheel = null;
    return;
  }
  wheel.hover = Math.min(wheel.hover, n - 1);
  updateHover(n);
  // sac : un appui bref ne fait pas clignoter la roue
  if (wheel.kind === 'bag' && !wheel.moved && performance.now() - wheel.openedAt < TAP_MS) return;
  const { cx, cy, R, r0 } = geometry(),
    span = TAU / n,
    cur = currentId();

  ctx.fillStyle = 'rgba(8,9,14,.45)';
  ctx.fillRect(0, 0, W, H);

  list.forEach((it, i) => {
    const a0 = -PI / 2 + (i - 0.5) * span,
      a1 = a0 + span,
      am = (a0 + a1) / 2,
      rm = (R + r0) / 2,
      hov = i === wheel.hover;
    ctx.globalAlpha = it.enabled ? 1 : 0.45;
    segment(cx, cy, R, r0, a0, a1);
    ctx.fillStyle =
      hov && it.enabled ? 'rgba(239,65,53,.94)' : hov ? 'rgba(90,94,110,.9)' : 'rgba(22,24,33,.9)';
    ctx.fill();
    if (it.id === cur) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const x = cx + Math.cos(am) * rm,
      y = cy + Math.sin(am) * rm;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(R * 0.17)}px system-ui`;
    ctx.fillText(it.icon, x, y - R * 0.07);
    otext(it.label, x, y + R * 0.08, `${Math.round(R * 0.075)}px ${AF}`, '#fff', '#000', 3);
    if (it.count > 1)
      otext('x' + it.count, x, y + R * 0.19, `700 ${Math.round(R * 0.07)}px system-ui`, '#ffd23f', '#000', 3);
    ctx.globalAlpha = 1;
  });

  // centre : anneau tricolore + détail de l'élément visé
  ctx.fillStyle = 'rgba(12,13,19,.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, r0 - 8, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 5;
  ['#000091', '#ffffff', '#ef4135'].forEach((c, k) => {
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.arc(cx, cy, r0 - 8, -PI / 2 + (k * TAU) / 3, -PI / 2 + ((k + 1) * TAU) / 3);
    ctx.stroke();
  });
  const it = list[wheel.hover];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  otext(TITLES[wheel.kind], cx, cy - r0 * 0.42, `13px ${AF}`, '#ffd23f');
  if (it) {
    otext(it.label, cx, cy - r0 * 0.05, `${Math.round(r0 * 0.24)}px ${AF}`, '#fff', '#000', 3);
    otext(it.sub, cx, cy + r0 * 0.3, '600 12px system-ui', it.enabled ? '#cfd3dc' : '#ff8a80');
  }
  otext(
    pad.on
      ? `Vise avec le stick droit · relâche ${keyName('', wheel.kind === 'bag' ? 'rb' : 'lb')} pour choisir`
      : `Vise avec la souris · relâche ${KEYS[wheel.kind]} ou clique pour choisir`,
    cx,
    cy + R + 26,
    '600 13px system-ui',
    '#fff',
    '#000',
    4,
  );
}

export { clickWheel, closeWheel, drawWheel, openWheel, pointWheel, releaseWheel, timeScale, wheelOpen };
