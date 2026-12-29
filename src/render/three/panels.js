// Découpe d'une tôle courbe : une surface donnée par une fonction (s, t) -> point est maillée, puis découpée le
// long de courbes exactes (vitres, passages de roue, phares, calandre). Module pur, testable.

/** Maximum adouci sur `r` : arrondit le coin entre deux bords d'une découpe. */
const smax = (a, b, r) => {
  const h = Math.max(r - Math.abs(a - b), 0) / r;
  return Math.max(a, b) + (h * h * r) / 4;
};
const every = (r, ...d) => d.reduce((a, b) => smax(a, b, r));
/** Distance signée à un polygone [[x, y], ...] (négative dedans), aux coins arrondis de `r`. */
function polygon(pts, r = 0) {
  return (x, y) => {
    let d = Infinity,
      inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i],
        [xj, yj] = pts[j],
        ex = xj - xi,
        ey = yj - yi,
        t = Math.min(1, Math.max(0, ((x - xi) * ex + (y - yi) * ey) / (ex * ex + ey * ey || 1)));
      d = Math.min(d, Math.hypot(x - xi - ex * t, y - yi - ey * t));
      if (yi > y !== yj > y && x < (ex * (y - yi)) / ey + xi) inside = !inside;
    }
    return (inside ? -d : d) - r;
  };
}

