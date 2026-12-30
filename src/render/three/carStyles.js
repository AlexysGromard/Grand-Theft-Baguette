// Dessin de chaque voiture, en complément de CAR_LOOKS (silhouette, simulée) : optiques, calandre, vitres, jantes
// et signes distinctifs. Les valeurs absentes viennent de DEFAULTS (carBody.js), les unités sont celles du jeu.
import * as T from 'three';
import { frameOn, lerp, lettering, rearOf, sideOf, wallOf } from './carBody.js';
import { every, polygon } from './panels.js';
import { MAT, solid } from './vehiclePalette.js';

const { PI, abs, hypot, max, min } = Math;
/** Rectangle arrondi centré sur l'axe : hauteur du centre, demi-hauteur, demi-largeur. */
const slot =
  (y, hy, hz, r = 0.5) =>
  (p) => {
    const dy = abs(p.y - y) - hy + r,
      dz = abs(p.z) - hz + r;
    return hypot(max(dy, 0), max(dz, 0)) + min(max(dy, dz), 0) - r;
  };
const onFront = (f) => (p) => (p.x > 0 ? f(p) : 9),
  onRear = (f) => (p) => (p.x < 0 ? f(p) : 9);
/** Calandre ou prise d'air dans la face avant ; `at` : contour, slot par défaut. */
const mouth = (y, hy, hz, r, mat = MAT.plastic, depth = 0.6) => ({
  f: onFront(slot(y, hy, hz, r)),
  mat,
  depth,
  rim: MAT.plastic,
});
/** Contour quelconque, symétrique, en [z, y]. */
const shaped = (pts, mat = MAT.plastic, { r = 0.3, depth = 0.6, rim = MAT.plastic, back = false } = {}) => {
  const f = polygon(pts, r);
  return { f: (back ? onRear : onFront)((p) => f(p.z, p.y)), mat, depth, rim };
};
/** Barrettes horizontales d'une calandre, de part et d'autre de l'axe. */
const slats = (ys, half, mat = MAT.black, w = 0.2, lift = -0.35) =>
  ys.map((y) => [mat, w, lift, [half, y], [half * 0.66, y], [half * 0.33, y], [0, y]]);
/** Trait horizontal d'un bord à l'autre. */
const across = (y, half, mat, w = 0.2, lift = 0.05, y2 = y) => [
  mat,
  w,
  lift,
  ...[1, 0.75, 0.5, 0.25, 0].map((k) => [half * k, lerp(y, y2, k)]),
];
const pipe = (C, z, y, r = 0.75, mat = MAT.steel) =>
  C.solid.within(
    new T.Matrix4().makeRotationY(-PI / 2).setPosition(-C.L / 2 + 0.9, y, z),
    () =>
    C.solid.lathe(0, 0, 0, [[r, -1.5], [r, 0.9], [r * 0.82, 0.9], [r * 0.8, -0.8], [0, -0.8]], 14, mat), // prettier-ignore
  );
/** Aileron posé au bout du toit. */
const lip = (C, h = 0.5, len = 3.4, mat = MAT.paint) => {
  const { roofY, xrr, wb } = C;
  const half = wb - 4.6;
  C.solid.within(
    new T.Matrix4().makeRotationZ(0.1).setPosition(xrr - len / 2 + 0.9, roofY - 1.45 + h / 2, 0),
    () =>
    C.solid.box(0, 0, (half - 1) / 2, len, 0.6, half + 1, 0.28, mat), // prettier-ignore
  );
};
/** Grand aileron des voitures à kit : lame sur deux pieds. */
const wing = (C, h = 3.4) => {
  const y = C.edge(-C.L / 2) + 0.5,
    x = -C.L / 2 + 3;
  C.solid.box(x - 0.6, y + h, (C.hw - 1.6) / 2, 3.4, 0.5, C.hw + 0.4, 0.22, MAT.black);
  C.solid.box(x - 0.6, y + h + 0.1, C.hw - 0.5, 4, 1.7, 0.3, 0.12, MAT.black);
  C.solid.box(x, y + h / 2, C.hw * 0.52, 1.5, h, 0.4, 0.15, MAT.black);
};
/** Aileron du kit tuning, selon la forme de l'arrière. */
const kit = (C) => {
  if (C.tail < C.belt + 1.2 && C.xwr < C.xrr - 3) return wing(C);
  const { solid: mesh, xrr, roofY, wb } = C,
    half = wb - 3.4;
  mesh.box(xrr - 1.6, roofY + 1.5, (half - 1) / 2, 4.2, 0.5, half + 1, 0.22, MAT.black);
  mesh.box(xrr - 1, roofY + 0.5, half * 0.7, 2.4, 1.9, 0.5, 0.2, MAT.black);
};
/** Barres de toit. */
const rails = ({ solid: mesh, roof, xrr, xrf }, mat = MAT.plastic) => {
  const pts = [0, 0.08, 0.3, 0.5, 0.7, 0.92, 1].map((k) => {
    const x = lerp(xrr + 2, xrf - 2.5, k),
      p = roof.at(...Object.values(roof.find((q) => q.x, x, (q) => q.q, 0.1, 0.2, 0.9))); // prettier-ignore
    return [x, p.y + (k % 1 ? 0.75 : -0.1), p.z];
  });
  mesh.tube(pts, 0.32, 6, mat);
};
/** Mot peint sur le flanc droit (la gauche est faite à part : il se lit dans les deux sens). */
const sideText = (C, text, x, y, h, mat, w = 0.35, panel = C.shell) => {
  const st = panel === C.shell ? sideOf(C, x, y) : wallOf(C, x, y);
  C.solid.within(frameOn(panel, st, 0.24), () => lettering(C.solid, text, h, w, mat));
  const m = frameOn(panel, st, 0.24),
    flip = new T.Matrix4().makeRotationY(PI);
  // le même mot vu de l'autre côté : demi-tour autour de y, puis replacé à la même abscisse
  const p = new T.Vector3().setFromMatrixPosition(m),
    q = flip.clone().multiply(m);
  q.setPosition(p.x, p.y, -p.z);
  C.solid.within(q, () => lettering(C.solid, text, h, w, mat));
};
/** Rampe de gyrophares, ou gyrophare magnétique d'une banalisée. */
const lightbar = ({ solid: mesh, wb }, x, y) => {
  mesh.box(x, y + 0.35, 0, 3.2, 0.7, wb * 1.36, 0.25, MAT.black);
  for (const [s, mat] of [
    [-1, MAT.blue],
    [1, MAT.red],
  ])
    // prettier-ignore
    mesh.box(x, y + 1.2, s * wb * 0.42, 2.9, 1.35, wb * 0.5, 0.5, mat);
  mesh.box(x, y + 1.15, 0, 2.7, 1.2, wb * 0.3, 0.3, MAT.plate);
};
const magnetic = ({ solid: mesh, wb }, x, y) => {
  mesh.within(new T.Matrix4().makeRotationX(-PI / 2).setPosition(x, y, -wb * 0.42), () => {
    mesh.lathe(0, 0, 0, [[1.35, 0], [1.35, 0.4], [1.2, 0.45]], 14, MAT.black); // prettier-ignore
    mesh.lathe(0, 0, 0, [[1.15, 0.4], [1.05, 1.6], [0.7, 2], [0, 2.1]], 14, MAT.blue); // prettier-ignore
  });
};
const flankBand = (y0, y1, mat, x0 = -99, x1 = 99) => ({
  f: (p) => max(y0 - p.y, p.y - y1, x0 - p.x, p.x - x1, 4 - p.z),
  mat,
});

