// Ce que tiennent les mains d'un personnage (pur) : arme, pancarte, poussette, canne à pêche, bouclier. Donne à
// motion.js le point à saisir et l'orientation de chaque main, et l'endroit où dessiner l'objet.
import { clamp } from '../../core/utils.js';
import { axis, basis, qmul, turn } from './rig.js';
import { palmOf } from './motion.js';
import { GUNS, weaponPose } from './weapons.js';

const { max, min, sin } = Math;
const HOLD_AIM = 45, // images pendant lesquelles on garde l'arme épaulée après un tir
  BLEND = 6, // d'un coup de poing au suivant
  GUARD = 60, // images où il reste en garde après un coup de poing
  // enchaînement : l'animation, son image quand le poing part, juste avant l'impact, sa vitesse,
  // et la part que suivent les jambes (le crochet d'origine plonge jusqu'au sol)
  PUNCHES = [
    ['jab', 3],
    ['cross', 4],
    ['jab', 3],
    ['hook', 6, 0.6, 0.35],
  ];
const quat = (...m) => {
  const q = new Float32Array(4);
  basis(q, 0, ...m);
  return q;
};
const flip = (q) => Float32Array.of(-q[0], -q[1], -q[2], q[3]);
// orientation d'une main par rapport à ce qu'elle tient (x : l'avant de l'objet, y : son dessus)
const PISTOL = { r: quat(0, 1, 0, 0, 0, 1), l: quat(0, 1, 0, 0, 0, -1) }, // une crosse : doigts vers l'avant
  STICK = quat(1, 0, 0, 0, 0, 1), // un manche qui sort du côté du pouce
  UNDER = quat(0.94, 0, -0.35, 0, -1, 0), // main gauche ouverte sous un fût
  BAR = { r: quat(0, 0, -1, 0, 1, 0), l: quat(0, 0, 1, 0, 1, 0) }; // une barre en travers, paumes vers le bas
const FROM_PISTOL = flip(PISTOL.r),
  FROM_STICK = flip(STICK);
const TWO = new Set(['long', 'mortar']),
  CROSSE = new Set(['pistol', 'long', 'mortar', 'shoulder']);
// arme longue au repos : en travers du buste, canon en l'air à gauche
const PORT = { at: [2.1, 13.5, 2.1], q: quat(0.5, 0.52, -0.69, 0.1, 0.76, 0.645) };

const makeHand = () => ({
  at: [0, 0, 0],
  q: Float32Array.of(0, 0, 0, 1),
  w: 0,
  out: 0.55,
  back: 0.55,
  miss: 0,
});
/** Mémoire des mains d'un personnage. */
const makeHands = () => ({
  l: makeHand(),
  r: makeHand(),
  gun: undefined,
  n: undefined,
  shot: 999,
  aim: 0,
  up: 0,
  dip: 0,
  punch: null,
  fight: 0, // part de la garde dans la pose, et ce qu'elle était au début du coup
  from: 0,
  last: null, // coup de poing précédent, d'où part le suivant
  door: undefined, // compteurs de portes poussées et d'objets ramassés
  pick: undefined,
  doorT: 999,
  pickT: 999,
  eat: 0, // main portée à la bouche, 0 à 1
  chew: 0,
  gestureOf: null,
  gestureT: 0,
  at: new Float32Array(3),
  q: new Float32Array(4),
});

const _q = new Float32Array(4),
  _v = new Float32Array(3);
function grab(hand, x, y, z, frame, local, w = 1, out = 0.55, back = 0.55) {
  hand.at[0] = x;
  hand.at[1] = y;
  hand.at[2] = z;
  qmul(hand.q, 0, frame, 0, local, 0);
  hand.w = w;
  hand.out = out;
  hand.back = back;
}
const ease = (k) => k * k * (3 - 2 * k);

/**
 * Avance le geste de l'arme et prépare les mains. act : gun, n (compteur de tirs et de coups), aim (il vise), up
 * (montée du regard). Renvoie la visée, 0 à 1 ; f, l'image du geste, est dans h.shot et la pose dans h.pose.
 */
