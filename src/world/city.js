// Génération des blocs de la ville et collisions avec le décor.
import { PI, clamp, hyp, mulberry } from '../core/utils.js';
import { BT, CELL, CHIC, CITE, CITE_AT, HALF_ROAD, NB, RC, SEG, SIDEWALK, WORLD, ZN } from './layout.js';
import { dipAt, isRing, onRamp, periphSolids } from './periph.js';
import { waterRects } from './seine.js';
import {
  accessSolids,
  aroundBarges,
  clampLow,
  levelAt,
  onBarge,
  openingAt,
  stripAt,
  stripSolids,
} from './quais.js';
import { bergesSolids } from './berges.js';
import { FLOOR, parcelsOf } from './buildings.js';
import { PEDESTRIAN, pedestrianRect, rectWalk } from './roads.js';
import { interiorSolids, offMap } from './interiors.js';
import { homeFront } from './homes.js';
import { palacePlan } from './louvre.js';
import { ARC_PIERS, AVENUE, AV_HALF, AV_ROAD, ETOILE_C, RO, blockShift } from './etoile.js';

// un tirage seedé par bloc : changer un quartier ne redistribue pas les arbres et les toits des autres
let R = null;
const rr = (a, b) => a + R() * (b - a);
const rpick = (a) => a[Math.floor(R() * a.length)];

const blocks = [];
const FOUNTAIN = 46; // demi-côté du bassin des jardins
const BOLLARD_SPAN = 69, // les potelets couvrent la chaussée, à 11 des trottoirs
  BOLLARD_STEP = 23; // 18 de passage entre deux : moins qu'une voiture, plus qu'un scooter
function perimPos(pr, s) {
  s = ((s % pr.P) + pr.P) % pr.P;
  if (s < pr.w) return [pr.x0 + s, pr.y0];
  s -= pr.w;
  if (s < pr.h) return [pr.x1, pr.y0 + s];
  s -= pr.h;
  if (s < pr.w) return [pr.x1 - s, pr.y1];
  s -= pr.w;
  return [pr.x0, pr.y1 - s];
}
function nearestS(pr, x, y) {
  const cx = clamp(x, pr.x0, pr.x1),
    cy = clamp(y, pr.y0, pr.y1);
  const dT = Math.abs(cy - pr.y0),
    dR = Math.abs(pr.x1 - cx),
    dB = Math.abs(pr.y1 - cy),
    dL = Math.abs(cx - pr.x0),
    m = Math.min(dT, dR, dB, dL);
  if (m === dT) return cx - pr.x0;
  if (m === dR) return pr.w + (cy - pr.y0);
  if (m === dB) return pr.w + pr.h + (pr.x1 - cx);
  return 2 * pr.w + pr.h + (pr.y1 - cy);
}
const inR = (x, y, r, m) => x > r[0] - m && x < r[2] + m && y > r[1] - m && y < r[3] + m;
const pointInList = (x, y, l, m) =>
  l.some((s) => x > s.x0 - m && x < s.x1 + m && y > s.y0 - m && y < s.y1 + m);
