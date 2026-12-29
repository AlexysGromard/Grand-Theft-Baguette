// Murs mitoyens d'un pâté d'immeubles (pur : testable).

/**
 * Parties visibles d'un mur mitoyen : [t0, t1, from] le long du mur, from étant la hauteur du voisin.
 * f : côté de la parcelle (sidesOf dans facades.js), h : hauteur du mur, parcels : tout le pâté.
 */
function exposed(f, h, parcels) {
  const at = (t, out) => [f.a[0] + f.u[0] * t + f.n[0] * out, f.a[1] + f.u[1] * t + f.n[1] * out],
    along = (x, y) => (x - f.a[0]) * f.u[0] + (y - f.a[1]) * f.u[1],
    cuts = parcels.flatMap((q) => [along(q.x0, q.y0), along(q.x1, q.y1)]),
    ts = [0, ...cuts.filter((t) => t > 0.01 && t < f.len - 0.01).sort((a, b) => a - b), f.len],
    parts = [];
  for (let i = 1; i < ts.length; i++) {
    if (ts[i] - ts[i - 1] < 0.01) continue;
    const [x, y] = at((ts[i - 1] + ts[i]) / 2, 1),
      from = parcels.find((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1)?.h ?? 0,
      last = parts.at(-1);
    if (from >= h) continue;
    if (last?.[2] === from && last[1] === ts[i - 1]) last[1] = ts[i];
    else parts.push([ts[i - 1], ts[i], from]);
  }
  return parts;
}

export { exposed };
