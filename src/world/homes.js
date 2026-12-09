// Appartements habitables et leurs parkings (#151) : hors de la carte, comme Notre-Dame, et une copie par
// joueur (case `slot`) pour qu'en ligne chacun ait son chez-soi. Pur : ni DOM ni three.js, testable.
// Chaque plan est en repère local (u vers l'est, v vers le sud, en unités), origine au coin nord-ouest de
// l'appartement ; le parking est GARAGE_V plus au sud dans la même case.
import { RING, SIDEWALK, UNITS_PER_METER as M, WORLD } from './layout.js';

const m = (v) => Math.round(v * M);
const KINDS = ['studio', 'batignolles', 'foch'];
const HX = WORLD + 4000, // à l'est de la ville, comme Notre-Dame, mais bien plus au sud
  HY = WORLD + 4000,
  SPAN = 4000, // plus que le brouillard : on ne voit jamais l'appartement du voisin
  SLOTS = 16, // plus que de joueurs par partie
  GARAGE_V = 1500,
  WALL = m(0.25), // murs extérieurs
  PART = m(0.15), // cloisons
  CEIL = m(3.2), // hauteur sous plafond (haussmannien : on ne va pas chipoter)
  GARAGE_CEIL = m(2.7); // le parking est plus bas

/** Mur horizontal en v, de u0 à u1, coupé par des ouvertures [a, b] (en mètres) : [murs, passages]. */
function hwall(v, u0, u1, gaps = [], t = 0.15) {
  const out = [];
  let a = u0;
  for (const [g0, g1] of [...gaps, [u1, u1]]) {
    if (g0 > a) out.push([a, v - t / 2, g0, v + t / 2]);
    a = g1;
  }
  return [out, gaps.map(([g0, g1]) => [g0, v - t / 2, g1, v + t / 2])];
}
function vwall(u, v0, v1, gaps = [], t = 0.15) {
  const flip = ([a, b, c, d]) => [b, a, d, c];
  return hwall(u, v0, v1, gaps, t).map((list) => list.map(flip));
}
/** Cloisons d'un plan : [murs, passages (sous un linteau)]. */
function partitions(...list) {
  return [list.flatMap((w) => w[0]), list.flatMap((w) => w[1])];
}

/*
 * Plans (en mètres) : w x h intérieur, cloisons, meubles (k : forme dessinée, solid par défaut), fenêtres
 * sur la façade nord (door : porte-fenêtre ouverte sur le balcon), points d'interaction (touche E), porte
 * palière, ascenseur et point d'arrivée.
 */
