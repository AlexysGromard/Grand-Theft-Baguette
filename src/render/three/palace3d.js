// Le Louvre vu de la rue (#174) : ailes et pavillons du palais, pyramides de verre, bassins et cour Napoléon. Emprise
// au sol dans world/louvre.js ; la pierre et ses outils viennent des autres monuments (landmarks3d.js).
import * as T from 'three';
import { PI, TAU, mulberry } from '../../core/utils.js';
import { block, pane, sidesOf } from './facades.js';
import { ctex, mat, scene } from './engine.js';
import { at, place } from './kit.js';
import {
  balustrade,
  bay,
  circle,
  facing,
  figure,
  plate,
  rect,
  slab,
  solid,
  stone,
  worn,
} from './landmarks3d.js';
import { glowing, lit, patchShader } from './materials.js';
import { placeLamp } from './props3d.js';
import { roofMats, sheet } from './roofs.js';
import { ball, drum, tube } from './shapes.js';
import { waterMat } from './water.js';

const [slate] = roofMats({ roof: 'mansard', tint: 0 }),
  lead = sheet('#7d868c'),
  steel = mat('#5c6368'),
  granite = mat('#3f4145'),
  FRAME = '#d8cfbc'; // menuiseries

/** Calcaire blond du Louvre : la pierre des monuments, réchauffée dans la couleur des sommets. */
const HONEY = [0.95, 0.87, 0.76];
function blond(geo, material) {
  if (material !== stone && material !== worn) return;
  const c = geo.getAttribute('color').array;
  for (let i = 0; i < c.length; i++) c[i] *= HONEY[i % 3];
}
// moulures et chapiteaux : leur ombre ne se voit pas et redessinait un tiers du palais dans chaque carte d'ombre
const SMALL_PART = 16,
  sizeOf = (geo) => {
    geo.computeBoundingBox();
    return geo.boundingBox.getSize(new T.Vector3()).length();
  };
const build = (geo, material) => {
    solid(geo, material);
    blond(geo, material);
  },
  front = (...place) => {
    const put = facing(...place);
    return (geo, material, shadow = sizeOf(geo) > SMALL_PART) => {
      put(geo, material, shadow);
      blond(geo, material);
    };
  };

/* ---------- façades ---------- */
// étages des ailes, puis ceux que les pavillons ont en plus
const GROUND = 52,
  FIRST = 57,
  ATTIC = 104,
  WING_H = 130,
  PAVILION_H = 172,
  DEEP = 5; // retrait des fenêtres

