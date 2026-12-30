// Fourgons et bus, dessinés par le même générateur que les voitures (carBody.js) : le profil vient des hauteurs que
// connaît la simulation (`bh`, `nose`), le reste est décoratif.
import * as T from 'three';
import { frameOn, lerp, lettering, rearOf, sideOf, sternOf, wallOf } from './carBody.js';
import { flankBand, lightbar, mouth, onFront, shaped, sideText, slats } from './carStyles.js';
import { carve, swing } from './carDoors.js';
import { EMIT, MOVE, matter } from './meshBuilder.js';
import { every } from './panels.js';
import { MAT, solid } from './vehiclePalette.js';

const { PI, abs } = Math;
const LIT = matter('#ff9a1f', 0.5, 0, 0, 0, EMIT.sign);

/** Trait vertical sur la caisse puis sur la paroi, à l'abscisse x (flanc) ou à l'écart z (arrière). */
const upright = (C, at, low, rear = false, w = 0.16) => {
  const [a, b] = rear ? [rearOf, sternOf] : [sideOf, wallOf],
    n = C.lod ? 2 : 5,
    top = C.edge(rear ? -C.L / 2 : at),
    run = (panel, find, y0, y1) =>
      panel.strip(C.solid, Array.from({ length: n + 1 }, (_, i) => find(C, at, lerp(y0, y1, i / n))), w, MAT.seam); // prettier-ignore
  run(C.shell, a, low, top - 0.1);
  run(C.house, b, top + 0.35, C.roofY - 2);
};
/** Porte latérale coulissante, entre deux fractions de la longueur, et son rail. */
const slider = (C, f0, f1) => {
  const [x0, x1] = [C.X(f0), C.X(f1)],
    low = C.P.sill + C.P.sillH + 0.5,
    y = C.edge(x0) - 1.4;
  upright(C, x0, low);
  upright(C, x1, low);
  C.shell.strip(C.solid, [x0, lerp(x0, x1, 0.5), x1].map((x) => sideOf(C, x, low)), 0.16, MAT.seam); // prettier-ignore
  C.shell.strip(C.solid, [0, 0.25, 0.5, 0.75, 1].map((k) => sideOf(C, lerp(-C.L * 0.43, x0, k), y)), 0.4, MAT.plastic); // prettier-ignore
  C.solid.within(frameOn(C.shell, sideOf(C, x1 - 2, y), 0.2), () => C.solid.box(0, 0, 0, 0.8, 2, 0.4, 0.18, MAT.plastic)); // prettier-ignore
};
/** Portes arrière battantes : joint central, gonds et poignée. */
const barnDoors = (C) => {
  const low = C.P.heel + 1.8;
  upright(C, 0.01, low, true, 0.24);
  upright(C, C.wb - 1.7, low, true);
  C.solid.within(frameOn(C.shell, rearOf(C, 1.6, C.edge(-C.L / 2) - 1.6), 0.15), () => C.solid.box(0, 0, 0, 1.8, 0.7, 0.4, 0.2, MAT.plastic)); // prettier-ignore
  for (const at of [
    frameOn(C.shell, rearOf(C, C.wb - 1.1, low + 1.6), 0.1),
    frameOn(C.house, sternOf(C, C.wb - 2.2, C.roofY - 4), 0.1),
  ])
    C.solid.within(at, () => C.solid.box(0, 0, 0, 0.8, 1.2, 0.5, 0.2, MAT.plastic));
};
/** Mot peint sur la porte arrière gauche, centré à l'écart z. */
const rearText = (C, text, z, y, h, mat, w) => {
  const at = frameOn(C.shell, rearOf(C, 0.01, y), 0.3).multiply(new T.Matrix4().makeTranslation(z, 0, 0));
  C.solid.within(at, () => lettering(C.solid, text, h, w, mat));
};
const rearWindows = (y0, y1, z0, z1, mat = MAT.farGlass) => ({
  f: (p) => (p.x < 0 && p.cr > 0 ? every(0.7, z0 - p.z, p.z - z1, y0 - p.y, p.y - y1) : 9),
  mat,
  depth: 0.12,
  rim: MAT.rubber,
});
/** Vitre latérale isolée sur la paroi. */
const porthole = (x0, x1, y0, y1, mat = MAT.farGlass) => ({
  f: (p) => (p.z > 5 ? every(0.8, x0 - p.x, p.x - x1, y0 - p.y, p.y - y1) : 9),
  mat,
  depth: 0.15,
  rim: MAT.rubber,
});
const tallLamp = (h) => ({
  pts: [[0.9, -h], [0.9, -0.6], [1.07, -0.6], [1.07, -h]], // prettier-ignore
  r: 0.25,
  parts: [
    { pts: [[0.8, -h * 0.55], [0.8, -h * 0.38], [1.2, -h * 0.38], [1.2, -h * 0.55]], mat: MAT.signal }, // prettier-ignore
    { pts: [[0.8, -h * 0.78], [0.8, -h * 0.62], [1.2, -h * 0.62], [1.2, -h * 0.78]], mat: MAT.reverse }, // prettier-ignore
  ],
});
/** Rampe lumineuse à l'avant du toit. */
const beacons = (C) => lightbar(C, C.xrf - 4, C.roofY - 0.2);

