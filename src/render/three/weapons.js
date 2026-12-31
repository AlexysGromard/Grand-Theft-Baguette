// Armes tenues en main : formes et gestes (pur : ni DOM ni three.js). Dessinées par people3d.js.
import { PI, clamp } from '../../core/utils.js';

const WOOD = '#6b4423',
  WALNUT = '#7d4f2a',
  STEEL = '#2b2e33',
  BLACK = '#17181a',
  GREY = '#8d9299',
  BRASS = '#c9a227',
  OLIVE = '#3d4a2c',
  CRUST = '#d39b4a',
  SCORE = '#f0cf94';

// Pièces [réserve, couleur, x, y, z, sx, sy, sz, rx, rz, geste] autour de la main, x vers l'avant.
// geste [début, fin, recul] : la pièce recule puis revient entre ces deux images après le tir.
const box = (col, x, y, sx, sy, sz, rz = 0, z = 0, move) => ['box', col, x, y, z, sx, sy, sz, 0, rz, move];
const tube = (col, x, y, len, r, z = 0, move) => ['cyl', col, x, y, z, r, len, r, 0, PI / 2, move];
const bipod = (x, y) => [-1, 1].map((s) => ['box', STEEL, x, y - 2, s * 1.2, 0.4, 4.4, 0.4, s * -0.4, 0]);

/**
 * hold : façon de tenir (voir HOLDS) ; tip : bout du canon [x, y] ; kick : recul, et rise : relevé du canon ;
 * size : échelle de l'arme en main ;
 * fore : place de la main gauche sur l'arme ; gone : images pendant lesquelles la main est vide après le lancer.
 */
