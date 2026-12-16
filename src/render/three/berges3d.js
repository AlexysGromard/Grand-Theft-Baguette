// Quais bas de la Seine : promenade pavée, murs, rampes et escaliers, guinguettes, plages, péniches amarrées.
// Tout est statique : construit avant la fusion de la ville (city3d.js). Une seule texture (nuancier, enseignes
// et fresques) sert à tout le mobilier : il ne coûte qu'un appel de dessin, quel que soit le nombre d'objets.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, TAU, mulberry } from '../../core/utils.js';
import { BEACHES, GUINGUETTES, KIOSK, PETANQUE, SPOTS, TERRACE, cabinOf } from '../../world/berges.js';
import { ORIGIN, WORLD } from '../../world/layout.js';
import {
  ACCESSES,
  ACCESS_W,
  BARGES,
  GANGWAY,
  LOW_Y,
  LQ,
  OPENING,
  RAIL,
  RAIL_H,
  WATER_Y,
  accessY,
  fromWall,
} from '../../world/quais.js';
import { BRIDGES, RIVER } from '../../world/seine.js';
import { ctex, scene } from './engine.js';
import { lampGlass } from './props3d.js';

/* ---------- nuancier, enseignes et fresques ---------- */
const SIZE = 1024,
  CELL = 32;
const COLORS = {
  pierre: '#cfc6b3',
  pierreOmbre: '#a59c88',
  granit: '#8d8a84',
  bois: '#a9794a',
  boisClair: '#cda26d',
  boisFonce: '#6b4a2a',
  fonte: '#1c2621',
  vert: '#1f4a33',
  feuille: '#4d7a3a',
  feuille2: '#6a9a46',
  lierre: '#3c6431',
  sable: '#e6d19c',
  stabilise: '#cfae78',
  blanc: '#f4f1e8',
  rouge: '#c0392b',
  jaune: '#f0b429',
  bleu: '#2f6f9f',
  turquoise: '#35a79c',
  rose: '#e58fa4',
  orange: '#e07b39',
  noir: '#22201f',
  metal: '#b9bec2',
  vitre: '#9cc4d6',
  terre: '#5b3d28',
  bordeaux: '#7d2a26',
  marine: '#22384a',
};
const KEYS = Object.keys(COLORS);
// grandes cases : [x, y, largeur, hauteur] en pixels
const AREAS = {};
const SIGN_W = 512,
  SIGN_H = 52;
const SIGNS = [
  ...GUINGUETTES.map((g) => [
    g.name.replace(/^.*«\s*|\s*»$/g, ''),
    g.barge ? '#22384a' : '#7a2320',
    '#f7e3a8',
  ]),
  ['PANAME PLAGES', '#2f6f9f', '#ffffff'],
  ['↓  BERGES DE SEINE  ↓', '#17406b', '#ffffff'],
];
SIGNS.forEach(([t], i) => (AREAS[t] = [0, 64 + i * SIGN_H, SIGN_W, SIGN_H]));
const MURALS = ['plouf', 'baguette', 'pigeon', 'vagues', 'sourire', 'metro'];
MURALS.forEach((m, i) => (AREAS[m] = [512 + (i % 2) * 256, 64 + (i >> 1) * 128, 256, 128]));
const STRIPES = [
  ['rouge', 'blanc'],
  ['bleu', 'blanc'],
  ['jaune', 'blanc'],
  ['turquoise', 'blanc'],
];
STRIPES.forEach(([c], i) => (AREAS['raye-' + c] = [512 + i * 128, 448, 128, 64]));

