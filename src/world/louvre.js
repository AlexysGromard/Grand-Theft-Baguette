// Le Louvre (#174), pur : emprise du palais dans la ville, et plan de l'intérieur (salles, murs, portes, rondes).
// Comme Notre-Dame, l'intérieur est un lieu à part, hors de la carte. Repère local : u vers l'est depuis le mur
// ouest du hall, v vers le sud, 0 sur l'axe de la pyramide et de la Grande Galerie.
import { WORLD } from './layout.js';
import { rectWalk } from './roads.js';

/* ---------- dehors : le palais et la cour Napoléon ---------- */
const WING = 84, // profondeur d'une aile (6 m : le palais tient dans un pâté de maisons)
  JUT = 8, // les pavillons avancent sur les ailes, côté rue
  PAVILION = 104,
  PYRAMID = 72, // demi-côté de la grande pyramide (~10 m)
  SMALL = 16; // demi-côté des petites
/** Emprise du palais dans l'intérieur `I` d'un pâté : trois ailes, ouvertes au sud sur la Seine. */
function palacePlan(I) {
  const cx = (I.x0 + I.x1) / 2,
    r = (x0, y0, x1, y1, extra) => ({ x0, y0, x1, y1, ...extra }),
    end = I.y1 - 92, // pavillons du bord de Seine
    mid = (I.y0 + PAVILION + end) / 2,
    HALF = 36;
  // faces : façades dégagées, les autres touchent une aile ; court : celle qui donne sur la cour
  const pavilions = [
    r(I.x0, I.y0, I.x0 + PAVILION, I.y0 + PAVILION, { faces: 'NW' }),
    r(I.x1 - PAVILION, I.y0, I.x1, I.y0 + PAVILION, { faces: 'NE' }),
    r(cx - 50, I.y0, cx + 50, I.y0 + PAVILION, { faces: 'NS', court: 'S', clock: true }),
    r(I.x0, end, I.x0 + PAVILION, I.y1, { faces: 'WSE', court: 'E' }),
    r(I.x1 - PAVILION, end, I.x1, I.y1, { faces: 'ESW', court: 'W' }),
    r(I.x0, mid - HALF, I.x0 + JUT + WING + 6, mid + HALF, { faces: 'WE', court: 'E' }),
    r(I.x1 - JUT - WING - 6, mid - HALF, I.x1, mid + HALF, { faces: 'EW', court: 'W' }),
  ];
  // street : côté rue de l'aile, court : côté cour
  const [w0, w1, e0, e1] = [I.x0 + JUT, I.x0 + JUT + WING, I.x1 - JUT - WING, I.x1 - JUT],
    wings = [
      r(I.x0 + PAVILION, I.y0 + JUT, cx - 50, I.y0 + JUT + WING, { street: 'N', court: 'S' }),
      r(cx + 50, I.y0 + JUT, I.x1 - PAVILION, I.y0 + JUT + WING, { street: 'N', court: 'S' }),
      ...[
        [I.y0 + PAVILION, mid - HALF],
        [mid + HALF, end],
      ].flatMap(([a, b]) => [
        r(w0, a, w1, b, { street: 'W', court: 'E' }),
        r(e0, a, e1, b, { street: 'E', court: 'W' }),
      ]),
    ];
  const court = { x0: w1, y0: I.y0 + JUT + WING, x1: e0, y1: I.y1 },
    py = court.y0 + 204,
    around = [
      [0, -1],
      [1, 0],
      [-1, 0],
    ], // nord, est, ouest : au sud, l'entrée
    smalls = around.map(([dx, dy]) => ({ x: cx + dx * 106, y: py + dy * 106, half: SMALL }));
  // bassins triangulaires, de part et d'autre de chaque petite pyramide
  const pools = around.flatMap(([dx, dy]) =>
    [-1, 1].map((s) =>
      [
        [s * 66, 79],
        [s * 22, 79],
        [s * 22, 123],
      ].map(([a, d]) => [cx + dx * d - dy * a, py + dy * d + dx * a]),
    ),
  );
  const solids = [...pavilions, ...wings].map((q) => r(q.x0, q.y0, q.x1, q.y1, { top: 190 }));
  solids.push(r(cx - PYRAMID, py - PYRAMID, cx + PYRAMID, py + PYRAMID, { top: 90 }));
  for (const s of smalls) solids.push(r(s.x - SMALL, s.y - SMALL, s.x + SMALL, s.y + SMALL, { top: 20 }));
  // un triangle ne se range pas dans un rectangle : des tranches de plus en plus longues
  const SLICES = 4;
  for (const [a, b, c] of pools)
    for (let k = 0; k < SLICES; k++) {
      const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        [x0, y0] = at(k / SLICES),
        [x1, y1] = at((k + 1) / SLICES),
        t = (k + 0.7) / SLICES,
        [dx, dy] = [(c[0] - b[0]) * t, (c[1] - b[1]) * t],
        xs = [x0, x1, x0 + dx, x1 + dx],
        ys = [y0, y1, y0 + dy, y1 + dy];
      solids.push(
        r(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), { top: 6, basin: true }),
      );
    }
  const office = r(cx + 74, I.y1 - 100, cx + 126, I.y1 - 78);
  solids.push({ ...office, top: 36 });
  const king = { x: cx - 100, y: I.y1 - 88 }; // Louis XIV à cheval, à l'écart de l'axe comme le vrai
  solids.push(r(king.x - 9, king.y - 17, king.x + 9, king.y + 17, { top: 30 }));
  const lamps = [court.y0 + 70, court.y0 + 250, end - 22].flatMap((y) =>
    [court.x0 + 9, court.x1 - 9].map((x) => ({ x, y })),
  );
  for (const p of lamps) solids.push(r(p.x - 2.5, p.y - 2.5, p.x + 2.5, p.y + 2.5, { top: 80 }));
  // bornes entre les deux pavillons du quai : les passants entrent dans la cour, pas les voitures
  for (let x = I.x0 + PAVILION + 14; x < I.x1 - PAVILION - 4; x += 22.6)
    solids.push(r(x - 2.5, I.y1 - 11, x + 2.5, I.y1 - 6, { top: 13, bollard: true }));
  return {
    pavilions,
    wings,
    court,
    pyramid: { x: cx, y: py, half: PYRAMID, h: 89 },
    smalls,
    pools,
    office,
    king,
    lamps,
    solids,
    entry: { x: cx, y: py + PYRAMID + 12 }, // porte de la pyramide
    exit: { x: cx, y: py + PYRAMID + 36, a: Math.PI / 2 },
    tickets: { x: (office.x0 + office.x1) / 2, y: office.y1 + 12 },
    service: { x: I.x1 - PAVILION / 2, y: I.y1 + 10, a: Math.PI / 2 }, // porte du personnel, sur le quai
    walk: rectWalk(court.x0 + 23, court.y0 + 36, court.x1 - 23, I.y1 - 34, 'Cour Napoléon'),
  };
}

