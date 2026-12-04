// Construction de la ville en 3D (statique, exécutée une fois au chargement).
import * as T from 'three';
import { withCtx } from '../../core/canvas.js';
import { PI, TAU, mulberry } from '../../core/utils.js';
import { drawBlock, drawRoads, drawShopFront, drawStreetDetails } from '../draw2d.js';
import { box, ctex, mat, scene, worldUV } from './engine.js';
import { seeThrough } from './seeThrough.js';
import { BillboardPool, InstancePool } from './instancing.js';
import { mergeStatic } from './staticMerge.js';
import { blocks } from '../../world/city.js';
import { HALF_ROAD, RC, WORLD } from '../../world/layout.js';
import { POLICE_DOOR, RADARS, ROUNDS, SHOPS, SHOPSTYLE } from '../../world/places.js';
import { buildProps } from './props3d.js';
import { buildFacades } from './facades.js';
import { BAY, FLOOR, parcelsOf, streetSides } from '../../world/buildings.js';

// tout ce qui est ajouté à la scène à partir d'ici est statique et sera fusionné à la fin du fichier
const existing = new Set(scene.children);

// Toits (1 m ~ 14 unités) ; la hauteur des immeubles vient de world/buildings.js
const ROOF_H = 30,
  ROOF_INSET = 6, // le toit commence un peu en retrait de la façade
  ROOF_SLOPE = 9; // retrait du haut des pans du toit mansardé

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
  const GS = 4096,
    gk = GS / WORLD;
  const gtex = ctex(GS, GS, (g) => {
    g.scale(gk, gk);
    withCtx(g, () => {
      g.fillStyle = '#3c3d42';
      g.fillRect(0, 0, WORLD, WORLD);
      drawStreetDetails(); // asphalte, caniveaux, bouches d'égout
      for (const row of blocks) for (const b of row) drawBlock(b);
      for (const s of SHOPS) drawShopFront(s);
      drawRoads(-200, -200, WORLD + 200, WORLD + 200);
    });
  });
  const ground = new T.Mesh(new T.PlaneGeometry(WORLD, WORLD), new T.MeshLambertMaterial({ map: gtex }));
  ground.rotation.x = -PI / 2;
  ground.position.set(WORLD / 2, 0, WORLD / 2);
  ground.receiveShadow = true;
  scene.add(ground);
  const outer = new T.Mesh(new T.PlaneGeometry(30000, 30000), mat('#56664a'));
  outer.rotation.x = -PI / 2;
  outer.position.set(WORLD / 2, -1, WORLD / 2);
  scene.add(outer);
}

/* ville */
// zone industrielle : peu de matériaux partagés (chaque matériau coûte un appel de dessin après fusion)
const mGlass = mat('#7f9fb3'),
  mDock = mat('#4a4f55'),
  mChimney = mat('#8e3f2b'),
  mHvac = mat('#a3a9b0');
const mShed = mat('#8a9199'),
  mShedRust = mat('#9a5a40'),
  mShedTop = mat('#6d737a'),
  mCont = ['#1d6fa5', '#b83b2e', '#2e8b57', '#d9a21b'].map((c) => mat(c));
const chims = [],
  dishes = [],
  allTrees = [];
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
        addBox(p.x0, p.y0, p.x1, p.y1, 0, p.h, mats, BAY, FLOOR, true, null, (p.bays % 2) / 2);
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
            addBox(...r, 0, FLOOR, M6(mPlinth, mPlinth), BAY, FLOOR / 2);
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
    M4.makeTranslation(t[0], 0, t[1]);
    trunk.setMatrixAt(i, M4);
    const r = t[2] * 1.15;
    Pv.set(t[0], 15 + r * 0.75, t[1]);
    Sv.set(r, r * 0.85, r);
    M4.compose(Pv, Q, Sv);
    crown.setMatrixAt(i, M4);
    Cc.setHSL(0.27 + Math.random() * 0.06, 0.45, 0.3 + Math.random() * 0.1);
    crown.setColorAt(i, Cc);
  });
  trunk.castShadow = crown.castShadow = true;
  crown.receiveShadow = true;
  scene.add(trunk, crown);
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
  const bx = r.ax === 'h' ? r.x : r.x + HALF_ROAD + 10,
    bz = r.ax === 'h' ? r.y + HALF_ROAD + 10 : r.y;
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
// anneaux jaunes devant les boutiques, animés à chaque image (entities3d.js) : le plus proche est opaque
const ringMat = (opacity) =>
  new T.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity,
    side: T.DoubleSide,
    depthWrite: false,
  });
const RING = new T.RingGeometry(7, 10.5, 28).rotateX(-PI / 2),
  shopRings = {
    near: new InstancePool(RING, ringMat(1), 1, { shadow: false }),
    far: new InstancePool(RING, ringMat(0.6), SHOPS.length, { shadow: false }),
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
    sign.position.set(x + nx * 2.2, 31, z + nz * 2.2);
    sign.rotation.y = th;
    scene.add(sign);
    const aw = new T.Mesh(atlasUV(box(52, 2.5, 12).clone(), s.kind), awningMat);
    aw.position.set(x + nx * 6, 19, z + nz * 6);
    aw.rotation.y = th;
    aw.castShadow = true;
    scene.add(aw);
    const door = new T.Mesh(new T.PlaneGeometry(13, 18), mat('#2a2f36'));
    door.position.set(x + nx * 1.6, 9, z + nz * 1.6);
    door.rotation.y = th;
    scene.add(door);
  }
  if (s.kind === 'tabac') {
    const d = new T.Mesh(
      new T.PlaneGeometry(12, 12).rotateZ(PI / 4).scale(1, 1.6, 1),
      new T.MeshBasicMaterial({ color: 0xd62828, side: T.DoubleSide }),
    );
    d.position.set(x + nx * 11, 46, z + nz * 11);
    d.rotation.y = th + PI / 2;
    scene.add(d);
  }
}

/* mobilier urbain (lampadaires, colonnes Morris, fontaines Wallace, métro...) */
buildProps(scene);

/* fusion de tout le décor statique (un maillage par matériau) */
const cityStats = mergeStatic(
  scene,
  scene.children.filter((o) => !existing.has(o)),
);

export { cityStats, occluders, shopRings };
