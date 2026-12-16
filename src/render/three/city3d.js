// Construction de la ville en 3D (statique, exécutée une fois au chargement).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withCtx } from '../../core/canvas.js';
import { PI, TAU, mulberry } from '../../core/utils.js';
import {
  cutDips,
  cutRiver,
  drawBlock,
  drawEtoile,
  drawPedestrian,
  drawPeriph,
  drawQuays,
  drawRoads,
  drawShopFront,
  drawStreetDetails,
  resetGroundRng,
} from '../draw2d.js';
import { box, ctex, mat, scene, worldUV } from './engine.js';
import { seeThrough } from './seeThrough.js';
import { BillboardPool, InstancePool } from './instancing.js';
import { cullTiles, mergeStatic } from './staticMerge.js';
import { FOUNTAIN, blocks } from '../../world/city.js';
import { CELL, HALF_ROAD, RC, SEG, WORLD } from '../../world/layout.js';
import {
  AXIS,
  DIPS,
  DIP_HALF,
  DIP_SLOPE,
  DIP_Y,
  LANES,
  MEDIAN,
  PERIPH_HI,
  PERIPH_LO,
  PORTES,
  ROAD,
  WALL0,
  WALL1,
  dipAt,
  dipDepth,
  isRing,
  rectMinus,
  ringNearest,
  ringPoint,
  toWorld,
} from '../../world/periph.js';
import { BRIDGES, PIER_HALF, RIVER, RIVER_MID, WATER_DEPTH, bridgePiers } from '../../world/seine.js';
import { ACCESSES, LOW_Y, OPENING, STRIPS, WATER_Y } from '../../world/quais.js';
import { GUINGUETTES } from '../../world/berges.js';
import { ARC, ARC_PIERS, AVENUE, ETOILE_C } from '../../world/etoile.js';
import { POLICE_DOOR, RADARS, RADAR_SIGN, ROUNDS, SHOPS, SHOPSTYLE } from '../../world/places.js';
import { STATIONS } from '../../world/props.js';
import { DOOR } from '../../world/notredame.js';
import { HOME_SITES } from '../../world/homeSites.js';
import { PORTAL } from '../../systems/cathedral.js';
import { buildBerges, buildBouquinistes } from './berges3d.js';
import { buildProps } from './props3d.js';
import { buildFacades } from './facades.js';
import { buildNotreDame } from './notredame3d.js';
import { BAY, FLOOR, GROUND, parcelsOf, streetSides } from '../../world/buildings.js';

// tout ce qui est ajouté à la scène à partir d'ici est statique et sera fusionné à la fin du fichier
const existing = new Set(scene.children);

// Toits (1 m ~ 14 unités) ; la hauteur des immeubles vient de world/buildings.js
const ROOF_H = 30,
  ROOF_INSET = 6, // le toit commence un peu en retrait de la façade
  ROOF_SLOPE = 9; // retrait du haut des pans du toit mansardé

const FAR_X = 14000; // la Seine et la campagne filent au-delà de la ville, jusqu'au brouillard

/* textures */
const texZinc = ctex(
  64,
  64,
  (g, w, h) => {
    g.fillStyle = '#6f7c8c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5f6b7a';
    for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1, h); // joints debout du zinc
  },
  true,
);
const officeTex = (bg, win, fr) =>
  ctex(
    64,
    64,
    (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      for (const x of [6, 38])
        for (const y of [8, 40]) {
          g.fillStyle = fr;
          g.fillRect(x - 2, y - 2, 24, 20);
          g.fillStyle = win;
          g.fillRect(x, y, 20, 16);
        }
    },
    true,
  );
const texConc = ctex(
  64,
  64,
  (g, w, h) => {
    g.fillStyle = '#d2cbbd';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.06)';
    g.fillRect(0, 0, w, 2);
    g.fillRect(31, 0, 2, h);
    for (const x of [8, 40]) {
      g.fillStyle = '#3e454d';
      g.fillRect(x, 14, 16, 20);
      g.fillStyle = '#ecebe6';
      g.fillRect(x - 3, 36, 22, 3);
    }
    g.fillStyle = '#bdb5a6';
    g.fillRect(0, 50, w, 3);
  },
  true,
);
const texLat = ctex(
  64,
  64,
  (g) => {
    g.strokeStyle = '#4f3823';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 58, 58);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(64, 64);
    g.moveTo(64, 0);
    g.lineTo(0, 64);
    g.stroke();
  },
  true,
);
texLat.repeat.set(4, 8);
// Immeubles : une texture = une travée sur un étage, répétée (marche pour toutes les hauteurs)
const tile = (draw) => new T.MeshLambertMaterial({ map: ctex(64, 64, draw, true) });
const window64 = (g, x0, y0, x1, y1, frame, glass) => {
  g.fillStyle = frame;
  g.fillRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6);
  g.fillStyle = glass;
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = frame; // meneau et petits bois
  g.fillRect((x0 + x1) / 2 - 1, y0, 2, y1 - y0);
  g.fillRect(x0, (y0 + y1) / 2 - 1, x1 - x0, 2);
};
const WALLS = {
  // pierre de taille : grande fenêtre, balconnet en fer forgé
  haussmann: ['#e6d6b4', '#efe5cf', '#d8cdb8'].map((stone) =>
    tile((g, w, h) => {
      g.fillStyle = stone;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.06)';
      for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
      window64(g, 20, 8, 44, 54, '#fff8ea', '#4d5b6a');
      g.fillStyle = '#1d1d1d';
      g.fillRect(16, 46, 32, 2);
      for (let x = 17; x < 48; x += 4) g.fillRect(x, 48, 1, 6);
    }),
  ),
  // faubourg : enduit coloré, fenêtres plus petites et volets
  faubourg: [
    ['#d9b37a', '#3f6b4f'],
    ['#d8a49a', '#6d7f99'],
    ['#cfc8b8', '#8a4b2e'],
    ['#e3cf8f', '#4a6b8a'],
  ].map(([wall, shutter]) =>
    tile((g, w, h) => {
      g.fillStyle = wall;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.05)';
      g.fillRect(0, h - 10, w, 10); // coulures sous l'appui
      window64(g, 23, 14, 41, 48, '#f3ede0', '#3e4a55');
      g.fillStyle = shutter;
      g.fillRect(11, 11, 9, 40);
      g.fillRect(44, 11, 9, 40);
      g.fillStyle = 'rgba(0,0,0,.18)';
      for (let y = 14; y < 50; y += 4) {
        g.fillRect(11, y, 9, 1);
        g.fillRect(44, y, 9, 1);
      }
    }),
  ),
  // brique des années 30 (HBM) : appareil de briques, bandeau de béton à chaque étage
  brique: [
    tile((g, w, h) => {
      g.fillStyle = '#c58a6e';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#a5523a';
      for (let y = 0, row = 0; y < h; y += 6, row++)
        for (let x = row % 2 ? -8 : 0; x < w; x += 16) g.fillRect(x + 1, y + 1, 14, 4);
      window64(g, 17, 12, 47, 50, '#eeeae2', '#4d5b6a');
      g.fillStyle = '#d8d2c6';
      g.fillRect(0, h - 5, w, 5);
    }),
  ],
};
// fenêtres allumées la nuit (daynight.js règle l'intensité) : une texture couvre 4 x 4 travées, environ une
// fenêtre sur deux éclairée, quelques télés bleutées
const WINDOW_MATS = [];
function litWindows(mats, [x0, y0, x1, y1], seed) {
  mats.forEach((m, n) => {
    let s = seed + n * 7919;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    m.emissiveMap = ctex(
      256,
      256,
      (g) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) {
            if (rnd() < 0.5) continue;
            const X = i * 64,
              Y = j * 64;
            g.fillStyle = rnd() < 0.15 ? '#8fb4ff' : rnd() < 0.5 ? '#ffd890' : '#ffb860';
            g.fillRect(X + x0, Y + y0, x1 - x0, y1 - y0);
            g.fillStyle = '#000'; // meneau et petits bois
            g.fillRect(X + (x0 + x1) / 2 - 1, Y + y0, 2, y1 - y0);
            g.fillRect(X + x0, Y + (y0 + y1) / 2 - 1, x1 - x0, 2);
          }
      },
      true,
    );
    m.emissiveMap.repeat.set(0.25, 0.25);
    m.emissive.setScalar(0);
    WINDOW_MATS.push(m);
  });
}
litWindows(WALLS.haussmann, [20, 8, 44, 54], 11);
litWindows(WALLS.faubourg, [23, 14, 41, 48], 23);
litWindows(WALLS.brique, [17, 12, 47, 50], 37);
// mur mitoyen (pignon) : enduit aveugle, quelques traces
const mPignon = tile((g, w, h) => {
  g.fillStyle = '#d3c8b2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.05)';
  g.fillRect(6, 10, 22, 30);
  g.fillRect(38, 30, 18, 26);
});
// soubassement à bossages du rez-de-chaussée haussmannien
const mPlinth = tile((g, w, h) => {
  g.fillStyle = '#cbb994';
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.18)';
  for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 2);
  g.fillRect(31, 0, 2, h);
});
const mTuile = tile((g, w, h) => {
  g.fillStyle = '#9c5b3f';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#84462f';
  for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 2);
});
const mBrickTop = mat('#7a3b2a'),
  mTuileTop = mat('#84462f');
