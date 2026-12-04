// Place de l'Étoile et avenue des Champs-Élysées (pur : pas de DOM ni three.js, testable).
// Les pâtés autour du carrefour de l'Étoile et le long de l'avenue sont rognés côté rue : la grille ne
// change pas (GPS, police), mais la place devient un grand rond-point et l'avenue deux fois plus large.
import { DX, DY, HALF_ROAD, LANE, RC, RING } from './layout.js';

const ETOILE = { i: RING + 1, j: RING + 3 }; // carrefour au centre de la place
const C = { x: RC(ETOILE.i), y: RC(ETOILE.j) };
const SQUARE = 260, // les quatre pâtés autour de la place reculent d'autant
  ISLAND = 165, // terre-plein central, sous l'Arc
  RO = 330, // bord extérieur de l'anneau
  RING_R = 250; // rayon suivi par les voitures qui tournent
const AVENUE = { j: ETOILE.j, i0: ETOILE.i, i1: ETOILE.i + 3 }; // vers l'est, jusqu'à la Concorde
const AV_SHIFT = 110, // les pâtés qui bordent l'avenue reculent d'autant
  AV_ROAD = 150, // demi-largeur de la chaussée de l'avenue ; au-delà, un trottoir planté
  AV_HALF = HALF_ROAD + AV_SHIFT;

// l'Arc de Triomphe : la grande arche dans l'axe de l'avenue (est-ouest), les petites du nord au sud
const ARC = { hx: 65, hz: 130, open: 45, side: 20 }; // demi-profondeur, demi-largeur, demi-ouvertures (~45 x 22 m au sol)
const ARC_PIERS = [-1, 1].flatMap((sx) =>
  [-1, 1].map((sz) => ({
    x0: C.x + (sx > 0 ? ARC.side : -ARC.hx),
    x1: C.x + (sx > 0 ? ARC.hx : -ARC.side),
    y0: C.y + (sz > 0 ? ARC.open : -ARC.hz),
    y1: C.y + (sz > 0 ? ARC.hz : -ARC.open),
  })),
);

/** Recul des bords d'un pâté (bx, by) : { x0, y0, x1, y1 } à ajouter à ses bords. */
function blockShift(bx, by) {
  const d = { x0: 0, y0: 0, x1: 0, y1: 0 },
    { i, j } = ETOILE;
  if (bx >= AVENUE.i0 && bx < AVENUE.i1) {
    if (by === AVENUE.j - 1) d.y1 = -AV_SHIFT;
    if (by === AVENUE.j) d.y0 = AV_SHIFT;
  }
  if (bx === i - 1 || bx === i) {
    if (by === j - 1) d.y1 = -Math.max(SQUARE, -d.y1);
    if (by === j) d.y0 = Math.max(SQUARE, d.y0);
  }
  if (by === j - 1 || by === j) {
    if (bx === i - 1) d.x1 = -SQUARE;
    if (bx === i) d.x0 = SQUARE;
  }
  return d;
}

const onAvenue = (x, y) => Math.abs(y - C.y) < AV_HALF && x > C.x + RO && x < RC(AVENUE.i1);
const onEtoile = (x, y) => Math.hypot(x - C.x, y - C.y) < RO + 30;
function landmarkAt(x, y) {
  if (onEtoile(x, y)) return "Place de l'Étoile";
  if (onAvenue(x, y)) return 'Avenue des Champs-Élysées';
  return null;
}

/* rond-point : on y tourne dans le sens giratoire (l'angle diminue, y vers le bas) */
const ringPos = (th, r = RING_R) => ({
  x: C.x + Math.cos(th) * r,
  y: C.y + Math.sin(th) * r,
  a: th - Math.PI / 2,
});

/** Point de sortie vers la direction d : sur la voie de droite, au bord de l'anneau. */
function exitPoint(d) {
  return { x: C.x + DX[d] * (RO + 10) - DY[d] * LANE, y: C.y + DY[d] * (RO + 10) + DX[d] * LANE };
}

/** Entrée sur l'anneau depuis (x, y) pour ressortir vers d : angle de départ et angle à parcourir. */
function circleEntry(x, y, d) {
  const th = Math.atan2(y - C.y, x - C.x),
    e = exitPoint(d),
    the = Math.atan2(e.y - C.y, e.x - C.x);
  let left = (th - the) % (2 * Math.PI);
  if (left < 0) left += 2 * Math.PI;
  if (left < 0.4) left += 2 * Math.PI; // on ne coupe pas : au pire, un tour complet
  return { th, left };
}

const LANDMARKS = [
  { name: "Place de l'Étoile", x: C.x, y: C.y - RO - 40 },
  { name: 'Champs-Élysées', x: (C.x + RO + RC(AVENUE.i1)) / 2, y: C.y },
];

export {
  ARC,
  ARC_PIERS,
  AVENUE,
  AV_HALF,
  AV_ROAD,
  AV_SHIFT,
  C as ETOILE_C,
  ETOILE,
  ISLAND,
  LANDMARKS,
  RING_R,
  RO,
  SQUARE,
  blockShift,
  circleEntry,
  exitPoint,
  landmarkAt,
  onAvenue,
  onEtoile,
  ringPos,
};
