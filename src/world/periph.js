// Le boulevard périphérique (pur : pas de DOM ni three.js, testable).
// Un anneau de cases entre Paris et la banlieue : 2 x 3 voies, terre-plein central, glissières et talus.
// On n'y entre que par les portes, des carrefours à niveau avec les avenues qui le traversent.
import { CELL, NB, RING, SEG } from './layout.js';

const LO = RING - 1, // indice des cases du périph (côté nord et ouest)
  HI = NB - RING; // côté sud et est
const cc = (k) => k * SEG + CELL + (SEG - CELL) / 2; // centre d'une case
const AXIS = { x0: cc(LO), y0: cc(LO), x1: cc(HI), y1: cc(HI) }; // axe de l'anneau
const LANES = [28, 68, 108]; // axes des trois voies, depuis le terre-plein ; la plus proche est réservée au covoiturage
const MEDIAN = 6, // demi-largeur du terre-plein
  ROAD = 128, // bord de la chaussée
  WALL0 = 134, // glissière en béton, de WALL0 à WALL1 depuis l'axe
  WALL1 = 142,
  CORNER_R = 150, // rayon de l'axe dans les virages des coins
  LIMIT = 90;

const PORTES = [
  { name: 'Porte de Clichy', side: 'N', k: RING + 2 },
  { name: 'Porte de la Chapelle', side: 'N', k: RING + 6 },
  { name: 'Porte de Bagnolet', side: 'E', k: RING + 2 },
  { name: 'Porte de Charenton', side: 'E', k: RING + 7 },
  { name: "Porte d'Italie", side: 'S', k: RING + 6 },
  { name: 'Porte de Versailles', side: 'S', k: RING + 2 },
  { name: 'Porte de Saint-Cloud', side: 'W', k: RING + 7 },
  { name: 'Porte Maillot', side: 'W', k: RING + 2 },
  { name: "Porte d'Asnières", side: 'N', k: RING },
  { name: 'Porte de Clignancourt', side: 'N', k: RING + 4 },
  { name: 'Porte des Lilas', side: 'E', k: RING },
  { name: 'Porte de Vincennes', side: 'E', k: RING + 4 },
  { name: "Porte d'Orléans", side: 'S', k: RING + 4 },
  { name: "Porte d'Ivry", side: 'S', k: RING + 7 },
  { name: 'Porte de Champerret', side: 'W', k: RING },
  { name: 'Porte de la Muette', side: 'W', k: RING + 4 },
];

const isRing = (bx, by) =>
  ((bx === LO || bx === HI) && by >= LO && by <= HI) || ((by === LO || by === HI) && bx >= LO && bx <= HI);
const porte = (side, k) => PORTES.find((p) => p.side === side && p.k === k) || null;

/** Le tronçon entre les carrefours (i, j) et (ni, nj) traverse-t-il le périph ? Seulement par une porte. */
function periphEdgeOpen(i, j, ni, nj) {
  if (i === ni) {
    const j0 = Math.min(j, nj);
    if ((j0 === LO || j0 === HI) && i >= RING && i <= HI) return !!porte(j0 === LO ? 'N' : 'S', i);
  } else {
    const i0 = Math.min(i, ni);
    if ((i0 === LO || i0 === HI) && j >= RING && j <= HI) return !!porte(i0 === LO ? 'W' : 'E', j);
  }
  return true;
}

/** Porte sous le point (x, y), ou null : le carrefour entre l'avenue et le périph. */
function porteAt(x, y) {
  for (const p of PORTES) {
    const g0 = p.k * SEG,
      g1 = g0 + CELL,
      c = p.side === 'N' || p.side === 'W' ? cc(LO) : cc(HI);
    const [along, across] = p.side === 'N' || p.side === 'S' ? [x, y] : [y, x];
    if (along > g0 && along < g1 && Math.abs(across - c) < WALL1) return p;
  }
  return null;
}

/**
 * Obstacles d'une case du périph : glissières, terre-plein, talus, et ceux de la rue qu'elle coupe
 * (sa rue ouest pour les côtés nord et sud, sa rue nord pour les côtés est et ouest).
 * water : case sur la Seine (pas de talus, l'eau est déjà un obstacle).
 */