const RAW = {
  studio: {
    label: 'Studio du Marais',
    w: 10,
    h: 7,
    floor: 'parquet',
    walls: partitions(vwall(7.2, 4.6, 7, [[5.3, 6.3]]), hwall(4.6, 7.2, 10)),
    windows: [
      [2.2, 3.4],
      [5, 6.2],
    ],
    juliet: true, // balcon à la française : on ne sort pas
    furn: [
      { k: 'counter', r: [0, 0.2, 0.65, 2.8], h: 0.9 },
      { k: 'fridge', r: [0, 2.8, 0.7, 3.5], h: 1.8 },
      { k: 'desk', r: [3.6, 0, 4.8, 0.7], h: 0.75 },
      { k: 'safe', r: [6.6, 0, 7.1, 0.5], h: 0.6 },
      { k: 'bed', r: [7.6, 0, 9.6, 2.1], h: 0.5 },
      { k: 'wardrobe', r: [9.4, 2.4, 10, 4.2], h: 2.1 },
      { k: 'tv', r: [0, 4.3, 0.5, 6], h: 0.5 },
      { k: 'sofa', r: [2.2, 4.2, 3.1, 6.1], h: 0.8, a: Math.PI },
      { k: 'rug', r: [0.9, 4, 2.1, 6.3], solid: false },
      { k: 'shower', r: [8.7, 5.6, 10, 7], h: 2 },
      { k: 'wc', r: [9.4, 4.7, 10, 5.3], h: 0.45 },
      { k: 'plant', r: [1.4, 0, 1.9, 0.5], h: 1.1 },
    ],
    spots: {
      frigo: [1.15, 3.15],
      ordi: [4.2, 1.15],
      coffre: [6.85, 0.95],
      lit: [8.6, 2.55],
      armoire: [8.95, 3.4],
      tele: [1.5, 5.4],
    },
    door: [4.5, 5.5],
    lift: [6, 6.9],
    arrival: [5, 5.4],
  },
  batignolles: {
    label: 'Haussmannien des Batignolles',
    w: 16,
    h: 10,
    floor: 'parquet',
    walls: partitions(
      hwall(6, 0, 16, [
        [1.2, 2.6],
        [6, 7],
        [12.2, 13.2],
      ]),
      vwall(9, 0, 6, [[4.4, 5.4]]),
      vwall(4, 6, 10),
      vwall(10, 6, 10),
    ),
    windows: [
      [1.5, 2.7, true],
      [5, 6.2, true],
      [10, 11.2, true],
      [13.3, 14.5, true],
    ],
    balcony: 1.3,
    moulures: true,
    furn: [
      { k: 'fireplace', r: [0, 2.2, 0.6, 3.8], h: 1.2 },
      { k: 'armchair', r: [1.2, 1, 2, 1.8], h: 0.8, a: 0.6 },
      { k: 'sofa', r: [5.6, 1.8, 6.5, 3.8], h: 0.8, a: 0 },
      { k: 'table', r: [6.8, 2.3, 7.6, 3.3], h: 0.4 },
      { k: 'tv', r: [8.4, 1.8, 8.92, 3.6], h: 0.5 },
      { k: 'rug', r: [5, 1.4, 8.2, 4.2], solid: false },
      { k: 'shelf', r: [3, 5.5, 5.6, 5.92], h: 2.1 },
      { k: 'bed', r: [12, 0, 14, 2.2], h: 0.5 },
      { k: 'wardrobe', r: [15.4, 2.6, 16, 5], h: 2.2 },
      { k: 'plant', r: [9.2, 0, 9.7, 0.5], h: 1.2 },
      { k: 'counter', r: [4.1, 9.4, 9.9, 10], h: 0.9 },
      { k: 'fridge', r: [4.1, 6.1, 4.8, 6.8], h: 1.8 },
      { k: 'table', r: [6.2, 7.6, 7.8, 8.6], h: 0.75 },
      { k: 'desk', r: [13, 9.3, 14.6, 10], h: 0.75 },
      { k: 'shelf', r: [15.5, 6.2, 16, 9], h: 2.1 },
      { k: 'safe', r: [10.1, 9.4, 10.7, 10], h: 0.6 },
      { k: 'coats', r: [3.4, 9.4, 3.9, 9.9], h: 1.7 },
    ],
    spots: {
      lit: [13, 2.75],
      armoire: [14.85, 3.8],
      tele: [8, 4.3],
      frigo: [4.45, 7.4],
      ordi: [13.8, 8.7],
      coffre: [10.4, 8.75],
    },
    door: [1.5, 2.5],
    lift: [3, 3.8],
    arrival: [2, 8.2],
  },
  foch: {
    label: 'Hôtel particulier, avenue Foch',
    w: 22,
    h: 15,
    floor: 'parquet',
    hallFloor: [7, 8, 15, 15], // marbre du grand vestibule
    walls: partitions(
      hwall(8, 0, 22, [
        [3, 4.2],
        [8.5, 11.5],
        [13, 14.2],
      ]),
      vwall(12, 0, 8, [[5.5, 6.7]]),
      vwall(7, 8, 15, [[11, 12.2]]),
      vwall(15, 8, 15, [[11, 12.2]]),
    ),
    windows: [
      [3, 4.4, true],
      [7, 8.4, true],
      [13.6, 15, true],
      [17.6, 19, true],
    ],
    balcony: 2.5,
    moulures: true,
    furn: [
      { k: 'fireplace', r: [0, 3, 0.7, 5], h: 1.3 },
      { k: 'piano', r: [1.5, 0.3, 3.3, 1.8], h: 1 },
      { k: 'armchair', r: [1.2, 5.6, 2.1, 6.5], h: 0.8, a: -0.6 },
      { k: 'sofa', r: [7.5, 2.4, 8.5, 4.8], h: 0.8, a: 0 },
      { k: 'table', r: [9.2, 3, 10.2, 4.2], h: 0.4 },
      { k: 'tv', r: [11.35, 2.6, 11.92, 4.6], h: 0.5 },
      { k: 'rug', r: [6.8, 1.8, 11, 5.4], solid: false },
      { k: 'bed', r: [16, 0, 18.4, 2.4], h: 0.55 },
      { k: 'wardrobe', r: [21.3, 1, 22, 4.5], h: 2.4 },
      { k: 'armchair', r: [19.4, 6, 20.3, 6.9], h: 0.8, a: 2.4 },
      { k: 'shelf', r: [0, 8.5, 0.6, 14.4], h: 2.4 },
      { k: 'shelf', r: [0.6, 14.4, 6.8, 15], h: 2.4 },
      { k: 'desk', r: [2.5, 10.5, 4.3, 11.3], h: 0.75 },
      { k: 'safe', r: [6.2, 8.15, 6.85, 8.8], h: 0.7 },
      { k: 'stairs', r: [8, 12.5, 10.5, 15], h: 2.6 },
      { k: 'console', r: [14.3, 8.2, 14.9, 9.8], h: 0.8 },
      { k: 'counter', r: [21.4, 8.5, 22, 14.5], h: 0.9 },
      { k: 'counter', r: [17.5, 10.5, 19.5, 12], h: 0.9 },
      { k: 'fridge', r: [15.2, 8.15, 16, 8.9], h: 1.9 },
      { k: 'plant', r: [11.4, 0, 11.9, 0.5], h: 1.3 },
    ],
    spots: {
      lit: [17.2, 3.05],
      armoire: [20.7, 2.8],
      tele: [10.75, 5.1],
      frigo: [15.6, 9.6],
      ordi: [3.4, 11.95],
      coffre: [6.5, 9.45],
    },
    door: [11.5, 13],
    lift: [13.8, 14.6],
    arrival: [12.25, 13.1],
  },
};

