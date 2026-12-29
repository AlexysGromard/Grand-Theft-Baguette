// Bateaux : péniches amarrées (habitations et bars), péniches de fret et bateaux-mouches qui naviguent.
import { PI, mulberry } from '../../core/utils.js';
import { cabinOf } from '../../world/berges.js';
import { BARGES, GANGWAY, LOW_Y, WATER_Y } from '../../world/quais.js';
import { chair, table } from './furniture.js';
import { garland } from './guinguettes3d.js';
import { at, place } from './kit.js';
import { ball, deckOf, drum, hull, lathe, plate, quad, ring, tube } from './shapes.js';
import { addBush } from './trees.js';

/** Mêmes stations, décalées vers l'extérieur, entre deux altitudes ou deux hauteurs sous le pont. */
const band = (stations, out, top, keel, onDeck = false) =>
  stations.map(([x, w, deck], i) => [
    x + (i ? (i === stations.length - 1 ? out : 0) : -out),
    w + out,
    onDeck ? deck - top : top,
    onDeck ? deck - keel : keel,
  ]);

/** Les mêmes stations, élargies : la bande peinte de la flottaison suit la coque. */
const wider = (stations, out) => stations.map(([x, w, top, keel]) => [x, w + out, top, keel]);

/** Garde-corps : lisses et chandeliers le long de x, de a à e. */
function rail(p, fine, a, e, z, y, h, step = 15) {
  const bar = (dy, r) =>
    p.add(
      tube(
        [
          [a, y + dy, z],
          [e, y + dy, z],
        ],
        r,
        { seg: fine ? 6 : 3, steps: 1 },
      ),
      'blanc',
    );
  bar(h, 0.45);
  if (!fine) return;
  bar(h * 0.52, 0.22);
  const n = Math.max(1, Math.round((e - a) / step));
  for (let i = 0; i <= n; i++) {
    const x = a + ((e - a) * i) / n;
    p.add(drum(0.34, h, 7), 'blanc', [x, y, z]);
    p.add(ball(0.55, 8), 'blanc', [x, y + h, z]);
  }
}
/** Fenêtre à cadre sur une paroi perpendiculaire à z. */
function pane(p, x, y, z, w, h, side, frame = 'boisFonceX') {
  p.box(frame, [x, y, z], [w + 1.8, h + 1.8, 0.7]);
  p.box('verre', [x, y, z + side * 0.25], [w, h, 0.5]);
  p.box(frame, [x, y, z + side * 0.55], [0.5, h, 0.3]);
}
function porthole(p, x, y, z, side) {
  p.add(drum(1.5, 0.5, 14), 'verre', [x, y, z - (side < 0 ? 0.5 : 0)], [PI / 2, 0, 0]);
  p.add(ring(1.6, 0.34, 16, 6), 'or', [x, y, z + side * 0.4]);
}
/** Bouée de sauvetage accrochée à une paroi. */
function buoy(p, x, y, z) {
  p.add(ring(2, 0.6, 18, 7), 'rouge', [x, y, z]);
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2 + PI / 4;
    p.box('blanc', [x + Math.cos(a) * 2, y + Math.sin(a) * 2, z], [1.4, 1.4, 1.4], [0, 0, a]);
  }
}

