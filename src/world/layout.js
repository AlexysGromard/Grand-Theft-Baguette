// Constantes de la carte : grille, types de blocs, noms de quartiers, plans des cités.
import { PI } from '../core/utils.js';

/* ================= MONDE ================= */
// Échelle : 1 m ~ 14 unités (un personnage mesure 24 unités ~ 1,75 m).
const UNITS_PER_METER = 14;
const CELL = 160, // largeur d'une rue (~11,5 m : deux voies + stationnement des deux côtés)
  HALF_ROAD = CELL / 2,
  SEG = 768, // une rue + un pâté de maisons
  NB = 8,
  WORLD = SEG * NB + CELL,
  LANE = 26, // axe d'une voie de circulation, depuis le milieu de la rue
  PARK = 62, // axe des voitures garées, depuis le milieu de la rue
  SIDEWALK = 40, // largeur des trottoirs (~3 m)
  KMH = 18;
const RC = (k) => k * SEG + HALF_ROAD;
const DX = [1, 0, -1, 0],
  DY = [0, 1, 0, -1],
  ANG = [0, PI / 2, PI, -PI / 2];
// Le Paris d'origine (5 x 5) reste au nord-ouest ; à l'est le chic et le Bois, au sud le populaire
// et la zone industrielle.
const BT = [
  ['haus', 'parc', 'haus', 'haus', 'haus', 'bois', 'bois', 'bois'],
  ['haus', 'haus', 'haus', 'police', 'haus', 'haus', 'haus', 'bois'],
  ['hopital', 'haus', 'place', 'haus', 'haus', 'haus', 'haus', 'haus'],
  ['haus', 'garage', 'haus', 'cite', 'cite', 'haus', 'place', 'haus'],
  ['haus', 'haus', 'haus', 'cite', 'cite', 'haus', 'haus', 'haus'],
  ['usine', 'usine', 'haus', 'haus', 'haus', 'haus', 'usine', 'usine'],
  ['usine', 'usine', 'usine', 'haus', 'place', 'haus', 'usine', 'usine'],
  ['usine', 'usine', 'usine', 'usine', 'haus', 'usine', 'usine', 'usine'],
];
const ZN = [
  [
    'Saint-Germain',
    'Champ-de-Mars',
    'Les Batignolles',
    'Belleville',
    'Pigalle',
    'Bois de Boulogne',
    'Bois de Boulogne',
    'Bois de Boulogne',
  ],
  [
    'Le Marais',
    'Opéra',
    'Bastille',
    'Commissariat central',
    'Ménilmontant',
    'Passy',
    'Auteuil',
    'Bois de Boulogne',
  ],
  [
    'Hôpital Sainte-Baguette',
    'Les Halles',
    'Place de la République',
    'Oberkampf',
    'Canal Saint-Martin',
    'Trocadéro',
    'Avenue Foch',
    'Neuilly',
  ],
  [
    'Montparnasse',
    'Garage du Rond-Point',
    'Gare du Nord',
    'Cité des Tilleuls',
    'Cité des Tilleuls',
    'La Muette',
    "Place de l'Étoile",
    'Barbès',
  ],
  [
    'Quartier Latin',
    'Bercy',
    'Gare de Lyon',
    'Cité des Tilleuls',
    'Cité des Tilleuls',
    'Château-Rouge',
    'La Chapelle',
    "Goutte-d'Or",
  ],
  [
    "Entrepôts d'Ivry",
    'Port de Bercy',
    'Stalingrad',
    'Jaurès',
    'Marx-Dormoy',
    'Porte de la Chapelle',
    'Aubervilliers',
    'La Plaine',
  ],
  [
    'ZI des Ardoines',
    'Rungis',
    'Docks de Saint-Ouen',
    'Crimée',
    'Marché aux Puces',
    'Porte de Clignancourt',
    'Gennevilliers',
    'Port de Gennevilliers',
  ],
  [
    'Vitry-sur-Seine',
    'Orly Fret',
    'Bobigny',
    'Pantin',
    'Saint-Ouen',
    'La Courneuve',
    'Le Bourget',
    'Roissy Fret',
  ],
];
// quartier chic : plus d'arbres, voitures de luxe garées dans la rue
const CHIC = new Set(['5,1', '6,1', '5,2', '6,2', '7,2', '5,3', '6,3']);
// quartier populaire : immeubles de faubourg et de brique plutôt qu'haussmanniens
const POPU = new Set(['7,3', '5,4', '6,4', '7,4', '2,5', '3,5', '4,5', '5,5', '3,6', '5,6', '4,7']);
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
  CHIC,
  CITE,
  DX,
  DY,
  HALF_ROAD,
  KMH,
  LANE,
  NB,
  PARK,
  POPU,
  RC,
  SEG,
  SIDEWALK,
  UNITS_PER_METER,
  WORLD,
  ZN,
};
