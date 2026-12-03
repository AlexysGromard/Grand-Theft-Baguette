// Constantes de la carte : grille, types de blocs, noms de quartiers, plans des cités.
import { PI } from '../core/utils.js';

/* ================= MONDE ================= */
const CELL = 128,
  SEG = 768,
  NB = 5,
  WORLD = SEG * NB + CELL,
  LANE = 32,
  KMH = 18;
const RC = (k) => k * SEG + 64;
const DX = [1, 0, -1, 0],
  DY = [0, 1, 0, -1],
  ANG = [0, PI / 2, PI, -PI / 2];
const BT = [
  ['haus', 'parc', 'haus', 'haus', 'haus'],
  ['haus', 'haus', 'haus', 'police', 'haus'],
  ['hopital', 'haus', 'place', 'haus', 'haus'],
  ['haus', 'garage', 'haus', 'cite', 'cite'],
  ['haus', 'haus', 'haus', 'cite', 'cite'],
];
const ZN = [
  ['Saint-Germain', 'Champ-de-Mars', 'Les Batignolles', 'Belleville', 'Pigalle'],
  ['Le Marais', 'Opéra', 'Bastille', 'Commissariat central', 'Ménilmontant'],
  ['Hôpital Sainte-Baguette', 'Les Halles', 'Place de la République', 'Oberkampf', 'Canal Saint-Martin'],
  ['Montparnasse', 'Garage du Rond-Point', 'Gare du Nord', 'Cité des Tilleuls', 'Cité des Tilleuls'],
  ['Quartier Latin', 'Bercy', 'Gare de Lyon', 'Cité des Tilleuls', 'Cité des Tilleuls'],
];
const CITE = {
  '3,3': (a, b, c, d) => ({
    bars: [
      [a + 40, b + 40, c - 40, b + 120],
      [a + 40, b + 200, a + 120, d - 40],
      [a + 220, b + 220, a + 340, b + 340],
    ],
    stade: [c - 260, d - 210, c - 40, d - 50],
    grass: [[a + 160, d - 160, a + 320, d - 40]],
  }),
  '4,3': (a, b, c, d) => ({
    bars: [
      [a + 180, b + 40, c - 40, b + 120],
      [c - 120, b + 180, c - 40, d - 40],
      [a + 200, d - 180, a + 320, d - 60],
    ],
    grass: [[a + 180, b + 170, c - 160, b + 330]],
    shop: [a, (b + d) / 2 - 60, a + 110, (b + d) / 2 + 60],
  }),
  '3,4': (a, b, c, d) => ({
    bars: [
      [a + 40, b + 60, a + 130, d - 60],
      [a + 200, b + 60, c - 40, b + 140],
      [a + 200, d - 140, c - 40, d - 60],
    ],
    stade: [a + 240, b + 210, c - 80, d - 210],
  }),
  '4,4': (a, b, c, d) => ({
    bars: [
      [a + 60, b + 60, a + 180, b + 180],
      [c - 180, b + 60, c - 60, b + 180],
      [a + 60, d - 180, a + 180, d - 60],
      [c - 180, d - 180, c - 60, d - 60],
    ],
    basket: [a + 240, b + 250, c - 240, d - 250],
    grass: [[a + 230, b + 60, c - 230, b + 200]],
  }),
};

export { ANG, BT, CELL, CITE, DX, DY, KMH, LANE, NB, RC, SEG, WORLD, ZN };
