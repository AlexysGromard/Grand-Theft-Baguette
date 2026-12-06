// Le boulevard périphérique (pur : pas de DOM ni three.js, testable).
// Un anneau de cases entre Paris et la banlieue : 2 x 3 voies, terre-plein central, glissières et talus.
// Aux portes, il passe en tranchée sous l'avenue (le drapeau `low` des quais bas, voir quais.js), et des
// bretelles dans le talus le relient à l'avenue. Ailleurs, les rues s'arrêtent au boulevard qui le longe.
import { CELL, HALF_ROAD, LANE, NB, RING, SEG } from './layout.js';

const LO = RING - 1, // indice des cases du périph (côté nord et ouest)
  HI = NB - RING; // côté sud et est
const cc = (k) => k * SEG + CELL + (SEG - CELL) / 2; // centre d'une case
const AXIS = { x0: cc(LO), y0: cc(LO), x1: cc(HI), y1: cc(HI) }; // axe de l'anneau
const LANES = [28, 68, 108]; // axes des trois voies, depuis le terre-plein ; la plus proche est réservée au covoiturage
const MEDIAN = 6, // demi-largeur du terre-plein
  ROAD = 128, // bord de la chaussée
  WALL0 = 134, // glissière en béton, de WALL0 à WALL1 depuis l'axe
  WALL1 = 142,
  CORNER_R = 150, // rayon de l'axe dans les virages des coins
  LIMIT = 90;

const PORTES = [
  { name: 'Porte de Clichy', side: 'N', k: RING + 2 },
  { name: 'Porte de la Chapelle', side: 'N', k: RING + 6 },
  { name: 'Porte de Bagnolet', side: 'E', k: RING + 2 },
  { name: 'Porte de Charenton', side: 'E', k: RING + 7 },
  { name: "Porte d'Italie", side: 'S', k: RING + 6 },
  { name: 'Porte de Versailles', side: 'S', k: RING + 2 },
  { name: 'Porte de Saint-Cloud', side: 'W', k: RING + 7 },
  { name: 'Porte Maillot', side: 'W', k: RING + 2 },
  { name: "Porte d'Asnières", side: 'N', k: RING },
  { name: 'Porte de Clignancourt', side: 'N', k: RING + 4 },
  { name: 'Porte des Lilas', side: 'E', k: RING },
  { name: 'Porte de Vincennes', side: 'E', k: RING + 4 },
  { name: "Porte d'Orléans", side: 'S', k: RING + 4 },
  { name: "Porte d'Ivry", side: 'S', k: RING + 7 },
  { name: 'Porte de Champerret', side: 'W', k: RING },
  { name: 'Porte de la Muette', side: 'W', k: RING + 4 },
];

/* portes : tranchée sous l'avenue et bretelles */
const SLOPE = 180, // longueur de chaque descente, de part et d'autre du pont
  DIP_HALF = HALF_ROAD + SLOPE, // demi-longueur de la tranchée, depuis le milieu de l'avenue
  DIP_Y = -60, // fond de la tranchée, sous le pont
  DROP_OPEN = 90, // haut de la descente, sans chute : on y passe d'un niveau à l'autre
  RAMP_OFF = 190, // axe des bretelles, depuis l'axe du périph (dans le talus)
  RAMP_HALF = 30, // demi-largeur d'une bretelle
  RAMP_R = 45, // rayon du virage entre la bretelle et l'avenue
  RAMP_JOIN = 380, // où la bretelle rejoint la voie de droite, depuis le milieu de l'avenue
  RAMP_BEND = 235; // où elle devient droite, le long du talus

/**
 * Repère d'une porte : along le long du périph (vecteur u), across vers Paris (vecteur n), depuis le point
 * où l'avenue croise l'axe. cw : sens de u dans lequel roule la chaussée intérieure (sens horaire).
 */