/* ---------- dedans ---------- */
const X0 = WORLD + 4000,
  CY = 8600, // entre Notre-Dame et les appartements, chacun au-delà du brouillard de l'autre
  T = 20; // épaisseur des murs
const wx = (u) => X0 + u,
  wy = (v) => CY + v;
const rect = (u0, v0, u1, v1, extra) => ({ u0, v0, u1, v1, ...extra });

/** Salles, h : hauteur des murs. staff : réservée au personnel. */
const ROOMS = {
  hall: rect(0, -210, 440, 210, { h: 118, name: 'Louvre : hall Napoléon' }),
  galerie: rect(460, -80, 1720, 80, { h: 104, name: 'Louvre : Grande Galerie' }),
  joconde: rect(920, -372, 1260, -100, { h: 120, name: 'Louvre : salle de la Joconde' }),
  couloir: rect(1280, -180, 1720, -100, { h: 58, name: 'Louvre : couloir de service', staff: true }),
  reserve: rect(1280, -372, 1600, -200, { h: 76, name: 'Louvre : réserve', staff: true }),
};
/** Passages ouverts dans les murs ; h : hauteur du linteau. staff : réservé au personnel. */
const PASSAGES = {
  hallGalerie: rect(440, -44, 460, 44, { h: 84 }),
  galerieJoconde: rect(1046, -100, 1134, -80, { h: 84 }),
  jocondeCouloir: rect(1260, -165, 1280, -121, { h: 42, staff: true }),
  galerieCouloir: rect(1646, -100, 1690, -80, { h: 42, staff: true }),
  couloirReserve: rect(1420, -200, 1476, -180, { h: 46, staff: true }),
};
/** Ouverture vers la pyramide dans le plafond du hall, et l'escalier en vis qui y monte. */
const SKYLIGHT = rect(100, -120, 340, 120),
  STAIR = { u: 146, v: 0, r: 34 };

