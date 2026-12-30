// Portière du conducteur : prise dans la carrosserie déjà construite, le long de ses joints, pour que le véhicule
// fermé reste le même au triangle près. Ce qu'elle découvre (feuillures, seuil, tablier, jambes du conducteur)
// n'existe que portière ouverte (MOVE.open). Module pur, sans DOM.
import { ShapeUtils, Vector2 } from 'three';
import { MOVE, SLOT } from './meshBuilder.js';
import { every } from './panels.js';
import { MAT } from './vehiclePalette.js';

const { PI, abs, cos, hypot, max, min, sin } = Math;
const lerp = (a, b, k) => a + (b - a) * k,
  unit = (v) => min(1, max(0, v));
const OPENING = 65, // degrés
  FLOOR = 4.6; // plancher de l'habitacle

/** Mouvement d'une portière battante : aMove porte l'axe en x et z, et l'angle d'ouverture, en degrés, en y. */
const swing = (x, z, angle = OPENING) => [x, angle, z, MOVE.door];
const shown = ([x, y, z, kind], flag = MOVE.open) => [x, y, z, kind + flag];

/**
 * Découpe les triangles [i0, i1[ du maillage le long de f(x, y, z) = 0 ; ceux du côté négatif prennent le mouvement
 * `move`. `side` : le côté du véhicule concerné. Une liste de fonctions affines découpe exactement même de grandes
 * facettes. Les points créés restent sur les facettes d'origine : la surface ne change pas. whole(ids, d) peut
 * décider du sort d'un triangle entier. Renvoie les côtés créés, [a, b, matière].
 */
function carve(mesh, i0, i1, f, move, { side = -1, whole = null } = {}) {
  const fs = Array.isArray(f) ? f : [f],
    { pos, nor, tint, surf } = mesh,
    tail = mesh.idx.splice(i1),
    tris = mesh.idx.splice(i0),
    twins = new Map(),
    cuts = new Map(),
    edges = [];
  const at = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]],
    copy = (v, to = null) => {
      for (let k = 0; k < 3; k++) (pos.push(pos[v * 3 + k]), nor.push(nor[v * 3 + k]));
      for (let k = 0; k < 4; k++) (tint.push(tint[v * 4 + k]), surf.push(surf[v * 4 + k]));
      if (to) mesh.pushMove(to);
      else mesh.move.push(...mesh.move.slice(v * 4, v * 4 + 4));
      return mesh.count - 1;
    },
    twin = (v, to) => {
      const key = `${v}/${to}`;
      if (!twins.has(key)) twins.set(key, copy(v, to));
      return twins.get(key);
    };
  const cross = (g, k, a, b) => {
    // toujours dans le même sens : deux triangles voisins coupent leur côté commun au même point
    const [p, q] = [at(a), at(b)],
      i = p.findIndex((v, n) => v !== q[n]);
    if (p[i] > q[i]) return cross(g, k, b, a);
    const key = `${k}/${a}/${b}`;
    if (cuts.has(key)) return cuts.get(key);
    const value = (u) => g(...p.map((v, n) => lerp(v, q[n], u)));
    let [lo, hi, flo, fhi] = [0, 1, value(0), value(1)],
      u = 0.5;
    for (let n = 0; n < 12; n++) {
      u = n < 6 ? lo + ((hi - lo) * flo) / (flo - fhi) : (lo + hi) / 2;
      const v = value(u);
      if (abs(v) < 1e-4) break;
      if (v > 0 === flo > 0) [lo, flo] = [u, v];
      else [hi, fhi] = [u, v];
    }
    const c = copy(a);
    for (let n = 0; n < 3; n++) {
      pos[c * 3 + n] = lerp(p[n], q[n], u);
      nor[c * 3 + n] = lerp(nor[a * 3 + n], nor[b * 3 + n], u);
    }
    const l = hypot(...nor.slice(c * 3, c * 3 + 3)) || 1;
    for (let n = 0; n < 3; n++) nor[c * 3 + n] /= l;
    cuts.set(key, c);
    return c;
  };
  const fan = (poly, to) => {
    const ids = to ? poly.map((v) => twin(v, to)) : poly;
    for (let i = 2; i < ids.length; i++) mesh.idx.push(ids[0], ids[i - 1], ids[i]);
  };
  for (let i = 0; i < tris.length; i += 3) {
    const tri = tris.slice(i, i + 3),
      fixed = mesh.move[tri[0] * 4 + 3] !== MOVE.body || tri.some((v) => pos[v * 3 + 2] * side < 0);
    if (fixed) {
      mesh.idx.push(...tri);
      continue;
    }
    if (whole) {
      const to = whole(
        tri,
        tri.map((v) => fs[0](...at(v))),
      );
      if (to !== undefined) {
        fan(tri, to);
        continue;
      }
    }
    let inside = tri;
    const rest = [],
      made = [];
    fs.forEach((g, k) => {
      if (!inside.length) return;
      const d = inside.map((v) => g(...at(v)) || 1e-9),
        a = [],
        b = [];
      if (d.every((v) => v < 0)) return;
      const ends = [];
      inside.forEach((v, n) => {
        const m = (n + 1) % inside.length;
        (d[n] < 0 ? a : b).push(v);
        if (d[n] < 0 !== d[m] < 0) {
          const c = cross(g, k, v, inside[m]);
          a.push(c);
          b.push(c);
          ends.push(d[n] < 0 ? [1, c] : [0, c]); // sortie, puis entrée
        }
      });
      inside = a.length > 2 ? a : [];
      if (b.length > 2) rest.push(b);
      if (ends.length === 2) made.push(ends.sort((p, q) => p[0] - q[0]).map((e) => e[1]));
    });
    if (!inside.length) mesh.idx.push(...tri);
    else {
      for (const p of rest) fan(p, null);
      fan(inside, move);
      for (const [a, b] of made) edges.push([a, b]);
    }
  }
  for (const v of tail) mesh.idx.push(v);
  return edges;
}