function frame(p) {
  const g = p.k * SEG + CELL / 2,
    horiz = p.side === 'N' || p.side === 'S';
  return {
    p,
    horiz,
    u: horiz ? [1, 0] : [0, 1],
    n: { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[p.side],
    A: { N: [g, AXIS.y0], S: [g, AXIS.y1], W: [AXIS.x0, g], E: [AXIS.x1, g] }[p.side],
    cw: p.side === 'N' || p.side === 'E' ? 1 : -1,
  };
}
const toWorld = (f, along, across) => [
  f.A[0] + f.u[0] * along + f.n[0] * across,
  f.A[1] + f.u[1] * along + f.n[1] * across,
];
const toLocal = (f, x, y) => {
  const dx = x - f.A[0],
    dy = y - f.A[1];
  return [dx * f.u[0] + dy * f.u[1], dx * f.n[0] + dy * f.n[1]];
};
/** Rectangle du monde couvrant [a0, a1] le long et [c0, c1] en travers, dans le repère f. */
function localRect(f, a0, a1, c0, c1, flags) {
  const [x0, y0] = toWorld(f, a0, c0),
    [x1, y1] = toWorld(f, a1, c1);
  return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), ...flags };
}
const DIPS = PORTES.map(frame);

/** Tranchée sous le point : { f, along, across } entre ses glissières, ou null. */
function dipAt(x, y) {
  for (const f of DIPS) {
    const [a, c] = toLocal(f, x, y);
    if (Math.abs(a) < DIP_HALF && Math.abs(c) < WALL0) return { f, along: a, across: c };
  }
  return null;
}
/** Niveau dans une tranchée : en bas dans les descentes, inchangé sous le pont ; null hors tranchée. */
function dipLevel(x, y, wasLow) {
  const d = dipAt(x, y);
  if (!d) return null;
  return Math.abs(d.along) < HALF_ROAD ? !!wasLow : true;
}
/** Hauteur de la chaussée du périph au point (x, y), pour qui est en bas : 0 hors tranchée. */
function dipDepth(x, y) {
  const d = dipAt(x, y);
  return d ? DIP_Y * Math.min(1, (DIP_HALF - Math.abs(d.along)) / SLOPE) : 0;
}
/**
 * Obstacles d'une tranchée : la chute depuis le pont vers les descentes (pour ceux d'en haut), et sous le
 * pont, le terre-plein et les glissières que l'avenue coupe en haut (pour ceux d'en bas).
 */
function dipSolids(f) {
  const out = [];
  for (const s of [-1, 1]) {
    const a0 = s * HALF_ROAD,
      a1 = s * (DIP_HALF - DROP_OPEN);
    out.push(localRect(f, Math.min(a0, a1), Math.max(a0, a1), -WALL0, WALL0, { high: true, drop: true }));
    out.push(localRect(f, -HALF_ROAD, HALF_ROAD, s * WALL0, s * WALL1, { under: true }));
  }
  out.push(localRect(f, -HALF_ROAD, HALF_ROAD, -MEDIAN, MEDIAN, { under: true }));
  return out;
}

/* bretelles : chacune est une suite de courbes de Bézier, du périph à l'avenue (sortie) ou l'inverse */
const ang = (v) => Math.atan2(v[1], v[0]);
function bezier([x0, y0], a0, [x3, y3], a3, k0, k3 = k0) {
  return [
    x0,
    y0,
    x0 + Math.cos(a0) * k0,
    y0 + Math.sin(a0) * k0,
    x3 - Math.cos(a3) * k3,
    y3 - Math.sin(a3) * k3,
    x3,
    y3,
  ];
}
function bezierAt(p, t) {
  const u = 1 - t;
  return [
    u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6],
    u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7],
  ];
}
const KAPPA = 0.5523; // poignées d'un quart de cercle
// la bretelle doit rejoindre une partie droite de l'anneau, pas un virage de coin
function straightAt(f, along) {
  const [x, y] = toWorld(f, along, 0),
    v = f.horiz ? x : y,
    lo = f.horiz ? AXIS.x0 : AXIS.y0,
    hi = f.horiz ? AXIS.x1 : AXIS.y1;
  return v > lo + CORNER_R + 20 && v < hi - CORNER_R - 20;
}
/** Carrefour suivant pour qui roule sur l'avenue de la porte f dans le sens v (vers Paris ou la banlieue). */
function nextCrossing(f, v) {
  const cell = f.p.side === 'N' || f.p.side === 'W' ? LO : HI,
    ahead = v[0] + v[1] > 0 ? cell + 1 : cell;
  return f.horiz ? { ti: f.p.k, tj: ahead } : { ti: ahead, tj: f.p.k };
}
const dirOf = (v) => (v[0] > 0.5 ? 0 : v[1] > 0.5 ? 1 : v[0] < -0.5 ? 2 : 3);