/* ---------- péniches amarrées ---------- */
function buildBarge(b) {
  const L = b.x1 - b.x0,
    q = b.bank === 'N' ? -1 : 1, // côté du quai
    m = at((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0, LOW_Y);
  place('peniche-' + b.name, (p, fine) => houseboat(p, fine, b, q), m, { close: 700 });
  if (b.kind !== 'bar') for (let i = 0; i < 3; i++) addBush(m, -L / 2 + 10 + i * 10, 4.4, -q * 14, 4.6, i);
}
/** Le pont, au niveau du quai, est un rectangle ; l'étrave et la poupe s'arrondissent au-delà. */
function houseboat(p, fine, b, q) {
  const L = b.x1 - b.x0,
    W = b.y1 - b.y0,
    hw = W / 2,
    hl = L / 2,
    bar = b.kind === 'bar',
    paint = ['noir', 'marine', 'bordeaux', 'vert', 'marine', 'noir'][BARGES.indexOf(b)],
    keel = WATER_Y - 6 - LOW_Y,
    water = WATER_Y - LOW_Y,
    S = [
      [-hl - 13, hw * 0.45, 0.2, water],
      [-hl - 9, hw * 0.78, 0, keel],
      [-hl, hw, -0.2, keel],
      [hl, hw, -0.2, keel],
      [hl + 14, hw * 0.86, 0.5, keel],
      [hl + 26, hw * 0.52, 1.6, keel + 2],
      [hl + 33, hw * 0.12, 3, water],
    ];
  p.add(hull(S), paint);
  p.add(deckOf(S, 0.6), 'boisClairX');
  p.add(hull(band(S, 0.7, -1.4, -4)), 'blanc'); // liston
  p.add(hull(wider(S, 0.25), water + 2.6), 'bordeaux'); // antifouling à la flottaison
  if (fine)
    for (let k = 1; k < 9; k++)
      p.box('boisFonceX', [0, 0.02, -hw + (k * W) / 9], [L, 0.25, 0.22], undefined, 0); // joints du pont
  // pavois de l'étrave, bittes, ancre
  p.add(
    tube(
      [
        [hl, 3.4, -hw],
        [hl + 14, 4.2, -hw * 0.86],
        [hl + 26, 5.6, -hw * 0.5],
        [hl + 33, 7, 0],
        [hl + 26, 5.6, hw * 0.5],
        [hl + 14, 4.2, hw * 0.86],
        [hl, 3.4, hw],
      ],
      0.6,
      { steps: 20 },
    ),
    'blanc',
  );
  for (const s of [-1, 1])
    for (const x of [-hl + 4, hl + 6]) {
      p.add(drum(1.1, 3.4, 10), 'fonte', [x, 0, s * hw * 0.72]);
      p.add(drum(1.6, 0.7, 10), 'fonte', [x, 3, s * hw * 0.72]);
    }
  // lisse et chandeliers, ouverts devant la passerelle
  const gx = b.gx - (b.x0 + b.x1) / 2;
  for (const s of [-1, 1]) {
    const runs =
      s === q
        ? [
            [-hl, gx - GANGWAY],
            [gx + GANGWAY, hl],
          ]
        : [[-hl, hl]];
    for (const [a, e] of runs) rail(p, fine, a, e, s * (hw - 1), 0, 9.5);
    // pneus et défenses contre le quai
    if (s === q)
      for (let x = -hl + 22; x < hl; x += 52)
        p.add(ring(3, 1.1, 16, 8), 'caoutchouc', [x, -6, s * (hw + 1.2)]);
    buoy(p, hl - 4, 5, s * (hw - 0.4));
  }
  // cabine
  const c = cabinOf(b),
    cw = c.x1 - c.x0,
    cd = c.y1 - c.y0,
    mx = (c.x0 + c.x1) / 2 - (b.x0 + b.x1) / 2,
    wx = mx - cw / 2 - 0.4;
  p.box(bar ? 'bleu' : 'blanc', [mx, 13, 0], [cw, 26, cd], undefined, 0.05);
  p.box(bar ? 'blanc' : paint, [mx, 2, 0], [cw + 0.8, 4, cd + 0.8]);
  p.box(bar ? 'blanc' : paint, [mx, 27.2, 0], [cw + 5, 2.4, cd + 5], undefined, 0.35);
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) pane(p, mx - cw / 3 + (i * cw) / 3, 16, s * (cd / 2 + 0.2), 11, 9, s);
  if (bar) barDeck(p, fine, { b, q, hl, hw, gx, mx, wx, cd });
  else homeDeck(p, fine, { q, hl, gx, mx, wx, cw });
  // passerelle
  const za = q * (hw - 1),
    zb = q * (hw + 7);
  for (let k = -3; k <= 3; k++) p.box('boisZ', [gx + k * 3.15, 0.5, (za + zb) / 2], [2.9, 0.8, 12]);
  for (const s of [-1, 1]) {
    const x = gx + s * (GANGWAY - 4);
    p.add(
      tube(
        [
          [x, 0.6, za],
          [x, 8.6, za],
          [x, 9.6, (za + zb) / 2],
          [x, 8.6, zb],
          [x, 0.6, zb],
        ],
        0.4,
        { steps: 14 },
      ),
      'metal',
    );
    // amarres qui pendent
    const ax = s * (hl - 6);
    p.add(
      tube(
        [
          [ax, 2.6, q * hw * 0.72],
          [ax + s * 6, 0.2, q * (hw + 3)],
          [ax + s * 10, 1.8, q * (hw + 11)],
        ],
        0.45,
        { seg: 5, steps: 8 },
      ),
      'toile',
    );
  }
}
function barDeck(p, fine, { b, q, hl, hw, gx, mx, wx, cd }) {
  p.box('noir', [wx, 17, 0], [0.8, 13, cd - 8]);
  p.box('boisFonceZ', [wx - 2.5, 10.5, 0], [6, 1.2, cd - 6]);
  p.box('boisY', [wx - 1, 5, 0], [2, 10, cd - 7]);
  p.box('raye-bleu', [wx - 6, 25.5, 0], [13, 0.5, cd], [0, 0, 0.3], 0);
  for (const s of [-1, 1]) {
    p.box('boisFonceX', [mx, 35, s * 3], [62, 11, 1]);
    p.add(quad(60, 9.5), b.name, [mx, 35, s * 3.65], [0, s > 0 ? 0 : PI, 0]);
  }
  const z0 = hw - 3,
    [xa, xb] = [-hl + 8, gx + 34];
  for (const x of [xa, xb]) for (const s of [-1, 1]) p.add(drum(0.7, 36, 8, 0.5), 'blanc', [x, 0, s * z0]);
  garland(p, [xa, 36, -z0], [xb, 36, z0], 5, fine);
  garland(p, [xa, 36, z0], [xb, 36, -z0], 5, fine);
  for (const s of [-1, 1]) garland(p, [xa, 36, s * z0], [xb, 36, s * z0], 4, fine);
  for (const [tx, cx, tz] of [
    [-hl + 26, -hl + 15, -q * 12],
    [-hl + 62, -hl + 73, -q * 13],
  ]) {
    p.group([tx, 0, tz], 0, (g) => table(g, fine));
    p.group([cx, 0, tz], cx < tx ? 0 : PI, (g) => chair(g, fine, 'jaune'));
  }
}
function homeDeck(p, fine, { q, hl, gx, mx, wx, cw }) {
  p.box('boisFonceY', [wx, 10, 0], [0.8, 20, 10]);
  p.add(ball(0.6, 8), 'or', [wx - 0.8, 10, 3.6]);
  // tuyau du poêle et son chapeau
  p.add(drum(1.4, 11, 12), 'noir', [mx + 14, 28, 6]);
  p.add(
    lathe(
      [
        [2.7, 0],
        [0, 2.2],
      ],
      14,
    ),
    'noir',
    [mx + 14, 40, 6],
  );
  // pots du jardinet : les plantes sont posées par buildBarge
  for (let i = 0; i < 3; i++)
    p.add(
      lathe(
        [
          [2, 0],
          [2.8, 4.4],
          [3.2, 4.5],
          [3.2, 5.6],
          [2.7, 5.6],
          [2.6, 5],
          [0, 5],
        ],
        fine ? 16 : 7,
      ),
      'orange',
      [-hl + 10 + i * 10, 0, -q * 14],
    );
  // linge qui sèche
  const xa = gx + 24,
    xb = mx - cw / 2 - 8,
    z = -q * 12;
  for (const x of [xa, xb]) p.add(drum(0.6, 22, 8), 'boisFonceY', [x, 0, z]);
  p.add(
    tube(
      [
        [xa, 21.4, z],
        [(xa + xb) / 2, 20.4, z],
        [xb, 21.4, z],
      ],
      0.14,
      { seg: 3, steps: 8 },
    ),
    'blanc',
  );
  for (let x = xa + 6, i = 0; x < xb - 4; x += 9, i++) {
    const look = ['blanc', 'raye-bleu', 'rouge', 'creme', 'turquoise'][i % 5];
    // un drap ou un maillot : deux manches de chaque côté
    if (i % 2) {
      p.add(
        plate(
          [
            [-1.6, 0],
            [-4.2, -2.4],
            [-3, -3.8],
            [-2.1, -3],
            [-2.2, -8.4],
            [2.2, -8.4],
            [2.1, -3],
            [3, -3.8],
            [4.2, -2.4],
            [1.6, 0],
          ],
          0.4,
          { bevel: 0.1 },
        ),
        look === 'raye-bleu' ? 'bleu' : look,
        [x, 20.8, z],
        [0.05, 0, 0],
      );
    } else p.box(look, [x, 16.6, z], [6.4, 8.4, 0.35], [0.06, 0, 0], 0);
  }
  p.box('lanterne', [wx - 1.5, 22, 8], [2.2, 3, 2.2]);
  p.box('fonte', [wx - 1.3, 23.9, 8], [2.9, 0.8, 2.9]);
}

