// Quais bas de la Seine : promenade pavée, murs, rampes et escaliers, fresques, lierre et boîtes des bouquinistes.
// Les murs et les sols sont fusionnés avec la ville (staticMerge.js), le mobilier passe par kit.js.
import * as T from 'three';
import { PI, mulberry } from '../../core/utils.js';
import { BEACHES, GUINGUETTES, KIOSK, PETANQUE, SPOTS } from '../../world/berges.js';
import { ORIGIN, WORLD } from '../../world/layout.js';
import {
  ACCESSES,
  ACCESS_W,
  BARGES,
  LOW_Y,
  LQ,
  OPENING,
  RAIL,
  RAIL_H,
  accessY,
  fromWall,
} from '../../world/quais.js';
import { BRIDGES } from '../../world/seine.js';
import { buildBarge } from './boats3d.js';
import { ctex, scene } from './engine.js';
import { lantern } from './furniture.js';
import { granite, pavesMat, slabMat } from './ground.js';
import { buildBeach, buildGuinguette, buildPetanque, buildSpot } from './guinguettes3d.js';
import { at, place } from './kit.js';
import { MURALS } from './kitAtlas.js';
import { ball, quad, tube } from './shapes.js';
import { stoneOf, textured } from './surfaces.js';
import { addIvy } from './trees.js';