function buildRamps() {
  const out = [];
  // sg : côté Paris (chaussée intérieure, sens horaire) ou côté banlieue
  for (const f of DIPS)
    for (const sg of [1, -1])
      for (const exit of [true, false]) {
        const t = sg * f.cw, // sens de la circulation le long de u
          side = exit ? -t : t, // on sort avant la porte, on entre après
          tu = [f.u[0] * t, f.u[1] * t],
          head = ang(tu),
          lane = sg * LANES[2],
          ramp = sg * RAMP_OFF;
        if (!straightAt(f, side * RAMP_JOIN)) continue;
        // cap sur l'avenue : vers Paris en sortant côté Paris, vers la banlieue en sortant côté banlieue
        const av = exit ? [f.n[0] * sg, f.n[1] * sg] : [-f.n[0] * sg, -f.n[1] * sg],
          avHead = ang(av),
          onLane = toWorld(f, side * RAMP_JOIN, lane),
          bend = toWorld(f, side * RAMP_BEND, ramp),
          // coin du virage : là où la bretelle croise la voie de l'avenue
          corner = side * LANE,
          nearTurn = toWorld(f, corner - t * RAMP_R, ramp),
          farTurn = toWorld(f, corner + t * RAMP_R, ramp),
          onAvenue = toWorld(f, corner, ramp + sg * RAMP_R),
          slip = { p: bezier(onLane, head, bend, head, (RAMP_JOIN - RAMP_BEND) * 0.45) },
          turn = exit
            ? { p: bezier(nearTurn, head, onAvenue, avHead, RAMP_R * KAPPA) }
            : { p: bezier(onAvenue, avHead, farTurn, head, RAMP_R * KAPPA) },
          straight = exit ? [bend, nearTurn] : [farTurn, bend],
          line = { p: bezier(straight[0], head, straight[1], head, hypot(straight) / 3) };
        if (!exit) slip.p = bezier(bend, head, onLane, head, (RAMP_JOIN - RAMP_BEND) * 0.45);
        const segs = exit ? [slip, line, turn] : [turn, line, slip],
          ring = { s: ringNearest(onLane[0], onLane[1]).s, off: lane, dir: sg },
          grid = { dir: dirOf(av), ...nextCrossing(f, av) };
        // ouverture dans la glissière, là où la bretelle la traverse
        let a0 = Infinity,
          a1 = -Infinity;
        for (let k = 0; k <= 60; k++) {
          const [x, y] = bezierAt(slip.p, k / 60),
            [a, c] = toLocal(f, x, y);
          if (Math.abs(Math.abs(c) - (WALL0 + WALL1) / 2) < RAMP_HALF + 12) {
            a0 = Math.min(a0, a);
            a1 = Math.max(a1, a);
          }
        }
        // en sortant, on cède le passage à ceux qui roulent déjà sur l'avenue
        if (exit) turn.give = { x: onAvenue[0], y: onAvenue[1], ax: av[0], ay: av[1] };
        out.push({
          porte: f.p,
          f,
          exit,
          segs,
          ring,
          grid,
          // pour entrer : la voiture sur l'avenue, cap av, qui atteint ce point prend la bretelle
          start: exit ? null : { x: onAvenue[0], y: onAvenue[1], dir: dirOf(av), ...nextCrossing(f, av) },
          gap: localRect(f, a0 - 4, a1 + 4, sg * (WALL0 - 1), sg * (WALL1 + 1)),
        });
      }
  return out;
}
const hypot = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

