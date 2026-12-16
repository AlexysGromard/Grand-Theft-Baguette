// Quais bas de la Seine : deux bandes au ras de l'eau, sous le niveau des rues, reliées aux quais hauts
// par des rampes. Pur : pas de DOM ni three.js, testable.
// La physique reste en 2D : chaque personnage ou voiture porte un drapeau `low` (en bas ou non), et les
// obstacles marqués `high` ne gênent que ceux d'en haut. Sous les ponts, le niveau ne change pas : on y
// passe en bas pendant qu'on roule sur le pont en haut.
import { HALF_ROAD, ORIGIN, WORLD } from './layout.js';
import { dipAt, dipDepth, dipLevel, rectMinus } from './periph.js';
import { BRIDGES, QUAI_BAS, RIVER } from './seine.js';
import { rectWalk } from './roads.js';

const LQ = QUAI_BAS, // largeur d'un quai bas (~7 m)
  LOW_Y = -60, // hauteur des quais bas sous la rue
  WATER_Y = -80; // surface de l'eau
const STRIPS = [
  { y0: RIVER.y0, y1: RIVER.y0 + LQ, bank: 'N' },
  { y0: RIVER.y1 - LQ, y1: RIVER.y1, bank: 'S' },
];
const strip = (bank) => STRIPS.find((s) => s.bank === bank);
/** Ordonnée d'un point du quai à `d` du mur (0 : contre le mur, LQ : au bord de l'eau). */
const fromWall = (bank, d) => (bank === 'N' ? RIVER.y0 + d : RIVER.y1 - d);
// coupe d'un quai, en distance au mur : rampes et mobilier, puis la promenade, puis le bord de l'eau
const ACCESS_W = 40, // largeur d'une rampe ou d'un escalier
  RAIL = 4, // son parapet, côté promenade
  PATH = { near: 52, far: 80, mid: 66 };

const RAMP_LEN = 260,
  STAIRS_LEN = 130,
  OPENING = 44; // ouverture du parapet du quai haut, en haut de la rampe
// Rampes et escaliers, le long du mur. top : abscisse du haut, depuis le bord ouest de Paris ; dir : sens de
// la descente (+1 vers l'est). D'où qu'on soit dans Paris, la sortie la plus proche est à moins de 800 (~57 m).
const ACCESSES = [
  { bank: 'N', top: 300, dir: -1, kind: 'stairs' },
  { bank: 'N', top: 1440, dir: -1, kind: 'stairs' },
  { bank: 'N', top: 2664, dir: 1, kind: 'ramp' },
  { bank: 'N', top: 4100, dir: -1, kind: 'stairs' },
  { bank: 'N', top: 5464, dir: -1, kind: 'ramp' },
  { bank: 'N', top: 6150, dir: 1, kind: 'stairs' },
  { bank: 'S', top: 664, dir: 1, kind: 'ramp' },
  { bank: 'S', top: 1440, dir: -1, kind: 'stairs' },
  { bank: 'S', top: 2764, dir: 1, kind: 'ramp' },
  { bank: 'S', top: 3900, dir: 1, kind: 'stairs' },
  { bank: 'S', top: 4850, dir: 1, kind: 'stairs' },
  { bank: 'S', top: 6150, dir: 1, kind: 'stairs' },
].map((r) => {
  const top = ORIGIN + r.top,
    len = r.kind === 'ramp' ? RAMP_LEN : STAIRS_LEN,
    end = top + r.dir * len;
  return { ...r, top, len, strip: strip(r.bank), x0: Math.min(top, end), x1: Math.max(top, end) };
});

// péniches amarrées au quai : on y monte par une passerelle (gx), leur pont est au niveau du quai
const BARGE_GAP = 4,
  BARGE_W = 46,
  GANGWAY = 15; // demi-largeur de la passerelle
