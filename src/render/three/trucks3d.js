// Poids lourds, blindés et barrage : cabine avancée tirée du générateur des voitures, châssis, caisse et benne
// posés derrière ; engins militaires à facettes planes. +x : l'avant.
import * as T from 'three';
import { mulberry } from '../../core/utils.js';
import { DETAIL, buildCar, groundShade, lerp, lettering, plate } from './carBody.js';
import { carve, flanges, sheet, shown, swing } from './carDoors.js';
import { mouth, slats } from './carStyles.js';
import { MOVE, MeshBuilder, SLOT, matter } from './meshBuilder.js';
import { MAT, solid } from './vehiclePalette.js';
import { blurDisc, tyreAndRim } from './wheels.js';

const { PI, abs, cos, max, sin } = Math;
const CAB = 26, // longueur de la cabine
  R = 6.9; // rayon des roues
const both = (mesh, fn) => {
  const from = mesh.mark();
  fn();
  mesh.mirror(from);
};
const rearFace = (x, y, z) => new T.Matrix4().makeRotationY(-PI / 2).setPosition(x, y, z);

/** Cabine de Renault Trucks : calandre haute, optiques dans le bouclier, marchepieds. */
const cabStyle = (m) => ({
  L: CAB,
  W: m.w,
  m,
  wr: 0.004,
  rr: 0.01,
  rf: 0.86,
  wf: 0.985,
  belt: 15.5,
  nose: 15,
  tail: m.bh - 1,
  roof: m.bh + 3,
  wedge: 0,
  glass: 0,
  nF: 6.5,
  nR: 14,
  cabF: 6,
  cabR: 14,
  shoulder: 0.3,
  cabinW: m.w / 2 - 0.8,
  tumble: 0.08,
  upper: 0.15,
  crease: 0.1,
  flare: 0.2,
  leanF: 0.7,
  noseR: 0.8,
  leanR: 0,
  tailR: 0.3,
  bowF: 0.4,
  roofR: 1.8,
  crown: 0.2,
  sill: 4,
  chin: 3.2,
  heel: 5,
  sillH: 2.4,
  axles: [[0.5, MOVE.front]],
  fa: 0.5,
  ra: 0.5,
  wheelR: R,
  tyreW: 4,
  rim: 'truck',
  rimK: 0.6,
  doors: 3,
  xB: 0.24,
  glassFrom: 0.27,
  noPost: true,
  noDoors: true,
  doorB: -CAB * 0.27, // portière au-dessus de la roue, entre le joint et le pied du pare-brise
  overWheel: true,
  floor: 14.8,
  handle: [-CAB * 0.2, 16.1],
  noHood: true,
  noHatch: true,
  noBumpers: true,
  noDitch: true,
  noBench: true,
  noMirrors: true,
  noShade: true,
  antenna: false,
  seatX: -1.5,
  tub: 0.1,
  plateF: 5.4,
  plateR: 0,
  bumper: [MAT.plastic, 7.4, 0],
  badge: ['diamond', 1.6, 15.6, 0],
  lamp: {
    pts: [[0.62, -13.4], [0.6, -11.4], [1.05, -10.6], [1.12, -12.8]], // prettier-ignore
    eyes: [
      [0.9, -12, 0.85],
      [0.74, -12.2, 0.72],
    ],
    lines: [[MAT.lamp, 0.3, [0.66, -11.6], [0.86, -11.1], [1.04, -10.95]]],
  },
  cuts: () => [mouth(11.6, 2.5, 10, 0.7, MAT.black), mouth(4.7, 0.6, 8.5, 0.3, MAT.under)],
  frontBars: () => slats([13.2, 12.2, 11.2, 10.2], 9.4, MAT.steel, 0.3),
  dress: (C) => {
    const { solid: mesh, hw, roofY, wb } = C;
    // rétroviseurs en deux étages, marchepieds, pare-soleil
    mesh.tube([[CAB * 0.42, roofY - 3.4, wb - 0.4], [CAB * 0.47, roofY - 3.6, hw + 1.7], [CAB * 0.47, roofY - 11.6, hw + 1.7], [CAB * 0.42, roofY - 11.8, hw - 1]], 0.3, 6, MAT.plastic); // prettier-ignore
    for (const [y, h] of [
      [roofY - 5.9, 4.4],
      [roofY - 9.9, 2.6],
    ]) {
      // prettier-ignore
      mesh.box(CAB * 0.47, y, hw + 1.7, 1.3, h, 2.7, 0.45, MAT.plastic);
      mesh.box(CAB * 0.47 - 0.68, y, hw + 1.7, 0.1, h - 0.7, 2.1, 0, MAT.chrome);
    }
    for (const y of [4.6, 7.4]) mesh.box(-CAB * 0.5 + 2.4, y, hw - 1.4, 4, 0.5, 2.4, 0.15, MAT.steel);
    mesh.box(C.xrf + 0.9, roofY - 0.9, (wb - 2) / 2, 2.8, 0.5, wb - 2, 0.2, MAT.black);
    mesh.box(C.xrf - 1, roofY + 0.1, wb - 4, 1.2, 0.6, 1.6, 0.25, MAT.signal);
    // joint et poignée de portière
    mesh.tube([[-CAB * 0.27, 12, hw - 0.25], [-CAB * 0.27, C.belt, hw - 0.35]], 0.09, 4, MAT.seam, false); // prettier-ignore
    mesh.box(-CAB * 0.2, C.belt - 2.4, hw - 0.1, 2.6, 0.6, 0.5, 0.2, MAT.plastic);
  },
});