const GUNS = {
  fists: { hold: 'fists', parts: [] },
  // batte des gros bras des missions
  bat: {
    hold: 'club',
    size: 0.56,
    parts: [
      tube('#b98850', 4, 0.4, 10, 0.7),
      tube('#c89a63', 13, 0.4, 9, 1.15),
      ['sphere', '#c89a63', 17.5, 0.4, 0, 1.15, 1.15, 1.15],
      tube('#3a2a20', -0.5, 0.4, 3, 0.8),
    ],
  },
  baguette: {
    hold: 'club',
    size: 0.56,
    parts: [
      tube(CRUST, 7, 0.4, 17, 1.15),
      ['sphere', CRUST, 15.5, 0.4, 0, 1.8, 1.1, 1.1],
      ['sphere', CRUST, -1.5, 0.4, 0, 1.8, 1.1, 1.1],
      ...[2, 5.5, 9, 12.5].map((x) => ['box', SCORE, x, 1.45, 0, 2.6, 0.3, 0.6, 0, 0]), // grignes
    ],
  },
  opinel: {
    hold: 'knife',
    size: 0.55,
    parts: [
      tube('#b98850', 0.4, 0.2, 4.6, 0.65),
      ['sphere', '#b98850', -2, 0.1, 0, 0.9, 0.75, 0.75],
      tube(BRASS, 2.8, 0.2, 0.8, 0.75), // virole
      box('#e4e7ea', 5, 0.35, 4, 1, 0.22),
      box('#e4e7ea', 7.2, 0.15, 1.3, 0.7, 0.2, -0.45), // pointe
    ],
  },
  pistol: {
    hold: 'pistol',
    size: 0.55,
    tip: [6.6, 2.1],
    kick: 1.2,
    rise: 0.3,
    parts: [
      box(BLACK, -0.3, -0.2, 1.7, 3.6, 1.2, -0.2), // crosse
      box(STEEL, 2.4, 1.2, 6.6, 0.8, 1.2),
      box(GREY, 2.4, 2.1, 7, 1.2, 1.3, 0, 0, [0, 6, -2]), // glissière
      tube(BLACK, 6, 2.1, 1, 0.35),
      box(BLACK, 1.7, 0.2, 1.9, 0.3, 0.5), // pontet
      box(BLACK, 5.4, 2.85, 0.4, 0.4, 0.3),
    ],
  },
  shotgun: {
    hold: 'long',
    size: 0.56,
    tip: [17, 2.3],
    kick: 1.6,
    rise: 0.28,
    fore: 4.6,
    parts: [
      box(WALNUT, -4.5, 0.4, 6.4, 2.4, 1.3, 0.16), // crosse
      box(BLACK, -7.8, -0.1, 0.5, 2.8, 1.4, 0.16),
      box(STEEL, 1.6, 1.7, 6.4, 2.2, 1.5),
      tube(STEEL, 10.6, 2.3, 12.4, 0.55), // canon
      tube(GREY, 9.6, 1.1, 10, 0.5), // magasin tubulaire
      tube(WOOD, 6.8, 1.1, 4.6, 0.95, 0, [17, 34, -2.4]), // pompe
      box(BRASS, 16.4, 3, 0.4, 0.4, 0.4),
    ],
  },
  frf2: {
    hold: 'long',
    size: 0.56,
    tip: [23, 2.1],
    kick: 1.8,
    rise: 0.2,
    fore: 4.6,
    parts: [
      box(OLIVE, -4.6, 0.6, 7, 2.4, 1.4, 0.1), // crosse
      box(BLACK, -4.2, 2.2, 3.6, 0.8, 1.2), // appui-joue
      box(OLIVE, 5.6, 1.1, 12, 1.5, 1.5),
      tube(BLACK, 15.6, 2.1, 12, 0.65), // canon sous manchon
      tube(STEEL, 22, 2.1, 2, 0.8), // cache-flamme
      tube(BLACK, 2.6, 4.4, 7.4, 0.75), // lunette
      tube(BLACK, 6.4, 4.4, 1.6, 1.1),
      tube('#6fa8c9', 7.3, 4.4, 0.2, 0.9),
      box(BLACK, 2.6, 3.4, 0.8, 1.4, 0.8),
      ['cyl', GREY, 0.6, 2.1, 1.5, 0.3, 2, 0.3, PI / 2, 0, [28, 58, -3]], // levier de culasse
      box(BLACK, 3, -0.2, 2.4, 1.6, 1),
      ...bipod(13, 1.4),
    ],
  },
  famas: {
    hold: 'long',
    size: 0.56,
    tip: [11.6, 1.9],
    kick: 1.3,
    rise: 0.07,
    fore: 3.4,
    parts: [
      box(OLIVE, -3.6, 1.6, 8.6, 3, 1.7), // crosse, mécanisme dedans
      box(BLACK, -8, 1.4, 0.5, 3.4, 1.8),
      box(OLIVE, 3.6, 1.6, 6.4, 2, 1.6),
      box(BLACK, -0.2, -0.6, 1.4, 2.8, 1.1, -0.25), // poignée
      box(BLACK, -4.4, -1.2, 2, 3.4, 1, 0.1), // chargeur derrière la poignée
      // le clairon : longue poignée de transport sur deux montants
      box(BLACK, 0.4, 4.6, 9.4, 0.6, 0.8),
      box(BLACK, -4.6, 3.7, 0.9, 2.2, 0.8, -0.35),
      box(BLACK, 5.2, 3.4, 0.9, 2.8, 0.8, 0.35),
      tube(STEEL, 9, 1.9, 5, 0.45),
      tube(BLACK, 11, 1.9, 1.4, 0.65),
    ],
  },
  aa52: {
    hold: 'long',
    size: 0.56,
    tip: [20.5, 2],
    kick: 1.1,
    rise: 0.05,
    fore: 4.6,
    parts: [
      box(BLACK, -5.6, 1.6, 5, 0.8, 1), // crosse métallique
      box(BLACK, -8.2, 1, 0.8, 3.2, 1.4),
      box(STEEL, 2, 1.7, 10.4, 2.7, 2),
      box(GREY, 2.4, 3.3, 5, 0.6, 2.1), // couvercle d'alimentation
      box(BLACK, -0.2, -0.6, 1.5, 3, 1.2, -0.25),
      tube(STEEL, 13.4, 2, 13, 0.65),
      tube(BLACK, 19.4, 2, 2.4, 1), // cache-flamme conique
      box(BLACK, 8.4, 3.6, 4, 0.5, 0.6), // poignée de transport
      box(OLIVE, 3, -1, 3.6, 3.6, 2.2, 0, 2.2), // boîte à bande
      ...[0, 1, 2].map((i) => ['box', BRASS, 3, 1 + i * 0.7, 1.4 + i * 0.35, 2.8, 0.4, 0.5, 0, 0]),
      ...bipod(15, 1.4),
    ],
  },
  // fusil d'assaut du RAID : pas une arme du joueur
  hk416: {
    hold: 'long',
    size: 0.56,
    tip: [14, 1.9],
    parts: [
      tube(BLACK, -3.2, 1.8, 4, 0.55), // tube de crosse
      box(BLACK, -5.6, 1.1, 3.6, 1.9, 1.1, 0.08),
      box(BLACK, -7.5, 0.7, 0.5, 3, 1.2),
      box(BLACK, 1.6, 1.6, 6.4, 1.9, 1.3),
      box(STEEL, 7.6, 1.8, 6, 1.5, 1.4), // garde-main
      box(BLACK, 5.4, 2.75, 10, 0.3, 0.7), // rail
      box(BLACK, 9.8, 3.3, 0.4, 1, 0.4), // guidon
      box(BLACK, -0.2, -0.6, 1.4, 2.8, 1.1, -0.25),
      box(BLACK, 3, -1, 1.7, 3.6, 0.9, 0.15),
      tube(STEEL, 12, 1.9, 4, 0.35),
      tube(BLACK, 13.8, 1.9, 1.2, 0.5), // cache-flamme
      tube(BLACK, 2, 3.7, 2.6, 0.7), // viseur point rouge
    ],
  },
  petanque: {
    hold: 'bowl',
    size: 0.42,
    gone: 24,
    parts: [
      ['sphere', '#b9bec6', 1.2, 0, 0, 2, 2, 2],
      ['cyl', GREY, 1.2, 0, 0, 2.04, 0.25, 2.04, 0, 0.4], // stries
    ],
  },
  grenade: {
    hold: 'throw',
    size: 0.42,
    gone: 40,
    parts: [
      ['sphere', OLIVE, 1, 0.2, 0, 1.5, 1.9, 1.5],
      ['cyl', '#2f3a20', 1, 0.2, 0, 1.56, 0.3, 1.56, 0, 0],
      ['cyl', GREY, 1, 2.2, 0, 0.6, 1, 0.6, 0, 0], // bouchon allumeur
      box(GREY, 2.1, 1.4, 0.3, 2.8, 0.7, 0.35), // cuiller
      ['cyl', BRASS, 0.2, 2.6, 0.9, 0.6, 0.15, 0.6, PI / 2, 0], // goupille
    ],
  },
  lrac: {
    hold: 'shoulder',
    size: 0.5,
    tip: [15, 3.4],
    kick: 2,
    rise: 0.12,
    parts: [
      tube('#4a5a3a', 1, 3.4, 26, 1.9),
      tube('#39472c', 13.4, 3.4, 3, 2.3), // bouche
      tube(BLACK, 15, 3.4, 0.2, 1.8),
      tube('#39472c', -11.6, 3.4, 2.6, 2.4), // tuyère
      box(BLACK, 0, 0, 1.4, 3.6, 1.2, -0.2),
      box(BLACK, 5.6, 0.4, 1.2, 3, 1.2),
      box(BLACK, 3, 4.4, 3.4, 1.8, 1, 0, -2.4), // viseur
      tube(BRASS, 8.6, 3.4, 0.7, 1.96),
    ],
  },
  mortier: {
    hold: 'mortar',
    size: 0.56,
    tip: [10, 1.6],
    kick: 3.6,
    rise: 0.12,
    fore: 5,
    parts: [
      tube('#1d3f8f', 0.4, 1.6, 6, 2.1),
      tube('#f2f2f2', 5, 1.6, 3.2, 2.1),
      tube('#c8102e', 8.2, 1.6, 3.2, 2.1),
      tube(BLACK, 9.9, 1.6, 0.2, 1.7),
      tube(BRASS, -2.6, 1.6, 0.7, 2.3),
      tube(BRASS, 9.6, 1.6, 0.5, 2.3),
      box(WOOD, 0, -0.8, 1.3, 2.6, 1.1),
    ],
  },
  artifice: {
    hold: 'sky',
    size: 0.56,
    gone: 26,
    parts: [
      tube('#d8bf8a', -2, 0, 13, 0.25), // baguette de la fusée
      tube('#1d3f8f', 5.4, 0.7, 2.2, 1.2),
      tube('#f2f2f2', 7.6, 0.7, 2.2, 1.2),
      tube('#c8102e', 9.8, 0.7, 2.2, 1.2),
      tube('#ffd23f', 11.5, 0.7, 1.2, 0.95), // ogive en deux étages
      tube('#ffd23f', 12.5, 0.7, 1, 0.5),
      box('#ff8a2a', 4, 0.5, 1.2, 0.25, 0.25, 0.4), // mèche
    ],
  },
};