function drawMural(g, name, w, h) {
  const txt = (s, x, y, size, col) => {
    g.font = `${size}px Anton, Impact, sans-serif`;
    g.fillStyle = col;
    g.fillText(s, x, y, w - 20);
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const bg = {
    plouf: '#2f6f9f',
    baguette: '#f0b429',
    pigeon: '#e58fa4',
    vagues: '#f4f1e8',
    sourire: '#35a79c',
  };
  g.fillStyle = bg[name] || '#22201f';
  g.fillRect(0, 0, w, h);
  if (name === 'plouf') {
    txt('PLOUF !', w / 2, h / 2, 74, '#fff');
    g.fillStyle = '#9cd3ee';
    for (let i = 0; i < 9; i++) g.fillRect(8 + i * 28, h - 16 - (i % 2) * 8, 20, 7);
  } else if (name === 'baguette') {
    g.save();
    g.translate(w / 2, h / 2 - 14);
    g.rotate(-0.2);
    g.fillStyle = '#8a4f1d';
    g.beginPath();
    g.ellipse(0, 0, 104, 20, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#f6d49b';
    g.lineWidth = 6;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(i * 26 - 8, -11);
      g.lineTo(i * 26 + 8, 11);
      g.stroke();
    }
    g.restore();
    txt('LIBERTÉ, ÉGALITÉ, BAGUETTE', w / 2, h - 20, 22, '#5b2d0c');
  } else if (name === 'pigeon') {
    // pigeon façon jeu d'arcade, en gros carreaux
    const P = [
      '..XXX.....',
      '.XXoXX....',
      'YXXXXX....',
      '..XXXXXXX.',
      '..XXXXXXXX',
      '...XXXXX..',
      '....Y.Y...',
    ];
    P.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === '.') return;
        g.fillStyle = c === 'X' ? '#3b4250' : c === 'o' ? '#fff' : '#e07b39';
        g.fillRect(w / 2 - 75 + x * 15, 11 + y * 15, 14, 14);
      }),
    );
  } else if (name === 'vagues') {
    ['#2f6f9f', '#35a79c', '#22384a'].forEach((c, k) => {
      g.strokeStyle = c;
      g.lineWidth = 12;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, 34 + k * 30 + Math.sin(x / 20 + k) * 11);
      g.stroke();
    });
  } else if (name === 'sourire') {
    txt('SOURIEZ,', w / 2, 38, 44, '#fff');
    txt("C'EST MARÉE BASSE", w / 2, 90, 34, '#f7e3a8');
  } else {
    txt('MÉTRO', w / 2, 26, 32, '#e07b39');
    txt('BOULOT', w / 2, 64, 32, '#f0b429');
    txt('PÉNICHE', w / 2, 102, 32, '#35a79c');
  }
}
const atlas = ctex(SIZE, SIZE / 2, (g) => {
  KEYS.forEach((k, i) => {
    g.fillStyle = COLORS[k];
    g.fillRect((i % 32) * CELL, Math.floor(i / 32) * CELL, CELL, CELL);
  });
  const area = (k, draw) => {
    const [x, y, w, h] = AREAS[k];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  for (const [t, bg, fg] of SIGNS)
    area(t, (w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = fg;
      g.lineWidth = 4;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = fg;
      g.font = '34px Anton, Impact, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, w / 2, h / 2 + 2, w - 30);
    });
  for (const m of MURALS) area(m, (w, h) => drawMural(g, m, w, h));
  for (const [a, b] of STRIPES)
    area('raye-' + a, (w, h) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = COLORS[i % 2 ? b : a];
        g.fillRect((i * w) / 8, 0, w / 8, h);
      }
    });
});
// les cases se toucheraient dans les versions réduites de la texture
atlas.generateMipmaps = false;
atlas.minFilter = T.LinearFilter;
const decor = new T.MeshLambertMaterial({ map: atlas });

/** Recadre les UV d'une forme : sur une couleur du nuancier, ou sur une case entière (enseigne, rayures). */
function paint(geo, name) {
  const uv = geo.attributes.uv,
    i = KEYS.indexOf(name);
  if (i >= 0) {
    const u = ((i % 32) + 0.5) * CELL,
      v = (Math.floor(i / 32) + 0.5) * CELL;
    for (let n = 0; n < uv.count; n++) uv.setXY(n, u / SIZE, 1 - v / (SIZE / 2));
    return geo;
  }
  const [x, y, w, h] = AREAS[name];
  for (let n = 0; n < uv.count; n++)
    uv.setXY(n, (x + 1 + uv.getX(n) * (w - 2)) / SIZE, 1 - (y + 1 + (1 - uv.getY(n)) * (h - 2)) / (SIZE / 2));
  return geo;
}

const G = {
  box: new T.BoxGeometry(1, 1, 1),
  cyl: new T.CylinderGeometry(1, 1, 1, 8),
  cone: new T.ConeGeometry(1, 1, 10),
  ball: new T.SphereGeometry(1, 8, 6),
  bush: new T.IcosahedronGeometry(1, 1),
  plane: new T.PlaneGeometry(1, 1),
};
for (const k in G) if (G[k].index) G[k] = G[k].toNonIndexed();

const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _p = new T.Vector3(),
  _s = new T.Vector3();
/**
 * Un objet des berges, en coordonnées du monde : add(forme, couleur, x, altitude, y, sx, sy, sz, ry, rz, rx).
 * Ses morceaux sont fondus en une seule géométrie par matériau.
 */
class Piece {
  constructor(x, y, ry = 0, base = LOW_Y) {
    this.at = new T.Matrix4().makeRotationY(ry).setPosition(x, base, y);
    this.parts = [];
    this.lights = [];
  }
  add(shape, color, x, h, z, sx, sy, sz, ry = 0, rz = 0, rx = 0) {
    const lit = color === 'lumiere',
      geo = (typeof shape === 'string' ? G[shape] : shape).clone();
    if (!lit) paint(geo, color);
    _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    geo.applyMatrix4(_m.compose(_p.set(x, h, z), _q, _s.set(sx, sy, sz)));
    (lit ? this.lights : this.parts).push(geo);
    return this;
  }
  done() {
    for (const [list, m] of [
      [this.parts, decor],
      [this.lights, lampGlass],
    ]) {
      if (!list.length) continue;
      const me = new T.Mesh(mergeGeometries(list), m);
      me.applyMatrix4(this.at);
      me.castShadow = m === decor;
      me.receiveShadow = m === decor;
      scene.add(me);
    }
  }
}
/** Un câble de guirlande entre deux points, avec ses ampoules. */
function garland(p, a, b, sag = 5) {
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 13)),
    at = (t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ];
  for (let i = 0; i < n; i++) {
    const [x0, y0, z0] = at(i / n),
      [x1, y1, z1] = at((i + 1) / n),
      flat = Math.hypot(x1 - x0, z1 - z0);
    p.add(
      'box',
      'noir',
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      Math.hypot(flat, y1 - y0),
      0.35,
      0.35,
      -Math.atan2(z1 - z0, x1 - x0),
      Math.atan2(y1 - y0, flat),
    );
    if (i) p.add('box', 'lumiere', x0, y0 - 1.2, z0, 1.5, 2, 1.5);
  }
}