class Panel {
  /**
   * at(s, t) : point de la surface, objet {x, y, z, ...} dont les autres champs servent aux découpes.
   * ss, ts : lignes du maillage. s puis t doivent tourner dans le sens direct vu de dehors.
   * apex : les lignes se rejoignent en t = 1, où la normale se lit un peu avant.
   */
  constructor(at, ss, ts, apex = false) {
    this.at = at;
    this.apex = apex;
    const rows = ss.map((s) => ts.map((t) => this.#vertex(s, t)));
    this.polys = [];
    for (let i = 1; i < ss.length; i++)
      for (let j = 1; j < ts.length; j++)
        this.polys.push([rows[i - 1][j - 1], rows[i][j - 1], rows[i][j], rows[i - 1][j]]);
  }
  #vertex(s, t) {
    return { s, t, p: this.at(s, t), n: null, ids: new Map() };
  }
  /** Normale en (s, t), par différences finies. */
  normal(s, t) {
    if (this.apex) [s, t] = [Math.min(0.985, Math.max(0.015, s)), Math.min(t, 0.9)];
    const e = 1e-3,
      a = this.at(Math.min(1, s + e), t),
      b = this.at(Math.max(0, s - e), t),
      c = this.at(s, Math.min(1, t + e)),
      d = this.at(s, Math.max(0, t - e)),
      u = [a.x - b.x, a.y - b.y, a.z - b.z],
      v = [c.x - d.x, c.y - d.y, c.z - d.z],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...n);
    // point où les lignes du maillage se rejoignent : on prend la normale juste à côté
    if (l < 0.03 * Math.hypot(...u) * Math.hypot(...v) || !l)
      return this.normal(s + (s < 0.5 ? 0.01 : -0.01), t + (t < 0.5 ? 0.01 : -0.01));
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  /** Sépare les polygones selon le signe de f ; edges : les côtés créés par la découpe. */
  #cut(polys, f) {
    const inside = [],
      outside = [],
      edges = [];
    const val = new Map(),
      value = (v) => {
        let d = val.get(v);
        if (d === undefined) val.set(v, (d = f(v.p) || 1e-9));
        return d;
      },
      cross = (a, b) => {
        let fa = value(a),
          fb = value(b),
          [lo, hi] = [0, 1],
          k,
          v;
        for (let i = 0; i < 4; i++) {
          k = lo + ((hi - lo) * fa) / (fa - fb);
          v = this.#vertex(a.s + (b.s - a.s) * k, a.t + (b.t - a.t) * k);
          const fv = f(v.p);
          if (Math.abs(fv) < 1e-3) break;
          if (fv > 0 === fa > 0) [lo, fa] = [k, fv];
          else [hi, fb] = [k, fv];
        }
        val.set(v, 0);
        return v;
      };
    for (const poly of polys) {
      const signs = poly.map((v) => value(v) < 0);
      if (signs.every(Boolean)) inside.push(poly);
      else if (!signs.some(Boolean)) outside.push(poly);
      else {
        const a = [],
          b = [],
          cuts = [];
        poly.forEach((v, i) => {
          const next = poly[(i + 1) % poly.length];
          (signs[i] ? a : b).push(v);
          if (signs[i] !== signs[(i + 1) % poly.length]) {
            const c = cross(v, next);
            a.push(c);
            b.push(c);
            cuts.push(c);
          }
        });
        if (a.length > 2) inside.push(a);
        if (b.length > 2) outside.push(b);
        if (cuts.length === 2) edges.push({ a: cuts[0], b: cuts[1], poly: a });
      }
    }
    return { inside, outside, edges };
  }
  /**
   * Ajoute la surface aux maillages. regions : découpes essayées dans l'ordre, { f, mat, depth, rim, into,
   * inner } : f négative dedans ; mat absente = trou ; depth : enfoncement ; rim : matière du chant ; into :
   * autre maillage (vitres) ; inner : découpes de la partie découpée. back : matière de l'envers.
   */
  build(mesh, mat, regions = [], { back = null } = {}) {
    const run = (polys, list, base, off, into, lining) => {
      for (const r of list) {
        if (!r) continue;
        const { inside, outside, edges } = this.#cut(polys, r.f),
          depth = off + (r.depth || 0);
        if (r.rim) this.#rim(mesh, edges, r.rim, off, r.rimDepth ?? depth);
        const lined = r.back === undefined ? lining : r.back;
        if (r.inner) run(inside, r.inner, r.mat, depth, r.into || into, lined);
        else if (r.mat) this.#emit(r.into || into, inside, r.mat, depth, lined);
        polys = outside;
      }
      if (base) this.#emit(into, polys, base, off, lining);
    };
    run(this.polys, regions, mat, 0, mesh, back);
  }
  #emit(mesh, polys, mat, off, back) {
    const put = (v, m, depth, side) => {
      const key = `${side}${depth}`,
        ids = v.ids.get(mesh) || v.ids.set(mesh, new Map()).get(mesh),
        list = ids.get(m) || ids.set(m, {}).get(m);
      if (list[key] !== undefined) return list[key];
      const [nx, ny, nz] = (v.n ||= this.normal(v.s, v.t)),
        { x, y, z } = v.p;
      return (list[key] = mesh.vert(
        x - nx * depth,
        y - ny * depth,
        z - nz * depth,
        nx * side,
        ny * side,
        nz * side,
        m,
      ));
    };
    for (const poly of polys) {
      const a = poly.map((v) => put(v, mat, off, 1));
      for (let i = 2; i < a.length; i++) mesh.tri(a[0], a[i - 1], a[i]);
      if (!back) continue;
      const b = poly.map((v) => put(v, back, off + 0.3, -1));
      for (let i = 2; i < b.length; i++) mesh.tri(b[0], b[i], b[i - 1]);
    }
  }
  /** Chant d'une découpe : de la surface jusqu'à `depth` dessous, tourné vers l'intérieur de la découpe. */
  #rim(mesh, edges, mat, off, depth) {
    for (const { a, b, poly } of edges) {
      const pt = (v, d) => {
          const n = (v.n ||= this.normal(v.s, v.t));
          return [v.p.x - n[0] * d, v.p.y - n[1] * d, v.p.z - n[2] * d];
        },
        q = [pt(a, off), pt(b, off), pt(b, depth), pt(a, depth)],
        mid = [0, 1, 2].map((i) => poly.reduce((s, v) => s + [v.p.x, v.p.y, v.p.z][i], 0) / poly.length),
        u = q[1].map((c, i) => c - q[0][i]),
        w = q[3].map((c, i) => c - q[0][i]),
        n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
        toward = mid.reduce((s, c, i) => s + (c - q[0][i]) * n[i], 0);
      mesh.face(toward > 0 ? q : q.reverse(), mat);
    }
  }
  /**
   * Bande posée sur la surface le long de points {s, t} : joint de porte, baguette, lettre. width : largeur,
   * lift : épaisseur au-dessus de la tôle.
   */
  strip(mesh, pts, width, mat, lift = 0.03) {
    if (pts.length < 2) return;
    const P = pts.map(({ s, t }) => ({ p: this.at(s, t), n: this.normal(s, t) })),
      ids = P.map(({ p, n }, i) => {
        const a = P[Math.max(0, i - 1)].p,
          b = P[Math.min(P.length - 1, i + 1)].p,
          d = [b.x - a.x, b.y - a.y, b.z - a.z],
          c = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]],
          l = width / 2 / (Math.hypot(...c) || 1);
        return [1, -1].map((k) =>
          mesh.vert(
            p.x + n[0] * lift + c[0] * l * k,
            p.y + n[1] * lift + c[1] * l * k,
            p.z + n[2] * lift + c[2] * l * k,
            ...n,
            mat,
          ),
        );
      });
    for (let i = 1; i < ids.length; i++) mesh.quad(ids[i - 1][1], ids[i][1], ids[i][0], ids[i - 1][0]);
  }
  /**
   * Coordonnées (s, t) du point où deux mesures croissantes de la surface valent a et b (par exemple x et y sur
   * un flanc) ; ka(p), kb(p) lisent ces mesures, [s0, s1] borne la recherche.
   */
  find(ka, a, kb, b, s0 = 0, s1 = 1) {
    let s = (s0 + s1) / 2,
      t = 0.5;
    const solve = (g, goal, lo, hi) => {
      const up = g(hi) > g(lo);
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2;
        if (g(m) < goal === up) lo = m;
        else hi = m;
      }
      return (lo + hi) / 2;
    };
    for (let i = 0; i < 4; i++) {
      s = solve((v) => ka(this.at(v, t)), a, s0, s1);
      t = solve((v) => kb(this.at(s, v)), b, 0, 1);
    }
    return { s, t };
  }
}

export { Panel, every, polygon, smax };
