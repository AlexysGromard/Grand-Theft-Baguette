// Deux-roues (et la Lazareth à quatre roues), avec leur pilote : cadres en tubes, carénages galbés, roues à
// bâtons ou à rayons. +x : l'avant. Tout penche avec la machine ; le pilote n'apparaît que si quelqu'un conduit.
import * as T from 'three';
import { DETAIL, groundShade } from './carBody.js';
import { MOVE, MeshBuilder } from './meshBuilder.js';
import { MAT, solid } from './vehiclePalette.js';
import { blurDisc, tyreAndRim } from './wheels.js';

const { PI, cos, sin } = Math;
const place = (x, y, z, ry = 0, rz = 0) =>
  new T.Matrix4().makeRotationFromEuler(new T.Euler(0, ry, rz, 'YZX')).setPosition(x, y, z);

/** Roue centrée sur la machine : à bâtons (style de RIMS) ou à rayons (style null). */
function bikeWheel({ solid: mesh, glass, lod }, x, r, w, kind, style, z = 0) {
  mesh.moving(x, r, z, kind, () =>
    mesh.within(place(x, r, z), () => {
      const h = w / 2,
        n = 26,
        R = r * 0.8;
      if (style) {
        for (const side of [0, PI])
          mesh.within(place(0, 0, 0, side), () => tyreAndRim(mesh, r, w, style, lod, 0.72));
        return;
      }
      mesh.lathe(0, 0, 0, [[R, -h * 0.8], [r * 0.93, -h], [r, -h * 0.4], [r, h * 0.4], [r * 0.93, h], [R, h * 0.8]], n, MAT.tyre); // prettier-ignore
      mesh.lathe(0, 0, 0, [[R * 0.94, h * 0.7], [R * 0.9, 0], [R * 0.94, -h * 0.7]].reverse(), n, MAT.chrome); // prettier-ignore
      mesh.lathe(0, 0, 0, [[R * 0.94, -h * 0.75], [R * 1.02, -h * 0.82], [R * 1.02, h * 0.82], [R * 0.94, h * 0.75]], n, MAT.chrome); // prettier-ignore
      mesh.tube([[0, 0, -h * 1.1], [0, 0, h * 1.1]], r * 0.12, 8, MAT.steel); // prettier-ignore
      if (lod < 2)
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * PI * 2,
            b = a + (i % 2 ? 0.35 : -0.35),
            s = i % 4 < 2 ? 1 : -1;
          mesh.tube([[cos(a) * r * 0.1, sin(a) * r * 0.1, s * h * 0.8], [cos(b) * R * 0.94, sin(b) * R * 0.94, 0]], 0.06, 3, MAT.chrome, false); // prettier-ignore
        }
    }),
  );
  if (style && lod < 2)
    for (const side of [0, PI]) blurDisc(glass, place(x, r, z, side), [x, r, z, kind], r * 0.66, w / 2);
}