/* ---------- maçonnerie ---------- */
const texPave = ctex(
  256,
  256,
  (g, w, h) => {
    // coupe du quai : v = 0 contre le mur, 1 au bord de l'eau
    const rnd = mulberry(1871),
      px = h / LQ;
    const stones = (d0, d1, sw, sh, base, gap) => {
      g.fillStyle = gap;
      g.fillRect(0, d0 * px, w, (d1 - d0) * px);
      let row = 0;
      for (let y = d0 * px; y < d1 * px - 1; y += sh, row++)
        for (let x = row % 2 ? -sw / 2 : 0; x < w; x += sw) {
          const l = base[1] + (rnd() - 0.5) * 7;
          g.fillStyle = `hsl(${base[0]}, ${base[2]}%, ${l}%)`;
          g.fillRect(x + 1, y + 1, sw - 2, Math.min(sh, d1 * px - y) - 2);
        }
    };
    stones(0, 45, 16, 10, [38, 62, 13], '#857c69'); // pavés
    stones(45, 49, 64, 11, [36, 50, 8], '#6f695c'); // caniveau
    stones(49, 88, 64, 26, [40, 73, 17], '#a89e88'); // dalles de la promenade
    stones(88, LQ, 128, 22, [40, 81, 12], '#8d8371'); // bordure de l'eau
  },
  true,
);
const texWall = ctex(
  256,
  128,
  (g, w, h) => {
    const rnd = mulberry(1853);
    g.fillStyle = '#9b917c';
    g.fillRect(0, 0, w, h);
    for (let y = 0, row = 0; y < h; y += 32, row++)
      for (let x = row % 2 ? -32 : 0; x < w; x += 64) {
        g.fillStyle = `hsl(39, 19%, ${68 + (rnd() - 0.5) * 8}%)`;
        g.fillRect(x + 1.5, y + 1.5, 61, 29);
      }
    // traces d'humidité en pied de mur
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.55, 'rgba(70,80,50,0)');
    grad.addColorStop(1, 'rgba(60,72,45,.42)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  },
  true,
);

function addMesh(geo, m, shadow = true) {
  const me = new T.Mesh(geo, m);
  me.receiveShadow = true;
  me.castShadow = shadow;
  scene.add(me);
}
/** Rectangle horizontal, avec la texture du quai recalée sur la distance au mur. */
function floorPlate(bank, x0, x1) {
  const geo = new T.PlaneGeometry(x1 - x0, LQ).rotateX(-PI / 2),
    p = geo.attributes.position,
    uv = geo.attributes.uv;
  geo.translate((x0 + x1) / 2, LOW_Y + 0.3, fromWall(bank, LQ / 2));
  for (let i = 0; i < p.count; i++) {
    const d = bank === 'N' ? p.getZ(i) - RIVER.y0 : RIVER.y1 - p.getZ(i);
    uv.setXY(i, p.getX(i) / LQ, 1 - d / LQ);
  }
  return geo;
}
const wallMat = new T.MeshLambertMaterial({ map: texWall });
function masonry() {
  const pave = new T.MeshLambertMaterial({ map: texPave });
  // dalles et murs en tronçons : la fusion les range par tuiles, et seules celles à l'écran sont dessinées
  const N = 12;
  for (let i = 0; i < N; i++) {
    const x0 = (WORLD * i) / N,
      x1 = (WORLD * (i + 1)) / N;
    for (const bank of 'NS') {
      addMesh(floorPlate(bank, x0, x1), pave, false);
      const geo = new T.PlaneGeometry(x1 - x0, -LOW_Y),
        uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) * (x1 - x0)) / (-2 * LOW_Y));
      if (bank === 'S') geo.rotateY(PI);
      geo.translate((x0 + x1) / 2, LOW_Y / 2, fromWall(bank, 3.1));
      addMesh(geo, wallMat, false);
    }
  }
}