/** Roue simple ou jumelée posée sous le châssis. */
function axle({ solid: mesh, glass, lod, hw }, x, kind, twin) {
  const w = 3.6,
    m = new T.Matrix4().makeTranslation(x, R, hw - 0.7 - w / 2);
  mesh.moving(x, R, hw - 2.5, kind, () => {
    mesh.within(m, () => tyreAndRim(mesh, R, w, 'truck', lod, 0.6));
    if (twin) mesh.lathe(x, R, hw - 8.4, [[R * 0.6, -w / 2], [R * 0.95, -w / 2], [R, -w * 0.3], [R, w * 0.3], [R * 0.95, w / 2], [R * 0.6, w / 2]], 22, MAT.tyre); // prettier-ignore
  });
  if (lod < 2) both(glass, () => blurDisc(glass, m, [x, R, hw - 2.5, kind], R * 0.56, w * 0.36 + 0.35)); // prettier-ignore
}

/** Châssis commun : longerons, cabine, feux, plaque ; renvoie les limites de ce qu'on pose dessus. */
function chassis(K, m, rears) {
  const { solid: mesh, glass, L, hw, lod } = K,
    back = -L / 2,
    front = L / 2 - CAB - 1.6;
  const cab = buildCar(cabStyle(m), lod);
  mesh.append(cab.solid, L / 2 - CAB / 2);
  glass.append(cab.glass, L / 2 - CAB / 2);
  const ahead = ([x, y, z]) => [x + L / 2 - CAB / 2, y, z];
  K.door = { ...cab.door };
  for (const k of ['hinge', 'handle', 'seat']) K.door[k] = ahead(cab.door[k]);
  mesh.box(back / 2 + front / 2 + 1, 7.6, 0, front - back + 2, 2.6, hw * 0.9, 0.2, MAT.under);
  both(mesh, () => {
    for (const x of rears) {
      axle(K, x, MOVE.rear, true);
      mesh.tube([[x, R, 0], [x, R, hw - 5]], 1, 6, MAT.under, false); // prettier-ignore
      if (lod < 2) mesh.lathe(x, R, hw - 0.6, [[R + 1, -7], [R + 1.1, 0], [R + 0.4, 0.1]], 12, MAT.plastic, 0.25, PI - 0.25); // prettier-ignore
    }
    // feux arrière, bavettes, barre anti-encastrement
    mesh.box(back + 0.7, 6.4, hw - 4, 1, 2.4, 6.4, 0.3, MAT.plastic);
    mesh.box(back + 0.15, 6.4, hw - 2.6, 0.5, 1.7, 2.6, 0.2, MAT.tail, [0, 1]);
    mesh.box(back + 0.15, 6.4, hw - 4.8, 0.5, 1.7, 1.4, 0.2, MAT.signal, [0, 1]);
    mesh.box(back + 0.15, 6.4, hw - 6.3, 0.5, 1.7, 1.2, 0.2, MAT.reverse, [0, 1]);
    mesh.box(back + 0.9, 4, hw / 2, 1, 1.3, hw - 0.4, 0.2, MAT.steel);
  });
  if (lod < 2) mesh.within(rearFace(back - 0.05, 6.4, 0), () => plate(mesh, lod));
  // réservoir et batteries sous le châssis
  mesh.within(
    new T.Matrix4().makeRotationY(PI / 2).setPosition(front - 9, 6, hw - 4),
    () =>
    mesh.lathe(0, 0, 0, [[0, -6], [2.9, -6], [3.1, -5.6], [3.1, 5.6], [2.9, 6], [0, 6]], 18, MAT.alloy), // prettier-ignore
  );
  mesh.box(front - 8, 6, -hw + 4, 11, 5, 5.4, 0.5, MAT.plastic);
  groundShade(glass, L, hw * 2);
  return { back, front };
}