/** Pilote assis : bassin, mains (z : écart), pieds et inclinaison du buste vers l'avant. */
function rider(mesh, { hip, hand, foot, lean = 0.1, open = false }, lod) {
  const n = 10,
    [hx, hy] = hip,
    neck = [hx + sin(lean) * 8.6, hy + cos(lean) * 8.6],
    mid = (k, bulge) => [hx + (neck[0] - hx) * k - cos(lean) * bulge, hy + (neck[1] - hy) * k + sin(lean) * bulge, 0]; // prettier-ignore
  mesh.moving(0, 0, 0, MOVE.driver, () => {
    mesh.loft(
      [
        [0, 1.9, 2.6, 0],
        [0.3, 1.7, 2.5, 0.4],
        [0.62, 2, 3, 0.7],
        [0.86, 1.8, 3.2, 0.5],
        [1.0, 0.9, 1.5, 0],
      ].map(([k, dx, dz, b]) => {
        // prettier-ignore
        const [x, y] = mid(k, b);
        return Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * PI * 2;
          // section dans le plan perpendiculaire au dos
          return [x - cos(a) * dx * cos(lean), y + cos(a) * dx * sin(lean), sin(a) * dz];
        });
      }),
      MAT.shirt,
    );
    const head = [neck[0] + sin(lean * 0.4) * 2.2 + 0.5, neck[1] + 2.1];
    mesh.tube([[neck[0], neck[1] - 0.8, 0], [head[0] - 0.2, head[1] - 0.6, 0]], 0.95, n, MAT.skin); // prettier-ignore
    mesh.ball(head[0] + 0.25, head[1] + 0.2, 0, 1.45, 1.8, 1.3, n + 2, MAT.skin);
    mesh.ball(head[0] - 0.15, head[1] + 0.75, 0, 2.15, 1.95, 1.95, n + 6, MAT.helmet, open ? -0.05 : -0.75);
    if (!open) mesh.ball(head[0] + 0.45, head[1] + 0.55, 0, 1.72, 0.85, 1.7, n + 4, MAT.black); // visière
    const from = mesh.mark();
    const shoulder = [neck[0] - 0.4, neck[1] - 1.5, 3],
      elbow = [(shoulder[0] + hand[0]) / 2 - 0.4, (shoulder[1] + hand[1]) / 2 - 1.5, hand[2] + 1];
    mesh.tube([shoulder, [(shoulder[0] + elbow[0]) / 2, (shoulder[1] + elbow[1]) / 2 + 0.2, (shoulder[2] + elbow[2]) / 2 + 0.2], elbow, [hand[0] - 0.9, hand[1] + 0.2, hand[2]]], [1.25, 1.1, 0.95, 0.7], n, MAT.shirt); // prettier-ignore
    mesh.ball(hand[0], hand[1] + 0.2, hand[2], 0.85, 0.65, 0.75, n, MAT.rubber);
    const knee = [(hx + foot[0]) / 2 + 3.2, Math.max(foot[1] + 5.4, (hy + foot[1]) / 2 + 2), foot[2] + 0.8];
    mesh.tube([[hx - 0.4, hy + 0.2, 1.4], [(hx + knee[0]) / 2, (hy + knee[1]) / 2 + 0.3, (1.6 + knee[2]) / 2], knee, [(knee[0] + foot[0]) / 2 - 0.2, (knee[1] + foot[1]) / 2, foot[2] + 0.2], [foot[0] - 0.6, foot[1] + 1.1, foot[2]]], [1.7, 1.55, 1.2, 1.05, 0.75], n, MAT.pants); // prettier-ignore
    mesh.box(foot[0] + 0.4, foot[1] + 0.45, foot[2], 3.4, 1.2, 1.3, 0.45, MAT.rubber);
    mesh.mirror(from);
  });
}

/* pièces communes */
const both = (mesh, fn) => {
  const from = mesh.mark();
  fn();
  mesh.mirror(from);
};
const roundLamp = (mesh, x, y, r, shell = MAT.chrome) =>
  mesh.within(place(x, y, 0, PI / 2), () => {
    mesh.ball(0, 0, -r * 0.75, r, r, r * 0.8, 14, shell);
    mesh.lathe(0, 0, 0, [[r * 1.08, 0], [r * 1.05, 0.45], [r * 0.88, 0.5]], 16, MAT.chrome); // prettier-ignore
    mesh.ball(0, 0, 0.15, r * 0.88, r * 0.88, 0.5, 14, MAT.lamp);
  });
/** Clignotant sur sa tige, au bout du guidon ou de la selle. */
const winker = (mesh, x, y, z) => {
  mesh.tube([[x, y, z - 1.4], [x, y, z]], 0.18, 5, MAT.rubber); // prettier-ignore
  mesh.ball(x, y, z + 0.3, 0.65, 0.5, 0.6, 8, MAT.signal);
};
const mirrorArm = (mesh, x, y, z) => {
  mesh.tube([[x, y, z - 1], [x - 0.3, y + 2.4, z + 0.2]], 0.16, 5, MAT.rubber); // prettier-ignore
  mesh.box(x - 0.3, y + 2.9, z + 0.5, 0.5, 1.4, 2, 0.24, MAT.black);
};
const bikePlate = (mesh, x, y) => {
  mesh.within(place(x, y, 0, -PI / 2), () => {
    mesh.box(0, 0, 0, 3.1, 2, 0.2, 0.06, MAT.plate);
    mesh.box(-1.35, 0, 0.03, 0.36, 1.96, 0.2, 0, MAT.plateBlue);
    mesh.box(0.2, 0.42, 0.06, 1.9, 0.4, 0.2, 0, MAT.ink);
    mesh.box(0.2, -0.45, 0.06, 1.9, 0.4, 0.2, 0, MAT.ink);
  });
};
/** Fourche : deux tubes du té à l'axe de roue, écartés de z. */
const fork = (mesh, top, axle, z, r = 0.42, mat = MAT.chrome) =>
  both(mesh, () => {
    mesh.tube([[top[0], top[1], z], [(top[0] + axle[0]) / 2, (top[1] + axle[1]) / 2, z]], r, 8, mat); // prettier-ignore
    mesh.tube([[(top[0] + axle[0]) / 2, (top[1] + axle[1]) / 2, z], [axle[0], axle[1], z]], r * 1.45, 8, MAT.darkAlloy); // prettier-ignore
  });