const mHausTop = mat('#8a929d'),
  mZinc = new T.MeshLambertMaterial({ map: texZinc }),
  mZincTop = mat('#66717f');
const mConc = new T.MeshLambertMaterial({ map: texConc }),
  mConcTop = mat('#9d978b');
const M6 = (s, t) => [s, s, t, t, s, s];
/** Boîtes englobantes des bâtiments : collision de la caméra (la ville fusionnée n'a plus de maillage par bâtiment). */
const occluders = [];
/**
 * Boîte de décor. slope (optionnel) : retrait du haut de chaque face { x0, x1, z0, z1 } pour faire des pans
 * inclinés (toit mansardé).
 */
function addBox(x0, z0, x1, z1, y0, h, mats, tu, tv, occ, slope, uOff) {
  const geo = new T.BoxGeometry(x1 - x0, h, z1 - z0);
  geo.translate(0, h / 2, 0);
  if (slope) {
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < h - 1e-3) continue; // seuls les sommets du haut rentrent vers l'intérieur
      const x = p.getX(i),
        z = p.getZ(i);
      p.setX(i, x < 0 ? x + (slope.x0 || 0) : x - (slope.x1 || 0));
      p.setZ(i, z < 0 ? z + (slope.z0 || 0) : z - (slope.z1 || 0));
    }
    geo.computeVertexNormals(); // une boîte a des sommets séparés par face : normales correctes par pan
  }
  if (tu) worldUV(geo, tu, tv, uOff);
  if (occ) {
    occluders.push(new T.Box3(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y0 + h, z1)));
    for (const m of mats) seeThrough(m); // ajouré quand il cache le joueur
  }
  const me = new T.Mesh(geo, mats);
  me.position.set((x0 + x1) / 2, y0, (z0 + z1) / 2);
  me.castShadow = true;
  me.receiveShadow = true;
  scene.add(me);
  return me;
}
/**
 * Mur sans fenêtre avec la texture d'un étage : on n'en lit qu'une colonne prise sur le bord de la travée
 * (enduit, pierre ou brique, jamais une fenêtre), étirée sur toute la hauteur `h`. Même matériau que les
 * étages, donc pas d'appel de dessin en plus.
 */
function plainWall(geo, h) {
  const p = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 3 / 64, p.getY(i) / h);
  uv.needsUpdate = true;
}
/** Toit d'un grand bâtiment : acrotère tout autour et quelques blocs de climatisation. */
function roofKit(I, h, seed) {
  const rnd = mulberry(seed);
  const e = 3;
  for (const r of [
    [I.x0, I.y0, I.x1, I.y0 + e],
    [I.x0, I.y1 - e, I.x1, I.y1],
    [I.x0, I.y0, I.x0 + e, I.y1],
    [I.x1 - e, I.y0, I.x1, I.y1],
  ])
    addBox(...r, h, 6, M6(mHvac, mHvac));
  for (let k = 0; k < 3; k++) {
    const x = I.x0 + 60 + rnd() * (I.x1 - I.x0 - 140),
      z = I.y0 + 60 + rnd() * (I.y1 - I.y0 - 140);
    addBox(x, z, x + 30 + rnd() * 20, z + 20, h, 10 + rnd() * 8, M6(mHvac, mHvac));
  }
}
function blockRoofTex(b) {
  const I = b.in,
    w = I.x1 - I.x0,
    h = I.y1 - I.y0;
  return ctex(512, 512, (g) => {
    g.scale(512 / w, 512 / h);
    g.translate(-I.x0, -I.y0);
    withCtx(g, () => drawBlock(b));
  });
}

/* sol : on réutilise le plan 2D comme texture */
{
  // découpé en tuiles : une seule texture deviendrait floue sur toute la ville (~1 px par unité ici)
  const TILES = 3,
    GS = 2560,
    span = WORLD / TILES,
    gk = GS / span;
  for (let ty = 0; ty < TILES; ty++)
    for (let tx = 0; tx < TILES; tx++) {
      resetGroundRng();
      const gtex = ctex(GS, GS, (g) => {
        g.scale(gk, gk);
        g.translate(-tx * span, -ty * span);
        withCtx(g, () => {
          g.fillStyle = '#3c3d42';
          g.fillRect(0, 0, WORLD, WORLD);
          drawStreetDetails(); // asphalte, caniveaux, bouches d'égout
          for (const row of blocks) for (const b of row) drawBlock(b);
          for (const s of SHOPS) drawShopFront(s);
          drawQuays();
          drawPeriph();
          drawRoads(-200, -200, WORLD + 200, WORLD + 200);
          drawPedestrian();
          drawEtoile();
          cutRiver();
          cutDips();
        });
      });
      // la Seine est transparente dans la texture : le sol s'arrête au bord des quais
      const ground = new T.Mesh(
        new T.PlaneGeometry(span, span),
        new T.MeshLambertMaterial({ map: gtex, alphaTest: 0.5 }),
      );
      ground.rotation.x = -PI / 2;
      ground.position.set((tx + 0.5) * span, 0, (ty + 0.5) * span);
      ground.receiveShadow = true;
      scene.add(ground);
    }
  // campagne autour de la ville, avec le lit de la Seine qui file jusqu'à l'horizon
  const F = FAR_X,
    sh = new T.Shape([
      new T.Vector2(-F - 1000, 1000 + F),
      new T.Vector2(WORLD + F + 1000, 1000 + F),
      new T.Vector2(WORLD + F + 1000, -WORLD - F - 1000),
      new T.Vector2(-F - 1000, -WORLD - F - 1000),
    ]);
  // la forme est dessinée en (x, -y) : une fois tournée, y du monde = z de la scène
  sh.holes.push(
    new T.Path(
      [
        [0, 0],
        [0, RIVER.y0],
        [-F, RIVER.y0],
        [-F, RIVER.y1],
        [0, RIVER.y1],
        [0, WORLD],
        [WORLD, WORLD],
        [WORLD, RIVER.y1],
        [WORLD + F, RIVER.y1],
        [WORLD + F, RIVER.y0],
        [WORLD, RIVER.y0],
        [WORLD, 0],
      ].map(([x, y]) => new T.Vector2(x, -y)),
    ),
  );
  const outer = new T.Mesh(new T.ShapeGeometry(sh), mat('#56664a'));
  outer.rotation.x = -PI / 2;
  outer.position.y = -1;
  scene.add(outer);
}

/* la Seine : eau, murs des quais, parapets et ponts */
const waterTex = ctex(
  128,
  128,
  (g, w, h) => {
    g.fillStyle = '#3d6b80';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = i % 3 ? 'rgba(255,255,255,.07)' : 'rgba(10,30,40,.12)';
      g.fillRect((i * 37) % w, (i * 53) % h, 14 + ((i * 7) % 22), 2);
    }
  },
  true,
);
{
  const len = WORLD + 2 * FAR_X,
    wid = RIVER.y1 - RIVER.y0;
  waterTex.repeat.set(len / 220, wid / 220);
  const water = new T.Mesh(new T.PlaneGeometry(len, wid + 8), new T.MeshLambertMaterial({ map: waterTex }));
  water.rotation.x = -PI / 2;
  water.position.set(WORLD / 2, WATER_Y, RIVER_MID);
  water.receiveShadow = true;
  water.userData.keep = true; // texture animée : pas fusionnée
  scene.add(water);

  const stone = M6(mat('#bfb6a3'), mat('#cfc6b3'));
  const x0 = -FAR_X,
    x1 = WORLD + FAR_X;
  // mur des quais hauts (jusqu'aux quais bas), puis mur des quais bas jusqu'au fond
  for (const [z0, z1] of [
    [RIVER.y0 - 1, RIVER.y0 + 3],
    [RIVER.y1 - 3, RIVER.y1 + 1],
  ])
    addBox(x0, z0, x1, z1, LOW_Y - 1, -LOW_Y + 0.5, stone);
  // au-delà de la ville, la Seine reprend toute la largeur ; le quai bas est construit par berges3d.js
  for (const s of STRIPS) {
    const edge = s.bank === 'N' ? s.y1 : s.y0;
    addBox(x0, edge - 2, x1, edge + 2, -WATER_DEPTH - 2, WATER_DEPTH + LOW_Y + 2, stone);
  }
  // parapets des quais, ouverts au débouché des ponts et en haut des rampes
  const gaps = [
    ...BRIDGES.map((br) => [br.x - br.half, br.x + br.half]),
    ...ACCESSES.map((r) => (r.dir > 0 ? [r.top, r.top + OPENING] : [r.top - OPENING, r.top])),
  ].sort((a, b) => a[0] - b[0]);
  for (const [z0, z1] of [
    [RIVER.y0 - 6, RIVER.y0],
    [RIVER.y1, RIVER.y1 + 6],
  ]) {
    let from = x0;
    for (const [a, b] of [...gaps, [x1, x1]]) {
      if (a > from) addBox(from, z0, a, z1, 0, 13, stone);
      from = b;
    }
  }
  for (const br of BRIDGES) buildBridge(br, stone);
  // en bas, la caméra ne passe ni dans la terre derrière le mur, ni à travers les tabliers
  const block = (xa, ya, za, xb, yb, zb) =>
    occluders.push(new T.Box3(new T.Vector3(xa, ya, za), new T.Vector3(xb, yb, zb)));
  block(0, LOW_Y - 40, RIVER.y0 - 300, WORLD, -1, RIVER.y0 + 3);
  block(0, LOW_Y - 40, RIVER.y1 - 3, WORLD, -1, RIVER.y1 + 300);
  for (const br of BRIDGES) block(br.x - br.half, -12, RIVER.y0, br.x + br.half, -1, RIVER.y1);
  const stalls = [];
  for (let x = 700; x < WORLD - 700; x += 95)
    if (!gaps.some(([a, b]) => x > a - 40 && x < b + 40)) stalls.push(x);
  buildBouquinistes(stalls);
}