/** Base commune ; dy : hauteur de la ligne de vitres, wheel : rayon des roues. */
const van = (m, over = {}) => ({
  wr: 0.004,
  rr: 0.012,
  rf: 1 - m.nose - 0.01,
  wf: 1 - m.nose * 0.42,
  belt: m.bh * 0.55,
  nose: m.bh * 0.5 - 0.4,
  tail: m.bh * 0.9,
  roof: m.bh,
  wedge: 0.2,
  glass: 0,
  nF: 5.5,
  nR: 11,
  cabF: 5,
  cabR: 12,
  shoulder: 0.3,
  cabinW: m.w / 2 - 0.75,
  tumble: 0.13,
  upper: 0.25,
  crease: 0,
  leanR: 0.15,
  tailR: 0.45,
  roofR: 1.3,
  camber: 0.3,
  crown: 0.8,
  doors: 3,
  xB: 0.6,
  overWheel: true, // la portière passe au-dessus de la roue
  glassFrom: 0.62,
  noPost: true,
  noHatch: true,
  noBench: true,
  noDitch: true,
  antenna: false,
  sill: 2.8,
  heel: 3,
  wheelR: 4.8,
  tyreW: 3.2,
  fa: 1 - 12.6 / m.l,
  ra: 13.5 / m.l,
  rim: 'cover',
  rimK: 0.62,
  seatX: m.l * (0.5 - m.nose) - 10,
  tub: 0.5,
  mirrorX: 4.6,
  mirrorY: 2.6,
  mirrorMat: MAT.plastic,
  plateR: 5.6,
  tailLamp: tallLamp(m.bh * 0.38),
  lamp: {
    pts: [[0.6, -2.7], [0.56, -1.2], [1.0, -0.5], [1.32, -0.5], [1.28, -2.3]], // prettier-ignore
    eyes: [
      [0.92, -1.6, 0.78],
      [0.74, -1.85, 0.55],
    ],
    lines: [[MAT.lamp, 0.24, [0.62, -2.4], [0.62, -1.4], [0.95, -0.85], [1.22, -0.8]]],
  },
  bumper: [MAT.plastic, 5.2, 5.2],
  ...over,
});
const diamond = (y, k = 1.3) => ['diamond', k, y, 0];