const isRing = (bx, by) =>
  ((bx === LO || bx === HI) && by >= LO && by <= HI) || ((by === LO || by === HI) && bx >= LO && bx <= HI);
const porte = (side, k) => PORTES.find((p) => p.side === side && p.k === k) || null;

/** Le tronçon entre les carrefours (i, j) et (ni, nj) traverse-t-il le périph ? Seulement par une porte. */
function periphEdgeOpen(i, j, ni, nj) {
  if (i === ni) {
    const j0 = Math.min(j, nj);
    if ((j0 === LO || j0 === HI) && i >= RING && i <= HI) return !!porte(j0 === LO ? 'N' : 'S', i);
  } else {
    const i0 = Math.min(i, ni);
    if ((i0 === LO || i0 === HI) && j >= RING && j <= HI) return !!porte(i0 === LO ? 'W' : 'E', j);
  }
  return true;
}

/** Porte sous le point (x, y), ou null : le carrefour entre l'avenue et le périph. */
function porteAt(x, y) {
  for (const p of PORTES) {
    const g0 = p.k * SEG,
      g1 = g0 + CELL,
      c = p.side === 'N' || p.side === 'W' ? cc(LO) : cc(HI);
    const [along, across] = p.side === 'N' || p.side === 'S' ? [x, y] : [y, x];
    if (along > g0 && along < g1 && Math.abs(across - c) < WALL1) return p;
  }
  return null;
}

/**
 * Obstacles d'une case du périph : glissières, terre-plein, talus, et ceux de la rue qu'elle coupe
 * (sa rue ouest pour les côtés nord et sud, sa rue nord pour les côtés est et ouest).
 * water : case sur la Seine (pas de talus, l'eau est déjà un obstacle).
 */