/** Prisme entre deux abscisses, dont le dessus suit une pente (ya puis yb) et le dessous une autre. */
function prism(x0, x1, z0, z1, ya, yb, ba, bb) {
  const geo = new T.BoxGeometry(x1 - x0, 1, z1 - z0).toNonIndexed(),
    p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const left = p.getX(i) < 0,
      up = p.getY(i) > 0;
    p.setXYZ(i, left ? x0 : x1, up ? (left ? ya : yb) : left ? ba : bb, p.getZ(i) < 0 ? z0 : z1);
  }
  geo.computeVertexNormals();
  return geo;
}
/** Pierres du mur à la même échelle que sur le mur du quai, en coordonnées du monde. */
function stoneUV(geo) {
  const p = geo.attributes.position,
    nor = geo.attributes.normal,
    uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++)
    uv.setXY(i, (Math.abs(nor.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / (-2 * LOW_Y), p.getY(i) / -LOW_Y);
  return geo;
}
function buildAccess(r) {
  const p = new Piece(0, 0, 0, 0),
    X = (d) => r.top + r.dir * d,
    /** Prisme entre les distances da et db au sommet, et les distances wa et wb au mur. */
    slab = (color, da, db, wa, wb, ya, yb, ba, bb) => {
      const [x0, x1, y0, y1, b0, b1] =
        r.dir > 0 ? [X(da), X(db), ya, yb, ba, bb] : [X(db), X(da), yb, ya, bb, ba];
      const z = [fromWall(r.bank, wa), fromWall(r.bank, wb)].sort((a, b) => a - b),
        geo = prism(x0, x1, z[0], z[1], y0, y1, b0, b1);
      if (color === 'mur') addMesh(stoneUV(geo), wallMat);
      else p.parts.push(paint(geo, color));
    };
  const floor = LOW_Y - 1,
    W = ACCESS_W;
  slab('pierre', 0, OPENING, 0, W, 0.2, 0.2, floor, floor); // palier au niveau de la rue
  if (r.kind === 'ramp') {
    slab('pierreOmbre', OPENING, r.len, 0, W, 0.2, LOW_Y + 0.2, floor, floor);
    // rainures antidérapantes
    for (let d = OPENING + 14; d < r.len - 4; d += 14)
      slab('granit', d, d + 1.6, 1, W, accessY(r, d) + 0.6, accessY(r, d + 1.6) + 0.6, floor, floor);
  } else {
    const n = 12,
      run = (r.len - OPENING) / n;
    for (let i = 0; i < n; i++) {
      const h = (LOW_Y * (i + 0.5)) / n + 0.2,
        d = OPENING + i * run;
      slab(i % 2 ? 'pierreOmbre' : 'pierre', d, d + run, 0, W, h, h, floor, floor);
    }
  }
  // parapet côté promenade, et retour derrière le palier
  const edge = [W, W + RAIL];
  slab('mur', -RAIL, OPENING, ...edge, RAIL_H, RAIL_H, floor, floor);
  slab('mur', OPENING, r.len, ...edge, RAIL_H, LOW_Y + RAIL_H, floor, floor);
  slab('blanc', -RAIL - 1, OPENING, W - 1, W + RAIL + 1, RAIL_H + 2, RAIL_H + 2, RAIL_H, RAIL_H);
  slab('blanc', OPENING, r.len, W - 1, W + RAIL + 1, RAIL_H + 2, LOW_Y + RAIL_H + 2, RAIL_H, LOW_Y + RAIL_H);
  slab('mur', -RAIL, 0, 0, W, RAIL_H, RAIL_H, floor, floor);
  // piliers et panneau, côté rue, pour repérer la descente de loin
  const out = r.bank === 'N' ? -1 : 1,
    z = fromWall(r.bank, -3);
  for (const d of [-5, OPENING + 5]) {
    p.add('box', 'pierre', X(d), 12, z, 9, 24, 9);
    p.add('box', 'blanc', X(d), 25, z, 11, 2.4, 11);
    p.add('box', 'fonte', X(d), 37, z, 1.6, 24, 1.6);
    p.add('box', 'lumiere', X(d), 52, z, 4, 5, 4);
    p.add('box', 'fonte', X(d), 55.2, z, 5.4, 1.4, 5.4);
  }
  const sign = '↓  BERGES DE SEINE  ↓';
  p.add('box', 'fonte', X(OPENING / 2), 46, z, OPENING + 10, 8.4, 1);
  for (const s of [1, -1])
    p.add('plane', sign, X(OPENING / 2), 46, z + out * s * 0.7, OPENING + 8, 7, 1, out * s > 0 ? 0 : PI);
  p.done();
}

/* ---------- mobilier ---------- */
// repère de chaque modèle : x le long du quai, +z vers l'eau (retourné sur la rive sud)
const turn = (bank) => (bank === 'N' ? 0 : PI);
function chair(p, x, z, ry, color) {
  const c = Math.cos(ry),
    s = Math.sin(ry);
  p.add('box', color, x, 6.5, z, 5, 1, 5, ry);
  p.add('box', color, x - c * 2.4, 10, z + s * 2.4, 0.9, 7, 5, ry);
  p.add('box', 'fonte', x, 3, z, 3.6, 6, 3.6, ry);
}
function table(p, x, z, glasses = true) {
  p.add('cyl', 'blanc', x, 10.6, z, 5.2, 0.8, 5.2);
  p.add('cyl', 'fonte', x, 5.2, z, 0.7, 10.4, 0.7);
  p.add('cyl', 'fonte', x, 0.5, z, 3, 1, 3);
  if (!glasses) return;
  p.add('cyl', 'rouge', x - 1.6, 12.2, z + 1, 0.7, 2.4, 0.7);
  p.add('cyl', 'jaune', x + 1.8, 12, z - 1.2, 0.7, 2, 0.7);
}
const BUILD = {
  banc(p) {
    for (const z of [-1.8, 0.4, 2.6]) p.add('box', 'bois', 0, 6.5, z, 28, 1, 1.8);
    p.add('box', 'bois', 0, 10.5, -3.6, 28, 4.5, 1);
    for (const x of [-11, 11]) p.add('box', 'fonte', x, 3, 0, 1.4, 6, 7);
  },
  jardiniere(p, s, rnd) {
    p.add('box', 'boisFonce', 0, 4, 0, 28, 8, 10);
    p.add('box', 'terre', 0, 8.1, 0, 26, 0.6, 8);
    for (let i = 0; i < 5; i++)
      p.add(
        'bush',
        i % 2 ? 'feuille' : 'feuille2',
        -10 + i * 5,
        10.5 + rnd() * 2,
        (rnd() - 0.5) * 3,
        4,
        4,
        4,
      );
    for (let i = 0; i < 7; i++)
      p.add(
        'ball',
        ['rose', 'jaune', 'blanc', 'rouge'][i % 4],
        -11 + i * 3.6,
        14 + rnd() * 2,
        rnd() * 5,
        1,
        1,
        1,
      );
  },
  velos(p, s, rnd) {
    p.add('box', 'metal', 0, 1, -6, 30, 1, 1);
    for (let i = 0; i < 4; i++) {
      const x = -11 + i * 7.4,
        c = ['turquoise', 'rouge', 'turquoise', 'jaune'][Math.floor(rnd() * 4)];
      for (const z of [-4, 4]) p.add('cyl', 'noir', x, 3.6, z, 3.6, 0.7, 3.6, 0, PI / 2);
      p.add('box', c, x, 6, 0, 0.9, 1.2, 8);
      p.add('box', c, x, 7.5, -2.4, 0.9, 4, 1);
      p.add('box', 'noir', x, 9.8, -2.6, 1.8, 0.9, 3.4);
      p.add('box', c, x, 8, 3.6, 0.9, 5, 0.9);
      p.add('box', 'noir', x, 10.6, 3.4, 5.4, 0.8, 0.8);
    }
  },
  lanterne(p) {
    p.add('box', 'fonte', 0, 42, 1, 2.4, 6, 1.6);
    p.add('box', 'fonte', 0, 44, 5, 0.9, 0.9, 9);
    p.add('box', 'lumiere', 0, 39, 8.5, 4, 5.4, 4);
    p.add('cone', 'fonte', 0, 43.4, 8.5, 3.8, 3, 3.8);
  },
  bitte(p) {
    p.add('cyl', 'fonte', 0, 2.5, 0, 2, 5, 2);
    p.add('cyl', 'fonte', 0, 5.4, 0, 3, 1.4, 3);
  },
  parasol(p, s) {
    const c = ['raye-bleu', 'raye-jaune', 'raye-rouge', 'raye-turquoise'][s.k % 4];
    p.add('cyl', 'blanc', 0, 14, 0, 0.6, 28, 0.6);
    p.add('cone', c, 0, 28, 0, 17, 8, 17);
    p.add('ball', 'blanc', 0, 32.4, 0, 1, 1, 1);
  },
  palmier(p) {
    p.add('cyl', 'orange', 0, 4.5, 0, 6, 9, 6);
    p.add('cyl', 'terre', 0, 9.1, 0, 5.4, 0.4, 5.4);
    for (let i = 0; i < 5; i++)
      p.add('cyl', i % 2 ? 'bois' : 'boisFonce', i * 0.5, 12 + i * 7, 0, 1.7, 7, 1.7);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      p.add(
        'box',
        i % 2 ? 'feuille' : 'feuille2',
        2 + Math.cos(a) * 9,
        44,
        -Math.sin(a) * 9,
        19,
        0.8,
        4,
        a,
        -0.35,
      );
    }
  },
  transat(p, s) {
    const c = 'raye-' + ['bleu', 'rouge', 'jaune', 'turquoise'][s.k % 4];
    p.add('box', c, 0, 4.6, 2, 7, 0.7, 10, 0, 0, 0.12);
    p.add('box', c, 0, 8.4, -5.6, 7, 0.7, 10, 0, 0, 0.85);
    for (const x of [-3.8, 3.8]) {
      p.add('box', 'boisClair', x, 4, -1, 0.8, 0.8, 16);
      p.add('box', 'boisClair', x, 2, 5.5, 0.8, 4, 0.8);
      p.add('box', 'boisClair', x, 2, -6.5, 0.8, 4, 0.8);
    }
  },
};