/* optiques communes : phares étirés, feux ordinaires */
const slim = (over = {}) => ({
  pts: [[0.6, -2.5], [0.58, -1.35], [1.0, -0.7], [1.32, -0.5], [1.3, -0.9], [1.08, -2.5]], // prettier-ignore
  eyes: [
    [0.96, -1.65, 0.62],
    [0.78, -1.8, 0.52],
  ],
  lines: [[MAT.lamp, 0.24, [0.62, -2.35], [0.62, -1.45], [0.95, -0.95], [1.2, -0.75]]],
  ...over,
});
const claws = {
  pts: [[0.42, -3.1], [0.42, -1.5], [1.28, -1.1], [1.26, -2.9]], // prettier-ignore
  mat: MAT.black,
  lines: [0.56, 0.72, 0.88]
    .map((t) => [MAT.tail, 0.55, [t + 0.09, -1.6], [t, -2.75]])
    .concat([
      [MAT.tail, 0.3, [1.0, -1.7], [1.1, -1.65], [1.2, -1.6]],
      [MAT.signal, 0.3, [1.02, -2.6], [1.1, -2.55], [1.18, -2.5]],
    ]),
};
const fangs = (z = 10.6) => [MAT.lamp, 0.42, 0.07, [z - 0.5, 7.4], [z - 0.1, 6], [z + 0.2, 4.6]];

const clio = {
  nF: 4.6,
  nR: 4.8,
  ridge: 0.3,
  leanF: 1.6,
  tumble: 0.38,
  kick: 1.9, // ligne de vitres qui remonte
  rr: 0.19,
  noRearHandle: true, // poignée arrière cachée dans le montant
  xB: 0.485,
  xC: 0.25,
  quarter: 3.4,
  slant: 0.25,
  crease: 0.5,
  lamp: {
    pts: [[0.55, -2.5], [0.62, -2.95], [1.02, -2.7], [1.36, -0.8], [1.34, -0.5], [0.95, -0.75], [0.55, -1.35]], // prettier-ignore
    eyes: [
      [0.92, -1.75, 0.72],
      [0.74, -2.05, 0.55],
    ],
    lines: [[MAT.lamp, 0.26, [0.6, -2.55], [0.6, -1.5], [0.8, -1.15], [1.05, -0.95], [1.28, -0.75]]],
  },
  tailLamp: {
    pts: [[0.62, -3.6], [0.68, -1.4], [1.0, -0.8], [1.3, -0.9], [1.3, -1.6], [1.12, -3.9]], // prettier-ignore
    parts: [
      { pts: [[0.7, -3.3], [0.71, -2.8], [0.94, -2.85], [0.94, -3.4]], mat: MAT.reverse }, // prettier-ignore
    ],
    lines: [[MAT.tailDark, 0.14, [0.7, -2.4], [0.95, -2.35], [1.2, -2.2]]],
  },
  cuts: () => [mouth(7.75, 0.8, 7.4, 0.7, MAT.black), mouth(3.95, 0.8, 7.4, 0.7)],
  bumper: [MAT.plastic, 0, 4.6],
  frontBars: () => [[MAT.chrome, 0.22, 0.1, [6.8, 7.75], [4, 7.75], [1.6, 7.75]], ...slats([3.9], 7.1)],
  badge: ['diamond', 1.25, 7.75, 11.6],
  rim: 'twin5',
};
const suv = {
  nF: 5.4,
  nR: 5.6,
  leanR: 0.5,
  tailR: 0.6,
  sill: 3.1,
  chin: 2.8,
  heel: 3.4,
  wheelR: 5,
  tyreW: 3.3,
  flare: 0.4,
  crease: 0.55,
  xB: 0.49,
  xC: 0.25,
  quarter: 3,
  kick: 0.6,
  tumble: 0.3,
  tailLamp: claws,
  lamp: slim({ pts: [[0.62, -2.4], [0.62, -1.3], [1.28, -0.7], [1.34, -1.1], [1.05, -2.5]] }), // prettier-ignore
  plateF: 6.4,
  plateR: 8.6,
  badge: ['shield', 1.1, 9.4, 12.6],
  rim: 'twin5dark',
};
const p308 = {
  leanF: 1.3,
  rr: 0.22, // toit qui file jusqu'au hayon
  wr: 0.03,
  crease: 0.75,
  xB: 0.48,
  xC: 0.245,
  quarter: 2.6,
  kick: 1.1,
  slant: 0.3,
  lamp: slim({ pts: [[0.6, -2.3], [0.58, -1.35], [1.1, -0.7], [1.38, -0.5], [1.32, -0.95], [1.05, -2.3]] }), // prettier-ignore
  tailLamp: claws,
  cuts: () => [
    shaped([[0, 8.3], [6.6, 8.1], [7.6, 6.6], [6.4, 4.5], [0, 4.3]], MAT.plastic, { r: 0.4 }), // prettier-ignore
    shaped([[9.6, 5], [11.6, 5.4], [11.2, 3.8], [9.2, 3.8]]), // prettier-ignore
  ],
  bumper: [MAT.plastic, 0, 4.9],
  frontBars: () => [fangs(), ...slats([7.6, 6.95, 4.95], 6.4, MAT.chrome, 0.16)],
  badge: ['shield', 1.05, 7.3, 12],
  plateF: 5.6,
  rim: 'alloy5dark',
};
const sporty = {
  chin: 1.7,
  sill: 2.1,
  heel: 2.4,
  wheelR: 4.5,
  tyreW: 3.5,
  rimK: 0.78,
  flare: 0.6,
  handles: MAT.paint,
};
const supercar = {
  ...sporty,
  wheelR: 4.45,
  archGap: 0.55,
  rimK: 0.8,
  tyreW: 4,
  doors: 3,
  noBumpers: true,
  noWipers: false,
  tumble: 0.6,
  cabF: 3.2,
  cabR: 2.6,
  crown: 1.1,
  roofCrown: 0.6,
  roofR: 1.1,
  antenna: false,
  noDitch: true,
  noBench: true,
  pillarA: 0.7,
  mirrorX: 4.5,
  mirrorY: 1.7,
  hatchW: 0.62,
  plateR: 5.2,
  plateF: 0,
  wedge: 0.6,
};
/** Persiennes du capot moteur, sur la partie pleine de la pente arrière. */
const louvres = (C, n = 5, half = 0.52, high = 0.72) => {
  for (let i = 0; i < n; i++) {
    const y = lerp(C.tail + 0.7, C.tail + (C.roofY - C.tail) * high, i / (n - 1));
    C.house.strip(
      C.solid,
      [half, half * 0.5, 0].map((z) => C.house.find((p) => p.z, z * C.wb, (p) => p.y, y, 0, C.planH.rear)), // prettier-ignore
      0.75,
      MAT.plastic,
      0.16,
    );
  }
};
/** Prise d'air derrière la porte. */
const intake = (x, y, w, h, lean = 0.5) => ({
  f: (p) => {
    const dy = p.y - y,
      dx = p.x - x - dy * lean;
    return every(0.8, abs(dx) - w * (1 - 0.35 * (dy / h)), abs(dy) - h, 5 - p.z);
  },
  mat: MAT.under,
  depth: 0.9,
  rim: MAT.black,
});