const bars = (mesh, x, y, z, back = 1.6) => {
  mesh.tube([[x - back, y + 0.5, -z], [x, y + 0.2, -z * 0.45], [x, y, 0], [x, y + 0.2, z * 0.45], [x - back, y + 0.5, z]], 0.3, 6, MAT.rubber); // prettier-ignore
  both(mesh, () => {
    mesh.tube([[x - back * 0.5, y + 0.38, z * 0.74], [x - back - 0.3, y + 0.55, z + 0.4]], 0.48, 7, MAT.rubber); // prettier-ignore
    mesh.tube([[x - back * 0.4 + 0.7, y + 0.4, z * 0.7], [x - back + 1, y + 0.4, z]], 0.13, 4, MAT.steel); // prettier-ignore
  });
};
/** Garde-boue : gouttière en arc de cercle autour d'une roue, de l'angle a0 à a1. */
const mudguard = (mesh, x, r, w, a0, a1, mat, gap = 0.5) =>
  mesh.lathe(x, r, 0, [[r * 0.93 + gap, -w], [r + gap, -w * 0.72], [r + gap + 0.18, 0], [r + gap, w * 0.72], [r * 0.93 + gap, w]], 12, mat, a0, a1); // prettier-ignore

/* ---------- modèles ---------- */
function scooter(K) {
  const { solid: mesh, L, lod } = K,
    r = 3.35,
    xf = L * 0.36,
    xr = -L * 0.33;
  bikeWheel(K, xr, r, 2.3, MOVE.bikeRear, 'star');
  bikeWheel(K, xf, r, 2.1, MOVE.bikeFront, 'star');
  // coque arrière et selle biplace
  mesh.pod([[-L * 0.47, 9.6, 0.5, 0.7], [-L * 0.43, 9.4, 1.9, 1.6], [-L * 0.3, 8.8, 2.8, 2.6], [-L * 0.14, 8.1, 2.9, 2.9], [-L * 0.02, 7, 2.7, 2.8], [L * 0.04, 5.6, 2.4, 1.4]], MAT.paint); // prettier-ignore
  mesh.pod([[-L * 0.42, 11.3, 1.2, 0.6], [-L * 0.34, 11.5, 2.2, 1], [-L * 0.2, 11.4, 2.5, 1.1], [-L * 0.08, 10.9, 2.4, 1.2], [L * 0.0, 10.3, 1.5, 0.7]], MAT.rubber); // prettier-ignore
  mesh.box(L * 0.1, 4.6, 0, L * 0.26, 1.5, 5.6, 0.6, MAT.plastic); // plancher
  // tablier : un bouclier galbé qui remonte jusqu'au guidon
  mesh.loft(
    [
      [0, 3.8, 2.3],
      [0.2, 6, 2.9],
      [0.55, 10, 3.2],
      [0.85, 13.4, 2.4],
      [1, 15, 1.3],
    ].map(([k, y, hw]) => {
      // prettier-ignore
      const x = L * (0.2 + 0.085 * k),
        d = 1.15 - k * 0.3;
      return [
        [x + d * 1.6, y, 0],
        [x + d * 1.2, y, hw * 0.55],
        [x + d * 0.3, y, hw * 0.95],
        [x - d * 0.5, y, hw],
        [x - d * 0.2, y, hw * 0.4],
        [x - d * 0.2, y, -hw * 0.4],
        [x - d * 0.5, y, -hw],
        [x + d * 0.3, y, -hw * 0.95],
        [x + d * 1.2, y, -hw * 0.55],
      ].reverse();
    }),
    MAT.paint,
  );
  mudguard(mesh, xf, r, 1.6, 0.2, PI * 0.95, MAT.paint);
  fork(mesh, [L * 0.28, 9], [xf, r], 1.5, 0.35);
  mesh.pod([[L * 0.24, 16.4, 1.6, 0.9], [L * 0.29, 16.7, 2.4, 1.3], [L * 0.34, 16.4, 2, 1.3], [L * 0.375, 16.2, 1, 0.8]], MAT.paint); // prettier-ignore
  mesh.within(place(L * 0.345, 16.3, 0, PI / 2), () => mesh.ball(0, 0, 0.2, 1.3, 1, 0.75, 12, MAT.lamp));
  bars(mesh, L * 0.28, 16.8, 5.4, 1.2);
  both(mesh, () => {
    winker(mesh, L * 0.315, 12.2, 3.1);
    winker(mesh, -L * 0.43, 9.6, 2.4);
    mirrorArm(mesh, L * 0.27, 17.2, 4.2);
  });
  mesh.box(-L * 0.46, 9.7, 0, 0.8, 1.1, 2.6, 0.3, MAT.tail);
  bikePlate(mesh, -L * 0.48, 7);
  mudguard(mesh, xr, r, 1.7, PI * 0.35, PI * 1.05, MAT.plastic);
  mesh.pod([[-L * 0.42, 3.9, 0.8, 0.8], [-L * 0.36, 3.8, 1, 1], [-L * 0.2, 3.7, 1, 1], [-L * 0.12, 3.6, 0.5, 0.6]].map(([x, y, a, b]) => [x, y, a, b]), MAT.darkAlloy); // prettier-ignore
  both(mesh, () => mesh.tube([[xr, r, 1.9], [-L * 0.08, 4.4, 1.9]], 0.9, 8, MAT.darkAlloy)); // prettier-ignore
  rider(mesh, { hip: [-L * 0.13, 12.6], hand: [L * 0.24, 17.2, 5.2], foot: [L * 0.12, 5.4, 2], lean: 0.06, open: true }, lod); // prettier-ignore
}

