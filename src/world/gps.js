// Itinéraires sur le réseau de rues (pur : pas de DOM, testable).
// Les rues forment une grille : NR x NR carrefours aux coordonnées RC(i), RC(j), reliés à leurs voisins.
import { clamp, hyp } from '../core/utils.js';
import { NR, RC, SEG } from './layout.js';
import { roadOpen } from './roads.js';

// itinéraire en cours de calcul : à pied, les rues piétonnes sont permises
let onFoot = false;
const open = (i, j, ni, nj) => roadOpen(i, j, ni, nj, onFoot);

const N = NR; // carrefours par axe
const id = (i, j) => j * N + i;
const node = (n) => ({ x: RC(n % N), y: RC(Math.floor(n / N)) });

/** Point de chaussée le plus proche (sur l'axe d'une rue), avec les deux carrefours qui encadrent ce tronçon. */
function snapToRoad(x, y, foot = onFoot) {
  onFoot = foot;
  const lo = RC(0),
    hi = RC(N - 1);
  // rue horizontale la plus proche
  const kh = clamp(Math.round((y - lo) / SEG), 0, N - 1),
    hx = clamp(x, lo, hi),
    ih = clamp(Math.floor((hx - lo) / SEG), 0, N - 2);
  const h = { x: hx, y: RC(kh), a: id(ih, kh), b: id(ih + 1, kh) };
  // rue verticale la plus proche
  const kv = clamp(Math.round((x - lo) / SEG), 0, N - 1),
    vy = clamp(y, lo, hi),
    jv = clamp(Math.floor((vy - lo) / SEG), 0, N - 2);
  const v = { x: RC(kv), y: vy, a: id(kv, jv), b: id(kv, jv + 1) };
  const hOk = open(ih, kh, ih + 1, kh),
    vOk = open(kv, jv, kv, jv + 1);
  if (hOk && vOk) return hyp(h.x - x, h.y - y) <= hyp(v.x - x, v.y - y) ? h : v;
  if (hOk || vOk) return hOk ? h : v;
  return nearestOpen(x, y); // au milieu du périph ou de la Seine : la rue ouverte la plus proche
}

function nearestOpen(x, y) {
  let best = null,
    bd = Infinity;
  for (let k = 0; k < N; k++)
    for (let t = 0; t < N - 1; t++) {
      if (open(t, k, t + 1, k)) {
        const p = { x: clamp(x, RC(t), RC(t + 1)), y: RC(k), a: id(t, k), b: id(t + 1, k) },
          d = hyp(p.x - x, p.y - y);
        if (d < bd) [best, bd] = [p, d];
      }
      if (open(k, t, k, t + 1)) {
        const p = { x: RC(k), y: clamp(y, RC(t), RC(t + 1)), a: id(k, t), b: id(k, t + 1) },
          d = hyp(p.x - x, p.y - y);
        if (d < bd) [best, bd] = [p, d];
      }
    }
  return best;
}

function neighbors(n) {
  const i = n % N,
    j = Math.floor(n / N),
    out = [];
  if (i > 0 && open(i, j, i - 1, j)) out.push(id(i - 1, j));
  if (i < N - 1 && open(i, j, i + 1, j)) out.push(id(i + 1, j));
  if (j > 0 && open(i, j, i, j - 1)) out.push(id(i, j - 1));
  if (j < N - 1 && open(i, j, i, j + 1)) out.push(id(i, j + 1));
  return out;
}

/**
 * Itinéraire par les rues entre deux points quelconques (foot : à pied, rues piétonnes comprises).
 * Renvoie { road, len } : road = points sur la chaussée (départ, carrefours..., arrivée), len = longueur par la route.
 */
function findRoute(fx, fy, tx, ty, foot = false) {
  onFoot = foot;
  const s = snapToRoad(fx, fy),
    e = snapToRoad(tx, ty);
  const d = (p, q) => hyp(p.x - q.x, p.y - q.y);

  // même tronçon : tout droit
  const sameEdge = (s.a === e.a && s.b === e.b) || (s.a === e.b && s.b === e.a);
  let best = sameEdge ? { len: d(s, e), nodes: [] } : null;

  // Dijkstra sur les 36 carrefours (assez petit pour une recherche du minimum en O(n²))
  const dist = new Array(N * N).fill(Infinity),
    prev = new Array(N * N).fill(-1),
    done = new Array(N * N).fill(false);
  dist[s.a] = d(s, node(s.a));
  dist[s.b] = Math.min(dist[s.b], d(s, node(s.b)));
  for (;;) {
    let u = -1;
    for (let n = 0; n < N * N; n++) if (!done[n] && dist[n] < Infinity && (u < 0 || dist[n] < dist[u])) u = n;
    if (u < 0) break;
    done[u] = true;
    for (const v of neighbors(u))
      if (dist[u] + SEG < dist[v]) {
        dist[v] = dist[u] + SEG;
        prev[v] = u;
      }
  }
  for (const last of [e.a, e.b]) {
    const len = dist[last] + d(node(last), e);
    if (!best || len < best.len - 1e-6) {
      const nodes = [];
      for (let n = last; n >= 0; n = prev[n]) nodes.unshift(n);
      best = { len, nodes };
    }
  }

  const road = [{ x: s.x, y: s.y }, ...best.nodes.map(node), { x: e.x, y: e.y }];
  // on retire les doublons (départ ou arrivée pile sur un carrefour)
  const clean = road.filter((p, k) => k === 0 || d(p, road[k - 1]) > 0.5);
  return { road: clean, len: best.len };
}

/**
 * Prochaine consigne depuis la position (x, y) : { dir: 'droite' | 'gauche' | 'arrivée', dist, at }.
 * dist est mesurée le long de la route (unités du monde).
 */
function nextTurn(road, x, y) {
  let acc = hyp(road[0].x - x, road[0].y - y);
  for (let k = 1; k < road.length - 1; k++) {
    const a = road[k - 1],
      b = road[k],
      c = road[k + 1];
    acc += hyp(b.x - a.x, b.y - a.y);
    const ux = b.x - a.x,
      uy = b.y - a.y,
      vx = c.x - b.x,
      vy = c.y - b.y;
    const lu = hyp(ux, uy) || 1,
      lv = hyp(vx, vy) || 1;
    const cross = (ux * vy - uy * vx) / (lu * lv); // y vers le bas : > 0 = à droite
    if (Math.abs(cross) > 0.5) return { dir: cross > 0 ? 'droite' : 'gauche', dist: acc, at: b };
  }
  const last = road[road.length - 1];
  if (road.length > 1) {
    const before = road[road.length - 2];
    acc += hyp(last.x - before.x, last.y - before.y);
  }
  return { dir: 'arrivée', dist: acc, at: last };
}

export { findRoute, nextTurn, snapToRoad };