/** Repère d'une façade : put() (landmarks3d.js), le côté f (facades.js) et sa demi-longueur. */
function wallOf(r, side) {
  const f = sidesOf(r)[side],
    x = f.a[0] + (f.u[0] * f.len) / 2,
    z = f.a[1] + (f.u[1] * f.len) / 2,
    way = f.u[0] * f.n[1] - f.u[1] * f.n[0]; // sens de put() par rapport à f
  return { put: front(x, z, ...f.n), f, half: f.len / 2, t: (s) => f.len / 2 + way * s };
}
/** Fenêtre au fond de sa baie, derrière le mur percé. */
function sash(w, x, width, y0, y1, seed, deep = DEEP) {
  const t = w.t(x);
  pane(w.f, t - width / 2, t + width / 2, y0, y1, -deep, 'lucarne', FRAME, seed, 0.75);
}
/** Archivolte : bandeau autour du cintre d'une baie de largeur width, ouvert par le bas. */
function archivolt(put, x, width, y1, d = 1.1) {
  const y0 = y1 - width / 2,
    outer = bay(x, width + 3.4, y0, y1 + 1.7, true),
    inner = bay(x, width, y0, y1, true);
  put(plate([...outer.slice(1), outer[0], inner[0], ...inner.slice(1).reverse()], [], 0, d), worn);
}
/** Colonne corinthienne, base et chapiteau compris. */
function column(put, x, y0, y1, d, r = 2.1) {
  put(slab(x - r * 1.5, x + r * 1.5, y0, y0 + 1.6, d - r * 1.5, d + r * 1.5), stone);
  put(new T.CylinderGeometry(r * 0.86, r, y1 - y0 - 6, 9).translate(x, (y0 + y1) / 2 - 1.6, d), stone);
  put(new T.CylinderGeometry(r * 1.5, r * 0.9, 4, 8).translate(x, y1 - 2.8, d), worn);
  put(slab(x - r * 1.6, x + r * 1.6, y1 - 1, y1, d - r * 1.6, d + r * 1.6), stone);
}
/** Corniche à trois ressauts, sous la hauteur y. */
function cornice(put, half, y, out) {
  put(slab(-half - out * 0.3, half + out * 0.3, y - 5, y - 2.6, -DEEP, out * 0.35), stone);
  put(slab(-half - out * 0.7, half + out * 0.7, y - 2.6, y - 1.2, -DEEP, out * 0.75), stone);
  put(slab(-half - out, half + out, y - 1.2, y, -DEEP, out), stone);
}
/** Fronton au-dessus d'une fenêtre : triangulaire ou cintré. */
function pediment(put, x, w, y, h, d, round) {
  const top = round
    ? Array.from({ length: 7 }, (_, k) => [
        x + (w / 2) * Math.cos((PI * k) / 6),
        y + h * Math.sin((PI * k) / 6),
      ])
    : [
        [x + w / 2, y],
        [x, y + h],
        [x - w / 2, y],
      ];
  put(plate(top, [], 0, d * 0.55), worn);
  put(slab(x - w / 2 - 0.6, x + w / 2 + 0.6, y - 1.4, y, 0, d), stone);
  if (round) {
    const inner = top.map(([a, b]) => [x + (a - x) * 0.84, y + (b - y) * 0.76]);
    put(plate([...top, ...inner.reverse()], [], 0, d), stone);
  } else
    for (const s of [-1, 1])
      put(
        plate(
          [
            [x, y + h + 0.9],
            [x + s * (w / 2 + 0.6), y + 0.6],
            [x + s * (w / 2 + 0.6), y - 0.8],
            [x, y + h - 1.3],
          ],
          [],
          0,
          d,
        ),
        stone,
      );
}
/** Trois étages d'une aile ; court : arcades au rez-de-chaussée et grands hommes sur la corniche. */
function wingFront(r, side, court, rnd) {
  const w = wallOf(r, side),
    { put, half } = w,
    n = Math.max(2, Math.round((2 * half) / 27)),
    step = (2 * half) / n,
    holes = [];
  for (let k = 0; k < n; k++) {
    const x = -half + (k + 0.5) * step;
    if (court) {
      holes.push(bay(x, 17, 0, 45, true));
      sash(w, x, 19, 6, 46, rnd());
      put(slab(x - 9, x + 9, 0, 7, -DEEP - 1, -DEEP + 1), worn);
      archivolt(put, x, 17, 45);
      put(slab(x - 1.6, x + 1.6, 43.5, 49, 0, 2.2), stone);
    } else {
      holes.push(bay(x, 13, 14, 42, true));
      sash(w, x, 14, 13.5, 43, rnd());
      put(slab(x - 8.6, x + 8.6, 11.4, 13.6, 0, 2), stone);
    }
    holes.push(rect(x - 6.6, x + 6.6, 63, 93));
    sash(w, x, 13.6, 62.6, 93.4, rnd());
    // chambranle, balustres d'appui et fronton de l'étage noble
    put(plate(rect(x - 8.4, x + 8.4, 61.6, 95), [rect(x - 6.6, x + 6.6, 63, 93)], 0, 1.2), stone);
    put(slab(x - 9, x + 9, 60, 61.8, 0, 2.4), stone);
    pediment(put, x, 19, 96.4, 5.4, 2.8, k % 2 === 0);
    holes.push(bay(x, 10, 109, 122, true));
    sash(w, x, 11, 108.6, 122.6, rnd());
    put(plate(bay(x, 12.6, 107.8, 123.6, true), [bay(x, 10, 109, 122, true)], 0, 0.9), worn);
    lucarne(w, x, WING_H + 8, 9, rnd());
  }
  put(plate(rect(-half, half, 0, WING_H - 2), holes, -DEEP, 0), stone);
  put(slab(-half, half, 0, 8, -DEEP - 1, 1.2), worn);
  for (const y of court ? [] : [20, 27, 34, 41])
    for (let k = 0; k <= n; k++) {
      const x = -half + k * step;
      put(slab(x - 5.4, x + 5.4, y - 2.6, y + 2.6, -1, 0.7), stone, false); // chaînes de bossages
    }
  cornice(put, half, FIRST - 1, 4);
  for (let k = 0; k <= n; k++) {
    const x = Math.min(half - 2.6, Math.max(-half + 2.6, -half + k * step));
    if (court) {
      put(slab(x - 2.4, x + 2.4, 8, GROUND - 1, -1, 2), stone);
      if (k > 0 && k < n) {
        // les grands hommes, debout sur la corniche des arcades
        put(slab(x - 2.4, x + 2.4, FIRST - 1, FIRST + 3, 0, 4.4), stone);
        put(figure(x, FIRST + 3, 2.4, 1.25, (rnd() - 0.5) * 0.8), worn);
      }
    }
    put(slab(x - 2.2, x + 2.2, FIRST, ATTIC - 4, -1, 1.5), stone);
    put(slab(x - 3, x + 3, ATTIC - 8, ATTIC - 4, -1, 2.4), worn);
    put(slab(x - 1.8, x + 1.8, ATTIC, WING_H - 5, -1, 1.2), stone);
  }
  cornice(put, half, ATTIC, 3.4);
  cornice(put, half, WING_H, 6);
  balustrade(put, -half, half, WING_H, 4, 8);
}
/** Lucarne de pierre à fronton cintré, plantée dans le bas du toit. */
function lucarne(w, x, y, width, seed, back = 7, tall = 15) {
  const { put } = w,
    h = width / 2;
  put(slab(x - h, x + h, y - 6, y + tall, -back - 14, -back - 0.6), stone);
  put(
    plate(
      rect(x - h, x + h, y - 6, y + tall),
      [bay(x, width * 0.62, y, y + tall - 2, true)],
      -back - 0.6,
      -back,
    ),
    stone,
  );
  sash(w, x, width * 0.62, y, y + tall - 2, seed, back + 0.4);
  put(plate(bay(x, width + 3, y + tall - 2, y + tall + 4.6, true), [], -back - 3, -back + 1.2), worn);
}
/** Façade d'un pavillon : trois travées entre des colonnes jumelées, un attique, un grand fronton. */
function pavilionFront(r, side, { court, clock }, rnd) {
  const w = wallOf(r, side),
    { put, half } = w,
    step = half * 0.62,
    bays = [-step, 0, step],
    holes = [];
  for (const [k, x] of bays.entries()) {
    const main = k === 1,
      wide = main ? 18 : 13;
    holes.push(bay(x, wide, main ? 0 : 12, 45, true));
    sash(w, x, wide + 1, main ? 0 : 11.6, 46, rnd());
    archivolt(put, x, wide, 45);
    put(slab(x - 1.7, x + 1.7, 43.5, 49.5, 0, 2.6), stone);
    holes.push(rect(x - wide / 2, x + wide / 2, 62, 93));
    sash(w, x, wide + 1, 61.6, 93.4, rnd());
    put(
      plate(
        rect(x - wide / 2 - 1.6, x + wide / 2 + 1.6, 60.6, 95),
        [rect(x - wide / 2, x + wide / 2, 62, 93)],
        0,
        1.2,
      ),
      stone,
    );
    pediment(put, x, wide + 6, 96.2, main ? 6.6 : 5, 3, !main);
    holes.push(bay(x, wide - 1, 109, 138, true));
    sash(w, x, wide, 108.6, 138.6, rnd());
    put(plate(bay(x, wide + 2, 107.8, 140, true), [bay(x, wide - 1, 109, 138, true)], 0, 1.2), worn);
    if (!main || !clock) {
      holes.push(circle(x, 156, 4.6, 14));
      sash(w, x, 10, 151, 161, rnd());
      put(plate(circle(x, 156, 6.4, 14), [circle(x, 156, 4.6, 14)], 0, 1.6), worn);
    }
  }
  put(plate(rect(-half, half, 0, PAVILION_H - 2), holes, -DEEP, 0), stone);
  put(slab(-half - 0.6, half + 0.6, 0, 8, -DEEP - 3, 1.6), worn);
  // colonnes jumelées sur trois étages, chacune sous son ressaut de corniche
  const pairs = [-1, 1].flatMap((s) => [s * step * 0.5, s * (half - 4.6)]);
  for (const x of pairs)
    for (const [y0, y1] of [
      [8, GROUND - 1],
      [FIRST, ATTIC - 5],
      [ATTIC, 142],
    ]) {
      const narrow = Math.abs(x) > step;
      for (const o of narrow ? [-2.4, 2.4] : [-2.7, 2.7]) column(put, x + o, y0, y1, 3, 1.9);
    }
  for (const x of pairs) {
    put(slab(x - 6, x + 6, 0, 8, -1, 6), stone);
    for (const y of [FIRST - 1, ATTIC, 147]) put(slab(x - 6, x + 6, y - 5, y, -1, 6.4), stone);
    put(figure(x, 147, 3.4, 1.3, 0), worn); // cariatides de l'attique
    put(slab(x - 3.6, x + 3.6, PAVILION_H - 6, PAVILION_H, -1, 6.4), stone);
  }
  cornice(put, half, FIRST - 1, 4);
  cornice(put, half, ATTIC, 4);
  cornice(put, half, 147, 4);
  cornice(put, half, PAVILION_H, 7);
  // fronton sculpté, assis sur la corniche
  const pw = step * 1.7;
  put(
    plate(
      [
        [pw / 2 + 4, PAVILION_H],
        [0, PAVILION_H + 21],
        [-pw / 2 - 4, PAVILION_H],
      ],
      [],
      -3,
      3,
    ),
    worn,
  );
  for (const s of [-1, 1])
    put(
      plate(
        [
          [0, PAVILION_H + 24],
          [s * (pw / 2 + 7), PAVILION_H + 1.4],
          [s * (pw / 2 + 7), PAVILION_H - 1.2],
          [0, PAVILION_H + 20],
        ],
        [],
        -4,
        6.4,
      ),
      stone,
    );
  for (let k = -3; k <= 3; k++)
    put(figure((k * pw) / 9, PAVILION_H + 0.4, 3.6, 1.06 - 0.2 * Math.abs(k), k * 0.2, -k * 0.09), stone);
  for (const s of [-1, 1]) {
    balustrade(put, s > 0 ? pw / 2 + 6 : -half, s > 0 ? half : -pw / 2 - 6, PAVILION_H, 5, 8);
    put(figure(s * (half - 3), PAVILION_H + 8, 2, 1.2, s * 0.3), worn);
  }
  if (clock) {
    // l'horloge du pavillon, à la place de l'oculus du milieu
    put(new T.CylinderGeometry(9.4, 9.4, 3, 28).rotateX(PI / 2).translate(0, 157, 1), worn);
    print(new T.CircleGeometry(8, 28), 'horloge', (g) => put(g.translate(0, 157, 2.7), signs, false));
  } else if (court) {
    lucarne(w, 0, PAVILION_H + 30, 15, rnd(), 13, 16);
  }
}