function holdWeapon(h, act, dt) {
  const n = act.n || 0;
  if (h.gun !== act.gun || h.n === undefined) {
    h.gun = act.gun;
    h.n = n;
    h.shot = 999;
  } else if (h.n !== n) {
    h.n = n;
    h.shot = 0;
  } else h.shot += dt;
  const G = GUNS[act.gun],
    fired = h.shot < HOLD_AIM && (G?.tip || G?.hold === 'sky');
  h.aim = clamp(h.aim + (act.aim || fired ? 0.14 : -0.08) * dt, fired ? 0.6 : 0, 1);
  h.up += ((act.up || 0) - h.up) * min(1, 0.35 * dt);
  h.l.w = h.r.w = 0;
  h.pose = h.punch = null;
  h.lean = h.twist = h.dip = 0;
  if (!G) return;
  if (G.hold === 'food') return snack(h, G, act.eat, dt);
  h.eat = 0;
  if (GESTURES[G.hold]) return gesture(h, G, dt);
  if (G.hold === 'fists') return box(h, n);
  const g = (h.pose = weaponPose(act.gun, h.aim, h.shot, n, h.up)),
    two = TWO.has(G.hold),
    size = G.size || 1;
  h.crosse = CROSSE.has(G.hold);
  if (!g.right) return;
  // la pose est écrite pour des épaules larges et de longs bras : on la ramène à la carrure du corps
  const x = g.right[0] * (two ? 0.62 : 0.74),
    y = g.right[1] + 1.4,
    z = g.right[2] * 0.5 + 0.2;
  const H = STROKES[G.hold],
    stroke = H && h.shot < H ? min(1, h.shot / (H * 0.18), (H - h.shot) / (H * 0.3)) : 0;
  const w = max(ease(h.aim), stroke),
    lean = G.hold === 'sky' ? 0 : w;
  axis(_q, 0, 0, 0, 1, g.tilt);
  h.lean = lean * (H ? 0.45 : 1);
  if (stroke) h.twist = -0.12 * (g.right[0] - 2) * stroke;
  if (two) {
    h.twist = -0.32 * w;
    // du port au repos à la visée
    let d = 0;
    for (let j = 0; j < 4; j++) d += _q[j] * PORT.q[j];
    let l = 0;
    for (let j = 0; j < 4; j++) {
      _q[j] = _q[j] * w + (d < 0 ? -1 : 1) * PORT.q[j] * (1 - w);
      l += _q[j] ** 2;
    }
    for (let j = 0; j < 4; j++) _q[j] /= Math.sqrt(l);
    const mix = (a, b) => b + (a - b) * w;
    grab(h.r, mix(x, PORT.at[0]), mix(y, PORT.at[1]), mix(z, PORT.at[2]), _q, PISTOL.r, 1, 0.8);
    turn(_v, 0, _q, 0, (G.fore || 3) * size, 0.2 * size, 0, h.r.at, 0);
    grab(h.l, _v[0], _v[1], _v[2], _q, UNDER, 1, 0.3);
    return;
  }
  grab(
    h.r,
    x,
    y,
    G.hold === 'shoulder' ? 2.6 : z,
    _q,
    h.crosse ? PISTOL.r : STICK,
    G.hold === 'shoulder' ? 1 : w,
  );
  if (G.hold === 'pistol') grab(h.l, x - 0.1, y - 0.35, z - 0.5, _q, PISTOL.l, w, 0.4);
  if (G.hold === 'shoulder') {
    turn(_v, 0, _q, 0, 5.6 * size, 0.4 * size, 0, h.r.at, 0);
    grab(h.l, _v[0], _v[1], _v[2], _q, PISTOL.l, 1, 0.3);
  }
}
/**
 * Aliment en main : tenu devant le ventre, porté à la bouche par bouchées, ou d'un trait pour une boisson, penchée.
 */
function snack(h, G, eating, dt) {
  h.eat = clamp(h.eat + (eating ? 0.08 : -0.1) * dt, 0, 1);
  h.chew = eating ? h.chew + dt : 0;
  const k = ease(h.eat) * (G.drink ? 1 : 0.75 + 0.25 * Math.cos(h.chew * 0.2)),
    to = (a, b) => a + (b - a) * k;
  h.pose = { shown: true, flash: 0 };
  h.crosse = true;
  axis(_q, 0, 0, 0, 1, (G.drink ? 0.9 : 0.25) * k);
  grab(h.r, to(4, 1.9), to(14.2, 20.8), to(3, 0.8), _q, PISTOL.r, 1, to(0.6, 0.9));
}
/*
 * Gestes d'un instant (systems/emotes.js) : la main droite, puis la gauche si le geste en a besoin, à l'image t
 * depuis son début. Repère du personnage : x devant, y en haut, z à droite.
 */
