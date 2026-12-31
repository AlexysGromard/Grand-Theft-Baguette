// Ce que l'interface de campagne calcule à partir de pl.mission, pl.talk et pl.choice (pur : ni DOM ni
// three.js). Les durées sont en images (60 par seconde), comptées sur S.time : en pause, tout se fige.
import { keyName } from '../core/pad.js';
import { clamp } from '../core/utils.js';
import { UNITS_PER_METER } from '../world/layout.js';

const BANNER_FRAMES = 3 * 60;
const STALL_FRAMES = 20 * 60;
const PROGRESS = 5 * UNITS_PER_METER; // se rapprocher d'autant de la destination compte comme avancer

/** Durée d'une réplique : le temps de la lire (environ 15 caractères par seconde), entre 3 et 10 s. */
const lineFrames = (text) => clamp(90 + text.length * 4, 3 * 60, 10 * 60);

/**
 * Répliques à afficher, une à la fois. feed lit pl.talk (numéros croissants) ; current donne la réplique du
 * moment ; log garde les dernières pour l'appli Messages.
 */
function makeTalk(max = 40) {
  let last = 0,
    cur = null,
    until = 0;
  const queue = [],
    log = [];
  return {
    log,
    feed(talk, stamp = '') {
      const top = talk?.at(-1)?.n;
      if (!top) return;
      if (top < last) last = 0; // nouvelle partie ou serveur relancé : la numérotation repart
      for (const line of talk) {
        if (line.n <= last) continue;
        last = line.n;
        queue.push(line);
        log.push({ ...line, at: stamp });
        if (log.length > max) log.shift();
      }
    },
    current(time) {
      if (cur && time < until && until - time <= 10 * 60) return cur;
      cur = queue.shift() ?? null;
      // en retard de plusieurs répliques, on les fait défiler un peu plus vite
      if (cur) until = time + lineFrames(cur.text) * (queue.length > 2 ? 0.7 : 1);
      return cur;
    },
    clear() {
      queue.length = log.length = 0;
      cur = null;
      last = 0;
    },
  };
}

/** Ce qui change quand on avance, sans compter les ennemis qui bougent : cibles, barres de vie, destination. */
function progressSign(m) {
  const t = m.target,
    spot = t ? `${Math.round(t.x / (4 * PROGRESS))},${Math.round(t.y / (4 * PROGRESS))}` : '';
  const marks = (m.markers || []).map((k) => `${k.kind}${Math.round((k.hp ?? 1) * 10)}`).join();
  return `${spot}|${marks}`;
}

/**
 * Bandeau d'étape : 3 s à chaque nouvelle étape (seq), puis de nouveau après 20 s sans avancer. Renvoie
 * { age, fresh, again } (fresh : à sonner ; again : rappel) ou null. `blocked` retient le bandeau tant qu'un
 * autre message occupe le centre.
 */
function makeStepWatch() {
  let key = null,
    shown = null, // début de l'affichage, ou null s'il reste à montrer
    moved = 0,
    best = Infinity,
    used = 0,
    sign = '',
    again = false;
  return function watch(m, dist, time, blocked = false) {
    if (!m) {
      key = null;
      return null;
    }
    const k = `${m.story}:${m.id}:${m.seq}`,
      s = progressSign(m),
      use = m.use?.progress || 0;
    if (k !== key || time < moved) {
      [key, shown, moved, best, used, sign] = [k, null, time, dist ?? Infinity, use, s];
      again = false;
    } else if ((dist != null && dist < best - PROGRESS) || use > used + 0.05 || s !== sign) {
      moved = time;
      best = Math.min(best, dist ?? best);
      [used, sign] = [use, s];
    } else if (time - moved >= STALL_FRAMES) {
      shown = null;
      again = true;
      moved = time;
      best = dist ?? best;
    }
    let fresh = false;
    if (shown === null) {
      if (blocked) return null;
      shown = time;
      fresh = true;
    }
    const age = time - shown;
    return age < BANNER_FRAMES ? { age, fresh, again } : null;
  };
}

