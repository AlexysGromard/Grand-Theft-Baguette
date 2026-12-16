// Armes tenues en main : formes et gestes (pur : ni DOM ni three.js). Dessinées par entities3d.js.
import { PI, clamp } from '../../core/utils.js';

const WOOD = '#6b4423',
  WALNUT = '#7d4f2a',
  STEEL = '#2b2e33',
  BLACK = '#17181a',
  GREY = '#8d9299',
  BRASS = '#c9a227',
  OLIVE = '#3d4a2c',
  CRUST = '#d39b4a',
  SCORE = '#f0cf94';

// Pièces [réserve, couleur, x, y, z, sx, sy, sz, rx, rz, geste] autour de la main, x vers l'avant.
// geste [début, fin, recul] : la pièce recule puis revient entre ces deux images après le tir.
const box = (col, x, y, sx, sy, sz, rz = 0, z = 0, move) => ['box', col, x, y, z, sx, sy, sz, 0, rz, move];
const tube = (col, x, y, len, r, z = 0, move) => ['cyl', col, x, y, z, r, len, r, 0, PI / 2, move];
const bipod = (x, y) => [-1, 1].map((s) => ['box', STEEL, x, y - 2, s * 1.2, 0.4, 4.4, 0.4, s * -0.4, 0]);

/**
 * hold : façon de tenir (voir HOLDS) ; tip : bout du canon [x, y] ; kick : recul, et rise : relevé du canon ;
 * fore : place de la main gauche sur l'arme ; gone : images pendant lesquelles la main est vide après le lancer.
 */