const STYLES = {
  clio,
  twingo: {
    nF: 4.6,
    nR: 5,
    doors: 3,
    xB: 0.36,
    quarter: 2.8,
    leanF: 1.9,
    noseR: 2.6,
    crown: 1.3,
    crease: 0.12,
    tumble: 0.3,
    fender: 0.7,
    fa: 0.83,
    ra: 0.15,
    wheelR: 4.1,
    rimK: 0.64,
    mirrorX: 5,
    lamp: {
      pts: [[0.5, -2.1], [0.54, -0.9], [0.68, -0.2], [0.84, -0.2], [0.98, -0.9], [1.02, -2.1]], // prettier-ignore
      r: 0.45,
      bucket: MAT.bucket,
      eyes: [[0.76, -1.2, 1.05]],
    },
    tailLamp: {
      pts: [[0.8, -3.6], [0.8, -1.2], [1.06, -1.1], [1.08, -3.6]], // prettier-ignore
      r: 0.4,
      parts: [{ pts: [[0.82, -2.6], [0.82, -2.0], [1.08, -2.0], [1.08, -2.6]], mat: MAT.signal }], // prettier-ignore
    },
    bumper: [MAT.grey, 6.4, 7],
    sideBars: [[MAT.grey, 1.1, 0.08, 0.29, 0.7, 6.1]],
    cuts: () => [mouth(4.6, 0.6, 5.5, 0.5)],
    badge: ['diamond', 1, 8.1, 12.4],
    plateF: 6.1,
    plateR: 9,
    rim: 'cover9',
  },
  r5: {
    nF: 6,
    nR: 6.2,
    leanF: 1.3,
    noseR: 1.4,
    tumble: 0.34,
    crease: 0.3,
    xB: 0.5,
    xC: 0.27,
    quarter: 5.2,
    slant: 0.55,
    wheelR: 4.6,
    lamp: {
      pts: [[0.5, -3.4], [0.5, -1.1], [1.02, -1.0], [1.12, -1.4], [1.1, -3.2]], // prettier-ignore
      r: 0.35,
      eyes: [
        [0.7, -2.2, 0.66],
        [0.9, -2.2, 0.66],
      ],
      lines: [[MAT.lamp, 0.28, [0.53, -1.2], [0.8, -1.15], [1.03, -1.2], [1.06, -2.2], [1.03, -3.1], [0.8, -3.2], [0.53, -3.25], [0.53, -1.2]]], // prettier-ignore
    },
    tailLamp: {
      pts: [[0.92, -6.2], [0.92, -1.2], [1.06, -1.1], [1.08, -6.0]], // prettier-ignore
      lines: [[MAT.tailDark, 0.16, [0.93, -3.6], [1.06, -3.6]], [MAT.signal, 0.5, [0.94, -4.6], [1.06, -4.6]]], // prettier-ignore
    },
    cuts: () => [
      mouth(4.5, 1, 9.4, 0.5, MAT.plastic),
      { f: onRear(slot(6.2, 1.2, 8.6, 0.6)), mat: MAT.black, depth: 0.2, rim: MAT.black },
    ],
    bumper: [MAT.plastic, 3.6, 4.6],
    frontBars: () => slats([4.8, 4.1], 9),
    dressOnce: (C) => {
      const p = C.deck.at(...Object.values(C.deck.find((q) => q.x, C.xwf + 7, (q) => q.z, 3.4, 0.6, 0.95))); // prettier-ignore
      for (let i = 0; i < 5; i++)
        C.solid.box(p.x + 2 - i * 0.95, p.y + 0.06, -p.z, 0.6, 0.2, 2.4, 0.08, i ? MAT.black : MAT.plate);
    },
    dress: (C) => lip(C, 0.4, 3, MAT.black),
    badge: ['diamond', 1.15, 7.4, 11.4],
    plateF: 6,
    plateR: 6.2,
    rim: 'star',
  },
  p206: {
    nF: 4.7,
    nR: 4.2,
    leanF: 2,
    noseR: 2.2,
    crease: 0.22,
    crown: 1.2,
    doors: 3,
    quarter: 5.6,
    slant: 0.6,
    kick: 0.7,
    xB: 0.38,
    lamp: {
      pts: [[0.68, -2.7], [0.66, -2.1], [0.95, -0.9], [1.42, 0.05], [1.44, -0.3], [1.2, -1.7], [0.9, -2.9]], // prettier-ignore
      bucket: MAT.bucket,
      r: 0.15,
      eyes: [
        [0.86, -2.05, 0.62],
        [1.03, -1.4, 0.55],
      ],
      lines: [[MAT.signal, 0.5, [1.18, -1.0], [1.3, -0.6]]],
    },
    tailLamp: {
      pts: [[0.76, -3.9], [0.84, -1.0], [1.24, -0.7], [1.1, -2.6], [1.02, -4.1]], // prettier-ignore
      parts: [
        { pts: [[0.8, -2.7], [0.82, -2.1], [1.12, -2.0], [1.08, -2.7]], mat: MAT.signal }, // prettier-ignore
        { pts: [[0.77, -3.5], [0.79, -2.9], [0.95, -2.9], [0.95, -3.5]], mat: MAT.reverse }, // prettier-ignore
      ],
    },
    cuts: () => [
      shaped([[0, 6.7], [6, 6.5], [8.4, 5.2], [7.4, 3.6], [0, 3.4]], MAT.plastic, { r: 0.5 }), // prettier-ignore
      shaped([[10, 4.9], [11.4, 5.2], [11, 3.9], [9.8, 3.8]]), // prettier-ignore
    ],
    frontBars: () => [...slats([5.9, 4.1], 7), across(6.9, 6, MAT.paint, 0.5, 0.12, 6.6)],
    sideBars: [[MAT.plastic, 0.7, 0.1, 0.29, 0.7, 7.4]],
    badge: ['shield', 1.05, 8, 11.8],
    plateF: 5,
    plateR: 8.6,
    rim: 'alloy5',
  },
  p308,
  bac: { ...p308, privacyRear: true, antenna: true, dressOnce: (C) => magnetic(C, 1, C.roofY - 0.2) },
  sandero: {
    nF: 5,
    nR: 5.2,
    sill: 3,
    chin: 2.7,
    leanF: 1.2,
    // la Stepway : hayon droit, barres de toit et ailes en plastique brut
    wr: 0.03,
    rr: 0.09,
    flares: '#202225',
    dress: (C) => rails(C),
    crease: 0.45,
    xB: 0.485,
    xC: 0.25,
    quarter: 3,
    lamp: slim({
      pts: [[0.62, -2.9], [0.6, -1.1], [1.0, -0.7], [1.24, -0.8], [1.16, -2.0], [1.0, -2.9]], // prettier-ignore
      eyes: [[0.92, -1.8, 0.75]],
      lines: [[MAT.lamp, 0.3, [0.64, -1.9], [0.78, -1.85]], [MAT.lamp, 0.24, [0.66, -1.25], [0.78, -1.85], [0.66, -2.6]]], // prettier-ignore
      bucket: MAT.bucket,
    }),
    tailLamp: {
      pts: [[0.72, -3.7], [0.72, -1.2], [1.2, -1.0], [1.12, -3.7]], // prettier-ignore
      parts: [{ pts: [[0.74, -2.7], [0.74, -2.1], [1.15, -2.1], [1.13, -2.7]], mat: MAT.reverse }], // prettier-ignore
    },
    cuts: () => [mouth(8.3, 0.95, 7.4, 0.4), mouth(4.2, 0.9, 8, 0.6)],
    frontBars: () => [
      ...slats([8.8, 8.3, 7.8], 7, MAT.chrome, 0.16),
      [MAT.chrome, 0.7, 0.05, [2.2, 8.3], [0, 8.3]],
      ...slats([4.2], 7.6),
    ],
    bumper: [MAT.plastic, 3.9, 5.2],
    sideBars: [[MAT.plastic, 0.9, 0.09, 0.29, 0.7, 5.2]],
    badge: ['disc', 0.7, 0, 11.8],
    handles: MAT.plastic,
    mirrorMat: MAT.plastic,
    rim: 'cover',
    rimK: 0.66,
  },
  espace: {
    nF: 4.6,
    nR: 6.5,
    cabR: 6.5,
    leanR: 0.3,
    tailR: 0.4,
    sill: 2.8,
    leanF: 1.2,
    noseR: 1.6,
    crown: 0.7,
    crease: 0.35,
    xB: 0.565,
    xC: 0.33,
    quarter: 2.2,
    fa: 0.83,
    ra: 0.17,
    tumble: 0.26,
    wheelR: 4.9,
    camber: 1.1,
    bowF: 0.5,
    mirrorX: 8.5,
    lamp: slim({
      pts: [[0.55, -3], [0.55, -1.5], [1.0, -0.8], [1.34, -0.5], [1.3, -1.3], [1.02, -3.1]], // prettier-ignore
      eyes: [
        [0.9, -2, 0.8],
        [0.7, -2.2, 0.6],
      ],
    }),
    tailLamp: {
      pts: [[0.84, -7], [0.88, -0.9], [1.08, -0.7], [1.08, -6.8]], // prettier-ignore
      parts: [{ pts: [[0.84, -5.2], [0.84, -4], [1.1, -4], [1.1, -5.2]], mat: MAT.signal }], // prettier-ignore
    },
    cuts: () => [mouth(8.3, 0.7, 7.4, 0.5, MAT.black), mouth(4.2, 0.9, 8.5, 0.6)],
    frontBars: () => [across(8.3, 7.2, MAT.chrome, 0.22, -0.2), ...slats([4.2], 8)],
    bumper: [MAT.plastic, 3.8, 5.4],
    sideBars: [[MAT.plastic, 1, 0.09, 0.29, 0.7, 6]],
    // vitre de custode du troisième rang
    houseCuts: (C) => {
      const f = (p) =>
        every(0.8, p.cr + 2.6, p.y - (p.top - 0.6), p.e + 1.2 - p.y, p.x - C.X(0.2) - (p.y - C.belt) * 0.1);
      return [{ f, mat: MAT.rubber, inner: [{ f: (p) => f(p) + 0.25, mat: MAT.farGlass }] }];
    },
    dress: (C) => rails(C),
    badge: ['diamond', 1.2, 8.4, 12.4],
    plateF: 5.9,
    plateR: 9.4,
    rim: 'multi10',
  },
  police: {
    ...suv,
    badge: ['shield', 1.1, 9.4, 0],
    cuts: (C) => [
      shaped([[0, 9.9], [7.4, 9.9], [8.6, 7.8], [7.2, 5.3], [0, 5.1]], MAT.plastic, { r: 0.4 }), // prettier-ignore
      flankBand(8.1, 11.2, MAT.policeBlue, -C.L * 0.42, C.fa - 2),
      flankBand(11.2, 11.8, MAT.policeRed, -C.L * 0.42, C.fa - 2),
    ],
    bumper: [MAT.plastic, 0, 5.4],
    frontBars: () => [fangs(11), ...slats([9.1, 8.3, 5.8], 7, MAT.chrome, 0.18)],
    handles: MAT.policeBlue,
    rim: 'alloy5',
    dress: (C) => rails(C),
    dressOnce: (C) => {
      sideText(C, 'POLICE', -3.2, 9.6, 2, MAT.white, 0.42);
      lightbar(C, -1, C.roofY);
      const m = frameOn(C.shell, rearOf(C, 0, 13.6), 0.1);
      C.solid.within(m, () => lettering(C.solid, 'POLICE', 1.5, 0.32, MAT.policeBlue));
    },
  },
  p3008: {
    ...suv,
    chromeLine: true,
    cuts: () => [
      shaped([[0, 9.7], [7.6, 9.8], [8.8, 7.8], [7.2, 5.3], [0, 5.1]], MAT.plastic, { r: 0.4 }), // prettier-ignore
      shaped([[10.4, 5.6], [12.4, 6], [12, 4.4], [10, 4.4]]), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 5.4],
    frontBars: () => [fangs(11), ...slats([9.1, 8.4, 7.7, 5.8], 7.4, MAT.chrome, 0.2)],
    dress: (C) => rails(C, MAT.steel),
  },
  c5: {
    nF: 4.4,
    nR: 4.6,
    leanF: 1.5,
    crease: 0.5,
    crown: 1.1,
    chromeLine: true,
    xB: 0.475,
    xC: 0.27,
    quarter: 2.4,
    slant: -0.35,
    rearSide: 1.2,
    ra: 0.19,
    wheelR: 4.5,
    lamp: slim({
      pts: [[0.62, -2.6], [0.62, -1.5], [0.98, -0.6], [1.46, 0.1], [1.42, -0.5], [1.06, -2.5]], // prettier-ignore
      eyes: [
        [0.9, -1.65, 0.7],
        [0.74, -1.95, 0.55],
      ],
      bucket: MAT.bucket,
    }),
    tailLamp: {
      pts: [[0.56, -2.4], [0.6, -1.0], [1.0, -0.8], [1.34, -0.7], [1.2, -2.0], [0.98, -3.6], [0.84, -2.6]], // prettier-ignore
      parts: [{ pts: [[0.6, -2.3], [0.6, -1.8], [0.84, -1.8], [0.84, -2.4]], mat: MAT.reverse }], // prettier-ignore
    },
    cuts: () => [mouth(7.7, 0.85, 6.8, 0.6), mouth(4.2, 0.9, 8.6, 0.7)],
    frontBars: () => [
      [MAT.chrome, 0.3, 0.1, [7.4, 8.3], [4, 8], [0.4, 8.6]],
      [MAT.chrome, 0.3, 0.1, [7.4, 7.3], [4, 7], [0.4, 7.6]],
      ...slats([4.2], 8),
    ],
    rearBars: () => [across(10.6, 6.4, MAT.chrome, 0.35)],
    sideBars: [[MAT.chrome, 0.3, 0.08, 0.29, 0.7, 4.6]],
    badge: ['chevrons', 1.1, 8.3, 11.8],
    plateR: 8.6,
    rim: 'multi10',
  },
  gti205: {
    nF: 7,
    nR: 7.5,
    leanF: 0.7,
    leanR: 0.7,
    noseR: 0.9,
    crease: 0.14,
    crown: 0.6,
    tumble: 0.36,
    hoodArc: 0.1,
    doors: 3,
    xB: 0.4,
    quarter: 3.2,
    slant: 0.35,
    wheelR: 4.1,
    rimK: 0.66,
    fa: 0.8,
    cabF: 7,
    cabR: 7,
    flares: '#17181a',
    lamp: {
      pts: [[0.55, -2.8], [0.55, -0.75], [0.98, -0.75], [1.0, -2.8]], // prettier-ignore
      r: 0.12,
      bucket: MAT.bucket,
      depth: 0.6,
      eyes: [[0.76, -1.75, 0.85]],
    },
    tailLamp: {
      pts: [[0.55, -3.6], [0.55, -1.2], [1.0, -1.2], [1.0, -3.6]], // prettier-ignore
      r: 0.12,
      parts: [
        { pts: [[0.8, -2.2], [0.8, -1.3], [1.0, -1.3], [1.0, -2.2]], mat: MAT.signal }, // prettier-ignore
        { pts: [[0.56, -2.2], [0.56, -1.3], [0.7, -1.3], [0.7, -2.2]], mat: MAT.reverse }, // prettier-ignore
      ],
      lines: [[MAT.black, 0.2, [0.56, -2.4], [0.8, -2.4], [1.0, -2.4]]],
    },
    cuts: () => [
      mouth(8.25, 1, 6.4, 0.2, MAT.under),
      { f: onRear(slot(9.6, 1.25, 6.4, 0.2)), mat: MAT.plastic },
    ],
    bumper: [MAT.plastic, 6.6, 6.6],
    sideBars: [[MAT.plastic, 1.3, 0.12, 0.3, 0.68, 6.2], [MAT.policeRed, 0.24, 0.16, 0.3, 0.68, 6.4]], // prettier-ignore
    frontBars: () => [
      ...slats([8.9, 8.4, 7.9, 7.5], 6.3, MAT.plastic, 0.22),
      across(6.35, 12, MAT.policeRed, 0.26, 0.1),
      [MAT.lamp, 1.1, 0.1, [8.6, 4.4], [6.8, 4.4]],
    ],
    rearBars: () => [across(6.35, 12, MAT.policeRed, 0.26, 0.1)],
    // custode noire à prises d'air, signe de la GTI
    houseCuts: (C) => {
      const f = (p) => every(0.4, p.x - C.X(0.17) - 0.1, p.cr + 2.2, p.y - p.top + 0.6, p.e + 0.9 - p.y);
      return [{ f, mat: MAT.plastic }];
    },
    dress: (C) => lip(C, 0.3, 3, MAT.plastic),
    badge: ['shield', 1, 8.3, 0],
    plateF: 4.5,
    plateR: 8.2,
    handles: MAT.plastic,
    mirrorMat: MAT.plastic,
    rim: 'turbine',
  },
  cliors: {
    ...clio,
    ...sporty,
    crease: 0.55,
    cuts: () => [
      mouth(7.55, 0.75, 7.4, 0.6, MAT.black),
      shaped([[0, 4.9], [8.4, 4.9], [9.6, 2.9], [0, 2.7]], MAT.plastic, { r: 0.4 }), // prettier-ignore
      shaped([[10.6, 4.9], [12, 5.2], [11.8, 3.2], [10.8, 3.1]]), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 4.9],
    frontBars: () => [...slats([4.2, 3.5], 8.6), across(2.9, 11, MAT.steel, 0.5, 0.35)],
    badge: ['diamond', 1.25, 7.55, 11.4],
    plateF: 5.8,
    dress: (C) => {
      lip(C, 0.8, 4.6, MAT.black);
      pipe(C, 6.4, 3.8, 0.9);
    },
    rim: 'twin5dark',
  },
  golfgti: {
    ...sporty,
    nF: 5.6,
    nR: 6,
    leanF: 1,
    leanR: 0.7,
    noseR: 1.4,
    crease: 0.55,
    tumble: 0.34,
    // hayon presque droit derrière un montant très large
    wr: 0.035,
    rr: 0.1,
    xB: 0.5,
    xC: 0.29,
    quarter: 8,
    slant: 0.5,
    lamp: slim({
      pts: [[0.56, -2.4], [0.56, -1.1], [1.08, -0.75], [1.26, -0.75], [1.2, -1.4], [1.04, -2.5]], // prettier-ignore
      eyes: [
        [0.72, -1.7, 0.66],
        [0.94, -1.7, 0.66],
      ],
    }),
    tailLamp: {
      pts: [[0.55, -3], [0.58, -1.3], [1.16, -1.1], [1.18, -2.2], [1.04, -3.2]], // prettier-ignore
      lines: [[MAT.tailDark, 0.22, [0.6, -2.2], [0.85, -2.1], [1.1, -2.0]]],
    },
    cuts: () => [
      mouth(8.5, 0.62, 7.6, 0.3, MAT.plastic),
      shaped([[0, 5], [9, 5], [11.4, 3.2], [0, 2.8]], MAT.plastic, { r: 0.4 }), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 4.4],
    frontBars: () => [
      across(7.72, 11.6, MAT.policeRed, 0.3, 0.06),
      ...slats([8.7, 8.3], 7.4, MAT.black),
      ...slats([4.4, 3.7], 9),
    ],
    badge: ['disc', 1.15, 8.6, 11.6],
    dress: (C) => {
      lip(C, 0.5, 3.6);
      pipe(C, 8, 3.5, 0.8);
    },
    rim: 'star',
  },
  meganers: {
    ...sporty,
    nF: 4.8,
    nR: 4,
    leanF: 1.8,
    crease: 0.6,
    ridge: 0.4,
    doors: 3,
    xB: 0.4,
    quarter: 4.6,
    slant: 0.5,
    kick: 1.6,
    rearLow: 1.4,
    lamp: slim({
      pts: [[0.62, -2.7], [0.58, -1.5], [1.0, -0.6], [1.44, -0.1], [1.36, -1.0], [1.04, -2.9]], // prettier-ignore
      eyes: [[0.92, -1.75, 0.7]],
      lines: [[MAT.lamp, 0.34, [0.86, -0.95], [0.66, -1.4], [0.64, -2.2], [0.8, -2.6], [1.0, -2.6]]],
    }),
    tailLamp: {
      pts: [[0.5, -2.8], [0.56, -1.4], [1.1, -0.9], [1.36, -1.0], [1.2, -2.4], [1.0, -3.2]], // prettier-ignore
      lines: [[MAT.tailDark, 0.2, [0.6, -2.4], [0.7, -1.7], [1.2, -1.4]]],
    },
    cuts: () => [
      mouth(7.2, 0.5, 6.6, 0.45, MAT.black),
      shaped([[0, 5.1], [9.6, 5.3], [11.6, 3], [0, 2.4]], MAT.plastic, { r: 0.4 }), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 5.4],
    frontBars: () => [...slats([4.4, 3.7], 9), across(2.7, 12, MAT.silver, 0.6, 0.35, 3.4)],
    dress: (C) => lip(C, 0.8, 4.8, MAT.black),
    dressOnce: (C) => pipe(C, 0, 3.8, 1.15),
    badge: ['diamond', 1.3, 7.3, 10.8],
    plateF: 5.6,
    plateR: 7.4,
    rim: 'multi10dark',
  },
  a110: {
    ...sporty,
    nF: 4.2,
    nR: 3.6,
    doors: 3,
    xB: 0.36,
    quarter: 1.8,
    slant: -0.55,
    leanF: 1.8,
    leanR: 1,
    noseR: 2,
    crown: 1.2,
    crease: 0.7,
    fender: 0.5,
    tumble: 0.5,
    cabF: 3.4,
    cabR: 3,
    antenna: false,
    noBench: true,
    roofR: 1.2,
    lamp: {
      pts: [[0.72, -1.9], [0.74, -0.9], [0.9, -0.3], [1.12, -0.3], [1.24, -1.0], [1.12, -2.2], [0.86, -2.4]], // prettier-ignore
      r: 0.5,
      bucket: MAT.bucket,
      eyes: [[0.98, -1.3, 1.0]],
    },
    tailLamp: {
      pts: [[0.5, -2.5], [0.52, -1.4], [1.1, -1.1], [1.22, -1.4], [1.16, -2.3], [1.0, -2.8]], // prettier-ignore
      lines: [[MAT.tailDark, 0.18, [0.6, -1.6], [0.86, -2.4]], [MAT.tailDark, 0.18, [0.6, -2.4], [0.86, -1.6]]], // prettier-ignore
    },
    cuts: () => [
      shaped([[0, 4.4], [7.6, 4.2], [9.4, 2.9], [0, 2.4]], MAT.plastic, { r: 0.4 }), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 4],
    frontBars: () => slats([3.6], 8),
    dress: (C) => {
      // antibrouillards ronds sous le capot, comme la berlinette
      const st = C.shell.find((p) => p.z, 5.6, (p) => p.y, 5.6, C.plan.front, 1); // prettier-ignore
      C.solid.within(frameOn(C.shell, st, 0.02), () => {
        C.solid.lathe(0, 0, 0, [[1.15, 0], [1.1, 0.4], [0.95, 0.4]], 16, MAT.chrome); // prettier-ignore
        C.solid.ball(0, 0, 0.1, 0.95, 0.95, 0.35, 12, MAT.lamp, 0);
      });
      // drapeau sous la custode
      ['#1d3f8f', '#f2f2f2', '#d10f1f'].forEach(
        (c, i) =>
        C.shell.strip(C.solid, [0, 1].map((k) => sideOf(C, C.X(0.3) + i * 0.8 + k * 0.8, 8.4)), 1.3, solid(c), 0.07), // prettier-ignore
      );
    },
    dressOnce: (C) => pipe(C, 0, 3.4, 1.1),
    plateF: 0,
    plateR: 6,
    rim: 'multi10',
  },
  m3: {
    ...sporty,
    nF: 5.2,
    nR: 5.2,
    leanF: 0.9,
    noseR: 1.5,
    crease: 0.65,
    crown: 1.2,
    ridge: 0.45,
    xB: 0.46,
    xC: 0.255,
    quarter: 2.8,
    slant: -0.3,
    rearSide: 1.3,
    ra: 0.19,
    pillarA: 0.8,
    lamp: slim({
      pts: [[0.44, -2.6], [0.44, -1.4], [0.9, -0.85], [1.26, -0.75], [1.2, -1.4], [1.0, -2.4]], // prettier-ignore
      eyes: [
        [0.62, -1.95, 0.6],
        [0.84, -1.75, 0.6],
      ],
      lines: [[MAT.lamp, 0.26, [0.52, -1.5], [0.5, -2.4], [0.72, -2.45]], [MAT.lamp, 0.26, [0.76, -1.25], [0.74, -2.3], [0.96, -2.3]]], // prettier-ignore
    }),
    tailLamp: {
      pts: [[0.52, -2.4], [0.52, -1.4], [1.12, -1.0], [1.28, -1.2], [1.16, -2.4], [0.98, -3.2], [0.9, -2.5]], // prettier-ignore
      lines: [[MAT.tailDark, 0.2, [0.58, -2.0], [0.94, -1.95], [1.02, -2.7]]],
    },
    cuts: (C) => [
      shaped([[0.8, 8.1], [3.7, 8.2], [4.3, 7.2], [3.5, 3.7], [1.4, 3.7], [0.8, 5.5]], MAT.under, { r: 0.35, rim: MAT.chrome }), // prettier-ignore
      shaped([[6.4, 5], [11.6, 5.8], [12, 3.2], [6, 2.9]]), // prettier-ignore
      intake(C.fa - C.arch - 1.6, 8, 0.7, 0.9, 0.3),
    ],
    bumper: [MAT.plastic, 0, 4.9],
    frontBars: () => [
      ...[7.9, 7.1, 6.3, 5.5, 4.7].map((y) => [MAT.black, 0.22, -0.3, [4.3, y], [2.5, y], [0.8, y]]),
      across(2.6, 11, MAT.black, 0.6, 0.35),
    ],
    dress: (C) => {
      pipe(C, 6.2, 3.7, 0.85);
      pipe(C, 8.4, 3.7, 0.85);
      C.solid.box(
        -C.L / 2 + 2.2,
        C.edge(-C.L / 2) + 0.35,
        C.hw * 0.36,
        1.8,
        0.5,
        C.hw * 0.78,
        0.2,
        MAT.black,
      );
    },
    badge: ['roundel', 0.85, 8.75, 11.8],
    plateF: 0,
    plateR: 8.6,
    rim: 'twin5dark',
  },
  rs6: {
    ...sporty,
    nF: 5.6,
    nR: 5.6,
    leanF: 0.9,
    crease: 0.6,
    wedge: 0.9,
    flare: 0.8,
    xB: 0.49,
    xC: 0.27,
    quarter: 2.2,
    slant: 0.5,
    camber: 1.1,
    wheelR: 4.9,
    chromeLine: true,
    lamp: slim({
      pts: [[0.68, -2.5], [0.62, -1.3], [1.2, -0.8], [1.3, -1.1], [1.06, -2.5]], // prettier-ignore
      eyes: [
        [0.8, -1.8, 0.5],
        [0.94, -1.75, 0.5],
        [1.06, -1.7, 0.45],
      ],
      lines: [[MAT.lamp, 0.3, [0.68, -1.45], [0.95, -1.15], [1.2, -0.98]]],
    }),
    tailLamp: {
      pts: [[0, -2.2], [0, -1.7], [0.7, -1.7], [1.24, -1.2], [1.24, -2.2], [0.7, -2.9], [0.55, -2.2]], // prettier-ignore
      r: 0.12,
      lines: [[MAT.tailDark, 0.16, [0.7, -2.3], [0.95, -2.1], [1.16, -1.9]]],
    },
    cuts: () => [
      shaped([[0, 9], [6.6, 9], [7.8, 7.2], [6.4, 3.4], [0, 3.2]], MAT.under, { r: 0.35 }), // prettier-ignore
      shaped([[8.6, 6], [12.4, 6.6], [12.2, 3.3], [8, 3]]), // prettier-ignore
    ],
    bumper: [MAT.plastic, 0, 5.2],
    frontBars: () => slats([8.3, 7.6, 6.9, 6.2, 5.5, 4.8, 4.1], 7, MAT.black, 0.22),
    dress: (C) => {
      rails(C, MAT.black);
      lip(C, 0.3, 3.4);
      pipe(C, 8.8, 3.7, 1.15, MAT.darkAlloy);
    },
    badge: ['rings', 0.75, 7.8, 12.6, 0.6],
    plateF: 5.2,
    plateR: 8.4,
    rim: 'multi10dark',
  },
  p911: {
    ...supercar,
    nF: 4.1,
    nR: 3.4,
    leanF: 1.6,
    leanR: 1.4,
    noseR: 2.2,
    tailR: 2,
    crown: 0.5,
    fender: 1.1,
    crease: 0.12,
    flare: 1,
    noHatch: true,
    xB: 0.4,
    quarter: 1.6,
    slant: -0.9,
    tumble: 0.55,
    fa: 0.82,
    ra: 0.17,
    lamp: {
      pts: [[0.86, -1.6], [0.84, -0.8], [0.96, -0.1], [1.12, -0.05], [1.24, -0.7], [1.22, -1.6], [1.04, -2.3]], // prettier-ignore
      r: 0.55,
      bucket: MAT.bucket,
      eyes: [[1.04, -1.05, 1.1]],
    },
    tailLamp: {
      pts: [[0, -2.35], [0, -1.95], [0.8, -1.95], [1.22, -1.5], [1.24, -2.2], [0.8, -2.8], [0.6, -2.35]], // prettier-ignore
      r: 0.12,
    },
    cuts: () => [
      shaped([[5.4, 4.9], [11.2, 5.6], [11.6, 3.4], [5, 3.1]]), // prettier-ignore
      mouth(3.3, 0.5, 4.2, 0.3),
    ],
    bumper: [MAT.plastic, 0, 4.1],
    frontBars: () => [[MAT.lamp, 0.24, 0.06, [11, 5.9], [8.6, 5.7], [6, 5.5]]],
    dress: (C) => {
      louvres(C, 4, 0.42);
      C.solid.box(-C.L / 2 + 3, C.edge(-C.L / 2) + 0.45, C.hw * 0.34, 3.4, 0.8, C.hw * 0.76, 0.35, MAT.paint);
      pipe(C, 5.4, 3.3, 0.85);
      pipe(C, 7.4, 3.3, 0.85);
    },
    badge: ['crest', 0.62, 8.35, 0],
    rim: 'star',
  },
  ferrari: {
    ...supercar,
    nF: 4.4,
    nR: 4.6,
    leanF: 2.4,
    noseR: 1.5,
    crease: 0.9,
    fender: 0.9,
    flare: 0.9,
    xB: 0.41,
    quarter: 2.2,
    slant: -0.7,
    lamp: {
      pts: [[0.78, -1.5], [0.78, -1.0], [1.05, -0.2], [1.36, 0.3], [1.34, -0.1], [1.12, -1.3]], // prettier-ignore
      r: 0.12,
      eyes: [
        [0.98, -0.85, 0.42],
        [1.1, -0.6, 0.42],
      ],
      lines: [[MAT.lamp, 0.24, [0.82, -1.25], [1.0, -1.15], [1.14, -1.0]]],
    },
    tailLamp: {
      pts: [[0.4, -3.4], [0.4, -1.4], [1.12, -1.2], [1.14, -3.2]], // prettier-ignore
      mat: MAT.under,
      eyes: [
        [0.88, -2.25, 1.0],
        [0.6, -2.3, 1.0],
      ],
    },
    cuts: (C) => [
      shaped([[0, 4.6], [7, 4.4], [8.6, 2.7], [0, 2.1]], MAT.under, { r: 0.3 }), // prettier-ignore
      shaped([[9.4, 5.6], [12.2, 6.2], [12.4, 3.2], [9.2, 2.9]], MAT.under), // prettier-ignore
      intake(C.ra + C.arch + 3.2, 7.6, 1.6, 1.9, 0.6),
    ],
    bumper: [MAT.plastic, 0, 4.8],
    frontBars: () => [across(3.4, 8, MAT.black, 0.3, -0.2)],
    dress: (C) => {
      louvres(C, 5);
      wing(C, 1.1);
    },
    dressOnce: (C) => {
      pipe(C, 2.2, 6.4, 1.2, MAT.darkAlloy);
      pipe(C, -2.2, 6.4, 1.2, MAT.darkAlloy);
    },
    badge: ['crest', 0.7, 5.9, 0],
    plateR: 4,
    rim: 'star',
  },
  lambo: {
    ...supercar,
    doorUp: true, // portières en élytre
    nF: 7,
    nR: 8,
    cabF: 3,
    noWipers: true,
    cabR: 4,
    leanF: 3,
    noseR: 0.7,
    tailR: 0.5,
    crown: 0.7,
    crease: 1.1,
    flare: 1.1,
    tumble: 0.75,
    xB: 0.42,
    quarter: 1.6,
    slant: -1.1,
    ridge: 0.5,
    lamp: {
      pts: [[0.7, -1.5], [0.86, -0.6], [1.22, -0.2], [1.3, -0.5], [1.0, -1.5]], // prettier-ignore
      r: 0.08,
      eyes: [[0.92, -1.05, 0.38]],
      lines: [[MAT.lamp, 0.24, [0.84, -1.35], [0.98, -0.9], [1.2, -0.45]], [MAT.lamp, 0.24, [0.98, -0.9], [0.82, -0.75]]], // prettier-ignore
    },
    tailLamp: {
      pts: [[0.36, -3], [0.44, -1.3], [1.06, -1.1], [1.06, -2.8]], // prettier-ignore
      r: 0.08,
      mat: MAT.under,
      lines: [
        [MAT.tail, 0.42, [0.5, -2.7], [0.6, -2.0], [0.52, -1.4]],
        [MAT.tail, 0.42, [0.6, -2.0], [0.76, -2.0], [0.84, -1.4]],
        [MAT.tail, 0.42, [0.76, -2.0], [0.86, -2.7]],
        [MAT.tail, 0.36, [0.9, -2.0], [1.04, -2.0]],
      ],
    },
    cuts: (C) => [
      shaped([[2.4, 5], [11.4, 5.6], [13.2, 2.5], [4.4, 1.9]], MAT.under, { r: 0.1 }), // prettier-ignore
      intake(C.ra + C.arch + 3.6, 6.8, 2.6, 2.3, 0.9),
      { f: (p) => p.y - 3.9, mat: MAT.under },
    ],
    bumper: [MAT.under, 0, 5.4],
    frontBars: () => [
      [MAT.black, 0.4, -0.2, [12.4, 3.6], [8, 3.4], [4, 3.3]],
      [MAT.paint, 0.5, 0.3, [13, 2.4], [8, 2], [3.4, 1.9]],
    ],
    dress: (C) => {
      louvres(C, 3, 0.5, 0.42);
      wing(C, 3.2);
    },
    dressOnce: (C) => pipe(C, 0, 5, 1.5, MAT.darkAlloy),
    badge: ['crest', 0.6, 5.6, 0],
    plateR: 7.6,
    rim: 'twin5dark',
  },
  chiron: {
    ...supercar,
    nF: 4.4,
    nR: 4,
    leanF: 1.4,
    noseR: 2,
    crease: 0.2,
    fender: 0.8,
    flare: 0.8,
    tumble: 0.5,
    xB: 0.42,
    quarter: 1.4,
    slant: -0.7,
    lamp: {
      pts: [[0.62, -1.7], [0.64, -0.8], [1.2, -0.4], [1.3, -0.8], [1.2, -1.6]], // prettier-ignore
      r: 0.12,
      eyes: [
        [0.72, -1.25, 0.42],
        [0.85, -1.2, 0.42],
        [0.98, -1.12, 0.42],
        [1.11, -1.05, 0.42],
      ],
      lines: [],
    },
    tailLamp: { pts: [[0, -2.2], [0, -1.85], [1.18, -1.6], [1.18, -2.0]], r: 0.1 }, // prettier-ignore
    // arrière sombre, séparé de l'avant par le grand C chromé du flanc
    cuts: (C) => {
      const cx = C.X(0.41),
        curve = (p) => hypot(p.x - cx, p.y - 7) - 4.6;
      return [
        shaped([[0, 8], [1.7, 7.8], [2.5, 6.6], [2.3, 2.9], [0, 2.7]], MAT.under, { r: 0.35, rim: MAT.chrome }), // prettier-ignore
        shaped([[5.2, 5], [12, 5.6], [12.2, 3.2], [5, 2.8]]), // prettier-ignore
        { f: (p) => max(p.x - cx, -curve(p), 5 - p.z), mat: MAT.under },
        { f: onRear((p) => max(p.y - 9.4, p.x - C.ra)), mat: MAT.under },
        { f: (p) => p.x - C.X(0.3), mat: MAT.black },
      ];
    },
    deckCuts: (C) => [{ f: (p) => p.x - C.X(0.3), mat: MAT.black }],
    dress: (C) => {
      louvres(C, 3, 0.4);
      const arc = Array.from({ length: 15 }, (_, i) => {
        const a = lerp(0.3, 0.74, i / 14) * PI * 2 - PI * 0.04;
        return sideOf(C, C.X(0.41) + 4.6 * Math.cos(a), max(2.8, 7 + 4.6 * Math.sin(a)));
      });
      C.shell.strip(C.solid, arc, 0.5, MAT.chrome, 0.1);
    },
    dressOnce: (C) => {
      // arête chromée, du toit au moteur
      const crest = [
        ...[0.8, 0.65, 0.5, 0.35, 0.2].map((s) => C.roof.at(s, 1)),
        ...[0.95, 0.75, 0.5, 0.3].map((t) => C.house.at(0, t)),
      ].map((p) => [p.x, p.y + 0.1, 0]);
      C.solid.tube(crest, 0.25, 6, MAT.chrome);
      for (const z of [-3, -1, 1, 3]) pipe(C, z, 4, 0.95, MAT.darkAlloy);
    },
    badge: ['oval', 0.55, 7.4, 0],
    plateR: 6.4,
    rim: 'multi10',
  },
  /** 2 CV : caisse étroite, ailes séparées, phares sur l'aile, capot nervuré, toit en toile. */
  deuxcv: {
    wr: 0.07,
    rr: 0.24,
    rf: 0.55,
    wf: 0.665,
    belt: 10,
    nose: 7.2,
    tail: 11.4,
    roof: 17.5,
    bodyW: 0.76,
    nF: 2.7,
    nR: 3.4,
    cabF: 6,
    cabR: 3.4,
    flare: 0,
    crease: 0,
    upper: 1.2,
    crown: 1.7,
    noseR: 1.8,
    leanF: 1.4,
    leanR: 1.6,
    tailR: 1.6,
    camber: 1.4,
    roofCrown: 1.1,
    roofR: 1.2,
    tumble: 0.22,
    bowF: 0.2,
    sill: 3.4,
    chin: 4.4,
    heel: 4,
    sillH: 0.2,
    xB: 0.485,
    xC: 0.28,
    quarter: 1.6,
    roofCol: '#3f3d3a',
    wheelR: 4.2,
    tyreW: 1.9,
    rimK: 0.62,
    rim: 'tole',
    fa: 0.83,
    ra: 0.17,
    archGap: -9, // pas de découpe : la caisse est en retrait des roues
    wheelZ: 9.9,
    noDitch: true,
    noBumpers: true,
    antenna: false,
    handles: MAT.chrome,
    handleY: 3,
    mirrorMat: MAT.chrome,
    plateF: 0,
    plateR: 7.6,
    trim: MAT.paint,
    cuts: () => [
      shaped([[0, 9.2], [2, 8.9], [2.7, 7], [2.2, 5.4], [0, 5.2]], MAT.silver, { r: 0.5, rim: MAT.chrome, depth: 0.25 }), // prettier-ignore
    ],
    frontBars: () => [6, 6.6, 7.2, 7.8, 8.4].map((y) => across(y, 2.4, MAT.under, 0.16, -0.15)),
    dress: (C) => {
      const { solid: mesh, fa, ra, rw, deck, L } = C,
        fender = (x, a0, a1, zi, zo, r) =>
          mesh.lathe(x, rw, 0, [[r + 0.2, zi], [r + 1.3, zi + 1.2], [r + 1.5, lerp(zi, zo, 0.5)], [r + 1.1, zo - 0.7], [r + 0.2, zo]], 18, MAT.paint, a0, a1); // prettier-ignore
      fender(fa, 0.15, PI + 0.35, 6.8, 12.4, rw + 0.6);
      fender(ra, -0.5, PI - 0.1, 7.2, 12.2, rw + 0.6);
      // l'aile arrière couvre le haut de la roue
      mesh.lathe(ra, rw, 0, [[rw + 1, 12.1], [rw * 0.72, 12.4]], 18, MAT.paint, 0.05, PI - 0.05); // prettier-ignore
      // phare sur sa tige, au-dessus de l'aile
      const at = new T.Matrix4().makeRotationY(PI / 2).setPosition(L / 2 - 6.2, 11.7, 7.4);
      mesh.within(at, () => {
        mesh.ball(0, 0, 0, 1.55, 1.55, 1.9, 14, MAT.paint);
        mesh.lathe(0, 0, 0, [[1.75, 0.9], [1.7, 1.5], [1.45, 1.5]], 18, MAT.chrome); // prettier-ignore
        mesh.ball(0, 0, 1.2, 1.45, 1.45, 0.75, 14, MAT.lamp);
      });
      mesh.tube([[L / 2 - 6.6, 11.4, 7.4], [L / 2 - 7.4, 10, 4]], 0.3, 6, MAT.plastic); // prettier-ignore
      // nervures du capot
      for (const z of [1.1, 2.3, 3.5])
        deck.strip(mesh, [0, 1, 2, 3, 4].map((i) => deck.find((p) => p.x, L / 2 - 13 + i * 2.2, (p) => p.z, z, 0.5, 1)), 0.26, MAT.seam, 0.05); // prettier-ignore
      // feux ronds
      mesh.within(new T.Matrix4().makeRotationY(-PI / 2).setPosition(-L / 2 + 1.7, 9.6, 6.9), () => {
        mesh.lathe(0, 0, 0, [[1.1, -0.6], [1.1, 0.35], [0.95, 0.4]], 14, MAT.plastic); // prettier-ignore
        mesh.ball(0, 0, 0.1, 0.95, 0.95, 0.5, 12, MAT.tail, 0);
        mesh.ball(0, -1.7, 0.1, 0.6, 0.6, 0.4, 10, MAT.signal, 0);
      });
      mesh.box(L / 2 - 9.2, 9.7, 10.4, 0.9, 0.8, 1.2, 0.3, MAT.signal);
    },
    dressOnce: ({ solid: mesh, L, roofY, xrr, xrf, wb }) => {
      for (const x of [L / 2 + 0.2, -L / 2 - 0.2])
        mesh.tube([[x - Math.sign(x) * 2, 5, -10.6], [x, 5, -8.4], [x, 5, 0], [x, 5, 8.4], [x - Math.sign(x) * 2, 5, 10.6]], 0.55, 8, MAT.silver); // prettier-ignore
      for (const y of [6.9, 7.9])
        mesh.tube([[L / 2 - 0.35, y - 0.6, -1.4], [L / 2 - 0.15, y, 0], [L / 2 - 0.35, y - 0.6, 1.4]], 0.18, 5, MAT.chrome); // prettier-ignore
      // plis de la capote
      for (let i = 0; i < 5; i++) {
        const x = lerp(xrr + 1, xrf - 1.5, i / 4);
        mesh.tube([[x, roofY - 1.5, -wb * 0.8], [x, roofY - 0.25, -wb * 0.4], [x, roofY, 0], [x, roofY - 0.25, wb * 0.4], [x, roofY - 1.5, wb * 0.8]], 0.22, 5, solid('#33312f', 0.95)); // prettier-ignore
      }
    },
  },
};

export { STYLES, across, kit, flankBand, lightbar, mouth, onFront, shaped, sideText, slats, slot };
