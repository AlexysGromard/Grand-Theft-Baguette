// Réseau de rues : quels tronçons de la grille existent, et pour qui (pur, testable).
import { HALF_ROAD, RC, RING } from './layout.js';
import { periphEdgeOpen } from './periph.js';
import { edgeOpen } from './seine.js';

// Rues piétonnes : des tronçons entre deux carrefours voisins (a, b), fermés aux voitures par des potelets.
const PEDESTRIAN = [
  { name: 'Rue des Rosiers', a: [RING + 1, RING + 1], b: [RING + 1, RING + 2] },
  { name: 'Rue de la Huchette', a: [RING + 5, RING + 4], b: [RING + 5, RING + 5] },
];
const sameEdge = (e, i, j, ni, nj) =>
  (e.a[0] === i && e.a[1] === j && e.b[0] === ni && e.b[1] === nj) ||
  (e.a[0] === ni && e.a[1] === nj && e.b[0] === i && e.b[1] === j);
const pedestrianEdge = (i, j, ni, nj) => PEDESTRIAN.some((e) => sameEdge(e, i, j, ni, nj));

/** Le tronçon entre les carrefours voisins (i, j) et (ni, nj) est-il praticable ? À pied, les rues piétonnes en plus. */
const roadOpen = (i, j, ni, nj, onFoot = false) =>
  edgeOpen(i, j, ni, nj) && periphEdgeOpen(i, j, ni, nj) && (onFoot || !pedestrianEdge(i, j, ni, nj));

/** Rectangle de chaussée d'une rue piétonne, entre les deux carrefours. */
function pedestrianRect(e) {
  const [i0, j0] = e.a,
    [i1, j1] = e.b;
  if (i0 === i1)
    return {
      x0: RC(i0) - HALF_ROAD,
      x1: RC(i0) + HALF_ROAD,
      y0: RC(Math.min(j0, j1)) + HALF_ROAD,
      y1: RC(Math.max(j0, j1)) - HALF_ROAD,
    };
  return {
    x0: RC(Math.min(i0, i1)) + HALF_ROAD,
    x1: RC(Math.max(i0, i1)) - HALF_ROAD,
    y0: RC(j0) - HALF_ROAD,
    y1: RC(j0) + HALF_ROAD,
  };
}
const pedestrianAt = (x, y) =>
  PEDESTRIAN.find((e) => {
    const r = pedestrianRect(e);
    return x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
  }) || null;

/** Boucle de promenade rectangulaire (pour les passants qui ne font pas le tour d'un pâté). */
function rectWalk(x0, y0, x1, y1, name) {
  const pr = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  pr.P = 2 * (pr.w + pr.h);
  return { pr, name };
}
// les passants flânent au milieu de la rue, entre les terrasses
const PEDESTRIAN_WALKS = PEDESTRIAN.map((e) => {
  const r = pedestrianRect(e),
    vertical = e.a[0] === e.b[0],
    m = 35; // demi-largeur de la promenade
  return vertical
    ? rectWalk((r.x0 + r.x1) / 2 - m, r.y0 + 30, (r.x0 + r.x1) / 2 + m, r.y1 - 30, e.name)
    : rectWalk(r.x0 + 30, (r.y0 + r.y1) / 2 - m, r.x1 - 30, (r.y0 + r.y1) / 2 + m, e.name);
});

export { PEDESTRIAN, PEDESTRIAN_WALKS, pedestrianAt, pedestrianEdge, pedestrianRect, rectWalk, roadOpen };
