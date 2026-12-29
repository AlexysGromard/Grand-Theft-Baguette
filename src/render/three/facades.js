// Immeubles d'habitation, parcelle par parcelle. Les murs plats sont dessinés par facadeMaterial.js ; ici on pose ce
// qui dépasse : corniches, balcons et garde-corps, lucarnes, devantures, portes cochères. Tout est statique,
// fusionné avec la ville, sauf les petites pièces répétées, instanciées et montrées de près seulement.
import * as T from 'three';
import { HOME_SITES } from '../../world/homeSites.js';
import { exposed } from './partyWalls.js';
import { mulberry } from '../../core/utils.js';
import { AVENUE, AV_HALF, ETOILE_C } from '../../world/etoile.js';
import { RC, SIDEWALK } from '../../world/layout.js';
import { SHOPS } from '../../world/places.js';
import { BAY, FLOOR, GROUND, streetSides } from '../../world/buildings.js';
import { ctex, scene } from './engine.js';
import { WALL, facadeMat, shopLit } from './facadeMaterial.js';
import { lit, patchShader } from './materials.js';
import { nearOnly } from './nearOnly.js';
import { seeThrough } from './seeThrough.js';
import { textured } from './surfaces.js';

seeThrough(facadeMat, true);
const faded = (m) => (seeThrough(m), m);
const paints = {};
const paint = (color) => (paints[color] ??= faded(lit({ color, roughness: 0.55 })));

const stones = {};
/** Pierre taillée des moulures, ajourable. */
const carved = (color = TRIM) => (stones[color] ??= faded(textured('stone', { color })));

const TINTS = {
  haussmann: ['#e6d6b4', '#ebe1ca', '#d8ccb6'],
  faubourg: ['#cfa873', '#cb9a8e', '#c6bfb0', '#d6c284'],
  brique: ['#98604c'],
};
const COURT_TINT = '#cfc6b4',
  PARTY_TINT = '#bdb29c',
  TRIM = '#e0d3b7';
const FRONTS = ['#5c171c', '#183c29', '#16233f', '#222222', '#643b17', '#3d254a'],
  AWNINGS = ['#8f2622', '#1a5a39', '#a88620', '#23427a'];

/* ---------- briques de base ---------- */
/** Lumière du ciel reçue par un mur à la hauteur y, dans une rue de largeur w bordée d'immeubles de hauteur h. */
const skyOpen = (y, h, w) => 1 - 0.62 * Math.sin(Math.atan2(Math.max(0, h - y), w));

/** Un côté d'une parcelle : point de départ, sens (+x ou +z), normale vers l'extérieur, longueur. */
function sidesOf(p) {
  const w = p.x1 - p.x0,
    d = p.y1 - p.y0;
  return {
    N: { a: [p.x0, p.y0], len: w, u: [1, 0], n: [0, -1] },
    S: { a: [p.x0, p.y1], len: w, u: [1, 0], n: [0, 1] },
    W: { a: [p.x0, p.y0], len: d, u: [0, 1], n: [-1, 0] },
    E: { a: [p.x1, p.y0], len: d, u: [0, 1], n: [1, 0] },
  };
}
const point = (f, t, out) => [f.a[0] + f.u[0] * t + f.n[0] * out, f.a[1] + f.u[1] * t + f.n[1] * out];

/**
 * Mur plat pour facadeMat : une bande par altitude de `rows`, pour porter l'occlusion dans les sommets.
 * a0 : position du bord gauche par rapport à la première travée ; look : [style, graine].
 */
