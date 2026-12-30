// Intérieur du Louvre (#174) : hall sous la pyramide, Grande Galerie, salle de la Joconde, couloir et réserve. Plan dans
// world/louvre.js. Construit avant la fusion du décor ; les plafonds restent à part, pour les cacher en vue de dessus.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, TAU, mulberry } from '../../core/utils.js';
import {
  BENCHES,
  CIMAISE,
  CY,
  DESK,
  GATES,
  JOCONDE,
  PASSAGES,
  PILLARS,
  ROOMS,
  ROPE,
  SERVICE_DOOR,
  SKYLIGHT,
  STAIR,
  STATUES,
  STORAGE,
  WALLS,
  X0,
} from '../../world/louvre.js';
import { ctex, mat, scene } from './engine.js';
import { facing, plate, rect, slab } from './landmarks3d.js';
import { glowing, lit } from './materials.js';
import { glassMat, pyramidEdges, pyramidGlass } from './palace3d.js';
import { paintAll, ratioOf, showCanvas } from './paintings.js';
import { ball, drum, lathe, plate as sheetOf, roundBox, tube } from './shapes.js';

/* ---------- matériaux ---------- */
const TILE = 56;
const speckle = (g, w, h, r, n, dark, light) => {
  for (let k = 0; k < n; k++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
};
// bâtons rompus : lames de chêne de N cases, tantôt couchées, tantôt debout, en escalier
const parquetTex = ctex(
  256,
  256,
  (g, w, h) => {
    const r = mulberry(5),
      B = 16,
      N = 4;
    const lath = (x, y, a, b) => {
      const k = 0.9 + r() * 0.17;
      for (const dx of [0, -w])
        for (const dy of [0, -h]) {
          g.fillStyle = `rgb(${178 * k},${132 * k},${88 * k})`;
          g.fillRect(x + dx, y + dy, a, b);
          g.fillStyle = 'rgba(70,40,20,.09)';
          for (let q = 3; q < B; q += 4)
            if (a > b) g.fillRect(x + dx + 2, y + dy + q, a - 4, 1);
            else g.fillRect(x + dx + q, y + dy + 2, 1, b - 4);
          g.strokeStyle = 'rgba(58,32,16,.5)';
          g.strokeRect(x + dx + 0.5, y + dy + 0.5, a - 1, b - 1);
        }
    };
    for (let y = 0; y < h / B; y++)
      for (let x = 0; x < w / B; x++) {
        const d = (((x - y) % (2 * N)) + 2 * N) % (2 * N);
        if (d === 0) lath(x * B, y * B, N * B, B);
        else if (d === 2 * N - 1) lath(x * B, y * B, B, N * B);
      }
  },
  true,
);
const slabTex = ctex(
  256,
  256,
  (g, w, h) => {
    const r = mulberry(9);
    for (let y = 0; y < h; y += 64)
      for (let x = 0; x < w; x += 64) {
        const k = 222 + r() * 14;
        g.fillStyle = `rgb(${k},${k - 9},${k - 27})`;
        g.fillRect(x, y, 64, 64);
      }
    speckle(g, w, h, r, 2600, 'rgba(120,100,70,.12)', 'rgba(255,250,235,.2)');
    g.fillStyle = 'rgba(95,80,58,.55)';
    for (let i = 0; i < w; i += 64) {
      g.fillRect(i, 0, 1.4, h);
      g.fillRect(0, i, w, 1.4);
    }
  },
  true,
);
// damas ton sur ton, teinté par la couleur des sommets
const damaskTex = ctex(
  128,
  128,
  (g, w, h) => {
    g.fillStyle = '#dcdcdc';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f6f6f6';
    for (const [x, y] of [
      [32, 32],
      [96, 96],
    ])
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU;
        g.beginPath();
        g.ellipse(x + Math.sin(a) * 13, y - Math.cos(a) * 17, 7, 14, a, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x + Math.sin(a + 0.8) * 20, y - Math.cos(a + 0.8) * 20, 3, 8, a + 0.8, 0, TAU);
        g.fill();
      }
    speckle(g, w, h, mulberry(3), 900, 'rgba(0,0,0,.05)', 'rgba(255,255,255,.2)');
  },
  true,
);
const painted = lit({ vertexColors: true }), // murs peints et plafonds
  damask = lit({ map: damaskTex, vertexColors: true, roughness: 0.85 }),
  parquet = lit({ map: parquetTex, vertexColors: true, roughness: 0.42 }),
  slabs = lit({ map: slabTex, vertexColors: true, roughness: 0.5 }),
  gold = mat('#b8965a'),
  darkGold = mat('#7d6232'),
  marble = mat('#e9e3d6'),
  redMarble = mat('#8b4a3c'),
  steel = mat('#5c6368'),
  core = mat('#3a3531'),
  oak = mat('#7a4f2c'),
  black = mat('#1e2023'),
  skyGlow = glowing('#dfeaf5', 1.4), // verrières : ciel le jour, lampes la nuit
  tubes = glowing('#f2f7ff', 2.2),
  spots = glowing('#ffe2b0', 3),
  exitSign = glowing('#38d06a', 1.3),
  caseGlass = lit({
    color: '#cfe4ea',
    roughness: 0.04,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
  }),
  shade = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: ctex(64, 64, (g) => {
      const s = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      s.addColorStop(0, 'rgba(18,10,6,.62)');
      s.addColorStop(1, 'rgba(18,10,6,0)');
      g.fillStyle = s;
      g.fillRect(0, 0, 64, 64);
    }),
  });

/* ---------- pose ---------- */
const hidden = new Map(); // matériau -> géométries des plafonds
function ceiling(geo, material) {
  if (isPlain(material)) {
    model(geo, material.color);
    material = painted;
  }
  if (!hidden.has(material)) hidden.set(material, []);
  const g = geo.index ? geo.toNonIndexed() : geo;
  hidden.get(material).push(g.translate(X0, 0, CY));
}
const KEY = new T.Vector3(0.48, 0.62, 0.62).normalize(),
  isPlain = (m) => m.isMeshStandardMaterial && !m.map && !m.vertexColors && !m.transparent;
/**
 * La lumière des verrières est la même partout, sans direction : le modelé des objets (cadres, colonnes, statues) est
 * calculé ici une fois pour toutes, dans la couleur des sommets.
 */