function buildBridge(br, stone) {
  const DH = br.half,
    x = br.x,
    zA = RIVER.y0,
    zB = RIVER.y1,
    span = zB - zA,
    iron = M6(mat('#4b5a55'), mat('#5b6a65')),
    concrete = M6(mConcTop, mConcTop);
  // tablier vu de côté, sous la chaussée (le dessus est la texture du sol)
  addBox(
    x - DH,
    zA - 2,
    x + DH,
    zB + 2,
    -12,
    11.5,
    br.kind === 'metro' ? iron : br.kind === 'periph' ? concrete : stone,
  );
  // piles dans l'eau
  for (const z of bridgePiers(br)) {
    addBox(x - DH - 6, z - PIER_HALF, x + DH + 6, z + PIER_HALF, -WATER_DEPTH, WATER_DEPTH - 12, stone);
    if (br.kind === 'pierre')
      // demi-lunes du Pont Neuf : balcons en saillie au droit des piles
      for (const s of [-1, 1])
        addBox(x + s * DH - (s > 0 ? 0 : 14), z - 18, x + s * DH + (s > 0 ? 14 : 0), z + 18, 0, 13, stone);
  }
  if (br.kind === 'periph') return; // glissières et lampadaires : voir le périph
  // garde-corps
  const rail = br.kind === 'metro' ? iron : stone,
    rh = br.kind === 'metro' ? 11 : 13;
  for (const s of [-1, 1]) {
    const xa = x + s * DH - (s > 0 ? 6 : 0);
    addBox(xa, zA - 6, xa + 6, zB + 6, 0, rh, rail);
  }
  // réverbères le long des trottoirs
  for (let z = zA + 50; z < zB - 20; z += 120)
    for (const s of [-1, 1]) {
      const lx = x + s * (DH - 10);
      addBox(lx - 1.5, z - 1.5, lx + 1.5, z + 1.5, 0, 42, M6(mat('#555'), mat('#555')));
      addBox(lx - 4, z - 4, lx + 4, z + 4, 42, 8, M6(mat('#fff'), mat('#555')));
    }
  if (br.kind === 'iena')
    // les quatre aigles impériaux sur leurs socles, aux extrémités
    for (const s of [-1, 1])
      for (const z of [zA - 14, zB + 14]) {
        const px = x + s * (DH - 10);
        addBox(px - 7, z - 7, px + 7, z + 7, 0, 22, stone);
        addBox(px - 4, z - 6, px + 4, z + 6, 22, 9, M6(mat('#4f7a6a'), mat('#4f7a6a')));
      }
  if (br.kind === 'metro') {
    // viaduc du métro au-dessus de la chaussée, porté par des portiques le long des garde-corps
    // (rien au milieu de la route : les voitures passent dessous)
    const top = 88;
    for (let z = zA + 20; z <= zB - 20; z += (span - 40) / 6) {
      for (const s of [-1, 1]) {
        const cx = x + s * (DH - 4);
        addBox(cx - 3, z - 3, cx + 3, z + 3, 0, top, iron);
      }
      addBox(x - DH, z - 3, x + DH, z + 3, top - 8, 8, iron);
    }
    addBox(x - 26, zA - 10, x + 26, zB + 10, top, 7, iron);
    for (const s of [-1, 1]) addBox(x + s * 24 - 1.5, zA - 10, x + s * 24 + 1.5, zB + 10, top + 7, 6, iron);
  }
}

/* tranchées des portes : le périph descend sous l'avenue, portée par un pont */
const localBox = (f, a0, a1, c0, c1) => {
  const [x0, z0] = toWorld(f, a0, c0),
    [x1, z1] = toWorld(f, a1, c1);
  return { x0: Math.min(x0, x1), y0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(z0, z1) };
};
const DIP_BOXES = DIPS.map((f) => localBox(f, -DIP_HALF, DIP_HALF, -MEDIAN - 1, MEDIAN + 1));
{
  const concrete = M6(mConc, mConcTop),
    asphalt = mat('#3a3b40'),
    tilt = Math.atan2(-DIP_Y, DIP_SLOPE),
    len = Math.hypot(DIP_SLOPE, DIP_Y),
    add = (r, y0, h, m) => addBox(r.x0, r.y0, r.x1, r.y1, y0, h, m);
  for (const f of DIPS) {
    // descentes : un plan incliné de chaque côté du pont, et le terre-plein qui le suit
    for (const s of [-1, 1]) {
      const [x, z] = toWorld(f, s * (HALF_ROAD + DIP_SLOPE / 2), 0);
      for (const [w, h, y, m] of [
        [2 * WALL0, 4, DIP_Y / 2 - 2, asphalt],
        [2 * MEDIAN, 11, DIP_Y / 2 + 5.5, concrete[0]],
      ]) {
        const me = new T.Mesh(f.horiz ? box(len, h, w) : box(w, h, len), m);
        me.position.set(x, y, z);
        if (f.horiz) me.rotation.z = s * tilt;
        else me.rotation.x = -s * tilt;
        me.receiveShadow = true;
        scene.add(me);
      }
    }
    add(localBox(f, -HALF_ROAD, HALF_ROAD, -WALL0, WALL0), DIP_Y - 4, 4, M6(asphalt, asphalt));
    add(localBox(f, -HALF_ROAD, HALF_ROAD, -MEDIAN, MEDIAN), DIP_Y, 11, concrete);
    // murs de la tranchée, sous les glissières
    for (const c of [-1, 1])
      add(localBox(f, -DIP_HALF, DIP_HALF, c * WALL0, c * WALL1), DIP_Y, -DIP_Y, concrete);
    // le pont : tablier sous l'avenue (le dessus est la texture du sol) et parapets
    add(localBox(f, -HALF_ROAD, HALF_ROAD, -WALL1, WALL1), -12, 11.5, concrete);
    for (const s of [-1, 1])
      add(
        localBox(f, s > 0 ? HALF_ROAD - 6 : -HALF_ROAD, s > 0 ? HALF_ROAD : 6 - HALF_ROAD, -WALL1, WALL1),
        0,
        13,
        concrete,
      );
  }
}

/* le périphérique : glissières en béton, lampadaires sur le terre-plein, portiques avant les portes */
{
  const concrete = M6(mConc, mConcTop),
    post = M6(mat('#555'), mat('#555')),
    lamp = M6(mat('#fff'), mat('#555'));
  for (const row of blocks)
    for (const b of row) {
      if (!isRing(b.bx, b.by)) continue;
      for (const r of b.solids) {
        if (!r.wall) continue;
        // le terre-plein descend avec la chaussée dans les tranchées : dessiné plus bas
        const parts = r.median ? DIP_BOXES.reduce((rs, h) => rs.flatMap((q) => rectMinus(q, h)), [r]) : [r];
        for (const q of parts) addBox(q.x0, q.y0, q.x1, q.y1, 0, 11, concrete, 32, 11);
      }
      // lampadaires doubles au milieu des côtés droits (pas dans les coins)
      const horiz = b.by === PERIPH_LO || b.by === PERIPH_HI,
        vert = b.bx === PERIPH_LO || b.bx === PERIPH_HI;
      if (horiz && vert) continue;
      const cx = (b.x0 + b.x1) / 2,
        cy = (b.y0 + b.y1) / 2;
      for (const t of [-200, 0, 200]) {
        const [x, z] = horiz ? [cx + t, cy] : [cx, cy + t];
        if (dipAt(x, z)) continue;
        addBox(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 0, 72, post);
        const [ax, az] = horiz ? [0, 48] : [48, 0];
        addBox(x - ax - 1, z - az - 1, x + ax + 1, z + az + 1, 70, 2, post);
        for (const s of [-1, 1])
          addBox(x + s * ax - 5, z + s * az - 5, x + s * ax + 5, z + s * az + 5, 66, 4, lamp);
      }
    }
  // panneaux bleus « Porte de ... » : tous les noms dans une seule texture (un seul appel de dessin)
  const ROW = 64,
    atlas = ctex(512, ROW * PORTES.length, (g, w) => {
      PORTES.forEach((p, i) => {
        const y = i * ROW;
        g.fillStyle = '#1d4f9c';
        g.fillRect(0, y, w, ROW);
        g.strokeStyle = '#fff';
        g.lineWidth = 4;
        g.strokeRect(6, y + 6, w - 12, ROW - 12);
        g.fillStyle = '#fff';
        g.font = 'bold 30px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(p.name, w / 2, y + ROW / 2 + 1);
      });
    });
  const panelMat = new T.MeshLambertMaterial({ map: atlas });
  PORTES.forEach((p, i) => {
    const g = p.k * SEG + CELL / 2, // milieu de l'avenue qui traverse
      at =
        p.side === 'N' || p.side === 'S'
          ? ringNearest(g, p.side === 'N' ? AXIS.y0 : AXIS.y1)
          : ringNearest(p.side === 'W' ? AXIS.x0 : AXIS.x1, g);
    // un portique par sens, avant la bretelle de sortie, au-dessus de ses trois voies
    for (const dir of [1, -1]) {
      const q = ringPoint(at.s - dir * 760, dir * LANES[1]),
        a = q.a + (dir > 0 ? 0 : Math.PI),
        nx = -Math.sin(a), // vers la droite du conducteur
        nz = Math.cos(a);
      for (const o of [-(LANES[1] - MEDIAN - 4), ROAD - LANES[1] - 2]) {
        const px = q.x + nx * o,
          pz = q.y + nz * o;
        addBox(px - 2, pz - 2, px + 2, pz + 2, 0, 84, post);
      }
      const beam = new T.Mesh(box(4, 4, ROAD - MEDIAN), post[0]);
      beam.position.set(q.x, 84, q.y);
      beam.rotation.y = -a;
      scene.add(beam);
      const geo = new T.PlaneGeometry(108, 24),
        uv = geo.getAttribute('uv');
      const n = PORTES.length;
      for (let k = 0; k < uv.count; k++) uv.setY(k, (n - 1 - i + uv.getY(k)) / n);
      const panel = new T.Mesh(geo, panelMat);
      // le panneau regarde les conducteurs qui arrivent
      panel.position.set(q.x - Math.cos(a) * 3, 74, q.y - Math.sin(a) * 3);
      panel.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      scene.add(panel);
    }
  });
}