const _c = new T.Color();
function wallQuad(f, t0, t1, rows, out, { style, seed, tint, a0, bays, high, y0 = 0, ao }) {
  const pos = [],
    wall = [],
    look = [],
    col = [],
    norm = [],
    idx = [],
    c = _c.set(tint);
  for (const y of rows)
    for (const t of [t0, t1]) {
      const [x, z] = point(f, t, out);
      pos.push(x, y, z);
      norm.push(f.n[0], 0, f.n[1]);
      wall.push(a0 + t - t0, y - y0, ao(y));
      look.push(style, seed, high, bays);
      col.push(c.r * 65535, c.g * 65535, c.b * 65535, 65535);
    }
  const flip = f.u[0] * f.n[1] - f.u[1] * f.n[0] < 0;
  for (let i = 0; i < rows.length - 1; i++) {
    const k = i * 2;
    idx.push(...(flip ? [k, k + 2, k + 1, k + 1, k + 2, k + 3] : [k, k + 1, k + 2, k + 1, k + 3, k + 2]));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new T.BufferAttribute(Uint16Array.from(col), 4, true));
  g.setAttribute('wall', new T.Float32BufferAttribute(wall, 3));
  g.setAttribute('look', new T.Float32BufferAttribute(look, 4));
  g.setIndex(idx);
  return g;
}
function add(geo, m, shadow = true) {
  const me = new T.Mesh(geo, m);
  me.castShadow = shadow;
  me.receiveShadow = true;
  scene.add(me);
  return me;
}
/** Boîte collée à la façade : de t0 à t1 le long du mur, de d0 à d1 en avant du mur. */
function block(f, t0, t1, y0, y1, d0, d1, m, shadow) {
  const [xa, za] = point(f, t0, d0),
    [xb, zb] = point(f, t1, d1);
  const g = new T.BoxGeometry(Math.abs(xb - xa), y1 - y0, Math.abs(zb - za));
  g.translate((xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2);
  return add(g, m, shadow);
}
/** Quadrilatère de façade d'un style plein cadre (vitrine, porte, lucarne), origine en bas à gauche. */
const pane = (f, t0, t1, y0, y1, out, style, tint, seed, ao = 0.7) =>
  add(
    wallQuad(f, t0, t1, [y0, y1], out, {
      style: WALL[style],
      seed,
      tint,
      a0: 0,
      bays: t1 - t0,
      high: y1 - y0,
      y0,
      ao: () => ao,
    }),
    facadeMat,
    false,
  );
/** Moulure : une coupe [avancée, hauteur] fermée, tirée le long du mur, avec ses deux bouts. */
function moulding(f, t0, t1, y, profile, m) {
  const pos = [],
    n = profile.length,
    at = (t, k) => {
      const [d, h] = profile[k],
        [x, z] = point(f, t, d);
      return [x, y + h, z];
    },
    flip = f.u[0] * f.n[1] - f.u[1] * f.n[0] < 0,
    tri = (a, b, c) => pos.push(...a, ...(flip ? c : b), ...(flip ? b : c));
  for (let k = 0; k < n - 1; k++) {
    const a = at(t0, k),
      b = at(t1, k),
      c = at(t1, k + 1),
      d = at(t0, k + 1);
    tri(a, b, c);
    tri(a, c, d);
  }
  for (let k = 1; k < n - 1; k++) {
    tri(at(t0, 0), at(t0, k), at(t0, k + 1));
    tri(at(t1, 0), at(t1, k + 1), at(t1, k));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return add(g, m);
}
// coupes, de bas en haut
const CORNICE = [
    [0, -7],
    [0.9, -7],
    [1.2, -4.6],
    [3, -4],
    [4.3, -2.2],
    [5, -1.8],
    [5, 0],
    [0, 0.4],
  ],
  LEDGE = [
    [0, -3.4],
    [0.7, -3.2],
    [1.8, -1.6],
    [2.5, -1.3],
    [2.5, 0],
    [0, 0.2],
  ],
  BALCONY = [
    [0, -1.9],
    [7.6, -1.9],
    [8.2, -1.2],
    [9, -0.9],
    [9, 0],
    [0, 0],
  ],
  BASE = [
    [0, 0],
    [1.4, 0],
    [1.4, 8],
    [0.6, 9],
    [0, 9],
  ];

/* ---------- ferronnerie ---------- */
const RAIL_TOP = 10.5;
/**
 * Garde-corps ajouré : le motif est calculé par pixel (barreaux, frise de cercles, main courante) et sa couverture
 * sert d'opacité, donc les barreaux ne scintillent pas au loin. uv : position en unités.
 */
const iron = patchShader(
  faded(lit({ color: '#15161a', roughness: 0.5, transparent: true, depthWrite: false, side: T.DoubleSide })),
  'ironwork',
  (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRail = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRail;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 r = vRail, w = max(fwidth(r), 1e-3);
float px = max(w.x, w.y);
#define LINE(d, half_) (clamp(((half_) - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * (half_) / px))
float x = mod(r.x, 1.7) - 0.85, iron = LINE(x, 0.13) * step(r.y, 7.6);
iron = max(iron, LINE(r.y - ${(RAIL_TOP - 0.4).toFixed(1)}, 0.4));
iron = max(iron, max(LINE(r.y - 7.6, 0.18), LINE(r.y - 0.8, 0.2)));
vec2 ring = vec2(mod(r.x, 3.4) - 1.7, r.y - 8.85);
iron = max(iron, LINE(length(ring) - 1.0, 0.16));
vec2 scroll = vec2(mod(r.x, 6.8) - 3.4, r.y - 4.2);
iron = max(iron, max(LINE(length(scroll) - 2.3, 0.17), LINE(length(vec2(abs(scroll.x) - 1.1, scroll.y)) - 1.1, 0.14)));
if (iron < 0.01) discard;
diffuseColor.a = iron;`,
      );
  },
);
function railing(f, t0, t1, y, out) {
  const [xa, za] = point(f, t0, out),
    [xb, zb] = point(f, t1, out),
    g = new T.BufferGeometry(),
    len = t1 - t0;
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([xa, y, za, xb, y, zb, xa, y + RAIL_TOP, za, xb, y + RAIL_TOP, zb], 3),
  );
  g.setAttribute('normal', new T.Float32BufferAttribute(Array(4).fill([f.n[0], 0, f.n[1]]).flat(), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, len, 0, 0, RAIL_TOP, len, RAIL_TOP], 2));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  add(g, iron, false);
}

/* ---------- pièces instanciées, vues de près ---------- */
const near = { console: [], sill: [], hood: [] };
/** Note une pièce répétée : centre au ras du mur, tournée vers la rue. */
const spot = (kind, f, t, y) => near[kind].push([...point(f, t, 0), y, Math.atan2(f.n[0], f.n[1])]);
/** Coupe (z vers la rue, y) extrudée sur la largeur w, centrée. */
function extrude(points, w) {
  const s = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  return new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false })
    .rotateY(-Math.PI / 2)
    .translate(w / 2, 0, 0);
}
function buildDetails() {
  const stone = carved(),
    M4 = new T.Matrix4(),
    shapes = {
      // console galbée sous un balcon, y = 0 au ras de la dalle
      console: extrude(
        [
          [0, 0],
          [7, 0],
          [7, -1.4],
          [5.6, -2.6],
          [3.2, -3.4],
          [2.2, -5.4],
          [1.6, -8],
          [0, -9],
        ],
        2.2,
      ),
      sill: extrude(
        [
          [0, -1.5],
          [1.5, -1.3],
          [2, -0.6],
          [2, 0.1],
          [0, 0.4],
        ],
        19,
      ),
      // entablement au-dessus d'une fenêtre de l'étage noble
      hood: extrude(
        [
          [0, 0],
          [1, 0],
          [1.4, 1.4],
          [3, 2],
          [3, 2.8],
          [0, 3.8],
        ],
        21,
      ),
    };
  for (const [kind, list] of Object.entries(near)) {
    const mesh = new T.InstancedMesh(shapes[kind], stone, list.length);
    list.forEach(([x, z, y, a], i) => mesh.setMatrixAt(i, M4.makeRotationY(a).setPosition(x, y, z)));
    mesh.castShadow = kind !== 'sill';
    mesh.receiveShadow = true;
    scene.add(mesh);
    nearOnly(mesh, 1100);
  }
}

/* ---------- boutiques ---------- */
const NAMES = [
  'BOUCHERIE DU COIN',
  "L'HAIR DU TEMPS",
  'TABAC - PRESSE',
  'AU BON BEURRE',
  'FLEURS & CIE',
  'CAVE À VINS',
  'LIBRAIRIE',
  "CRÊP'ITUDE",
  'PRESSING ROYAL',
  "DIMINU'TIF",
  'QUINCAILLERIE',
  'CHEZ GÉRARD',
  'LA POISSONNERIE',
  'OPTIQUE 20/20',
  'BROCANTE',
  'CORDONNERIE',
];
// maisons de luxe des Champs-Élysées
const LUXURY = [
  'LOUIS BAGUETTON',
  'CRÊPES DIOR',
  'CAMEMBERT CARTIER',
  'BRIOCHE GUCCI',
  'FROMAGES HERMÈS',
  'LADURÉE-LURÉE',
];
const PLATES = [...NAMES, ...LUXURY];
const namesMat = faded(
  lit({
    transparent: true,
    depthWrite: false,
    map: ctex(512, 40 * PLATES.length, (g, w) => {
      g.fillStyle = '#e8d9a8';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      PLATES.forEach((n, i) => {
        g.font = i % 3 ? 'bold 27px Georgia, serif' : '30px Anton, Impact, sans-serif';
        g.fillText(n, w / 2, i * 40 + 21, w - 20);
      });
    }),
  }),
);
function nameplate(f, t, y, out, i) {
  const geo = new T.PlaneGeometry(50, 5.4),
    uv = geo.getAttribute('uv'),
    [x, z] = point(f, t, out);
  for (let k = 0; k < uv.count; k++) uv.setY(k, (PLATES.length - 1 - i + uv.getY(k)) / PLATES.length);
  geo.rotateY(Math.atan2(f.n[0], f.n[1])).translate(x, y, z);
  add(geo, namesMat, false);
}
/** Vitrines éclairées la nuit, pour leur lumière sur le trottoir (daynight.js) : pied, normale vers la rue. */
const shopLights = [];
function lightFront(f, t) {
  const [x, y] = point(f, t, 26);
  shopLights.push({ x, y, a: Math.atan2(f.u[1], f.u[0]) });
}
/** Devanture en bois peint, centrée en t : soubassement, pilastres, bandeau, vitrine et porte vitrée. */
function shopfront(f, t, color, seed, centered) {
  const m = paint(color),
    [L, R] = [t - 29, t + 29],
    door = centered ? t : t + 17; // milieu de la porte
  if (shopLit(seed)) lightFront(f, t);
  const glass = (a, b, y) => {
    block(f, a, b, y - 0.8, y, 0, 2, m, false);
    pane(f, a, b, y, 37, 0.7, 'vitrine', color, seed);
  };
  for (const [a, b] of [
    [L, L + 3.5],
    [door - 10, door - 8],
    [door + 8, door + 10],
    [R - 3.5, R],
  ])
    block(f, a, b, 0, 38, 0, 2.6, m, false);
  for (const [a, b] of [
    [L + 3.5, door - 10],
    [door + 10, R - 3.5],
  ]) {
    if (b - a < 1) continue;
    block(f, a, b, 0, 8, 0, 2.2, m, false); // soubassement et son panneau
    block(f, a + 1.5, b - 1.5, 1.8, 6.6, 0, 2.7, m, false);
    glass(a, b, 8.8);
  }
  pane(f, door - 8, door + 8, 1, 37, 0.7, 'vitrine', color, seed);
  block(f, door - 8, door + 8, 0, 6, 0, 1.6, m, false);
  block(f, door - 6.4, door - 5.8, 14, 20, 0, 2.4, paint('#b08a3c'), false);
  block(f, L, R, 37, 46, 0, 3, m);
  if (!centered)
    moulding(
      f,
      L - 1,
      R + 1,
      48,
      LEDGE.map(([d, h]) => [d ? d + 2.6 : 0, h]),
      m,
    );
}
const canvas = Object.fromEntries(AWNINGS.map((color) => [color, faded(lit({ color, side: T.DoubleSide }))]));
/** Store banne accroché à la hauteur y : toile tendue et lambrequin. Renvoie sa géométrie. */
function awning(f, t, width, y, m) {
  const flat = [
      [3, 0],
      [17, -7.5],
      [17, -11],
    ],
    pos = [],
    uv = [];
  for (let k = 0; k < 2; k++) {
    const p = [
      [t - width / 2, k],
      [t + width / 2, k],
      [t + width / 2, k + 1],
      [t - width / 2, k + 1],
    ].map(([s, i]) => {
      const [x, z] = point(f, s, flat[i][0]);
      return [x, y + flat[i][1], z, (s - t) / width + 0.5, 1 - i / 2];
    });
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i].slice(0, 3));
      uv.push(...p[i].slice(3));
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return add(g, m).geometry;
}
/** Porte cochère dans son encadrement de pierre, centrée en t. */
function carriageDoor(f, t, w, h, color, seed) {
  const stone = carved();
  pane(f, t - w / 2, t + w / 2, 0, h, 0.7, 'porte', color, seed);
  for (const s of [-1, 1]) {
    const e = t + (s * w) / 2;
    block(f, Math.min(e, e + s * 3.4), Math.max(e, e + s * 3.4), 0, h, 0, 1.8, stone, false);
  }
  block(f, t - w / 2 - 3.4, t + w / 2 + 3.4, h, h + 4, 0, 1.8, stone, false);
  block(f, t - 2.4, t + 2.4, h - 1.5, h + 5, 0, 2.8, stone, false); // clé
  moulding(f, t - w / 2 - 4.6, t + w / 2 + 4.6, h + 6.4, LEDGE, stone);
}

/* ---------- immeubles ---------- */
const shade = new T.MeshBasicMaterial({
  color: 0,
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
/** Occlusion au pied du mur : une bande sombre sur le trottoir, qui s'efface vers la rue. */
function footShade(f, y = 0.1) {
  const g = new T.BufferGeometry(),
    pos = [],
    col = [];
  for (const [t, d, a] of [
    [0, 0, 0.5],
    [f.len, 0, 0.5],
    [f.len, 5, 0.22],
    [0, 5, 0.22],
    [f.len, 22, 0],
    [0, 22, 0],
  ]) {
    const [x, z] = point(f, t, d);
    pos.push(x, y, z);
    col.push(0, 0, 0, a);
  }
  const up = f.u[0] * f.n[1] - f.u[1] * f.n[0] > 0;
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 4));
  const idx = [0, 3, 2, 0, 2, 1, 3, 5, 4, 3, 4, 2];
  g.setIndex(up ? idx : idx.reverse());
  const m = add(g, shade, false);
  m.receiveShadow = false;
}

const DORMER = '#ddd1b8';
function dormer(f, t, y, back, s) {
  const w = 5.6 * s,
    zinc = paint('#7d868e'),
    wall = carved(DORMER);
  block(f, t - w, t + w, y, y + 16 * s, -back - 9 * s, -back, wall);
  pane(
    f,
    t - w + 0.4,
    t + w - 0.4,
    y + 1,
    y + 15 * s,
    0.15 - back,
    'lucarne',
    DORMER,
    (t * 0.137 + y) % 1,
    0.95,
  );
  // fronton cintré, en zinc
  const arc = [];
  for (let k = 0; k <= 6; k++) {
    const a = Math.PI * (k / 6);
    arc.push(new T.Vector2(Math.cos(a) * (w + 1.2), Math.sin(a) * 4 * s));
  }
  const g = new T.ExtrudeGeometry(new T.Shape(arc), { depth: 10 * s, bevelEnabled: false }),
    [x, z] = point(f, t, 1 - back);
  g.translate(0, 0, -10 * s)
    .rotateY(Math.atan2(f.n[0], f.n[1]))
    .translate(x, y + 16 * s, z);
  add(g, zinc);
}

/** Murs d'un bâtiment isolé, tous côtés pareils sauf les murs aveugles `blind`. */
function buildWalls(r, h, style, tint, blind = '') {
  for (const [k, f] of Object.entries(sidesOf(r))) {
    const nb = Math.floor(f.len / BAY);
    add(
      wallQuad(f, 0, f.len, [0, 14, h / 2, h], 0, {
        style: WALL[blind.includes(k) ? 'cour' : style],
        seed: 0.03 + 0.94 * mulberry(Math.round(r.x0 + r.y0))(),
        tint,
        a0: (nb * BAY - f.len) / 2,
        bays: nb,
        high: h,
        ao: (y) => skyOpen(y, h * 0.6, 400),
      }),
      facadeMat,
    );
    footShade(f);
  }
}

/** Habille un pâté d'immeubles. parcels : world/buildings.js ; roofInset, slope : retraits du toit mansardé. */
function buildFacades(b, parcels, { roofInset, slope }) {
  const rnd = mulberry(b.bx * 31 + b.by * 7 + 3),
    // entrées du jeu, qui ont leur propre devanture ou leur porte
    doors = [
      ...SHOPS.filter((s) => s.b === b).map((s) => ({ x: s.dx, y: s.dy })),
      ...Object.values(HOME_SITES).flatMap((h) => (h.b === b ? [h.facade, h.garageFacade] : [])),
    ],
    I = b.in;
  for (const p of parcels) {
    const st = streetSides(p, I),
      sides = sidesOf(p),
      seed = 0.03 + 0.94 * mulberry(Math.round(p.x0 * 3 + p.y0 * 7))(),
      haus = p.style === 'haussmann';
    for (const [k, f] of Object.entries(sides)) {
      const long = p.axis === 'x' ? k === 'N' || k === 'S' : k === 'W' || k === 'E',
        nb = Math.floor(f.len / BAY),
        margin = (f.len - nb * BAY) / 2,
        street = st[k];
      const style = street ? p.style : !long ? 'pignon' : p.style === 'brique' ? 'brique' : 'cour',
        rows = [0, 14, GROUND];
      for (let y = GROUND + 2 * FLOOR; y < p.h; y += 2 * FLOOR) rows.push(y);
      // mur mitoyen : seul dépasse ce qui est plus haut que le voisin
      for (const [t0, t1, from] of street || long ? [[0, f.len, 0]] : exposed(f, p.h, parcels))
        add(
          wallQuad(f, t0, t1, [from, ...rows.filter((y) => y > from), p.h], 0, {
            style: WALL[style],
            seed: street && !long ? -seed : seed, // négative : fenêtres au rez-de-chaussée, sans boutique
            tint: street
              ? TINTS[p.style][p.tint]
              : style === 'pignon'
                ? PARTY_TINT
                : style === 'brique'
                  ? TINTS.brique[0]
                  : COURT_TINT,
            a0: t0 - margin,
            bays: nb,
            high: p.h,
            ao: (y) => skyOpen(y, 270, street ? 240 : 170),
          }),
          facadeMat,
        );
      if (street || long) footShade(f);
      if (street)
        streetFront(p, f, { nb, t0: margin + BAY / 2, haus, long, seed, rnd, doors, roofInset, slope });
    }
  }
}
function streetFront(p, f, { nb, t0, haus, long, seed, rnd, doors, roofInset, slope }) {
  const stone = carved(haus ? TRIM : '#cfc7b6');
  if (p.roof !== 'flat') moulding(f, -0.6, f.len + 0.6, p.h, haus ? CORNICE : LEDGE, stone);
  else moulding(f, 0, f.len, p.h + 5, LEDGE, stone);
  if (haus) {
    moulding(f, 0, f.len, GROUND, LEDGE, stone);
    moulding(f, 0, f.len, 0, BASE, stone);
    // balcons filants au 2e et au dernier étage, balconnets ailleurs
    const running = [GROUND + FLOOR, p.h - FLOOR];
    for (const y of running) {
      moulding(f, 0, f.len, y + 5, BALCONY, stone);
      railing(f, 0.4, f.len - 0.4, y + 5, 8.4);
      for (let t = t0 - BAY / 2; t <= f.len - 2; t += BAY / 2) spot('console', f, Math.max(2, t), y + 3.2);
    }
    for (let j = 0; j < p.floors - 1; j++) {
      const y = GROUND + j * FLOOR;
      for (let k = 0; k < nb; k++) {
        const t = t0 + k * BAY;
        if (!running.includes(y)) {
          railing(f, t - 8.6, t + 8.6, y + 5.6, 1.7);
          spot('sill', f, t, y + 5.5);
        }
        if (y === GROUND + FLOOR || j === 0) spot('hood', f, t, y + 34);
      }
    }
  } else
    for (let j = 0; j < p.floors - 1; j++)
      for (let k = 0; k < nb; k++) spot('sill', f, t0 + k * BAY, GROUND + j * FLOOR + 9);

  // lucarnes sur le pan côté rue (toits en zinc), alignées sur les travées
  if (long && (p.roof === 'mansard' || p.roof === 'low')) {
    const big = p.roof === 'mansard';
    for (let k = 0; k < nb; k++)
      if (big || k % 2 === 0)
        dormer(f, t0 + k * BAY, p.h + 1, big ? roofInset - 1 + slope * 0.1 : 5, big ? 1 : 0.75);
  }
  // enseignes de luxe sur les Champs-Élysées, de l'Étoile à la Concorde
  const chic =
    f.n[0] === 0 &&
    Math.abs(f.a[1] - ETOILE_C.y) < AV_HALF + SIDEWALK + 5 &&
    f.a[0] > ETOILE_C.x &&
    f.a[0] < RC(AVENUE.i1);
  // rez-de-chaussée : devantures et portes cochères, sauf devant les boutiques du jeu, qui ont la leur
  if (!long) return;
  for (let t = t0 + BAY / 2; t < f.len - 30; t += 2 * BAY) {
    const [px, pz] = point(f, t, 0);
    if (doors.some((d) => Math.hypot(d.x - px, d.y - pz) < 75)) continue;
    const front = FRONTS[Math.floor(rnd() * FRONTS.length)];
    if (rnd() < (haus ? 0.3 : 0.15)) {
      carriageDoor(f, t, 26, 44, front, seed);
      continue;
    }
    shopfront(f, t, front, (seed + t * 0.37) % 1);
    nameplate(
      f,
      t,
      41.6,
      3.2,
      chic ? NAMES.length + Math.floor(rnd() * LUXURY.length) : Math.floor(rnd() * NAMES.length),
    );
    if (rnd() < 0.45) awning(f, t, 56, 47, canvas[AWNINGS[Math.floor(rnd() * AWNINGS.length)]]);
  }
}

export {
  awning,
  block,
  buildDetails,
  buildFacades,
  buildWalls,
  carriageDoor,
  lightFront,
  pane,
  shopLights,
  shopfront,
  sidesOf,
};
