// Carrosserie procédurale : une caisse tendue sur le profil du modèle (SHAPES), découpée en vitres, passages de
// roue, optiques et calandre, puis habillée (joints, poignées, plaques, intérieur). +x : l'avant, +z : la droite.
// Le côté droit est construit puis copié en miroir. Module pur, sans DOM.
import * as T from 'three';
import { cutDoor, cutTrims, doorPlan, doorway, innerWall, legs } from './carDoors.js';
import { MOVE, MeshBuilder } from './meshBuilder.js';
import { Panel, every, polygon, smax } from './panels.js';
import { strokes } from './strokes.js';
import { MAT, solid } from './vehiclePalette.js';
import { wheel } from './wheels.js';

const { PI, abs, cos, hypot, max, min, sign, sin } = Math;
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => {
  const k = min(1, max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const DETAIL = [1, 0.6, 0.45]; // finesse des formes rondes selon le niveau de détail
const BASE = 3; // bas de caisse, comme dans carLooks.js

/**
 * Contour vu de dessus, du milieu de l'arrière (s = 0) au milieu de l'avant (s = 1) : une superellipse, plus
 * carrée quand l'exposant monte. at(s) donne X, Z entre -1 et 1 et la normale ; s suit la longueur réelle.
 */
function outline(ar, af, w, nr, nf) {
  const N = 240,
    pts = [];
  for (let i = 0; i <= N; i++) {
    const phi = PI * (1 - i / N),
      c = cos(phi),
      s = sin(phi),
      n = c < 0 ? nr : nf,
      r = (abs(c) ** n + abs(s) ** n) ** (-1 / n);
    pts.push({ phi, X: c * r, Z: max(0, s * r) });
  }
  const len = [0],
    turn = [0];
  let dir = PI / 2;
  for (let i = 1; i <= N; i++) {
    const dx = (pts[i].X - pts[i - 1].X) * (pts[i].X > 0 ? af : ar),
      dz = (pts[i].Z - pts[i - 1].Z) * w,
      d = Math.atan2(dz, dx);
    len.push(len[i - 1] + hypot(dx, dz));
    turn.push(turn[i - 1] + abs(d - dir));
    dir = d;
  }
  const total = len[N];
  const invert = (cum, v) => {
    let lo = 0,
      hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= v) lo = m;
      else hi = m;
    }
    return lo + (v - cum[lo]) / (cum[hi] - cum[lo] || 1);
  };
  return {
    total,
    at(s) {
      const phi = PI * (1 - invert(len, min(1, max(0, s)) * total) / N),
        c = cos(phi),
        q = max(0, sin(phi)),
        n = c < 0 ? nr : nf,
        r = (abs(c) ** n + q ** n) ** (-1 / n),
        X = c * r,
        Z = q * r,
        nx = (sign(X) * abs(X) ** (n - 1)) / (c < 0 ? ar : af),
        nz = Z ** (n - 1) / w,
        l = hypot(nx, nz) || 1;
      return { X, Z, nx: nx / l, nz: nz / l };
    },
    /** s du coin arrière et du coin avant (à 45 degrés sur la superellipse). */
    rear: len[N / 4] / total,
    front: len[(N * 3) / 4] / total,
    /** n + 1 stations, plus serrées là où le contour tourne. */
    stations(n, k = 0.35) {
      const cum = len.map((l, i) => l / total + (k * turn[i]) / PI);
      return Array.from({ length: n + 1 }, (_, i) =>
        i === n ? 1 : lerpAt(len, invert(cum, (cum[N] * i) / n)) / total,
      );
    },
  };
}
const lerpAt = (a, f) => {
  const i = min(a.length - 2, Math.floor(f));
  return lerp(a[i], a[i + 1], f - i);
};

const DEFAULTS = {
  nF: 5, // rondeur du nez et de la poupe vus de dessus
  nR: 5,
  sill: 2.5, // garde au sol des flancs, du bouclier avant et du bouclier arrière
  chin: 2.2,
  heel: 2.9,
  noseR: 1.9, // arrondi du bord du capot
  tailR: 1,
  shoulder: 0.9, // arrondi du haut des flancs, au pied des vitres
  leanF: 1.1, // recul du haut de la face avant et de la face arrière
  leanR: 0.9,
  crown: 0.9, // bombé du capot et du toit
  roofCrown: 0.75,
  camber: 0.7,
  tumble: 0.34, // rentré des vitres (part de la hauteur vitrée)
  crease: 0.32, // pli de flanc
  flare: 0.25,
  wheelR: 4.35,
  tyreW: 3,
  fa: 0.81,
  ra: 0.165,
  doors: 5,
  xB: 0.47, // montant central, puis fin de la porte arrière (fractions de la longueur)
  xC: 0.24,
  quarter: 2.6, // largeur du montant arrière
  slant: 0,
  kick: 0, // remontée de la ligne de vitres vers l'arrière
  rim: 'alloy5',
  rimK: 0.71,
  wheelIn: 0.95, // retrait du pneu par rapport à l'aile
  trim: MAT.plastic,
  sillH: 1.5,
  plateF: 5.6,
  plateR: 7.6,
};

