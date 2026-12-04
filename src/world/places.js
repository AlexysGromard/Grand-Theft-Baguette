// Boutiques, commissariat, ronds-points et radars.
import { PI } from '../core/utils.js';
import { blocks } from './city.js';
import { HALF_ROAD, PARK, RC, SEG, SIDEWALK } from './layout.js';

/* boutiques */
// porte des boutiques : sur le trottoir, 10 devant la façade
const DOOR = SIDEWALK - 10;

const SHOPS = [
  { kind: 'boulangerie', name: 'Boulangerie « Au Bon Pain »', bx: 1, by: 1, side: 'S', off: 0.3 },
  { kind: 'boulangerie', name: 'Boulangerie « La Baguette Dorée »', bx: 3, by: 2, side: 'W', off: 0.6 },
  { kind: 'boulangerie', name: 'Boulangerie « Chez Josiane »', bx: 0, by: 4, side: 'N', off: 0.6 },
  { kind: 'tabac', name: 'Tabac-Presse « Le Narval »', bx: 2, by: 1, side: 'S', off: 0.62 },
  { kind: 'armurerie', name: 'Armurerie de la Cité', bx: 4, by: 3, side: 'W', off: 0.5 },
  { kind: 'garage', name: 'Garage du Rond-Point', bx: 1, by: 3, side: 'E', off: 0.5 },
  { kind: 'grec', name: 'Le Grec « Sandwich-Frites »', bx: 2, by: 3, side: 'S', off: 0.4 },
  { kind: 'hopital', name: 'Hôpital Sainte-Baguette', bx: 0, by: 2, side: 'E', off: 0.5 },
  { kind: 'concession', name: "Concession « Prestige de l'Étoile »", bx: 5, by: 2, side: 'S', off: 0.5 },
  { kind: 'casino', name: 'Casino « Le Grand Baccara »', bx: 6, by: 2, side: 'S', off: 0.5 },
  // pas une boutique : une table en carton sur le trottoir, tenue par le bonneteur (game/update.js)
  { kind: 'bonneteau', name: 'Bonneteau de Barbès', bx: 7, by: 3, side: 'N', off: 0.4 },
  { kind: 'cafe', name: 'Café « Le Zinc »', bx: 1, by: 1, side: 'N', off: 0.5 },
  { kind: 'pharmacie', name: 'Pharmacie de la Gare', bx: 2, by: 4, side: 'N', off: 0.5 },
  { kind: 'autoecole', name: 'Auto-école « Permis Express »', bx: 3, by: 0, side: 'S', off: 0.5 },
  { kind: 'fripes', name: 'Fripes « Chez Lulu »', bx: 5, by: 4, side: 'W', off: 0.5 },
  { kind: 'immo', name: 'Agence « Century 22 »', bx: 5, by: 1, side: 'S', off: 0.5 },
  { kind: 'musee', name: 'Musée du Louvre-Baguette', bx: 0, by: 1, side: 'E', off: 0.5 },
  { kind: 'interim', name: 'Agence « Pôle Boulot »', bx: 3, by: 5, side: 'N', off: 0.5 },
  { kind: 'fromagerie', name: 'Fromagerie « Ça Sent Fort »', bx: 4, by: 1, side: 'S', off: 0.5 },
  { kind: 'prefecture', name: 'Préfecture de Police (guichet 12)', bx: 4, by: 2, side: 'W', off: 0.5 },
  { kind: 'caviste', name: "Caviste « Le Pinard d'Or »", bx: 6, by: 1, side: 'S', off: 0.5 },
  { kind: 'velib', name: "Station Vélib' Batignolles", bx: 2, by: 0, side: 'S', off: 0.5 },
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
  fromagerie: { c: '#e3c16f', c2: '#3b2a1a', t: 'FROMAGERIE', ic: '🧀' },
  prefecture: { c: '#1d3f8f', c2: '#fff', t: 'PRÉFECTURE', ic: '🏛️' },
  caviste: { c: '#6b1d2a', c2: '#e9d3a0', t: 'CAVISTE', ic: '🍷' },
  velib: { c: '#3b7dd8', c2: '#fff', t: "VÉLIB'", ic: '🚲' },
};
// sens de circulation à droite : place de stationnement devant la porte, dans le sens des voitures garées
const CURB = { S: [0, 1, PI], N: [0, -1, 0], E: [1, 0, PI / 2], W: [-1, 0, -PI / 2] };
/** Place de stationnement devant une boutique (là où apparaît une voiture achetée ou sortie du garage). */
function curbSpot(s, along = 0) {
  const [nx, ny, a] = CURB[s.side],
    d = DOOR + HALF_ROAD - PARK;
  return { x: s.dx + nx * d + ny * along, y: s.dy + ny * d - nx * along, a };
}
const POLICE_DOOR = { x: blocks[1][3].x0 + 320, y: blocks[1][3].y1 - DOOR };
const ROUNDS = [
  [1, 1],
  [1, 4],
  [4, 2],
  [3, 4],
  [2, 0],
  [5, 2],
  [7, 4],
  [4, 6],
  [6, 6],
  [2, 6],
];
const RADARS = [
  { ax: 'h', k: 1, seg: 0, lim: 50 },
  { ax: 'h', k: 4, seg: 2, lim: 50 },
  { ax: 'v', k: 1, seg: 3, lim: 50 },
  { ax: 'v', k: 4, seg: 1, lim: 50 },
  { ax: 'h', k: 3, seg: 3, lim: 30 },
  { ax: 'h', k: 0, seg: 2, lim: 70 },
  { ax: 'v', k: 0, seg: 1, lim: 70 },
  { ax: 'v', k: 2, seg: 0, lim: 50 },
  { ax: 'h', k: 5, seg: 5, lim: 50 },
  { ax: 'v', k: 6, seg: 6, lim: 70 },
  { ax: 'h', k: 7, seg: 1, lim: 90 },
].map((r) => {
  const al = RC(r.seg) + SEG / 2; // au milieu du tronçon
  return Object.assign(r, { x: r.ax === 'h' ? al : RC(r.k), y: r.ax === 'h' ? RC(r.k) : al, cd: 0 });
});

export { POLICE_DOOR, RADARS, ROUNDS, SHOPS, SHOPSTYLE, curbSpot };
