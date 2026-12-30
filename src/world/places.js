// Boutiques, commissariat, ronds-points et radars.
import { PI } from '../core/utils.js';
import { LOUVRE, blocks } from './city.js';
import { HALF_ROAD, PARK, RING, SEG, SIDEWALK, UNITS_PER_METER } from './layout.js';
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
  { kind: 'armurerie', name: 'Armurerie de la Cité', bx: RING + 2, by: RING - 2, side: 'W', off: 0.5 }, // Saint-Denis
  { kind: 'garage', name: 'Garage du Rond-Point', bx: RING + 1, by: RING + 3, side: 'E', off: 0.5 },
  { kind: 'grec', name: 'Le Grec « Sandwich-Frites »', bx: RING + 2, by: RING + 3, side: 'S', off: 0.4 },
  { kind: 'hopital', name: 'Hôpital Sainte-Baguette', bx: RING + 0, by: RING + 2, side: 'E', off: 0.5 },
  // Neuilly-sur-Seine, au bord du périph
  {
    kind: 'concession',
    name: "Concession « Prestige de l'Étoile »",
    bx: 0,
    by: RING + 2,
    side: 'E',
    off: 0.5,
  },
  { kind: 'casino', name: 'Casino « Le Grand Baccara »', bx: RING + 3, by: RING + 3, side: 'N', off: 0.5 }, // Champs-Élysées
  // pas une boutique : une table en carton sur le trottoir, tenue par le bonneteur (game/update.js), à Pigalle
  { kind: 'bonneteau', name: 'Bonneteau de Pigalle', bx: RING + 4, by: RING, side: 'W', off: 0.4 },
  { kind: 'cafe', name: 'Café « Le Zinc »', bx: RING + 1, by: RING + 1, side: 'N', off: 0.5 },
  { kind: 'pharmacie', name: 'Pharmacie de la Gare', bx: RING + 2, by: RING + 3, side: 'W', off: 0.5 },
  {
    kind: 'autoecole',
    name: 'Auto-école « Permis Express »',
    bx: RING + 3,
    by: RING + 0,
    side: 'S',
    off: 0.5,
  },
  { kind: 'fripes', name: 'Fripes « Chez Lulu »', bx: RING + 6, by: RING + 4, side: 'W', off: 0.5 },
  { kind: 'immo', name: 'Agence « Century 22 »', bx: RING + 5, by: RING + 1, side: 'S', off: 0.5 },
  // la billetterie, dans la cour Napoléon ; la visite se fait par la pyramide (systems/museum.js)
  { kind: 'musee', name: 'Musée du Louvre-Baguette', bx: RING + 4, by: RING + 4, side: 'S', off: 0.5 },
  { kind: 'interim', name: 'Agence « Pôle Boulot »', bx: RING + 3, by: RING + 6, side: 'W', off: 0.5 },
  {
    kind: 'fromagerie',
    name: 'Fromagerie « Ça Sent Fort »',
    bx: RING + 4,
    by: RING + 1,
    side: 'S',
    off: 0.5,
  },
  {
    kind: 'prefecture',
    name: 'Préfecture de Police (guichet 12)',
    bx: RING + 4,
    by: RING + 2,
    side: 'W',
    off: 0.5,
  },
  { kind: 'caviste', name: "Caviste « Le Pinard d'Or »", bx: RING + 7, by: RING + 1, side: 'S', off: 0.5 },
  { kind: 'velib', name: "Station Vélib' Batignolles", bx: RING + 2, by: RING + 0, side: 'S', off: 0.5 },
  // le reste du réseau : les commerces courants reviennent souvent, les plus rares une ou deux fois
  ...[
    ['garage', 'Garage « Chez Momo »', 8, 8, 'W'],
    ['garage', 'Garage de Vincennes', 9, 4, 'N'],
    ['garage', 'Garage « Speedy Gonzalès »', 2, 9, 'E'],
    ['garage', 'Garage Renault de Billancourt', 0, 9, 'S'],
    ['garage', 'Garage de Saint-Mandé', 11, 5, 'S'],
    ['boulangerie', 'Boulangerie « Le Fournil du Temple »', 6, 5, 'N'],
    ['boulangerie', "Boulangerie « Pain d'Alésia »", 9, 8, 'S'],
    ['boulangerie', 'Boulangerie de Montrouge', 7, 11, 'N'],
    ['tabac', 'Tabac « Le Balto »', 2, 8, 'S'],
    ['tabac', 'Tabac « Le Celtic »', 9, 5, 'W'],
    ['tabac', "Tabac « L'Oasis »", 8, 2, 'S'],
    ['pharmacie', 'Pharmacie de Pernety', 6, 9, 'S'],
    ['pharmacie', 'Grande Pharmacie de Passy', 5, 6, 'E'],
    ['grec', 'Le Grec « Chez Yanni »', 5, 2, 'N'],
    ['grec', 'Kebab « Le Sultan »', 3, 11, 'N'],
    ['cafe', 'Café « Les Gobelins »', 7, 5, 'S'],
    ['cafe', 'Bistrot « Chez Paulette »', 3, 8, 'N'],
    ['armurerie', "Armurerie d'Ivry", 11, 9, 'W'],
    ['hopital', 'Hôpital de la Pitié-Baguettière', 8, 6, 'S'],
    ['fromagerie', 'Fromagerie de la Glacière', 8, 9, 'N'],
    ['caviste', 'Cave de Passy', 5, 6, 'N'],
    ['velib', "Station Vélib' Saint-Germain", 2, 2, 'S'],
    ['velib', "Station Vélib' Louvre", 6, 6, 'W'],
    ['velib', "Station Vélib' Bercy Village", 8, 4, 'S'],
    ['velib', "Station Vélib' Convention", 3, 9, 'N'],
    ['velib', "Station Vélib' Plaisance", 5, 9, 'W'],
    ['velib', "Station Vélib' Maison-Blanche", 9, 9, 'N'],
    ['velib', "Station Vélib' Port-Royal", 7, 8, 'W'],
    ['interim', 'Agence « Job Express »', 3, 6, 'S'],
    ['interim', 'Agence « Taf Direct »', 11, 4, 'W'],
    ['interim', 'Agence « Bon Coin Boulot »', 7, 3, 'N'],
    ['banque', 'BNP Baguettas', 3, 4, 'S'],
    ['banque', 'Société Généreuse', 7, 5, 'N'],
    ['banque', 'Crédit Agricolo', 2, 5, 'E'],
    ['banque', 'La Banque Postière', 9, 6, 'N'],
    ['banque', "Caisse d'Épargne-Moi", 5, 8, 'E'],
    ['banque', 'LCL (Le Crédit Lourd)', 0, 3, 'E'],
    ['impots', 'Ministère des Finances (Bercy)', 3, 6, 'W'],
    ['impots', 'Centre des Finances Publiques du 13e', 9, 9, 'S'],
    ['services', 'Maison France Services', 6, 3, 'N'],
    ['services', 'Maison France Services (Nation)', 6, 4, 'E'], // en face de la place de la Nation
    ['offshore', 'Cabinet « Optimisation & Discrétion »', 0, 2, 'E'],
  ].map(([kind, name, bx, by, side]) => ({ kind, name, bx, by, side, off: 0.5 })),
];
for (const s of SHOPS) {
  const b = blocks[s.by][s.bx];
  s.b = b;
  if (s.kind === 'musee') {
    s.dx = LOUVRE.tickets.x;
    s.dy = LOUVRE.tickets.y;
    continue;
  }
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
  concession: { c: '#151515', c2: '#d4af37', t: 'CONCESSION', ic: '🏎️' },
  casino: { c: '#5b0f1a', c2: '#d4af37', t: 'CASINO', ic: '🎰' },
  bonneteau: { c: '#3b2a1a', c2: '#f2f2f2', t: 'BONNETEAU', ic: '🃏' },
  cafe: { c: '#7a1f2b', c2: '#f3e2c3', t: 'CAFÉ', ic: '☕' },
  pharmacie: { c: '#1e9e4a', c2: '#fff', t: 'PHARMACIE', ic: '💊' },
  autoecole: { c: '#1d3f8f', c2: '#fff', t: 'AUTO-ÉCOLE', ic: '🚦' },
  fripes: { c: '#8e44ad', c2: '#f4d03f', t: 'FRIPES', ic: '👕' },
  immo: { c: '#1b1b1b', c2: '#c9a227', t: 'IMMOBILIER', ic: '🏠' },
  musee: { c: '#3b3b3b', c2: '#d4af37', t: 'MUSÉE', ic: '🖼️' },
  interim: { c: '#e67e22', c2: '#fff', t: 'PÔLE BOULOT', ic: '💼' },
  guinguette: { c: '#c0392b', c2: '#f7e3a8', t: 'GUINGUETTE', ic: '🍤' },
  fromagerie: { c: '#e3c16f', c2: '#3b2a1a', t: 'FROMAGERIE', ic: '🧀' },
  prefecture: { c: '#1d3f8f', c2: '#fff', t: 'PRÉFECTURE', ic: '🏛️' },
  caviste: { c: '#6b1d2a', c2: '#e9d3a0', t: 'CAVISTE', ic: '🍷' },
  velib: { c: '#3b7dd8', c2: '#fff', t: "VÉLIB'", ic: '🚲' },
  banque: { c: '#0b5d3b', c2: '#f2e6c9', t: 'BANQUE', ic: '🏦' },
  impots: { c: '#000091', c2: '#fff', t: 'FINANCES PUBLIQUES', ic: '🧾' },
  offshore: { c: '#1a1a1a', c2: '#c9a227', t: 'CONSEIL', ic: '🏝️' },
  services: { c: '#2e5aac', c2: '#fff', t: 'FRANCE SERVICES', ic: '📖' },
};
// sens de circulation à droite : place de stationnement devant la porte, dans le sens des voitures garées
const CURB = { S: [0, 1, PI], N: [0, -1, 0], E: [1, 0, PI / 2], W: [-1, 0, -PI / 2] };
/** Place de stationnement devant une boutique (là où apparaît une voiture achetée ou sortie du garage). */
function curbSpot(s, along = 0) {
  const [nx, ny, a] = CURB[s.side],
    d = HALF_ROAD - PARK,
    // depuis le bord du trottoir : la billetterie du Louvre est au fond d'une cour
    x = nx ? (nx > 0 ? s.b.x1 : s.b.x0) : s.dx,
    y = ny ? (ny > 0 ? s.b.y1 : s.b.y0) : s.dy;
  return { x: x + nx * d + ny * along, y: y + ny * d - nx * along, a };
}
const POLICE_DOOR = { x: blocks[RING + 1][RING + 3].x0 + 320, y: blocks[RING + 1][RING + 3].y1 - DOOR };
const ROUNDS = [
  [1, 1],
  [1, 4],
  [4, 2],
  [3, 4],
  [2, 0],
  [5, 2],
  [7, 4],
  [4, 7],
  [6, 7],
  [2, 7],
].map(([i, j]) => [i + RING, j + RING]);
// radars : seulement sur le périph (la ville en avait 13, on se faisait flasher sans arrêt). Un par sens de
// l'anneau, au milieu des côtés nord (intérieur) et sud (extérieur) : les deux se prennent en roulant vers
// l'est (dir). Tous sur un côté horizontal (ax), ce que supposent radarAhead et le flash (update.js).
const RADARS = [AXIS.y0, AXIS.y1].map((y) => ({
  ax: 'h',
  dir: 1,
  x: (AXIS.x0 + AXIS.x1) / 2 + SEG / 2,
  y: y + LANES[1],
  off: WALL1 + 12 - LANES[1], // poteau derrière la glissière, à droite des voies contrôlées
  half: ROAD - LANES[1],
  lim: PERIPH_LIMIT,
  cd: 0,
}));
// l'avertisseur prévient à 300 m ; le panneau « Contrôle radar » est planté à 200 m
const RADAR_WARN = 300 * UNITS_PER_METER,
  RADAR_SIGN = 200 * UNITS_PER_METER;

/** Radar devant un véhicule en (x, y) cap a, dans son sens et à moins de 300 m : { r, d } (d en unités), sinon null. */
function radarAhead(x, y, a) {
  for (const r of RADARS) {
    if (Math.cos(a) * r.dir < 0.5 || Math.abs(y - r.y) >= r.half) continue;
    const d = (r.x - x) * r.dir;
    if (d > -30 && d < RADAR_WARN) return { r, d: Math.max(0, d) };
  }
  return null;
}

export { POLICE_DOOR, RADARS, RADAR_SIGN, RADAR_WARN, ROUNDS, SHOPS, SHOPSTYLE, curbSpot, radarAhead };