// hauteur des bâtiments, comme dessinés par city3d.js ; barre : celles des cités
const ROOFS = { hopital: 150, police: 140, garage: 75, barre: 270 };
const roofOf = (b) => (b.type === 'haus' ? 20 + Math.max(...parcelsOf(b).map((p) => p.h)) : ROOFS[b.type]);
function buildBlocks() {
  for (let by = 0; by < NB; by++) blocks.push([]);
  for (let by = 0; by < NB; by++)
    for (let bx = 0; bx < NB; bx++) {
      R = mulberry(1789 + bx * 7919 + by * 104729);
      const d = blockShift(bx, by), // pâtés rognés autour de l'Étoile et le long des Champs-Élysées
        x0 = bx * SEG + CELL + d.x0,
        y0 = by * SEG + CELL + d.y0,
        x1 = (bx + 1) * SEG + d.x1,
        y1 = (by + 1) * SEG + d.y1;
      const b = {
        bx,
        by,
        type: BT[by][bx],
        name: ZN[by][bx],
        x0,
        y0,
        x1,
        y1,
        solids: [],
        trees: [],
        ptrees: [],
      };
      const I = { x0: x0 + SIDEWALK, y0: y0 + SIDEWALK, x1: x1 - SIDEWALK, y1: y1 - SIDEWALK };
      b.in = I;
      const h = SIDEWALK / 2; // les passants marchent au milieu du trottoir
      const pr = { x0: x0 + h, y0: y0 + h, x1: x1 - h, y1: y1 - h };
      pr.w = pr.x1 - pr.x0;
      pr.h = pr.y1 - pr.y0;
      pr.P = 2 * (pr.w + pr.h);
      b.pr = pr;
      const t = b.type;
      if (t === 'haus' || t === 'hopital' || t === 'police' || t === 'garage') {
        b.solids.push({ x0: I.x0, y0: I.y0, x1: I.x1, y1: I.y1, top: roofOf(b) });
        b.roof = rpick(['#7d8794', '#87909c', '#747e8c', '#8f97a3']);
        b.cuts = [];
        for (let k = 0; k < 3; k++) b.cuts.push([rr(I.x0 + 70, I.x1 - 70), rr(I.y0 + 70, I.y1 - 70)]);
        b.chim = [];
        for (let k = 0; k < 30; k++) {
          const sd = Math.floor(R() * 4),
            u = rr(0.04, 0.96),
            d = rr(14, 96);
          let cx, cy;
          if (sd === 0) {
            cx = I.x0 + u * (I.x1 - I.x0);
            cy = I.y0 + d;
          } else if (sd === 1) {
            cx = I.x1 - d;
            cy = I.y0 + u * (I.y1 - I.y0);
          } else if (sd === 2) {
            cx = I.x0 + u * (I.x1 - I.x0);
            cy = I.y1 - d;
          } else {
            cx = I.x0 + d;
            cy = I.y0 + u * (I.y1 - I.y0);
          }
          b.chim.push([cx, cy, R() < 0.5 ? 1 : 0]);
        }
        b.chic = t === 'haus' && CHIC.has(bx + ',' + by);
        if (t === 'haus')
          for (let s = 50; s < pr.P - 20; s += b.chic ? 70 : 115) {
            if (R() < (b.chic ? 0.95 : 0.75)) {
              const q = perimPos(pr, s),
                size = rr(12, 17); // tirée même sans arbre : le reste de la rangée ne change pas
              if (!homeFront(b, q[0], q[1])) b.trees.push([q[0], q[1], size]);
            }
          }
      } else if (t === 'cite') {
        const L = CITE[CITE_AT[bx + ',' + by]](I.x0, I.y0, I.x1, I.y1);
        b.cite = L;
        for (const r of L.bars) b.solids.push({ x0: r[0], y0: r[1], x1: r[2], y1: r[3], top: ROOFS.barre });
        if (L.shop) b.solids.push({ x0: L.shop[0], y0: L.shop[1], x1: L.shop[2], y1: L.shop[3], top: 50 });
        b.dishes = [];
        for (const r of L.bars) {
          const n = Math.floor(((r[2] - r[0]) * (r[3] - r[1])) / 1500);
          for (let k = 0; k < n; k++) b.dishes.push([rr(r[0] + 7, r[2] - 7), rr(r[1] + 7, r[3] - 7)]);
        }
        b.graf = [];
        for (const r of L.bars) {
          for (let k = 0; k < 3; k++) {
            const sd = Math.floor(R() * 4);
            let gx, gy;
            if (sd === 0) {
              gx = rr(r[0] + 10, r[2] - 10);
              gy = r[1] - 5;
            } else if (sd === 1) {
              gx = r[2] + 5;
              gy = rr(r[1] + 10, r[3] - 10);
            } else if (sd === 2) {
              gx = rr(r[0] + 10, r[2] - 10);
              gy = r[3] + 5;
            } else {
              gx = r[0] - 5;
              gy = rr(r[1] + 10, r[3] - 10);
            }
            b.graf.push([
              gx,
              gy,
              rpick(['#ff3b8d', '#3bd5ff', '#ffe03b', '#7dff3b', '#b36bff', '#ff7a2b']),
              sd,
            ]);
          }
        }
        for (let k = 0; k < 14; k++) {
          const x = rr(I.x0 + 20, I.x1 - 20),
            y = rr(I.y0 + 20, I.y1 - 20);
          if (
            !pointInList(x, y, b.solids, 18) &&
            !(L.stade && inR(x, y, L.stade, 20)) &&
            !(L.basket && inR(x, y, L.basket, 20))
          )
            b.ptrees.push([x, y, rr(12, 18)]);
        }
      } else if (t === 'bois') {
        // bois : on peut y couper à travers les arbres (pas d'obstacle), pratique pour semer les flics
        for (let k = 0; k < 150; k++) {
          const x = rr(I.x0 + 12, I.x1 - 12),
            y = rr(I.y0 + 12, I.y1 - 12);
          if (Math.abs(y - (I.y0 + I.y1) / 2) < 26) continue; // allée cavalière
          b.ptrees.push([x, y, rr(15, 24)]);
        }
      } else if (t === 'usine') {
        // zone industrielle : hangars côte à côte, cour de chargement et conteneurs au sud
        const n = R() < 0.5 ? 2 : 3,
          gap = 24,
          w = (I.x1 - I.x0 - 40 - gap * (n - 1)) / n;
        b.sheds = [];
        for (let k = 0; k < n; k++) {
          const x0 = I.x0 + 20 + k * (w + gap);
          b.sheds.push({
            x0,
            y0: I.y0 + 20,
            x1: x0 + w,
            y1: I.y1 - rr(150, 210),
            h: rr(60, 110),
            rust: R() < 0.4,
          });
        }
        b.boxes = [];
        for (let k = 0; k < 6; k++) {
          const x = rr(I.x0 + 30, I.x1 - 90),
            y = I.y1 - rr(40, 110);
          if (b.boxes.some((c) => Math.abs(c.x0 - x) < 70)) continue;
          b.boxes.push({
            x0: x,
            y0: y,
            x1: x + 60,
            y1: y + 24,
            h: R() < 0.3 ? 52 : 26,
            c: Math.floor(R() * 4),
          });
        }
        for (const s of b.sheds.concat(b.boxes))
          b.solids.push({ x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, top: s.h });
      } else if (t === 'parc') {
        const cx = (I.x0 + I.x1) / 2,
          cy = (I.y0 + I.y1) / 2;
        b.eif = [cx, cy];
        for (let k = 0; k < 80; k++) {
          const x = rr(I.x0 + 15, I.x1 - 15),
            y = rr(I.y0 + 15, I.y1 - 15);
          if (Math.abs(x - cx) < 170 && Math.abs(y - cy) < 170) continue;
          if (Math.abs(x - cx) < 28 || Math.abs(y - cy) < 28) continue;
          b.ptrees.push([x, y, rr(14, 22)]);
        }
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            b.solids.push({
              x0: cx + sx * 100 - 12,
              y0: cy + sy * 100 - 12,
              x1: cx + sx * 100 + 12,
              y1: cy + sy * 100 + 12,
            });
      } else if (t === 'jardin') {
        const cx = (I.x0 + I.x1) / 2,
          cy = (I.y0 + I.y1) / 2;
        b.fountain = [cx, cy];
        for (let k = 0; k < 70; k++) {
          const x = rr(I.x0 + 15, I.x1 - 15),
            y = rr(I.y0 + 15, I.y1 - 15);
          if (Math.abs(x - cx) < 110 && Math.abs(y - cy) < 110) continue;
          if (Math.abs(x - cx) < 28 || Math.abs(y - cy) < 28) continue;
          b.ptrees.push([x, y, rr(14, 22)]);
        }
        b.solids.push({
          x0: cx - FOUNTAIN,
          y0: cy - FOUNTAIN,
          x1: cx + FOUNTAIN,
          y1: cy + FOUNTAIN,
          top: 9,
          basin: true,
        });
      } else if (t === 'seine') {
        for (const r of waterRects(bx)) b.solids.push(...aroundBarges(r));
        // quais bas : la chute depuis le quai haut, les rampes et le mobilier, rangés dans chaque colonne
        // qu'ils traversent
        for (const r of [...stripSolids(), ...accessSolids(), ...bergesSolids()])
          if (r.x1 > bx * SEG - 1 && r.x0 < (bx + 1) * SEG + (bx === NB - 1 ? CELL : 1)) b.solids.push(r);
        if (isRing(bx, by)) for (const r of periphSolids(bx, by, true)) b.solids.push(r);
      } else if (t === 'periph') {
        // les talus ne bloquent pas : on y roule au ralenti (voir carPhysics.js)
        b.talus = [];
        for (const r of periphSolids(bx, by, false)) (r.talus ? b.talus : b.solids).push(r);
        // arbres sur les talus, hors des bretelles
        for (const r of b.talus)
          for (let k = 0; k < ((r.x1 - r.x0) * (r.y1 - r.y0)) / 9000; k++) {
            const x = rr(r.x0 + 16, r.x1 - 16),
              y = rr(r.y0 + 16, r.y1 - 16),
              size = rr(13, 20);
            if (!onRamp(x, y, 30)) b.ptrees.push([x, y, size]);
          }
      } else if (t === 'pavillons') {
        // neuf pavillons, chacun dans son jardin
        b.houses = [];
        const cw = (I.x1 - I.x0) / 3,
          ch = (I.y1 - I.y0) / 3;
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) {
            const hx = I.x0 + i * cw + cw / 2 - rr(30, 40),
              hy = I.y0 + j * ch + ch / 2 - rr(25, 35),
              w = rr(60, 80),
              d = rr(50, 65);
            const h = [hx, hy, hx + w, hy + d];
            b.houses.push({ r: h });
            b.solids.push({ x0: h[0], y0: h[1], x1: h[2], y1: h[3], top: 60 });
            b.ptrees.push([I.x0 + i * cw + cw - 22, I.y0 + j * ch + ch - 22, rr(12, 16)]);
          }
      } else if (t === 'entrepot') {
        // deux hangars, une cour où attendent des utilitaires
        b.hangars = [
          [I.x0 + 30, I.y0 + 30, I.x1 - 30, I.y0 + 220],
          [I.x0 + 30, I.y0 + 300, I.x0 + 280, I.y1 - 30],
        ];
        for (const h of b.hangars) b.solids.push({ x0: h[0], y0: h[1], x1: h[2], y1: h[3], top: 78 });
        b.parking = [];
        for (let k = 0; k < 4; k++)
          b.parking.push([I.x0 + 340 + (k % 2) * 90, I.y0 + 300 + Math.floor(k / 2) * 110, PI / 2]);
      } else if (t === 'mall') {
        // centre commercial et son grand parking
        b.mall = [I.x0 + 40, I.y0 + 40, I.x1 - 40, I.y0 + 240];
        b.solids.push({ x0: b.mall[0], y0: b.mall[1], x1: b.mall[2], y1: b.mall[3], top: 85 });
        b.lot = [I.x0 + 20, I.y0 + 280, I.x1 - 20, I.y1 - 20];
        b.parking = [];
        for (let row = 0; row < 3; row++)
          for (let x = b.lot[0] + 20; x < b.lot[2] - 20; x += 34)
            if (R() < 0.35) b.parking.push([x, b.lot[1] + 35 + row * 80, PI / 2]);
      } else if (t === 'notredame') {
        // la cathédrale, axe est-ouest, façade et tours face au parvis (à l'ouest)
        const cz = (I.y0 + I.y1) / 2,
          fx = I.x0 + 170;
        const N = {
          fx,
          cz,
          towers: [
            [fx, cz - 75, fx + 55, cz - 22],
            [fx, cz + 22, fx + 55, cz + 75],
          ],
          front: [fx, cz - 22, fx + 55, cz + 22],
          nave: [fx + 55, cz - 45, fx + 300, cz + 45],
          aisles: [
            [fx + 55, cz - 78, fx + 300, cz - 45],
            [fx + 55, cz + 45, fx + 300, cz + 78],
          ],
          transept: [fx + 185, cz - 100, fx + 235, cz + 100],
          apse: [fx + 300, cz - 40, fx + 335, cz + 40],
          piers: [], // culées des arcs-boutants
        };
        for (let x = fx + 80; x < fx + 300; x += 50)
          if (x < fx + 180 || x > fx + 240)
            for (const s of [-1, 1]) N.piers.push([x - 5, cz + s * 112 - 5, x + 5, cz + s * 112 + 5]);
        b.nd = N;
        // obstacles sans recouvrement : la nef, puis les bras du transept et les bas-côtés de part et d'autre
        const [tx0, , tx1] = N.transept;
        const parts = [...N.towers, N.front, N.nave, N.apse, ...N.piers];
        for (const s of [-1, 1]) {
          parts.push(s < 0 ? [tx0, cz - 100, tx1, cz - 45] : [tx0, cz + 45, tx1, cz + 100]);
          const [, ay0, , ay1] = N.aisles[s < 0 ? 0 : 1];
          parts.push([fx + 55, ay0, tx0, ay1], [tx1, ay0, fx + 300, ay1]);
        }
        for (const r of parts) b.solids.push({ x0: r[0], y0: r[1], x1: r[2], y1: r[3] });
        // arbres de part et d'autre du parvis
        for (let x = I.x0 + 30; x < fx - 20; x += 45)
          for (const z of [I.y0 + 25, I.y1 - 25]) b.ptrees.push([x, z, rr(13, 17)]);
      } else if (t === 'louvre') {
        b.louvre = palacePlan(I);
        b.solids.push(...b.louvre.solids);
      } else if (t === 'trocadero') {
        // palais de Chaillot : deux ailes au nord qui s'ouvrent vers la Seine, bassin au milieu des jardins
        const cx = (I.x0 + I.x1) / 2;
        const T = {
          wings: [
            [I.x0 + 20, I.y0 + 20, cx - 70, I.y0 + 110],
            [cx + 70, I.y0 + 20, I.x1 - 20, I.y0 + 110],
            [I.x0 + 20, I.y0 + 110, I.x0 + 100, I.y0 + 300],
            [I.x1 - 100, I.y0 + 110, I.x1 - 20, I.y0 + 300],
          ],
          basin: [cx - 60, I.y0 + 330, cx + 60, I.y1 - 50],
        };
        b.troca = T;
        for (const r of T.wings) b.solids.push({ x0: r[0], y0: r[1], x1: r[2], y1: r[3], top: 6 * FLOOR });
        b.solids.push({
          x0: T.basin[0],
          y0: T.basin[1],
          x1: T.basin[2],
          y1: T.basin[3],
          top: 8,
          basin: true,
        });
        for (let y = I.y0 + 340; y < I.y1 - 30; y += 48)
          for (const sx of [-1, 1]) b.ptrees.push([cx + sx * 115, y, rr(13, 17)]);
      } else if (t === 'place') {
        const cx = (I.x0 + I.x1) / 2,
          cy = (I.y0 + I.y1) / 2;
        b.statue = [cx, cy];
        b.solids.push({ x0: cx - 20, y0: cy - 20, x1: cx + 20, y1: cy + 20, top: 115 });
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (let k = 0; k < 3; k++)
              b.ptrees.push([cx + sx * (150 + k * 55), cy + sy * ((I.y1 - I.y0) / 2 - 30), 15]);
      }
      blocks[by][bx] = b;
    }
}
buildBlocks();
// l'Arc de Triomphe se tient sur ses quatre piles ; on passe dessous
// (chaque pile est rangée dans tous les pâtés dont la zone la touche : les collisions ne regardent qu'un pâté)
for (const r of ARC_PIERS) {
  const owners = new Set([r.x0, r.x1].flatMap((x) => [r.y0, r.y1].map((y) => nearestBlock(x, y))));
  for (const b of owners) b.solids.push({ ...r, arc: true });
}
// une rangée d'arbres de chaque côté de l'avenue, sur le trottoir élargi
for (let x = ETOILE_C.x + RO + 60; x < RC(AVENUE.i1) - HALF_ROAD - 30; x += 70)
  for (const s of [-1, 1]) {
    // pas au milieu des rues qui croisent l'avenue
    if (Math.abs(x - RC(Math.round((x - HALF_ROAD) / SEG))) < HALF_ROAD + 25) continue;
    const y = ETOILE_C.y + s * (AV_ROAD + (AV_HALF - AV_ROAD) / 2);
    nearestBlock(x, y + s * 60).ptrees.push([x, y, 15]);
  }