/* ---------- en navigation ---------- */
// repère : l'avant vers +x, 0 à la surface de l'eau ; longueur, largeur et pont viennent de systems/boats.js
const DECK = 12;
/** Péniche Freycinet : coque basse, cales bâchées, timonerie à l'arrière. */
function freighter(p, paint) {
  const hl = 110,
    hw = 22,
    S = [
      [-hl, 9, DECK + 3, 3],
      [-hl + 6, 17, DECK + 2, -5],
      [-hl + 16, hw, DECK, -5],
      [hl - 34, hw, DECK, -5],
      [hl - 16, hw * 0.86, DECK + 1.5, -5],
      [hl - 6, hw * 0.5, DECK + 4, -4],
      [hl, hw * 0.08, DECK + 6, 0],
    ];
  p.add(hull(S), paint);
  p.add(deckOf(S, 0.5), 'anthracite');
  p.add(hull(band(S, 0.6, 1, 3, true)), 'blanc');
  p.add(hull(wider(S, 0.2), 2), 'bordeaux');
  // hiloire et panneaux de cale bombés, joints visibles
  p.box('gris', [14, DECK + 2, 0], [128, 5, 34], undefined, 0.1);
  for (let k = 0; k < 11; k++) {
    const x = 14 - 58 + k * 11.6,
      arc = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * PI;
      arc.push([x, DECK + 4 + Math.sin(a) * 4.4, -Math.cos(a) * 16.5]);
    }
    p.add(tube(arc, 5.7, { seg: 4, steps: 10, flat: 0.12 }), k % 2 ? 'metal' : 'gris');
  }
  // timonerie
  const tx = -hl + 27;
  p.box('blanc', [tx, DECK + 6, 0], [38, 12, 34], undefined, 0.08);
  p.box('blanc', [tx + 4, DECK + 15.5, 0], [20, 9, 24], undefined, 0.08);
  p.box('verre', [tx + 4, DECK + 16.6, 0], [20.5, 5, 24.5]);
  for (const z of [-12, -4, 4, 12]) p.box('blanc', [tx + 4, DECK + 16.6, z], [21, 5.4, 0.8]);
  p.box(paint, [tx + 4, DECK + 20.6, 0], [25, 1.5, 29], undefined, 0.35);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) pane(p, tx - 11 + k * 11, DECK + 7, s * 17, 6, 4.6, s, 'boisClairX');
    buoy(p, tx + 16.5, DECK + 6, s * 17.6);
    rail(p, true, -hl + 8, tx - 19, s * 16, DECK + 1, 8, 9);
    for (const x of [hl - 26, -hl + 13]) p.add(drum(1, 3.4, 9), 'fonte', [x, DECK, s * 14]);
    p.add(ring(2.6, 1, 14, 7), 'caoutchouc', [30, 7, s * (hw + 1)]);
    p.add(ring(2.6, 1, 14, 7), 'caoutchouc', [-40, 7, s * (hw + 1)]);
  }
  // mât : feux de route, barre et antenne radar
  p.add(drum(0.42, 19, 8, 0.22), 'blanc', [tx + 1, DECK + 21, 0]);
  p.box('blanc', [tx + 1, DECK + 33, 0], [0.4, 0.4, 9]);
  p.box('anthracite', [tx + 2.4, DECK + 28, 0], [1.2, 0.8, 7], undefined, 0.3);
  for (const y of [31, 37]) p.box('lanterne', [tx + 1.6, DECK + y, 0], [0.8, 1.1, 0.8]);
  p.add(drum(0.5, 17, 8), 'boisY', [-hl + 4, DECK + 3, 0]);
  p.add(quad(11, 7.3), 'drapeau', [-hl - 1.8, DECK + 16.4, 0.1]);
  p.add(quad(11, 7.3), 'drapeau', [-hl - 1.8, DECK + 16.4, -0.1], [0, PI, 0]);
  p.box('fonte', [hl - 20, DECK + 3.4, 0], [6, 4, 9], undefined, 0.3); // guindeau
  p.add(drum(2.2, 11, 12), 'fonte', [hl - 20, DECK + 4, -5.5], [PI / 2, 0, 0]);
}
/** Bateau-mouche : coque blanche effilée, verrière à montants, pont promenade et ses rangées de sièges. */
function sightseer(p) {
  const hl = 120,
    hw = 25,
    S = [
      [-hl, 16, DECK, 1],
      [-hl + 8, 22, DECK, -5],
      [-hl + 24, hw, DECK, -5],
      [hl - 56, hw, DECK, -5],
      [hl - 30, hw * 0.84, DECK + 1, -5],
      [hl - 10, hw * 0.42, DECK + 3, -4],
      [hl, hw * 0.06, DECK + 5, 0],
    ];
  p.add(hull(S), 'blanc');
  p.add(deckOf(S, 0.5), 'boisX');
  p.add(hull(band(S, 0.5, 2.4, 5, true)), 'rouge');
  p.add(hull(wider(S, 0.2), 1.6), 'marine');
  // salle vitrée : flancs un peu inclinés, montants fins, bandeau
  const x0 = -hl + 26,
    x1 = hl - 46,
    mid = (x0 + x1) / 2,
    len = x1 - x0;
  p.box('blanc', [mid, DECK + 2.4, 0], [len, 5, hw * 2 - 7], undefined, 0.1);
  for (const s of [-1, 1]) {
    p.box('verre', [mid, DECK + 13, s * (hw - 5)], [len, 17, 0.6], [-s * 0.08, 0, 0]);
    for (let x = x0; x <= x1 + 0.1; x += len / 14)
      p.box('blanc', [x, DECK + 13, s * (hw - 4.8)], [0.8, 18, 0.9], [-s * 0.08, 0, 0]);
    p.box('blanc', [mid, DECK + 11, s * (hw - 4.8)], [len, 0.6, 0.9], [-s * 0.08, 0, 0]);
  }
  p.box('verre', [x1, DECK + 13, 0], [0.6, 17, hw * 2 - 11]);
  p.box('verre', [x0, DECK + 13, 0], [0.6, 17, hw * 2 - 11]);
  for (const x of [x0 - 0.2, x1 + 0.2]) {
    for (let k = -3; k <= 3; k++) p.box('blanc', [x, DECK + 13, k * 6.4], [0.9, 18, 0.7]);
    p.box('blanc', [x, DECK + 11, 0], [0.9, 0.6, hw * 2 - 11]);
  }
  p.box('blanc', [mid, DECK + 22.6, 0], [len + 6, 1.8, hw * 2 - 8], undefined, 0.4);
  // toit-terrasse : garde-corps et rangées de sièges orange
  const top = DECK + 23.4;
  for (const s of [-1, 1]) rail(p, true, x0, x1, s * (hw - 5.4), top, 8, 14);
  for (let x = x0 + 8; x < x1 - 44; x += 8)
    for (const z of [-10.5, 10.5]) {
      p.box('orange', [x, top + 3.4, z], [3.4, 0.6, 14], undefined, 0.3);
      p.box('orange', [x - 1.9, top + 6, z], [0.6, 5, 14], [0, 0, 0.18], 0.3);
      p.box('metal', [x, top + 1.6, z], [0.6, 3.2, 11]);
    }
  // passerelle de pilotage à l'avant du toit
  const cx = x1 - 20;
  p.box('blanc', [cx, top + 4, 0], [20, 8, 22], undefined, 0.12);
  p.box('verre', [cx + 0.4, top + 9.6, 0], [20.4, 4.6, 22.4]);
  for (const z of [-11, -3.7, 3.7, 11]) p.box('blanc', [cx + 0.4, top + 9.6, z], [20.8, 5, 0.7]);
  p.box('blanc', [cx, top + 12.6, 0], [23, 1.4, 25], undefined, 0.4);
  for (const s of [-1, 1]) {
    // projecteurs qui éclairent les façades le soir
    for (const x of [x0 + 20, mid, x1 - 40]) {
      p.box('anthracite', [x, DECK + 23.6, s * (hw - 3)], [3.4, 2, 1.6], undefined, 0.3);
      p.box('lanterne', [x, DECK + 23.6, s * (hw - 2.1)], [2.8, 1.4, 0.4]);
    }
    buoy(p, x1 + 6, DECK + 6, s * 14);
    rail(p, true, x1 + 2, hl - 30, s * (hw * 0.8), DECK + 1, 8, 10);
    for (const x of [-60, 10, 60]) porthole(p, x, 5.5, s * (hw + 0.3), s);
  }
  p.add(drum(0.5, 15, 8), 'blanc', [-hl + 5, DECK, 0]);
  p.add(quad(11, 7.3), 'drapeau', [-hl - 0.8, DECK + 11, 0.1]);
  p.add(quad(11, 7.3), 'drapeau', [-hl - 0.8, DECK + 11, -0.1], [0, PI, 0]);
  const rnd = mulberry(1949);
  // quelques passagers des salles, en silhouette derrière la vitre
  for (let x = x0 + 10; x < x1 - 8; x += 9)
    if (rnd() < 0.7) p.box('boisFonceY', [x, DECK + 7, (rnd() - 0.5) * 24], [3, 5, 3], undefined, 0.4);
}

const HULLS = ['noir', 'boisFonceX', 'marine'];
/** Modèles des bateaux mobiles, à donner à Movers (kit.js). */
const BOAT_MODELS = {
  mouche: sightseer,
  ...Object.fromEntries(HULLS.map((look, i) => ['peniche' + i, (p) => freighter(p, look)])),
};

export { BOAT_MODELS, buildBarge };
