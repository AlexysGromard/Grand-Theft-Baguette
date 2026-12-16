// La Seine et ses ponts (pur : pas de DOM ni three.js, testable).
// La rivière remplace la rangée de pâtés SEINE_ROW ; les rues qui la longent deviennent les quais.
import { CELL, HALF_ROAD, NB, RC, RING, SEG, SIDEWALK, WORLD } from './layout.js';
import { AXIS, WALL1 } from './periph.js';

const SEINE_ROW = RING + 5;
const QUAY = SIDEWALK; // trottoir du quai, entre la rue et le parapet
const RIVER = { y0: SEINE_ROW * SEG + CELL + QUAY, y1: (SEINE_ROW + 1) * SEG - QUAY };
const RIVER_MID = (RIVER.y0 + RIVER.y1) / 2;
const DECK_HALF = HALF_ROAD + SIDEWALK; // demi-largeur d'un tablier : chaussée et deux trottoirs
const WATER_DEPTH = 90; // fond du lit, sous le niveau des rues (l'eau est plus haut, voir quais.js)
const QUAI_BAS = 96; // les quais bas (~7 m) bordent l'eau des deux côtés

// k : rue prolongée par le pont (réseau routier) ; le pont d'Iéna est piéton, dans l'axe de la tour Eiffel.
// Les ponts du périph portent l'anneau, hors du réseau de rues. half : demi-largeur du tablier.
const BRIDGES = [
  { name: 'Pont de Bir-Hakeim', kind: 'metro', k: RING + 2, x: RC(RING + 2), cars: true, half: DECK_HALF },
  {
    name: "Pont d'Iéna",
    kind: 'iena',
    x: (RING + 2) * SEG + CELL + (SEG - CELL) / 2,
    cars: false,
    half: DECK_HALF,
  },
  { name: 'Pont Neuf', kind: 'pierre', k: RING + 6, x: RC(RING + 6), cars: true, half: DECK_HALF },
  { name: 'Pont du Garigliano', kind: 'periph', x: AXIS.x0, cars: false, half: WALL1 },
  { name: 'Pont Amont', kind: 'periph', x: AXIS.x1, cars: false, half: WALL1 },
];

const onDeck = (br, x) => Math.abs(x - br.x) < br.half;
const bridgeAt = (x, y) =>
  y > RC(SEINE_ROW) + HALF_ROAD && y < RC(SEINE_ROW + 1) - HALF_ROAD
    ? BRIDGES.find((br) => onDeck(br, x)) || null
    : null;

/** Le tronçon de rue entre les carrefours (i, j) et (ni, nj) existe-t-il ? Seuls les ponts franchissent la Seine. */
function edgeOpen(i, j, ni, nj) {
  if (i !== ni || Math.min(j, nj) !== SEINE_ROW) return true;
  return BRIDGES.some((br) => br.cars && br.k === i);
}

/** Rectangles d'eau (solides) de la colonne bx, troués par les tabliers des ponts. */
function waterRects(bx) {
  // chevauchement d'une unité entre colonnes : pas de couture où se faufiler
  const x0 = bx === 0 ? 0 : bx * SEG - 1,
    x1 = bx === NB - 1 ? WORLD : (bx + 1) * SEG + 1;
  let spans = [[x0, x1]];
  for (const br of BRIDGES) {
    const a = br.x - br.half,
      b = br.x + br.half;
    spans = spans.flatMap(([s, e]) =>
      b <= s || a >= e ? [[s, e]] : [...(a > s ? [[s, a]] : []), ...(b < e ? [[b, e]] : [])],
    );
  }
  return spans.map(([s, e]) => ({
    x0: s,
    y0: RIVER.y0 + QUAI_BAS,
    x1: e,
    y1: RIVER.y1 - QUAI_BAS,
    water: true,
  }));
}

/** Piles d'un pont dans l'eau : au bord des quais bas (et au milieu pour le Pont Neuf), les bateaux passent entre. */
const PIER_HALF = 18;
const bridgePiers = (br) => [
  RIVER.y0 + QUAI_BAS + 32,
  RIVER.y1 - QUAI_BAS - 32,
  ...(br.kind === 'pierre' ? [RIVER_MID] : []),
];

/** Boucle de promenade sur les trottoirs d'un pont (les passants traversent la chaussée aux deux bouts). */
function bridgeWalk(br) {
  const h = SIDEWALK / 2,
    pr = {
      x0: br.x - DECK_HALF + h,
      x1: br.x + DECK_HALF - h,
      y0: RC(SEINE_ROW) + HALF_ROAD + h,
      y1: RC(SEINE_ROW + 1) - HALF_ROAD - h,
    };
  pr.w = pr.x1 - pr.x0;
  pr.h = pr.y1 - pr.y0;
  pr.P = 2 * (pr.w + pr.h);
  return { pr, name: br.name, bridge: br };
}
const BRIDGE_WALKS = BRIDGES.filter((br) => br.kind !== 'periph').map(bridgeWalk);

export {
  BRIDGES,
  BRIDGE_WALKS,
  DECK_HALF,
  PIER_HALF,
  QUAI_BAS,
  QUAY,
  RIVER,
  RIVER_MID,
  SEINE_ROW,
  WATER_DEPTH,
  bridgeAt,
  bridgePiers,
  edgeOpen,
  onDeck,
  waterRects,
};