/** Maillages d'une voiture, et sa portière (voir doorPlan) : { solid, glass, door }. lod : 0 de près, 1 à quelques rues, 2 au loin. */
function buildCar(spec, lod = 0) {
  const P = { ...DEFAULTS, ...spec },
    { L } = P,
    hw = P.W / 2,
    solidMesh = new MeshBuilder(),
    glassMesh = new MeshBuilder(),
    X = (f) => L * (f - 0.5),
    [xwr, xrr, xrf, xwf] = [X(P.wr), X(P.rr), X(P.rf), X(P.wf)],
    belt = P.belt + BASE,
    beltR = belt + min(P.wedge ?? 1.4, P.tail - P.belt),
    tail = max(P.tail, P.belt) + BASE,
    nose = P.nose + BASE,
    roofY = P.roof + BASE,
    fa = X(P.fa),
    ra = X(P.ra),
    axles = P.axles?.map(([f, kind]) => [X(f), kind]) || [[fa, MOVE.front], [ra, MOVE.rear]], // prettier-ignore
    skin = P.skin || MAT.paint,
    rw = P.wheelR,
    arch = rw + (P.archGap ?? 0.75),
    w0 = hw - P.flare * 0.6;

  /* caisse : du bas des flancs au bord du capot */
  const plan = outline(L / 2, L / 2, w0, P.nR, P.nF),
    crownAt = (x) => (x > xwf ? P.crown : x < xwr ? P.crown * 0.6 : 0.3),
    edge = (x) => {
      if (x >= xwf) {
        const k = (x - xwf) / (L / 2 - xwf);
        return lerp(belt - 0.3, nose - P.crown, k) + (P.hoodArc ?? 0.45) * 4 * k * (1 - k);
      }
      if (x <= xwr) return beltR - 0.2;
      return lerp(beltR - 0.2, belt - 0.3, (x - xwr) / (xwf - xwr));
    },
    // sur une voiture basse, l'aile monte plus haut que le capot pour couvrir la roue
    hip = (x, xa) => rw + arch + 0.95 - (x - xa) ** 2 / 34,
    rail = (x) => axles.reduce((y, [a]) => smax(y, hip(x, a), 1.2), edge(x)),
    bulge = (x, y, xa) => Math.exp(-(((x - xa) / 6.5) ** 2) - ((y - rw - 1) / 6) ** 2),
    inset = (H, x, y, f, r) => {
      const d = 1 - f - r,
        low = (1 - sstep(0, 0.3, H)) ** 2;
      let v =
        d *
        (1.0 * low +
          (P.upper ?? 0.8) * max(0, (H - 0.6) / 0.4) ** 1.4 +
          P.crease *
            (sstep(0.2, 0.27, H) - sstep(0.32, 0.66, H)) *
            (1 - sstep(0.2, 0.36, abs(x / L + 0.02))));
      v += f * ((P.chinIn ?? 1.5) * low + P.leanF * max(0, (H - 0.45) / 0.55) ** 1.5);
      v += r * (1.1 * low + 0.45 * sstep(0.5, 0.55, H) + P.leanR * max(0, (H - 0.55) / 0.45));
      return v - d * P.flare * axles.reduce((k, [a]) => k + bulge(x, y, a), 0);
    };
  const T1 = 0.82;
  const shellAt = (s, t) => {
    const o = plan.at(s),
      x0 = (o.X * L) / 2,
      z0 = o.Z * w0,
      f = sstep(0.3, 0.95, o.nx),
      r = sstep(0.3, 0.95, -o.nx),
      d = 1 - f - r,
      e = rail(x0),
      lo = d * P.sill + f * P.chin + r * P.heel,
      rx = d * P.shoulder + f * P.noseR + r * P.tailR,
      ry = d * P.shoulder * 0.9 + f * P.noseR * 0.8 + r * P.tailR,
      yk = e - ry;
    let y, i;
    if (t <= T1) {
      y = lerp(lo, yk, t / T1);
      i = inset((y - lo) / (e - lo), x0, y, f, r);
    } else {
      const a = ((t - T1) / (1 - T1)) * (PI / 2);
      y = yk + ry * sin(a);
      i = inset((yk - lo) / (e - lo), x0, yk, f, r) + rx * (1 - cos(a));
    }
    return {
      x: x0 - o.nx * i,
      y,
      z: max(0, z0 - o.nz * i),
      e,
      up: y - e,
      tf: ((1 - s) * plan.total) / hw,
      tr: (s * plan.total) / hw,
    };
  };
  const nS = [38, 24, 12][lod],
    ss = plan.stations(nS),
    rows = [
      [0, 0.1, 0.2, 0.27, 0.34, 0.45, 0.57, 0.7, T1, 0.9, 1],
      [0, 0.2, 0.34, 0.55, T1, 0.91, 1],
      [0, 0.25, 0.55, T1, 1],
    ][lod],
    shell = new Panel(shellAt, ss, rows);

  /* capot, coffre et plage sous l'habitacle : du bord de la caisse à l'axe de la voiture */
  const spine = (outer, lim, inner) => {
    // près des deux bouts, les lignes du maillage convergent en éventail vers un segment de l'axe
    const end = outer(1).x,
      start = outer(0).x;
    const bound = (goal) => {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (outer(m).x < goal) lo = m;
        else hi = m;
      }
      return (lo + hi) / 2;
    };
    const sf = bound(end - (end - start) * lim),
      sr = bound(start + (end - start) * lim);
    const at = (s, x) => {
      if (s > sf) return lerp(outer(sf).x, end - inner, (s - sf) / (1 - sf));
      if (s < sr) return lerp(start + inner, outer(sr).x, s / sr);
      return x;
    };
    // le bombé, plein au milieu, diminue près des deux bouts
    return { at, rise: (x) => sstep(-0.2, 1, min(end - x, x - start) / hw) };
  };
  const deckSpine = spine((s) => shellAt(s, 1), 0.2, L * 0.16),
    deckAt = (s, q) => {
      const a = shellAt(s, 1),
        xs = deckSpine.at(s, a.x),
        x = lerp(a.x, xs, q),
        z = a.z * (1 - q),
        rise = deckSpine.rise(xs),
        ridge = P.ridge ? P.ridge * sstep(xwf - 2, xwf + 4, x) * Math.exp(-(((q - 0.22) / 0.1) ** 2)) : 0,
        eye = P.fender
          ? P.fender * Math.exp(-(((x - fa - 1) / 8) ** 2) - ((z - hw * 0.74) / 2.6) ** 2) * sstep(0, 0.2, q)
          : 0;
      return {
        x,
        y:
          edge(x) +
          (a.y - edge(a.x)) * (1 - q) ** 2 +
          crownAt(x) * rise * (1 - (1 - q) ** 2) +
          ridge * rise +
          eye,
        z,
        q,
        tf: a.tf,
        tr: a.tr,
      };
    },
    deck = new Panel(
      deckAt,
      ss,
      [
        [0, 0.06, 0.14, 0.24, 0.36, 0.62, 1],
        [0, 0.12, 0.3, 1],
        [0, 1],
      ][lod],
      true,
    );

  /* habitacle : pare-brise, vitres latérales et lunette, puis le toit */
  const xm = (xrr + xrf) / 2,
    roofE = roofY - P.roofCrown,
    wb = P.cabinW ?? w0 - 1.75,
    cab = roofY - belt,
    xf = (y) => {
      const k = (y - belt) / cab;
      return lerp(xwf, xrf, k) + (P.bowF ?? 0.9) * 4 * k * (1 - k) * (k > 0 ? 1 : 0);
    },
    xStern = shellAt(0, 1).x + 0.15, // le pied de la lunette reste sur la caisse
    xr = (y) => {
      const k = max(0, (y - tail) / (roofY - tail));
      return max(lerp(xwr, xrr, k) - (P.bowR ?? 0.5) * 4 * k * (1 - k), xStern);
    },
    planH = outline(xm - xr((belt + roofY) / 2), xf((belt + roofY) / 2) - xm, wb, P.cabR ?? 5, P.cabF ?? 4),
    yLow = min(belt, beltR) - 1.2,
    capR = P.roofR ?? 1.5,
    T2 = 0.86;
  const houseAt = (s, t) => {
    const o = planH.at(s),
      top = roofE - P.camber * abs(o.X) ** 2.5,
      yk = top - capR * 0.75;
    let y,
      i = 0;
    if (t <= T2) y = lerp(yLow, yk, t / T2);
    else {
      const a = ((t - T2) / (1 - T2)) * (PI / 2);
      y = yk + capR * 0.75 * sin(a);
      i = capR * (1 - cos(a));
    }
    const k = max(0, (y - belt) / cab),
      w = wb - P.tumble * cab * (0.75 * k + 0.25 * k * k),
      x0 = o.X > 0 ? xm + o.X * (xf(min(y, yk)) - xm) : xm + o.X * (xm - xr(min(y, yk)));
    return {
      x: x0 - o.nx * i,
      y,
      z: max(0, o.Z * w - o.nz * i),
      top: yk,
      cf: (s - planH.front) * planH.total,
      cr: (planH.rear - s) * planH.total,
      e: edge(x0),
    };
  };
  const hs = planH.stations([30, 18, 10][lod], 0.3),
    house = new Panel(
      houseAt,
      hs,
      [
        [0, 0.17, 0.34, 0.5, 0.66, 0.78, T2, 0.92, 1],
        [0, 0.25, 0.6, T2, 0.93, 1],
        [0, 0.25, T2, 1],
      ][lod],
    );
  const roofSpine = spine((s) => houseAt(s, 1), 0.3, (xrf - xrr) * 0.24),
    halfRoof = (xrf - xrr) / 2 || 1,
    roofAt = (s, q) => {
      const a = houseAt(s, 1),
        xs = roofSpine.at(s, a.x),
        x = lerp(a.x, xs, q),
        rise = roofSpine.rise(xs),
        line = (v) => roofE - P.camber * min(1, abs((v - xm) / halfRoof)) ** 2.5;
      return {
        x,
        y: line(x) + (a.y - line(a.x)) * (1 - q) + P.roofCrown * rise * (1 - (1 - q) ** 2),
        z: a.z * (1 - q),
        q,
      };
    },
    roof = new Panel(
      roofAt,
      hs,
      [
        [0, 0.15, 0.4, 0.7, 1],
        [0, 0.3, 1],
        [0, 1],
      ][lod],
      true,
    );

  solidMesh.detail = glassMesh.detail = DETAIL[lod];
  const C = {
    P, L, hw, lod, belt, beltR, tail, nose, roofY, edge, fa, ra, rw, arch, xwr, xrr, xrf, xwf, wb, cab, yLow,
    shell, deck, house, roof, rail, sideOf: (x, y) => sideOf(C, x, y), solid: solidMesh, glass: glassMesh, plan, planH, xm, xf, xr, X,
  }; // prettier-ignore

  /* découpes */
  const bottom = (p) => p.e + 0.85 + P.kick * sstep(xm, xwr + 4, p.x),
    dlo = (p) =>
      every(
        1.1,
        p.cf + (P.pillarA ?? 0.9),
        p.y - (p.top - 0.25),
        bottom(p) - p.y,
        P.glassFrom === undefined ? p.cr + P.quarter + P.slant * (p.y - belt) : X(P.glassFrom) - p.x,
      ),
    screen = (p) => every(1.2, 0.8 - p.cf, p.y - (p.top - 0.05), p.e + 0.1 - p.y),
    rearLow =
      (P.glass ?? 1) < 1
        ? roofY - 0.6 + (tail - roofY + 0.6) * P.glass
        : min(tail + 0.7, roofY - cab * 0.62) + (P.rearLow || 0),
    back = (p) => every(1.5, (P.rearSide ?? 0.9) - p.cr, p.y - (p.top - 0.1), rearLow - p.y),
    glassMat = lod === 2 ? MAT.farGlass : P.privacy ? MAT.glassDark : MAT.glass,
    into = lod === 2 ? solidMesh : glassMesh,
    pane = (f, mat = glassMat) =>
      lod === 2
        ? { f, mat: MAT.farGlass }
        : {
            f: (p) => f(p) - 0.3,
            mat: MAT.rubber,
            depth: 0,
            inner: [{ f, mat: MAT.black, rim: MAT.rubber, depth: 0.1, inner: [{ f: (p) => f(p) + 0.45, mat, into, back: null }] }],
          }, // prettier-ignore
    posts = (P.posts || (P.doors > 3 ? [P.xB, P.xC] : [P.xB])).map(X);
  const sides = {
    f: (p) => dlo(p) - (P.chromeLine ? 0.35 : 0.22),
    mat: P.chromeLine ? MAT.chrome : MAT.rubber,
    inner: [
      ...(P.noPost
        ? []
        : posts.map((x, i) => ({
            f: (p) => every(0.2, dlo(p), abs(p.x - x - (P.lean ?? 0) * (p.y - belt)) - (i ? 0.3 : 0.75)),
            mat: MAT.black,
          }))),
      {
        f: dlo,
        mat: MAT.rubber,
        rim: MAT.rubber,
        depth: 0.12,
        inner: [{ f: (p) => dlo(p) + 0.1, mat: glassMat, into, back: null }],
      },
    ],
  };
  const roofMat = P.roofCol ? solid(P.roofCol, 0.3, 0, 1) : skin,
    lining = lod < 2 ? { back: MAT.headliner } : {};
  house.build(
    solidMesh,
    P.pillars ? solid(P.pillars, 0.3, 0, 1) : skin,
    [pane(screen), (P.glass ?? 1) > 0 && pane(back, P.privacyRear ? MAT.glassDark : glassMat), lod === 2 ? { f: dlo, mat: MAT.farGlass } : sides, ...(P.houseCuts?.(C) || [])],
    lining,
  ); // prettier-ignore
  const parts = { house: [0, solidMesh.idx.length] }, // triangles de chaque tôle
    panes = [0, glassMesh.idx.length];
  roof.build(solidMesh, roofMat, P.roofCuts?.(C) || []);
  if (lod < 2) {
    // ciel de toit : une nappe tendue sous le pavillon
    const rim = planH.stations(14).map((s) => houseAt(s, 1)),
      at = (p, z) => solidMesh.vert(p.x, p.y - 0.35, z, 0, -1, 0, MAT.headliner);
    for (let i = 1; i < rim.length; i++)
      solidMesh.quad(at(rim[i - 1], 0), at(rim[i], 0), at(rim[i], rim[i].z), at(rim[i - 1], rim[i - 1].z));
  }

  const wheelCut = (xa) => ({
      f: (p) => (p.z > hw * 0.5 ? hypot(p.x - xa, p.y - rw) - arch : 9),
      mat: null,
      rim: P.flares && P.flares !== true ? solid(P.flares, 0.6) : MAT.under,
      rimDepth: 1.3,
    }),
    band = (xa, mat, k) => ({
      f: (p) => (p.z > hw * 0.5 ? hypot(p.x - xa, p.y - rw) - arch - k : 9),
      mat,
    }),
    lights = lamps(C);
  const cuts = [
    ...axles.map(([x]) => wheelCut(x)),
    ...(P.cladding ? axles.map(([x]) => band(x, P.trim, 1.5)) : []),
    ...(typeof P.flares === 'string' ? axles.map(([x]) => band(x, solid(P.flares, 0.55), 1.4)) : []),
    ...lights.cuts,
    ...(P.cuts?.(C) || []),
    // boucliers en plastique : [matière, hauteur du haut à l'avant, à l'arrière]
    ...(P.bumper
      ? [
          P.bumper[1] && { f: (p) => every(0.4, p.y - P.bumper[1], fa + arch * 0.7 - p.x), mat: P.bumper[0] }, // prettier-ignore
          { f: (p) => every(0.4, p.y - P.bumper[2], p.x - ra + arch * 0.7), mat: P.bumper[0] },
        ]
      : []),
    { f: (p) => p.y - lerp(P.sill, P.chin, 0.5) - P.sillH - (P.cladding ? 0.9 : 0), mat: P.trim },
  ];
  const from = solidMesh.idx.length;
  shell.build(solidMesh, skin, cuts);
  parts.shell = [from, solidMesh.idx.length];
  // sous l'habitacle, la tôle est ouverte (en retrait du pied des vitres)
  const cabinHole = (p) => {
    const front = p.x > xm,
      n = front ? (P.cabF ?? 4) : (P.cabR ?? 5),
      a = (front ? xf(belt) - xm : xm - xr(tail)) - 2.4;
    return (abs((p.x - xm) / a) ** n + abs(p.z / (wb - 1.6)) ** n) ** (1 / n) - 1;
  };
  deck.build(solidMesh, skin, [...(P.deckCuts?.(C) || []), lod < 2 && { f: cabinHole, mat: null }]);
  parts.deck = [parts.shell[1], solidMesh.idx.length];

  if (lod < 2) {
    lights.dress();
    trims(C);
  }
  if (lod < 2) {
    bars(C, P.frontBars?.(C));
    bars(C, P.rearBars?.(C), rearOf);
    // bandes de flanc : [matière, largeur, relief, abscisses de début et de fin (fractions), hauteur]
    for (const [mat, w, lift, a, b, y, y2 = y] of P.sideBars || [])
      shell.strip(solidMesh, Array.from({ length: 13 }, (_, i) => sideOf(C, X(lerp(a, b, i / 12)), lerp(y, y2, i / 12))), w, mat, lift); // prettier-ignore
  }
  P.dress?.(C);
  // sur la portière, sauf quand elle s'arrête derrière lui
  const x0 = min(xwf - 1.2, fa - arch - 0.9),
    held = lod < 2 && !P.noDoors && (P.overWheel || xwf - (P.mirrorX ?? 3.4) < x0);
  solidMesh.moving(0, 0, 0, held ? MOVE.door : MOVE.body, () => mirrors(C));
  parts.rest = [parts.deck[1], solidMesh.idx.length];
  for (const [x, kind] of axles) {
    if (arch > 0) wheelWell(C, x);
    wheel(C, x, kind);
  }
  const half = [solidMesh.idx.length, glassMesh.idx.length];
  solidMesh.mirror({ v: 0, i: 0 });
  glassMesh.mirror({ v: 0, i: 0 });
  C.parts = { ...parts, panes };
  const door = P.noDoors && P.doorB === undefined ? null : doorPlan(C);
  if (door && lod < 2) {
    const left = (range, n) => range.map((i) => i + n);
    for (const k in parts) parts[k] = left(parts[k], half[0]);
    cutDoor(C, door, parts, left(panes, half[1]));
  }
  if (lod < 2) {
    if (!P.noCabin) cabin(C, door);
    if (P.antenna !== false) solidMesh.tube([[xrr + 3, roofY - 0.1, 0], [xrr + 1.2, roofY + 1.6, 0]], [0.22, 0.1], 5, MAT.rubber); // prettier-ignore
    plates(C);
    const own = solidMesh.idx.length;
    P.dressOnce?.(C);
    if (door) cutTrims(C, door, own, solidMesh.idx.length);
    solidMesh.compact();
    glassMesh.compact();
  }
  if (!P.noShade) groundShade(glassMesh, L, P.W);
  return { solid: solidMesh, glass: glassMesh, door: door?.info || P.door };
}