/** Porteur : caisse de livraison, déflecteur, rideau arrière et hayon élévateur. */
function truck(K, m) {
  const { solid: mesh, L, hw, lod } = K,
    { back, front } = chassis(K, m, [-L / 2 + 25]),
    top = m.bh + 17,
    y0 = 9.4,
    len = front - back - 1,
    cx = (front + back) / 2,
    h = top - y0,
    cy = (top + y0) / 2;
  mesh.box(cx, cy, 0, len, h, hw * 2, 0.5, MAT.paint2);
  // cornières en aluminium
  both(mesh, () => {
    for (const y of [y0 + 0.4, top - 0.4]) mesh.box(cx, y, hw - 0.3, len + 0.3, 1, 0.9, 0.2, MAT.alloy);
    for (const x of [back + 0.8, front - 1.3]) mesh.box(x, cy, hw - 0.35, 1.2, h, 0.9, 0.2, MAT.alloy);
    mesh.box(cx, y0 + h * 0.2, hw + 0.02, len - 2.6, 3, 0.16, 0, MAT.paint);
    if (lod < 2) {
      for (let i = 1; i < 9; i++)
        mesh.box(back + (len * i) / 9, cy, hw + 0.02, 0.16, h - 2, 0.1, 0, MAT.alloy); // joints des panneaux
      for (const y of [4.6, 6.4]) mesh.box(-2, y, hw - 0.6, 38, 0.7, 0.5, 0.15, MAT.alloy); // garde latérale
      for (const x of [-19, -2, 15]) mesh.box(x, 6.6, hw - 1, 0.7, 5, 0.5, 0.1, MAT.alloy);
      for (let i = 0; i < 5; i++) mesh.box(lerp(back + 3, front - 3, i / 4), top - 1.2, hw + 0.1, 0.8, 0.45, 0.2, 0.05, MAT.signal); // prettier-ignore
    }
  });
  // rideau à lames et plateau du hayon, replié
  mesh.box(back + 0.35, cy + 1.6, 0, 0.6, h - 5, hw * 2 - 3, 0.1, MAT.silver);
  if (lod < 2) for (let i = 1; i < 14; i++) mesh.box(back + 0.02, y0 + 4.4 + (i * (h - 6)) / 14, 0, 0.12, 0.16, hw * 2 - 3.2, 0, MAT.grey); // prettier-ignore
  mesh.box(back + 0.1, y0 + 2, 0, 0.8, 4.4, hw * 2 - 2, 0.2, MAT.steel);
  // déflecteur bombé sur la cabine
  const x0 = L / 2 - CAB + 1,
    x1 = L / 2 - 6.5;
  mesh.loft(
    [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const x = lerp(x0, x1, k),
        y = lerp(top - 1, m.bh + 5.4, k ** 1.7),
        w = lerp(hw - 1.4, hw - 5, k * k),
        b = m.bh + 4.6;
      return [[x, b, -w], [x, y - 1.4, -w], [x, y, -w + 1.8], [x, y, w - 1.8], [x, y - 1.4, w], [x, b, w]]; // prettier-ignore
    }),
    MAT.paint,
  );
  if (lod < 2)
    for (const s of [1, -1])
      mesh.within(
        new T.Matrix4().makeRotationY(s > 0 ? 0 : PI).setPosition(cx, y0 + h * 0.6, s * (hw + 0.09)),
        () => lettering(mesh, 'BAGUETTE EXPRESS', 5, 0.8, MAT.paint),
      );
}