/** Messages ordinaires retenus pendant une réplique, puis montrés à la suite. */
function makeToastGate() {
  const seen = new WeakSet(),
    held = new WeakSet();
  let queue = [];
  return function gate(toasts, busy, dt) {
    for (const t of toasts) {
      if (seen.has(t)) continue;
      seen.add(t);
      if (busy) {
        held.add(t);
        queue.push({ s: t.s, t: 260 });
        if (queue.length > 6) queue.shift();
      }
    }
    if (busy) return [];
    for (const q of queue.slice(0, 4)) q.t -= dt;
    queue = queue.filter((q) => q.t > 0);
    return [...queue.slice(0, 4), ...toasts.filter((t) => !held.has(t))];
  };
}

// touches citées dans les consignes, et le bouton de manette qui fait pareil
const KEY_PAD = { E: 'b', F: 'y', R: 'lb', G: 'select', T: 'l3', B: 'down', Espace: 'x', Tab: 'lb' };
const KEY_RE = /(?<![\p{L}\d])(E|F|R|G|T|B|Espace|Tab)(?![\p{L}\d'’])/u;

/** Découpe une consigne : texte et touches ({ key }), nommées pour la manette quand elle sert. */
function keyParts(text) {
  return String(text)
    .split(KEY_RE)
    .map((s, i) => (i % 2 ? { key: keyName(s, KEY_PAD[s]) } : s))
    .filter((p) => p !== '');
}

/**
 * Boutons de la croix pour les choix d'un dialogue, dans l'ordre des options (touches 1, 2, 3). En appel, la
 * croix du haut est au téléphone (décrocher, raccrocher) : la réponse du milieu passe en bas.
 */
const choicePad = (n, calling = false) =>
  (n === 2 ? ['left', 'right'] : ['left', calling ? 'down' : 'up', 'right']).slice(0, n);

/**
 * Bas de la boîte des répliques (de `x`, large de `w`) : au ras de l'écran si elle tient entre la minimap et le
 * compte-tours, sinon au-dessus de ce qu'elle couvrirait. `map` et `dial` : { w, h } pris dans les coins du bas,
 * `dial` seulement en voiture.
 */
function dialogueBottom(W, H, x, w, map, dial) {
  let bottom = H - (dial ? 36 : 26); // en voiture, le nom du véhicule et la radio sont sous le cadran
  if (map && x < map.w) bottom = Math.min(bottom, H - map.h);
  if (dial && W - x - w < dial.w) bottom = Math.min(bottom, H - dial.h);
  return bottom;
}

/**
 * Où dessiner un repère projeté à l'écran : à sa place s'il est dans le cadre (W x H moins les marges),
 * sinon au bord, dans sa direction, avec l'angle de la flèche.
 */
function edgePoint({ x, y, behind }, W, H, { l, r, t, b }) {
  if (!behind && x >= l && x <= W - r && y >= t && y <= H - b) return { x, y, off: false };
  const cx = W / 2,
    cy = H / 2;
  let dx = x - cx,
    dy = y - cy;
  if (behind) [dx, dy] = [-dx, -dy];
  if (!dx && !dy) dy = 1;
  // derrière la caméra, un repère presque dans l'axe se range en bas plutôt qu'au milieu
  if (behind && Math.abs(dx) < Math.abs(dy)) dy = Math.abs(dy);
  const k = Math.min(
    dx > 0 ? (cx - r) / dx : dx < 0 ? (cx - l) / -dx : Infinity,
    dy > 0 ? (cy - b) / dy : dy < 0 ? (cy - t) / -dy : Infinity,
  );
  return { x: cx + dx * k, y: cy + dy * k, off: true, angle: Math.atan2(dy, dx) };
}

/** Les mots d'un texte à couper en lignes : la ponctuation française reste collée à son mot. */
const words = (text) =>
  String(text)
    .replace(/« /g, '«\u00a0')
    .replace(/ (?=[»?!:;])/g, '\u00a0')
    .split(/[^\S\u00a0\u202f]+/);

/** 14:59 (temps restant en images). */
function timeText(frames) {
  const s = Math.max(0, Math.ceil(frames / 60));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export {
  BANNER_FRAMES,
  STALL_FRAMES,
  choicePad,
  dialogueBottom,
  edgePoint,
  keyParts,
  lineFrames,
  makeStepWatch,
  makeTalk,
  makeToastGate,
  timeText,
  words,
};