function periphSolids(bx, by, water) {
  const out = [],
    x0 = bx * SEG + CELL,
    y0 = by * SEG + CELL,
    x1 = (bx + 1) * SEG,
    y1 = (by + 1) * SEG,
    xc = cc(bx),
    yc = cc(by);
  let kind = 'wall'; // glissières et terre-plein, puis talus
  const R = (ax0, ay0, ax1, ay1) =>
    out.push({
      x0: Math.min(ax0, ax1),
      y0: Math.min(ay0, ay1),
      x1: Math.max(ax0, ax1),
      y1: Math.max(ay0, ay1),
      [kind]: true,
    });
  const horiz = by === LO || by === HI,
    vert = bx === LO || bx === HI;

  if (horiz && vert) {
    // coin : un bras vers l'intérieur de l'anneau dans chaque direction
    const sx = bx === LO ? 1 : -1,
      sy = by === LO ? 1 : -1,
      ex = sx > 0 ? x1 : x0, // bord de la case côté bras horizontal
      ey = sy > 0 ? y1 : y0;
    R(xc - sx * WALL1, yc - sy * WALL1, ex, yc - sy * WALL0); // glissière extérieure du bras horizontal
    R(xc - sx * WALL1, yc - sy * WALL1, xc - sx * WALL0, ey); // glissière extérieure du bras vertical
    R(xc + sx * WALL0, yc + sy * WALL0, ex, yc + sy * WALL1); // glissières intérieures
    R(xc + sx * WALL0, yc + sy * WALL0, xc + sx * WALL1, ey);
    kind = 'talus';
    if (!water) {
      R(sx > 0 ? x0 : x1, sy > 0 ? y0 : y1, ex, yc - sy * WALL1); // talus extérieurs
      R(sx > 0 ? x0 : x1, yc - sy * WALL1, xc - sx * WALL1, ey);
      R(xc + sx * WALL1, yc + sy * WALL1, ex, ey); // talus intérieur
    }
  } else if (horiz) {
    for (const s of [-1, 1]) R(x0, yc + s * WALL0, x1, yc + s * WALL1);
    R(x0, yc - MEDIAN, x1, yc + MEDIAN);
    kind = 'talus';
    if (!water) {
      R(x0, y0, x1, yc - WALL1);
      R(x0, yc + WALL1, x1, y1);
    }
  } else {
    for (const s of [-1, 1]) R(xc + s * WALL0, y0, xc + s * WALL1, y1);
    R(xc - MEDIAN, y0, xc + MEDIAN, y1);
    kind = 'talus';
    if (!water) {
      R(x0, y0, xc - WALL1, y1);
      R(xc + WALL1, y0, x1, y1);
    }
  }

  // la rue coupée par le périph : glissières continues, et du talus jusqu'au boulevard, sauf aux portes
  if (horiz && bx >= RING) {
    const g0 = bx * SEG,
      g1 = g0 + CELL;
    if (!porte(by === LO ? 'N' : 'S', bx)) {
      kind = 'wall';
      for (const s of [-1, 1]) R(g0, yc + s * WALL0, g1, yc + s * WALL1);
      R(g0, yc - MEDIAN, g1, yc + MEDIAN);
      kind = 'talus';
      if (!water) {
        R(g0, y0, g1, yc - WALL1);
        R(g0, yc + WALL1, g1, y1);
      }
    }
  }
  if (vert && by >= RING) {
    const g0 = by * SEG,
      g1 = g0 + CELL;
    if (!porte(bx === LO ? 'W' : 'E', by)) {
      kind = 'wall';
      for (const s of [-1, 1]) R(xc + s * WALL0, g0, xc + s * WALL1, g1);
      R(xc - MEDIAN, g0, xc + MEDIAN, g1);
      kind = 'talus';
      if (!water) {
        R(x0, g0, xc - WALL1, g1);
        R(xc + WALL1, g0, x1, g1);
      }
    }
  }
  // le terre-plein est une glissière basse : la tranchée le dessine à part dans les descentes
  for (const r of out)
    if (r.wall && Math.abs(Math.min(r.x1 - r.x0, r.y1 - r.y0) - 2 * MEDIAN) < 0.5) r.median = true;
  // glissières ouvertes au passage des bretelles, puis les obstacles des tranchées voisines
  const cut = out.flatMap((r) =>
    r.wall && !r.median ? RAMP_GAPS.reduce((rs, h) => rs.flatMap((q) => minus(q, h)), [r]) : [r],
  );
  const bx0 = bx * SEG,
    by0 = by * SEG,
    bx1 = (bx + 1) * SEG + CELL,
    by1 = (by + 1) * SEG + CELL;
  for (const f of DIPS)
    for (const r of dipSolids(f)) if (r.x1 > bx0 && r.x0 < bx1 && r.y1 > by0 && r.y0 < by1) cut.push(r);
  return cut;
}
/** Le rectangle r privé du rectangle h : jusqu'à quatre morceaux. */
function minus(r, h) {
  if (h.x0 >= r.x1 || h.x1 <= r.x0 || h.y0 >= r.y1 || h.y1 <= r.y0) return [r];
  const out = [],
    piece = (x0, y0, x1, y1) => x1 - x0 > 0.5 && y1 - y0 > 0.5 && out.push({ ...r, x0, y0, x1, y1 });
  piece(r.x0, r.y0, r.x1, h.y0);
  piece(r.x0, h.y1, r.x1, r.y1);
  piece(r.x0, Math.max(r.y0, h.y0), h.x0, Math.min(r.y1, h.y1));
  piece(h.x1, Math.max(r.y0, h.y0), r.x1, Math.min(r.y1, h.y1));
  return out;
}

/* trajectoire des voitures : un rectangle aux coins arrondis, parcouru dans le sens horaire */
const SIDE_W = AXIS.x1 - AXIS.x0 - 2 * CORNER_R,
  SIDE_H = AXIS.y1 - AXIS.y0 - 2 * CORNER_R,
  ARC = (Math.PI / 2) * CORNER_R,
  LOOP = 2 * (SIDE_W + SIDE_H) + 4 * ARC;