function buildGuinguette(g) {
  const p = new Piece(g.x, fromWall(g.bank, 0), turn(g.bank)),
    { half: H, d0, d1, h } = KIOSK,
    m = (d0 + d1) / 2,
    D = d1 - d0,
    name = g.name.replace(/^.*«\s*|\s*»$/g, '');
  // baraque en planches, ouverte sur le comptoir
  p.add('box', 'vert', 0, h / 2, m - D * 0.3, H * 2, h, D * 0.4);
  for (const s of [-1, 1]) p.add('box', 'vert', s * (H - 1.5), h / 2, m, 3, h, D);
  p.add('box', 'boisClair', 0, 7, d1 - 2, H * 2 - 6, 14, 3);
  p.add('box', 'boisFonce', 0, 14.6, d1 - 1, H * 2 - 4, 1.2, 8);
  p.add('box', 'noir', 0, 25, m - D * 0.09, H * 2 - 6, 18, 0.6);
  for (let i = 0; i < 9; i++)
    p.add('cyl', ['vert', 'jaune', 'rouge', 'blanc'][i % 4], -24 + i * 6, 25, m - 1, 1, 6, 1); // bouteilles
  p.add('box', 'bois', 0, 21.5, m - 1, H * 2 - 10, 0.8, 3);
  p.add('box', 'lumiere', 0, 34, m + 2, H, 1, 2);
  p.add('box', 'boisFonce', 0, h + 1, m + 1, H * 2 + 4, 2, D + 4);
  p.add('box', 'raye-rouge', 0, h - 3, d1 + 7, H * 2 + 2, 1, 17, 0, 0, 0.35);
  p.add('box', 'boisFonce', 0, h + 8, d1 - 4, H * 1.8 + 3, 13, 1.4);
  p.add('plane', name, 0, h + 8, d1 - 3.1, H * 1.8, 10.5, 1);
  // ardoise du jour
  p.add('box', 'boisClair', H + 9, 7, d1 + 4, 9, 14, 1, -0.3, 0, -0.15);
  p.add('box', 'noir', H + 9, 7.4, d1 + 4.7, 7.4, 11.5, 0.4, -0.3, 0, -0.15);
  // tables, et les habitués assis à x = +-62 (voir FOLK)
  for (const s of [-1, 1]) {
    chair(p, s * 62, 22, s > 0 ? 0 : PI, 'rouge');
    table(p, s * 74, 22);
    chair(p, s * 86, 22, s > 0 ? PI : 0, 'rouge');
    chair(p, s * 93, 38, PI / 2, 'jaune');
    table(p, s * 104, 38, false);
    chair(p, s * 104, 27, -PI / 2, 'jaune');
    // tonneau
    p.add('cyl', 'bois', s * (H + 12), 5.5, 8, 5, 11, 5);
    for (const y of [2.5, 8.5]) p.add('cyl', 'fonte', s * (H + 12), y, 8, 5.2, 0.9, 5.2);
  }
  // guirlandes entre quatre mâts et le toit
  const T0 = TERRACE - 4,
    top = 46;
  for (const s of [-1, 1]) {
    for (const z of [5, 42]) p.add('cyl', 'boisFonce', s * T0, top / 2, z, 0.9, top, 0.9);
    garland(p, [s * T0, top, 5], [s * H, h + 3, 10]);
    garland(p, [s * T0, top, 42], [s * H, h + 3, d1 + 2]);
    garland(p, [s * T0, top, 5], [s * T0, top, 42], 3);
  }
  garland(p, [-T0, top, 42], [T0, top, 42], 9);
  p.done();
}