/** Matière d'un sommet, pour prolonger une tôle dans sa feuillure. */
const matterOf = ({ tint, surf }, v) => ({
  r: tint[v * 4],
  g: tint[v * 4 + 1],
  b: tint[v * 4 + 2],
  emit: tint[v * 4 + 3],
  slot: surf[v * 4],
  rough: surf[v * 4 + 1] / 255,
  metal: surf[v * 4 + 2] / 255,
  coat: surf[v * 4 + 3] / 255,
});
/** Quadrilatère tourné vers le point `to`. */
function facing(mesh, q, to, mat) {
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    [u, w] = [sub(q[2], q[0]), sub(q[3], q[1])],
    n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
    d = sub(to, q[0]);
  mesh.face(n[0] * d[0] + n[1] * d[1] + n[2] * d[2] > 0 ? q : [...q].reverse(), mat);
}
/**
 * Lignes brisées suivant les côtés d'une découpe, bout à bout, sans les points à moins de `tol` d'une droite :
 * listes de points { p, mat }, mat étant la matière du segment qui suit.
 */
function chains(from, edges, tol = 0.07) {
  const at = (v) => [from.pos[v * 3], from.pos[v * 3 + 1], from.pos[v * 3 + 2]],
    key = (p) => p.map((v) => Math.round(v * 200)).join(),
    list = edges.map(([a, b]) => ({ p: at(a), q: at(b), mat: matterOf(from, a) })),
    starts = new Map(list.map((e) => [key(e.p), e])),
    ends = new Set(list.map((e) => key(e.q))),
    used = new Set(),
    out = [];
  const follow = (e) => {
    const line = [{ p: e.p, mat: e.mat }];
    for (; e && !used.has(e); e = starts.get(key(e.q))) {
      used.add(e);
      line.at(-1).mat = e.mat;
      line.push({ p: e.q, mat: e.mat });
    }
    if (line.length > 1) out.push(line);
  };
  for (const e of list) if (!ends.has(key(e.p))) follow(e);
  for (const e of list) if (!used.has(e)) follow(e);
  // une optique ou un bandeau en retrait laisse un petit décalage : on raccorde
  for (let i = 0; i < out.length; i++) {
    const end = out[i].at(-1).p,
      gap = (line) => (line === out[i] ? 9 : hypot(...line[0].p.map((v, k) => v - end[k]))),
      next = out.reduce((a, b) => (gap(b) < gap(a) ? b : a));
    if (gap(next) > 1.2) continue;
    out[i].push(...next);
    out.splice(out.indexOf(next), 1);
    i = -1;
  }
  const same = (a, b) => ['r', 'g', 'b', 'slot', 'emit'].every((k) => a[k] === b[k]),
    straighten = (line) => {
      const [{ p }, { p: q }] = [line[0], line.at(-1)],
        d = q.map((v, i) => v - p[i]),
        l = d.reduce((t, v) => t + v * v, 0) || 1;
      let far = tol,
        k = 0;
      for (let i = 1; i < line.length - 1; i++) {
        const e = line[i].p.map((v, n) => v - p[n]),
          u = unit(e.reduce((t, v, n) => t + v * d[n], 0) / l),
          gap = same(line[i].mat, line[i - 1].mat) ? hypot(...e.map((v, n) => v - d[n] * u)) : 1e3 - i;
        if (gap > far) [far, k] = [gap, i];
      }
      return k ? [...straighten(line.slice(0, k + 1)).slice(0, -1), ...straighten(line.slice(k))] : [line[0], line.at(-1)]; // prettier-ignore
    };
  return out.map(straighten);
}
/**
 * Chants le long d'une découpe : celui de la portière, tourné vers le dehors, et la feuillure qui lui répond.
 * deep(point) : le même point au fond de l'épaisseur ; mid : le milieu de la portière.
 */