const GUNS = {
  fists: { hold: 'fists', parts: [] },
  baguette: {
    hold: 'club',
    parts: [
      tube(CRUST, 7, 0.4, 17, 1.15),
      ['sphere', CRUST, 15.5, 0.4, 0, 1.8, 1.1, 1.1],
      ['sphere', CRUST, -1.5, 0.4, 0, 1.8, 1.1, 1.1],
      ...[2, 5.5, 9, 12.5].map((x) => ['box', SCORE, x, 1.45, 0, 2.6, 0.3, 0.6, 0, 0]), // grignes
    ],
  },
  opinel: {
    hold: 'knife',
    parts: [
      tube('#b98850', 0.4, 0.2, 4.6, 0.65),
      ['sphere', '#b98850', -2, 0.1, 0, 0.9, 0.75, 0.75],
      tube(BRASS, 2.8, 0.2, 0.8, 0.75), // virole
      box('#e4e7ea', 5, 0.35, 4, 1, 0.22),
      box('#e4e7ea', 7.2, 0.15, 1.3, 0.7, 0.2, -0.45), // pointe
    ],
  },
  pistol: {
    hold: 'pistol',
    tip: [6.6, 2.1],
    kick: 1.2,
    rise: 0.3,
    parts: [
      box(BLACK, -0.3, -0.2, 1.7, 3.6, 1.2, -0.2), // crosse
      box(STEEL, 2.4, 1.2, 6.6, 0.8, 1.2),
      box(GREY, 2.4, 2.1, 7, 1.2, 1.3, 0, 0, [0, 6, -2]), // glissière
      tube(BLACK, 6, 2.1, 1, 0.35),
      box(BLACK, 1.7, 0.2, 1.9, 0.3, 0.5), // pontet
      box(BLACK, 5.4, 2.85, 0.4, 0.4, 0.3),
    ],
  },
  shotgun: {
    hold: 'long',
    tip: [17, 2.3],
    kick: 1.6,
    rise: 0.28,
    fore: 4.6,
    parts: [
      box(WALNUT, -4.5, 0.4, 6.4, 2.4, 1.3, 0.16), // crosse
      box(BLACK, -7.8, -0.1, 0.5, 2.8, 1.4, 0.16),
      box(STEEL, 1.6, 1.7, 6.4, 2.2, 1.5),
      tube(STEEL, 10.6, 2.3, 12.4, 0.55), // canon
      tube(GREY, 9.6, 1.1, 10, 0.5), // magasin tubulaire
      tube(WOOD, 6.8, 1.1, 4.6, 0.95, 0, [17, 34, -2.4]), // pompe
      box(BRASS, 16.4, 3, 0.4, 0.4, 0.4),
    ],
  },
  frf2: {
    hold: 'long',
    tip: [23, 2.1],
    kick: 1.8,
    rise: 0.2,
    fore: 4.6,
    parts: [
      box(OLIVE, -4.6, 0.6, 7, 2.4, 1.4, 0.1), // crosse
      box(BLACK, -4.2, 2.2, 3.6, 0.8, 1.2), // appui-joue
      box(OLIVE, 5.6, 1.1, 12, 1.5, 1.5),
      tube(BLACK, 15.6, 2.1, 12, 0.65), // canon sous manchon
      tube(STEEL, 22, 2.1, 2, 0.8), // cache-flamme
      tube(BLACK, 2.6, 4.4, 7.4, 0.75), // lunette
      tube(BLACK, 6.4, 4.4, 1.6, 1.1),
      tube('#6fa8c9', 7.3, 4.4, 0.2, 0.9),
      box(BLACK, 2.6, 3.4, 0.8, 1.4, 0.8),
      ['cyl', GREY, 0.6, 2.1, 1.5, 0.3, 2, 0.3, PI / 2, 0, [28, 58, -3]], // levier de culasse
      box(BLACK, 3, -0.2, 2.4, 1.6, 1),
      ...bipod(13, 1.4),
    ],
  },
  famas: {
    hold: 'long',
    tip: [11.6, 1.9],
    kick: 1.3,
    rise: 0.07,
    fore: 3.4,
    parts: [
      box(OLIVE, -3.6, 1.6, 8.6, 3, 1.7), // crosse, mécanisme dedans
      box(BLACK, -8, 1.4, 0.5, 3.4, 1.8),
      box(OLIVE, 3.6, 1.6, 6.4, 2, 1.6),
      box(BLACK, -0.2, -0.6, 1.4, 2.8, 1.1, -0.25), // poignée
      box(BLACK, -4.4, -1.2, 2, 3.4, 1, 0.1), // chargeur derrière la poignée
      // le clairon : longue poignée de transport sur deux montants
      box(BLACK, 0.6, 5, 10.4, 0.7, 0.9),
      box(BLACK, -4, 4, 0.9, 2, 0.9, -0.35),
      box(BLACK, 5.2, 4, 0.9, 2, 0.9, 0.35),
      tube(STEEL, 9, 1.9, 5, 0.45),
      tube(BLACK, 11, 1.9, 1.4, 0.65),
    ],
  },
  aa52: {
    hold: 'long',
    tip: [20.5, 2],
    kick: 1.1,
    rise: 0.05,
    fore: 4.6,
    parts: [
      box(BLACK, -5.6, 1.6, 5, 0.8, 1), // crosse métallique
      box(BLACK, -8.2, 1, 0.8, 3.2, 1.4),
      box(STEEL, 2, 1.7, 10.4, 2.7, 2),
      box(GREY, 2.4, 3.3, 5, 0.6, 2.1), // couvercle d'alimentation
      box(BLACK, -0.2, -0.6, 1.5, 3, 1.2, -0.25),
      tube(STEEL, 13.4, 2, 13, 0.65),
      tube(BLACK, 19.4, 2, 2.4, 1), // cache-flamme conique
      box(BLACK, 8.4, 3.6, 4, 0.5, 0.6), // poignée de transport
      box(OLIVE, 3, -1, 3.6, 3.6, 2.2, 0, 2.2), // boîte à bande
      ...[0, 1, 2].map((i) => ['box', BRASS, 3, 1 + i * 0.7, 1.4 + i * 0.35, 2.8, 0.4, 0.5, 0, 0]),
      ...bipod(15, 1.4),
    ],
  },
  // fusil d'assaut du RAID : pas une arme du joueur
  hk416: {
    hold: 'long',
    tip: [14, 1.9],
    parts: [
      box(BLACK, -5, 1.2, 4.6, 2, 1.2),
      box(BLACK, 1.6, 1.6, 6.4, 2.2, 1.5),
      box(STEEL, 7.6, 1.8, 6, 1.6, 1.5),
      box(BLACK, -0.2, -0.6, 1.4, 2.8, 1.1, -0.25),
      box(BLACK, 3, -1, 1.8, 3.6, 1, 0.15),
      tube(STEEL, 12, 1.9, 4, 0.4),
      tube(BLACK, 2, 3.6, 3, 0.7), // viseur point rouge
    ],
  },
  petanque: {
    hold: 'bowl',
    gone: 24,
    parts: [
      ['sphere', '#b9bec6', 1.2, 0, 0, 2, 2, 2],
      ['cyl', GREY, 1.2, 0, 0, 2.04, 0.25, 2.04, 0, 0.4], // stries
    ],
  },
  grenade: {
    hold: 'throw',
    gone: 40,
    parts: [
      ['sphere', OLIVE, 1, 0.2, 0, 1.5, 1.9, 1.5],
      ['cyl', '#2f3a20', 1, 0.2, 0, 1.56, 0.3, 1.56, 0, 0],
      ['cyl', GREY, 1, 2.2, 0, 0.6, 1, 0.6, 0, 0], // bouchon allumeur
      box(GREY, 2.1, 1.4, 0.3, 2.8, 0.7, 0.35), // cuiller
      ['cyl', BRASS, 0.2, 2.6, 0.9, 0.6, 0.15, 0.6, PI / 2, 0], // goupille
    ],
  },
  lrac: {
    hold: 'shoulder',
    tip: [15, 3.4],
    kick: 2,
    rise: 0.12,
    parts: [
      tube('#4a5a3a', 1, 3.4, 26, 1.9),
      tube('#39472c', 13.4, 3.4, 3, 2.3), // bouche
      tube(BLACK, 15, 3.4, 0.2, 1.8),
      tube('#39472c', -11.6, 3.4, 2.6, 2.4), // tuyère
      box(BLACK, 0, 0, 1.4, 3.6, 1.2, -0.2),
      box(BLACK, 5.6, 0.4, 1.2, 3, 1.2),
      box(BLACK, 3, 4.4, 3.4, 1.8, 1, 0, -2.4), // viseur
      tube(BRASS, 8.6, 3.4, 0.7, 1.96),
    ],
  },
  mortier: {
    hold: 'mortar',
    tip: [10, 1.6],
    kick: 3.6,
    rise: 0.12,
    fore: 5,
    parts: [
      tube('#1d3f8f', 0.4, 1.6, 6, 2.1),
      tube('#f2f2f2', 5, 1.6, 3.2, 2.1),
      tube('#c8102e', 8.2, 1.6, 3.2, 2.1),
      tube(BLACK, 9.9, 1.6, 0.2, 1.7),
      tube(BRASS, -2.6, 1.6, 0.7, 2.3),
      tube(BRASS, 9.6, 1.6, 0.5, 2.3),
      box(WOOD, 0, -0.8, 1.3, 2.6, 1.1),
    ],
  },
  artifice: {
    hold: 'sky',
    gone: 26,
    parts: [
      tube('#d8bf8a', -2, 0, 13, 0.25), // baguette de la fusée
      tube('#1d3f8f', 5.4, 0.7, 2.2, 1.2),
      tube('#f2f2f2', 7.6, 0.7, 2.2, 1.2),
      tube('#c8102e', 9.8, 0.7, 2.2, 1.2),
      tube('#ffd23f', 11.5, 0.7, 1.2, 0.95), // ogive en deux étages
      tube('#ffd23f', 12.5, 0.7, 1, 0.5),
      box('#ff8a2a', 4, 0.5, 1.2, 0.25, 0.25, 0.4), // mèche
    ],
  },
};