function model(geo, color) {
  const n = geo.getAttribute('normal'),
    p = geo.getAttribute('position'),
    out = new Uint16Array(n.count * 4);
  for (let i = 0; i < n.count; i++) {
    const lit = n.getX(i) * KEY.x + n.getY(i) * KEY.y + n.getZ(i) * KEY.z,
      f = (0.74 + 0.4 * lit) * (0.8 + 0.2 * Math.min(1, p.getY(i) / 14));
    out.set(
      [color.r * f, color.g * f, color.b * f, 1].map((q) => Math.min(1, q) * 65535),
      i * 4,
    );
  }
  geo.setAttribute('color', new T.BufferAttribute(out, 4, true));
}
/** Comme facing() (landmarks3d.js), avec le modelé. */
function onWall(...place) {
  const put = facing(...place);
  return (geo, material, shadow) => {
    if (!isPlain(material)) return put(geo, material, shadow);
    put(geo, painted, shadow);
    model(geo, material.color);
  };
}
/** Pose une géométrie dessinée en (u, hauteur, v). */
function add(geo, material, shadow = true) {
  geo.translate(X0, 0, CY);
  if (isPlain(material)) {
    model(geo, material.color);
    material = painted;
  }
  const m = new T.Mesh(geo, material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  scene.add(m);
}
const cuboid = (u0, u1, y0, y1, v0, v1) =>
  new T.BoxGeometry(u1 - u0, y1 - y0, v1 - v0).translate((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
/** Ombre douce au pied d'un objet. */
function blob(u, v, w, d) {
  const m = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-PI / 2).translate(X0 + u, 0.25, CY + v), shade);
  m.renderOrder = 1;
  scene.add(m);
}
/** Couleur par sommet : la teinte, assombrie par k(x, y, z). Même format que staticMerge.js, pour fusionner avec la ville. */
function tint(geo, color, k = () => 1) {
  const c = new T.Color(color),
    p = geo.getAttribute('position'),
    out = new Uint16Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const f = k(p.getX(i), p.getY(i), p.getZ(i));
    out.set(
      [c.r * f, c.g * f, c.b * f, 1].map((q) => Math.min(1, q) * 65535),
      i * 4,
    );
  }
  geo.setAttribute('color', new T.BufferAttribute(out, 4, true));
  return geo;
}

/** Côtés d'une salle : normale vers l'intérieur, et position le long du mur (x de put) pour un point (u, v). */
function sideOf(r, side) {
  const cu = (r.u0 + r.u1) / 2,
    cv = (r.v0 + r.v1) / 2,
    alongU = side === 'N' || side === 'S',
    half = (alongU ? r.u1 - r.u0 : r.v1 - r.v0) / 2,
    n = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[side],
    wall = { N: r.v0, S: r.v1, W: r.u0, E: r.u1 }[side],
    s = { N: (u) => u - cu, S: (u) => cu - u, W: (u, v) => cv - v, E: (u, v) => v - cv }[side],
    [x, z] = alongU ? [cu, wall] : [wall, cv];
  const doors = Object.values(PASSAGES)
    .filter((p) =>
      alongU
        ? (p.v0 === wall || p.v1 === wall) && p.u0 >= r.u0 && p.u1 <= r.u1
        : (p.u0 === wall || p.u1 === wall) && p.v0 >= r.v0 && p.v1 <= r.v1,
    )
    .map((p) => {
      const [a, b] = [s(p.u0, p.v0), s(p.u1, p.v1)];
      return { a: Math.min(a, b), b: Math.max(a, b), h: p.h };
    })
    .sort((p, q) => p.a - q.a);
  return { put: onWall(X0 + x, CY + z, ...n), half, s, doors };
}
/** Parties d'un bandeau de hauteur y0 à y1 que les portes ne coupent pas. */
function spans(w, y0) {
  const out = [];
  let from = -w.half;
  for (const d of w.doors)
    if (y0 < d.h) {
      out.push([from, d.a]);
      from = d.b;
    }
  out.push([from, w.half]);
  return out;
}
/** Pan de mur percé de ses portes, éclairé par ses tableaux (lights : { s, h, r }) et plus sombre dans les angles. */
function panel(w, h, material, color, lights = []) {
  const glow = (x, y) =>
    lights.reduce((m, l) => Math.max(m, Math.exp(-(((x - l.s) / l.r) ** 2) - ((y - l.h) / 46) ** 2)), 0);
  const piece = (a, b, y0, y1) => {
    if (b - a < 0.1) return;
    const g = new T.PlaneGeometry(
        b - a,
        y1 - y0,
        Math.ceil((b - a) / 14),
        Math.ceil((y1 - y0) / 13),
      ).translate((a + b) / 2, (y0 + y1) / 2, 0),
      p = g.getAttribute('position'),
      uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 24, p.getY(i) / 24);
    // put() réécrit les couleurs d'après le relief : on les pose après
    const shadeAt = (x, y) =>
      (0.62 + 0.24 * Math.min(1, y / 40)) *
        (0.78 + 0.22 * Math.min(1, (w.half - Math.abs(x)) / 34)) *
        (1 - 0.2 * Math.max(0, (y - h + 26) / 26)) +
      0.42 * glow(x, y);
    tint(g, color, shadeAt);
    const colors = g.getAttribute('color');
    w.put(g, material);
    g.setAttribute('color', colors);
  };
  let from = -w.half;
  for (const d of w.doors) {
    piece(from, d.a, 0, h);
    piece(d.a, d.b, d.h, h);
    from = d.b;
  }
  piece(from, w.half, 0, h);
}
/** Moulure le long d'un mur, interrompue aux portes. */
function molding(w, y0, y1, out, material) {
  for (const [a, b] of spans(w, y0)) w.put(slab(a, b, y0, y1, 0, out), material, false);
}
/** Encadrement d'une porte. */
function doorway(w, d, material, wide = 5) {
  w.put(plate(rect(d.a - wide, d.b + wide, 0, d.h + wide), [rect(d.a, d.b, -0.5, d.h)], 0, 2.6), material);
}
function ground(r, material, color, k = 1, tile = TILE) {
  const w = r.u1 - r.u0,
    d = r.v1 - r.v0,
    g = new T.PlaneGeometry(w, d, Math.ceil(w / 20), Math.ceil(d / 20))
      .rotateX(-PI / 2)
      .translate((r.u0 + r.u1) / 2, 0.1, (r.v0 + r.v1) / 2),
    p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  const edge = (x, y, z) => Math.min(1, Math.min(x - r.u0, r.u1 - x, z - r.v0, r.v1 - z) / 30);
  add(
    tint(g, color, (x, y, z) => k * (0.66 + 0.34 * edge(x, y, z))),
    material,
    false,
  );
}
/** Bande suivant un profil [[v, h], ...] le long de u, vue de l'intérieur. */
function sweep(profile, u0, u1, material, color, k) {
  const pos = [],
    nor = [],
    n = Math.ceil((u1 - u0) / 60);
  for (let i = 0; i < n; i++)
    for (let j = 1; j < profile.length; j++) {
      const [a, b] = [profile[j - 1], profile[j]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        N = [0, -(b[0] - a[0]) / l, (b[1] - a[1]) / l],
        [ua, ub] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n],
        A = [ua, a[1], a[0]],
        B = [ub, a[1], a[0]],
        C = [ub, b[1], b[0]],
        D = [ua, b[1], b[0]];
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      for (let q = 0; q < 6; q++) nor.push(...N);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  ceiling(material.vertexColors ? tint(g, color, k) : g, material);
}

/* ---------- tableaux ---------- */
let canvas; // matériau de toutes les toiles
const PROFILE = [
  [-0.4, 1],
  [0.5, 2.3],
  [1.5, 2.5],
  [2.2, 1.6],
  [3.4, 3.6],
  [4.6, 3.1],
  [5, 0],
];
/** Cadre mouluré à coins d'onglet autour d'une toile w x h centrée en (s, y). */
function frame(put, s, y, w, h, k, out, material) {
  const pos = [],
    nor = [];
  for (const [ex, ey] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ])
    for (let i = 1; i < PROFILE.length; i++) {
      const at = ([o, d], q) => {
          const a = w / 2 + o * k,
            b = h / 2 + o * k;
          return ex ? [s + ex * a, y + ex * q * b, out + d * k] : [s - ey * q * a, y + ey * b, out + d * k];
        },
        [p, q] = [PROFILE[i - 1], PROFILE[i]],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]),
        nd = (p[1] - q[1]) / l,
        N = [ex * nd, ey * nd, (q[0] - p[0]) / l],
        [A, B, C, D] = [at(p, -1), at(q, -1), at(q, 1), at(p, 1)];
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      for (let c = 0; c < 6; c++) nor.push(...N);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  put(g, material);
}
/** Accroche une toile de hauteur h, centrée en (s, y), avec son cartel. */
function hang(put, name, s, y, h, { k = h / 60 + 0.4, out = 0, material = gold, label = true } = {}) {
  const w = h * ratioOf(name);
  put(showCanvas(new T.PlaneGeometry(w, h), name).translate(s, y, out + k), canvas, false);
  frame(put, s, y, w, h, k, out, material);
  if (label) put(slab(s + w / 2 + 6 * k + 2, s + w / 2 + 6 * k + 7, 23, 26.4, 0, 0.5), marble, false);
  return { s, h: y, r: w * 0.62 + 8 };
}