const GESTURES = {
  // l'enveloppe tendue discrètement, en avant
  envelope: (t) => ({ r: [3.6 + 2.2 * ease(min(1, t / 30)), 15.6, 1.8] }),
  // le ticket devant la poitrine, l'autre main gratte par petits coups
  scratch: (t) => ({ r: [4.2, 15.2, 1.6], l: [4.4 + 0.3 * sin(t * 0.9), 15.8 + 0.2 * sin(t * 1.3), 0.4] }),
  // le verre levé bien haut, avec un petit choc
  toast: (t) => ({ r: [3.6, 20.5 + 0.8 * max(0, sin(t * 0.12)), 3.4] }),
  // la java : une main à la taille de la cavalière, l'autre tient la sienne en l'air
  dance: (t) => ({ r: [4.6, 15.6, 0.6 + 0.3 * sin(t * 0.2)], l: [4.6, 19 + 0.5 * sin(t * 0.2), -4.4] }),
};
function gesture(h, G, dt) {
  h.gestureT = h.gestureOf === G ? h.gestureT + dt : 0;
  h.gestureOf = G;
  const { r, l } = GESTURES[G.hold](h.gestureT);
  h.pose = { shown: true, flash: 0 };
  h.crosse = true;
  axis(_q, 0, 0, 0, 1, G.hold === 'envelope' || G.hold === 'toast' ? 0.1 : 0.35);
  grab(h.r, ...r, _q, PISTOL.r, 1, 0.8);
  if (l) grab(h.l, ...l, _q, PISTOL.l, 1, 0.8);
}
/** Coups de poing : jab, direct, jab, crochet, avec un retour en garde entre deux. */
function box(h, n) {
  if (h.shot > GUARD + 14) {
    h.last = null;
    h.fight = 0;
    return;
  }
  if (!h.shot) h.from = h.fight;
  const [clip, from, rate = 1, legs = 1] = PUNCHES[(n + 3) % 4],
    frame = from + h.shot * rate,
    clips = [],
    play = (name, f, low, w) => {
      if (low < 1) clips.push(['jab', 0, w, 1]);
      clips.push([name, f, w, low]);
    };
  if (h.shot < BLEND && h.last) play(...h.last, 1);
  play(clip, frame, legs, h.last ? min(1, (h.shot + 1) / BLEND) : 1);
  if (h.shot >= BLEND) h.last = [clip, frame, legs];
  const guard = clamp((h.shot - 16) / 8, 0, 1);
  if (guard) clips.push(['jab', 0, guard, 1]);
  h.fight = min(h.from + (1 - h.from) * min(1, (h.shot + 1) / 3), (GUARD + 14 - h.shot) / 14);
  h.punch = { clips, w: h.fight };
}

/**
 * Gestes d'un instant : pousser une porte (door) ou ramasser au sol (pick), un compteur chacun. La main droite, ou
 * la gauche si l'autre tient une arme.
 */
function reachOut(h, { gun, door = 0, pick = 0 }, dt) {
  h.doorT = h.door === undefined || h.door === door ? h.doorT + dt : 0;
  h.pickT = h.pick === undefined || h.pick === pick ? h.pickT + dt : 0;
  h.door = door;
  h.pick = pick;
  const G = GUNS[gun];
  if (TWO.has(G?.hold) || G?.hold === 'shoulder') return;
  const free = G?.parts.length ? 'l' : 'r',
    side = free === 'r' ? 1 : -1,
    bump = (t, n) => (t < n ? ease(min(1, t / (n * 0.3), (n - t) / (n * 0.5))) : 0),
    push = bump(h.doorT, 34),
    take = bump(h.pickT, 26);
  if (take > 0) {
    h.dip = take;
    axis(_q, 0, 0, 0, 1, -0.9);
    grab(h[free], 5.5, 13 - 9.5 * take, 2.2 * side, _q, BAR[free], take, 0.8);
  } else if (push > 0) {
    // paume en avant, doigts vers le haut
    axis(_q, 0, 0, 0, 1, 1.35);
    grab(h[free], 4 + 4.6 * push, 15, 1.9 * side, _q, BAR[free], push, 0.9);
    h.lean = max(h.lean, 0.25 * push);
  }
}
// durée des coups et des lancers, en images (HOLDS dans weapons.js)
const STROKES = { club: 16, knife: 11, throw: 18, bowl: 20 };