/* ---------- toits ---------- */
/**
 * Toit à quatre pans galbés. profile : [[retrait, hauteur], ...] de bas en haut ; les normales suivent la courbe,
 * pan par pan.
 */
function hipped(r, y0, profile, material) {
  const pos = [],
    nor = [],
    idx = [],
    slope = profile.slice(1).map(([i, y], k) => {
      const di = i - profile[k][0],
        dy = y - profile[k][1],
        l = Math.hypot(di, dy) || 1;
      return [dy / l, di / l];
    }),
    ring = (inset) => [
      [r.x0 + inset, r.y0 + inset],
      [r.x1 - inset, r.y0 + inset],
      [r.x1 - inset, r.y1 - inset],
      [r.x0 + inset, r.y1 - inset],
    ],
    OUT = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
  for (let s = 0; s < 4; s++) {
    const base = pos.length / 3;
    profile.forEach(([inset, y], k) => {
      const a = slope[Math.max(0, k - 1)],
        b = slope[Math.min(slope.length - 1, k)],
        n = [a[0] + b[0], a[1] + b[1]],
        l = Math.hypot(...n) || 1,
        c = ring(inset);
      for (const [x, z] of [c[s], c[(s + 1) % 4]]) {
        pos.push(x, y0 + y, z);
        nor.push((OUT[s][0] * n[0]) / l, n[1] / l, (OUT[s][1] * n[0]) / l);
      }
      if (k) {
        const i = base + k * 2;
        idx.push(i - 2, i, i - 1, i - 1, i, i + 1);
      }
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  build(g, material);
}
const boxOf = (x0, x1, y0, y1, z0, z1, m) =>
  build(
    new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    m,
  );
/** Souche de cheminée monumentale, en pierre. */
function chimney(x, z, y, h, alongX) {
  const [a, b] = alongX ? [8, 4] : [4, 8];
  boxOf(x - a, x + a, y, y + h, z - b, z + b, stone);
  boxOf(x - a - 1.2, x + a + 1.2, y + h - 5, y + h - 2.5, z - b - 1.2, z + b + 1.2, worn);
  boxOf(x - a - 0.6, x + a + 0.6, y + h, y + h + 1.6, z - b - 0.6, z + b + 0.6, stone);
  for (const k of [-4.5, 0, 4.5])
    build(
      new T.CylinderGeometry(1.2, 1.5, 5, 7).translate(x + (alongX ? k : 0), y + h + 4, z + (alongX ? 0 : k)),
      mat('#b0603f'),
    );
}
function wingRoof(r) {
  hipped(
    r,
    WING_H - 1,
    [
      [5, 0],
      [9, 12],
      [14, 24],
      [19, 32],
      [20, 34],
    ],
    slate,
  );
  boxOf(r.x0 + 19, r.x1 - 19, WING_H + 32, WING_H + 34.5, r.y0 + 19, r.y1 - 19, lead);
}
/** Dôme carré à l'impériale : ardoise galbée, terrasson de plomb, crête et épis. */
function dome(r, clock) {
  const tall = clock ? 84 : 66,
    rise = [
      [6, 0],
      [6.5, 0.16],
      [8.5, 0.36],
      [12, 0.56],
      [17, 0.74],
      [23.5, 0.9],
      [28, 0.98],
      [29, 1],
    ].map(([i, k]) => [i, k * tall]);
  hipped(r, PAVILION_H - 1, rise, slate);
  const y = PAVILION_H - 1 + tall,
    q = { x0: r.x0 + 27, x1: r.x1 - 27, z0: r.y0 + 27, z1: r.y1 - 27 };
  boxOf(q.x0, q.x1, y - 1, y + 3, q.z0, q.z1, lead);
  // arêtes de plomb le long des quatre angles
  for (const [sx, sz] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ])
    build(
      tube(
        rise.map(([i, h]) => [sx ? r.x1 - i : r.x0 + i, PAVILION_H - 1 + h, sz ? r.y1 - i : r.y0 + i]),
        1.5,
        { seg: 5, steps: 12 },
      ),
      lead,
    );
  // crête ajourée
  for (const [x0, x1, z0, z1] of [
    [q.x0, q.x1, q.z0, q.z0 + 0.6],
    [q.x0, q.x1, q.z1 - 0.6, q.z1],
    [q.x0, q.x0 + 0.6, q.z0, q.z1],
    [q.x1 - 0.6, q.x1, q.z0, q.z1],
  ]) {
    boxOf(x0, x1, y + 8, y + 8.8, z0, z1, lead);
    const n = Math.round(Math.max(x1 - x0, z1 - z0) / 5);
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0 - 0.6) * k) / n,
        z = z0 + ((z1 - z0 - 0.6) * k) / n;
      boxOf(x, x + 0.6, y + 3, y + 10.5, z, z + 0.6, lead);
    }
  }
  for (const x of [q.x0, q.x1])
    for (const z of [q.z0, q.z1]) build(new T.ConeGeometry(1.4, 15, 5).translate(x, y + 10, z), lead);
  if (clock) {
    // le campanile du pavillon de l'Horloge
    const cx = (r.x0 + r.x1) / 2,
      cz = (r.y0 + r.y1) / 2;
    build(new T.CylinderGeometry(9, 11, 10, 8).translate(cx, y + 7, cz), lead);
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * TAU;
      build(
        new T.CylinderGeometry(1, 1.1, 15, 6).translate(
          cx + Math.cos(a) * 7.6,
          y + 19,
          cz + Math.sin(a) * 7.6,
        ),
        stone,
      );
    }
    build(new T.CylinderGeometry(9.4, 9.4, 2, 8).translate(cx, y + 27, cz), lead);
    build(
      new T.SphereGeometry(8, 12, 6, 0, TAU, 0, PI / 2).scale(1, 1.1, 1).translate(cx, y + 28, cz),
      slate,
    );
    build(new T.ConeGeometry(1.2, 14, 6).translate(cx, y + 43, cz), lead);
  }
}