function velib(K) {
  const { solid: mesh, L, W, lod } = K,
    r = 4.2,
    xf = L * 0.35,
    xr = -L * 0.34,
    dark = MAT.plastic;
  bikeWheel(K, xr, r, 0.9, MOVE.bikeRear, null);
  bikeWheel(K, xf, r, 0.9, MOVE.bikeFront, null);
  const bb = [-L * 0.06, 3.8, 0];
  // cadre ouvert, un seul gros tube
  mesh.tube([[L * 0.235, 11.6, 0], [L * 0.17, 8.2, 0], [L * 0.06, 5.2, 0], bb], [0.75, 0.9, 1, 0.95], 10, MAT.paint); // prettier-ignore
  mesh.tube([bb, [-L * 0.13, 9.8, 0]], 0.55, 8, MAT.paint); // prettier-ignore
  mesh.tube([[-L * 0.13, 9.8, 0], [-L * 0.145, 11.6, 0]], 0.32, 6, MAT.chrome); // prettier-ignore
  both(mesh, () => {
    mesh.tube([bb, [xr, r, 0.9]], 0.36, 6, MAT.paint); // prettier-ignore
    mesh.tube([[-L * 0.12, 9, 0.2], [xr, r, 0.9]], 0.3, 6, MAT.paint); // prettier-ignore
    mesh.tube([[L * 0.255, 10.4, 0.8], [L * 0.29, 8.6, 0.85], [xf, r, 0.85]], 0.36, 6, MAT.paint); // prettier-ignore
    mesh.tube([[xr, 9.3, 1.3], [-L * 0.13, 9.3, 0.6]], 0.2, 5, dark); // prettier-ignore
  });
  mudguard(mesh, xr, r, 0.85, PI * 0.12, PI * 1.05, MAT.paint, 0.35);
  mudguard(mesh, xf, r, 0.85, PI * 0.05, PI * 0.8, MAT.paint, 0.35);
  mesh.pod([[-L * 0.22, 12.1, 1.5, 0.45], [-L * 0.17, 12.3, 1.6, 0.5], [-L * 0.1, 12.2, 0.8, 0.4], [-L * 0.06, 12.1, 0.35, 0.3]], MAT.rubber); // prettier-ignore
  mesh.tube([[L * 0.25, 11.4, 0], [L * 0.215, 14.6, 0]], 0.4, 8, dark); // prettier-ignore
  bars(mesh, L * 0.21, 14.7, W * 0.62, 2.2);
  mesh.box(L * 0.2, 15.2, 0, 1.4, 0.7, 1.8, 0.25, MAT.black);
  // panier
  mesh.prism([[L * 0.27, 10.6], [L * 0.44, 11], [L * 0.47, 15], [L * 0.26, 15]], -3.4, 3.4, MAT.grey); // prettier-ignore
  mesh.box(L * 0.365, 15.05, 0, L * 0.18, 0.2, 6.2, 0, MAT.under);
  mesh.within(place(L * 0.45, 10.4, 0, PI / 2), () => mesh.ball(0, 0, 0, 0.7, 0.6, 0.6, 10, MAT.lamp));
  mesh.box(xr - 4.6, 9, 0, 0.5, 0.8, 1.6, 0.2, MAT.tail);
  mesh.lathe(bb[0], bb[1], 0.9, [[1.5, 0], [1.5, 0.3], [0, 0.35]], 14, dark); // prettier-ignore
  mesh.tube([[bb[0] + 0.4, bb[1] - 2, 1.4], bb, [bb[0] - 0.4, bb[1] + 2, -1.4]], 0.22, 5, MAT.steel); // prettier-ignore
  mesh.box(bb[0] + 0.4, bb[1] - 2, 2.2, 1.6, 0.4, 1.2, 0.15, MAT.rubber);
  mesh.box(bb[0] - 0.4, bb[1] + 2, -2.2, 1.6, 0.4, 1.2, 0.15, MAT.rubber);
  rider(mesh, { hip: [-L * 0.14, 13.2], hand: [L * 0.13, 15.2, W * 0.6], foot: [bb[0] + 0.2, 2.6, 1.9], lean: 0.12, open: true }, lod); // prettier-ignore
}

