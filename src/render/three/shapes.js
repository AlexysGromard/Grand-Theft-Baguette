// Formes du mobilier : boîtes aux arêtes adoucies, pièces tournées, tubes et tôles découpées. Module sans DOM.
import * as T from 'three';
import { TAU } from '../../core/utils.js';

function geometry(position, normal, uv, index) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/**
 * Boîte centrée aux arêtes chanfreinées. Les sommets gardent la normale de leur face : le chanfrein passe de
 * l'une à l'autre et accroche la lumière comme un arrondi. uv : chaque face couvre toute l'image.
 */
function roundBox(w, h, d, bevel = 0.12) {
  const half = [w / 2, h / 2, d / 2],
    b = Math.min(bevel * Math.min(w, h, d) + 0.05, 0.9, Math.min(w, h, d) * 0.45),
    pos = [],
    nor = [],
    uv = [],
    index = [],
    id = {}; // `${axe}${signes}` -> sommet
  const key = (axis, s) => axis + ':' + s.join();
  for (let axis = 0; axis < 3; axis++)
    for (const side of [-1, 1]) {
      const [i, j] = [(axis + 1) % 3, (axis + 2) % 3],
        quad = [];
      for (const [a, c] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const s = [0, 0, 0],
          p = [0, 0, 0],
          n = [0, 0, 0];
        s[axis] = side;
        s[i] = a;
        s[j] = c;
        for (let k = 0; k < 3; k++) p[k] = s[k] * (half[k] - (k === axis ? 0 : b));
        n[axis] = side;
        quad.push((id[key(axis, s)] = pos.length / 3));
        pos.push(...p);
        nor.push(...n);
        // image droite vue de l'extérieur, le haut vers +y (vers -z sur les faces horizontales)
        const [x, y, z] = s;
        uv.push(
          axis === 0 ? (1 - z * side) / 2 : axis === 2 ? (1 + x * side) / 2 : (1 + x) / 2,
          axis === 1 ? (1 - z * side) / 2 : (1 + y) / 2,
        );
      }
      const [p, q, r, t] = quad;
      if (side > 0) index.push(p, q, r, p, r, t);
      else index.push(p, r, q, p, t, r);
    }
  const v = new T.Vector3(),
    e = new T.Vector3(),
    f = new T.Vector3(),
    at = (k) => new T.Vector3().fromArray(pos, k * 3),
    /** Triangle tourné vers l'extérieur de la boîte. */
    tri = (a, c, o) => {
      const A = at(a);
      e.copy(at(c)).sub(A);
      f.copy(at(o)).sub(A);
      v.crossVectors(e, f);
      if (v.dot(A) >= 0) index.push(a, c, o);
      else index.push(a, o, c);
    };
  for (const x of [-1, 1])
    for (const y of [-1, 1]) for (const z of [-1, 1]) tri(...[0, 1, 2].map((a) => id[key(a, [x, y, z])]));
  for (let axis = 0; axis < 3; axis++) {
    const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const a of [-1, 1])
      for (const c of [-1, 1]) {
        const s = [0, 0, 0];
        s[i] = a;
        s[j] = c;
        const end = (face, along) => {
          const q = s.slice();
          q[axis] = along;
          return id[key(face, q)];
        };
        tri(end(i, -1), end(i, 1), end(j, 1));
        tri(end(i, -1), end(j, 1), end(j, -1));
      }
  }
  return geometry(pos, nor, uv, index);
}

const CREASE = Math.cos(0.6); // au-delà, l'arête reste vive
/**
 * Pièce tournée autour de y. profile : [[rayon, altitude], ...] de bas en haut ; flutes : cannelures creusées de
 * `depth` (part du rayon) ; turn : angle de départ (pièces à 4, 6 ou 8 pans). uv : l'image fait un tour.
 */
