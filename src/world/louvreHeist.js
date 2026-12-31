// Le casse du Louvre (#175), pur : barrages laser, cachette, boîtier électrique, ce que voit un
// gardien. Repère local (u, v) de world/louvre.js ; temps en images.
import { angDiff, clamp, hyp } from '../core/utils.js';
import { ORIGIN } from './layout.js';
import { CIMAISE, PASSAGES, PILLARS, ROPE, STAIR, STATUES, STORAGE, WALLS, wx, wy } from './louvre.js';
import { RIVER } from './seine.js';

/** Étapes du casse : se cacher dans la réserve, le casse musée fermé, porter le tableau au receleur. */
const HIDE = 0,
  NIGHT = 1,
  RUN = 2;
/** Ce que rapporte la toile, et la prime quand personne n'a donné l'alarme (euros). */
const PAY = 25000,
  QUIET_BONUS = 5000;

const at = (u, v) => ({ x: wx(u), y: wy(v) });
const HIDEOUT = at(1352, -281), // derrière les caisses de la réserve
  BOX = { ...at(1622, -168), wall: at(1622, -180) }, // boîtier électrique, au bout du couloir : il faut passer le gardien
  FENCE = { x: ORIGIN + 238, y: RIVER.y1 - 88, a: Math.PI / 2 }, // le receleur, au pied de sa péniche
  FENCE_WAY = { x: ORIGIN + 686, y: RIVER.y1 + 8 }; // haut de la rampe qui descend sur ce quai

/* ---------- lasers ---------- */
/** Rideaux du sol au plafond, qui s'éteignent par moments ; segment au sol, h : hauteur, at : décalage du rythme. */
const seg = (u0, v0, u1, v1, h, at) => ({ x0: wx(u0), y0: wy(v0), x1: wx(u1), y1: wy(v1), h, at });
const G = PASSAGES.galerieJoconde,
  C = PASSAGES.jocondeCouloir,
  LASERS = [
    seg(G.u0, -90, G.u1, -90, 44, 40),
    seg(1270, C.v0, 1270, C.v1, C.h, 0),
    seg(ROPE.u0, CIMAISE.v1, ROPE.u0, ROPE.v0, 44, 90),
    seg(ROPE.u1, CIMAISE.v1, ROPE.u1, ROPE.v0, 44, 0),
  ];
const PERIOD = 180, // 3 s
  OFF = 80, // dont 1,3 s éteint
  WARN = 24; // il grésille avant de se rallumer
/** Où en est un rideau à l'instant t : 1 allumé, 0 éteint, 0.4 juste avant de se rallumer. */
function laserAt(l, t) {
  const k = (t + l.at) % PERIOD;
  if (k >= OFF) return 1;
  return k > OFF - WARN ? 0.4 : 0;
}
const laserOn = (l, t) => laserAt(l, t) === 1;

const BODY = 5; // demi-épaisseur du voleur qui coupe un faisceau
/** Le trajet de a vers b coupe-t-il ce rideau ? */
function crosses(l, a, b) {
  const n = Math.max(1, Math.ceil(hyp(b.x - a.x, b.y - a.y) / 3));
  for (let i = 0; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n,
      y = a.y + ((b.y - a.y) * i) / n;
    if (hyp(x - clamp(x, l.x0, l.x1), y - clamp(y, l.y0, l.y1)) < BODY) return true;
  }
  return false;
}

/* ---------- ce que voit un gardien ---------- */
const block = (q) => ({ x0: wx(q.u0), y0: wy(q.v0), x1: wx(q.u1), y1: wy(q.v1) }),
  round = ({ u, v, r }) => block({ u0: u - r, v0: v - r, u1: u + r, v1: v + r });
/** Ce qui cache un homme debout : le cordon, les bancs et les petites caisses n'en font pas partie. */
const OPAQUE = [
  ...[...WALLS, CIMAISE, ...STORAGE.filter((q) => q.h > 24)].map(block),
  ...[STAIR, ...PILLARS, ...STATUES].map(round),
];
/** Rien n'arrête le regard de (x0, y0) à (x1, y1). */
function clearView(x0, y0, x1, y1) {
  const n = Math.ceil(hyp(x1 - x0, y1 - y0) / 4);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n,
      y = y0 + ((y1 - y0) * i) / n;
    if (OPAQUE.some((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1)) return false;
  }
  return true;
}

const SIGHT = 170, // ~12 m, la portée de sa lampe
  HALF_CONE = (35 * Math.PI) / 180,
  FEEL = 24; // tout contre lui, il le sent même dans son dos
/**
 * Distance à laquelle le gardien g ({ x, y, a }) voit le point P, ou Infinity.
 * Portée, demi-angle et vue sont à préciser hors du Louvre.
 */
function spots(g, P, range = SIGHT, half = HALF_CONE, view = clearView) {
  const d = hyp(P.x - g.x, P.y - g.y);
  if (d > range) return Infinity;
  if (d > FEEL && Math.abs(angDiff(g.a, Math.atan2(P.y - g.y, P.x - g.x))) > half) return Infinity;
  return view(g.x, g.y, P.x, P.y) ? d : Infinity;
}
/** Jusqu'où porte son regard dans la direction `a` : pour dessiner le faisceau de sa lampe. */
function sightAlong(g, a) {
  const dx = Math.cos(a),
    dy = Math.sin(a);
  let d = 0;
  while (d < SIGHT) {
    const next = Math.min(SIGHT, d + 5),
      x = g.x + dx * next,
      y = g.y + dy * next;
    if (OPAQUE.some((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1)) break;
    d = next;
  }
  return d;
}

export {
  BOX,
  FENCE,
  FENCE_WAY,
  HALF_CONE,
  HIDE,
  HIDEOUT,
  LASERS,
  NIGHT,
  OFF,
  PERIOD,
  QUIET_BONUS,
  PAY,
  RUN,
  SIGHT,
  clearView,
  crosses,
  laserAt,
  laserOn,
  sightAlong,
  spots,
};