/* ---------- repères posés sur la tôle ---------- */
const sideOf = (C, x, y) =>
    C.shell.find((p) => p.x, x, (p) => p.y, y, C.plan.rear * 0.9, 1 - (1 - C.plan.front) * 0.9),
  frontOf = (C, z, y) => C.shell.find((p) => p.z, z, (p) => p.y, y, C.plan.front, 1),
  rearOf = (C, z, y) => C.shell.find((p) => p.z, z, (p) => p.y, y, 0, C.plan.rear), // prettier-ignore
  wallOf = (C, x, y) =>
    C.house.find((p) => p.x, x, (p) => p.y, y, C.planH.rear * 0.9, 1 - (1 - C.planH.front) * 0.9), // prettier-ignore
  sternOf = (C, z, y) => C.house.find((p) => p.z, z, (p) => p.y, y, 0, C.planH.rear); // prettier-ignore
/** Repère sur une tôle : z sort de la surface, y monte, x complète. */
function frameOn(panel, { s, t }, out = 0) {
  const p = panel.at(s, t),
    z = new T.Vector3(...panel.normal(s, t)),
    x = new T.Vector3(0, 1, 0).cross(z).normalize(),
    y = new T.Vector3().crossVectors(z, x);
  return new T.Matrix4().makeBasis(x, y, z).setPosition(p.x + z.x * out, p.y + z.y * out, p.z + z.z * out);
}