/* l'Arc de Triomphe, et les vitrines de luxe des Champs-Élysées */
{
  const { x, y } = ETOILE_C,
    stone = M6(mat('#d8d0bf'), mat('#cfc6b3')),
    dark = M6(mat('#cfc6b3'), mat('#bfb6a3')),
    { hx, hz, open, side } = ARC,
    // hauteurs dans les proportions du vrai (50 m de haut pour 45 m de large) : ~300 au sommet
    MAIN = 175, // haut de la grande arche (est-ouest)
    SIDE = 115, // haut des petites arches (nord-sud)
    BODY = 215; // les piles montent jusqu'à l'entablement
  const box = (x0, z0, x1, z1, y0, h, m = stone) => addBox(x + x0, y + z0, x + x1, y + z1, y0, h, m);
  // socles un peu plus larges, puis les quatre piles
  for (const r of ARC_PIERS) {
    addBox(r.x0 - 3, r.y0 - 3, r.x1 + 3, r.y1 + 3, 0, 12, dark);
    addBox(r.x0, r.y0, r.x1, r.y1, 12, BODY - 12, stone);
  }
  // grande arche : plein cintre approché par des voussoirs en escalier
  const ARCH = (half, top, x0, x1, along) => {
    for (let k = 1; k <= 6; k++) {
      const t = k / 6,
        w = half * Math.sqrt(1 - t * t), // demi-largeur restant ouverte à cette hauteur
        y0 = top - half + half * Math.sin((Math.PI / 2) * ((k - 1) / 6));
      if (along) {
        box(x0, -half, x1, -w, y0, top - y0);
        box(x0, w, x1, half, y0, top - y0);
      } else {
        box(-half, x0, -w, x1, y0, top - y0);
        box(w, x0, half, x1, y0, top - y0);
      }
    }
  };
  ARCH(open, MAIN, -hx, hx, true);
  box(-hx, -open, hx, open, MAIN, BODY - MAIN); // au-dessus de la grande arche
  for (const s of [-1, 1]) {
    // petites arches, dans l'épaisseur des piles
    const z0 = s > 0 ? open : -hz,
      z1 = s > 0 ? hz : -open;
    ARCH(side, SIDE, z0, z1, false);
    box(-side, z0, side, z1, SIDE, BODY - SIDE);
  }
  // groupes sculptés sur les piles, face à l'avenue et à l'ouest
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const fx = sx * hx;
      box(
        Math.min(fx, fx + sx * 6),
        sz * (open + 14),
        Math.max(fx, fx + sx * 6),
        sz * (hz - 14),
        25,
        75,
        dark,
      );
      box(
        Math.min(fx, fx + sx * 4),
        sz * (open + 20),
        Math.max(fx, fx + sx * 4),
        sz * (hz - 20),
        125,
        45,
        dark,
      );
    }
  // entablement, frise, corniche et attique
  box(-hx - 5, -hz - 5, hx + 5, hz + 5, BODY, 9);
  box(-hx - 2, -hz - 2, hx + 2, hz + 2, BODY + 9, 26, dark);
  box(-hx - 8, -hz - 8, hx + 8, hz + 8, BODY + 35, 7);
  box(-hx, -hz, hx, hz, BODY + 42, 32);
  for (let k = -4; k <= 4; k++)
    for (const sx of [-1, 1]) box(sx * hx - 2, k * 26 - 7, sx * hx + 2, k * 26 + 7, BODY + 50, 12, dark);
  box(-hx - 4, -hz - 4, hx + 4, hz + 4, BODY + 74, 4);

  // enseignes sur les façades qui donnent sur l'avenue (une seule texture pour toutes)
  const SIGNS = [
      'LOUIS BAGUETTON',
      'CRÊPES DIOR',
      'CAMEMBERT CARTIER',
      'BRIOCHE GUCCI',
      'FROMAGES HERMÈS',
      'LADURÉE-LURÉE',
    ],
    ROWH = 48,
    tex = ctex(512, ROWH * SIGNS.length, (g, w) => {
      SIGNS.forEach((t, i) => {
        g.fillStyle = i % 2 ? '#1a1a1a' : '#f4efe4';
        g.fillRect(0, i * ROWH, w, ROWH);
        g.fillStyle = i % 2 ? '#d9b65c' : '#1a1a1a';
        g.font = 'bold 30px Georgia, serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(t, w / 2, i * ROWH + ROWH / 2 + 1);
      });
    }),
    signMat = new T.MeshLambertMaterial({ map: tex });
  let n = 0;
  for (const s of [-1, 1])
    for (let bx = AVENUE.i0; bx < AVENUE.i1; bx++) {
      const b = blocks[s < 0 ? AVENUE.j - 1 : AVENUE.j][bx];
      if (b.type !== 'haus') continue;
      const face = s < 0 ? b.in.y1 : b.in.y0; // façade côté avenue
      for (const t of [0.3, 0.7]) {
        const i = n++ % SIGNS.length,
          geo = new T.PlaneGeometry(110, 11),
          uv = geo.getAttribute('uv');
        for (let k = 0; k < uv.count; k++) uv.setY(k, (SIGNS.length - 1 - i + uv.getY(k)) / SIGNS.length);
        const m = new T.Mesh(geo, signMat);
        m.position.set(b.in.x0 + (b.in.x1 - b.in.x0) * t, 30, face - s * 1.5);
        if (s > 0) m.rotation.y = Math.PI;
        scene.add(m);
      }
    }
}

