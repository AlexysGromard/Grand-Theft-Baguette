// Roues : pneu, jante et disque de frein, construits à droite de l'axe z (la copie en miroir fait l'autre côté).
import * as T from 'three';
import { MOVE } from './meshBuilder.js';
import { MAT } from './vehiclePalette.js';

const { PI, cos, sin } = Math;
/**
 * Jantes. n : nombre de branches ; w : largeur d'une branche au moyeu et au bord (part du secteur) ; twin :
 * branches dédoublées ; dish : creux du moyeu ; lip : bord poli ; cap : rayon du cache central.
 */
const RIMS = {
  alloy5: { n: 5, w: [0.42, 0.34], dish: 0.35, mat: MAT.alloy },
  alloy5dark: { n: 5, w: [0.4, 0.3], dish: 0.35, mat: MAT.darkAlloy },
  twin5: { n: 5, w: [0.5, 0.46], twin: 0.45, dish: 0.45, mat: MAT.alloy },
  twin5dark: { n: 5, w: [0.5, 0.46], twin: 0.45, dish: 0.45, mat: MAT.darkAlloy },
  multi10: { n: 10, w: [0.5, 0.34], dish: 0.5, mat: MAT.alloy },
  multi10dark: { n: 10, w: [0.5, 0.34], dish: 0.5, mat: MAT.darkAlloy },
  turbine: { n: 9, w: [0.7, 0.62], dish: 0.15, mat: MAT.silver },
  cover: { n: 7, w: [0.86, 0.66], dish: 0.05, mat: MAT.silver, cap: 0.24 },
  cover9: { n: 9, w: [0.8, 0.6], dish: 0.05, mat: MAT.silver, cap: 0.3 },
  star: { n: 5, w: [0.62, 0.4], dish: 0.6, mat: MAT.alloy, cap: 0.13 },
  steel: { plain: true, mat: MAT.grey },
  tole: { plain: true, mat: MAT.silver, hub: MAT.chrome },
  truck: { truck: true, mat: MAT.steel },
};

/** Jante de rayon R dans le plan z = 0, face vers +z. */
function rim(mesh, R, style, lod) {
  const S = RIMS[style] || RIMS.alloy5,
    n = 22,
    ring = (...pts) => pts.map(([r, z]) => [r * R, z]);
  if (lod === 2) return mesh.lathe(0, 0, 0, ring([1, 0], [0.2, 0.12], [0, 0.12]), 20, S.mat);
  if (S.plain || S.truck) {
    // tôle emboutie : creux, bourrelet percé et moyeu
    const deep = S.truck ? -1.1 : -0.35;
    mesh.lathe(0, 0, 0, ring([1, 0.1], [0.93, 0.1], [0.86, deep], [0.62, deep + 0.45], [0.36, deep + 0.3], [0.32, S.truck ? 0.2 : 0.25], [0, S.truck ? 0.3 : 0.45]), n, S.mat); // prettier-ignore
    const holes = S.truck ? 8 : 9;
    for (let i = 0; i < holes; i++) {
      const a = (i / holes) * PI * 2;
      mesh.lathe(cos(a) * R * 0.73, sin(a) * R * 0.73, deep + 0.32, [[R * 0.085, 0.1], [0, 0.1]], 6, MAT.under); // prettier-ignore
    }
    if (S.hub) mesh.ball(0, 0, 0.2, R * 0.33, R * 0.33, 0.55, 14, S.hub);
    return;
  }
  mesh.lathe(0, 0, 0, ring([1, 0.12], [0.93, 0.16], [0.88, -0.1], [0.86, -1.4]), n, S.mat); // rebord et fût
  mesh.lathe(0, 0, 0, ring([0.86, -1.35], [0, -1.35]), 12, MAT.under);
  if (!lod) mesh.lathe(0, 0, 0, ring([0.68, -1.3], [0.68, -1], [0.3, -1]), 18, MAT.brake);
  const sector = (PI * 2) / S.n,
    r0 = 0.16 * R,
    r1 = 0.91 * R,
    zc = -S.dish,
    zAt = (r) => zc + (0.02 - zc) * ((r - r0) / (r1 - r0)) ** 1.6;
  const spoke = (mid, w0, w1) => {
    const steps = lod ? [0, 0.5, 1] : [0, 0.35, 0.7, 1],
      side = steps.map((k) => {
        const r = r0 + (r1 - r0) * k,
          w = ((w0 + (w1 - w0) * k) * sector) / 2,
          z = zAt(r);
        return [-1, 1].map((s) => {
          const a = mid + s * w;
          return [r * cos(a), r * sin(a), z];
        });
      });
    const nz = [zc ? 0.3 : 0, 0.95];
    const ids = side.map(([a, b]) =>
      [a, b].map((p, i) => {
        const t = mid + (i ? 1 : -1) * PI * 0.5;
        return mesh.vert(
          ...p,
          cos(t) * 0.35 - cos(mid) * nz[0],
          sin(t) * 0.35 - sin(mid) * nz[0],
          nz[1],
          S.mat,
        );
      }),
    );
    for (let i = 1; i < ids.length; i++) {
      mesh.quad(ids[i - 1][0], ids[i][0], ids[i][1], ids[i - 1][1]);
      for (const k of lod ? [] : [0, 1]) {
        const a = side[i - 1][k],
          b = side[i][k],
          q = [a, b, [b[0], b[1], b[2] - 0.7], [a[0], a[1], a[2] - 0.7]];
        mesh.face(k ? q : q.reverse(), S.mat);
      }
    }
  };
  for (let i = 0; i < S.n; i++) {
    const a = PI / 2 + i * sector;
    if (!S.twin) spoke(a, ...S.w);
    else for (const s of [-1, 1]) spoke(a + s * S.w[1] * sector * 0.32, S.w[0] * S.twin, S.w[1] * S.twin);
  }
  const cap = (S.cap || 0.17) * R;
  mesh.lathe(0, 0, 0, [[cap * 1.5, zc - 0.05], [cap * 1.15, zc + 0.1], [cap, zc + 0.2], [0, zc + 0.24]], 14, S.mat); // prettier-ignore
}