/* ---------- optiques ---------- */
/**
 * Phares et feux : contours en [distance le long de la caisse depuis l'axe, hauteur sous le bord de la tôle],
 * la distance en demi-largeurs (1 : le coin) et la hauteur en unités.
 */
function lamps(C) {
  const { P, shell, solid: mesh, glass, lod } = C,
    cuts = [],
    front = P.lamp && polygon(P.lamp.pts.map(([t, y]) => [t * C.hw, y]), P.lamp.r ?? 0.3), // prettier-ignore
    rear = P.tailLamp && polygon(P.tailLamp.pts.map(([t, y]) => [t * C.hw, y]), P.tailLamp.r ?? 0.3), // prettier-ignore
    fLamp = (p) => (p.x > 0 ? front(p.tf * C.hw, p.up) : 9),
    fTail = (p) => (p.x < 0 ? rear(p.tr * C.hw, p.up) : 9);
  if (front) {
    if (lod === 2) cuts.push({ f: fLamp, mat: MAT.lamp });
    else
      cuts.push({
        f: (p) => fLamp(p) - 0.15,
        mat: MAT.black,
        inner: [
          { f: fLamp, mat: P.lamp.bucket || MAT.bucketDark, depth: P.lamp.depth ?? 0.9, rim: MAT.black },
        ],
      });
  }
  if (rear)
    cuts.push(
      lod === 2
        ? { f: fTail, mat: MAT.tail }
        : {
            f: (p) => fTail(p) - 0.12,
            mat: MAT.black,
            inner: [
              {
                f: fTail,
                mat: P.tailLamp.mat || MAT.tail,
                inner: (P.tailLamp.parts || []).map(({ pts, mat, r = 0.1 }) => {
                  const g = polygon(
                    pts.map(([t, y]) => [t * C.hw, y]),
                    r,
                  );
                  return { f: (p) => g(p.tr * C.hw, p.up), mat };
                }),
              },
            ],
          },
    );
  // coordonnées (s, t) d'un point d'optique
  const at = (isFront) => (d, up) =>
    shell.find((p) => (isFront ? p.tf : p.tr), d, (p) => p.up, up, isFront ? 0.5 : 0, isFront ? 1 : 0.5); // prettier-ignore
  return {
    cuts,
    dress() {
      const f = at(true),
        r = at(false);
      if (front) {
        // glace du phare, au ras de la tôle
        for (const [d, y, rad] of P.lamp.eyes || [])
          mesh.within(frameOn(shell, f(d, y), -(P.lamp.depth ?? 0.9)), () => {
            const k = rad;
            mesh.lathe(0, 0, 0, [[k * 1.3, 0], [k * 1.25, 0.55], [k * 1.05, 0.6], [k * 0.8, 0.12]], 16, MAT.bucket); // prettier-ignore
            mesh.ball(0, 0, 0.1, k * 0.8, k * 0.8, 0.4, 12, MAT.lamp, 0);
          });
        for (const [mat, w, ...pts] of P.lamp.lines || [])
          shell.strip(
            mesh,
            pts.map(([d, y]) => f(d, y)),
            w,
            mat,
            -(P.lamp.depth ?? 0.9) + 0.35,
          );
        if (!P.lamp.bare)
          new Panel(shell.at, C.plan.stations(44).filter((s) => s > 0.6), [0.3, 0.42, 0.5, 0.58, 0.66, 0.74, 0.82, 0.88, 0.94, 1]).build(glass, null, [{ f: fLamp, mat: MAT.lens }]); // prettier-ignore
      }
      // clignotant avant, à l'angle de l'optique
      const eye = P.lamp?.eyes?.[0];
      if (eye) mesh.within(frameOn(shell, f(P.lamp.corner ?? 1.16, eye[1]), 0.06), () => mesh.box(0, 0, 0, 1.7, 0.65, 0.3, 0.14, MAT.signal)); // prettier-ignore
      const back = P.tailLamp;
      if (
        back &&
        ![...(back.parts || []), ...(back.lines || []).map(([mat]) => ({ mat }))].some(
          (p) => p.mat === MAT.signal,
        )
      ) {
        // clignotant arrière, au coeur du feu
        const mid = (k) => back.pts.reduce((v, p) => v + p[k], 0) / back.pts.length,
          size = (k) => max(...back.pts.map((p) => p[k])) - min(...back.pts.map((p) => p[k])),
          at = min(0.92, mid(0)),
          half = min(0.13, size(0) * 0.22);
        shell.strip(mesh, [-half, 0, half].map((d) => r(at + d, mid(1) - size(1) * 0.12)), min(0.55, size(1) * 0.3), MAT.signal, 0.07); // prettier-ignore
      }
      for (const [mat, w, ...pts] of P.tailLamp?.lines || [])
        shell.strip(
          mesh,
          pts.map(([d, y]) => r(d, y)),
          w,
          mat,
          0.06,
        );
      for (const [d, y, rad, mat] of P.tailLamp?.eyes || [])
        mesh.within(frameOn(shell, r(d, y), 0), () => {
          mesh.lathe(0, 0, 0, [[rad, 0], [rad, 0.3], [rad * 0.85, 0.3]], 16, MAT.black); // prettier-ignore
          mesh.ball(0, 0, 0.05, rad * 0.85, rad * 0.85, 0.35, 14, mat || MAT.tail, 0);
        });
    },
  };
}