/**
 * Point de l'anneau à l'abscisse s (sens horaire), décalé de `off` vers l'intérieur.
 * Renvoie { x, y, a } avec a = cap dans le sens horaire.
 */
function ringPoint(s, off = 0) {
  s = ((s % LOOP) + LOOP) % LOOP;
  const { x0, y0, x1, y1 } = AXIS,
    r = CORNER_R;
  // côtés et virages, dans l'ordre : nord, coin NE, est, coin SE, sud, coin SO, ouest, coin NO
  const parts = [
    [SIDE_W, (t) => [x0 + r + t, y0, 0]],
    [ARC, (t) => arc(x1 - r, y0 + r, -Math.PI / 2 + t / r)],
    [SIDE_H, (t) => [x1, y0 + r + t, Math.PI / 2]],
    [ARC, (t) => arc(x1 - r, y1 - r, t / r)],
    [SIDE_W, (t) => [x1 - r - t, y1, Math.PI]],
    [ARC, (t) => arc(x0 + r, y1 - r, Math.PI / 2 + t / r)],
    [SIDE_H, (t) => [x0, y1 - r - t, -Math.PI / 2]],
    [ARC, (t) => arc(x0 + r, y0 + r, Math.PI + t / r)],
  ];
  function arc(cx, cy, th) {
    return [cx + Math.cos(th) * r, cy + Math.sin(th) * r, th + Math.PI / 2];
  }
  for (const [len, f] of parts) {
    if (s <= len) {
      const [x, y, a] = f(s);
      // l'intérieur est à droite du sens horaire (y vers le bas)
      return { x: x - Math.sin(a) * off, y: y + Math.cos(a) * off, a };
    }
    s -= len;
  }
  return ringPoint(0, off);
}

/** Abscisse de l'anneau la plus proche d'un point (recherche grossière puis fine). */
function ringNearest(x, y) {
  let best = 0,
    bd = Infinity;
  for (let s = 0; s < LOOP; s += 40) {
    const p = ringPoint(s),
      d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  for (let s = best - 40; s <= best + 40; s += 2) {
    const p = ringPoint(s),
      d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return { s: ((best % LOOP) + LOOP) % LOOP, d: Math.sqrt(bd) };
}

const RAMPS = buildRamps(),
  RAMP_GAPS = RAMPS.map((r) => r.gap);
// points de chaque bretelle, pour savoir si l'on roule dessus (et pour la dessiner)
const RAMP_PTS = RAMPS.map((r) =>
  r.segs.flatMap((sg) => Array.from({ length: 13 }, (_, k) => bezierAt(sg.p, k / 12))),
);
/** Sur une bretelle (à `margin` près de ses bords) ? */
function onRamp(x, y, margin = 0) {
  const lim = (RAMP_HALF + margin) ** 2;
  for (const pts of RAMP_PTS) {
    const [fx, fy] = pts[0];
    if (Math.abs(fx - x) > 700 || Math.abs(fy - y) > 700) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i],
        [bx, by] = pts[i + 1],
        vx = bx - ax,
        vy = by - ay,
        l2 = vx * vx + vy * vy || 1,
        k = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)),
        dx = x - ax - vx * k,
        dy = y - ay - vy * k;
      if (dx * dx + dy * dy < lim) return true;
    }
  }
  return false;
}

export {
  AXIS,
  CORNER_R,
  DIP_HALF,
  DIP_Y,
  DIPS,
  RAMPS as PERIPH_RAMPS,
  RAMP_HALF,
  RAMP_PTS,
  RAMP_R,
  SLOPE as DIP_SLOPE,
  dipAt,
  dipDepth,
  minus as rectMinus,
  dipLevel,
  onRamp,
  toLocal,
  toWorld,
  HI as PERIPH_HI,
  LANES,
  LIMIT as PERIPH_LIMIT,
  LO as PERIPH_LO,
  LOOP,
  MEDIAN,
  PORTES,
  ROAD,
  WALL0,
  WALL1,
  isRing,
  periphEdgeOpen,
  periphSolids,
  porteAt,
  ringNearest,
  ringPoint,
};
