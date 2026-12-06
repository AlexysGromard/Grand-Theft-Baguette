// Intérieur de Notre-Dame (#105), pur : plan, obstacles, mobilier et promenades des visiteurs.
// C'est un lieu à part, hors de la carte, comme les intérieurs des jeux en monde ouvert : plus grand dedans que
// dehors. Proportions de la vraie cathédrale (~130 m de long, 48 m de large, 33 m sous la voûte).
// Repère local : u le long de l'axe (0 au revers de la façade, vers l'est et le chœur), v en travers (> 0 au sud).
import { UNITS_PER_METER as M, WORLD } from './layout.js';
import { rectWalk } from './roads.js';

const X0 = WORLD + 4000, // loin de la ville : on ne la voit ni ne l'entend d'ici
  CY = WORLD / 2;
// en travers : nef, bas-côté intérieur, bas-côté extérieur, chapelles, bras du transept
const NAVE = Math.round(6.5 * M), // 91 : demi-largeur de la nef (~13 m)
  AISLE1 = NAVE + 83, // 174 : bas-côtés doubles de ~6 m
  AISLE2 = AISLE1 + 83, // 257
  WALL = 336, // 48 m hors tout
  TRANS = 420; // le transept dépasse un peu des chapelles
// le long de l'axe : travée sous les tours, dix travées de nef, croisée, quatre travées de chœur, abside
const BAY = 84, // ~6 m
  U_NAVE = 168,
  U_CROSS0 = U_NAVE + 10 * BAY, // 1008
  U_CROSS1 = U_CROSS0 + 196, // croisée de 14 m
  U_APSE = U_CROSS1 + 4 * BAY, // 1540 : centre du rond-point de l'abside
  LENGTH = U_APSE + WALL;
// élévation de la nef : grandes arcades, tribunes, fenêtres hautes, puis la voûte (33 m)
const H = {
  pillar: 120,
  arch: 190,
  trib0: 205,
  trib1: 262,
  win0: 274,
  win1: 330,
  spring: 332,
  vault: Math.round(33 * M), // 462
  aisle1: 196, // voûte du bas-côté intérieur, sous la tribune
  aisle2: 160, // bas-côté extérieur et chapelles
  organ: 120, // plancher de la tribune de l'orgue
};

const wx = (u) => X0 + u,
  wy = (v) => CY + v;
const rect = (u0, v0, u1, v1, extra) => ({
  x0: wx(Math.min(u0, u1)),
  y0: wy(Math.min(v0, v1)),
  x1: wx(Math.max(u0, u1)),
  y1: wy(Math.max(v0, v1)),
  ...extra,
});
/** Point du rond-point de l'abside, à l'angle t (0 = axe, vers l'est) et au rayon r. */
const apse = (r, t) => [U_APSE + Math.cos(t) * r, Math.sin(t) * r];

// piliers : ronds dans la nef et le chœur, gros piliers composés à la croisée
const PILLARS = [];
for (const v of [NAVE, AISLE1])
  for (const s of [-1, 1]) {
    for (let u = U_NAVE; u < U_CROSS0; u += BAY) PILLARS.push({ u, v: s * v, r: v === NAVE ? 11 : 9 });
    for (let u = U_CROSS1 + BAY; u <= U_APSE; u += BAY) PILLARS.push({ u, v: s * v, r: v === NAVE ? 11 : 9 });
  }
for (const u of [U_CROSS0, U_CROSS1])
  for (const s of [-1, 1]) PILLARS.push({ u, v: s * NAVE, r: 20, cross: true });
// rond-point : piliers du chœur tous les 36 degrés, du déambulatoire tous les 22,5 degrés
for (let k = -2; k <= 2; k++) {
  const [u, v] = apse(NAVE, (k * Math.PI) / 5);
  PILLARS.push({ u, v, r: 10 });
}
for (let k = -3; k <= 3; k++) {
  const [u, v] = apse(AISLE1, (k * Math.PI) / 8);
  PILLARS.push({ u, v, r: 9 });
}

// chaises en chêne de la nef, de part et d'autre de l'allée centrale, coupées par une allée transversale
const CHAIR = { du: 14, dv: 9 }, // rangées d'un mètre, une chaise tous les 65 cm
  CHAIR_BANKS = [];
for (const [u0, u1] of [
  [292, 614],
  [642, 950],
])
  for (const s of [-1, 1]) CHAIR_BANKS.push({ u0, u1, v0: s * 14, v1: s * 82 });
const CHAIRS = [];
for (const b of CHAIR_BANKS)
  for (let u = b.u0 + 6; u < b.u1 - 4; u += CHAIR.du)
    for (let v = Math.min(b.v0, b.v1) + 4; v < Math.max(b.v0, b.v1) - 2; v += CHAIR.dv) CHAIRS.push({ u, v });

// le mobilier de 2024, le chœur et ses statues
const FURNITURE = {
  podium: { u0: 1090, u1: 1200, v0: -70, v1: 70, h: 7 }, // estrade de la croisée
  altar: { u: 1145, v: 0, l: 30, w: 46, h: 15 }, // autel de bronze
  ambon: { u: 1102, v: 62 },
  cathedra: { u: 1185, v: -48 },
  font: { u: 250, v: 0, r: 12 }, // baptistère, près de l'entrée
  stalls: [-1, 1].map((s) => ({ u0: 1232, u1: 1500, v0: s * 66, v1: s * 86 })),
  pieta: { u: 1598, v: 0 }, // Vœu de Louis XIII, au fond du chœur
  kings: [
    { u: 1572, v: -56, name: 'Louis XIV' },
    { u: 1572, v: 56, name: 'Louis XIII' },
  ],
  virgin: { u: 1182, v: 116 }, // Vierge à l'Enfant, contre le pilier sud-est de la croisée
  candles: { u0: 1146, u1: 1178, v0: 128, v1: 142 },
  organ: { u0: 0, u1: 104, v: NAVE }, // tribune de l'orgue, au-dessus du portail
};