/* ---------- maçonnerie ---------- */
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
// coupe du quai bas, du mur à l'eau : [début, fin, matière]
const FLOOR = [
  [0, 45, pavesMat],
  [45, 48, granite],
  [48, LQ - 9, slabMat],
  [LQ - 9, LQ, granite],
];
/** uv.x = x du monde : les joints du granit suivent le quai. */
function alongX(geo) {
  const { position, uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) uv.setX(i, position.getX(i));
  return geo;
}
/** Bande horizontale du quai, entre les distances d0 et d1 au mur. */
function floorPlate(bank, x0, x1, d0, d1) {
  return new T.PlaneGeometry(x1 - x0, d1 - d0)
    .rotateX(-PI / 2)
    .translate((x0 + x1) / 2, LOW_Y + 0.3, fromWall(bank, (d0 + d1) / 2));
}
const wallMat = textured('stone', { map: texWall });
function masonry() {
  // dalles et murs en tronçons : la fusion les range par tuiles, et seules celles à l'écran sont dessinées
  const N = 12;
  for (let i = 0; i < N; i++) {
    const x0 = (WORLD * i) / N,
      x1 = (WORLD * (i + 1)) / N;
    for (const bank of 'NS') {
      for (const [d0, d1, m] of FLOOR) addMesh(alongX(floorPlate(bank, x0, x1, d0, d1)), m, false);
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
  const X = (d) => r.top + r.dir * d,
    /** Prisme entre les distances da et db au sommet, et les distances wa et wb au mur. */
    slab = (m, da, db, wa, wb, ya, yb, ba, bb) => {
      const [x0, x1, y0, y1, b0, b1] =
        r.dir > 0 ? [X(da), X(db), ya, yb, ba, bb] : [X(db), X(da), yb, ya, bb, ba];
      const z = [fromWall(r.bank, wa), fromWall(r.bank, wb)].sort((a, b) => a - b),
        geo = prism(x0, x1, z[0], z[1], y0, y1, b0, b1);
      addMesh(m === wallMat ? stoneUV(geo) : geo, m);
    };
  const floor = LOW_Y - 1,
    W = ACCESS_W,
    stone = stoneOf('#cfc6b3'),
    shade = stoneOf('#a59c88'),
    cope = stoneOf('#ded6c4');
  slab(stone, 0, OPENING, 0, W, 0.2, 0.2, floor, floor); // palier au niveau de la rue
  if (r.kind === 'ramp') {
    slab(shade, OPENING, r.len, 0, W, 0.2, LOW_Y + 0.2, floor, floor);
    // rainures antidérapantes
    for (let d = OPENING + 14; d < r.len - 4; d += 14)
      slab(cope, d, d + 1.6, 1, W, accessY(r, d) + 0.6, accessY(r, d + 1.6) + 0.6, floor, floor);
  } else {
    const n = 12,
      run = (r.len - OPENING) / n;
    for (let i = 0; i < n; i++) {
      const h = (LOW_Y * (i + 0.5)) / n + 0.2,
        d = OPENING + i * run;
      slab(shade, d, d + run, 0, W, h - 0.9, h - 0.9, floor, floor);
      slab(stone, d - 0.7, d + run, 0, W, h, h, h - 0.9, h - 0.9); // nez de marche en saillie
    }
  }
  // parapet côté promenade, et retour derrière le palier
  const edge = [W, W + RAIL];
  slab(wallMat, -RAIL, OPENING, ...edge, RAIL_H, RAIL_H, floor, floor);
  slab(wallMat, OPENING, r.len, ...edge, RAIL_H, LOW_Y + RAIL_H, floor, floor);
  slab(cope, -RAIL - 1, OPENING, W - 1, W + RAIL + 1, RAIL_H + 2, RAIL_H + 2, RAIL_H, RAIL_H);
  slab(cope, OPENING, r.len, W - 1, W + RAIL + 1, RAIL_H + 2, LOW_Y + RAIL_H + 2, RAIL_H, LOW_Y + RAIL_H);
  slab(wallMat, -RAIL, 0, 0, W, RAIL_H, RAIL_H, floor, floor);
  // piliers, lanternes et panneau, côté rue, pour repérer la descente de loin
  const out = r.bank === 'N' ? PI : 0;
  place('entree-berges', accessGate, at(X(OPENING / 2), fromWall(r.bank, -3), out), { close: 500 });
}
/** Deux piliers à lanterne et le panneau tendu entre eux, face à la rue (+z). */
function accessGate(p, fine) {
  const D = OPENING / 2 + 5;
  for (const x of [-D, D]) {
    p.box('pierre', [x, 1.2, 0], [10.5, 2.4, 10.5]);
    p.box('pierre', [x, 12.6, 0], [9, 21, 9]);
    p.box('pierre', [x, 23.8, 0], [11, 1.8, 11]);
    p.box('pierreOmbre', [x, 25.3, 0], [7, 1.4, 7]);
    p.add(
      tube(
        [
          [x, 25.6, 0],
          [x, 29, 0],
          [x, 49, 0],
        ],
        [1.3, 0.75, 0.6],
        { seg: fine ? 10 : 5, steps: 8 },
      ),
      'fonte',
    );
    p.group([x, 49, 0], 0, (g) => lantern(g, fine), 0.72);
  }
  p.box('fonte', [0, 46, 0], [OPENING + 9, 8.6, 0.8]);
  for (const y of [41.4, 50.6])
    p.add(
      tube(
        [
          [-D, y, 0],
          [D, y, 0],
        ],
        0.5,
        { steps: 1 },
      ),
      'fonte',
    );
  if (fine) for (const x of [-D, D]) for (const y of [41.4, 50.6]) p.add(ball(1, 8), 'fonte', [x, y, 0]);
  for (const s of [1, -1])
    p.add(quad(OPENING + 7, 7), '↓  BERGES DE SEINE  ↓', [0, 46, s * 0.55], [0, s > 0 ? 0 : PI, 0]);
}

/* ---------- habillage des murs ---------- */
/** Lierre et fresques, hors des rampes et des ponts. */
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
      free = (x, r) => taken.every(([a, b]) => x + r < a || x - r > b),
      ry = bank === 'N' ? 0 : PI,
      y = fromWall(bank, 3.2);
    let m = bank === 'N' ? 0 : 3;
    for (let x = ORIGIN - 60; x < WORLD - ORIGIN + 60; x += 95) {
      const kind = Math.floor((x - ORIGIN + 60) / 95) % 4;
      if (kind === 0 && free(x, 40)) {
        const name = MURALS[m++ % MURALS.length];
        // peinte sur la pierre : aucune épaisseur
        place(
          'fresque-' + name,
          (p) => p.add(quad(70, 35), name),
          at(x, fromWall(bank, 3.5), ry, LOW_Y + 26),
        );
      } else if (kind !== 0 && free(x, 34)) {
        // lierre qui tombe du parapet, en deux ou trois pans
        const n = 2 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++)
          addIvy(x + (i - (n - 1) / 2) * 21, 1.5, y, ry, 26 + rnd() * 12, 20 + rnd() * 26, i + kind);
      }
    }
  }
}

