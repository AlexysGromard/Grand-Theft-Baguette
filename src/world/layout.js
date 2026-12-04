// Constantes de la carte : grille, types de blocs, noms de quartiers, plans des cités.
import { PI } from '../core/utils.js';

/* ================= MONDE ================= */
// Échelle : 1 m ~ 14 unités (un personnage mesure 24 unités ~ 1,75 m).
const UNITS_PER_METER = 14;
const CELL = 160, // largeur d'une rue (~11,5 m : deux voies + stationnement des deux côtés)
  HALF_ROAD = CELL / 2,
  SEG = 768, // une rue + un pâté de maisons
  NB = 8, // pâtés par côté
  NR = NB + 1, // rues (et carrefours) par côté
  WORLD = SEG * NB + CELL,
  LANE = 26, // axe d'une voie de circulation, depuis le milieu de la rue
  PARK = 62, // axe des voitures garées, depuis le milieu de la rue
  SIDEWALK = 40, // largeur des trottoirs (~3 m)
  KMH = 18;
const RC = (k) => k * SEG + HALF_ROAD;
const DX = [1, 0, -1, 0],
  DY = [0, 1, 0, -1],
  ANG = [0, PI / 2, PI, -PI / 2];
// L'ancienne ville 5 x 5 occupe le coin nord-ouest ; ses blocs sont générés en premier (voir city.js).
// La rangée 5 accueillera la Seine.
const BT = [
  ['haus', 'parc', 'haus', 'haus', 'haus', 'haus', 'haus', 'jardin'],
  ['haus', 'haus', 'haus', 'police', 'haus', 'haus', 'jardin', 'haus'],
  ['hopital', 'haus', 'place', 'haus', 'haus', 'place', 'haus', 'haus'],
  ['haus', 'garage', 'haus', 'cite', 'cite', 'haus', 'place', 'haus'],
  ['haus', 'haus', 'haus', 'cite', 'cite', 'haus', 'haus', 'haus'],
  ['haus', 'haus', 'haus', 'haus', 'haus', 'haus', 'haus', 'haus'],
  ['haus', 'haus', 'jardin', 'haus', 'jardin', 'haus', 'haus', 'haus'],
  ['haus', 'haus', 'haus', 'haus', 'haus', 'jardin', 'haus', 'haus'],
];
const ZN = [
  [
    'Saint-Germain',
    'Champ-de-Mars',
    'Les Batignolles',
    'Belleville',
    'Pigalle',
    'Montmartre',
    'La Chapelle',
    'Parc de la Villette',
  ],
  [
    'Le Marais',
    'Opéra',
    'Bastille',
    'Commissariat central',
    'Ménilmontant',
    'Saint-Lazare',
    'Buttes-Chaumont',
    'Gambetta',
  ],
  [
    'Hôpital Sainte-Baguette',
    'Les Halles',
    'Place de la République',
    'Oberkampf',
    'Canal Saint-Martin',
    'Place de la Nation',
    'Bercy Village',
    'Vincennes',
  ],
  [
    'Montparnasse',
    'Garage du Rond-Point',
    'Gare du Nord',
    'Cité des Tilleuls',
    'Cité des Tilleuls',
    'Les Gobelins',
    "Place d'Italie",
    'Tolbiac',
  ],
  [
    'Quartier Latin',
    'Bercy',
    'Gare de Lyon',
    'Cité des Tilleuls',
    'Cité des Tilleuls',
    'Butte-aux-Cailles',
    'Austerlitz',
    'Bibliothèque',
  ],
  [
    'Quai Branly',
    "Quai d'Orsay",
    'Quai Voltaire',
    'Quai de Conti',
    'Quai des Grands-Augustins',
    'Quai de la Tournelle',
    'Quai Saint-Bernard',
    "Quai d'Austerlitz",
  ],
  [
    'Grenelle',
    'Javel',
    'Esplanade des Invalides',
    'Sèvres-Babylone',
    'Jardin du Luxembourg',
    'Port-Royal',
    'Denfert-Rochereau',
    'Alésia',
  ],
  [
    'Beaugrenelle',
    'Convention',
    'Vaugirard',
    'Plaisance',
    'Pernety',
    'Parc Montsouris',
    'Glacière',
    'Maison-Blanche',
  ],
];
const CITE = {
  '3,3': (a, b, c, d) => ({
    bars: [
      [a + 40, b + 40, c - 40, b + 120],
      [a + 40, b + 200, a + 120, d - 40],
      [a + 200, b + 200, a + 300, b + 300],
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

export {
  ANG,
  BT,
  CELL,
  CITE,
  DX,
  DY,
  HALF_ROAD,
  KMH,
  LANE,
  NB,
  NR,
  PARK,
  RC,
  SEG,
  SIDEWALK,
  UNITS_PER_METER,
  WORLD,
  ZN,
};