// Nourriture et boissons du sac, tenues en main et portées à la bouche (systems/inventory.js, FOOD.prop).
// Cylindres droits : [couleur, x, y, z, rayon, hauteur] ; boules : rayon par axe.
const cyl = (col, x, y, r, h, z = 0) => ['cyl', col, x, y, z, r, h, r, 0, 0];
const ball = (col, x, y, z, rx, ry = rx, rz = rx) => ['sphere', col, x, y, z, rx, ry, rz];
const slab = (col, x, y, sx, sy, sz, z = 0, tilt = 0) => box(col, x, y, sx, sy, sz, tilt, z);
const PAPER = '#c9b18a',
  GOLD = '#d8953f',
  GLASS = '#cfe4ea',
  CHEESE = '#f2d15b';
/** Verre à pied : socle, tige et calice plein de `col`. */
const stemmed = (col) => [
  cyl(GLASS, 0.9, -0.9, 0.7, 0.12),
  cyl(GLASS, 0.9, -0.2, 0.14, 1.4),
  cyl(col, 0.9, 1.1, 0.75, 1.1),
  cyl(GLASS, 0.9, 1.75, 0.78, 0.25),
];
const bottle = (col, label) => [
  cyl(col, 0.9, 0.8, 1, 3.4),
  cyl(label, 0.9, 0.7, 1.05, 1.3),
  cyl(col, 0.9, 3.1, 0.42, 1.4),
  cyl('#d9b23a', 0.9, 3.7, 0.48, 0.7),
];
const SNACKS = {
  // croissant : des boules qui s'amincissent, les pointes ramenées vers soi
  croissant: [
    ball(GOLD, 1.6, 0.4, 0, 0.85, 0.75, 0.9),
    ball('#c57b2b', 1.3, 0.4, 0.85, 0.65, 0.62, 0.6),
    ball('#c57b2b', 1.3, 0.4, -0.85, 0.65, 0.62, 0.6),
    ball('#e6ad55', 0.75, 0.35, 1.45, 0.48, 0.45, 0.45),
    ball('#e6ad55', 0.75, 0.35, -1.45, 0.48, 0.45, 0.45),
    ball('#c57b2b', 0.1, 0.3, 1.7, 0.3, 0.28, 0.3),
    ball('#c57b2b', 0.1, 0.3, -1.7, 0.3, 0.28, 0.3),
  ],
  chocolatine: [
    slab(GOLD, 1.1, 0.4, 1.7, 1, 2.6),
    slab('#f0c277', 1.1, 0.95, 1.2, 0.2, 2.3),
    slab('#3a2112', 1.1, 0.45, 0.5, 0.35, 2.7),
  ],
  baguette: [
    tube(CRUST, 4, 0.4, 9, 0.75),
    ball(CRUST, 8.5, 0.4, 0, 1.2, 0.75, 0.75),
    ball(CRUST, -0.5, 0.4, 0, 1.2, 0.75, 0.75),
    ...[1.5, 3.7, 5.9].map((x) => slab(SCORE, x, 1.1, 1.6, 0.25, 0.5)),
  ],
  galette: [
    cyl('#c9812f', 1.6, 0.3, 2.4, 0.8),
    cyl('#e3a94f', 1.6, 0.75, 1.9, 0.2),
    cyl('#f2cc3a', 1.6, 1.2, 0.9, 0.5),
    ...[-0.8, 0, 0.8].map((z) => slab('#f2cc3a', 1.6, 1.6, 0.3, 0.6, 0.3, z)),
  ],
  cup: [
    cyl('#f4f1ea', 0.9, -0.35, 1.3, 0.2),
    cyl('#f4f1ea', 0.9, 0.35, 0.8, 1.2),
    cyl('#3a2012', 0.9, 0.98, 0.65, 0.1),
    slab('#f4f1ea', 1.85, 0.35, 0.3, 0.6, 0.25),
  ],
  wine: stemmed('#f09a8a'),
  rose: stemmed('#f4a6a0'),
  rouge: stemmed('#6e1420'),
  beer: [
    cyl('#e3a321', 0.9, 0.6, 1, 2.4),
    cyl('#fbf6e8', 0.9, 2.05, 1.05, 0.55),
    slab(GLASS, 2.1, 0.7, 0.3, 1.4, 0.35),
  ],
  pastis: [cyl('#e9dc8c', 0.9, 0.5, 0.8, 1.9), cyl(GLASS, 0.9, 1.75, 0.82, 0.6)],
  calva: [cyl('#c27b22', 0.9, 0.3, 0.75, 0.9), cyl(GLASS, 0.9, 1, 0.78, 0.55)],
  sandwich: [
    slab('#d29a52', 1.2, 0, 2.2, 0.55, 2.4),
    slab(CHEESE, 1.2, 0.45, 2.35, 0.35, 2.55),
    slab('#c46a4a', 1.2, 0.75, 2.3, 0.25, 2.45),
    slab('#e0ac62', 1.2, 1.15, 2.2, 0.55, 2.4),
  ],
  cornet: [
    cyl(PAPER, 1, 0.2, 0.9, 2.4),
    cyl('#efe6d0', 1, 1.3, 1.1, 0.4),
    ...[
      [-0.4, 0.3],
      [0.3, -0.4],
      [0.4, 0.45],
      [-0.2, -0.2],
    ].map(([x, z]) => slab('#d8a23f', 1 + x, 2.1, 0.35, 1.5, 0.35, z)),
  ],
  pot: [
    cyl('#22242a', 1.2, 0.2, 1.8, 1.5),
    ...[
      [-0.7, 0.4],
      [0.5, -0.6],
      [0.7, 0.7],
      [-0.3, -0.7],
      [0.1, 0.1],
    ].map(([x, z]) => ball('#161a26', 1.2 + x, 1.15, z, 0.55, 0.3, 0.35)),
    slab('#e9bd45', 2.2, 1.5, 0.3, 1.4, 0.3, 0.3, -0.3),
    slab('#e9bd45', 0.4, 1.5, 0.3, 1.4, 0.3, -0.5, 0.3),
  ],
  icecream: [
    cyl('#c98a3e', 0.9, -0.4, 0.45, 1.4),
    cyl('#d8a052', 0.9, 0.8, 0.75, 1),
    ball('#f08fb0', 0.9, 1.8, 0, 1),
    ball('#f7e7b8', 0.9, 3, 0, 0.85),
  ],
  pitcher: [
    cyl('#a51e35', 0.9, 0.8, 1.4, 2.8),
    cyl(GLASS, 0.9, 2.5, 1.45, 0.6),
    slab(GLASS, 2.55, 1.1, 0.35, 2, 0.4),
    ball('#f08a1f', 0.6, 2.85, 0.4, 0.6, 0.15, 0.6),
  ],
  kebab: [
    cyl('#efe9dc', 1, -0.1, 0.95, 2.2),
    ball('#d9a35a', 1, 1.4, 0, 1.2, 0.8, 1.2),
    ball('#6b3a1f', 1.2, 2, 0.3, 0.6, 0.45, 0.6),
    ball('#4f9a3c', 0.5, 1.95, -0.3, 0.5, 0.35, 0.5),
    ball('#d13a2a', 1.3, 2, -0.5, 0.35),
  ],
  sauce: [
    cyl('#f2f2f2', 0.9, 0.2, 0.75, 0.9),
    cyl('#e2561b', 0.9, 0.72, 0.62, 0.16),
    cyl('#d32214', 0.9, 0.85, 0.2, 0.2),
  ],
  can: [
    cyl('#c8202c', 0.9, 0.5, 0.8, 2.4),
    cyl('#f2f2f2', 0.9, 0.55, 0.82, 0.5),
    cyl(GREY, 0.9, 1.78, 0.65, 0.18),
  ],
  camembert: [cyl('#c99a5b', 1.3, 0, 1.75, 0.7), cyl('#f4ead0', 1.3, 0.5, 1.55, 0.45)],
  maroilles: [slab('#d8722a', 1.2, 0.4, 2.3, 1, 2.3), slab('#e8913a', 1.2, 0.98, 1.9, 0.2, 1.9)],
  plateau: [
    slab('#8a5a32', 2.2, -0.2, 4.6, 0.35, 5.4),
    ...[
      [CHEESE, 1, -1.6, 1.3, 1],
      ['#f4ead0', 2.9, -1.2, 1.1, 0.6],
      ['#d8722a', 1.2, 0.4, 1.2, 0.8],
      ['#e9e2c8', 3, 0.7, 0.9, 1.2],
      ['#8fa08a', 2, 1.9, 1.1, 0.7],
      ['#e6b83f', 3.4, 2, 0.8, 0.6],
    ].map(([c, x, z, s, h]) => slab(c, x, h / 2, s, h, s, z)),
  ],
  saucisson: [
    tube('#7a2a1e', 2.2, 0.5, 4.4, 0.65),
    ball('#c95c52', 4.4, 0.5, 0, 0.3, 0.6, 0.6),
    ball(PAPER, 0, 0.5, 0, 0.4, 0.45, 0.45),
  ],
  champagne: bottle('#1f3b25', '#efe3b8'),
  candy: [
    ball('#c7822e', 0.9, 0.5, 0, 0.75, 0.55, 0.6),
    ball('#f2d77a', 1.8, 0.5, 0, 0.4, 0.35, 0.45),
    ball('#f2d77a', 0, 0.5, 0, 0.4, 0.35, 0.45),
  ],
  pills: [slab('#f4f4f2', 1, 0.5, 2, 1.2, 1), slab('#2f7fd1', 1, 0.5, 2.05, 0.35, 1.05)],
  fizz: [cyl(GLASS, 0.9, 0.5, 0.85, 1.9), cyl('#f4f4f2', 0.9, 1.6, 0.55, 0.25)],
  kit: [
    slab('#c8202c', 1.4, 0.4, 3, 2.2, 1.4),
    slab('#f4f4f2', 1.4, 0.4, 1.5, 0.45, 1.5),
    slab('#f4f4f2', 1.4, 0.4, 0.45, 1.5, 1.5),
    slab(BLACK, 1.4, 1.75, 1.2, 0.3, 0.3),
  ],
  yogurt: [cyl('#f6f3ee', 0.9, 0.2, 0.85, 1.5), cyl('#5a9bd5', 0.9, 1, 0.92, 0.14)],
  pizza: [
    slab(CHEESE, 1.4, 0.2, 2.4, 0.3, 2.2),
    slab('#b9772f', 2.7, 0.35, 0.6, 0.55, 2.6),
    ball('#b52a1c', 1.1, 0.4, 0.4, 0.4, 0.15, 0.4),
    ball('#b52a1c', 1.8, 0.4, -0.5, 0.4, 0.15, 0.4),
  ],
};
const DRINKS = new Set([
  'cup',
  'wine',
  'rose',
  'rouge',
  'beer',
  'pastis',
  'calva',
  'pitcher',
  'can',
  'champagne',
  'fizz',
]);
for (const [id, parts] of Object.entries(SNACKS))
  GUNS['food_' + id] = { hold: 'food', size: 0.9, drink: DRINKS.has(id), parts };