/** Tas de gravats : relief d'une grille bruitée, bas sur les bords. */
function rubble(mesh, x0, x1, hw, y, height, lod) {
  const rnd = mulberry(2026),
    [nx, nz] = lod ? [8, 5] : [18, 11],
    mats = ['#8a7a66', '#77695a', '#998b78'].map((c) => solid(c, 0.95)),
    at = Array.from({ length: nx + 1 }, (_, i) =>
      Array.from({ length: nz + 1 }, (_, j) => {
        const u = (i / nx) * 2 - 1,
          v = (j / nz) * 2 - 1,
          edge = abs(u) === 1 || abs(v) === 1,
          bump = Math.max(0, 1 - abs(u + 0.2) ** 2.2) * (1 - abs(v) ** 2.4);
        return [lerp(x0, x1, i / nx), y + (edge ? 0 : height * bump * (0.75 + 0.5 * rnd())), v * hw];
      }),
    );
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const mat = mats[Math.floor(rnd() * 3)];
      mesh.face([at[i][j], at[i][j + 1], at[i + 1][j + 1]], mat);
      mesh.face([at[i][j], at[i + 1][j + 1], at[i + 1][j]], mat);
    }
}
/** Benne de chantier à deux ponts, gravats à ras bord. */
function tipper(K, m) {
  const { solid: mesh, L, hw, lod } = K,
    { back, front } = chassis(K, m, [-L / 2 + 13.5, -L / 2 + 30]),
    y0 = 10.6,
    top = m.bh * 0.55 + 10,
    x0 = back + 0.6,
    x1 = front - 0.6,
    bin = MAT.paint2,
    t = 0.7;
  both(mesh, () => {
    // ridelle inclinée, avec sa lisse et ses raidisseurs
    mesh.prism([[x0, y0], [x1, y0], [x1, top], [x0 + 1.4, top]], hw - t - 0.4, hw - 0.4, bin); // prettier-ignore
    mesh.box((x0 + x1) / 2, top, hw - 0.7, x1 - x0, 1.4, 1.5, 0.35, bin);
    for (let i = 0; i < 8; i++) mesh.box(lerp(x0 + 2.4, x1 - 1, i / 7), (y0 + top) / 2, hw - 0.3, 1.3, top - y0, 0.9, 0.3, bin, [2, -1]); // prettier-ignore
    mesh.box((x0 + x1) / 2, y0, hw - 1, x1 - x0, 1.2, 1.6, 0.3, bin);
  });
  mesh.box((x0 + x1) / 2, y0, 0, x1 - x0, 1, hw * 2 - 2, 0.1, bin);
  mesh.box(x1, (y0 + top + 5) / 2, 0, 1, top + 5 - y0, hw * 2 - 1, 0.3, bin);
  mesh.box(x1 + 3, top + 5, 0, 8, 0.8, hw * 2 - 1, 0.3, bin); // casquette au-dessus de la cabine
  mesh.within(new T.Matrix4().makeRotationZ(-0.1).setPosition(x0 + 0.4, (y0 + top) / 2, 0), () => {
    mesh.box(0, 0, 0, 0.9, top - y0 + 0.6, hw * 2 - 1.6, 0.25, bin);
    for (const z of [-0.6, -0.2, 0.2, 0.6]) mesh.box(-0.5, 0, z * hw, 0.8, top - y0, 1.2, 0.25, bin, [0, 1]);
  });
  rubble(mesh, x0 + 1.2, x1 - 0.4, hw - 1.1, top - 1.6, 4, lod);
  // vérin et bâche enroulée
  mesh.tube([[x1 + 1.8, 9, 0], [x1 + 1.8, top + 3, 0]], [1.3, 0.9], 10, MAT.steel); // prettier-ignore
  mesh.tube([[x1 - 0.6, top + 6, -hw + 2], [x1 - 0.6, top + 6, hw - 2]], 0.9, 8, solid('#2f4a3a', 0.9)); // prettier-ignore
  mesh.box(L / 2 - 14, m.bh + 7, 0, 2, 1.7, 2, 0.6, solid('#e07b1a', 0.25, 0, 0.8));
}

/* ---------- armée ---------- */
const ARMY = MAT.matt,
  shade = (k) => matter('#' + Math.round(k * 255).toString(16).repeat(3), 0.9, 0, 0), // prettier-ignore
  STEEL = shade(0.14),
  HATCH = { ...ARMY, slot: SLOT.paint2, rough: 0.95 };
/** Coque à facettes planes ; sections : boucles de même longueur, de l'arrière vers l'avant. */
function plates(mesh, sections, mat) {
  const n = sections[0].length;
  for (let i = 1; i < sections.length; i++)
    for (let k = 0; k < n; k++) {
      const l = (k + 1) % n;
      mesh.face([sections[i - 1][k], sections[i - 1][l], sections[i][l], sections[i][k]], mat);
    }
  mesh.face([...sections[0]].reverse(), mat);
  mesh.face(sections.at(-1), mat);
}
/** Section symétrique depuis ses points de droite [z, y], de bas en haut. */
const section = (x, pts) => [
  ...pts.map(([z, y]) => [x, y, -z]),
  ...[...pts].reverse().map(([z, y]) => [x, y, z]),
];
const hatch = (mesh, x, y, z, r) => {
  mesh.within(
    new T.Matrix4().makeRotationX(-PI / 2).setPosition(x, y, z),
    () =>
    mesh.lathe(0, 0, 0, [[r, -0.6], [r, 0.4], [r * 0.85, 0.7], [0, 0.8]], 16, HATCH), // prettier-ignore
  );
};
const jerrycan = (mesh, x, y, z) => mesh.box(x, y, z, 2.6, 3.8, 1.5, 0.35, HATCH);