function buildBeach(b) {
  const p = new Piece((b.x0 + b.x1) / 2, fromWall(b.bank, 0), turn(b.bank)),
    L = b.x1 - b.x0;
  p.add('box', 'sable', 0, 0.4, 23, L, 0.9, 40);
  p.add('box', 'bois', 0, 0.7, 43.6, L + 2, 1.6, 1.6);
  for (const s of [-1, 1]) p.add('box', 'bois', (s * L) / 2, 0.7, 23, 1.6, 1.6, 42);
  p.add('box', 'boisFonce', 0, 47, 4, 106, 14, 1);
  p.add('plane', 'PANAME PLAGES', 0, 47, 4.8, 103, 12.5, 1);
  // fanions au-dessus du sable
  for (let x = -L / 2 + 6, k = 0; x < L / 2; x += 9, k++)
    p.add('cone', ['rouge', 'blanc', 'bleu', 'jaune'][k % 4], x, 35, 4, 2, 5, 0.4, 0, PI);
  // château de sable, seau, ballon
  for (const [x, z, h] of [
    [0, 36, 7],
    [-5, 33, 5],
    [5, 33, 5],
  ]) {
    p.add('cyl', 'sable', x, h / 2, z, 2.6, h, 2.6);
    p.add('cone', 'stabilise', x, h + 1.4, z, 2.9, 3, 2.9);
  }
  p.add('cyl', 'rouge', 13, 2.4, 35, 1.8, 3.4, 1.8);
  p.add('ball', 'rose', -22, 3.8, 37, 3, 3, 3);
  p.done();
}
function buildPetanque(b) {
  const p = new Piece((b.x0 + b.x1) / 2, fromWall(b.bank, 0), turn(b.bank)),
    L = b.x1 - b.x0;
  p.add('box', 'stabilise', 0, 0.3, 23, L, 0.7, 38);
  for (const z of [4, 42]) p.add('box', 'boisFonce', 0, 1, z, L, 2.2, 1.6);
  for (const s of [-1, 1]) p.add('box', 'boisFonce', (s * L) / 2, 1, 23, 1.6, 2.2, 38);
  p.add('ball', 'jaune', 8, 1.2, 24, 0.7, 0.7, 0.7);
  for (const [x, z] of [
    [4, 21],
    [11, 27],
    [14, 21],
    [-4, 27],
    [1, 31],
  ])
    p.add('ball', 'metal', x, 1.8, z, 1.3, 1.3, 1.3);
  p.done();
}