// gestes (systems/emotes.js) : ce qu'on tient pendant qu'on les fait
for (const [kind, parts] of Object.entries({
  // l'enveloppe kraft, épaisse
  envelope: [slab('#c9a45f', 1.8, 0.3, 3.2, 0.45, 2), slab('#b08a48', 1.8, 0.6, 1.6, 0.1, 2.05)],
  // le ticket qu'on gratte
  scratch: [slab('#f2d63a', 1.5, 0.2, 1.8, 0.15, 2.6), slab('#c8102e', 1.5, 0.32, 0.6, 0.05, 2.2)],
  toast: SNACKS.beer,
  dance: [],
}))
  GUNS['emote_' + kind] = { hold: kind, size: 0.9, parts };

const SHOULDER_Y = 16.5,
  SHOULDER_Z = 6.3;
const MAX_ARM = 11; // portée d'un bras
const SKY_TILT = 1.4; // une fusée de feu d'artifice, bras levé
const FOLLOW_AIM = new Set(['pistol', 'long', 'shoulder', 'sky']); // armes qui montent avec le viseur
// Main droite [x, y, z] et inclinaison de l'arme : idle au repos, aim en visée.
// Coups et lancers : wind (élan), end (fin du geste) et time (durée en images).
const HOLDS = {
  club: { idle: [2.5, 9.4, 6.3, 0.5], wind: [-2, 23, 7, 2.3], end: [7.5, 11, 1, -0.5], time: 16 },
  knife: { idle: [2.5, 9.4, 6, 0.2], wind: [1, 13, 7, 0], end: [9.5, 14.5, 1.5, 0], time: 11, jab: true },
  pistol: { idle: [2, 9, 6, -0.7], aim: [8, 13.4, 2, 0] },
  long: { idle: [5.6, 10, 3.8, 0.32], aim: [7, 13, 2, 0] },
  shoulder: { idle: [4.5, 15.2, 6.6, 0.16], aim: [5, 15.4, 6.6, 0] },
  mortar: { idle: [4, 9.6, 4, 0.5], aim: [5.4, 11, 2.4, 0.85] },
  throw: {
    idle: [2.6, 9.6, 6.3, 0],
    aim: [-3.4, 21, 7.4, 0.8],
    wind: [-3.4, 21, 7.4, 0.8],
    end: [7.4, 12.6, 4, 0],
    time: 18,
  },
  bowl: {
    idle: [2, 9.2, 6.3, 0],
    aim: [-4.4, 10.2, 6.6, 0],
    wind: [-4.4, 10.2, 6.6, 0],
    end: [7, 16.4, 5.6, 0],
    time: 20,
  },
  sky: { idle: [4, 11, 6.2, 1.25], aim: [3.6, 23, 6.4, SKY_TILT] },
};

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const ease = (k) => k * k * (3 - 2 * k);
/** Coup ou lancer, image f sur `time` : élan, frappe rapide, puis retour en garde. */
function stroke(H, from, f) {
  const k = f / H.time;
  if (k < 0.25) return mix(from, H.wind, ease(k / 0.25));
  if (k < 0.5) return mix(H.wind, H.end, ease((k - 0.25) / 0.25));
  return mix(H.end, from, ease((k - 0.5) / 0.5));
}