const BARGES = [
  { bank: 'N', x: 3420, len: 230, kind: 'maison', name: 'La Belle Paulette' },
  { bank: 'N', x: 5560, len: 250, kind: 'bar', name: 'Le Rafiot' },
  { bank: 'S', x: 130, len: 220, kind: 'maison', name: 'Le Temps des Cerises' },
  { bank: 'S', x: 2230, len: 250, kind: 'bar', name: 'La Java Bleue' },
  { bank: 'S', x: 5330, len: 230, kind: 'maison', name: 'Le Vieux Gabin' },
  { bank: 'S', x: 5640, len: 220, kind: 'maison', name: 'Marie-Jeanne' },
].map((b) => {
  const x0 = ORIGIN + b.x,
    ya = fromWall(b.bank, LQ + BARGE_GAP),
    yb = fromWall(b.bank, LQ + BARGE_GAP + BARGE_W);
  return { ...b, x0, x1: x0 + b.len, y0: Math.min(ya, yb), y1: Math.max(ya, yb), gx: x0 + b.len * 0.38 };
});
/** Rectangles praticables d'une péniche : le pont, et la passerelle qui le relie au quai. */
const bargeRects = (b) => [
  { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 },
  {
    x0: b.gx - GANGWAY,
    x1: b.gx + GANGWAY,
    y0: b.bank === 'N' ? RIVER.y0 + LQ - 2 : b.y1 - 2,
    y1: b.bank === 'N' ? b.y0 + 2 : RIVER.y1 - LQ + 2,
  },
];
const DECKS = BARGES.flatMap(bargeRects);
const inRect = (r, x, y) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
const onBarge = (x, y) => DECKS.some((r) => inRect(r, x, y));
/** L'eau, percée là où une péniche est amarrée. */
const aroundBarges = (water) =>
  DECKS.reduce((rs, d) => rs.flatMap((r) => rectMinus(r, d)), [water]).map((r) => ({ ...r, water: true }));

const stripAt = (x, y) => (x > 0 && x < WORLD ? STRIPS.find((s) => y > s.y0 && y < s.y1) || null : null);
const underDeck = (x) => BRIDGES.some((br) => Math.abs(x - br.x) < br.half);
const inOpening = (r, x) => (r.dir > 0 ? x > r.top && x < r.top + OPENING : x < r.top && x > r.top - OPENING);