// noms affichés (touche E) des points d'interaction : ce sont des « boutiques » de la maison (systems/shops.js)
const SPOT_NAMES = {
  lit: 'Lit',
  armoire: 'Armoire',
  tele: 'Télé',
  frigo: 'Frigo',
  ordi: 'Ordinateur (banque et Bourse)',
  coffre: 'Coffre-fort',
};
const SPOT_KIND = { ordi: 'banque' }; // l'ordinateur ouvre l'écran de la banque

/* parking : des places de 3,2 x 5,5 m le long du mur nord, une allée, la rampe de sortie à l'est */
const P = { w: m(3.2), d: m(5.5), lane: m(6.5), west: m(3.5), ramp: m(8) };
function garagePlan(n) {
  const w = P.west + n * P.w + P.ramp,
    h = P.d + P.lane,
    mid = P.d + P.lane / 2;
  return {
    n,
    w,
    h,
    // voitures garées en marche arrière, le nez vers l'allée
    places: Array.from({ length: n }, (_, i) => ({
      u: P.west + (i + 0.5) * P.w,
      v: P.d / 2 + m(0.3),
      a: Math.PI / 2,
    })),
    gate: { u0: w - m(1.6), v0: P.d, v1: h }, // passer cette ligne en voiture : on sort
    gateFoot: { u: w - m(1.8), v: mid }, // la porte piétonne, à côté de la rampe
    lift: { u: m(1), v: mid },
    carIn: { u: w - m(4.6), v: mid, a: Math.PI },
    footIn: { u: w - m(3.2), v: mid, a: Math.PI },
    liftIn: { u: m(3.2), v: mid, a: 0 },
    solids: [
      [-WALL, -WALL, w + WALL, 0],
      [-WALL, h, w + WALL, h + WALL],
      [-WALL, 0, 0, h],
      [w, 0, w + WALL, P.d], // à l'est, la rampe s'ouvre sur l'allée
      // la rampe monte vers la rue : on ne la remonte pas à pied au-delà de la porte
      [w + WALL, P.d, w + WALL + m(1), h],
    ],
  };
}

const PLACES = { studio: 1, batignolles: 2, foch: 4 };