function buildBarge(b) {
  const L = b.x1 - b.x0,
    W = b.y1 - b.y0,
    cx = (b.x0 + b.x1) / 2,
    p = new Piece(cx, (b.y0 + b.y1) / 2, 0),
    bar = b.kind === 'bar',
    k = BARGES.indexOf(b),
    hull = ['noir', 'marine', 'bordeaux', 'vert', 'marine', 'noir'][k],
    down = WATER_Y - 6 - LOW_Y, // la coque descend sous la ligne d'eau
    q = b.bank === 'N' ? -1 : 1; // côté du quai
  // coque : le pont est rectangulaire, l'étrave et la poupe s'arrondissent au-delà
  const outline = (m) => {
      const sh = new T.Shape(),
        hw = W / 2 + m,
        hl = L / 2 + m;
      sh.moveTo(-hl, -hw);
      sh.lineTo(hl, -hw);
      sh.quadraticCurveTo(hl + 26, -hw * 0.6, hl + 34, 0);
      sh.quadraticCurveTo(hl + 26, hw * 0.6, hl, hw);
      sh.lineTo(-hl, hw);
      sh.quadraticCurveTo(-hl - 18, 0, -hl, -hw);
      return sh;
    },
    layer = (color, m, top, h) =>
      p.add(
        new T.ExtrudeGeometry(outline(m), { depth: 1, bevelEnabled: false, curveSegments: 6 }).rotateX(
          -PI / 2,
        ),
        color,
        0,
        top - h,
        0,
        1,
        h,
        1,
      );
  layer(hull, 0, -0.6, -down);
  layer('boisClair', -1.5, 0.1, 1);
  layer('blanc', 0.5, -2, 2); // liston
  layer('rouge', 0.4, WATER_Y - LOW_Y + 2.5, 3); // ligne de flottaison
  // lisse et chandeliers, ouverts devant la passerelle
  const gx = b.gx - cx;
  for (const s of [-1, 1]) {
    const runs =
      s === q
        ? [
            [-L / 2, gx - GANGWAY],
            [gx + GANGWAY, L / 2],
          ]
        : [[-L / 2, L / 2]];
    for (const [a, e] of runs) {
      p.add('box', 'blanc', (a + e) / 2, 9.5, s * (W / 2 - 1), e - a, 0.8, 0.8);
      for (let x = a + 2; x <= e - 1; x += 17) p.add('box', 'blanc', x, 4.7, s * (W / 2 - 1), 0.8, 9.5, 0.8);
    }
  }
  // cabine
  const c = cabinOf(b),
    cw = c.x1 - c.x0,
    cd = c.y1 - c.y0,
    mx = (c.x0 + c.x1) / 2 - cx;
  p.add('box', bar ? 'bleu' : 'blanc', mx, 13, 0, cw, 26, cd);
  p.add('box', bar ? 'blanc' : hull, mx, 27.5, 0, cw + 5, 3, cd + 5);
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      p.add('box', 'boisFonce', mx - cw / 3 + (i * cw) / 3, 16, s * (cd / 2 + 0.3), 13, 11, 0.6);
      p.add('box', 'vitre', mx - cw / 3 + (i * cw) / 3, 16, s * (cd / 2 + 0.7), 11, 9, 0.6);
    }
  const wx = mx - cw / 2 - 0.4;
  if (bar) {
    p.add('box', 'noir', wx, 17, 0, 0.8, 13, cd - 8);
    p.add('box', 'boisFonce', wx - 2.5, 10.5, 0, 6, 1.2, cd - 6);
    p.add('box', 'raye-bleu', wx - 6, 25.5, 0, 13, 1, cd, 0, 0.3);
    const name = b.name;
    for (const s of [-1, 1]) {
      p.add('box', 'boisFonce', mx, 35, s * 3, 62, 11, 1);
      p.add('plane', name, mx, 35, s * 3.8, 60, 9.5, 1, s > 0 ? 0 : PI);
    }
    for (const x of [-L / 2 + 8, gx + 34])
      for (const z of [-1, 1]) p.add('cyl', 'blanc', x, 18, z * (W / 2 - 3), 0.7, 36, 0.7);
    const z0 = W / 2 - 3;
    garland(p, [-L / 2 + 8, 36, -z0], [gx + 34, 36, z0], 5);
    garland(p, [-L / 2 + 8, 36, z0], [gx + 34, 36, -z0], 5);
    for (const s of [-1, 1]) garland(p, [-L / 2 + 8, 36, s * z0], [gx + 34, 36, s * z0], 4);
    table(p, -L / 2 + 26, -q * 12);
    chair(p, -L / 2 + 15, -q * 12, 0, 'jaune');
    table(p, -L / 2 + 62, -q * 13);
    chair(p, -L / 2 + 73, -q * 13, PI, 'jaune');
  } else {
    p.add('box', 'boisFonce', wx, 10, 0, 0.8, 20, 10); // porte
    p.add('cyl', 'noir', mx + 14, 34, 6, 1.5, 11, 1.5); // tuyau du poêle
    p.add('cone', 'noir', mx + 14, 40.5, 6, 2.8, 2.4, 2.8);
    // jardinet, vélo posé et linge qui sèche
    for (const [x, z, f] of [
      [-L / 2 + 10, -q * 14, 'rose'],
      [-L / 2 + 20, -q * 14, 'jaune'],
      [-L / 2 + 30, -q * 14, 'rouge'],
    ]) {
      p.add('cyl', 'orange', x, 2.5, z, 3, 5, 3);
      p.add('bush', 'feuille', x, 8, z, 4, 4, 4);
      p.add('ball', f, x + 1, 12, z + 1, 1.5, 1.5, 1.5);
    }
    const xa = gx + 24,
      xb = mx - cw / 2 - 8;
    for (const x of [xa, xb]) p.add('cyl', 'boisFonce', x, 11, -q * 12, 0.7, 22, 0.7);
    p.add('box', 'noir', (xa + xb) / 2, 21, -q * 12, xb - xa, 0.4, 0.4);
    for (let x = xa + 6, i = 0; x < xb - 4; x += 9, i++)
      p.add('box', ['blanc', 'raye-bleu', 'rouge', 'blanc', 'turquoise'][i % 5], x, 17, -q * 12, 6.4, 8, 0.5);
    p.add('box', 'lumiere', wx - 1.5, 22, 8, 2.4, 3, 2.4);
  }
  // passerelle
  const za = q * (W / 2 - 1),
    zb = q * (W / 2 + 7);
  p.add('box', 'bois', gx, 0.2, (za + zb) / 2, GANGWAY * 2 - 8, 1, 12);
  for (const s of [-1, 1]) {
    p.add('box', 'metal', gx + s * (GANGWAY - 4), 9, (za + zb) / 2, 0.8, 0.8, 12);
    p.add('box', 'metal', gx + s * (GANGWAY - 4), 4.5, zb, 0.8, 9, 0.8);
  }
  // amarres
  for (const s of [-1, 1])
    p.add('box', 'boisClair', s * (L / 2 - 6), 1.5, q * (W / 2 + 4), 1, 1, 14, 0, 0, 0);
  p.done();
}