function flanges(mesh, lines, move, mid, deep, mat = null) {
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1].p, line[i].p],
        quad = [p, q, deep(q), deep(p)],
        m = mat || line[i - 1].mat,
        out = p.map((v, k) => (k < 2 ? 2 * v - mid[k] : v));
      mesh.moving(...shown(move), () => facing(mesh, quad, out, m));
      mesh.moving(0, 0, 0, MOVE.open, () => facing(mesh, quad, [mid[0], mid[1], p[2]], m));
    }
}
/** Panneau plat à la profondeur z, vu du côté `to`, de contour [x, y] quelconque. */
function sheet(mesh, pts, z, to, mat) {
  for (const t of ShapeUtils.triangulateShape(
    pts.map(([x, y]) => new Vector2(x, y)),
    [],
  )) {
    // prettier-ignore
    const [a, b, c] = t.map((i) => [...pts[i], z]),
      up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    mesh.face(up > 0 === to > z ? [a, b, c] : [a, c, b], mat);
  }
}

/** Contour de la portière d'une voiture, vue de profil, et ses points utiles (repère de la voiture, côté gauche). */
function doorPlan(C) {
  const { P, X, edge, rail, fa, rw, arch, xwf, xm, xf, xr, belt, cab, wb, planH, roofY } = C,
    w = min(wb - 0.6, C.hw - 2.3), // flanc intérieur de la portière ouverte
    low = P.sill + P.sillH + 0.5,
    xB = P.doorB === undefined ? X(P.xB) : P.doorB,
    x0 = min(xwf - 1.2, fa - arch - 0.9),
    top = rail(x0) - 0.1,
    ahead = planH.at(planH.front - ((P.pillarA ?? 0.9) - 0.45) / planH.total),
    pillar = (y) => xm + ahead.X * (xf(max(y, belt)) - xm),
    // la portière d'un fourgon passe au-dessus de la roue, jusqu'au pied du pare-brise
    wide = arch > 0 && pillar(belt) > x0 + 2 && !!P.overWheel,
    front = (y) => (wide ? pillar(belt) + 0.3 : x0 + 0.6 * unit((y - low - 1) / (top - low - 1))),
    across = (x, y) => (x > xm ? (x - xm) / (xf(y) - xm) : (x - xm) / (xm - xr(y))),
    half = (x, y) => {
      const k = max(0, (y - belt) / cab),
        n = x > xm ? (P.cabF ?? 4) : (P.cabR ?? 5);
      return (wb - P.tumble * cab * (0.75 * k + 0.25 * k * k)) * max(0, 1 - abs(across(x, y)) ** n) ** (1 / n);
    },
    roofline = (x, y) => roofY - P.roofCrown - P.camber * min(1, abs(across(x, y))) ** 2.5 - (P.roofR ?? 1.5) * 0.75; // prettier-ignore
  const skin = (x, y) =>
      every(1.4, xB - x, low - y, x - front(y), arch > 0 ? arch + 0.9 - (x < fa ? hypot(x - fa, y - rw) : y - rw) : -9),
    glazed = (x, y) =>
      every(
        0.7,
        xB - x,
        x - (wide ? pillar(y) : min(pillar(y), x0 + 0.6)),
        y - roofline(x, y) - 0.2,
      ),
    // devant le montant, le coin du pare-brise reste sur la caisse
    ledge = (x, y, z) =>
      max(xB - x, x - front(top), half(min(x, pillar(belt)), belt) - (x > pillar(belt) ? 0.2 : 0.6) - abs(z)),
    // reste de la tôle au pied des vitres, sous la garniture
    lip = (x, y, z) => max(xB - x, x - min(pillar(belt), front(top)), half(x, belt) - 1.9 - abs(z)); // prettier-ignore
  const fore = wide ? pillar(belt) + 0.3 : x0 + 0.6,
    yMid = (low + belt) / 2,
    zAt = (x, y) => C.shell.at(...Object.values(C.sideOf(x, y))).z,
    hx = fore - (P.doorUp ? 1.5 : 0.5),
    hy = yMid + (P.doorUp ? 1 : 0),
    seatX = P.seatX ?? min(C.xrf - 4.5, xwf - 13),
    head = min(roofY - 3.3, belt + cab * 0.62),
    floor = P.floor ?? FLOOR,
    grip = P.handle || [xB + (P.doors > 3 ? 2.6 : 2.8), edge(xB + 2.6) - (P.handleY ?? 2.3)];
  return {
    w, low, xB, fore, wide, belt, skin, glazed, ledge, lip, floor, seatX, yMid, pillar, half, roofline,
    xLow: min(x0, fa - arch - 0.9),
    info: {
      hinge: [hx, hy, -(zAt(hx, P.handle ? belt - 1.5 : hy) - 0.35)],
      handle: [...grip, -zAt(...grip) - 0.25],
      seat: [seatX - 0.7, max(8.2, head - 9.6), -wb * 0.47],
      sill: max(low, floor),
      side: -1,
      kind: P.doorUp ? 'up' : 'swing',
    },
  }; // prettier-ignore
}