/* ---------- enseignes ---------- */
const AREAS = {
    horloge: [0, 0, 256, 256],
    billets: [256, 0, 768, 96],
    velib: [256, 96, 256, 160],
    prix: [512, 96, 256, 160],
    banniere: [768, 96, 256, 416],
    entree: [0, 256, 768, 96],
  },
  text = (g, s, x, y, font, color, max) => {
    g.font = font;
    g.fillStyle = color;
    g.fillText(s, x, y, max);
  };
const signs = lit({
  roughness: 0.6,
  map: ctex(1024, 512, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cell = (k, bg) => {
      const [x, y, w, h] = AREAS[k];
      g.setTransform(1, 0, 0, 1, x, y);
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      return [w, h];
    };
    cell('horloge', '#12213f');
    g.strokeStyle = g.fillStyle = '#d9b45a';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(128, 128, 118, 0, TAU);
    g.stroke();
    for (let k = 0; k < 12; k++) {
      g.setTransform(1, 0, 0, 1, 128, 128);
      g.rotate((k / 12) * TAU);
      g.fillRect(-4, -108, 8, 26);
    }
    for (const [a, l, w] of [
      [5.3, 60, 11],
      [0.9, 88, 7],
    ]) {
      g.setTransform(1, 0, 0, 1, 128, 128);
      g.rotate(a);
      g.fillRect(-w / 2, -l, w, l + 14);
    }
    let w, h;
    [w, h] = cell('billets', '#23272b');
    text(g, 'ACCUEIL - ENTRÉE LIBRE', w / 2, h / 2 + 3, '54px Anton, Impact, sans-serif', '#f3efe4', w - 40);
    [w, h] = cell('entree', '#23272b');
    text(
      g,
      'MUSÉE DU LOUVRE-BAGUETTE',
      w / 2,
      h / 2 + 3,
      '54px Anton, Impact, sans-serif',
      '#f3efe4',
      w - 40,
    );
    [w, h] = cell('velib', '#3b7dd8');
    text(g, "VÉLIB'", w / 2, h / 2 - 18, '64px Anton, Impact, sans-serif', '#fff', w - 30);
    text(g, 'Louvre - Rivoli', w / 2, h / 2 + 42, 'bold 26px system-ui, sans-serif', '#fff', w - 30);
    [w] = cell('prix', '#f3efe4');
    ['Plein tarif : 22 €', 'Avec baguette : 17 €', 'Mardi : fermé', 'Grève : voir mardi'].forEach((s, i) =>
      text(g, s, w / 2, 28 + i * 35, 'bold 23px system-ui, sans-serif', '#23272b', w - 20),
    );
    [w, h] = cell('banniere', '#7a1f22');
    g.fillStyle = '#d9b45a';
    g.fillRect(20, 20, w - 40, 4);
    g.fillRect(20, h - 24, w - 40, 4);
    ['MONA', 'LISA', 'ET SA', 'BAGUETTE'].forEach((s, i) =>
      text(g, s, w / 2, 92 + i * 66, '62px Anton, Impact, sans-serif', '#f3e6c8', w - 44),
    );
    text(g, 'exposition permanente', w / 2, h - 52, 'italic 21px Georgia, serif', '#f3e6c8', w - 40);
  }),
});
/** Cadre les UV (0 à 1) d'une géométrie sur une image, puis la pose. */
function print(geo, name, pose) {
  const [x, y, w, h] = AREAS[name],
    uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + 2 + uv.getX(i) * (w - 4)) / 1024, 1 - (y + h - 2 - uv.getY(i) * (h - 4)) / 512);
  pose(geo);
}