/** VAB : coque anguleuse sur quatre grandes roues, mitrailleuse sur le toit. */
function vab(K, m) {
  const { solid: mesh, L, hw, lod } = K,
    top = m.bh + 3,
    nose = m.bh / 2 + 3,
    r = 6.4,
    X = (f) => L * (f - 0.5),
    low = (z) => [[z * 0.62, 6], [z, 11]]; // prettier-ignore
  plates(
    mesh,
    [
      section(X(0.004), [...low(hw - 0.8), [hw - 0.9, 13.5], [hw - 3.4, top - 0.6]]),
      section(X(0.03), [...low(hw), [hw, 13.5], [hw - 3, top]]),
      section(X(0.72), [...low(hw), [hw, 13.5], [hw - 3, top]]),
      section(X(0.88), [...low(hw - 0.2), [hw - 0.4, 13.2], [hw - 2.6, nose + 3.4]]),
      section(X(1), [[hw * 0.5, 7.6], [hw - 2.6, 10.4], [hw - 2.8, 11.6], [hw - 3.6, nose - 1]]), // prettier-ignore
    ],
    ARMY,
  );
  const hull = mesh.idx.length;
  both(mesh, () => {
    for (const [x, kind] of [
      [X(0.8), MOVE.front],
      [X(0.24), MOVE.rear],
    ]) {
      // prettier-ignore
      mesh.lathe(x, r, hw - 0.3, [[r + 1.2, -5], [r + 1.2, 0.35], [0, 0.35]], 16, MAT.under, -0.1, PI + 0.1); // prettier-ignore
      mesh.lathe(x, r, hw - 0.3, [[r + 1.9, -0.6], [r + 1.9, 0.6], [r + 1.1, 0.6]], 16, ARMY, -0.1, PI + 0.1); // prettier-ignore
      const at = new T.Matrix4().makeTranslation(x, r, hw - 1.4);
      mesh.moving(x, r, hw - 1.4, kind, () =>
        mesh.within(at, () => tyreAndRim(mesh, r, 4.2, 'truck', lod, 0.52)),
      );
      if (lod < 2) both(K.glass, () => blurDisc(K.glass, at, [x, r, hw - 1.4, kind], r * 0.48, 2));
    }
    // vitres blindées de la cabine, volets relevés
    const wall = (x, y) => [x, y, hw - (3 * (y - 13.5)) / (top - 13.5) + 0.12];
    mesh.face([wall(X(0.6), 17), wall(X(0.7), 17), wall(X(0.7), 21.4), wall(X(0.6), 21.4)], MAT.farGlass); // prettier-ignore
    for (const f of [0.14, 0.28, 0.42]) {
      mesh.face([wall(X(f), 17.6), wall(X(f + 0.07), 17.6), wall(X(f + 0.07), 20.4), wall(X(f), 20.4)], STEEL); // prettier-ignore
      mesh.tube([[X(f), 20.8, hw - 1.9], [X(f + 0.07), 20.8, hw - 1.9]], 0.4, 6, HATCH); // prettier-ignore
    }
    // portière, coffres, marchepied, phares et feux
    mesh.box(X(0.52), 12, hw + 0.1, 6, 3, 0.8, 0.25, HATCH);
    mesh.box(X(0.52), 7, hw - 1.4, 14, 1, 2.4, 0.2, STEEL);
    mesh.within(new T.Matrix4().makeRotationY(PI / 2).setPosition(L / 2 - 0.4, 9.4, hw - 4.6), () => {
      mesh.lathe(0, 0, 0, [[1.5, -1.4], [1.5, 0.8], [1.25, 0.8]], 14, STEEL); // prettier-ignore
      mesh.ball(0, 0, 0.3, 1.25, 1.25, 0.6, 12, MAT.lamp, 0);
    });
    mesh.box(-L / 2, 10.4, hw - 2.4, 0.7, 1.8, 1.4, 0.2, MAT.tail);
    mesh.box(-L / 2, 14, hw * 0.36, 0.7, 8.4, hw * 0.62, 0.3, HATCH); // portes arrière
    mesh.tube([[X(0.9), 14.4, hw - 1], [X(0.9), 17.4, hw + 1]], 0.2, 5, STEEL); // prettier-ignore
    mesh.box(X(0.9), 18.6, hw + 1.1, 0.8, 2.8, 1.8, 0.3, STEEL);
  });
  // pare-brise en deux glaces, sur la pente
  const slope = (f, y0 = 0.14) => {
    const k = (f - 0.72) / 0.16;
    return [X(f), lerp(top, nose + 3.4, k) + y0];
  };
  for (const s of [-1, 1]) {
    const [a, b] = [slope(0.735), slope(0.85)],
      z = [s * 0.7, s * 8.6].sort((p, q) => p - q);
    mesh.face([[...a, z[0]], [...a, z[1]], [...b, z[1]], [...b, z[0]]], MAT.farGlass); // prettier-ignore
  }
  jerrycan(mesh, X(0.05), top + 1.8, 4);
  jerrycan(mesh, X(0.05), top + 1.8, 6);
  hatch(mesh, X(0.3), top, -4, 3);
  // tourelleau et mitrailleuse
  hatch(mesh, X(0.55), top, 3, 3.6);
  mesh.box(X(0.6), top + 2.4, 3, 1, 3.6, 5, 0.2, ARMY);
  mesh.box(X(0.55), top + 2.4, 3, 6, 1.2, 1, 0.2, STEEL);
  mesh.tube([[X(0.6), top + 2.4, 3], [X(0.74), top + 2.4, 3]], 0.32, 7, STEEL); // prettier-ignore
  mesh.tube([[X(0.1), top, -7], [X(0.08), top + 11, -7]], [0.16, 0.06], 4, STEEL); // prettier-ignore
  tricolour(mesh, X(0.36), 12.2, hw + 0.05);
  vabDoor(K, top, hull);
  groundShade(K.glass, L, hw * 2);
}
/** Portière du VAB, découpée dans la coque au-dessus de la roue, et le poste de conduite derrière. */
function vabDoor(K, top, hull) {
  const { solid: mesh, hw, lod } = K,
    [x0, x1, y0, y1] = [4.6, 13.7, 11.3, 22.7],
    wall = (y) => -(hw - (3 * max(0, y - 13.5)) / (top - 13.5)),
    outline = [[x0, y1], [x0, 13.5], [x0, y0], [11.9, y0], [x1, 13.5], [x1, y1]], // prettier-ignore
    move = swing(x1 - 0.4, -hw + 0.5),
    seat = [6, 13.4, -6.4];
  K.door = {
    hinge: [move[0], 17, move[2]],
    handle: [x0 + 1, 14.8, wall(14.8) - 0.2],
    seat,
    sill: y0,
    side: -1,
    kind: 'swing',
  };
  if (lod === 2) return;
  const slope = 2.1 / 1.8, // coin coupé au-dessus de la roue
    cut = (from, to, fs) => carve(mesh, from, to, fs, move);
  const sides = [
    (x) => x0 - x,
    (x) => x - x1,
    (x, y) => y - y1,
    (x, y) => y0 - y,
    (x, y) => (x - 11.9) * slope - (y - y0),
  ];
  cut(hull, mesh.idx.length, [...sides, (x, y, z) => z - wall(y) - 0.3]);
  cut(0, hull, sides);
  flanges(mesh, [[...outline, outline[0]].map(([x, y]) => ({ p: [x, y, wall(y)], mat: ARMY }))], move, [9, 17], ([x, y, z]) => [x, y, z + 1.4]); // prettier-ignore
  mesh.moving(...shown(move), () => {
    // l'envers du blindage suit sa pente
    for (const [a, b] of [
      [y0, 13.5],
      [13.5, y1],
    ]) {
      // prettier-ignore
      const i = mesh.idx.length;
      sheet(mesh, a === y0 ? outline.slice(1, 5) : [outline[0], outline[1], outline[4], outline[5]], 0, 1, HATCH); // prettier-ignore
      for (const v of new Set(mesh.idx.slice(i))) mesh.pos[v * 3 + 2] = wall(mesh.pos[v * 3 + 1]) + 1.4;
      if (b === y1) mesh.box(9.6, 15.4, wall(15.4) + 1.7, 5.4, 0.7, 0.8, 0, STEEL);
    }
  });
  mesh.moving(0, 0, 0, MOVE.open, () => {
    const room = matter('#5d6657', 0.9),
      [a, b, lo, hi, z, u] = [-3, 14.2, 10.4, 23, hw - 1.3, -wall(23) - 0.5]; // plus étroit en haut
    mesh.face([[a, lo, -z], [a, lo, z], [b, lo, z], [b, lo, -z]], MAT.under); // prettier-ignore
    mesh.face([[a, hi, -u], [b, hi, -u], [b, hi, u], [a, hi, u]], room); // prettier-ignore
    mesh.face([[a, hi, u], [a, hi, -u], [a, lo, -z], [a, lo, z]], room); // prettier-ignore
    mesh.face([[b, lo, z], [b, lo, -z], [b, hi, -u], [b, hi, u]], room); // prettier-ignore
    mesh.face([[a, lo, z], [a, hi, u], [b, hi, u], [b, lo, z]], room); // prettier-ignore
    mesh.box(b - 1.6, 14.4, 0, 3.6, 8, z * 2 - 0.4, 0, STEEL);
    for (const s of lod ? [-1] : [-1, 1]) {
      mesh.box(seat[0] + 1.2, 11.9, s * 6.4, 6, 1.8, 6, 0.5, HATCH);
      mesh.box(seat[0] - 2.2, 16.6, s * 6.4, 1.6, 8, 6, 0.5, HATCH);
    }
    if (lod) return;
    mesh.within(new T.Matrix4().makeRotationZ(-0.9).setPosition(b - 4.2, 17.6, -6.4), () => {
      const ring = Array.from({ length: 11 }, (_, i) => [2.4 * cos((i / 10) * PI * 2), 0, 2.4 * sin((i / 10) * PI * 2)]); // prettier-ignore
      mesh.tube(ring, 0.25, 5, MAT.rubber, false);
      mesh.box(0, -0.1, 0, 0.7, 0.3, 4.4, 0, MAT.rubber);
    });
  });
}
/** Cocarde rectangulaire bleu, blanc, rouge sur les deux flancs. */
function tricolour(mesh, x, y, z) {
  for (const s of [1, -1])
    ['#1d3f8f', '#eeeeec', '#c81f26'].forEach((c, i) => {
      mesh.box(x + s * (i - 1) * 1.3, y, s * z, 1.3, 2.4, 0.12, 0, solid(c, 0.8));
    });
}