const VANS = {
  kangoo: (m) =>
    van(m, {
      nose: m.bh * 0.5 + 0.2,
      belt: m.bh * 0.56,
      xB: 0.52,
      glassFrom: 0.54,
      wheelR: 4.35,
      tyreW: 2.8,
      kick: 0,
      plateF: 4.6,
      badge: diamond(7.9, 1.15),
      cuts: (C) => [
        mouth(6.5, 0.55, 8, 0.4, MAT.black),
        mouth(3.6, 0.5, 7, 0.4),
        flankBand(7.2, 8.4, MAT.policeBlue, -C.L / 2 + 4, C.fa - 5.6),
      ],
      houseCuts: (C) => [rearWindows(12.2, C.roofY - 2, 1.2, C.wb - 2.6)],
      dress: (C) => {
        slider(C, 0.27, 0.5);
        barnDoors(C);
      },
      dressOnce: (C) => {
        sideText(C, 'LA POSTE', -12, 13.3, 2.9, MAT.policeBlue, 0.6, C.house);
        rearText(C, 'LA POSTE', -7, 10, 1.2, MAT.policeBlue, 0.28);
      },
    }),
  trafic: (m) =>
    van(m, {
      xB: 0.645,
      glassFrom: 0.665,
      plateF: 4.8,
      badge: diamond(9.6),
      cuts: () => [
        shaped([[0, 8.6], [6, 8.6], [9, 8], [8.4, 7], [0, 7]], MAT.black, { r: 0.3 }), // prettier-ignore
        mouth(3.9, 0.6, 8.5, 0.4),
      ],
      frontBars: () => slats([7.8], 7.4, MAT.chrome, 0.3),
      sideBars: [[MAT.plastic, 1.3, 0.1, 0.3, 0.72, 6.4]],
      dress: (C) => {
        slider(C, 0.38, 0.62);
        barnDoors(C);
      },
    }),
  master: (m) =>
    van(m, {
      xB: 0.68,
      glassFrom: 0.7,
      wheelR: 5,
      rim: 'steel',
      plateF: 4.8,
      badge: diamond(10.8, 1.6),
      bumper: [MAT.plastic, 6, 5.4],
      cuts: () => [
        shaped([[0, 9.6], [7, 9.6], [9.6, 8.6], [8.6, 6.6], [0, 6.6]], MAT.black, { r: 0.4 }), // prettier-ignore
        mouth(4, 0.7, 9, 0.4),
      ],
      frontBars: () => slats([9, 8.2, 7.4], 7.6, MAT.steel, 0.24),
      houseCuts: (C) => [rearWindows(15, C.roofY - 2.4, 1.6, C.wb - 3.4)],
      sideBars: [[MAT.plastic, 1.5, 0.1, 0.27, 0.77, 6.6]],
      dress: (C) => {
        slider(C, 0.42, 0.655);
        barnDoors(C);
        rack(C);
      },
      dressOnce: (C) => ladder(C),
    }),
  crs: (m) =>
    van(m, {
      xB: 0.68,
      glassFrom: 0.05,
      noPost: false,
      posts: [0.69, 0.46, 0.25],
      privacy: true,
      wheelR: 5,
      rim: 'steel',
      plateF: 4.8,
      belt: 9.6,
      badge: diamond(9.9, 1.4),
      cuts: (C) => [
        shaped([[0, 9], [7, 9], [9.6, 8.2], [8.6, 6.4], [0, 6.4]], MAT.black, { r: 0.4 }), // prettier-ignore
        flankBand(8.9, 10.3, MAT.white, -C.L / 2 + 3, C.fa - 5.6),
        flankBand(8.3, 8.9, MAT.policeRed, -C.L / 2 + 3, C.fa - 5.6),
      ],
      frontBars: () => slats([8.4, 7.4], 7.6, MAT.steel, 0.24),
      houseCuts: (C) => [rearWindows(13.4, C.roofY - 2.2, 1.6, C.wb - 3.4)],
      dress: (C) => {
        slider(C, 0.44, 0.665);
        barnDoors(C);
        // grilles de protection repliées sur le toit, au-dessus du pare-brise
        C.solid.box(C.xrf - 9, C.roofY + 0.4, C.wb * 0.42, 7, 0.4, C.wb * 0.66, 0.1, MAT.under);
      },
      dressOnce: (C) => {
        beacons(C);
        sideText(C, 'POLICE', -8, 6.5, 2.4, MAT.white, 0.46);
        sideText(C, 'CRS', 10.5, 6.5, 2.4, MAT.white, 0.46);
        rearText(C, 'POLICE', -7, 9, 2, MAT.white, 0.4);
      },
    }),
  fourgon: (m) => {
    const band = solid('#d9a916', 0.4, 0, 0.7),
      dark = solid('#4e535b', 0.5, 0.2, 0.4);
    return van(m, {
      xB: 0.63,
      glassFrom: 0.675,
      belt: 10.4,
      privacy: true,
      wheelR: 5.2,
      rim: 'steel',
      plateF: 4.6,
      bumper: [dark, 6, 6],
      chin: 2.6,
      cuts: (C) => [mouth(8.4, 1.3, 8.6, 0.3, MAT.black), flankBand(9.4, 10.6, band, -C.L / 2 + 3, C.fa - 6)],
      frontBars: () => slats([9.2, 8.4, 7.6], 8.2, MAT.steel, 0.3),
      houseCuts: (C) => [porthole(-6, 0, 15, 18, MAT.glassDark), rearWindows(15, 18, 2.4, 6.4)],
      dress: (C) => {
        slider(C, 0.4, 0.6);
        barnDoors(C);
        // panneaux de blindage rivetés et meurtrières
        C.solid.within(frameOn(C.shell, sideOf(C, -12, 7), 0), () => C.solid.box(0, 0, 0, 7.6, 3.4, 0.7, 0.18, dark)); // prettier-ignore
        for (const x of [-26, -14.5]) {
          C.solid.within(frameOn(C.house, wallOf(C, x, 15.4), 0), () => C.solid.box(0, 0, 0, 9.4, 5.4, 0.7, 0.18, dark)); // prettier-ignore
          for (const [dx, dy] of [[-4, 2], [4, 2], [-4, -2], [4, -2]]) // prettier-ignore
            C.solid.within(frameOn(C.house, wallOf(C, x + dx, 15.4 + dy), 0.4), () => C.solid.ball(0, 0, 0, 0.3, 0.3, 0.25, 6, MAT.steel, 0)); // prettier-ignore
          C.solid.within(frameOn(C.house, wallOf(C, x, 16), 0.36), () => C.solid.lathe(0, 0, 0, [[0.8, 0], [0.7, 0.3], [0, 0.3]], 10, MAT.under)); // prettier-ignore
        }
        C.solid.box(-6, C.roofY + 0.2, C.wb * 0.45, 9, 0.8, 5, 0.3, dark);
      },
      dressOnce: (C) => {
        for (const x of [C.xrf - 3, -C.L / 2 + 4])
          C.solid.box(x, C.roofY + 0.7, 0, 1.8, 1.4, 1.8, 0.5, solid('#e07b1a', 0.25, 0, 0.8));
        rearText(C, 'FONDS', -6.6, 9.2, 2, band, 0.4);
      },
    });
  },
  raid: (m) =>
    van(m, {
      belt: 11.2,
      nose: 10,
      rf: 0.72,
      wf: 0.77,
      bowF: 0.1,
      nF: 8,
      cabF: 9,
      xB: 0.56,
      glassFrom: 0.33,
      noPost: false,
      posts: [0.57],
      tumble: 0.16,
      privacy: true,
      sill: 5,
      chin: 5,
      heel: 5.4,
      wheelR: 6.2,
      tyreW: 4.2,
      rimK: 0.56,
      rim: 'steel',
      flare: 0.2,
      flares: '#0b0c0d',
      fa: 1 - 14 / m.l,
      ra: 15 / m.l,
      hoodArc: 0.2,
      crown: 0.5,
      mirrorX: 5,
      plateF: 0,
      plateR: 6.4,
      bumper: [MAT.plastic, 7.6, 7.4],
      lamp: {
        pts: [[0.72, -3.1], [0.72, -0.9], [0.98, -0.9], [0.98, -3.1]], // prettier-ignore
        r: 0.4,
        eyes: [[0.85, -2, 0.95]],
      },
      tailLamp: tallLamp(4.6),
      cuts: () => [mouth(10, 1.3, 7.6, 0.2, MAT.under)],
      frontBars: () => [-6, -4, -2, 0, 2, 4, 6].filter((z) => z >= 0).map((z) => [MAT.plastic, 0.7, -0.2, [z, 8.8], [z, 11.2]]), // prettier-ignore
      houseCuts: (C) => [rearWindows(15.4, C.roofY - 2.2, 2.6, 8)],
      dress: (C) => {
        const { solid: mesh, L, hw, roofY, wb, X } = C;
        barnDoors(C);
        // pare-buffles, marchepied, galerie, roue de secours et phares de toit
        mesh.tube([[L / 2 - 1, 6, 5.6], [L / 2 + 1.6, 6.6, 5.6], [L / 2 + 1.5, 12, 5.6], [L / 2 + 1.1, 12.8, 4.4], [L / 2 + 1.1, 12.8, 0]], 0.5, 7, MAT.under); // prettier-ignore
        mesh.tube([[L / 2 + 1.55, 9.2, 5.6], [L / 2 + 1.55, 9.2, 0]], 0.36, 6, MAT.under); // prettier-ignore
        mesh.box(0, 4.6, hw - 0.4, X(C.P.fa) - X(C.P.ra) - 18, 0.7, 2.6, 0.2, MAT.plastic);
        mesh.tube([[X(0.08), roofY + 1.3, 0], [X(0.08), roofY + 1.3, wb - 2.6], [X(0.62), roofY + 1.3, wb - 2.6], [X(0.62), roofY + 1.3, 0]], 0.32, 6, MAT.under); // prettier-ignore
        for (const f of [0.09, 0.3, 0.5, 0.61]) mesh.tube([[X(f), roofY - 0.6, wb - 2.6], [X(f), roofY + 1.3, wb - 2.6]], 0.25, 5, MAT.under); // prettier-ignore
      },
      dressOnce: (C) => {
        beacons(C);
        sideText(C, 'RAID', -4.5, 9.3, 3.1, MAT.white, 0.62);
        C.solid.within(new T.Matrix4().makeRotationY(-PI / 2).setPosition(-C.L / 2 - 1.2, 12.6, 5), () => {
          C.solid.lathe(0, 0, 0, [[3, -1.4], [5, -1.4], [5.4, -0.8], [5.4, 0.8], [5, 1.4], [3.2, 1.4], [3, 0.6], [0, 0.6]], 20, MAT.tyre); // prettier-ignore
        });
        rearText(C, 'RAID', -7, 11.4, 2.2, MAT.white, 0.44);
      },
    }),
  bus: (m) => {
    const jade = solid('#00a88f', 0.35, 0, 0.9),
      doors = [m.l / 2 - 12, m.l * 0.04, -m.l * 0.3];
    return {
      wr: 0.001,
      rr: 0.004,
      rf: 0.984,
      wf: 0.997,
      belt: 13,
      nose: 12.8,
      tail: m.bh - 3,
      roof: m.bh - 1,
      wedge: 0,
      glass: 0,
      nF: 9,
      nR: 12,
      cabF: 9,
      cabR: 12,
      shoulder: 0.25,
      cabinW: m.w / 2 - 0.5,
      tumble: 0.04,
      upper: 0.1,
      crease: 0,
      flare: 0,
      leanF: 0.3,
      chinIn: 0.6,
      noseR: 0.5,
      tailR: 0.4,
      leanR: 0.1,
      bowF: 0.5,
      roofR: 2.2,
      crown: 0.1,
      camber: 0.2,
      sill: 2.4,
      chin: 2.4,
      heel: 3,
      sillH: 0.6,
      axles: [
        [1 - 28 / m.l, MOVE.front],
        [38 / m.l, MOVE.rear],
      ],
      fa: 1 - 28 / m.l,
      ra: 38 / m.l,
      wheelR: 6.8,
      tyreW: 4,
      rim: 'truck',
      rimK: 0.6,
      pillarA: 1.4,
      quarter: 5,
      posts: [0.9, 0.78, 0.66, 0.54, 0.42, 0.3, 0.18],
      noDoors: true,
      noHood: true,
      noHatch: true,
      noBumpers: true,
      noDitch: true,
      noMirrors: true,
      antenna: false,
      noBench: true,
      privacy: true,
      entry: true, // on monte à droite, par la porte avant
      door: {
        hinge: [doors[0] + 6.2, 16, m.w / 2 - 0.9],
        handle: [doors[0] - 0.9, 13.5, m.w / 2 + 0.6],
        seat: [m.l / 2 - 14.7, 16.6, -(m.w / 2 - 0.5) * 0.47],
        sill: 4.6,
        side: 1,
        kind: 'fold',
      },
      seatX: m.l / 2 - 14,
      tub: 0.02,
      plateF: 4.4,
      plateR: 5,
      lamp: {
        pts: [[0.62, -9.6], [0.62, -7.7], [0.9, -7.2], [0.97, -9.4]], // prettier-ignore
        r: 0.35,
        eyes: [
          [0.86, -8.5, 0.8],
          [0.72, -8.6, 0.72],
        ],
      },
      tailLamp: { pts: [[0.84, -9], [0.84, -1.6], [0.94, -1.6], [0.94, -9]], r: 0.3 }, // prettier-ignore
      cuts: (C) => [
        // bas du pare-brise, sous la ligne de vitres
        { f: onFront((p) => every(1, 9.2 - p.y, abs(p.z) - C.hw + 1.8)), mat: MAT.farGlass, depth: 0.05 },
        { f: (p) => p.y - 7.6, mat: jade },
        flankBand(13.4, 14.6, jade),
      ],
      houseCuts: (C) => [
        {
          f: (p) => (p.x < 0 && p.cr > 0 ? every(1.2, p.z - C.wb + 3, 21 - p.y, p.y - 29) : 9),
          mat: MAT.farGlass,
          depth: 0.1,
          rim: MAT.rubber,
        },
      ],
      dress: (C) => {
        const { solid: mesh, L, hw, roofY } = C;
        // rétroviseurs en oreilles de lapin
        mesh.tube([[L / 2 - 2.2, roofY - 1.4, hw - 2.4], [L / 2 + 1.6, roofY - 0.8, hw - 1.4], [L / 2 + 2.8, roofY - 3, hw - 0.8]], 0.45, 6, MAT.plastic); // prettier-ignore
        mesh.box(L / 2 + 2.8, roofY - 6, hw - 0.8, 1.3, 5.6, 2.6, 0.5, MAT.plastic);
        mesh.box(L / 2 + 2.1, roofY - 6, hw - 0.8, 0.1, 4.8, 2.1, 0, MAT.chrome);
        // feux de gabarit et trappes
        for (const k of [-0.36, -0.12, 0.1, 0.26]) mesh.within(frameOn(C.shell, sideOf(C, k * L, 6.6), 0.04), () => mesh.box(0, 0, 0, 0.9, 0.5, 0.2, 0.08, MAT.signal)); // prettier-ignore
      },
      dressOnce: (C) => {
        const { solid: mesh, L, hw, roofY, lod } = C;
        // climatisation et batteries sur le toit
        mesh.box(L * 0.05, roofY + 1.1, 0, 38, 3.2, hw * 1.3, 0.9, MAT.white);
        mesh.box(-L * 0.36, roofY + 0.7, 0, 26, 2.4, hw * 1.2, 0.8, MAT.white);
        // portes à deux vantaux, à droite seulement
        for (const x of doors) {
          const front = x === doors[0]; // la seule qui s'ouvre : ses deux vantaux se rabattent vers l'intérieur
          mesh.moving(0, 0, 0, front ? MOVE.shut : MOVE.body, () => mesh.box(x, 16, hw - 0.5, 13, 26.4, 1.3, 0.3, MAT.black)); // prettier-ignore
          for (const s of [-1, 1])
            mesh.moving(...(front ? swing(x + s * 6, hw - 1, s * 86) : [0, 0, 0, MOVE.body]), () => {
              mesh.box(x + s * 3.05, 16.4, hw - 0.45, 5.2, 23.4, 1.4, 0.3, MAT.farGlass);
              mesh.box(x + s * 0.9, 13.5, hw + 0.4, 0.4, 10, 0.4, 0.15, solid('#e3c21a', 0.4));
            });
        }
        busEntry(C, doors[0]);
        // girouettes
        const sign = (at, w, text, h) =>
          mesh.within(at, () => {
            mesh.box(0, 0, 0, w, h + 1.1, 0.3, 0.1, MAT.black);
            mesh.within(new T.Matrix4().makeTranslation(0, 0, 0.18), () => lettering(mesh, text, h, h * 0.13, LIT)); // prettier-ignore
          });
        const front = C.house.find((p) => p.z, 0.01, (p) => p.y, roofY - 3.2, C.planH.front, 1); // prettier-ignore
        sign(frameOn(C.house, front, 0.22), 25, '38 PORTE D ORLEANS', 1.75);
        sign(frameOn(C.house, wallOf(C, L / 2 - 26, roofY - 4), 0.1), 11, '38', 2);
        sign(frameOn(C.house, sternOf(C, 0.01, roofY - 3), 0.1), 7, '38', 2);
        for (const side of [1, -1]) {
          const at = frameOn(C.shell, sideOf(C, -L * 0.17, 10.6), 0.1);
          if (side < 0)
            at.premultiply(new T.Matrix4().makeRotationY(PI)).setPosition(-L * 0.17, 10.6, -hw - 0.02);
          mesh.within(at, () => lettering(mesh, 'RATP', 2.6, 0.5, jade));
        }
        if (lod) return;
        for (let x = -L * 0.44; x < L * 0.36; x += 9)
          for (const z of [-hw + 6, hw - 6]) {
            if (z > 0 && doors.some((d) => abs(d - x) < 10)) continue;
            mesh.box(x, 11, z, 5, 1.6, 6.6, 0.6, jade);
            mesh.box(x - 2.6, 15.6, z, 1.4, 8.6, 6.6, 0.6, jade);
          }
      },
    };
  },
};
/** Ce que découvre la porte avant du bus : baie, marche, tablier, poste de conduite et barre d'appui. */
function busEntry(C, x) {
  const { solid: mesh, glass, hw, parts, belt, P } = C,
    bay = [(px) => x - 6.1 - px, (px) => px - x - 6.1, (px, y) => 4 - y, (px, y) => y - 28.8],
    shut = [0, 0, 0, MOVE.shut],
    clear = (m, [a, b]) => carve(m, a, b, bay, shut, { side: 1 });
  for (const k of ['tub', 'rest', 'deck', 'shell', 'house']) clear(mesh, parts[k]);
  clear(glass, parts.panes);
  mesh.moving(0, 0, 0, MOVE.open, () => {
    for (const s of [-1, 1]) mesh.box(x + s * 6.3, 16, hw - 0.8, 0.7, 26.4, 2, 0, MAT.black);
    mesh.box(x, 28.9, hw - 0.8, 13, 0.7, 2, 0, MAT.black);
    mesh.box(x, 3.7, hw - 0.9, 13, 1.8, 2.2, 0, MAT.grey);
    mesh.box(x, 4.3, hw - 0.1, 12, 0.7, 0.4, 0, solid('#e3c21a', 0.5));
    const end = C.L / 2 - 1.7;
    mesh.face([[end, 4.6, -hw + 2], [end, 4.6, hw - 2], [end, belt, hw - 2], [end, belt, -hw + 2]], MAT.inside); // prettier-ignore
    // siège du conducteur sur son socle, portillon et valideur
    mesh.box(P.seatX + 1.8, 14.6, -C.wb * 0.47, 6.6, 2.4, 6.4, 0.7, MAT.insideSoft);
    mesh.box(P.seatX + 1, 9, -C.wb * 0.47, 6, 9, 6, 0, MAT.inside);
    mesh.box(x + 1, 10.4, -0.8, 11, 11.6, 0.6, 0, MAT.grey);
    mesh.tube([[x - 6.6, 4.6, hw - 8], [x - 6.6, 30, hw - 8]], 0.35, 6, solid('#e3c21a', 0.4)); // prettier-ignore
    mesh.box(x - 6.6, 15, hw - 7.4, 2, 3.6, 1.2, 0, solid('#00a88f', 0.35));
  });
}
/** Galerie de toit, côté droit (la copie en miroir fait l'autre), et son échelle. */
function rack(C) {
  const { solid: mesh, X, roofY, wb, xrf } = C,
    y = roofY + 1.5,
    [x0, x1] = [X(0.03), xrf - 3];
  mesh.tube([[x0, y, 0], [x0, y, wb - 1.6], [x1, y, wb - 1.6], [x1, y, 0]], 0.34, 6, MAT.steel); // prettier-ignore
  for (let i = 0; i < 6; i++) {
    const x = lerp(x0, x1, i / 5);
    mesh.tube([[x, y, 0], [x, y, wb - 1.6], [x, roofY - 0.9, wb - 1.2]], 0.24, 5, MAT.steel); // prettier-ignore
  }
}
function ladder(C) {
  const { solid: mesh, X, roofY, xrf } = C,
    [x0, x1] = [X(0.06), xrf - 5];
  for (const z of [1, 6.4]) mesh.box((x0 + x1) / 2, roofY + 2.3, z, x1 - x0, 0.9, 0.5, 0.15, MAT.alloy);
  for (let x = x0 + 2; x < x1; x += 4.2) mesh.tube([[x, roofY + 2.3, 1], [x, roofY + 2.3, 6.4]], 0.26, 5, MAT.alloy); // prettier-ignore
}

export { VANS };