/** Pneu et jante au centre du repère, face vers +z ; r : rayon, w : largeur, k : part de la jante. */
function tyreAndRim(mesh, r, w, style, lod, k = 0.66) {
  const h = w / 2,
    R = r * k;
  mesh.lathe(
    0, 0, 0,
    lod === 2
      ? [[r, -h], [r, h * 0.8], [R, h]]
      : [[r * 0.93, -h], [r, -h * 0.72], [r, h * 0.72], [r * 0.95, h * 0.97], [R * 1.04, h * 0.95], [R, h * 0.7]],
    26,
    MAT.tyre,
  ); // prettier-ignore
  mesh.within(new T.Matrix4().makeTranslation(0, 0, h * 0.72), () => rim(mesh, R, style, lod));
}

const BLUR = { ...MAT.glass, r: 122, g: 126, b: 131, rough: 0.55, metal: 0.2, coat: 0.85 };
/** Roue droite d'une voiture à l'abscisse x ; un disque flou la recouvre quand elle tourne vite. */
function wheel(C, x, kind) {
  const { P, rw, lod, solid, glass, shell, hw } = C,
    w = P.tyreW,
    // au ras de l'aile, dont la caisse galbée varie avec x
    zOut = lod === 2 ? hw - 0.9 : shell.find((p) => p.x, x, (p) => p.y, rw * 1.9, 0.1, 0.9), // prettier-ignore
    z = P.wheelZ ?? (typeof zOut === 'number' ? zOut : shell.at(zOut.s, zOut.t).z - P.wheelIn) - w / 2,
    m = new T.Matrix4().makeTranslation(x, rw, z);
  solid.moving(x, rw, z, kind, () => solid.within(m, () => tyreAndRim(solid, rw, w, P.rim, lod, P.rimK)));
  if (lod < 2) blurDisc(glass, m, [x, rw, z, kind], rw * P.rimK * 0.92, w * 0.36 + 0.22);
}
/** Disque flou d'une roue ; m : repère de sa face, at : son centre et son mouvement. */
function blurDisc(glass, m, [x, y, cz, kind], r, z) {
  glass.moving(
    x,
    y,
    cz,
    MOVE.blur + kind,
    () =>
    glass.within(m, () => glass.lathe(0, 0, 0, [[r, z], [r * 0.45, z - 0.05], [0, z - 0.05]], 18, BLUR)), // prettier-ignore
  );
}

export { RIMS, blurDisc, rim, tyreAndRim, wheel };
