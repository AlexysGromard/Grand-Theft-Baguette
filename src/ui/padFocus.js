// Navigation à la manette dans un menu : quel élément choisir dans une direction (pur : pas de DOM, testable).

const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
/** Écart entre deux intervalles, 0 s'ils se recouvrent. */
const gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);

/**
 * Place dans `rects` ({ x, y, w, h }) du plus proche voisin de `from` vers `dir`, ou -1. Un élément en face passe
 * avant un élément plus proche mais de travers.
 */
function neighbor(rects, from, dir) {
  const i = closest(rects, from, dir, true);
  return i < 0 ? closest(rects, from, dir, false) : i;
}
/** sameRow : de côté, seulement les éléments de la même rangée. */
function closest(rects, from, dir, sameRow) {
  const side = dir === 'left' || dir === 'right',
    sign = dir === 'right' || dir === 'down' ? 1 : -1,
    c = mid(from);
  let best = -1,
    bd = Infinity;
  rects.forEach((r, i) => {
    const m = mid(r),
      ahead = (side ? m.x - c.x : m.y - c.y) * sign;
    if (ahead < 2) return;
    const off = side
      ? gap(from.y, from.y + from.h, r.y, r.y + r.h)
      : gap(from.x, from.x + from.w, r.x, r.x + r.w);
    if (side && sameRow && off > 0) return;
    const d = ahead + off * 2 + Math.abs(side ? m.y - c.y : m.x - c.x) * 0.2;
    if (d < bd) [best, bd] = [i, d];
  });
  return best;
}

/** Place du rectangle dont le centre est le plus proche de celui de `from`, ou -1. */
function nearest(rects, from) {
  const c = mid(from);
  let best = -1,
    bd = Infinity;
  rects.forEach((r, i) => {
    const m = mid(r),
      d = Math.hypot(m.x - c.x, m.y - c.y);
    if (d < bd) [best, bd] = [i, d];
  });
  return best;
}

/**
 * Montant suivant (d : 1) ou précédent (-1), par pas de son ordre de grandeur : 90, 100, 200... 900, 1000, 2000.
 * Un champ qui a peu de valeurs (les 37 numéros de la roulette) avance de un en un.
 */
function nudge(v, d, min = 1, max = Infinity) {
  if (max <= 100) return Math.min(max, Math.max(min, (Number.isFinite(v) ? Math.floor(v) : min) + d));
  v = Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(d > 0 ? v : Math.max(1, v - 1)) + 1e-9));
  return Math.max(min, d > 0 ? Math.floor(v / step) * step + step : Math.ceil(v / step) * step - step);
}

export { nearest, neighbor, nudge };