// potelets aux deux bouts des rues piétonnes : passants et scooters passent, les voitures non
for (const e of PEDESTRIAN) {
  const r = pedestrianRect(e),
    vertical = e.a[0] === e.b[0];
  for (const end of [0, 1]) {
    const along = vertical ? (end ? r.y1 - 12 : r.y0 + 12) : end ? r.x1 - 12 : r.x0 + 12;
    for (let t = -BOLLARD_SPAN; t <= BOLLARD_SPAN; t += BOLLARD_STEP) {
      const [x, y] = vertical ? [(r.x0 + r.x1) / 2 + t, along] : [along, (r.y0 + r.y1) / 2 + t];
      nearestBlock(x, y).solids.push({
        x0: x - 2.5,
        y0: y - 2.5,
        x1: x + 2.5,
        y1: y + 2.5,
        top: 13,
        bollard: true,
      });
    }
  }
}
// tour du parvis de Notre-Dame, pour les touristes
const ndBlock = blocks.flat().find((b) => b.type === 'notredame');
const PARVIS_WALK = rectWalk(
  ndBlock.in.x0 + 30,
  ndBlock.nd.cz - 150,
  ndBlock.nd.fx - 30,
  ndBlock.nd.cz + 150,
  'Parvis de Notre-Dame',
);
const LOUVRE = blocks.flat().find((b) => b.type === 'louvre').louvre;
const landBlocks = blocks.flat().filter((b) => b.type !== 'seine' && b.type !== 'periph');
function blockAt(x, y) {
  const bx = Math.floor(x / SEG),
    by = Math.floor(y / SEG);
  if (bx < 0 || by < 0 || bx >= NB || by >= NB) return null;
  return blocks[by][bx];
}
function nearestBlock(x, y) {
  return blocks[clamp(Math.floor(y / SEG), 0, NB - 1)][clamp(Math.floor(x / SEG), 0, NB - 1)];
}
const EMPTY = [];
function solidsAt(x, y) {
  // la dernière rue (bord est ou sud) appartient au dernier bloc : la Seine la coupe aussi
  if (x < 0 || y < 0 || x > WORLD || y > WORLD) return interiorSolids(x, y) || EMPTY;
  return nearestBlock(x, y).solids;
}
// `top` d'un obstacle : altitude de son dessus (0 : la rue). Sans elle, il monte jusqu'au ciel.
const STEP = 4; // à cette hauteur près, les pieds passent par-dessus le bord
/** Des pieds à l'altitude `feet` passent-ils au-dessus de l'obstacle ? L'eau d'un bassin ne s'enjambe pas. */
const clears = (s, feet) => s.top !== undefined && !s.basin && feet >= s.top - STEP;
/** Altitude du dessus de l'obstacle le plus haut sur lequel des pieds à `feet` peuvent se poser, ou -Infinity. */
function standOn(x, y, low, feet) {
  let best = -Infinity;
  for (const s of solidsAt(x, y)) {
    if (s.drop || (low ? s.high : s.under) || !clears(s, feet) || s.top <= best) continue;
    if (x > s.x0 - STEP && x < s.x1 + STEP && y > s.y0 - STEP && y < s.y1 + STEP) best = s.top;
  }
  return best;
}
/**
 * overWater : au-dessus de la Seine et des quais bas (balles). low : au niveau des quais bas. feet : altitude
 * des pieds d'un joueur qui saute, ou debout sur quelque chose.
 */