/* ---------- panneaux ---------- */
const PANELS = {
  denon: ['DENON - Grande Galerie, La Joconde', '#23272b', '#f3efe4'],
  richelieu: ['RICHELIEU (fermé : grève)', '#23272b', '#f3efe4'],
  sully: ['SULLY (fermé : pause déjeuner)', '#23272b', '#f3efe4'],
  accueil: ['ACCUEIL - INFORMATION', '#23272b', '#f3efe4'],
  joconde: ['LA JOCONDE (perches et baguettes interdites)', '#23272b', '#e8c877'],
  sortie: ['SORTIE', '#23272b', '#f3efe4'],
  staff: ['RÉSERVÉ AU PERSONNEL', '#a8241f', '#ffffff'],
  reserve: ['RÉSERVE', '#4c5358', '#ffffff'],
};
const KEYS = Object.keys(PANELS),
  ROW = 64;
const panels = lit({
  roughness: 0.6,
  map: ctex(1024, ROW * KEYS.length, (g, w) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    KEYS.forEach((k, i) => {
      const [text, back, ink] = PANELS[k];
      g.fillStyle = back;
      g.fillRect(0, i * ROW, w, ROW);
      g.fillStyle = ink;
      g.font = '40px Anton, Impact, sans-serif';
      g.fillText(text, w / 2, (i + 0.5) * ROW + 2, w - 40);
    });
  }),
});
/** Panneau de w x h ; seul le milieu de l'image sert quand il est moins long qu'elle. */
function sign(put, key, s, y, w, h, out = 1) {
  const g = new T.PlaneGeometry(w, h),
    uv = g.getAttribute('uv'),
    part = Math.min(1, ((w / h) * ROW) / 1024),
    i = KEYS.indexOf(key);
  for (let q = 0; q < uv.count; q++)
    uv.setXY(q, 0.5 + (uv.getX(q) - 0.5) * part, 1 - (i + 1 - uv.getY(q)) / KEYS.length);
  put(slab(s - w / 2 - 0.4, s + w / 2 + 0.4, y - h / 2 - 0.4, y + h / 2 + 0.4, 0, out), black, false);
  put(g.translate(s, y, out + 0.1), panels, false);
}

