// Fabrique de géométries par code, sans DOM (testable) : chaque sommet porte sa matière et la façon dont il bouge,
// ce qui permet de dessiner tous les véhicules avec un seul matériau (vehicleMaterials.js).
import * as T from 'three';

/** D'où vient la couleur d'un sommet : la sienne, ou une couleur propre à chaque véhicule. */
const SLOT = { own: 0, paint: 1, paint2: 2, shirt: 3, pants: 4, skin: 5, seam: 6 };
/** Ce qui allume un sommet. */
const EMIT = { none: 0, head: 1, tail: 2, sigL: 3, sigR: 4, blue: 5, red: 6, sign: 7 };
/** Comment un sommet bouge : avec la caisse, avec une roue, posé au sol, ou présent seulement dans certains cas. */
const MOVE = {
  body: 0,
  rear: 1,
  front: 2,
  bikeRear: 3,
  bikeFront: 4,
  driver: 5,
  ground: 6,
  neon: 7,
  door: 8, // portière battante : l'axe est vertical, et la hauteur du centre donne l'angle d'ouverture en degrés
  lift: 9, // portière en élytre, qui se lève autour de sa charnière
  blur: 10, // s'ajoute au mouvement d'une roue : disque flou qui la recouvre quand elle tourne vite
  open: 30, // s'ajoute aussi : ce qui n'existe que portière ouverte
  shut: 50, // ou seulement portière fermée
};

/** Matière : couleur, rugosité, métal, vernis (ou opacité pour une vitre), slot et emit ci-dessus. */
const matter = (color, rough = 0.6, metal = 0, coat = 0, slot = SLOT.own, emit = EMIT.none) => {
  const n = parseInt(color.slice(1), 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, rough, metal, coat, slot, emit };
};
const FIXED = 64; // centres de roue rangés en 1/64 d'unité

class MeshBuilder {
  pos = [];
  nor = [];
  tint = [];
  surf = [];
  move = [];
  idx = [];
  mat = matter('#808080');
  at = [0, 0, 0, MOVE.body];
  matrix = null;
  detail = 1; // finesse des formes rondes ; sous 0,5, les plus petites pièces disparaissent
  #normalMatrix = new T.Matrix3();
  #flip = false;
  #p = new T.Vector3();