/**
 * Prend la portière dans la caisse, une fois la copie en miroir faite. parts : triangles de chaque tôle sur le côté
 * gauche, { shell, deck, house, rest }, en [début, fin[ ; glassPart : pareil pour les vitres.
 */
function cutDoor(C, D, parts, glassPart) {
  const { P, solid: mesh, glass } = C,
    { hinge } = D.info,
    mid = [(D.xB + D.fore) / 2, D.yMid];
  D.move = P.doorUp ? [...hinge, MOVE.lift] : swing(hinge[0], hinge[2]);
  const { move } = D,
    edges = {};
  // les plages se suivent dans le maillage : de la dernière à la première, pour ne pas décaler les autres
  cutTrims(C, D, ...parts.rest);
  const [from, to] = parts.deck,
    after = mesh.idx.length - to;
  carve(mesh, from, to, D.ledge, move);
  carve(mesh, from, mesh.idx.length - after, D.lip, [0, 0, 0, MOVE.shut]);
  edges.shell = carve(mesh, ...parts.shell, D.skin, move);
  edges.house = carve(mesh, ...parts.house, D.glazed, move);
  const outer = (from, list, k = 0.2) => list.filter(([a]) => from.nor[a * 3 + 2] < -k);
  const reach = (line) => line.reduce((t, { p }, i) => t + (i && hypot(...p.map((v, k) => v - line[i - 1].p[k]))), 0),
    [frame] = chains(mesh, outer(mesh, edges.shell, 0.05)).sort((a, b) => reach(b) - reach(a)); // prettier-ignore
  flanges(mesh, [frame], move, mid, ([x, y]) => [x, y, -D.w]);
  // garniture intérieure, à la place du flanc de l'habitacle
  mesh.moving(...shown(move), () => sheet(mesh, frame.map(({ p }) => [p[0], p[1]]), -D.w, 0, MAT.inside)); // prettier-ignore
  const high = [mid[0], (C.belt + C.roofY) / 2],
    shallow = ([x, y, z]) => [x, y, z + 0.5];
  flanges(mesh, chains(mesh, outer(mesh, edges.house)), move, high, shallow);
  const panes = carve(glass, ...glassPart, D.glazed, move);
  flanges(mesh, chains(glass, outer(glass, panes)), move, high, shallow, MAT.black);
  if (!C.lod) {
    // la vitre se voit aussi de l'intérieur, une fois la portière ouverte
    const n = glass.idx.length;
    for (let i = 0; i < n; i += 3) {
      const tri = glass.idx.slice(i, i + 3);
      if (glass.move[tri[0] * 4 + 3] !== move[3]) continue;
      const back = tri.reverse().map((v) => {
        const at = (list, k) => list.slice(v * k, v * k + k);
        return glass.moving(...shown(move), () =>
          glass.vert(...at(glass.pos, 3), ...at(glass.nor, 3).map((c) => -c), matterOf(glass, v)),
        );
      });
      glass.tri(...back);
    }
  }
  attach(mesh, move);
  mesh.moving(0, 0, 0, MOVE.open, () => {
    // creux de la charnière, au pied du montant
    const [a, b] = [D.pillar(C.belt) - 1.5, D.fore + 0.2],
      y = C.edge(D.fore) - 1.3;
    if (!D.wide) mesh.face([[a, y, -C.hw + 1.6], [a, y, -D.w + 2], [b, y, -D.w + 2], [b, y, -C.hw + 1.6]].reverse(), P.skin || MAT.paint); // prettier-ignore
  });
  // montants : l'arrière du cadre, et celui d'une vitre coupée par le bord de la portière (custode avant)
  const post = (x, r) => {
    let y = D.roofline(x, C.roofY - 2);
    while (x > D.pillar(y)) y -= 0.3;
    mesh.tube([C.edge(x), (C.belt + y) / 2, y].map((v) => [x, v, 0.35 - D.half(x, v)]), r, 5, MAT.black, false); // prettier-ignore
  };
  mesh.moving(...shown(move), () => post(D.xB + 0.4, 0.36));
  if (D.pillar(C.belt) < D.fore + 1 || D.wide) return;
  mesh.moving(...shown(move), () => post(D.fore - 0.35, 0.42));
  mesh.moving(0, 0, 0, MOVE.open, () => post(D.fore + 0.35, 0.42));
}
/** Baguettes, lettres et joints : contour de la tôle sous la ligne de vitres, celui des vitres au-dessus. */
const cutTrims = (C, D, from, to) =>
  carve(C.solid, from, to, (x, y) => (y < C.edge(x) + 0.3 ? D.skin : D.glazed)(x, y), D.move, {
    whole: seamRule(C.solid, D),
  });