/* ---------- sculptures ---------- */
const bust = (u, y, v, k, turn, parts) => {
  for (const [g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of parts)
    add(
      g
        .scale(...s)
        .rotateX(r[0])
        .rotateY(r[1])
        .rotateZ(r[2])
        .translate(...p)
        .scale(k, k, k)
        .rotateY(turn)
        .translate(u, y, v),
      marble,
    );
};
const SCULPTURE = {
  /** Victoire ailée, sur sa proue. */
  victoire: ({ u, v }) => {
    add(cuboid(u - 10, u + 10, 0, 8, v - 10, v + 10), mat('#a9a294'));
    add(
      sheetOf(
        [
          [-9, 0],
          [11, 0],
          [17, 14],
          [-11, 12],
        ],
        15,
      ).translate(u, 8, v),
      mat('#b8b1a2'),
    );
    // une aile : deux rangs de plumes en éventail le long du bras
    const feather = (len) =>
        sheetOf(
          [
            [0, -1.5],
            [len * 0.7, -1.9],
            [len, -0.4],
            [len * 0.96, 1.2],
            [len * 0.6, 1.9],
            [0, 1.4],
          ],
          0.7,
          { smooth: true },
        ),
      wing = (z) =>
        [0, 1].flatMap((row) =>
          Array.from({ length: 9 - row }, (_, k) => {
            const t = k / 8,
              g = feather((row ? 8 : 15) + 7 * Math.sin(t * PI * 0.8))
                .rotateZ(PI * (1.02 - 0.42 * t))
                .translate(-t * 6, t * 11, z * (row * 0.6 + k * 0.05));
            return [g, [0, 21, z * 2.6], [z * 0.12, z * 0.55, 0]];
          }),
        );
    bust(u, 20, v, 1.15, 0, [
      [
        lathe(
          [
            [0, 0],
            [6, 0],
            [5.2, 5],
            [4.2, 13],
            [3.2, 19],
            [4.2, 25],
            [3.6, 29],
            [1.3, 31.4],
            [0, 31.6],
          ],
          45,
          { flutes: 9, depth: 0.2 },
        ),
        [0, 0, 0],
        [0, 0, -0.14],
        [1, 1, 0.8],
      ],
      ...wing(1),
      ...wing(-1),
      [ball(1.7, 10), [6, 25, 1.4], [0, 0, 0], [0.8, 1, 1]],
      [ball(1.7, 10), [6, 25, -1.4], [0, 0, 0], [0.8, 1, 1]],
    ]);
  },
  /** Vénus sans bras, une baguette coincée dans le drapé. */
  venus: ({ u, v }) => {
    plinth(u, v);
    bust(u, 20, v, 1.25, v < -100 ? 0 : v > 100 ? PI : PI / 2, [
      [
        lathe(
          [
            [0, 0],
            [4.6, 0],
            [4.2, 5],
            [4.4, 11],
            [3.6, 15.4],
          ],
          40,
          { flutes: 8, depth: 0.22 },
        ),
      ],
      [
        lathe(
          [
            [3.4, 14],
            [3.1, 17],
            [2.6, 20],
            [3.3, 24],
            [3.4, 26],
            [1.3, 28],
            [1.1, 30],
          ],
          14,
        ),
        [0, 0, 0],
        [0, 0, 0],
        [0.82, 1, 1.05],
      ],
      [ball(1.35, 10), [2.3, 23.6, 1.4]],
      [ball(1.35, 10), [2.3, 23.6, -1.4]],
      [ball(1.3, 8), [0, 25.6, 3.4]],
      [ball(1.3, 8), [0, 25.6, -3.4]],
      [ball(2.1, 14), [0.4, 32, 0], [0, 0, 0], [1, 1.25, 0.9]],
      [ball(2.2, 12), [-0.9, 32.8, 0], [0, 0, 0], [1, 1, 1]],
      [ball(1, 8), [-3.2, 32.2, 0]],
      [ball(0.4, 6), [2.6, 31.8, 0]],
    ]);
    const s = v < -100 ? [0, 1] : v > 100 ? [0, -1] : [1, 0];
    add(
      ball(1, 10)
        .scale(1.6, 13, 1.6)
        .rotateZ(0.5)
        .translate(u + s[0] * 5, 36, v + s[1] * 4),
      mat('#c98a3e'),
    );
  },
  /** Le Penseur, qui pense surtout au goûter. */
  penseur: ({ u, v }) => {
    plinth(u, v);
    const bronze = mat('#4d4a3a'),
      turn = v > 100 ? PI / 4 : -PI / 2,
      k = 1.2,
      limb = (pts, r) => [tube(pts, r, { seg: 8 }), [0, 0, 0]];
    for (const [g, p = [0, 0, 0], s = [1, 1, 1]] of [
      [ball(6, 9), [-1, 3.4, 0], [1, 0.75, 1]],
      limb(
        [
          [0, 8, 0],
          [1, 13, 0],
          [3.4, 17.4, 0],
        ],
        [3.1, 3.4, 3],
      ),
      ...[-1, 1].flatMap((z) => [
        limb(
          [
            [0, 8, z * 2],
            [6.4, 9.6, z * 2.4],
            [6.2, 5, z * 2.4],
            [5.2, 0.4, z * 2.4],
          ],
          [2.1, 1.7, 1.3, 1],
        ),
        [ball(1.4, 8), [6.6, 0.8, z * 2.4], [1.6, 0.7, 1]],
      ]),
      limb(
        [
          [3, 17.6, 3],
          [4.6, 13.4, 3.6],
          [6.4, 10.6, 0.5],
          [6.8, 14.6, 0.4],
          [6.6, 17.6, 0.3],
        ],
        [1.5, 1.3, 1.1, 0.95, 1.1],
      ),
      limb(
        [
          [3, 17.6, -3],
          [4, 13.4, -4],
          [7, 10.8, -2.6],
        ],
        [1.5, 1.3, 1],
      ),
      [ball(2.3, 12), [5.6, 20.4, 0], [1, 1.2, 0.9]],
      [ball(2.3, 10), [4.9, 21.2, 0], [1, 1, 1]],
    ])
      add(
        g
          .scale(...s)
          .translate(...p)
          .scale(k, k, k)
          .rotateY(turn)
          .translate(u, 20, v),
        bronze,
      );
  },
};
function plinth(u, v) {
  add(roundBox(18, 3, 18).translate(u, 1.5, v), marble);
  add(roundBox(14.4, 15, 14.4).translate(u, 10, v), mat('#cfc7b6'));
  add(roundBox(16.6, 2.4, 16.6).translate(u, 18.8, v), marble);
}

/* ---------- salles ---------- */
function hall() {
  const R = ROOMS.hall,
    LIME = '#e8dcc2';
  ground(R, slabs, '#ffffff');
  for (const side of 'NSWE') {
    const w = sideOf(R, side);
    panel(w, R.h, painted, LIME);
    molding(w, 0, 7, 1.4, mat('#b9a987'));
    molding(w, R.h - 26, R.h - 22, 1.6, mat('#d3c5a6'));
    // joints creux des grands panneaux de pierre
    for (let s = -w.half + 40; s < w.half - 10; s += 40)
      if (!w.doors.some((d) => s > d.a - 9 && s < d.b + 9))
        w.put(slab(s - 0.35, s + 0.35, 7, R.h - 26, 0, 0.25), mat('#a89a7b'), false);
    if (side === 'E') {
      for (const d of w.doors) {
        doorway(w, d, mat('#d3c5a6'), 7);
        sign(w.put, 'denon', (d.a + d.b) / 2, d.h + 14, 96, 8);
      }
    } else if (side !== 'W') {
      // ailes fermées : un grand rideau de fer dans une baie de pierre
      w.put(plate(rect(-47, 47, 0, 91), [rect(-40, 40, -0.5, 84)], 0, 2.6), mat('#d3c5a6'));
      w.put(slab(-40, 40, 0, 84, 0, 0.6), mat('#4a4f53'), false);
      for (let y = 5; y < 84; y += 5) w.put(slab(-40, 40, y, y + 1, 0.6, 1.3), mat('#666c70'), false);
      sign(w.put, side === 'N' ? 'richelieu' : 'sully', 0, 98, 96, 8);
    }
  }
  // affiches géantes derrière l'escalier
  const back = sideOf(R, 'W');
  for (const [name, v] of [
    ['liberte', -92],
    ['joconde', 0],
    ['seine', 92],
  ])
    hang(back.put, name, back.s(0, v), 54, 56, { k: 0.5, material: black, label: false });
  // plafond à caissons, ouvert sous la pyramide
  const S = SKYLIGHT,
    y = R.h;
  for (const [u0, u1, v0, v1] of [
    [R.u0, S.u0, R.v0, R.v1],
    [S.u1, R.u1, R.v0, R.v1],
    [S.u0, S.u1, R.v0, S.v0],
    [S.u0, S.u1, S.v1, R.v1],
  ])
    ceiling(
      tint(cuboid(u0, u1, y, y + 8, v0, v1), '#d9cdb3', () => 0.85),
      painted,
    );
  const beam = (u0, u1, v0, v1, d) =>
    ceiling(tint(cuboid(u0, u1, y - d, y + 0.5, v0, v1), '#efe5cf'), painted);
  for (let u = R.u0 + 50; u < R.u1; u += 48)
    if (u < S.u0 - 4 || u > S.u1 + 4) beam(u - 2.5, u + 2.5, R.v0, R.v1, 6);
    else
      for (const [a, b] of [
        [R.v0, S.v0 - 5],
        [S.v1 + 5, R.v1],
      ])
        beam(u - 2.5, u + 2.5, a, b, 6);
  for (let v = R.v0 + 42; v < R.v1; v += 42)
    if (v < S.v0 - 4 || v > S.v1 + 4) beam(R.u0, R.u1, v - 2.5, v + 2.5, 6);
    else
      for (const [a, b] of [
        [R.u0, S.u0 - 5],
        [S.u1 + 5, R.u1],
      ])
        beam(a, b, v - 2.5, v + 2.5, 6);
  for (const [u0, u1, v0, v1] of [
    [S.u0 - 8, S.u1 + 8, S.v0 - 8, S.v0],
    [S.u0 - 8, S.u1 + 8, S.v1, S.v1 + 8],
    [S.u0 - 8, S.u0, S.v0, S.v1],
    [S.u1, S.u1 + 8, S.v0, S.v1],
  ])
    ceiling(tint(cuboid(u0, u1, y - 11, y + 9, v0, v1), '#efe5cf'), painted);
  const cu = (S.u0 + S.u1) / 2,
    half = (S.u1 - S.u0) / 2;
  ceiling(pyramidGlass(cu, 0, y + 9, half, half * 1.24, 18), glassMat);
  for (const g of pyramidEdges(cu, 0, y + 9, half, half * 1.24, 1.5)) ceiling(g, steel);
  // la charpente fine, qui jette ses losanges sur le sol
  const apex = [cu, y + 9 + half * 1.24, 0],
    corner = (k) => [cu + (k % 3 ? half : -half), y + 9, k < 2 ? half : -half],
    mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
  for (let k = 0; k < 4; k++) {
    const [a, b] = [corner(k), corner((k + 1) % 4)];
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      ceiling(tube([mix(a, b, t), mix(a, apex, t)], 0.55, { seg: 4, steps: 1 }), steel);
      ceiling(tube([mix(a, b, t), mix(b, apex, 1 - t)], 0.55, { seg: 4, steps: 1 }), steel);
    }
  }
  for (const p of PILLARS) {
    add(cuboid(p.u - 8, p.u + 8, 0, R.h, p.v - 8, p.v + 8), mat('#e0d3b7'));
    add(cuboid(p.u - 9.4, p.u + 9.4, 0, 5, p.v - 9.4, p.v + 9.4), mat('#b9a987'));
    add(cuboid(p.u - 11, p.u + 11, R.h - 12, R.h - 6, p.v - 11, p.v + 11), mat('#efe5cf'));
    blob(p.u, p.v, 44, 44);
  }
  staircase(R.h + 6);
  // accueil : une banque ronde et ses écrans
  const D = DESK;
  add(
    lathe(
      [
        [D.r - 8, 0],
        [D.r - 1.5, 0],
        [D.r - 1.5, 14],
        [D.r, 14.6],
        [D.r, 16.4],
        [D.r - 8, 16.4],
        [D.r - 8, 0],
      ],
      32,
    ).translate(D.u, 0, D.v),
    mat('#f0ece2'),
  );
  add(new T.CylinderGeometry(D.r - 1.3, D.r - 1.3, 3, 32, 1, true).translate(D.u, 6, D.v), gold);
  add(drum(3, 52, 14).translate(D.u, 0, D.v), steel);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU,
      put = onWall(X0 + D.u + Math.sin(a) * 19, CY + D.v + Math.cos(a) * 19, Math.sin(a), Math.cos(a));
    put(slab(-20, 20, 43, 52, -1, 0), black);
    sign(put, 'accueil', 0, 47.5, 38, 6, 0.4);
    put(slab(-4, 4, 17, 23, 1.4, 2.2), black);
    put(slab(-3.6, 3.6, 17.6, 22.6, 2.2, 2.3), mat('#9fc3dd'), false);
  }
  blob(D.u, D.v, 84, 84);
  for (const q of GATES) {
    add(roundBox(q.u1 - q.u0, 15, q.v1 - q.v0).translate((q.u0 + q.u1) / 2, 7.5, (q.v0 + q.v1) / 2), steel);
    add(cuboid(q.u0 + 2, q.u1 - 2, 15, 15.6, q.v0 + 1, q.v1 - 1), mat('#7fd08e'));
    blob((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2, 36, 18);
  }
}
/** Escalier en vis autour de la colonne de l'ascenseur, du sol à la cour. */
function staircase(top) {
  const { u, v, r } = STAIR,
    N = 54,
    TURNS = 1.75,
    white = mat('#ece7dc'),
    at = (t, rad) => [u + Math.cos(t * TURNS * TAU) * rad, v + Math.sin(t * TURNS * TAU) * rad];
  for (let k = 0; k < N; k++) {
    const t = k / N,
      a = -(t + 0.5 / N) * TURNS * TAU,
      y = (t + 1 / N) * top;
    add(
      new T.BoxGeometry(r - 14, 2.4, 7.4)
        .translate(13 + (r - 14) / 2, 0, 0)
        .rotateY(a)
        .translate(u, y - 1.2, v),
      white,
    );
  }
  const helix = (rad, dy) =>
    Array.from({ length: 41 }, (_, k) => {
      const [x, z] = at(k / 40, rad);
      return [x, (k / 40) * top + dy, z];
    });
  add(tube(helix(r - 1, -1.5), 2.2, { seg: 6, steps: 80 }), white);
  add(tube(helix(r - 1, 14), 0.8, { seg: 6, steps: 80 }), steel);
  add(tube(helix(12.4, 14), 0.6, { seg: 6, steps: 80 }), steel);
  for (let k = 1; k < 40; k += 2) {
    const [x, z] = at(k / 40, r - 1);
    add(cuboid(x - 0.3, x + 0.3, (k / 40) * top, (k / 40) * top + 14, z - 0.3, z + 0.3), steel);
  }
  add(drum(9, top + 8, 24).translate(u, 0, v), mat('#d5d9da'));
  add(drum(10.4, 3, 24).translate(u, 0, v), steel);
  blob(u, v, 96, 96);
}