/* Notre-Dame, et les potelets des rues piétonnes */
{
  const b = blocks.flat().find((q) => q.type === 'notredame'),
    N = b.nd,
    { fx, cz } = N,
    stone = M6(mat('#d8d0bf'), mat('#cfc6b3')),
    dark = M6(mat('#cfc6b3'), mat('#bfb6a3')),
    lead = M6(mat('#8a929d'), mat('#8a929d')),
    shadow = M6(mat('#555'), mat('#555'));
  const R = (r, y0, h, m = stone, slope) => addBox(r[0], r[1], r[2], r[3], y0, h, m, 0, 0, false, slope);
  // les deux tours de la façade, couronnées d'une balustrade et de pinacles
  for (const t of N.towers) {
    R(t, 0, 250);
    R([t[0] - 2, t[1] - 2, t[2] + 2, t[3] + 2], 250, 8, dark);
    for (const [px, pz] of [
      [t[0] + 4, t[1] + 4],
      [t[2] - 4, t[1] + 4],
      [t[0] + 4, t[3] - 4],
      [t[2] - 4, t[3] - 4],
    ])
      addBox(px - 3, pz - 3, px + 3, pz + 3, 258, 18, dark);
  }
  R(N.front, 0, 200);
  R([fx + 10, cz - 18, fx + 55, cz + 18], 200, 26, lead, { z0: 16, z1: 16 }); // pignon
  // galerie des rois et portails sur la façade
  addBox(fx - 2, N.towers[0][1], fx + 1, N.towers[1][3], 110, 10, dark);
  for (const [z, w] of [
    [cz, 15],
    [cz - 48, 11],
    [cz + 48, 11],
  ])
    addBox(fx - 1.5, z - w, fx + 1, z + w, 0, 62, shadow);
  // nef et bas-côtés, toits en plomb
  R(N.nave, 0, 150);
  R(N.nave, 150, 55, lead, { z0: 44, z1: 44 });
  for (const a of N.aisles) {
    R(a, 0, 95);
    R(a, 95, 4, lead);
  }
  R(N.transept, 0, 150);
  R(N.transept, 150, 50, lead, { x0: 24, x1: 24 });
  R(N.apse, 0, 140);
  R(N.apse, 140, 45, lead, { z0: 38, z1: 38 });
  addBox(N.apse[2], cz - 26, N.apse[2] + 17, cz + 26, 0, 125, stone); // chevet
  // fenêtres hautes le long de la nef
  for (let x = fx + 70; x < fx + 295; x += 26)
    if (x < N.transept[0] - 8 || x > N.transept[2] + 8)
      for (const s of [-1, 1]) addBox(x - 3, cz + s * 45 - 0.5, x + 3, cz + s * 45 + 0.5, 105, 34, shadow);
  // flèche à la croisée
  const sx = (N.transept[0] + N.transept[2]) / 2;
  addBox(sx - 8, cz - 8, sx + 8, cz + 8, 150, 70, lead);
  const spire = new T.Mesh(new T.ConeGeometry(10, 190, 8), lead[0]);
  spire.position.set(sx, 220 + 95, cz);
  spire.castShadow = true;
  scene.add(spire);
  // arcs-boutants : de chaque culée au haut du mur de la nef
  for (const p of N.piers) {
    const px = (p[0] + p[2]) / 2,
      pz = (p[1] + p[3]) / 2;
    addBox(p[0], p[1], p[2], p[3], 0, 112, stone);
    const tz = cz + Math.sign(pz - cz) * 45,
      dz = tz - pz,
      dy = 136 - 108,
      fly = new T.Mesh(box(4, 5, Math.hypot(dz, dy)), stone[0]);
    fly.position.set(px, (108 + 136) / 2, (pz + tz) / 2);
    fly.rotation.x = -Math.atan2(dy, dz);
    fly.castShadow = true;
    scene.add(fly);
  }
  // rosaces : vitraux en étoile, sur la façade et au bout des bras du transept
  const rose = new T.MeshLambertMaterial({
    map: ctex(128, 128, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#2b2f5a';
      g.fillRect(0, 0, w, w);
      for (let k = 0; k < 16; k++) {
        g.fillStyle = ['#3d5fb8', '#b8323d', '#d9a531', '#3d8f6a'][k % 4];
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, c - 4, (k / 16) * Math.PI * 2, ((k + 0.6) / 16) * Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#d9a531';
      g.beginPath();
      g.arc(c, c, 12, 0, Math.PI * 2);
      g.fill();
    }),
  });
  for (const [x, y, z, ry, r] of [
    [fx - 1.2, 150, cz, -Math.PI / 2, 17],
    [sx, 112, N.transept[1] - 1.2, Math.PI, 16],
    [sx, 112, N.transept[3] + 1.2, 0, 16],
  ]) {
    const m = new T.Mesh(new T.CircleGeometry(r, 24), rose);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
  }
  // potelets
  for (const row of blocks)
    for (const q of row)
      for (const r of q.solids) if (r.bollard) addBox(r.x0, r.y0, r.x1, r.y1, 0, 13, shadow);
}

// enseigne des centres commerciaux (une texture pour tous)
const mallSign = new T.MeshLambertMaterial({
  map: ctex(512, 72, (g, w, h) => {
    g.fillStyle = '#c0392b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f1c40f';
    g.font = 'bold 46px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🥖 HYPER BAGUETTE', w / 2, h / 2 + 2);
  }),
});

/* ville */
// zone industrielle : couleurs reprises du reste du décor pour partager ses maillages fusionnés (chaque
// matériau distinct coûte un appel de dessin après fusion)
const mGlass = mat('#4a90c2'),
  mDock = mat('#555'),
  mChimney = mat('#7a3b2a'),
  mHvac = mat('#a3a9b0');
const mShed = mat('#8a929d'),
  mShedRust = mat('#a5553b'),
  mShedTop = mat('#66717f'),
  mCont = ['#4a90c2', '#b0503a', '#2f5d3a', '#b08850'].map((c) => mat(c));
const chims = [],
  dishes = [],
  allTrees = buildBerges(); // [x, y, taille, altitude du pied (0), hauteur du tronc (16)]