/* ---------- calandre ---------- */
/** Emblème simplifié, dans le repère courant (face vers +z), de rayon k. */
const BADGES = {
  diamond(mesh, k) {
    const at = (r) => [[0, r * 1.3], [-r, 0], [0, -r * 1.3], [r, 0]]; // prettier-ignore
    const [a, b] = [at(k), at(k * 0.55)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        mid = [(a[i][0] + b[i][0]) / 2, (a[i][1] + b[i][1]) / 2, 0.35],
        next = [(a[j][0] + b[j][0]) / 2, (a[j][1] + b[j][1]) / 2, 0.35];
      mesh.face([[...a[i], 0], [...a[j], 0], next, mid], MAT.chrome); // prettier-ignore
      mesh.face([mid, next, [...b[j], 0], [...b[i], 0]], MAT.chrome); // prettier-ignore
    }
  },
  shield(mesh, k) {
    mesh.face([[-k, k, 0.2], [-k * 0.8, -k * 0.5, 0.2], [0, -k * 1.2, 0.2], [k * 0.8, -k * 0.5, 0.2], [k, k, 0.2]], MAT.black); // prettier-ignore
    mesh.tube([[-k * 0.35, k * 0.6, 0.25], [k * 0.4, k * 0.2, 0.25], [-k * 0.1, -k * 0.2, 0.25], [k * 0.1, -k * 0.8, 0.25]], k * 0.16, 5, MAT.chrome); // prettier-ignore
  },
  chevrons(mesh, k) {
    for (const y of [0, k * 0.75])
      mesh.tube([[-k, y - k * 0.7, 0.2], [0, y, 0.3], [k, y - k * 0.7, 0.2]], k * 0.17, 5, MAT.chrome); // prettier-ignore
  },
  roundel(mesh, k) {
    mesh.lathe(0, 0, 0, [[k, 0], [k, 0.25], [k * 0.7, 0.25]], 18, MAT.black); // prettier-ignore
    for (let i = 0; i < 4; i++)
      mesh.lathe(0, 0, 0, [[k * 0.7, 0.25], [0, 0.25]], 5, i % 2 ? MAT.plate : MAT.plateBlue, (i * PI) / 2, ((i + 1) * PI) / 2); // prettier-ignore
  },
  rings(mesh, k) {
    for (const i of [-1.5, -0.5, 0.5, 1.5])
      mesh.lathe(i * k * 1.4, 0, 0, [[k, 0], [k, 0.25], [k * 0.78, 0.25], [k * 0.78, 0]], 16, MAT.chrome); // prettier-ignore
  },
  disc(mesh, k) {
    mesh.lathe(0, 0, 0, [[k, 0], [k, 0.2], [k * 0.85, 0.25], [0, 0.3]], 18, MAT.chrome); // prettier-ignore
  },
  crest(mesh, k) {
    mesh.face([[-k * 0.8, k, 0.15], [-k * 0.7, -k * 0.6, 0.15], [0, -k * 1.1, 0.15], [k * 0.7, -k * 0.6, 0.15], [k * 0.8, k, 0.15]], solid('#d9a916', 0.3, 0.3, 0.8)); // prettier-ignore
    mesh.box(0, 0, 0.18, k * 0.4, k * 0.9, 0.1, 0, MAT.ink);
  },
  oval(mesh, k) {
    mesh.within(new T.Matrix4().makeScale(1.6, 1, 1), () => {
      mesh.lathe(0, 0, 0, [[k, 0], [k, 0.2], [k * 0.8, 0.25]], 18, MAT.chrome); // prettier-ignore
      mesh.lathe(0, 0, 0, [[k * 0.8, 0.22], [0, 0.22]], 18, MAT.policeRed); // prettier-ignore
    });
  },
};
/** Barrettes, emblèmes : [matière, largeur, relief, ...points (z, y)] sur la face avant ou arrière. */
function bars(C, list = [], where = frontOf) {
  for (const [mat, w, lift, ...pts] of list)
    C.shell.strip(
      C.solid,
      pts.map(([z, y]) => where(C, z, y)),
      w,
      mat,
      lift,
    );
}