function insideSolid(x, y, overWater = false, low = false, feet = -Infinity) {
  if (x < 0 || y < 0 || x > WORLD || y > WORLD) {
    // hors de la carte, seuls les intérieurs existent (Notre-Dame, appartements)
    const ss = !low && interiorSolids(x, y);
    if (!ss) return true;
    for (const s of ss) if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1) return true;
    return false;
  }
  if (low && !stripAt(x, y) && !openingAt(x, y) && !dipAt(x, y) && !onBarge(x, y)) return true;
  const ss = solidsAt(x, y);
  for (const s of ss) {
    if (x <= s.x0 || x >= s.x1 || y <= s.y0 || y >= s.y1) continue;
    if (overWater && (s.water || s.drop)) continue;
    if (low ? s.high : s.under) continue;
    if (clears(s, feet)) continue;
    return true;
  }
  return false;
}
function los(x0, y0, x1, y1) {
  const d = hyp(x1 - x0, y1 - y0),
    n = Math.ceil(d / 22);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (insideSolid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
  }
  return true;
}
/** Un obstacle occupe-t-il le point (x, y) à l'altitude z ? Le vide au-dessus des quais et l'eau n'arrêtent rien. */
function wallAt(x, y, z) {
  if (offMap(x, y) && !interiorSolids(x, y)) return true;
  for (const s of solidsAt(x, y)) {
    if (s.water || s.drop || (z < 0 ? s.high : s.under)) continue;
    if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1 && z < (s.top ?? Infinity)) return true;
  }
  return false;
}
/** o.feet (facultatif) : altitude des pieds, quand ils ne touchent pas le sol (voir entities/jump.js). */
function collideCircle(o, ox, oy, r) {
  if (o.boat) return null; // à bord d'un bateau : c'est lui qui tient le joueur (voir boats.js)
  // en bas sur les quais bas, en haut ailleurs (voir quais.js) ; on ne crée le drapeau qu'au besoin
  const low = levelAt(o.x, o.y, o.low);
  if (low || o.low) o.low = low;
  let px = o.x + ox,
    py = o.y + oy,
    hn = null;
  const ss = solidsAt(px, py);
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
    if (o.low ? s.high : s.under) continue;
    if (o.feet !== undefined && clears(s, o.feet)) continue;
    const cx = clamp(px, s.x0, s.x1),
      cy = clamp(py, s.y0, s.y1);
    const dx = px - cx,
      dy = py - cy,
      d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    let nx, ny, pen;
    if (d2 < 1e-6) {
      const l = px - s.x0,
        rt = s.x1 - px,
        t = py - s.y0,
        bb = s.y1 - py,
        m = Math.min(l, rt, t, bb);
      if (m === l) {
        nx = -1;
        ny = 0;
        pen = l + r;
      } else if (m === rt) {
        nx = 1;
        ny = 0;
        pen = rt + r;
      } else if (m === t) {
        nx = 0;
        ny = -1;
        pen = t + r;
      } else {
        nx = 0;
        ny = 1;
        pen = bb + r;
      }
    } else {
      const d = Math.sqrt(d2);
      nx = dx / d;
      ny = dy / d;
      pen = r - d;
    }
    px += nx * pen;
    py += ny * pen;
    o.x += nx * pen;
    o.y += ny * pen;
    hn = hn ? { nx: hn.nx + nx, ny: hn.ny + ny } : { nx, ny };
  }
  if (o.low && !dipAt(o.x, o.y)) {
    // en bas, on reste sur le quai : le mur ne se grimpe qu'en haut des rampes
    const c = clampLow(px, py, r);
    if (c) {
      o.y += c.y - py;
      py = c.y;
      hn = { nx: 0, ny: c.ny };
    }
  }
  // bords de la carte ; les intérieurs, hors carte, ont leurs propres murs
  if (offMap(px, py)) return hn;
  if (px < r) {
    o.x += r - px;
    hn = { nx: 1, ny: 0 };
  } else if (px > WORLD - r) {
    o.x -= px - (WORLD - r);
    hn = { nx: -1, ny: 0 };
  }
  if (py < r) {
    o.y += r - py;
    hn = { nx: 0, ny: 1 };
  } else if (py > WORLD - r) {
    o.y -= py - (WORLD - r);
    hn = { nx: 0, ny: -1 };
  }
  if (hn) {
    const l = hyp(hn.nx, hn.ny) || 1;
    hn.nx /= l;
    hn.ny /= l;
  }
  return hn;
}
function closestOnSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax,
    vy = by - ay,
    l2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1);
  return [ax + vx * t, ay + vy * t];
}

export {
  BOLLARD_STEP,
  FOUNTAIN,
  LOUVRE,
  PARVIS_WALK,
  blockAt,
  blocks,
  closestOnSeg,
  collideCircle,
  insideSolid,
  landBlocks,
  los,
  nearestBlock,
  nearestS,
  perimPos,
  standOn,
  wallAt,
};