/** Char Leclerc : chenilles sous jupes, caisse basse, tourelle à facettes et canon de 120. */
function tank(K) {
  const { solid: mesh, L, hw, lod } = K,
    zt = hw - 4.6,
    n = lod ? 5 : 10,
    r = 3.7,
    xs = L * 0.4;
  both(mesh, () => {
    // chenille : boucle autour du barbotin et de la poulie, plus hauts que les galets
    const loop = [
      ...Array.from({ length: n + 1 }, (_, i) => [xs + 4.6 * sin((i / n) * PI), 7.4 + 4.4 * cos((i / n) * PI)]),
      [xs - 6, 0.4],
      [-xs + 6, 0.4],
      ...Array.from({ length: n + 1 }, (_, i) => [-xs - 4.6 * sin((i / n) * PI), 7.4 - 4.4 * cos((i / n) * PI)]),
    ].reverse(); // prettier-ignore
    mesh.prism(loop, zt - 4, zt + 4, MAT.tyre);
    if (lod < 2) {
      for (let x = -xs + 6; x < xs - 6; x += 2.6) mesh.box(x, 0.35, zt, 0.7, 0.7, 8.4, 0.1, STEEL);
      for (const [x, y, rr] of [
        [xs, 7.4, 3.6],
        [-xs, 7.4, 3.6],
        ...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((i) => [i * L * 0.125, 4.4, r]),
      ])
        // prettier-ignore
        mesh.moving(x, y, zt, MOVE.rear, () =>
          mesh.lathe(x, y, zt + 3.6, [[rr, 0], [rr, 0.8], [rr * 0.8, 0.9], [rr * 0.72, 0.5], [rr * 0.3, 0.5], [rr * 0.26, 1.1], [0, 1.1]], 18, HATCH), // prettier-ignore
        );
    }
    // jupe blindée en panneaux, garde-boue
    for (let i = 0; i < 6; i++) {
      const w = (L * 0.9) / 6,
        x = -L * 0.45 + w * (i + 0.5);
      mesh.box(x, i > 3 ? 10.6 : 11.4, hw - 0.5, w - 0.35, i > 3 ? 6.4 : 4.8, 0.9, 0.2, ARMY);
    }
    mesh.box(-L / 2 - 0.1, 14.2, hw - 4, 0.8, 1.5, 3, 0.2, MAT.tail);
    mesh.box(L * 0.46, 15.2, hw - 5, 1.6, 2, 2.6, 0.3, STEEL);
    mesh.box(L * 0.46 + 0.8, 15.3, hw - 5, 0.4, 1.4, 2, 0.1, MAT.lamp);
  });
  // caisse et glacis
  const w = hw - 1;
  plates(
    mesh,
    [
      section(-L * 0.5, [[w * 0.62, 7], [w, 13.4], [w, 15.4], [w - 1, 16.4]]), // prettier-ignore
      section(-L * 0.46, [[w * 0.62, 5], [w, 13.4], [w, 15.8], [w - 1, 17]]), // prettier-ignore
      section(L * 0.26, [[w * 0.62, 5], [w, 13.4], [w, 15.8], [w - 1, 17]]), // prettier-ignore
      section(L * 0.49, [[w * 0.62, 8], [w, 12.6], [w, 13.4], [w - 1, 14]]), // prettier-ignore
      section(L * 0.5, [[w * 0.62, 9], [w, 12.4], [w, 12.8], [w - 1, 13.2]]), // prettier-ignore
    ],
    ARMY,
  );
  // tourelle : plus large au milieu, nez en coin de part et d'autre du canon
  const tz = hw * 0.66;
  plates(
    mesh,
    [
      section(-L * 0.29, [[tz - 2, 17.6], [tz - 0.6, 20], [tz - 1.4, 24]]), // prettier-ignore
      section(-L * 0.24, [[tz - 1, 17], [tz + 0.8, 19.6], [tz - 0.8, 24.8]]), // prettier-ignore
      section(L * 0.02, [[tz - 1, 17], [tz + 1, 19.6], [tz - 1, 24.8]]), // prettier-ignore
      section(L * 0.13, [[tz - 5, 17], [tz - 3.4, 19.2], [tz - 5, 23.4]]), // prettier-ignore
      section(L * 0.16, [[2.4, 18], [3, 19.6], [2.4, 22.4]]), // prettier-ignore
    ],
    ARMY,
  );
  const y = 20.6;
  mesh.box(L * 0.17, y, 0, 6, 3.8, 5, 0.8, STEEL);
  mesh.tube([[L * 0.17, y, 0], [L * 0.36, y, 0], [L * 0.361, y, 0], [L * 0.46, y, 0], [L * 0.461, y, 0], [L * 0.74, y, 0]], [1.15, 1.1, 1.5, 1.5, 1, 0.9], 14, ARMY); // prettier-ignore
  mesh.tube([[L * 0.725, y, 0], [L * 0.76, y, 0]], 1.15, 12, STEEL); // prettier-ignore
  hatch(mesh, -L * 0.06, 24.4, 6, 3);
  // la trappe du chef de char pivote à plat vers l'arrière, sous la mitrailleuse
  const lid = -L * 0.06;
  K.door = {
    hinge: [lid - 3.7, 25, -6],
    handle: [lid + 2.8, 25.3, -6],
    seat: [lid, 16.6, -6],
    sill: 24.8,
    side: -1,
    kind: 'swing',
  };
  mesh.moving(...(lod < 2 ? swing(lid - 3.7, -6, -180) : [0, 0, 0, MOVE.body]), () => hatch(mesh, lid, 24.4, -6, 3.4)); // prettier-ignore
  if (lod < 2)
    mesh.within(new T.Matrix4().makeRotationX(-PI / 2).setPosition(lid, 24.8, -6), () =>
      mesh.moving(0, 0, 0, MOVE.open, () => {
        mesh.lathe(0, 0, 0, [[3.7, 0], [3.6, 0.4], [3, 0.4], [3, 0.05]], 16, HATCH); // prettier-ignore
        mesh.lathe(0, 0, 0, [[3, 0.06], [0, 0.06]], 16, MAT.under); // prettier-ignore
      }),
    );
  mesh.box(L * 0.02, 24.9, 7, 3, 2, 3, 0.5, STEEL); // viseur
  mesh.box(L * 0.04, 24.9, 7, 0.2, 1.2, 2, 0, MAT.farGlass);
  mesh.box(-L * 0.06, 26, -6, 5, 1.1, 1, 0.2, STEEL);
  mesh.tube([[-L * 0.03, 26, -6], [L * 0.08, 26, -6]], 0.3, 6, STEEL); // prettier-ignore
  both(mesh, () => {
    for (let i = 0; i < 4; i++)
      mesh.tube(
        [
          [-L * 0.2 + i * 1.9, 21.6, tz],
          [-L * 0.2 + i * 1.9 + 0.6, 22.6, tz + 2.2],
        ],
        0.7,
        8,
        STEEL,
      ); // lance-pots // prettier-ignore
    mesh.box(-L * 0.32, 20.6, tz * 0.5, 4.6, 4.4, tz * 0.96, 0.4, HATCH); // panier arrière
    for (let i = 0; i < 5; i++) mesh.box(-L * 0.42 + i * 2, 17.1, hw * 0.4, 0.9, 0.4, hw * 0.6, 0.1, STEEL); // ouïes du moteur
    mesh.tube([[-L * 0.27, 24, tz - 2.4], [-L * 0.29, 36, tz - 2.4]], [0.18, 0.06], 4, STEEL); // prettier-ignore
  });
  tricolour(mesh, -L * 0.36, 11.6, hw + 0.05);
  groundShade(K.glass, L, hw * 2);
}