/** Plan en unités, prêt pour la simulation et le rendu. */
function build(kind) {
  const r = RAW[kind],
    w = m(r.w),
    h = m(r.h),
    bal = r.balcony ? m(r.balcony) : 0,
    R = ([a, b, c, d]) => ({ u0: m(a), v0: m(b), u1: m(c), v1: m(d) });
  const north = hwall(
    0,
    0,
    r.w,
    r.windows.filter((x) => x[2]).map(([a, b]) => [a, b]),
    0,
  )[0].map(([a, , c]) => ({ u0: m(a), v0: -WALL, u1: m(c), v1: 0 }));
  const outer = [
    ...north,
    { u0: -WALL, v0: h, u1: w + WALL, v1: h + WALL },
    { u0: -WALL, v0: -WALL, u1: 0, v1: h },
    { u0: w, v0: -WALL, u1: w + WALL, v1: h },
  ];
  if (bal) {
    // garde-corps du balcon filant, et ses deux bouts
    const b0 = m(r.windows[0][0] - 1),
      b1 = m(r.windows[r.windows.length - 1][1] + 1);
    outer.push(
      { u0: b0 - WALL, v0: -bal - WALL, u1: b1 + WALL, v1: -bal, rail: true },
      { u0: b0 - WALL, v0: -bal, u1: b0, v1: -WALL, rail: true },
      { u0: b1, v0: -bal, u1: b1 + WALL, v1: -WALL, rail: true },
    );
  }
  const furn = r.furn.map((f) => ({ ...f, ...R(f.r), h: m(f.h || 0) }));
  const at = ([u, v]) => ({ u: m(u), v: m(v) });
  const spots = Object.entries(r.spots).map(([k, uv]) => ({
    key: k,
    kind: SPOT_KIND[k] || k,
    name: SPOT_NAMES[k],
    ...at(uv),
  }));
  const g = garagePlan(PLACES[kind]);
  return {
    kind,
    label: r.label,
    places: PLACES[kind],
    w,
    h,
    floor: r.floor,
    hallFloor: r.hallFloor && R(r.hallFloor),
    moulures: !!r.moulures,
    juliet: !!r.juliet,
    balcony: bal
      ? { u0: m(r.windows[0][0] - 1), u1: m(r.windows[r.windows.length - 1][1] + 1), v0: -bal }
      : null,
    windows: r.windows.map(([a, b, door]) => ({ u0: m(a), u1: m(b), door: !!door })),
    walls: [...outer, ...r.walls[0].map(R)],
    passages: r.walls[1].map(R), // ouvertures des cloisons : un linteau au-dessus
    furn,
    spots,
    door: { u0: m(r.door[0]), u1: m(r.door[1]), u: m((r.door[0] + r.door[1]) / 2), v: h - m(0.55) },
    lift: { u0: m(r.lift[0]), u1: m(r.lift[1]), u: m((r.lift[0] + r.lift[1]) / 2), v: h - m(0.55) },
    arrival: { ...at(r.arrival), a: -Math.PI / 2 },
    garage: {
      ...g,
      solids: g.solids.map(([a, b, c, d]) => ({ u0: a, v0: b, u1: c, v1: d })),
    },
  };
}
const PLANS = Object.fromEntries(KINDS.map((k) => [k, build(k)]));

/*
 * Immeubles dans la ville : pâté, côté et place de la porte cochère le long de la façade (world/homeSites.js
 * en tire les positions). L'hôtel particulier « avenue Foch » est à Passy : le pâté de la vraie avenue est
 * rogné par la place de l'Étoile.
 */
const SITES = {
  studio: { bx: RING + 0, by: RING + 1, side: 'S', off: 0.35, addr: 'rue des Rosiers' },
  batignolles: { bx: RING + 2, by: RING + 0, side: 'W', off: 0.45, addr: 'rue des Dames' },
  foch: { bx: RING + 3, by: RING + 4, side: 'W', off: 0.5, addr: 'avenue Foch' },
};
const GARAGE_ALONG = 100; // la porte du garage, à côté de la porte cochère (~7 m)
/** Vrai sur le trottoir devant la porte cochère ou le garage d'un immeuble (pas d'arbre qui les cache). */
function homeFront(b, x, y) {
  for (const r of Object.values(SITES)) {
    if (r.bx !== b.bx || r.by !== b.by) continue;
    const ns = r.side === 'N' || r.side === 'S',
      edge = { N: b.y0, S: b.y1, W: b.x0, E: b.x1 }[r.side],
      depth = Math.abs((ns ? y : x) - edge),
      t = ns ? x - (b.x0 + (b.x1 - b.x0) * r.off) : y - (b.y0 + (b.y1 - b.y0) * r.off);
    if (depth < SIDEWALK + 5 && t > -45 && t < GARAGE_ALONG + 45) return true;
  }
  return false;
}

/** Origine de la case de l'appartement `kind` du joueur `slot`. */
const cellOf = (kind, slot) => ({ x: HX + slot * SPAN, y: HY + KINDS.indexOf(kind) * SPAN });