/* ---------- pyramides ---------- */
const uInside = { value: 0 }; // lumière du hall, la nuit
/**
 * Verre des pyramides : losanges d'acier calculés par pixel, donc nets de près et sans scintillement au loin ;
 * chaque carreau est posé un peu de travers et casse le reflet du ciel. La nuit, le hall éclaire l'intérieur.
 */
const glassMat = patchShader(
  lit({
    color: '#a9c4cc',
    roughness: 0.05,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.5,
  }),
  'pyramid',
  (shader) => {
    shader.uniforms.uInside = uInside;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = uv;\nvUp = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vPane;\nvarying float vUp;\nuniform float uInside;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 pw = max(fwidth(vPane), 1e-4), edge = abs(fract(vPane + 0.5) - 0.5);
vec2 bars = clamp((0.045 - edge) / pw + 0.5, 0.0, 1.0) * min(vec2(1.0), 0.09 / pw);
float bar = max(bars.x, bars.y);
vec2 cell = floor(vPane);
vec3 tilt = fract(sin(vec3(dot(cell, vec2(12.98, 78.23)), dot(cell, vec2(39.34, 11.13)), dot(cell, vec2(73.15, 52.23)))) * 43758.5) - 0.5;
float sight = abs(dot(normalize(vNormal), normalize(vViewPosition))), rim = pow(1.0 - sight, 3.0);
diffuseColor.rgb = mix(diffuseColor.rgb * 0.16, vec3(0.34, 0.37, 0.39), bar);
diffuseColor.a = mix(mix(0.42, 0.93, rim), 1.0, bar);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal + tilt * 0.05 * (1.0 - bar));\nroughnessFactor = mix(roughnessFactor, 0.5, bar);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += vec3(1.0, 0.62, 0.27) * uInside * (0.1 + 1.3 * exp(-vUp / 24.0)) * mix(1.0, 0.1, bar) * (0.85 + 0.5 * tilt.x);`,
      );
  },
);
/** Verre d'une pyramide posée en (x, z) à l'altitude y ; n : losanges sur un côté. uv : numéro du losange. */
function pyramidGlass(x, z, y, half, h, n) {
  const pos = [],
    uv = [],
    corners = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ];
  for (let s = 0; s < 4; s++) {
    const [a, b] = [corners[s], corners[(s + 1) % 4]];
    pos.push(x + a[0] * half, y, z + a[1] * half, x + b[0] * half, y, z + b[1] * half, x, y + h, z);
    uv.push(0, 0, n, n, n, 0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Arêtes et lisse basse d'une pyramide, en tubes de rayon r. */
function pyramidEdges(x, z, y, half, h, r) {
  const c = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([sx, sz]) => [x + sx * half, y, z + sz * half]);
  return c.flatMap((p, s) =>
    [
      [p, [x, y + h, z]],
      [p, c[(s + 1) % 4]],
    ].map((ends) => tube(ends, r, { seg: 5, steps: 1 })),
  );
}
function pyramid(x, z, y, half, h, n, r = 0.9) {
  const glass = new T.Mesh(pyramidGlass(x, z, y, half, h, n), glassMat);
  glass.renderOrder = 2; // après l'eau et le sol, qu'on voit au travers
  scene.add(glass);
  for (const g of pyramidEdges(x, z, y, half, h, r)) build(g, steel);
}

/* ---------- la cour ---------- */
/** Bassin triangulaire bordé de granit, un jet au milieu. */
function pool(pts, put) {
  const c = [0, 1].map((k) => (pts[0][k] + pts[1][k] + pts[2][k]) / 3),
    inner = pts.map((p) => p.map((v, k) => c[k] + (v - c[k]) * 0.84)),
    flip = (l) => l.map(([x, z]) => [x, -z]),
    ground = (g) => g.rotateX(-PI / 2);
  const rim = new T.Shape(flip(pts).map((p) => new T.Vector2(...p)));
  rim.holes.push(new T.Path(flip(inner).map((p) => new T.Vector2(...p))));
  build(ground(new T.ExtrudeGeometry(rim, { depth: 6, bevelEnabled: false })), granite);
  const water = new T.Mesh(
    ground(new T.ShapeGeometry(new T.Shape(flip(inner).map((p) => new T.Vector2(...p))))).translate(
      0,
      4.8,
      0,
    ),
    waterMat,
  );
  water.receiveShadow = true;
  water.renderOrder = 1;
  scene.add(water);
  put(c);
}
function jet(p) {
  p.add(drum(0.7, 1, 8), 'metal');
  p.add(drum(0.4, 10, 6, 0.16), 'ecume');
  // le jet retombe en filets
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU,
      [x, z] = [Math.cos(a), Math.sin(a)];
    p.add(
      tube(
        [
          [0, 9.6, 0],
          [x * 1.6, 10.4, z * 1.6],
          [x * 3.2, 6, z * 3.2],
          [x * 3.9, 0.2, z * 3.9],
        ],
        [0.14, 0.2, 0.12],
        { seg: 4, steps: 8 },
      ),
      'ecume',
    );
  }
}
/** Louis XIV à cheval, en plomb, sur son haut piédestal ; il regarde le sud (z) et commande à la baguette. */
function horseman(p) {
  p.box('pierre', [0, 2, 0], [18, 4, 34], undefined, 0.1);
  p.box('pierre', [0, 14, 0], [13, 20, 28], undefined, 0.05);
  p.box('pierreOmbre', [0, 25, 0], [16, 2.4, 31], undefined, 0.2);
  p.box('bronze', [6.6, 14, 0], [0.4, 9, 16]);
  p.box('bronze', [-6.6, 14, 0], [0.4, 9, 16]);
  const m = 'gris',
    limb = (pts, r, seg = 9) => p.add(tube(pts, r, { seg, steps: (pts.length - 1) * 5 }), m),
    blob = (x, y, z, a, b, c) => p.add(ball(1, 16), m, [x, y, z], undefined, [a, b, c]);
  // le cheval : tonneau, croupe, poitrail, encolure arquée, tête
  blob(0, 40.6, -1, 3.8, 4.2, 9);
  blob(0, 41.4, -7, 3.9, 4.4, 4.4);
  blob(0, 41.6, 5.6, 3.4, 4.4, 4);
  limb(
    [
      [0, 42, 6],
      [0, 47, 9.6],
      [0, 51.6, 11.2],
      [0, 54, 11],
    ],
    [3.5, 2.8, 2, 1.5],
    12,
  );
  limb(
    [
      [0, 54.4, 10.4],
      [0, 52.8, 13.2],
      [0, 50, 15.2],
      [0, 48.8, 15.7],
    ],
    [1.7, 1.55, 1, 0.9],
    10,
  );
  for (const s of [-1, 1]) blob(s * 0.9, 56, 10.2, 0.45, 1.3, 0.45);
  for (let k = 0; k < 6; k++) blob(0, 45.6 + k * 1.8, 5 + k * 0.95, 0.7, 1.7, 1.5); // crinière
  for (const [x, z, pts] of [
    [
      -2.2,
      -8.6,
      [
        [0, 40, 0],
        [0, 34.4, -1.8],
        [0, 30.6, -1.2],
        [0, 26.8, -1.8],
      ],
    ],
    [
      2.2,
      -7,
      [
        [0, 40, 0],
        [0, 34.4, 0.4],
        [0, 30.6, -1.2],
        [0, 26.8, -0.2],
      ],
    ],
    [
      2,
      6.4,
      [
        [0, 40, 0],
        [0, 34, 0.6],
        [0, 30.4, 0.3],
        [0, 26.8, 0.5],
      ],
    ],
    [
      -2,
      7,
      [
        [0, 40, 0],
        [0, 36.6, 4.2],
        [0, 33, 4.4],
        [0, 31.4, 2.6],
      ],
    ], // antérieur levé
  ]) {
    limb(
      pts.map(([a, y, b]) => [x + a, y, z + b]),
      [2.2, 1.2, 0.75, 0.7],
    );
    const [, y, b] = pts[3];
    p.add(drum(1.2, 1.6, 10, 0.85), m, [x, y - 0.8, z + b]);
  }
  limb(
    [
      [0, 43.4, -10.6],
      [0, 42.8, -13.4],
      [0, 37, -15],
      [0, 31, -14],
    ],
    [0.8, 1.5, 1.4, 0.3],
  );
  // le roi : jambes, buste, cape, perruque, chapeau
  for (const s of [-1, 1])
    limb(
      [
        [s * 1.8, 46, 0],
        [s * 4.6, 42.6, 3],
        [s * 4.6, 36.6, 1.8],
        [s * 4.6, 35.6, 4],
      ],
      [1.7, 1.4, 0.95, 0.8],
    );
  limb(
    [
      [0, 44.6, 0],
      [0, 48, 0.2],
      [0, 52, 0.2],
      [0, 55.4, 0.2],
    ],
    [2.4, 2.1, 2.7, 1],
    12,
  );
  p.add(
    tube(
      [
        [0, 54.4, -1],
        [0, 50, -4],
        [0, 46.4, -8.6],
      ],
      [2, 3, 3.6],
      { seg: 12, flat: 0.3 },
    ),
    m,
  );
  blob(0, 57.6, 0.7, 1.35, 1.75, 1.4);
  for (const s of [-1, 1]) blob(s * 1.35, 56.4, -0.3, 0.95, 2.3, 1.2);
  blob(0, 57.6, -0.9, 1.6, 2, 1.1);
  p.add(drum(2.7, 0.5, 16), m, [0, 58.9, 0.2]);
  p.add(drum(1.5, 1.6, 14, 1.3), m, [0, 59, 0.1]);
  limb(
    [
      [2.4, 53.6, 0.2],
      [4, 50, 1.4],
      [2, 48, 4.6],
    ],
    [1, 0.85, 0.6],
  );
  limb(
    [
      [-2.4, 53.6, 0.2],
      [-4.8, 52, 2.4],
      [-5.2, 54, 6],
    ],
    [1, 0.85, 0.6],
  );
  limb(
    [
      [-5.2, 53, 5],
      [-5.3, 57, 8],
      [-5.4, 60.6, 10.6],
    ],
    [0.5, 0.95, 0.5],
  );
}

/** Construit le palais. L : palacePlan (world/louvre.js) ; occlude(x0, x1, z0, z1, h) : boîte qui arrête la caméra. */
function* buildPalace(L, velib, occlude) {
  const rnd = mulberry(1793); // ouverture du musée
  for (const r of L.wings) {
    wingFront(r, r.court, true, rnd);
    wingFront(r, r.street, false, rnd);
    wingRoof(r);
    const alongX = r.x1 - r.x0 > r.y1 - r.y0;
    chimney((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, WING_H + 32, 17, alongX);
    occlude(r.x0, r.x1, r.y0, r.y1, WING_H + 20);
    yield;
  }
  for (const r of L.pavilions) {
    boxOf(r.x0 + 12, r.x1 - 12, 0, PAVILION_H - 1, r.y0 + 12, r.y1 - 12, stone);
    for (const side of 'NSEW') {
      if (r.faces.includes(side)) pavilionFront(r, side, { court: r.court === side, clock: r.clock }, rnd);
      else {
        // côté aile : un mur plein, qui ne dépasse qu'au-dessus du toit voisin et dans l'angle
        const { put, half } = wallOf(r, side);
        put(slab(-half, half, 0, PAVILION_H - 2, -6, 0), stone);
        cornice(put, half, PAVILION_H, 7);
        balustrade(put, -half, half, PAVILION_H, 5, 8);
      }
      yield;
    }
    dome(r, r.clock);
    occlude(r.x0, r.x1, r.y0, r.y1, PAVILION_H + 40);
    if (!r.clock) {
      const w = r.x1 - r.x0,
        d = r.y1 - r.y0;
      for (const s of [-1, 1])
        chimney(
          (r.x0 + r.x1) / 2 + (w > d ? s * (w / 2 - 14) : 0),
          (r.y0 + r.y1) / 2 + (w > d ? 0 : s * (d / 2 - 14)),
          PAVILION_H + 4,
          58,
          w <= d,
        );
    }
    yield;
  }

  /* pyramides */
  const P = L.pyramid;
  pyramid(P.x, P.y, 2, P.half, P.h, 18);
  for (const s of L.smalls) pyramid(s.x, s.y, 2, s.half, s.half * 1.24, 4, 0.7);
  for (const s of [P, ...L.smalls])
    boxOf(s.x - s.half - 1.5, s.x + s.half + 1.5, 0, 2, s.y - s.half - 1.5, s.y + s.half + 1.5, granite);
  for (const [k, h] of [
    [1, 24],
    [0.66, 48],
    [0.3, 78],
  ])
    occlude(P.x - P.half * k, P.x + P.half * k, P.y - P.half * k, P.y + P.half * k, h);
  // ce qu'on devine au travers : le dallage, le garde-corps du vide et le départ de l'escalier en vis
  boxOf(P.x - 70, P.x + 70, 2, 2.6, P.y - 70, P.y + 70, mat('#cfc4ad'));
  boxOf(P.x - 40, P.x + 40, 2.6, 3, P.y - 40, P.y + 32, mat('#6b6253'));
  for (const [x0, x1, z0, z1] of [
    [-41, 41, -41, -40],
    [-41, 41, 32, 33],
    [-41, -40, -41, 33],
    [40, 41, -41, 33],
  ])
    boxOf(P.x + x0, P.x + x1, 3, 15, P.y + z0, P.y + z1, steel);
  const spiral = Array.from({ length: 17 }, (_, k) => [
    P.x + Math.cos(k * 0.36) * 20,
    3 + k * 0.8,
    P.y - 6 + Math.sin(k * 0.36) * 20,
  ]);
  build(tube(spiral, 1.6, { seg: 6 }), mat('#d9dcdd'));
  build(new T.CylinderGeometry(5, 5, 20, 14).translate(P.x, 12, P.y - 6), mat('#d9dcdd'));
  // le sas d'entrée, au sud
  const door = front(P.x, P.y + P.half + 2, 0, 1);
  for (const s of [-1, 1]) door(slab(s * 17 - 1, s * 17 + 1, 0, 30, -20, 2), steel);
  door(slab(-18, 18, 30, 32, -26, 3), steel);
  door(slab(-0.5, 0.5, 2, 30, 0, 1), steel);
  for (const s of [-1, 1]) {
    door(slab(s * 8.5 - 0.4, s * 8.5 + 0.4, 2, 30, 0, 1), steel);
    door(slab(s * 2.4 - 0.3, s * 2.4 + 0.3, 11, 19, 1, 2), mat('#c9ccce'));
  }
  door(new T.PlaneGeometry(33, 28).translate(0, 16, 0.2), hallGlow, false);
  print(new T.PlaneGeometry(35, 4.4), 'entree', (g) => door(g.translate(0, 34.4, 3.1), signs, false));
  door(slab(-18, 18, 32, 36.8, 1.4, 3), mat('#23272b'));
  yield;

  /* bassins, statue, réverbères, file d'attente */
  for (const pts of L.pools)
    pool(pts, ([x, z]) => place('jet-louvre', jet, at(x, z, 0, 4.6), { reach: 1600 }));
  place('louis-xiv', horseman, at(L.king.x, L.king.y), { reach: 2400 });
  for (const p of L.lamps) placeLamp(p.x, p.y, 0);
  place(
    'file-louvre',
    (p) => {
      for (const x of [-22, 22])
        for (let k = 0; k < 6; k++) {
          const z = k * 12;
          p.add(drum(1.7, 0.6, 12), 'or', [x, 0, z]);
          p.add(drum(0.45, 13, 8), 'or', [x, 0, z]);
          p.add(ball(0.9, 8), 'or', [x, 13.4, z]);
          if (k < 5)
            p.add(
              tube(
                [
                  [x, 12, z],
                  [x, 9.2, z + 6],
                  [x, 12, z + 12],
                ],
                0.5,
                { seg: 5 },
              ),
              'bordeaux',
            );
        }
    },
    at(P.x, P.y + P.half + 12),
    { reach: 1200 },
  );

  /* billetterie : un petit pavillon de verre et d'acier */
  const o = L.office,
    desk = sidesOf(o);
  boxOf(o.x0, o.x1, 0, 1.4, o.y0, o.y1, granite);
  boxOf(o.x0 - 3, o.x1 + 3, 33, 36, o.y0 - 3, o.y1 + 5, steel);
  for (const f of Object.values(desk)) {
    pane(f, 0.6, f.len - 0.6, 1.4, 33, -0.6, 'vitrine', '#4b5257', 0.21);
    for (const t of [0, f.len / 2, f.len])
      block(f, Math.max(0, t - 0.7), Math.min(f.len, t + 0.7), 0, 33, -1.4, 0, steel);
  }
  block(desk.S, 4, 22, 11, 12.4, 0, 4, steel);
  block(desk.S, 30, 48, 11, 12.4, 0, 4, steel);
  const booth = front((o.x0 + o.x1) / 2, o.y1, 0, 1);
  booth(slab(-27, 27, 36, 43, 2, 4), mat('#23272b'));
  print(new T.PlaneGeometry(52, 6.5), 'billets', (g) => booth(g.translate(0, 39.5, 4.1), signs, false));
  print(new T.PlaneGeometry(11, 7), 'prix', (g) => booth(g.translate(0, 22, 0.4), signs, false));

  /* bannières sur les pavillons du quai, borne Vélib', porte du personnel */
  for (const r of L.pavilions.filter((q) => q.faces.includes('S') && !q.clock)) {
    const { put } = wallOf(r, 'S');
    print(new T.PlaneGeometry(17, 27), 'banniere', (g) => put(g.translate(0, 78, 7), signs, false));
    put(slab(-9, 9, 91.4, 92.4, 0, 7.4), steel);
  }
  const staff = front(L.service.x, L.pavilions[4].y1, 0, 1);
  staff(slab(-9, 9, 0, 32, 0, 1.6), mat('#4c5358'));
  staff(slab(-0.3, 0.3, 0, 32, 1.6, 2), mat('#22262a'));
  staff(slab(-7, -2, 14, 15.2, 1.6, 2.6), mat('#c9ccce'));
  const post = front(velib.dx - 14, velib.dy, -1, 0);
  post(slab(-1, 1, 0, 40, -1, 1), steel);
  post(slab(-10, 10, 27, 40, -0.8, 0.8), mat('#3b7dd8'));
  print(new T.PlaneGeometry(19, 12), 'velib', (g) => post(g.translate(0, 33.5, 0.9), signs, false));
  for (const s of [-24, 24, 38, -38]) post(slab(s - 1.6, s + 1.6, 0, 14, -1.4, 1.4), mat('#3b7dd8'));
}

const hallGlow = glowing('#ffd9a0', 0.3);
/** Éclairage intérieur de la pyramide, de 0 (jour) à 1 (nuit). */
function lightPalace(k) {
  uInside.value = 0.85 * k;
  hallGlow.color.set('#ffd9a0').multiplyScalar(0.22 + 0.95 * k);
}

export { buildPalace, glassMat, lightPalace, pyramidEdges, pyramidGlass };