/** Bloc de béton de barrage (GBA) : pied large, haut étroit, bandes réfléchissantes, crochets de levage. */
function concrete(K) {
  const { solid: mesh, L, hw } = K,
    body = matter('#ffffff', 0.95, 0, 0, SLOT.paint),
    profile = [[hw, 0], [hw, 1.7], [hw * 0.62, 4], [hw * 0.36, 9.6], [hw * 0.28, 10]]; // prettier-ignore
  plates(mesh, [section(-L / 2, profile), section(L / 2, profile)], body);
  const at = (y) => lerp(hw * 0.62, hw * 0.36, (y - 4) / 5.6) + 0.06;
  both(mesh, () => {
    for (let i = 0; i < 6; i++) {
      const x = -L / 2 + (i * L) / 6,
        mat = i % 2 ? MAT.white : MAT.policeRed;
      mesh.face([[x, 6.2, at(6.2)], [x + L / 6, 6.2, at(6.2)], [x + L / 6, 8.8, at(8.8)], [x, 8.8, at(8.8)]], mat); // prettier-ignore
    }
    for (const x of [-L * 0.3, L * 0.3]) mesh.box(x, 0.7, hw - 0.4, 5, 1.4, 1.2, 0.1, MAT.under); // passages de fourche
  });
  for (const x of [-L * 0.28, L * 0.28]) mesh.tube([[x - 1, 9.8, 0], [x - 0.8, 11, 0], [x + 0.8, 11, 0], [x + 1, 9.8, 0]], 0.25, 5, MAT.steel); // prettier-ignore
  groundShade(K.glass, L, hw * 2);
}

const HEAVY = { truck, tipper, tank, beton: concrete, van: vab };
/** Maillages d'un poids lourd et sa portière, { solid, glass, door }. */
function buildHeavy(m, lod = 0) {
  const K = { solid: new MeshBuilder(), glass: new MeshBuilder(), L: m.l, hw: m.w / 2, lod };
  K.solid.detail = K.glass.detail = DETAIL[lod];
  HEAVY[m.body](K, m);
  return K;
}

export { buildHeavy };
