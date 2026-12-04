// Boutiques, commissariat, ronds-points et radars.
import { blocks } from './city.js';
import { HALF_ROAD, RC, RING, SEG, SIDEWALK } from './layout.js';
import { AXIS, LANES, PERIPH_LIMIT, ROAD, WALL1 } from './periph.js';

/* boutiques */
// porte des boutiques : sur le trottoir, 10 devant la façade
const DOOR = SIDEWALK - 10;

const SHOPS = [
  {
    kind: 'boulangerie',
    name: 'Boulangerie « Au Bon Pain »',
    bx: RING + 1,
    by: RING + 1,
    side: 'S',
    off: 0.3,
  },
  {
    kind: 'boulangerie',
    name: 'Boulangerie « La Baguette Dorée »',
    bx: RING + 3,
    by: RING + 2,
    side: 'W',
    off: 0.6,
  },
  {
    kind: 'boulangerie',
    name: 'Boulangerie « Chez Josiane »',
    bx: RING + 0,
    by: RING + 4,
    side: 'N',
    off: 0.6,
  },
  { kind: 'tabac', name: 'Tabac-Presse « Le Narval »', bx: RING + 2, by: RING + 1, side: 'S', off: 0.62 },
  { kind: 'armurerie', name: 'Armurerie de la Cité', bx: 4, by: 0, side: 'W', off: 0.5 }, // Saint-Denis
  { kind: 'garage', name: 'Garage du Rond-Point', bx: RING + 1, by: RING + 3, side: 'E', off: 0.5 },
  { kind: 'grec', name: 'Le Grec « Sandwich-Frites »', bx: RING + 2, by: RING + 3, side: 'S', off: 0.4 },
  { kind: 'hopital', name: 'Hôpital Sainte-Baguette', bx: RING + 0, by: RING + 2, side: 'E', off: 0.5 },
];
for (const s of SHOPS) {
  const b = blocks[s.by][s.bx];
  s.b = b;
  if (s.side === 'S') {
    s.dx = b.x0 + (b.x1 - b.x0) * s.off;
    s.dy = b.y1 - DOOR;
  } else if (s.side === 'N') {
    s.dx = b.x0 + (b.x1 - b.x0) * s.off;
    s.dy = b.y0 + DOOR;
  } else if (s.side === 'W') {
    s.dx = b.x0 + DOOR;
    s.dy = b.y0 + (b.y1 - b.y0) * s.off;
  } else {
    s.dx = b.x1 - DOOR;
    s.dy = b.y0 + (b.y1 - b.y0) * s.off;
  }
}
const SHOPSTYLE = {
  boulangerie: { c: '#b5651d', c2: '#f3e2c3', t: 'BOULANGERIE', ic: '🥖' },
  tabac: { c: '#c0392b', c2: '#f3f3f3', t: 'TABAC', ic: '🚬' },
  armurerie: { c: '#2b2b2b', c2: '#c0392b', t: 'ARMURERIE', ic: '🔫' },
  garage: { c: '#f1c40f', c2: '#222', t: 'GARAGE', ic: '🔧' },
  grec: { c: '#2a7a3b', c2: '#fff', t: 'GREC', ic: '🥙' },
  hopital: { c: '#d63031', c2: '#fff', t: 'URGENCES', ic: '🏥' },
};
const POLICE_DOOR = { x: blocks[RING + 1][RING + 3].x0 + 320, y: blocks[RING + 1][RING + 3].y1 - DOOR };
const ROUNDS = [
  [1, 1],
  [1, 4],
  [4, 2],
  [3, 4],
  [2, 0],
].map(([i, j]) => [i + RING, j + RING]);
const RADARS = [
  { ax: 'h', k: 1, seg: 0, lim: 50 },
  { ax: 'h', k: 4, seg: 2, lim: 50 },
  { ax: 'v', k: 1, seg: 3, lim: 50 },
  { ax: 'v', k: 4, seg: 1, lim: 50 },
  { ax: 'h', k: 3, seg: 3, lim: 30 },
  { ax: 'h', k: 0, seg: 2, lim: 70 },
  { ax: 'v', k: 0, seg: 1, lim: 70 },
  { ax: 'v', k: 2, seg: 0, lim: 50 },
  { ax: 'h', k: 7, seg: 6, lim: 50 },
  { ax: 'v', k: 6, seg: 2, lim: 50 },
]
  .map((r) => {
    const k = r.k + RING,
      al = RC(r.seg + RING) + SEG / 2, // au milieu du tronçon
      x = r.ax === 'h' ? al : RC(k),
      y = r.ax === 'h' ? RC(k) : al;
    // le poteau se plante au bord du trottoir, même là où la rue est élargie (Étoile, Champs-Élysées)
    const b = r.ax === 'h' ? blocks[k]?.[Math.floor(x / SEG)] : blocks[Math.floor(y / SEG)]?.[k],
      edge = b ? (r.ax === 'h' ? b.y0 - y : b.x0 - x) : HALF_ROAD;
    return { ...r, x, y, off: edge + 10, half: edge, cd: 0 };
  })
  .concat(
    // radars du périph, au milieu des côtés nord et sud, un par sens
    [AXIS.y0, AXIS.y1].flatMap((y) =>
      [-1, 1].map((sg) => ({
        ax: 'h',
        x: (AXIS.x0 + AXIS.x1) / 2 + SEG / 2,
        y: y + sg * LANES[1],
        off: sg * (WALL1 + 12 - LANES[1]),
        half: ROAD - LANES[1],
        lim: PERIPH_LIMIT,
        cd: 0,
      })),
    ),
  );

export { POLICE_DOOR, RADARS, ROUNDS, SHOPS, SHOPSTYLE };