for (const row of blocks)
  for (const b of row) {
    const I = b.in;
    for (const t of b.trees) allTrees.push(t);
    for (const t of b.ptrees) allTrees.push(t);
    if (b.type === 'haus') {
      const parcels = parcelsOf(b);
      for (const p of parcels) {
        const st = streetSides(p, I),
          wall = WALLS[p.style][p.tint],
          along = p.axis === 'x',
          // façades sur rue et sur cour : fenêtres ; côtés mitoyens : pignon aveugle (sauf à l'angle de la rue)
          side = (k) => (st[k] || (along ? k === 'N' || k === 'S' : k === 'W' || k === 'E') ? wall : mPignon),
          mats = [side('E'), side('W'), mHausTop, mHausTop, side('S'), side('N')];
        // rez-de-chaussée plus haut que les étages : sa propre boîte, sans fenêtres (devantures et porches
        // sont posés par facades.js), puis les étages au-dessus, la texture recalée sur le premier étage
        plainWall(addBox(p.x0, p.y0, p.x1, p.y1, 0, GROUND, mats, 0, 0, true).geometry, GROUND);
        addBox(p.x0, p.y0, p.x1, p.y1, GROUND, p.h - GROUND, mats, BAY, FLOOR, true, null, (p.bays % 2) / 2);
        if (p.style === 'haussmann')
          for (const k of 'NSWE') {
            if (!st[k]) continue;
            const o = 1.2;
            const r =
              k === 'N'
                ? [p.x0, p.y0 - o, p.x1, p.y0]
                : k === 'S'
                  ? [p.x0, p.y1, p.x1, p.y1 + o]
                  : k === 'W'
                    ? [p.x0 - o, p.y0, p.x0, p.y1]
                    : [p.x1, p.y0, p.x1 + o, p.y1];
            addBox(...r, 0, GROUND, M6(mPlinth, mPlinth), BAY, GROUND / 3);
          }
        // toit : retrait et pente côté rue et côté cour, pas contre le voisin
        const out = (k) => st[k] || (along ? k === 'N' || k === 'S' : k === 'W' || k === 'E'),
          roofH = p.roof === 'mansard' ? ROOF_H : 20,
          inset = p.roof === 'mansard' ? ROOF_INSET : 3,
          slope = p.roof === 'mansard' ? ROOF_SLOPE : 12,
          ins = (k) => (out(k) ? inset : 0),
          sl = {};
        if (out('W')) sl.x0 = slope;
        if (out('E')) sl.x1 = slope;
        if (out('N')) sl.z0 = slope;
        if (out('S')) sl.z1 = slope;
        if (p.roof === 'flat') addBox(p.x0, p.y0, p.x1, p.y1, p.h, 5, M6(mBrickTop, mBrickTop));
        else
          addBox(
            p.x0 + ins('W'),
            p.y0 + ins('N'),
            p.x1 - ins('E'),
            p.y1 - ins('S'),
            p.h,
            roofH,
            p.roof === 'tuile' ? M6(mTuile, mTuileTop) : M6(mZinc, mZincTop),
            40,
            roofH,
            true,
            sl,
          );
      }
      buildFacades(scene, b, parcels, { roofInset: ROOF_INSET, slope: ROOF_SLOPE });
      // cheminées : sur le plat des toits, à la hauteur de leur immeuble
      const flat = ROOF_INSET + ROOF_SLOPE + 3;
      b.chim.forEach((c, i) => {
        const edge = Math.min(c[0] - I.x0, I.x1 - c[0], c[1] - I.y0, I.y1 - c[1]),
          p = parcels.find((q) => c[0] > q.x0 && c[0] < q.x1 && c[1] > q.y0 && c[1] < q.y1);
        if (i % 2 === 0 && edge > flat && p)
          chims.push([c[0], c[1], p.h + (p.roof === 'flat' ? 5 : p.roof === 'mansard' ? ROOF_H : 20)]);
      });
    } else if (b.type === 'hopital') {
      addBox(
        I.x0,
        I.y0,
        I.x1,
        I.y1,
        0,
        150,
        [...M6(new T.MeshLambertMaterial({ map: officeTex('#eef0f2', '#7fa7c9', '#ffffff') }), null)].map(
          (m, i) =>
            i === 2 ? new T.MeshLambertMaterial({ map: blockRoofTex(b) }) : i === 3 ? mat('#ccc') : m,
        ),
        32,
        32,
        true,
      );
      roofKit(I, 150, b.bx * 5 + b.by * 9);
    } else if (b.type === 'police') {
      addBox(
        I.x0,
        I.y0,
        I.x1,
        I.y1,
        0,
        140,
        M6(new T.MeshLambertMaterial({ map: officeTex('#8f9fbd', '#2c3a55', '#dfe5f0') }), null).map(
          (m, i) =>
            i === 2 ? new T.MeshLambertMaterial({ map: blockRoofTex(b) }) : i === 3 ? mat('#555') : m,
        ),
        32,
        32,
        true,
      );
      roofKit(I, 140, b.bx * 5 + b.by * 9);
    } else if (b.type === 'garage') {
      addBox(
        I.x0,
        I.y0,
        I.x1,
        I.y1,
        0,
        75,
        M6(new T.MeshLambertMaterial({ map: officeTex('#9b3434', '#2a2a2a', '#d8b04a') }), null).map(
          (m, i) =>
            i === 2 ? new T.MeshLambertMaterial({ map: blockRoofTex(b) }) : i === 3 ? mat('#555') : m,
        ),
        32,
        32,
        true,
      );
      roofKit(I, 75, b.bx * 5 + b.by * 9);
    } else if (b.type === 'cite') {
      const L = b.cite;
      for (const r of L.bars) {
        const tower = r[2] - r[0] < 150 && r[3] - r[1] < 150,
          h = tower ? 380 : 270;
        addBox(r[0], r[1], r[2], r[3], 0, h, M6(mConc, mConcTop), 32, 32, true);
        const mx = (r[0] + r[2]) / 2,
          mz = (r[1] + r[3]) / 2;
        addBox(mx - 14, mz - 10, mx + 14, mz + 10, h, 14, M6(mat('#8f887b'), mat('#8f887b')));
        for (const d of b.dishes)
          if (d[0] > r[0] && d[0] < r[2] && d[1] > r[1] && d[1] < r[3]) dishes.push([d[0], h, d[1]]);
      }
      if (L.shop)
        addBox(
          L.shop[0],
          L.shop[1],
          L.shop[2],
          L.shop[3],
          0,
          50,
          M6(mat('#3a3a3a'), mat('#4a4a4a')),
          0,
          0,
          true,
        );
      if (L.stade) {
        const s = L.stade;
        for (const z of [s[1], s[3]]) addBox(s[0], z - 1, s[2], z + 1, 0, 14, M6(mat('#777'), mat('#777')));
        for (const x of [s[0], s[2]]) addBox(x - 1, s[1], x + 1, s[3], 0, 14, M6(mat('#777'), mat('#777')));
        for (const x of [s[0] + 10, s[2] - 14]) {
          addBox(
            x,
            (s[1] + s[3]) / 2 - 14,
            x + 4,
            (s[1] + s[3]) / 2 + 14,
            0,
            10,
            M6(mat('#fff'), mat('#fff')),
          );
        }
      }
    } else if (b.type === 'usine') {
      const rnd = mulberry(b.bx * 7 + b.by * 13 + 11); // graine propre : ne change pas la génération de la carte
      for (const s of b.sheds) {
        const wall = s.rust ? mShedRust : mShed;
        addBox(s.x0, s.y0, s.x1, s.y1, 0, s.h, M6(wall, mShedTop), 32, 32, true);
        if (rnd() < 0.6)
          // toit en dents de scie : pan vitré vertical au nord, pente en tôle au sud
          for (let y = s.y0; y + 40 <= s.y1; y += 40)
            addBox(
              s.x0,
              y,
              s.x1,
              y + 40,
              s.h,
              16,
              [wall, wall, mShedTop, mShedTop, mShedTop, mGlass],
              0,
              0,
              false,
              {
                z1: 39.9,
              },
            );
        // portes de quai côté cour de chargement
        for (let x = s.x0 + 30; x + 30 < s.x1; x += 70)
          addBox(x, s.y1, x + 30, s.y1 + 1, 0, 38, M6(mDock, mDock));
      }
      for (const c of b.boxes) addBox(c.x0, c.y0, c.x1, c.y1, 0, c.h, M6(mCont[c.c], mCont[c.c]));
      if (rnd() < 0.5) {
        // cheminée d'usine en brique, au fond de la cour
        const ch = new T.Mesh(new T.CylinderGeometry(6, 9, 200, 10).translate(0, 100, 0), mChimney);
        ch.position.set(I.x1 - 30, 0, I.y1 - 30);
        ch.castShadow = true;
        scene.add(ch);
      }
    } else if (b.type === 'jardin') {
      const [cx, cz] = b.fountain,
        F = FOUNTAIN;
      addBox(cx - F, cz - F, cx + F, cz + F, 0, 9, M6(mat('#bfb6a3'), mat('#cfc6b3')));
      addBox(cx - F + 6, cz - F + 6, cx + F - 6, cz + F - 6, 9, 0.5, M6(mat('#4a90c2'), mat('#4a90c2')));
      addBox(cx - 5, cz - 5, cx + 5, cz + 5, 9, 20, M6(mat('#bfb6a3'), mat('#cfc6b3')));
    } else if (b.type === 'pavillons') {
      // pavillons : murs crépis, toit de tuiles à deux pans, une cheminée
      for (const { r } of b.houses) {
        addBox(r[0], r[1], r[2], r[3], 0, 42, M6(mat('#d8d0bf'), mat('#cfc6b3')), 0, 0, true);
        const half = (r[3] - r[1]) / 2 + 4;
        addBox(
          r[0] - 4,
          r[1] - 4,
          r[2] + 4,
          r[3] + 4,
          42,
          24,
          M6(mat('#b0503a'), mat('#b0503a')),
          0,
          0,
          true,
          {
            z0: half - 1,
            z1: half - 1,
          },
        );
        addBox(r[2] - 16, r[1] + 8, r[2] - 8, r[1] + 16, 42, 34, M6(mat('#8f887b'), mat('#8f887b')));
        addBox(
          (r[0] + r[2]) / 2 - 6,
          r[3] - 0.5,
          (r[0] + r[2]) / 2 + 6,
          r[3] + 0.5,
          0,
          22,
          M6(mat('#555'), mat('#555')),
        );
      }
    } else if (b.type === 'entrepot') {
      // hangars en béton, toit presque plat, portes de quai côté cour
      for (const h of b.hangars) {
        addBox(h[0], h[1], h[2], h[3], 0, 70, M6(mConc, mConcTop), 32, 32, true);
        addBox(h[0], h[1], h[2], h[3], 70, 10, M6(mConcTop, mConcTop), 0, 0, true, { z0: 20, z1: 20 });
        for (let x = h[0] + 20; x < h[2] - 40; x += 50)
          addBox(x, h[3] - 0.5, x + 34, h[3] + 1, 0, 38, M6(mat('#555'), mat('#555')));
      }
    } else if (b.type === 'mall') {
      // centre commercial : une grande boîte, une vitrine, l'enseigne côté parking
      const m = b.mall;
      addBox(m[0], m[1], m[2], m[3], 0, 85, M6(mat('#cfc6b3'), mConcTop), 0, 0, true);
      addBox(m[0] + 60, m[3] - 0.5, m[2] - 60, m[3] + 1.5, 6, 40, M6(mat('#4a90c2'), mat('#4a90c2')));
      const sign = new T.Mesh(new T.PlaneGeometry(240, 34), mallSign);
      sign.position.set((m[0] + m[2]) / 2, 66, m[3] + 2);
      scene.add(sign);
    } else if (b.type === 'trocadero') {
      // palais de Chaillot : pierre claire, toits en terrasse
      const wall = M6(WALLS.haussmann[1], mat('#cfc6b3'));
      for (const r of b.troca.wings) addBox(r[0], r[1], r[2], r[3], 0, 6 * FLOOR, wall, BAY, FLOOR, true);
      const [bx0, bz0, bx1, bz1] = b.troca.basin;
      addBox(bx0 - 6, bz0 - 6, bx1 + 6, bz1 + 6, 0, 7, M6(mat('#bfb6a3'), mat('#cfc6b3')));
      addBox(bx0, bz0, bx1, bz1, 7, 0.5, M6(mat('#4a90c2'), mat('#4a90c2')));
      // jets d'eau des fontaines de Varsovie
      for (let z = bz0 + 30; z < bz1 - 20; z += 45)
        for (const dx of [-30, 0, 30]) {
          const jx = (bx0 + bx1) / 2 + dx;
          addBox(jx - 2, z - 2, jx + 2, z + 2, 7, dx ? 22 : 38, M6(mat('#fff'), mat('#fff')));
        }
    } else if (b.type === 'place') {
      const [cx, cz] = b.statue;
      addBox(cx - 22, cz - 22, cx + 22, cz + 22, 0, 18, M6(mat('#bfb6a3'), mat('#cfc6b3')));
      const col = new T.Mesh(new T.CylinderGeometry(6, 7, 70, 12), mat('#d8d0bf'));
      col.position.set(cx, 53, cz);
      col.castShadow = true;
      scene.add(col);
      const fig = new T.Mesh(new T.ConeGeometry(7, 22, 10), mat('#4f7a6a'));
      fig.position.set(cx, 99, cz);
      fig.castShadow = true;
      scene.add(fig);
      const hd = new T.Mesh(new T.SphereGeometry(4, 10, 8), mat('#4f7a6a'));
      hd.position.set(cx, 113, cz);
      scene.add(hd);
      const fl = new T.Mesh(box(1, 10, 14), mat('#4f7a6a'));
      fl.position.set(cx + 6, 118, cz);
      scene.add(fl);
    } else if (b.type === 'parc') {
      const [cx, cz] = b.eif;
      const lat = new T.MeshLambertMaterial({
        map: texLat,
        transparent: true,
        alphaTest: 0.4,
        side: T.DoubleSide,
        color: 0xb08a62,
      });
      const up = new T.Vector3(0, 1, 0);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const A = new T.Vector3(cx + sx * 100, 0, cz + sz * 100),
            B = new T.Vector3(cx + sx * 44, 178, cz + sz * 44),
            d = B.clone().sub(A),
            len = d.length();
          const leg = new T.Mesh(new T.CylinderGeometry(10, 22, len, 4, 1, true), lat);
          leg.position.copy(A).add(B).multiplyScalar(0.5);
          leg.quaternion.setFromUnitVectors(up, d.normalize());
          leg.castShadow = true;
          scene.add(leg);
        }
      const pl1 = new T.Mesh(box(116, 10, 116), mat('#6b4f36'));
      pl1.position.set(cx, 182, cz);
      pl1.castShadow = true;
      scene.add(pl1);
      const f2 = new T.Mesh(new T.CylinderGeometry(27 * 1.414, 52 * 1.414, 170, 4, 1, true), lat);
      f2.rotation.y = PI / 4;
      f2.position.set(cx, 272, cz);
      f2.castShadow = true;
      scene.add(f2);
      const pl2 = new T.Mesh(box(62, 8, 62), mat('#6b4f36'));
      pl2.position.set(cx, 358, cz);
      scene.add(pl2);
      const f3 = new T.Mesh(new T.CylinderGeometry(7 * 1.414, 27 * 1.414, 230, 4, 1, true), lat);
      f3.rotation.y = PI / 4;
      f3.position.set(cx, 477, cz);
      f3.castShadow = true;
      scene.add(f3);
      const tp = new T.Mesh(box(16, 14, 16), mat('#6b4f36'));
      tp.position.set(cx, 598, cz);
      scene.add(tp);
      const sp = new T.Mesh(new T.CylinderGeometry(1.2, 2.4, 50, 6), mat('#555'));
      sp.position.set(cx, 630, cz);
      scene.add(sp);
    }
  }