function periphSolids(bx, by, water) {
  const out = [],
    x0 = bx * SEG + CELL,
    y0 = by * SEG + CELL,
    x1 = (bx + 1) * SEG,
    y1 = (by + 1) * SEG,
    xc = cc(bx),
    yc = cc(by);
  let kind = 'wall'; // glissières et terre-plein, puis talus
  const R = (ax0, ay0, ax1, ay1) =>
    out.push({
      x0: Math.min(ax0, ax1),
      y0: Math.min(ay0, ay1),
      x1: Math.max(ax0, ax1),
      y1: Math.max(ay0, ay1),
      [kind]: true,
    });
  const horiz = by === LO || by === HI,
    vert = bx === LO || bx === HI;

  if (horiz && vert) {
    // coin : un bras vers l'intérieur de l'anneau dans chaque direction
    const sx = bx === LO ? 1 : -1,
      sy = by === LO ? 1 : -1,
      ex = sx > 0 ? x1 : x0, // bord de la case côté bras horizontal
      ey = sy > 0 ? y1 : y0;
    R(xc - sx * WALL1, yc - sy * WALL1, ex, yc - sy * WALL0); // glissière extérieure du bras horizontal
    R(xc - sx * WALL1, yc - sy * WALL1, xc - sx * WALL0, ey); // glissière extérieure du bras vertical
    R(xc + sx * WALL0, yc + sy * WALL0, ex, yc + sy * WALL1); // glissières intérieures
    R(xc + sx * WALL0, yc + sy * WALL0, xc + sx * WALL1, ey);
    kind = 'talus';
    if (!water) {
      R(sx > 0 ? x0 : x1, sy > 0 ? y0 : y1, ex, yc - sy * WALL1); // talus extérieurs
      R(sx > 0 ? x0 : x1, yc - sy * WALL1, xc - sx * WALL1, ey);
      R(xc + sx * WALL1, yc + sy * WALL1, ex, ey); // talus intérieur
    }
  } else if (horiz) {
    for (const s of [-1, 1]) R(x0, yc + s * WALL0, x1, yc + s * WALL1);
    R(x0, yc - MEDIAN, x1, yc + MEDIAN);
    kind = 'talus';
    if (!water) {
      R(x0, y0, x1, yc - WALL1);
      R(x0, yc + WALL1, x1, y1);
    }
  } else {
    for (const s of [-1, 1]) R(xc + s * WALL0, y0, xc + s * WALL1, y1);
    R(xc - MEDIAN, y0, xc + MEDIAN, y1);
    kind = 'talus';
    if (!water) {
      R(x0, y0, xc - WALL1, y1);
      R(xc + WALL1, y0, x1, y1);
    }
  }

  // la rue coupée par le périph : glissières continues, sauf aux portes
  kind = 'wall';
  if (horiz && bx >= RING) {
    const g0 = bx * SEG,
      g1 = g0 + CELL;
    if (!porte(by === LO ? 'N' : 'S', bx)) {
      for (const s of [-1, 1]) R(g0, yc + s * WALL0, g1, yc + s * WALL1);
      R(g0, yc - MEDIAN, g1, yc + MEDIAN);
    }
  }
  if (vert && by >= RING) {
    const g0 = by * SEG,
      g1 = g0 + CELL;
    if (!porte(bx === LO ? 'W' : 'E', by)) {
      for (const s of [-1, 1]) R(xc + s * WALL0, g0, xc + s * WALL1, g1);
      R(xc - MEDIAN, g0, xc + MEDIAN, g1);
    }
  }
  return out;
}

/* trajectoire des voitures : un rectangle aux coins arrondis, parcouru dans le sens horaire */
const SIDE_W = AXIS.x1 - AXIS.x0 - 2 * CORNER_R,
  SIDE_H = AXIS.y1 - AXIS.y0 - 2 * CORNER_R,
  ARC = (Math.PI / 2) * CORNER_R,
  LOOP = 2 * (SIDE_W + SIDE_H) + 4 * ARC;

/**
 * Point de l'anneau à l'abscisse s (sens horaire), décalé de `off` vers l'intérieur.
 * Renvoie { x, y, a } avec a = cap dans le sens horaire.
 */
function ringPoint(s, off = 0) {
  s = ((s % LOOP) + LOOP) % LOOP;
  const { x0, y0, x1, y1 } = AXIS,
    r = CORNER_R;
  // côtés et virages, dans l'ordre : nord, coin NE, est, coin SE, sud, coin SO, ouest, coin NO
  const parts = [
    [SIDE_W, (t) => [x0 + r + t, y0, 0]],
    [ARC, (t) => arc(x1 - r, y0 + r, -Math.PI / 2 + t / r)],
    [SIDE_H, (t) => [x1, y0 + r + t, Math.PI / 2]],
    [ARC, (t) => arc(x1 - r, y1 - r, t / r)],
    [SIDE_W, (t) => [x1 - r - t, y1, Math.PI]],
    [ARC, (t) => arc(x0 + r, y1 - r, Math.PI / 2 + t / r)],
    [SIDE_H, (t) => [x0, y1 - r - t, -Math.PI / 2]],
    [ARC, (t) => arc(x0 + r, y0 + r, Math.PI + t / r)],
  ];
  function arc(cx, cy, th) {
    return [cx + Math.cos(th) * r, cy + Math.sin(th) * r, th + Math.PI / 2];
  }
  for (const [len, f] of parts) {
    if (s <= len) {
      const [x, y, a] = f(s);
      // l'intérieur est à droite du sens horaire (y vers le bas)
      return { x: x - Math.sin(a) * off, y: y + Math.cos(a) * off, a };
    }
    s -= len;
  }
  return ringPoint(0, off);
}

/** Abscisse de l'anneau la plus proche d'un point (recherche grossière puis fine). */
function ringNearest(x, y) {
  let best = 0,
    bd = Infinity;
  for (let s = 0; s < LOOP; s += 40) {
    const p = ringPoint(s),
      d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  for (let s = best - 40; s <= best + 40; s += 2) {
    const p = ringPoint(s),
      d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return { s: ((best % LOOP) + LOOP) % LOOP, d: Math.sqrt(bd) };
}

export {
  AXIS,
  CORNER_R,
  HI as PERIPH_HI,
  LANES,
  LIMIT as PERIPH_LIMIT,
  LO as PERIPH_LO,
  LOOP,
  MEDIAN,
  PORTES,
  ROAD,
  WALL0,
  WALL1,
  isRing,
  periphEdgeOpen,
  periphSolids,
  porteAt,
  ringNearest,
  ringPoint,
};
