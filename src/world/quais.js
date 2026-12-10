// Quais bas de la Seine : deux bandes au ras de l'eau, sous le niveau des rues, reliées aux quais hauts
// par des rampes. Pur : pas de DOM ni three.js, testable.
// La physique reste en 2D : chaque personnage ou voiture porte un drapeau `low` (en bas ou non), et les
// obstacles marqués `high` ne gênent que ceux d'en haut. Sous les ponts, le niveau ne change pas : on y
// passe en bas pendant qu'on roule sur le pont en haut.
import { HALF_ROAD, ORIGIN, WORLD } from './layout.js';
import { dipAt, dipDepth, dipLevel } from './periph.js';
import { BRIDGES, QUAI_BAS, RIVER } from './seine.js';
import { rectWalk } from './roads.js';

const LQ = QUAI_BAS, // largeur d'un quai bas (~4 m)
  LOW_Y = -60, // hauteur des quais bas sous la rue
  WATER_Y = -80; // surface de l'eau
const STRIPS = [
  { y0: RIVER.y0, y1: RIVER.y0 + LQ, bank: 'N' },
  { y0: RIVER.y1 - LQ, y1: RIVER.y1, bank: 'S' },
];
const RAMP_LEN = 260,
  OPENING = 44; // haut de la rampe, ouvert sur le trottoir du quai haut
// top : abscisse du haut de la rampe, depuis le bord ouest de Paris ; dir : sens de la descente (+1 vers l'est)
const RAMPS = [
  { bank: 'N', top: 2664, dir: 1 },
  { bank: 'N', top: 5464, dir: -1 },
  { bank: 'S', top: 664, dir: 1 },
  { bank: 'S', top: 2764, dir: 1 },
].map((r) => ({
  ...r,
  top: ORIGIN + r.top,
  strip: STRIPS.find((s) => s.bank === r.bank),
  x0: Math.min(r.top, r.top + r.dir * RAMP_LEN),
  x1: Math.max(r.top, r.top + r.dir * RAMP_LEN),
}));

const stripAt = (x, y) => (x > 0 && x < WORLD ? STRIPS.find((s) => y > s.y0 && y < s.y1) || null : null);
const underDeck = (x) => BRIDGES.some((br) => Math.abs(x - br.x) < br.half);
const inOpening = (r, x) => (r.dir > 0 ? x > r.top && x < r.top + OPENING : x < r.top && x > r.top - OPENING);

/** Haut de rampe sous le point, côté trottoir du quai haut (où l'on passe d'un niveau à l'autre). */
function openingAt(x, y) {
  for (const r of RAMPS) {
    if (!inOpening(r, x)) continue;
    const s = r.strip;
    if (r.bank === 'N' ? y > s.y0 - 40 && y < s.y1 : y > s.y0 && y < s.y1 + 40) return r;
  }
  return null;
}

/**
 * Niveau d'un point : sur un quai bas ou dans une tranchée du périph -> en bas ; ailleurs -> en haut ; sous
 * un pont, on garde le niveau.
 */
function levelAt(x, y, wasLow) {
  const dip = dipLevel(x, y, wasLow);
  if (dip !== null) return dip;
  if (!stripAt(x, y)) return false;
  return underDeck(x) ? !!wasLow : true;
}

/** Sous un pont, pour qui est en bas : sous l'avenue au-dessus du périph, ou sur un quai bas sous un pont. */
function covered(x, y) {
  const d = dipAt(x, y);
  if (d) return Math.abs(d.along) < HALF_ROAD + 40;
  return !!stripAt(x, y) && underDeck(x);
}

/** Hauteur du sol sous une entité (pour le rendu). */
function groundY(x, y, low) {
  if (!low) return 0;
  const dip = dipDepth(x, y);
  if (dip) return dip;
  for (const r of RAMPS) {
    if (x < r.x0 || x > r.x1 || stripAt(x, y) !== r.strip) continue; // la rampe de ce quai-là
    const t = Math.abs(x - r.top) / RAMP_LEN;
    return LOW_Y * Math.min(1, t);
  }
  return stripAt(x, y) ? LOW_Y : 0;
}

/**
 * Obstacles « en haut » sur les quais bas : on ne peut pas sauter du quai haut, sauf au sommet des rampes
 * et sur les tabliers des ponts (qui passent au-dessus).
 */
function stripSolids() {
  const out = [];
  for (const s of STRIPS) {
    const cuts = [
      ...BRIDGES.map((br) => [br.x - br.half, br.x + br.half]),
      ...RAMPS.filter((r) => r.strip === s).map((r) =>
        r.dir > 0 ? [r.top, r.top + OPENING] : [r.top - OPENING, r.top],
      ),
    ].sort((a, b) => a[0] - b[0]);
    let from = 0;
    for (const [a, b] of [...cuts, [WORLD, WORLD]]) {
      if (a > from) out.push({ x0: from, y0: s.y0, x1: a, y1: s.y1, high: true, drop: true });
      from = Math.max(from, b);
    }
  }
  return out;
}

/** Ramène un point d'en bas sur son quai (on ne grimpe pas le mur, sauf en haut d'une rampe). */
function clampLow(x, y, r) {
  if (openingAt(x, y)) return null;
  const s = STRIPS.reduce((best, q) =>
    Math.abs(y - (q.y0 + q.y1) / 2) < Math.abs(y - (best.y0 + best.y1) / 2) ? q : best,
  );
  const cy = Math.min(s.y1 - r, Math.max(s.y0 + r, y));
  return cy === y ? null : { x, y: cy, ny: Math.sign(cy - y) };
}

// promeneurs des quais bas : une boucle par tronçon entre deux ponts, dans Paris
const QUAY_WALKS = STRIPS.flatMap((s) => {
  const xs = [ORIGIN, ...BRIDGES.flatMap((br) => [br.x - br.half, br.x + br.half]), WORLD - ORIGIN].sort(
    (a, b) => a - b,
  );
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2)
    if (xs[i + 1] - xs[i] > 300)
      out.push({ ...rectWalk(xs[i] + 40, s.y0 + 18, xs[i + 1] - 40, s.y1 - 18, 'Quai bas'), low: true });
  return out;
});

export {
  QUAY_WALKS,
  LOW_Y,
  LQ,
  OPENING,
  RAMPS,
  RAMP_LEN,
  STRIPS,
  WATER_Y,
  clampLow,
  covered,
  groundY,
  levelAt,
  openingAt,
  stripAt,
  stripSolids,
};
