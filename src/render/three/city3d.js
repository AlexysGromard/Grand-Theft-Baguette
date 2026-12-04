// Construction de la ville en 3D (statique, exécutée une fois au chargement).
import * as T from 'three';
import { withCtx } from '../../core/canvas.js';
import { PI, TAU } from '../../core/utils.js';
import {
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
import { mergeStatic } from './staticMerge.js';
import { FOUNTAIN, blocks } from '../../world/city.js';
import { CELL, RC, SEG, WORLD } from '../../world/layout.js';
import {
  AXIS,
  LANES,
  MEDIAN,
  PERIPH_HI,
  PERIPH_LO,
  PORTES,
  ROAD,
  isRing,
  ringNearest,
  ringPoint,
} from '../../world/periph.js';
import { BRIDGES, PIER_HALF, RIVER, RIVER_MID, WATER_DEPTH, bridgePiers } from '../../world/seine.js';
import { LOW_Y, OPENING, RAMPS, RAMP_LEN, STRIPS, WATER_Y } from '../../world/quais.js';
import { ARC, ARC_PIERS, AVENUE, ETOILE_C } from '../../world/etoile.js';
import { RADARS, ROUNDS, SHOPS, SHOPSTYLE } from '../../world/places.js';
import { buildProps } from './props3d.js';
import { buildHaussmannFacades } from './facades.js';

// tout ce qui est ajouté à la scène à partir d'ici est statique et sera fusionné à la fin du fichier
const existing = new Set(scene.children);

// Hauteurs (1 m ~ 14 unités) : immeuble haussmannien ~16 m de façade + toit en zinc
const HAUS_H = 225,
  ROOF_H = 30,
  ROOF_INSET = 6, // le toit commence un peu en retrait de la façade
  ROOF_SLOPE = 9; // retrait du haut des pans du toit mansardé

const FAR_X = 14000; // la Seine et la campagne filent au-delà de la ville, jusqu'au brouillard

/* textures */
const texHaus = ctex(
  64,
  256,
  (g, w, h) => {
    g.fillStyle = '#e6d6b4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
    const fl = h / 6;
    for (let i = 0; i < 5; i++) {
      const y0 = i * fl;
      g.fillStyle = '#fff8ea';
      g.fillRect(18, y0 + 7, 28, fl - 12);
      g.fillStyle = '#4d5b6a';
      g.fillRect(21, y0 + 10, 22, fl - 16);
      g.fillStyle = '#e6d6b4';
      g.fillRect(31, y0 + 10, 2, fl - 16);
      if (i === 1 || i === 4) {
        g.fillStyle = '#1d1d1d';
        g.fillRect(0, y0 + fl - 7, w, 3);
        for (let x = 0; x < w; x += 4) g.fillRect(x, y0 + fl - 13, 1, 6);
      }
    }
    const y0 = 5 * fl;
    g.fillStyle = '#cdb890';
    g.fillRect(0, y0, w, fl);
    g.fillStyle = '#2f353b';
    g.fillRect(8, y0 + 9, 48, fl - 9);
    g.fillStyle = '#b8a47e';
    g.fillRect(0, y0, w, 4);
  },
  true,
);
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
const mHausWall = new T.MeshLambertMaterial({ map: texHaus }),
  mHausTop = mat('#8a929d'),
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
function addBox(x0, z0, x1, z1, y0, h, mats, tu, tv, occ, slope) {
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
  if (tu) worldUV(geo, tu, tv);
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
  for (const s of STRIPS) {
    // le quai bas lui-même, pavé, dans la ville ; au-delà, la Seine reprend toute la largeur
    const [lz0, lz1] = [s.y0, s.y1];
    addBox(0, lz0, WORLD, lz1, LOW_Y - 8, 8, M6(mat('#bfb6a3'), mat('#a89f8a')));
    const edge = s.bank === 'N' ? s.y1 : s.y0;
    addBox(x0, edge - 2, x1, edge + 2, -WATER_DEPTH - 2, WATER_DEPTH + LOW_Y + 2, stone);
  }
  // rampes : un plan incliné du quai haut au quai bas
  for (const r of RAMPS) {
    const s = r.strip,
      len = Math.hypot(RAMP_LEN, LOW_Y),
      ramp = new T.Mesh(box(len, 4, s.y1 - s.y0), mat('#a89f8a'));
    ramp.position.set((r.x0 + r.x1) / 2, LOW_Y / 2 - 2, (s.y0 + s.y1) / 2);
    ramp.rotation.z = -r.dir * Math.atan2(-LOW_Y, RAMP_LEN); // le côté du haut de la rampe reste au niveau de la rue
    ramp.receiveShadow = true;
    scene.add(ramp);
  }
  // parapets des quais, ouverts au débouché des ponts et en haut des rampes
  const gaps = [
    ...BRIDGES.map((br) => [br.x - br.half, br.x + br.half]),
    ...RAMPS.map((r) => (r.dir > 0 ? [r.top, r.top + OPENING] : [r.top - OPENING, r.top])),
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
  // bouquinistes : leurs boîtes vertes posées sur le parapet des quais hauts
  const green = M6(mat('#2f5d3a'), mat('#2f5d3a'));
  for (let x = 700; x < WORLD - 700; x += 95) {
    if (gaps.some(([a, b]) => x > a - 40 && x < b + 40)) continue;
    addBox(x - 13, RIVER.y0 - 12, x + 13, RIVER.y0 - 4, 0, 16, green);
    addBox(x - 13, RIVER.y1 + 4, x + 13, RIVER.y1 + 12, 0, 16, green);
  }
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

/* le périphérique : glissières en béton, lampadaires sur le terre-plein, portiques avant les portes */
{
  const concrete = M6(mConc, mConcTop),
    post = M6(mat('#555'), mat('#555')),
    lamp = M6(mat('#fff'), mat('#555'));
  for (const row of blocks)
    for (const b of row) {
      if (!isRing(b.bx, b.by)) continue;
      for (const r of b.solids) if (r.wall) addBox(r.x0, r.y0, r.x1, r.y1, 0, 11, concrete, 32, 11);
      // lampadaires doubles au milieu des côtés droits (pas dans les coins)
      const horiz = b.by === PERIPH_LO || b.by === PERIPH_HI,
        vert = b.bx === PERIPH_LO || b.bx === PERIPH_HI;
      if (horiz && vert) continue;
      const cx = (b.x0 + b.x1) / 2,
        cy = (b.y0 + b.y1) / 2;
      for (const t of [-200, 0, 200]) {
        const [x, z] = horiz ? [cx + t, cy] : [cx, cy + t];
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
    // un portique par sens, 300 avant le carrefour, au-dessus de ses trois voies
    for (const dir of [1, -1]) {
      const q = ringPoint(at.s - dir * 300, dir * LANES[1]),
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
const chims = [],
  dishes = [],
  allTrees = [];
for (const row of blocks)
  for (const b of row) {
    const I = b.in;
    for (const t of b.trees) allTrees.push(t);
    for (const t of b.ptrees) allTrees.push(t);
    if (b.type === 'haus') {
      const cI = 110,
        S = ROOF_SLOPE;
      // anneau de 4 ailes autour de la cour ; toit mansardé : pentes côté rue et côté cour (et aux angles
      // extérieurs pour les ailes nord et sud), pas aux jonctions entre ailes
      for (const [w, slope] of [
        [[I.x0, I.y0, I.x1, I.y0 + cI], { x0: S, x1: S, z0: S, z1: S }],
        [[I.x0, I.y1 - cI, I.x1, I.y1], { x0: S, x1: S, z0: S, z1: S }],
        [[I.x0, I.y0 + cI, I.x0 + cI, I.y1 - cI], { x0: S, x1: S }],
        [[I.x1 - cI, I.y0 + cI, I.x1, I.y1 - cI], { x0: S, x1: S }],
      ]) {
        addBox(w[0], w[1], w[2], w[3], 0, HAUS_H, M6(mHausWall, mHausTop), 40, HAUS_H, true);
        addBox(
          w[0] + ROOF_INSET,
          w[1] + ROOF_INSET,
          w[2] - ROOF_INSET,
          w[3] - ROOF_INSET,
          HAUS_H,
          ROOF_H,
          M6(mZinc, mZincTop),
          40,
          ROOF_H,
          true,
          slope,
        );
      }
      buildHaussmannFacades(scene, b, { wallH: HAUS_H, roofInset: ROOF_INSET, slope: S });
      // cheminées : seulement sur le plat du toit (pas au bord, au-dessus des pentes du mansard)
      const flat = ROOF_INSET + ROOF_SLOPE + 3;
      b.chim.forEach((c, i) => {
        const edge = Math.min(c[0] - I.x0, I.x1 - c[0], c[1] - I.y0, I.y1 - c[1]);
        if (i % 2 === 0 && edge > flat) chims.push(c);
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
      const wall = M6(mHausWall, mat('#cfc6b3'));
      for (const r of b.troca.wings) addBox(r[0], r[1], r[2], r[3], 0, HAUS_H, wall, 40, HAUS_H, true);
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
    M4.makeTranslation(c[0], HAUS_H + ROOF_H, c[1]);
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
/* radars */
const LIMTEX = {};
const limMat = (l) =>
  LIMTEX[l] ||
  (LIMTEX[l] = new T.SpriteMaterial({
    map: ctex(64, 64, (g) => {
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
  }));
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
  const sp = new T.Sprite(limMat(r.lim));
  sp.scale.set(14, 14, 1);
  sp.position.set(r.ax === 'h' ? bx - 26 : bx, 32, r.ax === 'h' ? bz : bz - 26);
  scene.add(sp);
}
/* devantures */
const shopRings = [];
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
  const th = Math.atan2(nx, nz),
    st = SHOPSTYLE[s.kind];
  const sign = new T.Mesh(
    new T.PlaneGeometry(64, 15),
    new T.MeshBasicMaterial({
      map: ctex(256, 60, (g, w, h) => {
        g.fillStyle = st.c;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = st.c2;
        g.lineWidth = 6;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = s.kind === 'garage' ? '#222' : '#fff';
        g.font = '38px Anton, Impact, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(st.t, w / 2, h / 2 + 2);
      }),
    }),
  );
  sign.position.set(x + nx * 0.8, 31, z + nz * 0.8);
  sign.rotation.y = th;
  scene.add(sign);
  const aw = new T.Mesh(
    box(52, 2.5, 12),
    new T.MeshLambertMaterial({
      map: ctex(64, 16, (g, w, h) => {
        for (let i = 0; i < 8; i++) {
          g.fillStyle = i % 2 ? st.c2 : st.c;
          g.fillRect(i * 8, 0, 8, h);
        }
      }),
    }),
  );
  aw.position.set(x + nx * 6, 19, z + nz * 6);
  aw.rotation.y = th;
  aw.castShadow = true;
  scene.add(aw);
  const door = new T.Mesh(new T.PlaneGeometry(13, 18), mat('#2a2f36'));
  door.position.set(x + nx * 0.6, 9, z + nz * 0.6);
  door.rotation.y = th;
  scene.add(door);
  if (s.kind === 'tabac') {
    const d = new T.Mesh(
      new T.PlaneGeometry(12, 12).rotateZ(PI / 4).scale(1, 1.6, 1),
      new T.MeshBasicMaterial({ color: 0xd62828, side: T.DoubleSide }),
    );
    d.position.set(x + nx * 11, 46, z + nz * 11);
    d.rotation.y = th + PI / 2;
    scene.add(d);
  }
  const ring = new T.Mesh(
    new T.RingGeometry(7, 10.5, 28),
    new T.MeshBasicMaterial({
      color: 0xffd23f,
      transparent: true,
      opacity: 0.75,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -PI / 2;
  ring.position.set(s.dx, 0.8, s.dy);
  ring.userData.keep = true; // animé : pas fusionné
  scene.add(ring);
  shopRings.push([s, ring]);
}

/* mobilier urbain (lampadaires, colonnes Morris, fontaines Wallace, métro...) */
buildProps(scene);

/* fusion de tout le décor statique (un maillage par matériau) */
const cityStats = mergeStatic(
  scene,
  scene.children.filter((o) => !existing.has(o)),
);

export { cityStats, occluders, shopRings, waterTex };