// obstacles : murs, piliers, mobilier (rectangles, comme le reste de la ville)
const SOLIDS = [];
const add = (u0, v0, u1, v1) => SOLIDS.push(rect(u0, v0, u1, v1));
add(-24, -WALL - 20, 0, WALL + 20); // revers de la façade
for (const s of [-1, 1]) {
  add(0, s * WALL, U_CROSS0, s * (WALL + 20));
  add(U_CROSS1, s * WALL, U_APSE, s * (WALL + 20));
  add(U_CROSS0, s * TRANS, U_CROSS1, s * (TRANS + 20)); // pignons du transept
  add(U_CROSS0 - 20, s * WALL, U_CROSS0, s * TRANS);
  add(U_CROSS1, s * WALL, U_CROSS1 + 20, s * TRANS);
  // contreforts entre les chapelles
  for (let u = U_NAVE; u <= U_CROSS0 - BAY; u += BAY) add(u - 8, s * AISLE2, u + 8, s * WALL);
  for (let u = U_CROSS1 + BAY; u <= U_APSE; u += BAY) add(u - 8, s * AISLE2, u + 8, s * WALL);
  // clôture du chœur entre ses piliers (le chœur s'ouvre sur la croisée)
  add(U_CROSS1 + 20, s * (NAVE - 5), U_APSE, s * (NAVE + 5));
}
// mur du rond-point et chapelles rayonnantes : une chaîne de pavés qui se recouvrent
for (let t = -Math.PI / 2; t <= Math.PI / 2 + 1e-6; t += Math.PI / 48) {
  const [u, v] = apse(WALL + 10, t);
  add(u - 13, v - 13, u + 13, v + 13);
}
for (let k = -4; k <= 3; k++)
  for (const r of [AISLE2 + 12, AISLE2 + 40, AISLE2 + 68]) {
    const [u, v] = apse(r, ((k + 0.5) * Math.PI) / 8);
    add(u - 8, v - 8, u + 8, v + 8);
  }
// clôture du rond-point
for (let t = -Math.PI / 2; t <= Math.PI / 2 + 1e-6; t += Math.PI / 32) {
  const [u, v] = apse(NAVE, t);
  add(u - 6, v - 6, u + 6, v + 6);
}
for (const p of PILLARS) add(p.u - p.r, p.v - p.r, p.u + p.r, p.v + p.r);
for (const b of CHAIR_BANKS) add(b.u0, b.v0, b.u1, b.v1);
for (const b of FURNITURE.stalls) add(b.u0, b.v0, b.u1, b.v1);
{
  const F = FURNITURE;
  add(F.altar.u - F.altar.l / 2, -F.altar.w / 2, F.altar.u + F.altar.l / 2, F.altar.w / 2);
  add(F.font.u - F.font.r, -F.font.r, F.font.u + F.font.r, F.font.r);
  add(F.pieta.u - 22, -30, F.pieta.u + 26, 30);
  for (const k of F.kings) add(k.u - 9, k.v - 9, k.u + 9, k.v + 9);
  add(F.candles.u0, F.candles.v0, F.candles.u1, F.candles.v1);
  add(F.ambon.u - 6, F.ambon.v - 6, F.ambon.u + 6, F.ambon.v + 6);
  for (const s of [-1, 1]) add(96, s * 60 - 6, 108, s * 60 + 6); // colonnes sous la tribune de l'orgue
}

// promenades des visiteurs (rectangles parcourus en boucle, comme les trottoirs)
const walk = (u0, v0, u1, v1, name) => rectWalk(wx(u0), wy(v0), wx(u1), wy(v1), name);
const WALKS = [
  walk(210, -132, 966, 132, 'Bas-côtés de la nef'),
  walk(210, -215, 966, 215, 'Bas-côtés de la nef'),
  walk(1040, -388, 1075, 388, 'Transept'),
  walk(1226, 120, 1520, 145, 'Déambulatoire'),
  walk(1226, -145, 1520, -120, 'Déambulatoire'),
];

const DOOR = { x: wx(10), y: CY }, // revers du portail central : E pour ressortir
  ARRIVAL = { x: wx(40), y: CY, a: 0 },
  BOUNDS = { x0: wx(-60), y0: wy(-TRANS - 60), x1: wx(LENGTH + 60), y1: wy(TRANS + 60) };

/** Vrai si (x, y) est dans la cathédrale (ou ses murs). */
const inCathedral = (x, y) => x > BOUNDS.x0 && x < BOUNDS.x1 && y > BOUNDS.y0 && y < BOUNDS.y1;

export {
  AISLE1,
  AISLE2,
  ARRIVAL,
  BAY,
  BOUNDS,
  CHAIR,
  CHAIRS,
  CHAIR_BANKS,
  CY,
  DOOR,
  FURNITURE,
  H,
  LENGTH,
  NAVE,
  PILLARS,
  SOLIDS,
  TRANS,
  U_APSE,
  U_CROSS0,
  U_CROSS1,
  U_NAVE,
  WALKS,
  WALL,
  X0,
  apse,
  inCathedral,
  wx,
  wy,
};