/** Murs pleins, une fois les passages ouverts : { u0, v0, u1, v1, h }. */
const WALLS = [];
function wall(u0, v0, u1, v1, h, ...openings) {
  const alongU = u1 - u0 > v1 - v0;
  let from = alongU ? u0 : v0;
  for (const o of openings.sort((a, b) => (alongU ? a.u0 - b.u0 : a.v0 - b.v0))) {
    WALLS.push(alongU ? rect(from, v0, o.u0, v1, { h }) : rect(u0, from, u1, o.v0, { h }));
    from = alongU ? o.u1 : o.v1;
  }
  WALLS.push(alongU ? rect(from, v0, u1, v1, { h }) : rect(u0, from, u1, v1, { h }));
}
{
  const { hall: H, galerie: G, joconde: J, couloir: C, reserve: R } = ROOMS,
    P = PASSAGES;
  wall(-T, H.v0 - T, H.u1 + T, H.v0, H.h);
  wall(-T, H.v1, H.u1 + T, H.v1 + T, H.h);
  wall(-T, H.v0, 0, H.v1, H.h);
  wall(H.u1, H.v0, G.u0, H.v1, H.h, P.hallGalerie);
  wall(G.u0, G.v1, G.u1 + T, G.v1 + T, G.h);
  wall(G.u0, G.v0 - T, G.u1, G.v0, G.h, P.galerieJoconde, P.galerieCouloir);
  wall(G.u1, C.v0 - T, G.u1 + T, G.v1, G.h);
  wall(J.u0 - T, J.v0 - T, J.u0, J.v1, J.h);
  wall(J.u0, J.v0 - T, J.u1, J.v0, J.h);
  wall(J.u1, J.v0 - T, R.u0, J.v1, J.h, P.jocondeCouloir);
  wall(R.u0, R.v0 - T, R.u1 + T, R.v0, R.h);
  wall(R.u1, R.v0, R.u1 + T, R.v1, R.h);
  wall(C.u0, R.v1, G.u1, C.v0, R.h, P.couloirReserve);
}

/** La Joconde, seule sur sa cimaise. x, y : le tableau ; stand : où se tenir pour le décrocher ; a : cap vers lui. */
const CIMAISE = rect(1036, -318, 1144, -304, { h: 84 }),
  JOCONDE = {
    u: 1090,
    v: -304,
    x: wx(1090),
    y: wy(-304),
    h: 34, // hauteur du milieu de la toile
    stand: { x: wx(1090), y: wy(-284) },
    a: -Math.PI / 2,
  },
  ROPE = rect(1044, -262, 1136, -260); // cordon de sécurité, ouvert sur les côtés

/* mobilier */
const DESK = { u: 372, v: -118, r: 26 }, // accueil rond
  GATES = [-60, 60].map((v) => rect(396, v - 3, 420, v + 3)), // portiques de contrôle des billets
  PILLARS = [92, 348].flatMap((u) => [-136, 136].map((v) => ({ u, v, r: 9 }))),
  BENCHES = [600, 860, 1220, 1500].map((u) => rect(u - 26, -7, u + 26, 7)),
  // kind : la forme sculptée (render/three/louvre3d.js)
  STATUES = [
    { u: 730, v: 0, r: 11, kind: 'victoire' },
    { u: 1360, v: 0, r: 9, kind: 'venus' },
    { u: 1600, v: 0, r: 9, kind: 'penseur' },
    { u: 30, v: -184, r: 9, kind: 'venus' },
    { u: 30, v: 184, r: 9, kind: 'penseur' },
  ],
  // caisses, rayonnages à tableaux et chariot ; h : hauteur
  STORAGE = [
    rect(1290, -364, 1390, -330, { h: 48, kind: 'rack' }),
    rect(1500, -364, 1590, -330, { h: 48, kind: 'rack' }),
    rect(1296, -300, 1336, -262, { h: 34, kind: 'caisse' }),
    rect(1296, -250, 1326, -222, { h: 22, kind: 'caisse' }),
    rect(1540, -290, 1584, -250, { h: 40, kind: 'caisse' }),
    rect(1552, -244, 1584, -216, { h: 20, kind: 'caisse' }),
    rect(1400, -284, 1440, -260, { h: 14, kind: 'chariot' }),
    rect(1560, -114, 1610, -104, { h: 30, kind: 'casiers' }),
  ];