function mobylette(K) {
  const { solid: mesh, L, W, lod } = K,
    r = 4,
    xf = L * 0.35,
    xr = -L * 0.33;
  bikeWheel(K, xr, r, 1.3, MOVE.bikeRear, null);
  bikeWheel(K, xf, r, 1.3, MOVE.bikeFront, null);
  // cadre en tôle emboutie, réservoir dans la poutre
  mesh.pod([[-L * 0.15, 8.6, 1, 1.2], [-L * 0.05, 7.2, 1.7, 2.2], [L * 0.06, 8.3, 1.6, 1.9], [L * 0.17, 10.8, 1.2, 1.4], [L * 0.24, 12.4, 0.8, 1]], MAT.paint); // prettier-ignore
  mesh.pod([[-L * 0.14, 4.6, 1.5, 1.4], [-L * 0.06, 4.3, 2, 1.9], [L * 0.04, 4.6, 1.6, 1.5]], MAT.steel); // prettier-ignore
  both(mesh, () => {
    mesh.pod([[-L * 0.3, 5.2, 1.7, 1], [-L * 0.2, 5.2, 2.1, 1.7], [-L * 0.06, 5.2, 2.1, 1.7], [L * 0.02, 5.2, 1.7, 0.9]].map(([x, y, a, b]) => [x, y, a, b]), MAT.paint); // prettier-ignore
    mesh.tube([[-L * 0.12, 9, 0.6], [xr, r, 1.2]], 0.32, 6, MAT.paint); // prettier-ignore
    mesh.tube([[xr - 3.4, 11, 1.8], [-L * 0.16, 11, 1.4]], 0.18, 5, MAT.chrome); // prettier-ignore
    mesh.tube([[xr - 2.4, 11, 1.8], [xr, r, 1.3]], 0.18, 5, MAT.chrome); // prettier-ignore
  });
  for (const k of [0, 1, 2]) mesh.tube([[xr - 3 + k * 2.2, 11, -1.8], [xr - 3 + k * 2.2, 11, 1.8]], 0.16, 4, MAT.chrome); // prettier-ignore
  mesh.tube([[-L * 0.13, 8.4, 0], [-L * 0.155, 11.4, 0]], 0.4, 6, MAT.chrome); // prettier-ignore
  mesh.pod([[-L * 0.27, 12.2, 1.6, 0.6], [-L * 0.2, 12.4, 1.9, 0.8], [-L * 0.1, 12.1, 1.1, 0.7], [-L * 0.05, 11.9, 0.5, 0.4]], MAT.rubber); // prettier-ignore
  mudguard(mesh, xr, r, 1.1, PI * 0.1, PI * 1.1, MAT.paint);
  mudguard(mesh, xf, r, 1.1, PI * 0.05, PI * 0.95, MAT.paint);
  fork(mesh, [L * 0.24, 13], [xf, r], 1.15, 0.34);
  bars(mesh, L * 0.225, 14.6, W * 0.8, 2.4);
  roundLamp(mesh, L * 0.3, 12.8, 1.25, MAT.paint);
  mesh.box(xr - 4.6, 7.2, 0, 0.6, 1, 1.6, 0.25, MAT.tail);
  mesh.tube([[L * 0.02, 3.4, 1.5], [-L * 0.1, 2.9, 1.7], [-L * 0.42, 3.2, 1.9]], [0.35, 0.6, 0.75], 8, MAT.chrome); // prettier-ignore
  mesh.tube([[-L * 0.04, 2.4, -2.2], [-L * 0.06, 4.2, -1.8], [-L * 0.06, 4.2, 1.8], [-L * 0.08, 6, 2.2]], 0.2, 5, MAT.steel); // prettier-ignore
  both(mesh, () => {
    mesh.box(-L * 0.06, 3.2, 2.7, 1.6, 0.5, 1.4, 0.2, MAT.rubber);
    winker(mesh, L * 0.27, 12.6, 2.6);
    winker(mesh, xr - 3.6, 9.8, 2.2);
  });
  rider(mesh, { hip: [-L * 0.16, 13.3], hand: [L * 0.13, 15.2, W * 0.78], foot: [-L * 0.03, 3.4, 2.6], lean: 0.05, open: true }, lod); // prettier-ignore
}