/** Ce qui habille les murs : lierre, anneaux d'amarrage et fresques, hors des rampes et des ponts. */
function dressWalls() {
  const rnd = mulberry(7502);
  for (const bank of 'NS') {
    const taken = [
        ...BRIDGES.map((b) => [b.x - b.half, b.x + b.half]),
        ...ACCESSES.filter((r) => r.bank === bank).map((r) => [r.x0 - 8, r.x1 + 8]),
        ...GUINGUETTES.filter((g) => g.bank === bank && !g.barge).map((g) => [
          g.x - KIOSK.half,
          g.x + KIOSK.half,
        ]),
        ...BEACHES.filter((b) => b.bank === bank).map((b) => [
          (b.x0 + b.x1) / 2 - 56,
          (b.x0 + b.x1) / 2 + 56,
        ]),
      ],
      free = (x, r) => taken.every(([a, b]) => x + r < a || x - r > b);
    let m = bank === 'N' ? 0 : 3;
    for (let x = ORIGIN - 60; x < WORLD - ORIGIN + 60; x += 95) {
      const p = new Piece(x, fromWall(bank, 0), turn(bank)),
        kind = Math.floor((x - ORIGIN + 60) / 95) % 4;
      if (kind === 0 && free(x, 40)) p.add('plane', MURALS[m++ % MURALS.length], 0, 26, 3.6, 70, 35, 1);
      else if (kind !== 0 && free(x, 34)) {
        // lierre qui tombe du parapet
        const n = 5 + Math.floor(rnd() * 6);
        for (let i = 0; i < n; i++) {
          const w = 7 + rnd() * 8,
            h = 14 + rnd() * 26;
          p.add('bush', rnd() < 0.5 ? 'lierre' : 'feuille', (rnd() - 0.5) * 50, 60 - h / 2, 3, w, h / 2, 2.2);
        }
      }
      if (p.parts.length) p.done();
    }
  }
}

/** Boîtes des bouquinistes, sur le parapet des quais hauts : une sur trois reste fermée. */
function buildBouquinistes(xs) {
  const rnd = mulberry(1891),
    COVERS = ['rouge', 'bleu', 'jaune', 'blanc', 'orange', 'turquoise', 'boisClair', 'rose'];
  xs.forEach((x, i) => {
    for (const bank of 'NS') {
      const p = new Piece(x, fromWall(bank, -8), bank === 'N' ? PI : 0, 0); // +z vers la rue
      p.add('box', 'vert', 0, 8, 0, 26, 16, 8);
      if ((i + (bank === 'N' ? 0 : 1)) % 3 === 0) {
        p.add('box', 'fonte', 0, 16.6, 0, 27, 1.2, 9);
        p.done();
        continue;
      }
      p.add('box', 'vert', 0, 22, -4.2, 27, 12, 1.2, 0, 0, -0.35); // couvercle relevé
      for (let k = 0; k < 11; k++) {
        const h = 3.5 + rnd() * 2.5;
        p.add('box', COVERS[Math.floor(rnd() * COVERS.length)], -11.4 + k * 2.3, 16 + h / 2, -1, 1.9, h, 4);
      }
      for (let k = 0; k < 4; k++)
        p.add('box', COVERS[Math.floor(rnd() * COVERS.length)], -9 + k * 6, 16.4, 2.4, 4.4, 0.8, 2.8);
      p.done();
    }
  });
}

/**
 * Construit les quais bas (avant la fusion de la ville). Renvoie les arbres, à ajouter à ceux de la ville :
 * [x, y, taille, altitude du pied, hauteur du tronc].
 */
function buildBerges() {
  masonry();
  ACCESSES.forEach(buildAccess);
  BEACHES.forEach(buildBeach);
  PETANQUE.forEach(buildPetanque);
  GUINGUETTES.forEach((g) => g.barge || buildGuinguette(g));
  BARGES.forEach(buildBarge);
  dressWalls();
  const rnd = mulberry(1900),
    trees = [];
  for (const s of SPOTS) {
    if (s.type === 'arbre') {
      trees.push([s.x, s.y, 15 + rnd() * 4, LOW_Y, 40 + rnd() * 14]);
      continue;
    }
    const p = new Piece(s.x, s.y, turn(s.bank));
    BUILD[s.type](p, s, rnd);
    p.done();
  }
  return trees;
}

export { buildBerges, buildBouquinistes };