/**
 * Pose d'un personnage qui tient l'arme w. aim : 0 au repos, 1 en visée ; f : images depuis le dernier tir ou
 * coup (grand s'il n'y en a pas) ; n : compteur de gestes (les poings alternent) ; up : montée de la visée.
 * Renvoie right et left, les mains [x, y, z] (null : bras ballant, ou main gauche posée sur l'arme par hands.js),
 * tilt (inclinaison de l'arme), shown (l'arme est dans la main) et flash (taille de la flamme de bouche, 0 à 1).
 */
function weaponPose(w, aim, f, n = 0, up = 0) {
  const G = GUNS[w] || GUNS.fists,
    H = HOLDS[G.hold];
  if (!H) return { right: null, left: null, tilt: 0, shown: false, flash: 0 }; // poings nus
  let p = H.aim ? mix(H.idle, H.aim, ease(aim)) : H.idle;
  if (H.time && f < H.time) p = stroke(H, p, f);
  let [x, y, z, tilt] = p;
  if (FOLLOW_AIM.has(G.hold)) {
    // l'arme pivote autour de l'épaule pour suivre le viseur ; une fusée se tient déjà presque droite
    const r = (up - (G.hold === 'sky' && up ? SKY_TILT : 0)) * aim,
      dy = y - SHOULDER_Y;
    [x, y] = [x * Math.cos(r) - dy * Math.sin(r), SHOULDER_Y + x * Math.sin(r) + dy * Math.cos(r)];
    tilt += r;
  }
  if (G.kick) {
    const k = clamp(1 - f / 9, 0, 1) ** 2;
    x -= G.kick * k * Math.cos(tilt);
    y -= G.kick * k * Math.sin(tilt);
    tilt += G.rise * k;
  }
  return {
    right: [x, y, z],
    left: null,
    tilt,
    shown: !(f < (G.gone || 0)),
    flash: G.tip && f < 3 ? 1 - f / 3 : 0,
  };
}
/** Recul d'une pièce mobile (glissière, pompe, culasse), f images après le tir. */
function partShift(move, f) {
  if (!move || f < move[0] || f > move[1]) return 0;
  return move[2] * Math.sin((PI * (f - move[0])) / (move[1] - move[0]));
}

export { GUNS, MAX_ARM, SHOULDER_Y, SHOULDER_Z, partShift, weaponPose };
