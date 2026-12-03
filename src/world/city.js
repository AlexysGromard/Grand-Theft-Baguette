// Génération des blocs de la ville et collisions avec le décor.
import { R, clamp, hyp, rpick, rr } from '../core/utils.js';
import { BT, CELL, CHIC, CITE, NB, SEG, SIDEWALK, WORLD, ZN } from './layout.js';

const blocks = [];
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
function buildBlocks() {
  for (let by = 0; by < NB; by++) {
    const row = [];
    blocks.push(row);
    for (let bx = 0; bx < NB; bx++) {
      const x0 = bx * SEG + CELL,
        y0 = by * SEG + CELL,
        x1 = (bx + 1) * SEG,
        y1 = (by + 1) * SEG;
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
        b.solids.push({ x0: I.x0, y0: I.y0, x1: I.x1, y1: I.y1 });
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
              const q = perimPos(pr, s);
              b.trees.push([q[0], q[1], rr(12, 17)]);
            }
          }
      } else if (t === 'cite') {
        const L = CITE[bx + ',' + by](I.x0, I.y0, I.x1, I.y1);
        b.cite = L;
        for (const r of L.bars) b.solids.push({ x0: r[0], y0: r[1], x1: r[2], y1: r[3] });
        if (L.shop) b.solids.push({ x0: L.shop[0], y0: L.shop[1], x1: L.shop[2], y1: L.shop[3] });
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
        for (const s of b.sheds.concat(b.boxes)) b.solids.push({ x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1 });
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
      } else if (t === 'place') {
        const cx = (I.x0 + I.x1) / 2,
          cy = (I.y0 + I.y1) / 2;
        b.statue = [cx, cy];
        b.solids.push({ x0: cx - 20, y0: cy - 20, x1: cx + 20, y1: cy + 20 });
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (let k = 0; k < 3; k++) b.ptrees.push([cx + sx * (150 + k * 55), cy + sy * 235, 15]);
      }
      row.push(b);
    }
  }
}
buildBlocks();
function blockAt(x, y) {
  const bx = Math.floor(x / SEG),
    by = Math.floor(y / SEG);
  if (bx < 0 || by < 0 || bx >= NB || by >= NB) return null;
  return blocks[by][bx];
}
function nearestBlock(x, y) {
  return blocks[clamp(Math.floor(y / SEG), 0, 4)][clamp(Math.floor(x / SEG), 0, 4)];
}
const EMPTY = [];
function solidsAt(x, y) {
  const b = blockAt(x, y);
  return b ? b.solids : EMPTY;
}
function insideSolid(x, y) {
  if (x < 0 || y < 0 || x > WORLD || y > WORLD) return true;
  const ss = solidsAt(x, y);
  for (const s of ss) if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1) return true;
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
function collideCircle(o, ox, oy, r) {
  let px = o.x + ox,
    py = o.y + oy,
    hn = null;
  const ss = solidsAt(px, py);
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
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

export { blockAt, blocks, closestOnSeg, collideCircle, insideSolid, los, nearestBlock, nearestS, perimPos };