function lathe(profile, seg = 12, { flutes = 0, depth = 0.12, turn = 0, sharp = seg <= 8 } = {}) {
  const pos = [],
    nor = [],
    uv = [],
    index = [];
  const slope = profile.slice(1).map(([r, y], i) => {
    const dr = r - profile[i][0],
      dy = y - profile[i][1],
      l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  });
  const low = profile[0][1],
    tall = profile.at(-1)[1] - low || 1;
  const row = (i, n) => {
    const [r, y] = profile[i],
      start = pos.length / 3;
    for (let k = 0; k <= seg; k++)
      for (const half of sharp ? [-0.5, 0.5] : [0]) {
        const a = turn + (k / seg) * TAU,
          k0 = 1 - depth * (0.5 + 0.5 * Math.cos(a * flutes)),
          R = flutes ? r * k0 : r,
          lean = flutes ? Math.atan((depth * flutes * Math.sin(a * flutes)) / 2 / k0) : 0,
          an = a - lean + (half * TAU) / seg;
        pos.push(Math.cos(a) * R, y, -Math.sin(a) * R);
        nor.push(Math.cos(an) * n[0], n[1], -Math.sin(an) * n[0]);
        uv.push(k / seg, (y - low) / tall);
      }
    return start;
  };
  const per = sharp ? 2 : 1;
  let prev = null;
  slope.forEach((n, i) => {
    const smooth = (o) => o && o[0] * n[0] + o[1] * n[1] > CREASE,
      mean = (o) => {
        const l = Math.hypot(o[0] + n[0], o[1] + n[1]);
        return [(o[0] + n[0]) / l, (o[1] + n[1]) / l];
      };
    const bottom = prev !== null && smooth(slope[i - 1]) ? prev : row(i, n),
      top = row(i + 1, smooth(slope[i + 1]) ? mean(slope[i + 1]) : n);
    for (let k = 0; k < seg; k++) {
      const a = bottom + k * per + (sharp ? 1 : 0),
        b = a + 1,
        c = top + k * per + (sharp ? 1 : 0),
        d = c + 1;
      if (profile[i][0] > 1e-6) index.push(a, b, d);
      if (profile[i + 1][0] > 1e-6) index.push(a, d, c);
    }
    prev = top;
  });
  return geometry(pos, nor, uv, index);
}
/** Cylindre plein debout sur y = 0, aux bords adoucis. */
const drum = (r, h, seg = 16, r2 = r) => {
  const b = Math.min(0.25, r * 0.18, r2 * 0.18, h * 0.3);
  return lathe(
    [
      [0, 0],
      [r - b, 0],
      [r, b],
      [r2, h - b],
      [r2 - b, h],
      [0, h],
    ],
    seg,
  );
};

/** Tube le long d'une courbe lisse ; r : un rayon, ou une liste de rayons répartie sur la longueur. */
function tube(points, r, { seg = 6, steps = (points.length - 1) * 3, flat = 1 } = {}) {
  const pts = points.map((p) => new T.Vector3(...p)),
    curve = pts.length > 2 ? new T.CatmullRomCurve3(pts, false, 'centripetal') : new T.LineCurve3(...pts),
    { normals, binormals, tangents } = curve.computeFrenetFrames(steps),
    list = Array.isArray(r) ? r : [r, r],
    pos = [],
    nor = [],
    uv = [],
    index = [],
    n = new T.Vector3(),
    p = new T.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      f = t * (list.length - 1),
      k0 = Math.min(list.length - 2, Math.floor(f)),
      rad = list[k0] + (list[k0 + 1] - list[k0]) * (f - k0),
      c = curve.getPoint(t);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * TAU;
      n.copy(normals[i])
        .multiplyScalar(Math.cos(a))
        .addScaledVector(binormals[i], Math.sin(a) * flat);
      p.copy(c).addScaledVector(n, rad);
      n.normalize();
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(k / seg, t);
    }
  }
  const flip = n.crossVectors(normals[0], binormals[0]).dot(tangents[0]) < 0,
    tri = (a, b, c) => (flip ? index.push(a, c, b) : index.push(a, b, c));
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < seg; k++) {
      const a = i * (seg + 1) + k,
        b = a + seg + 1;
      tri(a, a + 1, b);
      tri(b, a + 1, b + 1);
    }
  // bouts fermés
  for (const [row, s] of [
    [0, -1],
    [steps, 1],
  ]) {
    const c = pos.length / 3,
      t = tangents[row];
    for (let k = 0; k <= seg; k++) {
      const q = (row * (seg + 1) + k) * 3;
      pos.push(pos[q], pos[q + 1], pos[q + 2]);
      nor.push(t.x * s, t.y * s, t.z * s);
      uv.push(0, 0);
    }
    for (let k = 1; k < seg - 1; k++) s > 0 ? tri(c, c + k, c + k + 1) : tri(c, c + k + 1, c + k);
  }
  return geometry(pos, nor, uv, index);
}

/** Tôle découpée : contour [[x, y], ...] (lissé si `smooth`), épaisse de d, centrée sur z = 0, trous éventuels. */
function plate(outline, d, { smooth = false, holes = [], bevel = 0.15 } = {}) {
  const path = (pts, P) => {
    const v = pts.map(([x, y]) => new T.Vector2(x, y));
    return new P(smooth ? new T.SplineCurve([...v, v[0]]).getPoints(v.length * 3).slice(0, -1) : v);
  };
  const shape = path(outline, T.Shape);
  shape.holes = holes.map((h) => path(h, T.Path));
  const g = new T.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
  }).translate(0, 0, -d / 2 + bevel);
  return indexed(g);
}