/* ---------- joints, poignées, essuie-glaces ---------- */
function trims(C) {
  const {
      P,
      shell,
      deck,
      house,
      roof,
      planH,
      solid: mesh,
      edge,
      rail,
      fa,
      ra,
      rw,
      arch,
      xwf,
      X,
      hw,
      lod,
    } = C,
    seam = (pts, w = 0.13) =>
      shell.strip(
        mesh,
        pts.map(([x, y]) => sideOf(C, x, y)),
        w,
        MAT.seam,
      ),
    line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => lerp(v, b[k], i / n))),
    low = P.sill + P.sillH + 0.5,
    x0 = min(xwf - 1.2, fa - arch - 0.9),
    xB = X(P.xB),
    five = P.doors > 3,
    x2 = five ? max(X(P.xC), ra - 1) : xB,
    n = lod ? 3 : 7;
  if (!P.noDoors) {
    seam(line([x0 + 0.6, rail(x0) - 0.1], [x0, low + 1], n));
    seam([[x0, low + 1], [x0 - 0.4, low + 0.15], [x0 - 1.2, low], ...line([x0 - 2, low], [five ? ra + arch + 0.9 : xB + 1.2, low], n)]); // prettier-ignore
    seam(line([xB, rail(xB) - 0.1], [xB, low], n));
    if (five) {
      // la porte arrière contourne le passage de roue
      const pts = line([x2, rail(x2) - 0.1], [x2, rw + arch + 1.2], 3);
      for (let i = 0; i <= n; i++) {
        const a = lerp(Math.acos(min(1, (x2 - ra) / (arch + 0.9))), 0.02, i / n);
        pts.push([ra + (arch + 0.9) * cos(a), max(low, rw + (arch + 0.9) * sin(a))]);
      }
      pts.push([ra + arch + 0.9, low]);
      seam(pts.filter((p, i) => !i || hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.3));
    }
    // poignées
    const handle = (x) =>
      mesh.within(frameOn(shell, sideOf(C, x, edge(x) - (P.handleY ?? 2.3)), 0.12), () => {
        mesh.box(0, 0, 0, 1.5, 0.75, 0.1, 0.05, MAT.seam);
        mesh.box(0, 0.05, 0.25, 2.5, 0.45, 0.36, 0.16, P.handles || MAT.paint);
      });
    mesh.moving(0, 0, 0, lod < 2 ? MOVE.door : MOVE.body, () => handle(xB + (five ? 2.6 : 2.8)));
    if (five && !P.noRearHandle) handle(x2 + 2.8);
  }
  if (!P.noDitch)
    roof.strip(mesh, line([planH.rear * 1.15], [1 - (1 - planH.front) * 1.3], lod ? 6 : 12).map(([s]) => ({ s, t: 0.1 })), 0.16, MAT.seam); // prettier-ignore
  // capot et hayon
  const sHood = deck.find((p) => p.x, xwf + 0.6, (p) => p.q, 0.09, 0.5, 1).s; // prettier-ignore
  if (!P.noHood)
    deck.strip(
      mesh,
      line([sHood], [1], lod ? 10 : 22).map(([s]) => ({ s, t: P.hoodT ?? 0.09 })),
      0.14,
      MAT.seam,
    );
  const by = lerp(P.heel, edge(-C.L / 2), 0.53),
    zt = hw * (P.hatchW ?? 0.76),
    rearLine = (pts) =>
      shell.strip(
        mesh,
        pts.map(([z, y]) => rearOf(C, z, y)),
        0.14,
        MAT.seam,
      );
  if (!P.noHatch) {
    rearLine(line([0, by], [zt - 0.6, by], 5));
    rearLine([[zt - 0.6, by], [zt, by + 0.6], ...line([zt, by + 1], [zt, edge(-C.L / 2) - 0.15], 3)]); // prettier-ignore
  }
  // jonctions des boucliers avec les ailes
  if (!P.noBumpers) {
    seam(line([fa + arch * 0.95, rw + arch * 0.4], [C.L / 2 - 2.4, rw + arch * 0.45], 3));
    seam(line([ra - arch * 0.86, rw + arch * 0.62], [-C.L / 2 + 1.6, by], 3));
  }
  // essuie-glaces, à plat au pied du pare-brise
  if (lod) return;
  const wiper = (z0, z1, y1) =>
    house.strip(
      mesh,
      [0, 0.33, 0.66, 1].map(
        (k) =>
        house.find((p) => p.z, lerp(z0, z1, k), (p) => p.y, lerp(edge(xwf) + 0.55, y1, k), C.planH.front, 1), // prettier-ignore
      ),
      0.22,
      MAT.rubber,
      0.12,
    );
  if (!P.noWipers) wiper(1.5, C.wb * 0.64, edge(xwf) + 1.3);
}