const SHOULDER_Y = 16.5,
  SHOULDER_Z = 6.3;
// à deux mains, on avance l'épaule gauche : sans cela, le bras n'atteindrait pas le fût
const FORWARD = [2.5, 15, -4.5],
  MAX_ARM = 11;
const REST_LEFT = [0, 8.5, -SHOULDER_Z];
const SKY_TILT = 1.4; // une fusée de feu d'artifice, bras levé
const FOLLOW_AIM = new Set(['pistol', 'long', 'shoulder', 'sky']); // armes qui montent avec le viseur
// Main droite [x, y, z] et inclinaison de l'arme : idle au repos, aim en visée.
// Coups et lancers : wind (élan), end (fin du geste) et time (durée en images).
const HOLDS = {
  fists: { wind: [2, 14, 6], end: [9.5, 15.5, 2], time: 13, jab: true },
  club: { idle: [2.5, 9.4, 6.3, 0.5], wind: [-2, 23, 7, 2.3], end: [7.5, 11, 1, -0.5], time: 16 },
  knife: { idle: [2.5, 9.4, 6, 0.2], wind: [1, 13, 7, 0], end: [9.5, 14.5, 1.5, 0], time: 11, jab: true },
  pistol: { idle: [2, 9, 6, -0.7], aim: [8, 13.4, 2, 0], both: true },
  long: { idle: [5.6, 10, 3.8, 0.32], aim: [7, 13, 2, 0], carry: true, both: true },
  shoulder: { idle: [4.5, 15.2, 6.6, 0.16], aim: [5, 15.4, 6.6, 0] },
  mortar: { idle: [4, 9.6, 4, 0.5], aim: [5.4, 11, 2.4, 0.85], carry: true, both: true },
  throw: {
    idle: [2.6, 9.6, 6.3, 0],
    aim: [-3.4, 21, 7.4, 0.8],
    wind: [-3.4, 21, 7.4, 0.8],
    end: [7.4, 12.6, 4, 0],
    time: 18,
  },
  bowl: {
    idle: [2, 9.2, 6.3, 0],
    aim: [-4.4, 10.2, 6.6, 0],
    wind: [-4.4, 10.2, 6.6, 0],
    end: [7, 16.4, 5.6, 0],
    time: 20,
  },
  sky: { idle: [4, 11, 6.2, 1.25], aim: [3.6, 23, 6.4, SKY_TILT] },
};

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const ease = (k) => k * k * (3 - 2 * k);
/** Coup ou lancer, image f sur `time` : élan, frappe rapide, puis retour en garde. */
function stroke(H, from, f) {
  const k = f / H.time;
  if (k < 0.25) return mix(from, H.wind, ease(k / 0.25));
  if (k < 0.5) return mix(H.wind, H.end, ease((k - 0.25) / 0.25));
  return mix(H.end, from, ease((k - 0.5) / 0.5));
}