/** Les joints restent sur la caisse ; celui qui barre une portière de fourgon s'efface quand elle s'ouvre. */
const seamRule = (mesh, D) => (tri, d) => {
  if (mesh.surf[tri[0] * 4] !== SLOT.seam) return undefined;
  return d.every((v) => v < -0.2) ? (D.wide ? [0, 0, 0, MOVE.shut] : D.move) : null;
};
/** Pièces construites avec MOVE.door (poignée, rétroviseur) : elles suivent la portière à gauche, la caisse à droite. */
function attach(mesh, move) {
  for (let v = 0; v < mesh.count; v++)
    if (mesh.move[v * 4 + 3] === MOVE.door && !mesh.move[v * 4 + 1])
      mesh.setMove(v, mesh.pos[v * 3 + 2] < 0 ? move : [0, 0, 0, MOVE.body]);
}

/** Flanc intérieur gauche : entier portière fermée ; ouverte, ce qui l'entoure. */
function innerWall({ solid: mesh, wb }, D, x0, x1, y0, y1, mat) {
  const wall = (a, b, c, d, z = -D.w) =>
      a < b - 0.05 && c < d - 0.05 && mesh.face([[a, c, z], [b, c, z], [b, d, z], [a, d, z]], mat), // prettier-ignore
    { xB, low, fore } = D;
  mesh.moving(0, 0, 0, MOVE.shut, () => wall(x0, x1, y0, y1, 1.2 - wb));
  mesh.moving(0, 0, 0, MOVE.open, () => {
    wall(x0, xB, y0, y1 - 0.5);
    wall(xB, x1, y0, low);
    wall(fore, x1, low, y1 - 0.5);
  });
}