function mirrors(C) {
  const { P, solid: mesh, shell, edge, xwf, wb, lod } = C;
  if (P.noMirrors) return;
  const x = xwf - (P.mirrorX ?? 3.4),
    y = edge(x) + (P.mirrorY ?? 1.8),
    z = wb + 1.75,
    mat = P.mirrorMat || MAT.paint;
  if (lod === 2) return mesh.box(x, y, z, 1.6, 1.7, 2.6, 0.4, mat);
  // le bras part de la tôle, plus ou moins loin selon le galbe de la portière
  const foot = shell.at(...Object.values(sideOf(C, x, edge(x) - 0.5))).z - 0.3;
  mesh.tube([[x + 0.1, edge(x) - 0.4, foot], [x + 0.1, y - 0.9, wb + 0.5], [x, y - 0.6, wb + 1.4]], [0.5, 0.42, 0.4], 7, MAT.plastic); // prettier-ignore
  mesh.box(x, y, z, 1.7, 1.85, 2.7, 0.75, mat);
  mesh.box(x - 0.6, y, z, 0.6, 1.3, 2.1, 0.2, MAT.black);
  mesh.box(x - 0.86, y, z, 0.12, 1.05, 1.8, 0.05, MAT.chrome);
  mesh.box(x + 0.8, y - 0.3, z + 0.65, 0.12, 0.2, 1, 0.05, MAT.signal);
}

/** Intérieur du passage de roue : sans lui on verrait à travers la voiture. */
function wheelWell({ solid: mesh, hw, rw, arch, lod }, x) {
  const n = lod === 2 ? 6 : 14,
    r = arch + 0.05,
    zi = hw - 6.5,
    zo = hw - 0.9,
    pt = (i, z) => {
      const a = lerp(-0.25, PI + 0.25, i / n);
      return [x + r * cos(a), rw + r * sin(a), z];
    };
  for (let i = 0; i < n; i++)
    mesh.face([pt(i, zi), pt(i + 1, zi), pt(i + 1, zo), pt(i, zo)].reverse(), MAT.under);
  mesh.face(Array.from({ length: n + 1 }, (_, i) => pt(i, zi)), MAT.under); // prettier-ignore
}

/* ---------- habitacle ---------- */
function cabin(C, door) {
  const { P, solid: mesh, wb, xwf, xrf, xrr, belt, roofY, cab, lod, xf, xr } = C,
    w = wb - 1.2,
    x1 = xf(belt) - 1.6,
    x0 = P.tub !== undefined ? C.X(P.tub) : max(xr(belt), xrr - 3) + 1.4,
    y0 = 4.6,
    y1 = belt + 0.2,
    m = MAT.inside;
  // baignoire sombre : flancs, tablier et plancher
  const from = mesh.idx.length;
  mesh.face([[x0, y0, w], [x1, y0, w], [x1, y1, w], [x0, y1, w]].reverse(), m); // prettier-ignore
  C.parts.tub = [from, mesh.idx.length];
  if (door) {
    innerWall(C, door, x0, x1, y0, y1, m);
    doorway(C, door, x0, x1);
  } else mesh.face([[x0, y0, -w], [x1, y0, -w], [x1, y1, -w], [x0, y1, -w]], m); // prettier-ignore
  mesh.face([[x0, y0, -w], [x0, y1, -w], [x0, y1, w], [x0, y0, w]], m); // prettier-ignore
  mesh.face([[x0, y0, -w], [x0, y0, w], [x1, y0, w], [x1, y0, -w]], m); // prettier-ignore
  mesh.box(x1 - 4, belt - 1.2, 0, 5, 2.4, w * 2 - 2.4, 0.9, m); // planche de bord
  if (x0 < xrr + 1 && P.tub === undefined) mesh.box(x0 + 1.4, C.beltR - 0.5, 0, 3.4, 0.5, w * 2 - 1, 0.1, m); // plage arrière
  const seatX = P.seatX ?? min(xrf - 4.5, xwf - 13),
    head = min(roofY - 3.3, belt + cab * 0.62),
    seat = (x, z, wide) => {
      mesh.box(x + 1.8, 6.6, z, 6.6, 2, wide, 0.7, MAT.insideSoft);
      const lean = new T.Matrix4().makeRotationZ(0.2).setPosition(x - 1.6, 7, z);
      mesh.within(lean, () => {
        mesh.box(0, (head - 8) / 2, 0, 1.9, head - 8, wide, 0.8, MAT.insideSoft);
        if (wide < 8) mesh.box(-0.1, head - 6.5, 0, 1.2, 2, 3.4, 0.5, MAT.insideSoft);
      });
    };
  const zs = wb * 0.47;
  seat(seatX, -zs, 6.4);
  mesh.moving(0, 0, 0, P.entry ? MOVE.shut : MOVE.body, () => seat(seatX, zs, 6.4));
  if (P.doors > 3 && !P.noBench) seat(max(x0 + 3.5, seatX - 11.5), 0, wb * 1.55);
  if (lod) return;
  // volant, puis le conducteur (à gauche)
  mesh.within(new T.Matrix4().makeRotationZ(-1.05).setPosition(seatX + 7.2, belt - 0.4, -zs), () => {
    const ring = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * PI * 2;
      return [2.5 * cos(a), 0, 2.5 * sin(a)];
    });
    mesh.tube(ring, 0.22, 5, MAT.rubber, false);
    mesh.box(0, -0.1, 0, 0.7, 0.3, 4.6, 0.1, MAT.rubber);
  });
  mesh.moving(0, 0, 0, MOVE.driver, () => driver(mesh, seatX, -zs, head, belt));
  if (door) legs(C, door);
}
function driver(mesh, x, z, head, belt) {
  const y = head + 0.4;
  mesh.ball(x - 0.4, y, z, 1.45, 1.75, 1.25, 10, MAT.skin);
  mesh.ball(x - 0.8, y + 0.45, z, 1.45, 1.5, 1.42, 10, MAT.hair, -0.1);
  mesh.tube([[x - 0.8, 6.5, z], [x - 0.9, y - 5, z], [x - 0.8, y - 3.2, z], [x - 0.6, y - 1.6, z]], [2.4, 2.9, 2.5, 0.8], 10, MAT.shirt); // prettier-ignore
  for (const s of [-1, 1])
    mesh.tube([[x - 0.6, y - 3.6, z + s * 2.6], [x + 2.6, y - 5.6, z + s * 3], [x + 6.4, belt + 0.4, z + s * 1.9]], [1, 0.85, 0.6], 7, MAT.shirt); // prettier-ignore
}