/**
 * Pose d'un personnage qui tient l'arme w. aim : 0 au repos, 1 en visée ; f : images depuis le dernier tir ou
 * coup (grand s'il n'y en a pas) ; n : compteur de gestes (les poings alternent) ; up : montée de la visée.
 * Renvoie right et left, les mains [x, y, z] (null : bras ballant), from (épaule gauche avancée), tilt (inclinaison de l'arme), shown (l'arme
 * est dans la main) et flash (taille de la flamme de bouche, 0 à 1).
 */
function weaponPose(w, aim, f, n = 0, up = 0) {
  const G = GUNS[w] || GUNS.fists,
    H = HOLDS[G.hold];
  if (G.hold === 'fists') {
    if (f >= H.time) return { right: null, left: null, tilt: 0, shown: false, flash: 0 };
    const p = stroke(H, [1, 10, SHOULDER_Z], f),
      guard = [5, 15, 4];
    const [right, left] = n % 2 ? [p, guard] : [guard, p];
    return { right, left: [left[0], left[1], -left[2]], tilt: 0, shown: false, flash: 0 };
  }
  let p = H.aim ? mix(H.idle, H.aim, ease(aim)) : H.idle;
  if (H.time && f < H.time) p = stroke(H, p, f);
  let [x, y, z, tilt] = p;
  if (FOLLOW_AIM.has(G.hold)) {
    // l'arme pivote autour de l'épaule pour suivre le viseur ; une fusée se tient déjà presque droite
    const r = (up - (G.hold === 'sky' && up ? SKY_TILT : 0)) * aim,
      dy = y - SHOULDER_Y;
    [x, y] = [x * Math.cos(r) - dy * Math.sin(r), SHOULDER_Y + x * Math.sin(r) + dy * Math.cos(r)];
    tilt += r;
  }
  if (G.kick) {
    const k = clamp(1 - f / 9, 0, 1) ** 2;
    x -= G.kick * k * Math.cos(tilt);
    y -= G.kick * k * Math.sin(tilt);
    tilt += G.rise * k;
  }
  let left = null;
  if (H.both) {
    // main gauche sous l'arme ; avec un pistolet, elle ne vient qu'en visée
    const at = (d) => [x + Math.cos(tilt) * d, y + Math.sin(tilt) * d, z - 0.9];
    let d = G.fore || 0.4,
      on = at(d);
    // visé très haut ou très bas, elle glisse le long du fût pour rester à portée de bras
    while (up && H.carry && d > 0.5 && Math.hypot(...on.map((v, i) => v - FORWARD[i])) > MAX_ARM)
      on = at((d -= 0.5));
    left = H.carry ? on : aim > 0 ? mix(REST_LEFT, on, ease(aim)) : null;
  }
  return {
    right: [x, y, z],
    left,
    from: H.carry ? FORWARD : null,
    tilt,
    shown: !(f < (G.gone || 0)),
    flash: G.tip && f < 3 ? 1 - f / 3 : 0,
  };
}
/** Recul d'une pièce mobile (glissière, pompe, culasse), f images après le tir. */
function partShift(move, f) {
  if (!move || f < move[0] || f > move[1]) return 0;
  return move[2] * Math.sin((PI * (f - move[0])) / (move[1] - move[0]));
}

export { GUNS, MAX_ARM, SHOULDER_Y, SHOULDER_Z, partShift, weaponPose };