for (const [i, j] of ROUNDS) {
  const m = new T.Mesh(new T.CylinderGeometry(19, 20, 3, 24), mat('#5f9e48'));
  m.position.set(RC(i), 1.5, RC(j));
  m.receiveShadow = true;
  scene.add(m);
  const f = new T.Mesh(new T.SphereGeometry(5, 8, 6), mat('#e84393'));
  f.position.set(RC(i), 5, RC(j));
  scene.add(f);
}
// Arbres, cheminées, paraboles : des milliers d'instances sur toute la carte, dessinées deux fois par image
// (vue et ombres). Au-delà du brouillard elles sont invisibles : on n'envoie au GPU que celles à portée,
// recalculées quand la caméra a assez bougé.
const NEAR_R = 3200, // fin du brouillard (2 900) plus une marge
  NEAR_STEP = 250,
  nearSets = [];
let nearX = Infinity,
  nearZ = Infinity;
function nearOnly(mesh, r = NEAR_R) {
  const n = mesh.count,
    all = mesh.instanceMatrix.array.slice(0, n * 16),
    col = mesh.instanceColor?.array.slice(0, n * 3);
  mesh.frustumCulled = false; // la sphère englobante couvrirait toute la ville
  nearSets.push({ mesh, all, col, n, r2: r * r });
}
/** À chaque image, avec la position de la caméra. */
function cullStatic(x, z) {
  if (Math.hypot(x - nearX, z - nearZ) < NEAR_STEP) return;
  nearX = x;
  nearZ = z;
  cullTiles(x, z, NEAR_R);
  for (const { mesh, all, col, n, r2 } of nearSets) {
    const m = mesh.instanceMatrix,
      c = mesh.instanceColor;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const dx = all[i * 16 + 12] - x,
        dz = all[i * 16 + 14] - z;
      if (dx * dx + dz * dz > r2) continue;
      m.array.set(all.subarray(i * 16, i * 16 + 16), k * 16);
      if (c) c.array.set(col.subarray(i * 3, i * 3 + 3), k * 3);
      k++;
    }
    mesh.count = k;
    m.clearUpdateRanges();
    m.addUpdateRange(0, k * 16);
    m.needsUpdate = true;
    if (c) {
      c.clearUpdateRanges();
      c.addUpdateRange(0, k * 3);
      c.needsUpdate = true;
    }
  }
}
{
  const M4 = new T.Matrix4(),
    Q = new T.Quaternion(),
    Sv = new T.Vector3(),
    Pv = new T.Vector3(),
    Cc = new T.Color();
  const trunk = new T.InstancedMesh(
    new T.CylinderGeometry(1.6, 2.2, 16, 6).translate(0, 8, 0),
    mat('#6b4a2e'),
    allTrees.length,
  );
  const crown = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ color: 0xffffff }),
    allTrees.length,
  );
  allTrees.forEach((t, i) => {
    const base = t[3] || 0,
      tall = t[4] || 16;
    M4.makeScale(1, tall / 16, 1).setPosition(t[0], base, t[1]);
    trunk.setMatrixAt(i, M4);
    const r = t[2] * 1.15;
    Pv.set(t[0], base + tall - 1 + r * 0.75, t[1]);
    Sv.set(r, r * 0.85, r);
    M4.compose(Pv, Q, Sv);
    crown.setMatrixAt(i, M4);
    Cc.setHSL(0.27 + Math.random() * 0.06, 0.45, 0.3 + Math.random() * 0.1);
    crown.setColorAt(i, Cc);
  });
  trunk.castShadow = true;
  crown.receiveShadow = true;
  // ombre des feuillages : une copie à 20 faces, vue du seul soleil (calque 1, comme le décor fusionné) et
  // limitée aux arbres proches, la caméra d'ombre ne couvrant que 750 unités autour du joueur
  const crownShadow = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial(),
    allTrees.length,
  );
  crownShadow.instanceMatrix.array.set(crown.instanceMatrix.array);
  crownShadow.castShadow = true;
  crownShadow.layers.set(1);
  scene.add(trunk, crown, crownShadow);
  nearOnly(crownShadow, 1500);
  const ch = new T.InstancedMesh(
    new T.BoxGeometry(9, 14, 6).translate(0, 7, 0),
    mat('#a5553b'),
    chims.length,
  );
  chims.forEach((c, i) => {
    M4.makeTranslation(c[0], c[2], c[1]);
    ch.setMatrixAt(i, M4);
  });
  ch.castShadow = true;
  scene.add(ch);
  const di = new T.InstancedMesh(
    new T.CylinderGeometry(4.5, 4.5, 1, 10).rotateZ(0.5).translate(0, 4, 0),
    mat('#f2f2f2'),
    dishes.length,
  );
  dishes.forEach((d, i) => {
    M4.makeTranslation(d[0], d[1], d[2]);
    di.setMatrixAt(i, M4);
  });
  scene.add(di);
  for (const m of [trunk, crown, ch, di]) nearOnly(m);
}
/* drapeau tricolore au-dessus de l'entrée du commissariat */
{
  const pole = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 60, 6).translate(0, 30, 0), mat('#d9d9d9'));
  pole.position.set(POLICE_DOOR.x + 30, 140, POLICE_DOOR.y - 50);
  scene.add(pole);
  ['#1d3f8f', '#f5f5f5', '#d62828'].forEach((c, i) => {
    const f = new T.Mesh(box(8, 16, 0.6), mat(c));
    f.position.set(POLICE_DOOR.x + 34.5 + i * 8, 190, POLICE_DOOR.y - 50);
    scene.add(f);
  });
}
/* radars */
const LIMTEX = {};
const limPool = (l) =>
  LIMTEX[l] ||
  (LIMTEX[l] = new BillboardPool(
    ctex(64, 64, (g) => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(32, 32, 30, 0, TAU);
      g.fill();
      g.strokeStyle = '#d62828';
      g.lineWidth = 8;
      g.beginPath();
      g.arc(32, 32, 26, 0, TAU);
      g.stroke();
      g.fillStyle = '#111';
      g.font = 'bold 26px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(l, 32, 34);
    }),
    RADARS.length,
  ));
for (const r of RADARS) {
  const bx = r.ax === 'h' ? r.x : r.x + r.off,
    bz = r.ax === 'h' ? r.y + r.off : r.y;
  const pole = new T.Mesh(new T.CylinderGeometry(1.2, 1.2, 24, 6), mat('#777'));
  pole.position.set(bx, 12, bz);
  scene.add(pole);
  const bx3 = new T.Mesh(box(11, 12, 11), mat('#4b4f57'));
  bx3.position.set(bx, 28, bz);
  bx3.castShadow = true;
  scene.add(bx3);
  limPool(r.lim).put(r.ax === 'h' ? bx - 26 : bx, 32, r.ax === 'h' ? bz : bz - 26, 14);
}
for (const p of Object.values(LIMTEX)) p.end();
// panneau « Contrôle radar » 200 m avant chaque radar, sur le terre-plein central (aucune bretelle ne le
// coupe), tourné vers les conducteurs qui arrivent
const radarSignMat = new T.MeshLambertMaterial({
  map: ctex(128, 96, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 128, 96);
    g.strokeStyle = '#111';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 118, 86);
    // pictogramme : un boîtier de radar et son objectif
    g.fillStyle = '#111';
    g.fillRect(46, 14, 36, 24);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(64, 26, 7, 0, TAU);
    g.fill();
    g.fillStyle = '#111';
    g.font = 'bold 19px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CONTRÔLE', 64, 56);
    g.fillText('RADAR', 64, 76);
  }),
});
for (const r of RADARS) {
  const sx = r.x - r.dir * RADAR_SIGN,
    sz = r.y - LANES[1], // axe du périph, au milieu du terre-plein
    base = dipDepth(sx, sz);
  const pole = new T.Mesh(new T.CylinderGeometry(1.2, 1.2, 54, 6), mat('#777'));
  pole.position.set(sx, base + 27, sz);
  scene.add(pole);
  const panel = new T.Mesh(new T.PlaneGeometry(36, 27), radarSignMat);
  panel.position.set(sx - r.dir * 1.5, base + 54, sz);
  panel.rotation.y = -r.dir * (PI / 2);
  scene.add(panel);
}
/* devantures */
// enseignes et stores : un atlas par type, pour qu'ils partagent un seul matériau et soient fusionnés
// (une texture par boutique coûtait deux appels de dessin par devanture)
const KINDS = Object.keys(SHOPSTYLE),
  ACOLS = 4,
  AROWS = Math.ceil(KINDS.length / ACOLS);