/* ---------- plaques et ombre de contact ---------- */
/** Texte en traits posé sur le plan z = 0 du repère courant. */
function lettering(mesh, text, h, w, mat) {
  for (const line of strokes(text, h, w))
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]],
        l = hypot(b[0] - a[0], b[1] - a[1]) || 1,
        [dx, dy] = [((b[0] - a[0]) / l) * w * 0.5, ((b[1] - a[1]) / l) * w * 0.5];
      mesh.face(
        [
          [a[0] - dx + dy, a[1] - dy - dx, 0],
          [b[0] + dx + dy, b[1] + dy - dx, 0],
          [b[0] + dx - dy, b[1] + dy + dx, 0],
          [a[0] - dx - dy, a[1] - dy + dx, 0],
        ],
        mat,
      );
    }
}
/** Plaque française dans le repère courant, face vers +z. */
function plate(mesh, lod, text = 'GT-785-RB', w = 7.2) {
  mesh.box(0, 0, 0, w + 0.3, 1.75, 0.3, 0.08, MAT.black);
  mesh.box(0, 0, 0.1, w, 1.5, 0.24, 0.05, MAT.plate);
  if (lod < 2) for (const s of [-1, 1]) mesh.face([[s * (w / 2 - 0.35) - 0.35, -0.72, 0.235], [s * (w / 2 - 0.35) + 0.35, -0.72, 0.235], [s * (w / 2 - 0.35) + 0.35, 0.72, 0.235], [s * (w / 2 - 0.35) - 0.35, 0.72, 0.235]], MAT.plateBlue); // prettier-ignore
  if (!lod) mesh.within(new T.Matrix4().makeTranslation(0, 0, 0.24), () => lettering(mesh, text, 0.86, 0.12, MAT.ink)); // prettier-ignore
}
function plates(C) {
  const { P, shell, solid: mesh, lod } = C;
  if (P.badge) {
    const [kind, k, y, back, kBack = k * 0.8] = P.badge;
    if (y) mesh.within(frameOn(shell, frontOf(C, 0, y), P.badgeOut || 0.05), () => BADGES[kind](mesh, k));
    if (back) mesh.within(frameOn(shell, rearOf(C, 0, back), 0.05), () => BADGES[kind](mesh, kBack));
  }
  if (P.plateF) mesh.within(frameOn(shell, frontOf(C, 0, P.plateF), 0.18), () => plate(mesh, lod, P.plateText)); // prettier-ignore
  if (P.plateR) mesh.within(frameOn(shell, rearOf(C, 0, P.plateR), 0.18), () => plate(mesh, lod, P.plateText)); // prettier-ignore
}

const DARK = { ...MAT.glass, r: 0, g: 0, b: 0, rough: 1, metal: 1, coat: 0.88 },
  FADE = { ...DARK, coat: 0 },
  NEON = { ...DARK, g: 255, b: 208, metal: 0.5, coat: 0.7 },
  NEON_FADE = { ...NEON, coat: 0 };
/** Ombre de contact sous la caisse, et halo des voitures tunées : deux nappes transparentes posées au sol. */
function groundShade(mesh, L, W) {
  const sheet = (mat, out, core, y, grow) => {
    const n = 28,
      ring = (k, m) =>
        Array.from({ length: n }, (_, i) => {
          const a = (i / n) * PI * 2,
            c = cos(a),
            s = sin(a),
            r = (abs(c) ** 5 + abs(s) ** 5) ** (-1 / 5);
          return mesh.vert(c * r * (L / 2 + k), y, -s * r * (W / 2 + k), 0, 1, 0, m);
        }),
      a = ring(core, mat),
      b = ring(grow, out),
      c = mesh.vert(0, y, 0, 0, 1, 0, mat);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      mesh.tri(c, a[i], a[j]);
      mesh.quad(a[i], b[i], b[j], a[j]);
    }
  };
  mesh.moving(0, 0, 0, MOVE.ground, () => sheet(DARK, FADE, -min(3.2, W * 0.25), 0.32, 2.4));
  mesh.moving(0, 0, 0, MOVE.neon, () => sheet(NEON, NEON_FADE, -1, 0.5, 9));
}

export {
  BASE,
  DETAIL,
  buildCar,
  frameOn,
  groundShade,
  lerp,
  lettering,
  outline,
  plate,
  rearOf,
  sideOf,
  sternOf,
  wallOf,
};
