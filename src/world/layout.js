// Constantes de la carte : grille, types de blocs, noms de quartiers, plans des cités.
import { PI } from '../core/utils.js';

/* ================= MONDE ================= */
// Échelle : 1 m ~ 14 unités (un personnage mesure 24 unités ~ 1,75 m).
const UNITS_PER_METER = 14;
const CELL = 160, // largeur d'une rue (~11,5 m : deux voies + stationnement des deux côtés)
  HALF_ROAD = CELL / 2,
  SEG = 768, // une rue + un pâté de maisons
  NB = 14, // cases par côté : 8 pour Paris, puis le périph, la banlieue et la grande banlieue de chaque côté
  RING = 3, // anneaux autour de Paris (périph, banlieue, grande banlieue)
  ORIGIN = RING * SEG, // coin nord-ouest de Paris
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
// La grille : la grande banlieue (anneau extérieur), la banlieue, le périphérique, puis Paris en 8 x 8.
// Dans Paris : rive droite au nord, la Seine (voir seine.js), rive gauche au sud.
const PARIS_BT = [
  ['haus', 'jardin', 'haus', 'haus', 'haus', 'haus', 'haus', 'jardin'],
  ['haus', 'haus', 'haus', 'police', 'haus', 'haus', 'jardin', 'haus'],
  ['hopital', 'haus', 'place', 'haus', 'haus', 'place', 'haus', 'haus'],
  ['haus', 'garage', 'haus', 'haus', 'haus', 'haus', 'place', 'haus'],
  ['haus', 'haus', 'trocadero', 'haus', 'haus', 'notredame', 'haus', 'haus'],
  ['seine', 'seine', 'seine', 'seine', 'seine', 'seine', 'seine', 'seine'],
  ['haus', 'haus', 'parc', 'haus', 'jardin', 'haus', 'haus', 'haus'],
  ['haus', 'haus', 'haus', 'haus', 'haus', 'jardin', 'haus', 'haus'],
];
const PARIS_ZN = [
  [
    'Saint-Germain',
    'Parc Monceau',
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
    'Arts et Métiers',
    'Le Temple',
    'Les Gobelins',
    "Place d'Italie",
    'Tolbiac',
  ],
  ['Quartier Latin', 'Bercy', 'Trocadéro', 'Passy', 'La Muette', 'Notre-Dame', 'Austerlitz', 'Bibliothèque'],
  Array(8).fill('La Seine'),
  [
    'Grenelle',
    'Javel',
    'Champ-de-Mars',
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
// Banlieue, dans le sens des aiguilles d'une montre depuis le coin nord-ouest : [type, commune, plan de cité]
const BANLIEUE = [
  ['haus', 'Levallois-Perret'],
  ['pavillons', 'Clichy'],
  ['cite', 'Saint-Ouen', 2],
  ['entrepot', 'Les Docks de Saint-Ouen'],
  ['cite', 'Saint-Denis', 1],
  ['cite', 'Saint-Denis', 3],
  ['cite', 'Aubervilliers', 0],
  ['entrepot', 'Aubervilliers'],
  ['jardin', 'Parc de La Courneuve'],
  ['cite', 'La Courneuve', 4],
  ['mall', 'Pantin'],
  ['pavillons', 'Les Lilas'],
  ['cite', 'Bagnolet', 5],
  ['pavillons', 'Bagnolet'],
  ['cite', 'Montreuil', 0],
  ['pavillons', 'Montreuil'],
  ['haus', 'Saint-Mandé'],
  ['jardin', 'Bois de Vincennes'],
  ['seine', 'La Seine'],
  ['mall', 'Charenton'],
  ['cite', 'Ivry-sur-Seine', 1],
  ['cite', 'Vitry-sur-Seine', 2],
  ['entrepot', 'Vitry-sur-Seine'],
  ['cite', 'Le Kremlin-Bicêtre', 4],
  ['pavillons', 'Gentilly'],
  ['cite', 'Arcueil', 0],
  ['haus', 'Montrouge'],
  ['pavillons', 'Malakoff'],
  ['cite', 'Vanves', 5],
  ['haus', 'Issy-les-Moulineaux'],
  ['haus', 'Issy-les-Moulineaux'],
  ['haus', 'Boulogne-Billancourt'],
  ['jardin', 'Parc de Saint-Cloud'],
  ['haus', 'Boulogne-Billancourt'],
  ['haus', 'Boulogne-Billancourt'],
  ['haus', 'Boulogne-Billancourt'],
  ['haus', 'Auteuil'],
  ['seine', 'La Seine'],
  ['jardin', 'Bois de Boulogne'],
  ['jardin', 'Bois de Boulogne'],
  ['haus', 'Neuilly-sur-Seine'],
  ['haus', 'Neuilly-sur-Seine'],
  ['haus', 'Levallois-Perret'],
  ['haus', 'Levallois-Perret'],
];
// Grande banlieue (anneau extérieur), même sens : les quartiers d'avant la v0.4 (Bois de Boulogne, quartier chic
// de l'ouest, faubourgs populaires, zone industrielle), déplacés autour de la banlieue
const GRANDE_BANLIEUE = [
  // nord, d'ouest en est
  ['haus', 'Neuilly'],
  ['haus', 'Porte de Clignancourt'],
  ['place', 'Marché aux Puces'],
  ['usine', 'Saint-Ouen'],
  ['usine', 'Docks de Saint-Ouen'],
  ['usine', 'Gennevilliers'],
  ['usine', 'Port de Gennevilliers'],
  ['usine', 'La Plaine'],
  ['usine', 'Aubervilliers'],
  ['haus', 'La Courneuve'],
  ['usine', 'Le Bourget'],
  ['usine', 'Roissy Fret'],
  ['usine', 'Bobigny'],
  ['usine', 'Pantin'],
  // est, du nord au sud
  ['haus', 'Porte de la Chapelle'],
  ['haus', 'La Chapelle'],
  ['haus', 'Marx-Dormoy'],
  ['haus', "Goutte-d'Or"],
  ['haus', 'Barbès'],
  ['haus', 'Château-Rouge'],
  ['haus', 'Stalingrad'],
  ['seine', 'La Seine'],
  ['usine', 'Port de Bercy'],
  ['usine', "Entrepôts d'Ivry"],
  ['haus', 'Crimée'],
  ['haus', 'Jaurès'],
  ['usine', 'ZI des Ardoines'],
  // sud, d'est en ouest
  ['usine', 'Vitry-sur-Seine'],
  ['usine', 'Orly Fret'],
  ['usine', 'Rungis'],
  ['pavillons', 'Choisy-le-Roi'],
  ['pavillons', 'Thiais'],
  ['pavillons', 'Villejuif'],
  ['pavillons', 'Cachan'],
  ['pavillons', 'Bagneux'],
  ['pavillons', 'Châtillon'],
  ['pavillons', 'Clamart'],
  ['pavillons', 'Meudon'],
  ['bois', 'Forêt de Meudon'],
  ['bois', 'Forêt de Meudon'],
  // ouest, du sud au nord
  ['pavillons', 'Sèvres'],
  ['haus', 'Trocadéro'],
  ['haus', 'Auteuil'],
  ['haus', 'Passy'],
  ['seine', 'La Seine'],
  ['bois', 'Bois de Boulogne'],
  ['bois', 'Bois de Boulogne'],
  ['bois', 'Bois de Boulogne'],
  ['bois', 'Bois de Boulogne'],
  ['haus', 'La Muette'],
  ['place', "Place de l'Étoile"],
  ['haus', 'Avenue Foch'],
];
/** Cases d'un anneau (distance r au bord), dans le sens des aiguilles d'une montre depuis le coin nord-ouest. */
function ringCells(r) {
  const lo = r,
    hi = NB - 1 - r,
    out = [];
  for (let x = lo; x <= hi; x++) out.push([x, lo]);
  for (let y = lo + 1; y <= hi; y++) out.push([hi, y]);
  for (let x = hi - 1; x >= lo; x--) out.push([x, hi]);
  for (let y = hi - 1; y > lo; y--) out.push([lo, y]);
  return out;
}
const BT = Array.from({ length: NB }, () => Array(NB).fill('periph')),
  ZN = Array.from({ length: NB }, () => Array(NB).fill('Boulevard périphérique')),
  CITE_AT = {};
for (let y = 0; y < 8; y++)
  for (let x = 0; x < 8; x++) {
    BT[y + RING][x + RING] = PARIS_BT[y][x];
    ZN[y + RING][x + RING] = PARIS_ZN[y][x];
  }
ringCells(1).forEach(([x, y], i) => {
  const [t, name, plan] = BANLIEUE[i];
  BT[y][x] = t;
  ZN[y][x] = name;
  if (t === 'cite') CITE_AT[x + ',' + y] = plan;
});
ringCells(0).forEach(([x, y], i) => {
  [BT[y][x], ZN[y][x]] = GRANDE_BANLIEUE[i];
});
// le périph enjambe la Seine : ses deux cases sur la rivière sont de l'eau (avec un pont, voir seine.js)
for (const x of [RING - 1, NB - RING]) {
  BT[RING + 5][x] = 'seine';
  ZN[RING + 5][x] = 'La Seine';
}
// quartiers chic (plus d'arbres, voitures de luxe garées) et populaires (faubourg et brique), choisis par nom
const district = (names) =>
  new Set(
    BT.flatMap((row, y) =>
      row.flatMap((t, x) => (t === 'haus' && names.includes(ZN[y][x]) ? [x + ',' + y] : [])),
    ),
  );
const CHIC = district([
  'Saint-Germain',
  'Opéra',
  'Les Halles',
  'Arts et Métiers',
  'Oberkampf',
  'Passy',
  'La Muette',
  'Sèvres-Babylone',
  'Neuilly-sur-Seine',
  'Saint-Mandé',
  'Neuilly',
  'Trocadéro',
  'Auteuil',
  'Avenue Foch',
]);
const POPU = district([
  'Belleville',
  'Pigalle',
  'Montmartre',
  'La Chapelle',
  'Ménilmontant',
  'Gambetta',
  'Canal Saint-Martin',
  "Place d'Italie",
  'Tolbiac',
  'Glacière',
  'Maison-Blanche',
  'Montrouge',
  'Issy-les-Moulineaux',
  'Porte de Clignancourt',
  'La Courneuve',
  'Porte de la Chapelle',
  'Marx-Dormoy',
  "Goutte-d'Or",
  'Barbès',
  'Château-Rouge',
  'Stalingrad',
  'Crimée',
  'Jaurès',
]);

// plans de cités (barres, tours, terrains), réutilisés dans plusieurs communes
const CITE = [
  (a, b, c, d) => ({
    bars: [
      [a + 40, b + 40, c - 40, b + 120],
      [a + 40, b + 200, a + 120, d - 40],
      [a + 200, b + 200, a + 300, b + 300],
    ],
    stade: [c - 260, d - 210, c - 40, d - 50],
    grass: [[a + 160, d - 160, a + 320, d - 40]],
  }),
  (a, b, c, d) => ({
    bars: [
      [a + 180, b + 40, c - 40, b + 120],
      [c - 120, b + 180, c - 40, d - 40],
      [a + 200, d - 180, a + 320, d - 60],
    ],
    grass: [[a + 180, b + 170, c - 160, b + 330]],
    shop: [a, (b + d) / 2 - 60, a + 110, (b + d) / 2 + 60],
  }),
  (a, b, c, d) => ({
    bars: [
      [a + 40, b + 60, a + 130, d - 60],
      [a + 200, b + 60, c - 40, b + 140],
      [a + 200, d - 140, c - 40, d - 60],
    ],
    stade: [a + 240, b + 210, c - 80, d - 210],
  }),
  (a, b, c, d) => ({
    bars: [
      [a + 60, b + 60, a + 180, b + 180],
      [c - 180, b + 60, c - 60, b + 180],
      [a + 60, d - 180, a + 180, d - 60],
      [c - 180, d - 180, c - 60, d - 60],
    ],
    basket: [a + 240, b + 250, c - 240, d - 250],
    grass: [[a + 230, b + 60, c - 230, b + 200]],
  }),
  // une longue barre au nord, deux tours au sud, un terrain de basket entre les deux
  (a, b, c, d) => ({
    bars: [
      [a + 40, b + 40, c - 40, b + 110],
      [a + 60, d - 170, a + 170, d - 60],
      [c - 170, d - 170, c - 60, d - 60],
    ],
    basket: [a + 220, b + 200, c - 220, b + 300],
    grass: [[a + 60, b + 150, a + 200, b + 300]],
  }),
  // une barre en L, une tour, un stade
  (a, b, c, d) => ({
    bars: [
      [a + 40, b + 40, a + 120, d - 40],
      [a + 120, d - 120, c - 40, d - 40],
      [c - 170, b + 60, c - 60, b + 170],
    ],
    stade: [a + 170, b + 210, c - 60, d - 170],
  }),
];

export {
  ANG,
  BT,
  CELL,
  CHIC,
  CITE,
  CITE_AT,
  DX,
  DY,
  HALF_ROAD,
  KMH,
  LANE,
  NB,
  NR,
  ORIGIN,
  PARK,
  POPU,
  RC,
  RING,
  SEG,
  SIDEWALK,
  UNITS_PER_METER,
  WORLD,
  ZN,
};