function atlas(cw, ch, draw) {
  return ctex(cw * ACOLS, ch * AROWS, (g) =>
    KINDS.forEach((k, i) => {
      g.save();
      g.translate((i % ACOLS) * cw, Math.floor(i / ACOLS) * ch);
      draw(g, cw, ch, k, SHOPSTYLE[k]);
      g.restore();
    }),
  );
}
/** Recadre les UV d'une géométrie sur la case du type k dans l'atlas (marge contre les fuites de couleur). */
function atlasUV(geo, k) {
  const i = KINDS.indexOf(k),
    col = i % ACOLS,
    row = Math.floor(i / ACOLS),
    uv = geo.attributes.uv;
  for (let n = 0; n < uv.count; n++)
    uv.setXY(n, (col + 0.01 + uv.getX(n) * 0.98) / ACOLS, 1 - (row + 1 - (0.02 + uv.getY(n) * 0.96)) / AROWS);
  return geo;
}
const signMat = new T.MeshBasicMaterial({
  map: atlas(256, 60, (g, w, h, k, st) => {
    g.fillStyle = st.c;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = st.c2;
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = k === 'garage' ? '#222' : '#fff';
    g.font = '38px Anton, Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(st.t, w / 2, h / 2 + 2, w - 16);
  }),
});
const awningMat = new T.MeshLambertMaterial({
  map: atlas(64, 16, (g, w, h, k, st) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? st.c2 : st.c;
      g.fillRect(i * 8, 0, 8, h);
    }
  }),
});
// halo jaune devant chaque entrée (boutique, métro, Notre-Dame), animé à chaque image (entities3d.js) :
// un anneau au sol et une colonne qui s'efface vers le haut, en une seule forme pour un seul appel de dessin
const haloMat = (opacity) =>
  new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    side: T.DoubleSide,
    depthWrite: false,
  });
const HALO_H = 46;
// partout où la touche E fait entrer : boutiques, bouches de métro, portail de Notre-Dame et sa sortie
const ENTRANCES = [
  ...[...SHOPS, ...STATIONS].map((s) => ({ x: s.dx, y: s.dy, door: s })),
  ...GUINGUETTES.map((s) => ({ x: s.dx, y: s.dy, h: LOW_Y, door: s })),
  { x: PORTAL.x, y: PORTAL.y, door: 'in' },
  { x: DOOR.x, y: DOOR.y, door: 'out' },
  ...Object.values(HOME_SITES).map((h) => ({ x: h.door.x, y: h.door.y, door: 'home:' + h.kind })),
];
function haloGeometry() {
  const ring = new T.RingGeometry(7, 10.5, 28).rotateX(-PI / 2),
    column = new T.CylinderGeometry(9.5, 10.5, HALO_H, 28, 4, true).translate(0, HALO_H / 2, 0);
  // couleur RGBA par sommet : l'opacité de la colonne baisse avec la hauteur
  const paint = (g, alpha) => {
    const pos = g.attributes.position,
      c = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) c.set([1, 0.82, 0.25, alpha(pos.getY(i))], i * 4);
    g.setAttribute('color', new T.BufferAttribute(c, 4));
  };
  paint(ring, () => 1);
  paint(column, (y) => 0.5 * (1 - y / HALO_H) ** 2);
  return mergeGeometries([ring, column]);
}
const HALO = haloGeometry(),
  entranceHalos = {
    near: new InstancePool(HALO, haloMat(1), 1, { shadow: false }),
    far: new InstancePool(HALO, haloMat(0.6), ENTRANCES.length + 8, { shadow: false }), // + meubles de l'appartement
  };
for (const s of SHOPS) {
  const I = s.b.in;
  let x,
    z,
    nx = 0,
    nz = 0;
  if (s.kind === 'armurerie') {
    x = s.b.cite.shop[0];
    z = s.dy;
    nx = -1;
  } else if (s.side === 'S') {
    x = s.dx;
    z = I.y1;
    nz = 1;
  } else if (s.side === 'N') {
    x = s.dx;
    z = I.y0;
    nz = -1;
  } else if (s.side === 'W') {
    x = I.x0;
    z = s.dy;
    nx = -1;
  } else {
    x = I.x1;
    z = s.dy;
    nx = 1;
  }
  const th = Math.atan2(nx, nz);
  if (s.kind === 'bonneteau') {
    // table en carton du bonneteur, trois cartes posées dessus
    const tx = s.dx + nx * 14,
      tz = s.dy + nz * 14;
    const table = new T.Mesh(box(16, 9, 10), mat('#b08850'));
    table.position.set(tx, 4.5, tz);
    table.rotation.y = th;
    table.castShadow = true;
    scene.add(table);
    for (const k of [-1, 0, 1]) {
      const card = new T.Mesh(box(3, 0.3, 4.4), mat(k ? '#1d3f8f' : '#f5f5f5'));
      card.position.set(tx + nz * k * 4.5, 9.2, tz - nx * k * 4.5);
      card.rotation.y = th;
      scene.add(card);
    }
  } else {
    const sign = new T.Mesh(atlasUV(new T.PlaneGeometry(64, 15), s.kind), signMat);
    // devant le bandeau de façade (qui dépasse de 1,2) : sinon l'enseigne disparaît dans le mur
    sign.position.set(x + nx * 2.2, 47, z + nz * 2.2);
    sign.rotation.y = th;
    scene.add(sign);
    const aw = new T.Mesh(atlasUV(box(52, 2.5, 12).clone(), s.kind), awningMat);
    aw.position.set(x + nx * 6, 37, z + nz * 6);
    aw.rotation.y = th;
    aw.castShadow = true;
    scene.add(aw);
    const door = new T.Mesh(new T.PlaneGeometry(18, 34), mat('#2a2f36'));
    door.position.set(x + nx * 1.6, 17, z + nz * 1.6);
    door.rotation.y = th;
    scene.add(door);
  }
  if (s.kind === 'tabac') {
    const d = new T.Mesh(
      new T.PlaneGeometry(12, 12).rotateZ(PI / 4).scale(1, 1.6, 1),
      new T.MeshBasicMaterial({ color: 0xd62828, side: T.DoubleSide }),
    );
    d.position.set(x + nx * 11, 66, z + nz * 11);
    d.rotation.y = th + PI / 2;
    scene.add(d);
  }
}

/* immeubles des appartements : porte cochère en bois, porte du garage, plaque de laiton */
for (const h of Object.values(HOME_SITES)) {
  const { nx, ny } = h.n,
    th = Math.atan2(nx, ny),
    at = (p, d, w, hh, y, m) => {
      const o = new T.Mesh(new T.PlaneGeometry(w, hh), m);
      o.position.set(p.x + nx * d, y + hh / 2, p.y + ny * d);
      o.rotation.y = th;
      scene.add(o);
    };
  at(h.facade, 1.4, 52, 66, 0, mat('#d9cfbd')); // encadrement de pierre
  at(h.facade, 1.6, 44, 60, 0, mat('#24402f')); // porte cochère vert sapin
  at(h.facade, 1.7, 1.2, 58, 0, mat('#14251b'));
  at({ x: h.facade.x + nx * 0 + ny * 30, y: h.facade.y + ny * 0 - nx * 30 }, 1.8, 6, 4, 30, mat('#c9a227'));
  at(h.garageFacade, 1.4, 50, 42, 0, mat('#d9cfbd'));
  at(h.garageFacade, 1.6, 44, 38, 0, mat('#6d7277')); // porte de garage en tôle
  for (let y = 4; y < 38; y += 5) at(h.garageFacade, 1.7, 44, 0.8, y, mat('#4f5357'));
}

/* mobilier urbain (lampadaires, colonnes Morris, fontaines Wallace, métro...) */
buildProps(scene);

/* intérieur de Notre-Dame, hors de la carte */
const { vaults: ndVaults } = buildNotreDame(scene, occluders);

/* fusion de tout le décor statique (un maillage par matériau) */
const cityStats = mergeStatic(
  scene,
  scene.children.filter((o) => !existing.has(o)),
);

export { ENTRANCES, WINDOW_MATS, cityStats, cullStatic, entranceHalos, ndVaults, occluders, waterTex };