const ARCHES = Array.from({ length: 9 }, (_, k) => 466 + k * 142),
  RISE = 52; // flèche de la voûte
const vaultAt = (t, a = 80, b = RISE) => [-a * Math.cos(t * PI), b * Math.sin(t * PI)];
function gallery() {
  const R = ROOMS.galerie,
    RED = '#b4473c';
  ground(R, parquet, '#ffffff', 1, 40);
  const bays = ARCHES.map((u) => u + 71).filter((u) => u < R.u1),
    // double accrochage : une grande toile, ou deux moyennes sous des petites
    SOUTH = [
      ['seine', 'marine'],
      ['sacre'],
      ['roi', 'pigeon'],
      ['tricheur'],
      ['camembert', 'chat'],
      ['liberte'],
      ['paysage0', 'croissantiere'],
      ['radeau'],
      ['portrait0', 'portrait1'],
    ],
    NORTH = [
      ['radeau'],
      ['croissantiere', 'portrait2'],
      ['liberte'],
      ['paysage1', 'paysage2'],
      null,
      ['tricheur'],
      ['marine', 'camembert'],
      ['chat', 'roi'],
      null,
    ];
  // les deux copies d'une même toile seraient face à face : la deuxième est remplacée au nord
  const SMALL = ['paysage3', 'portrait3', 'paysage1', 'portrait1', 'paysage0', 'portrait2'];
  for (const [side, plan] of [
    ['S', SOUTH],
    ['N', NORTH],
  ]) {
    const w = sideOf(R, side),
      lights = [];
    bays.forEach((u, i) => {
      const list = plan[i],
        s = w.s(u);
      if (!list) return;
      if (list.length === 1) lights.push(hang(w.put, list[0], s, 56, Math.min(50, 100 / ratioOf(list[0]))));
      else
        list.forEach((name, k) => {
          const q = s + (k ? 28 : -28);
          lights.push(hang(w.put, name, q, 45, 34, { label: k === 1 }));
          hang(w.put, SMALL[(i * 2 + k + (side === 'N' ? 3 : 0)) % 6], q, 81, 18, { label: false });
        });
    });
    panel(w, R.h, damask, RED, lights);
    molding(w, 0, 15, 1.2, mat('#5b3a26'));
    molding(w, 15, 17, 2.2, darkGold);
    molding(w, 96, 98, 1.6, gold);
    molding(w, 98, 104, 4.5, marble);
    for (const [d, key] of w.doors.map((d) => [d, d.h > 60 ? 'joconde' : 'staff'])) {
      doorway(w, d, d.h > 60 ? marble : mat('#5b3a26'), d.h > 60 ? 6 : 3);
      sign(
        w.put,
        key,
        (d.a + d.b) / 2,
        d.h + (d.h > 60 ? 9.4 : 8),
        d.h > 60 ? 84 : 40,
        d.h > 60 ? 6 : 5,
        3.2,
      );
    }
  }
  const west = sideOf(R, 'W'),
    east = sideOf(R, 'E');
  panel(west, R.h, damask, RED);
  for (const d of west.doors) {
    doorway(west, d, marble, 6);
    sign(west.put, 'sortie', 0, d.h + 12, 40, 6, 3);
  }
  const end = hang(east.put, 'paysage3', 0, 54, 58, { label: false });
  panel(east, R.h, damask, RED, [end]);
  for (const w of [west, east]) {
    molding(w, 96, 98, 1.6, gold);
    molding(w, 98, 104, 4.5, marble);
    // tympan sous la voûte
    const arc = Array.from({ length: 25 }, (_, k) => vaultAt(k / 24)).map(([x, y]) => [x, R.h + y]);
    const g = new T.ShapeGeometry(new T.Shape(arc.map((p) => new T.Vector2(...p)))),
      n = w === west ? 1 : -1;
    ceiling(
      tint(g.rotateY((n * PI) / 2).translate(w === west ? R.u0 : R.u1, 0, 0), '#d8cbb0', () => 0.8),
      painted,
    );
  }
  // voûte en berceau, verrière au faîte
  const T0 = 0.36,
    side = (a, b) =>
      Array.from({ length: 9 }, (_, k) => vaultAt(a + ((b - a) * k) / 8)).map(([v, y]) => [v, R.h + y]),
    light = (x, y) => 0.6 + 0.4 * Math.min(1, (y - R.h) / RISE);
  sweep(side(0, T0), R.u0, R.u1, painted, '#e6dcc6', light);
  sweep(side(1 - T0, 1), R.u0, R.u1, painted, '#e6dcc6', light);
  sweep(side(T0, 1 - T0), R.u0, R.u1, skyGlow);
  for (const t of [T0, 0.5, 1 - T0]) {
    const [v, y] = vaultAt(t);
    ceiling(cuboid(R.u0, R.u1, R.h + y - 2.2, R.h + y + 0.5, v - 1.2, v + 1.2), t === 0.5 ? steel : gold);
  }
  const rib = (a, b, wide, u, material) => {
    const out = Array.from({ length: 21 }, (_, k) => vaultAt(k / 20, 80.5, RISE + 0.5)),
      inn = Array.from({ length: 21 }, (_, k) => vaultAt(1 - k / 20, a, b));
    ceiling(
      plate(
        [...out, ...inn].map(([v, y]) => [-v, R.h + y]),
        [],
        -wide / 2,
        wide / 2,
      )
        .rotateY(PI / 2)
        .translate(u, 0, 0),
      material,
    );
  };
  for (let u = R.u0 + 24; u < R.u1; u += 23.67) rib(79, RISE - 1, 0.9, u, steel);
  for (const u of ARCHES) {
    rib(72, RISE - 8, 15, u, marble);
    rib(71, RISE - 9, 5, u, gold);
    // colonnes jumelées de marbre rouge contre les murs
    for (const s of [-1, 1]) {
      const v = s * 74.6;
      add(cuboid(u - 11, u + 11, 0, 9, v - 5.6, v + 5.6), marble);
      add(cuboid(u - 11, u + 11, 94, 104, v - 5.6, v + 5.6), marble);
      for (const o of [-5.4, 5.4]) {
        add(
          lathe(
            [
              [4, 9],
              [4, 10.4],
              [3.1, 12],
              [3.2, 40],
              [2.7, 84],
            ],
            14,
          ).translate(u + o, 0, v),
          redMarble,
        );
        add(
          lathe(
            [
              [2.7, 84],
              [3, 86],
              [3.6, 90],
              [4.6, 93],
              [4.6, 94],
            ],
            10,
          ).translate(u + o, 0, v),
          gold,
        );
      }
    }
  }
}
function jocondeRoom() {
  const R = ROOMS.joconde,
    BLUE = '#4a628c',
    west = sideOf(R, 'W'),
    north = sideOf(R, 'N'),
    east = sideOf(R, 'E'),
    south = sideOf(R, 'S');
  ground(R, parquet, '#ffffff', 0.92, 40);
  panel(west, R.h, painted, BLUE, [hang(west.put, 'noces', 0, 62, 84, { k: 2 })]);
  panel(north, R.h, painted, BLUE, [
    hang(north.put, 'portrait3', north.s(980), 48, 34),
    hang(north.put, 'pigeon', north.s(1200), 48, 40),
  ]);
  panel(east, R.h, painted, BLUE, [hang(east.put, 'sacre', east.s(0, -276), 58, 54)]);
  panel(south, R.h, painted, BLUE, [
    hang(south.put, 'roi', south.s(984), 50, 42),
    hang(south.put, 'camembert', south.s(1196), 50, 40),
  ]);
  for (const w of [west, north, east, south]) {
    molding(w, 0, 9, 1.4, mat('#2a3a5a'));
    molding(w, R.h - 6, R.h, 5, marble);
    molding(w, R.h - 8, R.h - 6, 2.4, gold);
    for (const d of w.doors) {
      doorway(w, d, d.h > 60 ? marble : mat('#2a3a5a'), d.h > 60 ? 6 : 3);
      sign(w.put, d.h > 60 ? 'sortie' : 'staff', (d.a + d.b) / 2, d.h + 9, d.h > 60 ? 38 : 34, 5, 3.2);
    }
  }
  // plafond : cadre de staff et grande verrière
  const c = { u0: R.u0 + 54, u1: R.u1 - 54, v0: R.v0 + 48, v1: R.v1 - 48 };
  for (const [u0, u1, v0, v1] of [
    [R.u0, c.u0, R.v0, R.v1],
    [c.u1, R.u1, R.v0, R.v1],
    [c.u0, c.u1, R.v0, c.v0],
    [c.u0, c.u1, c.v1, R.v1],
  ])
    ceiling(tint(cuboid(u0, u1, R.h, R.h + 8, v0, v1), '#e6dcc6'), painted);
  ceiling(cuboid(c.u0, c.u1, R.h + 6, R.h + 7, c.v0, c.v1), skyGlow);
  for (let u = c.u0; u <= c.u1 + 1; u += (c.u1 - c.u0) / 8)
    ceiling(cuboid(u - 0.8, u + 0.8, R.h - 0.5, R.h + 6, c.v0, c.v1), marble);
  for (let v = c.v0; v <= c.v1 + 1; v += (c.v1 - c.v0) / 6)
    ceiling(cuboid(c.u0, c.u1, R.h - 0.5, R.h + 6, v - 0.8, v + 0.8), marble);

  /* la cimaise et la Joconde, derrière sa vitre */
  const C = CIMAISE,
    wall = {
      put: onWall(X0 + (C.u0 + C.u1) / 2, CY + C.v1, 0, 1),
      half: (C.u1 - C.u0) / 2,
      s: (u) => u - (C.u0 + C.u1) / 2,
      doors: [],
    };
  add(cuboid(C.u0, C.u1, 0, C.h, C.v0, C.v1 - 0.3), mat('#3a4f78'));
  panel(wall, C.h, painted, '#5a76a6', [{ s: 0, h: JOCONDE.h, r: 26 }]);
  add(cuboid(C.u0 - 1.4, C.u1 + 1.4, C.h, C.h + 2.4, C.v0 - 1.4, C.v1 + 1.4), gold);
  hang(wall.put, 'joconde', 0, JOCONDE.h, 20, { k: 0.85, out: 0.4, label: false });
  // caisson de verre et sa tablette de bois
  const [w, y0, y1, d] = [15.5, JOCONDE.h - 17, JOCONDE.h + 18, 6];
  wall.put(plate(rect(-w - 1, w + 1, y0 - 1, y1 + 1), [rect(-w, w, y0, y1)], 0, d), black);
  const pane = new T.Mesh(
    new T.PlaneGeometry(2 * w, y1 - y0).translate(X0 + JOCONDE.u, (y0 + y1) / 2, CY + C.v1 + d),
    caseGlass,
  );
  pane.renderOrder = 2;
  scene.add(pane);
  wall.put(slab(-26, 26, 9, 12, 0, 11), oak);
  wall.put(slab(-24, 24, 0, 9, 0, 8), mat('#4e3119'));
  for (const s of [-34, 34]) {
    wall.put(slab(s - 1.4, s + 1.4, C.h - 8, C.h - 5, 0, 12), black);
    wall.put(slab(s - 1, s + 1, C.h - 8.6, C.h - 8, 9.5, 11.5), spots, false);
  }
  wall.put(slab(28, 38, 25, 29, 0, 0.5), marble, false);
  // cordon : potelets dorés et sangle
  const v = (ROPE.v0 + ROPE.v1) / 2,
    posts = Array.from({ length: 5 }, (_, k) => ROPE.u0 + ((ROPE.u1 - ROPE.u0) * k) / 4);
  posts.forEach((u, k) => {
    add(drum(2, 0.8, 14).translate(u, 0, v), gold);
    add(drum(0.55, 14, 8).translate(u, 0, v), gold);
    add(ball(1, 8).translate(u, 14.4, v), gold);
    if (k)
      add(
        tube(
          [
            [posts[k - 1], 13, v],
            [(posts[k - 1] + u) / 2, 9.4, v],
            [u, 13, v],
          ],
          0.6,
          { seg: 6 },
        ),
        mat('#8e1f2a'),
      );
  });
}
function backstage() {
  const C = ROOMS.couloir,
    R = ROOMS.reserve,
    GREY = '#c9cbbd';
  ground(C, painted, '#8c8f88');
  ground(R, painted, '#7f8078');
  for (const r of [C, R])
    for (const side of 'NSWE') {
      const w = sideOf(r, side);
      panel(w, r.h, painted, GREY);
      molding(w, 0, 20, 0.5, mat('#5d7468')); // soubassement vert administration
      molding(w, 20, 21, 0.8, mat('#33423b'));
      for (const d of w.doors) doorway(w, d, mat('#4c5358'), 2.5);
    }
  for (const r of [C, R]) {
    ceiling(
      tint(cuboid(r.u0, r.u1, r.h, r.h + 6, r.v0, r.v1), '#b9bab0', () => 0.75),
      painted,
    );
    const mid = (r.v0 + r.v1) / 2;
    for (let u = r.u0 + 50; u < r.u1 - 20; u += 88) {
      ceiling(cuboid(u - 21, u + 21, r.h - 4, r.h, mid - 3, mid + 3), marble);
      ceiling(cuboid(u - 20, u + 20, r.h - 4.8, r.h - 4, mid - 1.6, mid + 1.6), tubes);
    }
    for (const [dv, m] of [
      [8, '#b0563a'],
      [13, '#8e979b'],
    ])
      ceiling(
        tube(
          [r.u0, r.u1].map((u) => [u, r.h - 6, r === C ? r.v1 - dv : r.v0 + dv]),
          1.8,
          { seg: 8, steps: 1 },
        ),
        mat(m),
      );
  }
  const up = sideOf(C, 'N');
  for (const d of up.doors) sign(up.put, 'reserve', (d.a + d.b) / 2, d.h + 6, 30, 5, 2);
  // porte de sortie à barre antipanique
  const e = sideOf(C, 'E'),
    s = e.s(0, SERVICE_DOOR.y - CY);
  e.put(slab(s - 13, s + 13, 0, 38, 0, 1.6), mat('#3f6a4f'));
  e.put(slab(s - 10, s + 10, 17, 18.6, 1.6, 3), mat('#c9ccce'));
  e.put(slab(s - 9, s + 9, 42, 48, 0, 2.4), exitSign);

  const crate = mat('#b08a55'),
    batten = mat('#8a6638'),
    names = ['paysage1', 'portrait0', 'paysage2', 'portrait2'];
  for (const [i, q] of STORAGE.entries()) {
    const u = (q.u0 + q.u1) / 2,
      m = (q.v0 + q.v1) / 2,
      w = q.u1 - q.u0,
      d = q.v1 - q.v0;
    blob(u, m, w * 1.35, d * 1.5);
    if (q.kind === 'caisse') {
      add(cuboid(q.u0 + 0.8, q.u1 - 0.8, 1, q.h - 0.6, q.v0 + 0.8, q.v1 - 0.8), crate);
      for (const [a, b, c, f] of [
        [q.u0, q.u0 + 3.5, q.v0, q.v0 + 3.5],
        [q.u1 - 3.5, q.u1, q.v0, q.v0 + 3.5],
        [q.u0, q.u0 + 3.5, q.v1 - 3.5, q.v1],
        [q.u1 - 3.5, q.u1, q.v1 - 3.5, q.v1],
      ])
        add(cuboid(a, b, 0, q.h, c, f), batten);
      for (const y of [1, q.h - 4]) {
        add(cuboid(q.u0, q.u1, y, y + 3.4, q.v1 - 0.8, q.v1 + 0.2), batten);
        add(cuboid(q.u0 - 0.2, q.u0 + 0.8, y, y + 3.4, q.v0, q.v1), batten);
        add(cuboid(q.u1 - 0.8, q.u1 + 0.2, y, y + 3.4, q.v0, q.v1), batten);
      }
    } else if (q.kind === 'rack') {
      // rayonnage : des tableaux rangés sur la tranche, un ou deux de face
      for (const x of [q.u0, u, q.u1])
        for (const z of [q.v0, q.v1]) add(cuboid(x - 1, x + 1, 0, q.h, z - 1, z + 1), steel);
      for (const y of [3, q.h - 2]) add(cuboid(q.u0, q.u1, y, y + 1.6, q.v0, q.v1), steel);
      for (let x = q.u0 + 5, k = 0; x < q.u1 - 46; x += 5, k++)
        add(cuboid(x, x + 2.2, 4.6, 30 + ((k * 7) % 5) * 3, q.v0 + 3, q.v1 - 3), k % 3 ? darkGold : oak);
      hang(onWall(X0 + q.u1 - 22, CY + q.v1 - 5, 0, 1), names[i], 0, 22, 26, { label: false });
    } else if (q.kind === 'chariot') {
      add(cuboid(q.u0, q.u1, 4, 6, q.v0, q.v1), oak);
      for (const x of [q.u0 + 4, q.u1 - 4])
        for (const z of [q.v0 + 3, q.v1 - 3]) add(ball(1.9, 8).translate(x, 2, z), black);
      add(
        tube(
          [
            [q.u0, 6, q.v0 + 2],
            [q.u0 - 1, 26, m],
            [q.u0, 6, q.v1 - 2],
          ],
          0.7,
          { seg: 6 },
        ),
        steel,
      );
      hang(onWall(X0 + u + 3, CY + q.v1 - 7, 0, 1), names[2], 0, 17, 21, { label: false });
      add(cuboid(u - 12, u + 18, 6, 26, m - 4, q.v1 - 7.6), mat('#a99c80'));
    } else {
      for (let k = 0; k < 5; k++) {
        const a = q.u0 + (w * k) / 5;
        add(cuboid(a + 0.3, a + w / 5 - 0.3, 0, q.h, q.v0, q.v1), mat(k % 2 ? '#5f7f8d' : '#6d8c99'));
        add(cuboid(a + w / 5 - 2.4, a + w / 5 - 1.6, 14, 18, q.v0 - 0.6, q.v0), marble);
      }
    }
  }
}