/** Pan vertical tourné vers +z, qui montre toute l'image. */
const quad = (w, h) => new T.PlaneGeometry(w, h);
/** Boule à l'échelle, plus lisse que facettée. */
const ball = (r, seg = 12) => new T.SphereGeometry(r, seg, Math.ceil(seg * 0.65));
const ring = (r, thick, seg = 20, tubeSeg = 6) => new T.TorusGeometry(r, thick, tubeSeg, seg);

/**
 * Coque de bateau, l'avant vers +x. stations : [x, demi-largeur au pont, altitude du pont, altitude de la quille].
 * Le pont n'est pas compris (voir deckOf). below : ne garde que ce qui est sous cette altitude (ligne de flottaison).
 */
function hull(stations, below = Infinity) {
  // de bord à bord : [part de la largeur, part de la hauteur sous le pont]
  const section = [
      [1, 0],
      [0.99, 0.25],
      [0.95, 0.6],
      [0.82, 0.88],
      [0.5, 1],
    ],
    width = (h) => {
      const i = Math.max(
          1,
          section.findIndex((p) => p[1] >= h),
        ),
        [[w0, h0], [w1, h1]] = [section[i - 1], section[i]];
      return w0 + ((w1 - w0) * (h - h0)) / (h1 - h0);
    },
    pos = [],
    uv = [],
    index = [],
    n = section.length * 2;
  stations.forEach(([x, w, top, keel], i) => {
    const cut = Math.min(1, Math.max(0, (top - below) / (top - keel))),
      side = section.map(([, h]) => cut + (1 - cut) * h);
    for (const [s, h] of [...side.map((v) => [1, v]), ...side.map((v) => [-1, v]).reverse()]) {
      pos.push(x, top + (keel - top) * h, s * width(h) * w);
      uv.push(i / (stations.length - 1), 1 - h);
    }
  });
  for (let i = 0; i + 1 < stations.length; i++)
    for (let k = 0; k + 1 < n; k++) {
      const a = i * n + k,
        b = a + n;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  // tableau de poupe et bout de l'étrave, à arêtes vives
  for (const [i, back] of [
    [0, true],
    [stations.length - 1, false],
  ]) {
    const a = pos.length / 3;
    pos.push(...pos.slice(i * n * 3, (i + 1) * n * 3));
    uv.push(...uv.slice(i * n * 2, (i + 1) * n * 2));
    for (let k = 1; k + 1 < n; k++) index.push(a, a + k + back, a + k + !back);
  }
  const g = geometry(pos, pos, uv, index);
  g.computeVertexNormals();
  return g;
}
/** Pont plat qui suit le bord des mêmes stations, en retrait de `inset`. */
function deckOf(stations, inset = 0) {
  const pos = [],
    uv = [],
    nor = [],
    index = [];
  stations.forEach(([x, w, top], i) => {
    for (const s of [-1, 1]) {
      pos.push(x, top, s * Math.max(0, w - inset));
      nor.push(0, 1, 0);
      uv.push(i / (stations.length - 1), (s + 1) / 2);
    }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  return geometry(pos, nor, uv, index);
}

/** Palme : une nervure courbée vers +x et ses folioles, visibles des deux côtés. */
function frond(len, droop, pairs = 11) {
  const pos = [],
    nor = [],
    uv = [],
    index = [],
    spine = (t) => [len * Math.sin(t * 1.35) * 0.95, len * (0.42 * Math.sin(t * 1.9) - droop * t * t), 0],
    tri = (a, b, c) => {
      const i = pos.length / 3;
      pos.push(...a, ...b, ...c);
      for (let k = 0; k < 3; k++) {
        nor.push(0.25, 0.95, 0.1);
        uv.push(0, 0);
      }
      index.push(i, i + 1, i + 2, i, i + 2, i + 1);
    };
  for (let k = 1; k <= pairs; k++) {
    const t = k / pairs,
      a = spine(t - 0.4 / pairs),
      b = spine(t + 0.4 / pairs),
      reach = len * 0.34 * Math.sin(Math.PI * (0.12 + 0.8 * t)),
      tip = spine(Math.min(1.1, t + 0.16));
    for (const s of [-1, 1]) tri(a, b, [tip[0], tip[1] - reach * 0.45, s * reach]);
    if (k > 1) {
      const c = spine(t - 1.4 / pairs);
      tri([c[0], c[1], -0.25], [c[0], c[1], 0.25], b);
    }
  }
  return geometry(pos, nor, uv, index);
}

function indexed(g) {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}

export { ball, deckOf, drum, frond, hull, indexed, lathe, plate, quad, ring, roundBox, tube };