  #round(n) {
    return this.detail === 1 ? n : Math.max(Math.min(n, 5), Math.round(n * this.detail));
  }
  get count() {
    return this.pos.length / 3;
  }
  get triangles() {
    return this.idx.length / 3;
  }
  /** Repère local des formes ajoutées par `fn` (rien : celui du véhicule). */
  within(matrix, fn) {
    const old = this.matrix;
    this.#use(old ? old.clone().multiply(matrix) : matrix);
    fn();
    this.#use(old);
  }
  #use(matrix) {
    this.matrix = matrix;
    this.#flip = !!matrix && matrix.determinant() < 0;
    if (matrix) this.#normalMatrix.getNormalMatrix(matrix);
  }
  /** Mouvement des sommets ajoutés par `fn` : centre de rotation et MOVE. */
  moving(x, y, z, kind, fn) {
    const old = this.at;
    this.at = [x, y, z, kind];
    const made = fn();
    this.at = old;
    return made;
  }
  pushMove([x, y, z, kind]) {
    this.move.push(x * FIXED, y * FIXED, z * FIXED, kind);
  }
  setMove(v, [x, y, z, kind]) {
    this.move.splice(v * 4, 4, x * FIXED, y * FIXED, z * FIXED, kind);
  }
  vert(x, y, z, nx, ny, nz, mat = this.mat) {
    const p = this.#p;
    if (this.matrix) {
      p.set(x, y, z).applyMatrix4(this.matrix);
      this.pos.push(p.x, p.y, p.z);
      p.set(nx, ny, nz).applyMatrix3(this.#normalMatrix).normalize();
    } else {
      this.pos.push(x, y, z);
      p.set(nx, ny, nz).normalize();
    }
    this.nor.push(p.x, p.y, p.z);
    this.tint.push(mat.r, mat.g, mat.b, mat.emit);
    this.surf.push(mat.slot, mat.rough * 255, mat.metal * 255, mat.coat * 255);
    this.pushMove(this.at);
    return this.count - 1;
  }
  tri(a, b, c) {
    if (this.#flip) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** Facette plane par trois ou quatre points [x, y, z], dans le sens direct vu de dehors. */
  face(pts, mat = this.mat) {
    const [a, b, c] = pts,
      u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      ids = pts.map((p) => this.vert(...p, ...n, mat));
    for (let i = 2; i < ids.length; i++) this.tri(ids[0], ids[i - 1], ids[i]);
  }
  /** Copie symétrique (z -> -z) de tout ce qui a été ajouté depuis `from` (repère : voir mark). */
  mirror({ v, i }) {
    const n = this.count,
      last = this.idx.length;
    for (let k = v; k < n; k++) {
      this.pos.push(this.pos[k * 3], this.pos[k * 3 + 1], -this.pos[k * 3 + 2]);
      this.nor.push(this.nor[k * 3], this.nor[k * 3 + 1], -this.nor[k * 3 + 2]);
      const e = this.tint[k * 4 + 3];
      this.tint.push(this.tint[k * 4], this.tint[k * 4 + 1], this.tint[k * 4 + 2]);
      this.tint.push(e === EMIT.sigR ? EMIT.sigL : e === EMIT.sigL ? EMIT.sigR : e);
      for (let j = 0; j < 4; j++) this.surf.push(this.surf[k * 4 + j]);
      for (let j = 0; j < 4; j++) this.move.push(this.move[k * 4 + j] * (j === 2 ? -1 : 1));
    }
    for (let k = i; k < last; k += 3)
      this.idx.push(this.idx[k] + n - v, this.idx[k + 2] + n - v, this.idx[k + 1] + n - v);
  }
  mark() {
    return { v: this.count, i: this.idx.length };
  }

  /** Boîte aux arêtes adoucies : centre, taille, rayon des arêtes ; sunk : côté noyé dans une autre pièce, [axe, sens]. */
  box(cx, cy, cz, sx, sy, sz, r = 0, mat = this.mat, sunk = null) {
    if (this.detail < 0.5) {
      if (Math.max(sx, sy, sz) < 1.6) return;
      r = 0;
    } else if (this.detail < 1 && Math.min(sx, sy, sz) < 0.8) r = 0;
    const h = [sx / 2, sy / 2, sz / 2],
      e = Math.min(r, h[0], h[1], h[2]),
      ids = {},
      from = this.idx.length;
    // trois sommets par coin, un par face : le chanfrein entre eux paraît rond grâce aux normales
    for (let c = 0; c < 8; c++)
      for (let ax = 0; ax < 3; ax++) {
        const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1],
          p = s.map((k, i) => k * (h[i] - (i === ax ? 0 : e))),
          n = [0, 0, 0];
        n[ax] = s[ax];
        ids[c * 3 + ax] = this.vert(cx + p[0], cy + p[1], cz + p[2], ...n, mat);
      }
    const at = (x, y, z, ax) => ids[(x | (y << 1) | (z << 2)) * 3 + ax];
    for (let ax = 0; ax < 3; ax++) {
      const b = (ax + 1) % 3,
        c = (ax + 2) % 3,
        corner = (sa, sb, sc, face) => {
          const k = [0, 0, 0];
          k[ax] = sa;
          k[b] = sb;
          k[c] = sc;
          return at(...k, face);
        };
      for (const s of [0, 1]) {
        const q = [corner(s, 0, 0, ax), corner(s, 1, 0, ax), corner(s, 1, 1, ax), corner(s, 0, 1, ax)];
        if (s) this.quad(...q);
        else this.quad(...q.reverse());
      }
      if (e > 0)
        // arêtes parallèles à l'axe
        for (const sb of [0, 1])
          for (const sc of [0, 1]) {
            const q = [
              corner(0, sb, sc, b),
              corner(1, sb, sc, b),
              corner(1, sb, sc, c),
              corner(0, sb, sc, c),
            ];
            if (sb === sc) this.quad(...q.reverse());
            else this.quad(...q);
          }
    }
    if (e > 0)
      for (let c = 0; c < 8; c++) {
        const odd = (c & 1) ^ ((c >> 1) & 1) ^ ((c >> 2) & 1),
          t = [ids[c * 3], ids[c * 3 + 1], ids[c * 3 + 2]];
        if (odd) this.tri(t[0], t[1], t[2]);
        else this.tri(t[0], t[2], t[1]);
      }
    if (!sunk) return;
    const [axis, way] = sunk,
      hidden = (v) => ((Math.floor((v - ids[0]) / 3) >> axis) & 1) === (way > 0 ? 1 : 0),
      tris = this.idx.splice(from);
    for (let i = 0; i < tris.length; i += 3) {
      const t = tris.slice(i, i + 3);
      if (!t.every(hidden)) this.idx.push(...t);
    }
  }

  /**
   * Solide de révolution autour de z : profil [rayon, z] du dedans vers le dehors (z croissant = vers
   * l'extérieur du véhicule) ; les angles de plus de 35 degrés restent vifs.
   */
  lathe(cx, cy, cz, profile, n, mat = this.mat, a0 = 0, a1 = Math.PI * 2) {
    n = this.#round(n);
    const segs = [];
    for (let i = 1; i < profile.length; i++) {
      const [r0, z0] = profile[i - 1],
        [r1, z1] = profile[i],
        l = Math.hypot(r1 - r0, z1 - z0) || 1;
      segs.push([(z1 - z0) / l, -(r1 - r0) / l]); // normale : radiale, puis selon z
    }
    const smooth = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] > 0.8;
    for (let i = 0; i < segs.length; i++) {
      const own = segs[i],
        n0 = smooth(segs[i - 1], own) ? [own[0] + segs[i - 1][0], own[1] + segs[i - 1][1]] : own,
        n1 = smooth(own, segs[i + 1]) ? [own[0] + segs[i + 1][0], own[1] + segs[i + 1][1]] : own,
        ring = [];
      for (let k = 0; k <= n; k++) {
        const a = a0 + ((a1 - a0) * k) / n,
          c = Math.cos(a),
          s = Math.sin(a),
          put = ([r, z], [nr, nz]) => this.vert(cx + r * c, cy + r * s, cz + z, nr * c, nr * s, nz, mat);
        ring.push([put(profile[i], n0), put(profile[i + 1], n1)]);
      }
      for (let k = 0; k < n; k++) {
        const [a, b] = ring[k],
          [c, d] = ring[k + 1];
        if (profile[i][0] > 0) this.tri(a, c, d);
        if (profile[i + 1][0] > 0) this.tri(a, d, b);
      }
    }
  }

  /** Tube le long de points [x, y, z] ; r : rayon, ou un rayon par point. ry : aplatissement vertical. */
  tube(pts, r, n = 8, mat = this.mat, caps = true) {
    if (this.detail < 0.5 && Math.max(...[r].flat()) < 0.24) return;
    n = this.#round(n);
    const P = pts.map((p) => new T.Vector3(...p)),
      up = new T.Vector3(),
      side = new T.Vector3(),
      dir = new T.Vector3(),
      rings = [];
    P.forEach((p, i) => {
      dir.subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
      if (!i) up.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0);
      side.crossVectors(dir, up).normalize();
      up.crossVectors(side, dir).normalize();
      const rad = Array.isArray(r) ? r[i] : r,
        ring = [];
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          nx = side.x * c + up.x * s,
          ny = side.y * c + up.y * s,
          nz = side.z * c + up.z * s;
        ring.push(this.vert(p.x + nx * rad, p.y + ny * rad, p.z + nz * rad, nx, ny, nz, mat));
      }
      rings.push(ring);
    });
    for (let i = 1; i < rings.length; i++)
      for (let k = 0; k < n; k++)
        this.quad(rings[i - 1][k], rings[i][k], rings[i][k + 1], rings[i - 1][k + 1]);
    if (!caps) return;
    for (const end of [0, P.length - 1]) {
      const s = end ? 1 : -1;
      dir.subVectors(P[end], P[end ? end - 1 : 1]).normalize();
      const rad = Array.isArray(r) ? r[end] : r,
        c = this.vert(
          ...P[end]
            .clone()
            .addScaledVector(dir, rad * 0.35)
            .toArray(),
          ...dir.toArray(),
          mat,
        );
      for (let k = 0; k < n; k++)
        if (s < 0) this.tri(c, rings[end][k], rings[end][k + 1]);
        else this.tri(c, rings[end][k + 1], rings[end][k]);
    }
  }

  /** Ellipsoïde ; y0 : on ne garde que ce qui est au-dessus de cette fraction de la hauteur (-1 : tout). */
  ball(cx, cy, cz, rx, ry, rz, n = 12, mat = this.mat, y0 = -1) {
    if (this.detail < 0.5 && Math.max(rx, ry, rz) < 0.8) return;
    n = this.#round(n);
    const m = Math.max(4, Math.round(n / 2)),
      low = Math.asin(y0),
      rows = [];
    for (let j = 0; j <= m; j++) {
      const b = low + ((Math.PI / 2 - low) * j) / m,
        row = [];
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2,
          x = Math.cos(b) * Math.cos(a),
          y = Math.sin(b),
          z = -Math.cos(b) * Math.sin(a);
        row.push(this.vert(cx + x * rx, cy + y * ry, cz + z * rz, x / rx, y / ry, z / rz, mat));
      }
      rows.push(row);
    }
    for (let j = 0; j < m; j++)
      for (let k = 0; k < n; k++) {
        if (j || y0 > -1) this.tri(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1]);
        if (j < m - 1) this.tri(rows[j][k], rows[j + 1][k + 1], rows[j + 1][k]);
      }
  }

  /**
   * Peau tendue sur des sections : chaque section est une boucle fermée de points [x, y, z], toutes de même
   * longueur, dans le sens direct vu de l'avant (+x). Normales lissées sur la surface.
   */
  loft(sections, mat = this.mat, caps = true) {
    const n = sections[0].length,
      m = sections.length,
      sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      ids = sections.map((s, i) =>
        s.map((p, k) => {
          const along = sub(sections[Math.min(i + 1, m - 1)][k], sections[Math.max(i - 1, 0)][k]),
            around = sub(s[(k + 1) % n], s[(k + n - 1) % n]);
          return this.vert(...p, ...cross(around, along), mat);
        }),
      );
    for (let i = 1; i < m; i++)
      for (let k = 0; k < n; k++) {
        const l = (k + 1) % n;
        this.quad(ids[i - 1][k], ids[i - 1][l], ids[i][l], ids[i][k]);
      }
    if (!caps) return;
    this.face([...sections[0]].reverse(), mat);
    this.face(sections[m - 1], mat);
  }

  /** Volume renflé : sections [x, y, demi-largeur, demi-hauteur, carrure] de l'arrière vers l'avant. */
  pod(sections, mat = this.mat, n = 14) {
    n = this.#round(n);
    this.loft(
      sections.map(([x, y, hw, hh, sq = 2.4]) =>
        Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2,
            c = Math.cos(a),
            s = Math.sin(a),
            r = (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (-1 / sq);
          return [x, y + hh * c * r, hw * s * r];
        }),
      ),
      mat,
    );
  }
  /** Profil [x, y] (sens direct vu de la droite, z > 0) extrudé de z0 à z1. */
  prism(pts, z0, z1, mat = this.mat) {
    this.face(pts.map(([x, y]) => [x, y, z1]), mat); // prettier-ignore
    this.face(pts.map(([x, y]) => [x, y, z0]).reverse(), mat); // prettier-ignore
    pts.forEach(([x, y], i) => {
      const [u, v] = pts[(i + 1) % pts.length];
      this.face([[x, y, z0], [u, v, z0], [u, v, z1], [x, y, z1]], mat); // prettier-ignore
    });
  }
  /** Ajoute un autre maillage, décalé de dx vers l'avant. */
  append(other, dx = 0) {
    const n = this.count,
      put = (to, from) => {
        for (const v of from) to.push(v);
      };
    for (const k of ['nor', 'tint', 'surf']) put(this[k], other[k]);
    other.pos.forEach((v, i) => this.pos.push(i % 3 ? v : v + dx));
    other.move.forEach((v, i) => this.move.push(i % 4 ? v : v + dx * FIXED));
    for (const i of other.idx) this.idx.push(i + n);
  }

  /** Retire les sommets qu'aucun triangle n'utilise plus. */
  compact() {
    const to = new Map();
    for (const v of this.idx) if (!to.has(v)) to.set(v, 0);
    const kept = [...to.keys()].sort((a, b) => a - b);
    kept.forEach((v, i) => to.set(v, i));
    for (const [name, k] of [
      ['pos', 3],
      ['nor', 3],
      ['tint', 4],
      ['surf', 4],
      ['move', 4],
    ])
      // prettier-ignore
      this[name] = kept.flatMap((v) => this[name].slice(v * k, v * k + k));
    this.idx = this.idx.map((v) => to.get(v));
  }

  /** Attributs et indices prêts pour la carte graphique (voir toGeometry). */
  arrays() {
    return {
      position: new Float32Array(this.pos),
      normal: Int16Array.from(this.nor, (v) => Math.round(v * 32767)),
      aTint: Uint8Array.from(this.tint),
      aSurf: Uint8Array.from(this.surf),
      aMove: Int16Array.from(this.move),
      index: new Uint32Array(this.idx),
    };
  }
}
const LAYOUT = {
  position: [3, false],
  normal: [3, true],
  aTint: [4, true],
  aSurf: [4, true],
  aMove: [4, false],
};
/** Géométrie three.js tirée de MeshBuilder.arrays(). */
function toGeometry({ index, ...arrays }) {
  const g = new T.BufferGeometry();
  for (const name in LAYOUT) g.setAttribute(name, new T.BufferAttribute(arrays[name], ...LAYOUT[name]));
  return g.setIndex(new T.BufferAttribute(index, 1));
}

export { EMIT, FIXED, MOVE, MeshBuilder, SLOT, matter, toGeometry };