/** Place l'arme dans la main droite, une fois le corps posé : h.at et h.q, dans le repère du personnage. */
function weaponAt(rig, b, h) {
  palmOf(rig, b, 'r', h.at);
  qmul(h.q, 0, b.pose.Q, rig.index.hand_r * 4, h.crosse ? FROM_PISTOL : FROM_STICK, 0);
  // bras trop court : l'arme garde sa place en visée
  if (h.r.miss) for (let j = 0; j < 3; j++) h.at[j] += (h.r.at[j] - h.at[j]) * h.r.w;
}

const UP = Float32Array.of(0, 0, 0, 1);
/** Objets portés par les passants. kind : 'stroller', 'sign', 'rod', 'shield', 'baguette' ou 'dog'. */
function carry(h, kind, clock) {
  h.l.w = h.r.w = 0;
  h.pose = h.punch = null;
  h.lean = h.twist = h.aim = h.dip = 0;
  if (kind === 'stroller') {
    grab(h.r, 3.8, 13.75, 1.7, UP, BAR.r, 1, 0.8);
    grab(h.l, 3.8, 13.75, -1.7, UP, BAR.l, 1, 0.8);
  } else if (kind === 'sign') {
    const y = 15.4 + 0.35 * sin(clock * 0.1);
    axis(h.q, 0, 0, 0, 1, -0.06 + 0.05 * sin(clock * 0.07));
    h.at.set([3.2, y, 0.7]);
    turn(_v, 0, h.q, 0, 0, -2.4, 0, h.at, 0);
    grab(h.r, 3.2, y, 0.7, h.q, PISTOL.r, 1, 1.4);
    grab(h.l, _v[0], _v[1], _v[2], h.q, PISTOL.l, 1, 2.4, -1.2); // sans coude écarté, le bras traverserait le buste
  } else if (kind === 'rod') {
    axis(_q, 0, 0, 0, 1, 0.49);
    grab(h.r, 3.6, 13.35, 2.2, _q, STICK, 1);
    grab(h.l, 5.2, 14.2, 2.1, _q, UNDER, 1);
  } else if (kind === 'shield') {
    axis(_q, 0, 0, 0, 1, 0);
    grab(h.l, 3.5, 13.2, -0.9, _q, PISTOL.l, 1, 0.9);
  } else if (kind === 'baguette') {
    axis(h.q, 0, 0, 0, 1, 0.95);
    h.at.set([2.3, 13.9, 2.9]);
    grab(h.r, 2.3, 13.9, 2.9, h.q, STICK, 1);
  } else if (kind === 'dog') {
    axis(_q, 0, 0, 0, 1, 0);
    grab(h.r, 2.2, 12.6, 3.7, _q, STICK, 0.8);
  }
}

/**
 * Mains posées sur un véhicule : hold, { l, r } en [point, part], dans le repère du véhicule ; at, place et cap du
 * personnage dans ce repère, à l'échelle du corps (size).
 */
function touch(h, hold, at, size) {
  h.pose = h.punch = null;
  h.lean = h.twist = h.dip = h.l.w = h.r.w = 0;
  const c = Math.cos(at.a),
    s = Math.sin(at.a);
  axis(_q, 0, 0, 0, 1, 0.9);
  for (const side of ['l', 'r']) {
    const [p, w] = hold?.[side] || [];
    if (!(w > 0)) continue;
    const dx = p[0] / size - at.x,
      dz = p[2] / size - at.z;
    grab(h[side], dx * c + dz * s, p[1] / size - at.y, dz * c - dx * s, _q, BAR[side], w, 0.8);
  }
}

/** Mains sur un guidon : bars, la poignée droite. */
function steer(h, [x, y, z]) {
  grab(h.r, x, y, z, UP, BAR.r, 1, 0.9);
  grab(h.l, x, y, -z, UP, BAR.l, 1, 0.9);
}

export { carry, holdWeapon, makeHands, reachOut, steer, touch, weaponAt };