const day0 = new T.Color('#dfeaf5'),
  night0 = new T.Color('#ffd9a0');
/** Verrières du musée, de 0 (nuit) à 1 (jour). */
const lightMuseum = (day) =>
  skyGlow.color
    .copy(night0)
    .lerp(day0, day)
    .multiplyScalar(0.55 + 0.95 * day);

/** Construit le musée. Renvoie le groupe des plafonds, à montrer seulement de l'intérieur. */
async function buildLouvre(occluders, pause) {
  const map = await paintAll(pause);
  canvas = lit({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.22, roughness: 0.55 });
  for (const room of [hall, gallery, jocondeRoom, backstage]) {
    room();
    await pause();
  }
  // tableaux des passages : jambages, linteau et seuil
  for (const p of Object.values(PASSAGES)) {
    const alongU = p.u1 - p.u0 < p.v1 - p.v0, // on traverse le mur selon u
      stone = mat(p.staff ? '#8f938c' : '#d9ceb6');
    add(cuboid(p.u0, p.u1, 0, 0.2, p.v0, p.v1), mat(p.staff ? '#8c8f88' : '#b8a98a'), false);
    for (const [u0, u1, v0, v1] of alongU
      ? [
          [p.u0, p.u1, p.v0 - 1, p.v0],
          [p.u0, p.u1, p.v1, p.v1 + 1],
        ]
      : [
          [p.u0 - 1, p.u0, p.v0, p.v1],
          [p.u1, p.u1 + 1, p.v0, p.v1],
        ])
      add(cuboid(u0, u1, 0, p.h, v0, v1), stone);
    ceiling(cuboid(p.u0, p.u1, p.h, p.h + 2, p.v0, p.v1), stone);
    ceiling(cuboid(p.u0 + 0.5, p.u1 - 0.5, p.h + 2, p.staff ? 84 : 128, p.v0 + 0.5, p.v1 - 0.5), core);
  }
  for (const w of WALLS) {
    // le plein du mur : il arrête le soleil et ferme la vue de dessus
    add(cuboid(w.u0 + 0.5, w.u1 - 0.5, 0, w.h + 8, w.v0 + 0.5, w.v1 - 0.5), core);
    occluders.push(
      new T.Box3(new T.Vector3(X0 + w.u0, 0, CY + w.v0), new T.Vector3(X0 + w.u1, w.h + 60, CY + w.v1)),
    );
  }
  // ce qui masquerait le joueur s'il passait devant la caméra
  const square = ({ u, v, r }) => ({ u0: u - r, u1: u + r, v0: v - r, v1: v + r });
  for (const q of [square(STAIR), ...PILLARS.map(square), CIMAISE])
    occluders.push(
      new T.Box3(new T.Vector3(X0 + q.u0, 0, CY + q.v0), new T.Vector3(X0 + q.u1, q.h ?? 118, CY + q.v1)),
    );
  for (const r of [ROOMS.couloir, ROOMS.reserve])
    occluders.push(
      new T.Box3(new T.Vector3(X0 + r.u0, r.h - 5, CY + r.v0), new T.Vector3(X0 + r.u1, r.h + 6, CY + r.v1)),
    );
  for (const q of BENCHES) {
    const u = (q.u0 + q.u1) / 2;
    add(roundBox(q.u1 - q.u0, 3, q.v1 - q.v0, 0.2).translate(u, 9.2, 0), mat('#6b2027'));
    add(cuboid(q.u0 + 1, q.u1 - 1, 6.4, 7.8, q.v0 + 1, q.v1 - 1), oak);
    for (const x of [q.u0 + 4, q.u1 - 4]) add(cuboid(x - 1.4, x + 1.4, 0, 6.4, q.v0 + 2, q.v1 - 2), oak);
    blob(u, 0, 74, 28);
  }
  for (const s of STATUES) {
    SCULPTURE[s.kind](s);
    blob(s.u, s.v, 48, 48);
  }
  await pause();
  const group = new T.Group();
  for (const [m, list] of hidden) {
    const mesh = new T.Mesh(mergeGeometries(list), m);
    mesh.castShadow = m !== glassMat;
    mesh.userData.keep = true;
    if (m === glassMat) mesh.renderOrder = 2;
    group.add(mesh);
  }
  hidden.clear();
  group.userData.keep = true;
  scene.add(group);
  return group;
}

/** La toile seule, pour celui qui l'emporte (render/three/heist3d.js). */
const jocondeSkin = (w, h) => ({
  geometry: showCanvas(new T.PlaneGeometry(w, h), 'joconde'),
  material: canvas,
});

export { buildLouvre, jocondeSkin, lightMuseum };