/** Haut de rampe sous le point, côté trottoir du quai haut (où l'on passe d'un niveau à l'autre). */
function openingAt(x, y) {
  for (const r of ACCESSES) {
    if (!inOpening(r, x)) continue;
    const d = r.bank === 'N' ? y - RIVER.y0 : RIVER.y1 - y;
    if (d > -40 && d < ACCESS_W) return r;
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
  if (!stripAt(x, y)) return onBarge(x, y);
  return underDeck(x) ? !!wasLow : true;
}

/** Sous un pont, pour qui est en bas : sous l'avenue au-dessus du périph, ou sur un quai bas sous un pont. */
function covered(x, y) {
  const d = dipAt(x, y);
  if (d) return Math.abs(d.along) < HALF_ROAD + 40;
  return !!stripAt(x, y) && underDeck(x);
}

/** Altitude d'une rampe à `dist` de son sommet : un palier au niveau de la rue, là où le parapet s'ouvre, puis la pente. */
const accessY = (r, dist) => (LOW_Y * Math.max(0, dist - OPENING)) / (r.len - OPENING);

/** Hauteur du sol sous une entité (pour le rendu). */
function groundY(x, y, low) {
  if (!low) return 0;
  const dip = dipDepth(x, y);
  if (dip) return dip;
  const s = stripAt(x, y);
  if (!s) return onBarge(x, y) ? LOW_Y : 0;
  const d = s.bank === 'N' ? y - s.y0 : s.y1 - y;
  if (d < ACCESS_W)
    for (const r of ACCESSES)
      if (r.strip === s && x >= r.x0 && x <= r.x1) return accessY(r, Math.abs(x - r.top));
  return LOW_Y;
}

/**
 * Obstacles « en haut » sur les quais bas : on ne peut pas sauter du quai haut, sauf au sommet des rampes
 * et sur les tabliers des ponts (qui passent au-dessus).
 */
function stripSolids() {
  const out = [],
    // entre les deux ponts du périph, on peut enjamber le parapet (13) et tomber sur le quai bas ; au-delà,
    // en banlieue, les quais bas n'ont aucune sortie
    ring = BRIDGES.filter((br) => br.kind === 'periph').map((br) => br.x),
    [west, east] = [Math.min(...ring), Math.max(...ring)],
    top = (a, b) => (a > west && b < east ? { top: PARAPET } : null);
  for (const s of STRIPS) {
    const cuts = [
      ...BRIDGES.map((br) => [br.x - br.half, br.x + br.half]),
      ...ACCESSES.filter((r) => r.strip === s).map((r) =>
        r.dir > 0 ? [r.top, r.top + OPENING] : [r.top - OPENING, r.top],
      ),
    ].sort((a, b) => a[0] - b[0]);
    let from = 0;
    for (const [a, b] of [...cuts, [WORLD, WORLD]]) {
      if (a > from)
        out.push({ x0: from, y0: s.y0, x1: a, y1: s.y1, high: true, drop: true, ...top(from, a) });
      from = Math.max(from, b);
    }
  }
  for (const d of DECKS) out.push({ ...d, high: true, drop: true });
  return out;
}

const RAIL_H = 12,
  PARAPET = 13; // parapet des quais hauts
/**
 * Parapets des rampes et des escaliers, qui n'arrêtent que ceux d'en bas (`under`). Ils descendent avec la
 * pente, en quelques morceaux (top : altitude du dessus). Un dernier ferme la rampe derrière son sommet.
 */
function accessSolids() {
  const out = [],
    N = 6,
    add = (xa, xb, da, db, top, bank) => {
      const ya = fromWall(bank, da),
        yb = fromWall(bank, db);
      out.push({
        x0: Math.min(xa, xb),
        x1: Math.max(xa, xb),
        y0: Math.min(ya, yb),
        y1: Math.max(ya, yb),
        under: true,
        top,
      });
    };
  for (const r of ACCESSES) {
    const at = (k) => (k ? OPENING + ((r.len - OPENING) * (k - 1)) / (N - 1) : 0);
    for (let i = 0; i < N; i++)
      add(
        r.top + r.dir * at(i),
        r.top + r.dir * at(i + 1),
        ACCESS_W,
        ACCESS_W + RAIL,
        accessY(r, at(i)) + RAIL_H,
        r.bank,
      );
    add(r.top - r.dir * RAIL, r.top, 0, ACCESS_W + RAIL, RAIL_H, r.bank);
  }
  return out;
}

/** Ramène un point d'en bas sur son quai (on ne grimpe pas le mur, sauf en haut d'une rampe). */
function clampLow(x, y, r) {
  if (openingAt(x, y)) return null;
  // sur une péniche ou sa passerelle : c'est l'eau, autour, qui retient
  if (DECKS.some((d) => x > d.x0 && x < d.x1 && y > d.y0 - r && y < d.y1 + r)) return null;
  const s = STRIPS.reduce((best, q) =>
    Math.abs(y - (q.y0 + q.y1) / 2) < Math.abs(y - (best.y0 + best.y1) / 2) ? q : best,
  );
  const cy = Math.min(s.y1 - r, Math.max(s.y0 + r, y));
  return cy === y ? null : { x, y: cy, ny: Math.sign(cy - y) };
}

// promeneurs des quais bas : une boucle par tronçon entre deux ponts, dans Paris, le long de l'eau
const QUAY_WALKS = STRIPS.flatMap((s) => {
  const xs = [ORIGIN, ...BRIDGES.flatMap((br) => [br.x - br.half, br.x + br.half]), WORLD - ORIGIN].sort(
      (a, b) => a - b,
    ),
    ys = [fromWall(s.bank, PATH.near), fromWall(s.bank, PATH.far)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2)
    if (xs[i + 1] - xs[i] > 300)
      out.push({ ...rectWalk(xs[i] + 40, ys[0], xs[i + 1] - 40, ys[1], 'Quai bas'), low: true });
  return out;
});

export {
  ACCESSES,
  ACCESS_W,
  BARGES,
  GANGWAY,
  LOW_Y,
  LQ,
  OPENING,
  PATH,
  QUAY_WALKS,
  RAIL,
  RAIL_H,
  STRIPS,
  WATER_Y,
  accessSolids,
  accessY,
  aroundBarges,
  clampLow,
  covered,
  fromWall,
  groundY,
  levelAt,
  onBarge,
  openingAt,
  stripAt,
  stripSolids,
};