/** Boîtes des bouquinistes, sur le parapet des quais hauts : une sur trois reste fermée. */
function buildBouquinistes(xs) {
  xs.forEach((x, i) => {
    for (const bank of 'NS') {
      const shut = (i + (bank === 'N' ? 0 : 1)) % 3 === 0,
        k = shut ? 'ferme' : i % 4;
      // +z vers la rue
      place(
        'bouquiniste-' + k,
        (p, fine) => bookstall(p, fine, shut ? null : k),
        at(x, fromWall(bank, -8), bank === 'N' ? PI : 0),
        { close: 320, reach: 2000 },
      );
    }
  });
}
const COVERS = [
  'rouge',
  'bleu',
  'papier',
  'blanc',
  'orange',
  'turquoise',
  'boisClairY',
  'bordeaux',
  'marine',
];
function bookstall(p, fine, k) {
  // la boîte en bois peint, cerclée de fer, posée sur ses pattes de scellement
  p.box('vert', [0, 9, 0], [26, 13, 8]);
  for (const x of [-9, 9]) p.box('fonte', [x, 1.6, 0], [1.2, 3.4, 6]);
  if (fine) for (const x of [-12.6, 0, 12.6]) p.box('vert', [x, 9, 4.1], [0.9, 13.2, 0.6]);
  if (k === null) {
    p.box('vert', [0, 16.4, 0], [27, 2, 9.2], undefined, 0.35);
    if (fine) for (const x of [-6, 6]) p.box('fonte', [x, 14.6, 4.7], [1.2, 2.4, 0.5]);
    return;
  }
  p.box('vert', [0, 22, -4.6], [27, 12, 1], [-0.35, 0, 0]);
  for (const x of [-12.8, 12.8])
    p.add(
      tube(
        [
          [x, 15.4, 1.5],
          [x, 23, -5],
        ],
        0.25,
        { steps: 1, seg: 4 },
      ),
      'fonte',
    );
  const rnd = mulberry(1891 + k),
    pick = () => COVERS[Math.floor(rnd() * COVERS.length)];
  if (!fine) {
    for (let i = 0; i < 6; i++) p.box(pick(), [-10.5 + i * 4.2, 18, -1], [4, 4.6, 4]);
    return;
  }
  // rangée de livres debout, un peu penchés, puis les piles et les gravures devant
  for (let x = -12; x < 11.6;) {
    const w = 0.7 + rnd() * 1.1,
      h = 4 + rnd() * 2.4;
    p.box(pick(), [x + w / 2, 15.4 + h / 2, -1.6], [w, h, 3.6], [0, 0, (rnd() - 0.5) * 0.12]);
    x += w + 0.08;
  }
  for (let i = 0; i < 5; i++)
    for (let n = 0; n < 1 + Math.floor(rnd() * 4); n++)
      p.box(pick(), [-10 + i * 5, 15.9 + n * 0.75, 2.2], [3.9, 0.7, 2.9], [0, (rnd() - 0.5) * 0.3, 0]);
  for (let i = 0; i < 3; i++)
    p.add(quad(3.4, 5), 'affiche' + ((i + k) % 4), [-8 + i * 8, 21.6, -3.6], [-0.35, 0, 0]);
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
  for (const s of SPOTS)
    if (s.type === 'arbre') trees.push([s.x, s.y, 15 + rnd() * 4, LOW_Y, 40 + rnd() * 14]);
    else buildSpot(s);
  return trees;
}

export { buildBerges, buildBouquinistes };