/**
 * Où tombe (x, y) : { kind, slot, part ('flat' ou 'garage'), ox, oy (origine de la partie), u, v } ou null
 * hors de tout appartement. Seul l'intérieur des murs extérieurs (balcon compris) compte.
 */
function locate(x, y) {
  if (x < HX - 1000 || y < HY - 1000) return null;
  const s = Math.floor((x - HX + 1000) / SPAN),
    t = Math.floor((y - HY + 1000) / SPAN);
  if (s >= SLOTS || t >= KINDS.length) return null;
  const kind = KINDS[t],
    p = PLANS[kind],
    ox = HX + s * SPAN,
    oy0 = HY + t * SPAN,
    garage = y - oy0 > GARAGE_V / 2,
    oy = garage ? oy0 + GARAGE_V : oy0,
    u = x - ox,
    v = y - oy;
  if (garage) {
    const g = p.garage;
    if (u < -WALL || v < -WALL || u > g.w + WALL + m(1) || v > g.h + WALL) return null;
  } else {
    const top = p.balcony ? p.balcony.v0 - WALL : -WALL;
    if (u < -WALL || v < top || u > p.w + WALL || v > p.h + WALL) return null;
  }
  return { kind, slot: s, part: garage ? 'garage' : 'flat', ox, oy, u, v };
}
const inHome = (x, y) => locate(x, y) !== null;

// obstacles en coordonnées du monde, calculés à la première visite de chaque case
const solidCache = new Map();
function homeSolidsOf(L) {
  const key = `${L.kind}:${L.slot}:${L.part}`;
  let s = solidCache.get(key);
  if (!s) {
    const p = PLANS[L.kind],
      list = L.part === 'garage' ? p.garage.solids : [...p.walls, ...p.furn.filter((f) => f.solid !== false)];
    s = list.map((r) => ({ x0: L.ox + r.u0, y0: L.oy + r.v0, x1: L.ox + r.u1, y1: L.oy + r.v1 }));
    // hors du balcon, devant la façade : du vide (on ne saute pas dans la cour)
    if (L.part === 'flat') {
      const b = p.balcony;
      const top = b ? b.v0 - WALL : -WALL;
      if (b) {
        s.push({ x0: L.ox - WALL, y0: L.oy + top, x1: L.ox + b.u0 - WALL, y1: L.oy - WALL });
        s.push({ x0: L.ox + b.u1 + WALL, y0: L.oy + top, x1: L.ox + p.w + WALL, y1: L.oy - WALL });
      }
    }
    solidCache.set(key, s);
  }
  return s;
}
const EMPTY = [];
/** Obstacles autour de (x, y) dans un appartement, ou une liste vide. */
function homeSolids(x, y) {
  const L = locate(x, y);
  return L ? homeSolidsOf(L) : EMPTY;
}

/** Point local (u, v) de la partie `part` de la case (kind, slot), en coordonnées du monde. */
function toWorld(kind, slot, part, u, v) {
  const c = cellOf(kind, slot);
  return { x: c.x + u, y: c.y + (part === 'garage' ? GARAGE_V : 0) + v };
}

// meubles de chaque case, comme des boutiques (systems/shops.js) : mêmes objets d'une image à l'autre
const spotCache = new Map();
/** Spots de l'appartement où se trouve L : { kind, key, name, dx, dy, home }. */
function spotsOf(L) {
  const key = `${L.kind}:${L.slot}`;
  let list = spotCache.get(key);
  if (!list) {
    list = PLANS[L.kind].spots.map((s) => ({ ...s, dx: L.ox + s.u, dy: L.oy + s.v, home: L.kind }));
    spotCache.set(key, list);
  }
  return list;
}
/** Meuble (lit, frigo...) devant lequel on se tient en (x, y), ou null. */
function homeSpotAt(x, y, reach = 28) {
  const L = locate(x, y);
  if (!L || L.part !== 'flat') return null;
  let best = null,
    bd = reach;
  for (const s of spotsOf(L)) {
    const d = Math.hypot(s.dx - x, s.dy - y);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

export {
  CEIL,
  GARAGE_CEIL,
  GARAGE_ALONG,
  GARAGE_V,
  HX,
  HY,
  KINDS as HOME_KINDS,
  PART,
  PLACES,
  PLANS,
  SITES,
  SLOTS,
  SPAN,
  WALL,
  cellOf,
  homeSolids,
  homeFront,
  homeSolidsOf,
  homeSpotAt,
  inHome,
  locate,
  spotsOf,
  toWorld,
};