// obstacles, en coordonnées du monde
const SOLIDS = [];
{
  const add = (q) => SOLIDS.push({ x0: wx(q.u0), y0: wy(q.v0), x1: wx(q.u1), y1: wy(q.v1) });
  for (const q of [...WALLS, CIMAISE, ROPE, ...GATES, ...BENCHES, ...STORAGE]) add(q);
  for (const { u, v, r } of [STAIR, DESK, ...PILLARS, ...STATUES]) add(rect(u - r, v - r, u + r, v + r));
}

const walk = (u0, v0, u1, v1, name) => rectWalk(wx(u0), wy(v0), wx(u1), wy(v1), name);
/** Promenades des visiteurs. */
const WALKS = [
  walk(60, -168, 326, 168, 'Hall Napoléon'),
  walk(500, -50, 1690, 50, 'Grande Galerie'),
  walk(560, -28, 1660, 28, 'Grande Galerie'),
  walk(948, -342, 1232, -130, 'Salle de la Joconde'),
];
/** Où se masse la foule, face au tableau. */
const CROWD = Array.from({ length: 14 }, (_, k) => ({
  x: wx(1048 + (k % 7) * 14),
  y: wy(-246 + Math.floor(k / 7) * 17),
}));
/** Rondes possibles des gardiens : points à parcourir en boucle. */
const loop = (...pts) => pts.map(([u, v]) => ({ x: wx(u), y: wy(v) }));
const PATROLS = {
  hall: loop([60, -164], [326, -164], [326, 164], [60, 164]),
  galerie: loop([500, -62], [1690, -62], [1690, 62], [500, 62]),
  joconde: loop([940, -352], [1240, -352], [1240, -120], [940, -120]),
  couloir: loop([1300, -140], [1700, -140]),
  reserve: loop(
    [1448, -140],
    [1448, -230],
    [1360, -230],
    [1360, -312],
    [1480, -312],
    [1480, -230],
    [1448, -230],
  ),
};

const DOOR = { x: wx(150), y: wy(56) }, // pied de l'escalier : E pour ressortir, hors du champ quand on arrive
  ARRIVAL = { x: wx(262), y: wy(0), a: 0 },
  SERVICE_DOOR = { x: wx(1706), y: wy(-140) }, // sortie de service, au bout du couloir
  BOUNDS = { x0: wx(-60), y0: wy(-440), x1: wx(1800), y1: wy(280) };

/** Vrai si (x, y) est dans le musée (ou ses murs). */
const inLouvre = (x, y) => x > BOUNDS.x0 && x < BOUNDS.x1 && y > BOUNDS.y0 && y < BOUNDS.y1;
/** Clé de ROOMS de la salle où se trouve (x, y), ou null dans un mur, un passage ou dehors. */
function roomAt(x, y) {
  const u = x - X0,
    v = y - CY;
  for (const [id, r] of Object.entries(ROOMS))
    if (u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1) return id;
  return null;
}

export {
  ARRIVAL,
  BENCHES,
  BOUNDS,
  CIMAISE,
  CROWD,
  CY,
  DESK,
  DOOR,
  GATES,
  JOCONDE,
  PASSAGES,
  PATROLS,
  PILLARS,
  ROOMS,
  ROPE,
  SERVICE_DOOR,
  SKYLIGHT,
  SOLIDS,
  STAIR,
  STATUES,
  STORAGE,
  T,
  WALKS,
  WALLS,
  X0,
  inLouvre,
  palacePlan,
  roomAt,
  wx,
  wy,
};