/** Ce que découvre la portière ouverte, et sa garniture. x0, x1 : bouts de la cabine. */
function doorway(C, D, x0, x1) {
  const { solid: mesh, belt, fa, rw, arch, hw, lod } = C,
    { w, xB, xLow, low, floor, move } = D,
    y0 = FLOOR,
    fire = max(x1, D.fore + 0.2),
    m = MAT.inside;
  mesh.moving(0, 0, 0, MOVE.open, () => {
    // tablier, et plancher jusqu'à lui
    mesh.face([[fire, y0, -w - 1.5], [fire, y0, w], [fire, belt, w], [fire, belt, -w - 1.5]], m); // prettier-ignore
    if (fire > x1) mesh.face([[x1, y0, -w], [x1, y0, w], [fire, y0, w], [fire, y0, -w]], m); // prettier-ignore
    if (floor > y0) mesh.face([[x0, floor, -w - 1.5], [x0, floor, w], [fire, floor, w], [fire, floor, -w - 1.5]], m); // prettier-ignore
    if (arch > 0 && fa - arch < fire) {
      // passage de roue vu de la cabine
      const n = lod ? 5 : 9,
        r = arch + 0.9,
        zi = -(hw - 6.6),
        pt = (i, z) => {
          const a = lerp(0, PI, i / n);
          return [min(fire, fa + r * cos(a)), rw + r * sin(a), z];
        };
      for (let i = 0; i < n; i++)
        mesh.face([pt(i, zi), pt(i, -hw + 1), pt(i + 1, -hw + 1), pt(i + 1, zi)].reverse(), m);
      mesh.face(Array.from({ length: n + 1 }, (_, i) => pt(i, zi)), m); // prettier-ignore
    }
    // seuil et baguette de protection
    const len = xLow - xB - 1;
    if (len > 3) mesh.box(xB + len / 2 + 0.2, max(low, y0) - 0.1, -w + 0.2, len, 0.9, 1.4, 0, m);
    if (len > 3 && !lod)
      mesh.box(xB + len / 2 + 0.2, max(low, y0) + 0.1, -w - 0.7, len - 1, 0.24, 0.8, 0, MAT.steel);
    if (floor > y0) {
      mesh.box(D.seatX + 1.8, floor + 1.6, -C.wb * 0.47, 6.6, 2.4, 6.4, 0.7, MAT.insideSoft);
    }
  });
  if (lod) return;
  const L = max(xLow, fa - arch > xB + 4 ? xLow : D.fore - 2) - xB,
    x = xB + L / 2;
  mesh.moving(...shown(move), () => {
    const y = max(low + 1, floor);
    mesh.box(x, belt - 1.7, -w + 0.12, L * 0.8, 2.1, 0.3, 0, MAT.insideSoft);
    mesh.box(x - L * 0.06, lerp(y, belt, 0.42), -w + 0.6, L * 0.62, 0.8, 1.3, 0.3, MAT.insideSoft);
    if (belt - y > 5) mesh.box(x, y + 1.1, -w + 0.4, L * 0.7, 1.9, 0.8, 0, MAT.insideSoft);
    mesh.box(x + L * 0.2, belt - 1.8, -w + 0.4, 1.4, 0.45, 0.3, 0, MAT.chrome);
  });
}
/** Jambes du conducteur, que la portière fermée cache. */
function legs(C, D) {
  const x = D.seatX,
    y = max(FLOOR, D.floor),
    z = -C.wb * 0.47;
  C.solid.moving(0, 0, 0, MOVE.driver + MOVE.open, () => {
    for (const s of [-1, 1]) {
      C.solid.tube([[x - 0.4, y + 3.8, z + s * 1.2], [x + 4.6, y + 4.6, z + s * 1.7], [x + 7.4, y + 1, z + s * 1.5]], [1.35, 1.05, 0.75], 6, MAT.pants); // prettier-ignore
      C.solid.box(x + 8, y + 0.7, z + s * 1.5, 2.3, 0.9, 1, 0, MAT.black);
    }
  });
}

export {
  FLOOR,
  attach,
  carve,
  cutDoor,
  cutTrims,
  doorPlan,
  doorway,
  facing,
  flanges,
  innerWall,
  legs,
  sheet,
  shown,
  swing,
};