/** Motos : roadster (PM-01), classique (Brough) et sportive (Voxan) ; `quad` : la Lazareth. */
function motorbike(K, kind) {
  const { solid: mesh, L, W, lod } = K,
    quad = kind === 'quad',
    classic = kind === 'classic',
    sport = kind === 'sport',
    r = 4.35,
    xf = L * 0.36,
    xr = -L * 0.35,
    zw = quad ? W * 0.31 : 0,
    rims = classic ? null : quad ? 'twin5' : sport ? 'multi10dark' : 'alloy5dark';
  for (const z of quad ? [-zw, zw] : [0]) {
    bikeWheel(K, xr, r, quad ? 3.2 : classic ? 2.1 : 2.8, MOVE.bikeRear, rims, z);
    bikeWheel(K, xf, r, quad ? 2.7 : classic ? 1.8 : 2, MOVE.bikeFront, rims, z);
  }
  /* moteur */
  if (quad) {
    // V8 apparent, deux rangées de culasses et de collecteurs
    mesh.box(L * 0.0, 7.6, 0, L * 0.3, 5.4, 5.4, 0.7, MAT.darkAlloy);
    both(mesh, () => {
      mesh.within(new T.Matrix4().makeRotationX(0.6).setPosition(L * 0.01, 10.4, 2.6), () => {
        mesh.box(0, 0, 0, L * 0.29, 2.4, 2.6, 0.4, MAT.alloy);
        for (let i = 0; i < 6; i++)
          mesh.box(-L * 0.12 + i * L * 0.048, 1.3, 0, 0.7, 0.4, 2.2, 0.12, MAT.paint);
      });
      for (let i = 0; i < 4; i++) {
        const x = -L * 0.1 + i * L * 0.07;
        mesh.tube([[x, 9.4, 4.2], [x - 0.8, 8, 5.4], [x - 2.4, 5.4, 5.2], [-L * 0.2, 4.4, 5]], 0.5, 7, MAT.chrome); // prettier-ignore
      }
      mesh.tube([[-L * 0.18, 4.4, 5], [-L * 0.42, 5.6, 5.4]], [0.9, 1.15], 10, MAT.steel); // prettier-ignore
    });
  } else {
    mesh.box(-L * 0.02, 5.2, 0, L * 0.26, 3.6, 4.4, 0.8, sport ? MAT.black : MAT.darkAlloy);
    const jugs = classic ? [0.42, -0.42] : sport ? [] : [0.35];
    for (const a of jugs)
      mesh.within(place(-L * 0.01 + sin(a) * 1.6, 7.2, 0, 0, -a), () => {
        for (let i = 0; i < 6; i++) mesh.box(0, i * 0.62, 0, 3.4, 0.3, 3.6, 0.1, MAT.steel);
        mesh.box(0, 1.6, 0, 2.7, 3.6, 2.9, 0.4, MAT.alloy);
        mesh.box(0, 4, 0, 3.2, 1, 3.4, 0.35, classic ? MAT.chrome : MAT.black);
      });
    both(mesh, () => mesh.lathe(-L * 0.04, 5, 2.1, [[1.9, 0], [1.7, 0.6], [0.6, 0.8], [0, 0.8]], 16, classic ? MAT.chrome : MAT.steel)); // prettier-ignore
  }
  /* cadre, bras oscillant, fourche */
  both(mesh, () => {
    if (!sport) mesh.tube([[L * 0.24, 13.2, 0.8], [L * 0.12, 9.6, 2], [L * 0.1, 4.4, 1.8], [-L * 0.1, 3.9, 1.8], [-L * 0.13, 10.4, 1.7]], 0.4, 7, MAT.plastic); // prettier-ignore
    mesh.tube([[-L * 0.1, 5.2, quad ? 2.2 : 1.6], [xr, r, quad ? zw - 1.8 : 1.9]], quad ? 0.9 : 0.62, 8, MAT.alloy); // prettier-ignore
    mesh.tube([[-L * 0.13, 10, 1.7], [-L * 0.2, 5.4, 1.9]], 0.6, 8, quad ? MAT.paint : MAT.chrome); // prettier-ignore
  });
  if (quad)
    both(mesh, () => {
      mesh.tube([[L * 0.17, 9.6, 1], [xf - 1, r + 1.6, zw - 1.5], [xf, r, zw - 1.4]], 0.6, 8, MAT.alloy); // prettier-ignore
      mesh.tube([[L * 0.16, 5.4, 1.4], [xf - 0.6, r - 0.6, zw - 1.5]], 0.5, 8, MAT.alloy); // prettier-ignore
      mesh.tube([[L * 0.2, 12.6, 1.2], [L * 0.28, 7, 2]], 0.7, 8, MAT.paint); // prettier-ignore
    });
  else fork(mesh, [L * 0.255, 14.6], [xf, r], classic ? 1.35 : 1.75, sport ? 0.5 : 0.44, classic ? MAT.chrome : MAT.alloy); // prettier-ignore
  if (!quad && !classic)
    both(mesh, () =>
      mesh.moving(
        xf,
        r,
        0,
        MOVE.bikeFront,
        () =>
        mesh.lathe(xf, r, 1.25, [[2.5, 0], [2.5, 0.16], [1.5, 0.16]], 18, MAT.steel), // prettier-ignore
      ),
    );
  /* réservoir, selle, coque */
  const h = quad ? 14 : 12.2;
  if (classic) {
    mesh.pod([[-L * 0.06, h - 0.2, 1.1, 1.2], [0, h, 2.1, 2], [L * 0.1, h + 0.4, 2.5, 2.2], [L * 0.2, h + 0.6, 2.2, 2], [L * 0.25, h + 0.5, 1.2, 1.2]], MAT.paint); // prettier-ignore
    both(mesh, () => mesh.pod([[L * 0.02, h - 0.2, 0.2, 0.5], [L * 0.1, h - 0.1, 0.9, 1.3], [L * 0.19, h + 0.1, 0.3, 0.7]].map(([x, y, a, b]) => [x, y, a, b]), MAT.chrome)); // prettier-ignore
    mesh.pod([[-L * 0.36, 11.7, 1.2, 0.5], [-L * 0.28, 11.8, 2, 0.8], [-L * 0.16, 11.2, 2.1, 0.8], [-L * 0.07, 11.4, 1.3, 0.8]], solid('#4a2c1a', 0.55)); // prettier-ignore
    mudguard(mesh, xr, r, 1.5, PI * 0.15, PI * 1.05, MAT.paint, 0.7);
  } else if (!sport) {
    mesh.pod([[-L * 0.07, h - 0.3, 1.3, 1.3], [0, h + 0.2, 2.3, 2, 2.8], [L * 0.09, h + 0.6, 3.1, 2.4, 2.8], [L * 0.17, h + 0.5, 3, 2.2], [L * 0.24, h + 0.3, 1.5, 1.4]], MAT.paint); // prettier-ignore
    mesh.pod([[-L * 0.32, h + 0.6, 1.2, 0.6], [-L * 0.2, h - 0.2, 1.9, 0.8], [-L * 0.08, h - 0.2, 1.9, 0.9], [-L * 0.03, h + 0.4, 1.4, 0.9]], MAT.rubber); // prettier-ignore
    mesh.pod([[-L * 0.44, h + 1.6, 0.5, 0.4], [-L * 0.38, h + 1, 1.2, 0.8], [-L * 0.28, h - 0.6, 1.8, 1.3], [-L * 0.14, h - 1.8, 1.7, 1.2]], MAT.paint); // prettier-ignore
    both(mesh, () => mesh.prism([[L * 0.13, 9.8], [L * 0.24, 9.2], [L * 0.25, 12.8], [L * 0.14, 12.8]], 2.2, 2.9, MAT.black)); // prettier-ignore
  } else {
    // Wattman : un fuseau caréné d'une roue à l'autre
    mesh.pod([[-L * 0.48, 13.4, 0.5, 0.6], [-L * 0.4, 12.6, 1.6, 1.5], [-L * 0.26, 10.8, 2.3, 2.3], [-L * 0.1, 8.8, 3.2, 4, 3], [L * 0.08, 8.8, 3.6, 5, 3], [L * 0.2, 11.2, 3.4, 4.2, 2.8], [L * 0.32, 13, 2.7, 2.7], [L * 0.42, 12.6, 1.6, 1.6], [L * 0.47, 12.2, 0.5, 0.6]], MAT.paint, 18); // prettier-ignore
    both(mesh, () => {
      mesh.pod([[-L * 0.12, 6.4, 3.3, 1.6], [0, 5.6, 3.75, 1.9], [L * 0.12, 6.2, 3.7, 1.7], [L * 0.2, 7.4, 3.2, 1]], MAT.black); // prettier-ignore
    });
    mesh.pod([[-L * 0.27, 13.4, 1.4, 0.5], [-L * 0.18, 12.8, 1.9, 0.7], [-L * 0.06, 12.9, 1.6, 0.8]], MAT.rubber); // prettier-ignore
  }
  /* éclairage, guidon, échappements */
  const by = quad ? 17.2 : sport ? 15.2 : 16.2;
  if (sport) {
    mesh.within(place(L * 0.445, 13, 0, PI / 2), () => mesh.ball(0, 0, 0, 1.4, 0.6, 0.7, 12, MAT.lamp));
    // bulle
    mesh.pod([[L * 0.2, 15.4, 1.7, 1.5], [L * 0.27, 15.6, 1.8, 1.3], [L * 0.35, 14.6, 1.4, 0.9], [L * 0.4, 13.8, 0.6, 0.4]], MAT.black); // prettier-ignore
  } else if (quad) {
    mesh.pod([[L * 0.24, 13.6, 2.4, 1.8], [L * 0.32, 13.2, 2.8, 1.7], [L * 0.38, 12.6, 1.6, 0.8]], MAT.paint); // prettier-ignore
    both(mesh, () =>
      mesh.within(place(L * 0.355, 13, 1.35, PI / 2), () => mesh.ball(0, 0, 0, 0.9, 0.8, 0.7, 12, MAT.lamp)),
    );
  } else roundLamp(mesh, L * 0.325, 14.2, classic ? 1.75 : 1.5, classic ? MAT.chrome : MAT.paint);
  bars(mesh, L * 0.24, by, W * (sport ? 0.52 : 0.66), sport ? 0.8 : 1.6);
  both(mesh, () => {
    if (!sport) mirrorArm(mesh, L * 0.21, by + 0.5, W * 0.5);
    winker(mesh, L * 0.29, 13.2, sport ? 3.6 : 3);
    winker(mesh, -L * 0.4, h - 0.6, 2.6);
  });
  if (classic)
    both(mesh, () => mesh.tube([[L * 0.08, 9.6, 1.8], [L * 0.14, 6.4, 2.8], [L * 0.06, 3.6, 3], [-L * 0.18, 3.6, 3.2], [-L * 0.46, 4.4, 3.2]], [0.5, 0.5, 0.55, 0.95, 0.95], 10, MAT.chrome)); // prettier-ignore
  else if (!sport && !quad) {
    mesh.tube([[L * 0.08, 8.8, 1.6], [L * 0.13, 5.4, 1.8], [L * 0.04, 2.8, 1.8], [-L * 0.14, 3, 2.6]], 0.6, 8, MAT.steel); // prettier-ignore
    mesh.tube([[-L * 0.14, 3, 2.6], [-L * 0.36, 5.4, 3.2]], [0.9, 1.2], 12, MAT.darkAlloy); // prettier-ignore
  }
  const xt = sport ? -L * 0.475 : classic ? xr - 4.9 : -L * 0.44;
  mesh.box(xt, classic ? 7.6 : h + (sport ? 1.2 : 1.4), 0, 0.7, 0.9, 2.4, 0.28, MAT.tail);
  if (!classic) both(mesh, () => mesh.tube([[-L * 0.33, h - 1.4, 0.7], [-L * 0.47, 8.6, 0.6]], 0.18, 4, MAT.rubber)); // prettier-ignore
  bikePlate(mesh, classic ? xr - 5 : -L * 0.475, classic ? 5.6 : 8.4);
  rider(
    mesh,
    {
      hip: [-L * (sport ? 0.16 : 0.13), h + (quad ? 0.4 : 1.2)],
      hand: [L * (sport ? 0.2 : 0.17), by + 0.5, W * (sport ? 0.5 : 0.62)],
      foot: [-L * (sport ? 0.14 : 0.06), 4.6, quad ? 5.6 : sport ? 4.3 : 2.9],
      lean: { sport: 0.95, quad: 0.5, roadster: 0.4 }[kind] ?? 0.18,
    },
    lod,
  );
}

/** Maillages d'un deux-roues, { solid, glass }. */
function buildBike(m, lod = 0) {
  const K = { solid: new MeshBuilder(), glass: new MeshBuilder(), L: m.l, W: m.w, lod };
  K.solid.detail = K.glass.detail = DETAIL[lod];
  if (m.moto === 'velo') velib(K);
  else if (m.moto === 'moby') mobylette(K);
  else if (m.moto) motorbike(K, m.moto);
  else scooter(K);
  groundShade(K.glass, m.l * 0.92, m.moto === 'quad' ? m.w * 0.9 : m.w * 0.5);
  return K;
}

export { buildBike };
