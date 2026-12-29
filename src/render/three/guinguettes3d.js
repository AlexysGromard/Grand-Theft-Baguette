// Vie des quais bas : guinguettes, plages, pétanque et petit mobilier (jardinières, vélos, transats, parasols...).
// Repère des modèles : x le long du quai, +z vers l'eau, retourné sur la rive sud.
import * as T from 'three';
import { PI, mulberry } from '../../core/utils.js';
import { KIOSK, TERRACE } from '../../world/berges.js';
import { LOW_Y, fromWall } from '../../world/quais.js';
import { around, bench, bike, chair, lantern, table } from './furniture.js';
import { at, place } from './kit.js';
import { barge } from './kitAtlas.js';
import { ball, drum, frond, lathe, quad, ring, tube } from './shapes.js';
import { addBush } from './trees.js';

const turn = (bank) => (bank === 'N' ? 0 : PI);
const STRIPES = ['raye-bleu', 'raye-jaune', 'raye-rouge', 'raye-turquoise'];

/** Câble de guirlande qui pend entre deux points, avec ses ampoules. */
function garland(p, a, b, sag = 5, fine = true) {
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 13)),
    point = (t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ];
  p.add(
    tube(
      Array.from({ length: n + 1 }, (_, i) => point(i / n)),
      0.17,
      { seg: 3, steps: n * 2 },
    ),
    'noir',
  );
  for (let i = 1; i < n; i++) {
    const [x, y, z] = point(i / n);
    if (fine) p.add(drum(0.34, 0.8, 6), 'noir', [x, y - 0.9, z]);
    p.add(
      lathe(
        [
          [0, 0],
          [0.7, 0.45],
          [0.75, 1.1],
          [0.3, 1.9],
        ],
        fine ? 8 : 4,
      ),
      'lanterne',
      [x, y - 2.7, z],
    );
  }
}

/** Parasol : toile à huit pans, son dessous et sa volée de baleines. */
function parasol(p, fine, look) {
  const canvas = [
    [15.6, 25],
    [16, 26],
    [10, 29.4],
    [0.4, 32],
  ];
  p.add(lathe(canvas, 8, { sharp: false }), look);
  p.add(lathe(canvas.slice().reverse(), 8, { sharp: false }), look, [0, -0.15, 0]);
  p.add(drum(0.5, 32, 8), 'boisClairY');
  p.add(ball(0.8, 8), 'boisClairY', [0, 32.4, 0]);
  p.add(drum(3.2, 1.2, 14), 'gris');
  if (!fine) return;
  around(8, (a) =>
    p.group([0, 0, 0], a, (g) =>
      g.add(
        tube(
          [
            [0.4, 22, 0],
            [9, 29, 0],
          ],
          0.16,
          { seg: 4, steps: 1 },
        ),
        'boisClairX',
      ),
    ),
  );
}

const SPOT = {
  banc: { close: 260, build: (p, fine) => p.group([0, 0, 0], -PI / 2, (g) => bench(g, fine, 28)) },
  jardiniere: {
    build(p, fine) {
      for (const y of [1.6, 4.2, 6.8]) p.box('boisFonceX', [0, y, 0], [28, 2.4, 10]);
      for (const x of [-13.4, 13.4])
        for (const z of [-4.6, 4.6]) p.box('boisClairY', [x, 4.4, z], [1.6, 8.8, 1.6]);
      p.box('terre', [0, 7.9, 0], [26.4, 0.6, 8.4]);
      if (!fine) return;
      const rnd = mulberry(77);
      for (let i = 0; i < 22; i++)
        p.add(
          lathe(
            [
              [0, 0],
              [0.75, 0.35],
              [0.5, 0.5],
              [0, 0.3],
            ],
            6,
          ),
          ['rose', 'jaune', 'blanc', 'rouge'][i % 4],
          [-12 + rnd() * 24, 11.5 + rnd() * 3, (rnd() - 0.5) * 9],
          [rnd() - 0.5, 0, rnd() - 0.5],
          1.2,
        );
    },
    after(m, k) {
      for (let i = 0; i < 5; i++) addBush(m, -11 + i * 5.5, 7.4, ((i * 7 + k) % 3) - 1, 5.4, i + k);
    },
    close: 260,
  },
  velos: {
    close: 260,
    build(p, fine) {
      p.box('gris', [0, 0.3, -5.5], [30, 0.6, 3]);
      for (let i = 0; i < 4; i++) {
        const x = -11 + i * 7.4;
        p.group(
          [x, 0, 0],
          PI / 2 + (i % 2) * 0.05,
          (g) => bike(g, fine, ['turquoise', 'vert', 'turquoise', 'bleu'][i]),
          0.86,
        );
        p.box('anthracite', [x + 1.6, 4, -6.6], [1.4, 8, 1.8], undefined, 0.4);
        if (fine) p.box('turquoise', [x + 1.6, 7.6, -6.6], [1.5, 0.7, 1.9]);
      }
    },
  },
  lanterne: {
    close: 300,
    build(p, fine) {
      p.box('fonte', [0, 41.5, 0.6], [2.4, 7, 1]);
      p.add(
        tube(
          [
            [0, 39, 1],
            [0, 43.5, 3],
            [0, 46.4, 6],
            [0, 45.6, 8.5],
            [0, 43.6, 8.5],
          ],
          0.45,
          { seg: fine ? 7 : 4 },
        ),
        'fonte',
      );
      p.group([0, 34.6, 8.5], 0, (g) => lantern(g, fine), 0.64);
    },
  },
  bitte: {
    close: 220,
    reach: 1400,
    build(p, fine) {
      p.add(
        lathe(
          [
            [3, 0],
            [3, 0.6],
            [2, 1.2],
            [1.7, 3.6],
            [2.2, 4.8],
            [3, 5.4],
            [3, 6],
            [2, 6.7],
            [0, 6.9],
          ],
          fine ? 18 : 7,
        ),
        'fonte',
      );
    },
  },
  parasol: { close: 300, looks: 4, build: (p, fine, k) => parasol(p, fine, STRIPES[k]) },
  palmier: {
    close: 420,
    build(p, fine) {
      p.add(
        lathe(
          [
            [4.4, 0],
            [5.6, 8.2],
            [6, 8.4],
            [6, 9.4],
            [5.2, 9.4],
            [5.1, 8.8],
            [0, 8.9],
          ],
          fine ? 20 : 8,
        ),
        'orange',
      );
      p.add(drum(5, 0.3, 14), 'terre', [0, 8.8, 0]);
      // stipe : anneaux des anciennes palmes
      const rows = fine ? 15 : 5,
        ringed = [];
      for (let i = 0; i < rows; i++) {
        const y = 9 + (i * 33) / rows,
          r = 1.9 - (i / rows) * 0.5;
        ringed.push([r * 0.86, y], [r * 1.12, y + (33 / rows) * 0.9]);
      }
      p.add(lathe(ringed, fine ? 10 : 5), 'boisFonceY');
      around(fine ? 13 : 8, (a, k) =>
        p.add(frond(k % 2 ? 19 : 16, k % 2 ? 0.55 : 0.25, fine ? 14 : 7), 'feuille', [0, 41.5, 0], [0, a, 0]),
      );
    },
  },
  transat: {
    close: 220,
    reach: 1400,
    looks: 4,
    build(p, fine, k) {
      const look = STRIPES[k];
      for (const x of [-3.8, 3.8]) {
        p.add(
          tube(
            [
              [x, 0.4, 7.6],
              [x, 14.6, -8.2],
            ],
            0.42,
            { seg: 5, steps: 1 },
          ),
          'boisClairZ',
        );
        p.add(
          tube(
            [
              [x * 0.9, 0.4, -6.6],
              [x * 0.9, 5.8, 7.4],
            ],
            0.42,
            { seg: 5, steps: 1 },
          ),
          'boisClairZ',
        );
      }
      for (const [y, z] of [
        [0.6, 7.4],
        [14.4, -8],
        [5.6, 7],
        [0.6, -6.4],
      ])
        p.box('boisClairX', [0, y, z], [8, 0.7, 0.7]);
      // toile creusée par le poids
      const sling = [
        [14.2, -7.8],
        [9, -4.6],
        [5, -1.4],
        [3.4, 1.8],
        [3.9, 4.8],
        [5.5, 7],
      ];
      for (let i = 0; i + 1 < sling.length; i++) {
        const [y0, z0] = sling[i],
          [y1, z1] = sling[i + 1],
          dy = y0 - y1,
          dz = z1 - z0;
        p.box(
          look,
          [0, (y0 + y1) / 2, (z0 + z1) / 2],
          [6.9, 0.22, Math.hypot(dy, dz) + 0.15],
          [Math.atan2(dy, dz), 0, 0],
          0,
        );
      }
    },
  },
};
/** Pose un meuble du quai (world/berges.js, SPOTS). */
function buildSpot(s) {
  const { build, after, looks = 1, ...range } = SPOT[s.type],
    k = (s.k || 0) % looks,
    m = at(s.x, s.y, turn(s.bank), LOW_Y);
  place(`${s.type}-${k}`, (p, fine) => build(p, fine, k), m, range);
  after?.(m, Math.round(s.x));
}

function buildGuinguette(g) {
  const name = barge(g);
  place(
    'guinguette-' + name,
    (p, fine) => shack(p, fine, name),
    at(g.x, fromWall(g.bank, 0), turn(g.bank), LOW_Y),
    {
      close: 600,
    },
  );
}
/** Baraque en planches ouverte sur son comptoir, sa terrasse et ses guirlandes. */
function shack(p, fine, name) {
  const { half: H, d0, d1, h } = KIOSK,
    m = (d0 + d1) / 2,
    D = d1 - d0;
  p.box('vert', [0, h / 2, d0 + 0.6], [H * 2, h, 1.2]);
  for (const s of [-1, 1]) {
    // planches verticales des joues, poteaux d'angle
    const n = fine ? 7 : 1;
    for (let k = 0; k < n; k++)
      p.box('boisVertY', [s * (H - 1), h / 2, d0 + ((k + 0.5) * D) / n], [2, h, D / n - 0.12]);
    p.box('boisFonceY', [s * (H - 1.2), h / 2, d1], [3, h, 3]);
  }
  const planks = fine ? 16 : 1,
    W = H * 2 - 6;
  for (let k = 0; k < planks; k++)
    p.box('boisClairY', [-W / 2 + ((k + 0.5) * W) / planks, 7, d1 - 2], [W / planks - 0.14, 14, 1.6]);
  p.box('boisFonceX', [0, 14.6, d1 - 1], [H * 2 - 4, 1.2, 8]);
  p.box('noir', [0, 18, d0 + 1.6], [H * 2 - 5, h, 0.6]);
  // étagères et bouteilles
  const rnd = mulberry(name.length * 31);
  for (const y of fine ? [18.4, 26] : [22]) {
    p.box('boisX', [0, y, d0 + 4], [H * 2 - 10, 0.8, 4]);
    for (let i = 0; i < (fine ? 15 : 7); i++) {
      const k = 0.85 + rnd() * 0.3,
        look = ['verrine', 'vert', 'vin', 'biere', 'blanc'][Math.floor(rnd() * 5)];
      p.add(
        lathe(
          [
            [0, 0],
            [0.95, 0.1],
            [0.95, 3.4],
            [0.34, 4.6],
            [0.34, 6],
            [0, 6],
          ],
          fine ? 8 : 4,
        ),
        look,
        [-H + 7 + (i * (H * 2 - 14)) / (fine ? 14 : 6), y + 0.4, d0 + 4],
        undefined,
        k,
      );
    }
  }
  p.box('lanterne', [0, 33.6, m + 2], [H, 0.8, 1.4]);
  // toit de tôle, store et enseigne
  p.box('gris', [0, h + 1, m + 1], [H * 2 + 5, 1.6, D + 5], [0.03, 0, 0]);
  if (fine)
    for (let x = -H; x <= H; x += 4) p.box('gris', [x, h + 2, m + 1], [0.7, 0.7, D + 5], [0.03, 0, 0]);
  p.box('raye-rouge', [0, h - 3, d1 + 7], [H * 2 + 2, 0.5, 17], [0.35, 0, 0], 0);
  p.box('raye-rouge', [0, h - 7.2, d1 + 15], [H * 2 + 2, 2.6, 0.4], undefined, 0);
  for (const s of [-1, 1])
    p.add(
      tube(
        [
          [s * H, h - 12, d1 + 1],
          [s * H, h - 6.6, d1 + 14.6],
        ],
        0.3,
        { seg: 5, steps: 1 },
      ),
      'metal',
    );
  p.box('boisFonceX', [0, h + 8, d1 - 4], [H * 1.8 + 3, 13, 1.4]);
  p.add(quad(H * 1.8, 10.5), name, [0, h + 8, d1 - 3.2]);
  // ardoise du jour, sur ses deux pieds
  p.group([H + 9, 0, d1 + 4], -0.3, (g) => {
    for (const s of [-1, 1]) {
      g.box('boisClairY', [s * 4.2, 7.2, 0], [0.9, 14.6, 0.9], [-0.15, 0, 0]);
      g.box('boisClairY', [s * 4.2, 7, -2.6], [0.8, 14.4, 0.8], [0.2, 0, 0]);
    }
    for (const y of [2, 13.6]) g.box('boisClairX', [0, y, 0.75 - y * 0.15 + 0.4], [8.4, 0.9, 0.9]);
    g.add(quad(7.8, 11.4), 'ardoise', [0, 7.8, 0.45], [-0.15, 0, 0]);
    g.add(quad(7.8, 11.4), 'boisFonceY', [0, 7.8, 0.1], [0.15, PI, 0]);
  });
  // tables, et les habitués assis à x = +-62 (voir FOLK)
  for (const s of [-1, 1]) {
    const seat = (x, z, ry, look) => p.group([x, 0, z], ry, (g) => chair(g, fine, look));
    seat(s * 62, 22, s > 0 ? 0 : PI, 'damier');
    p.group([s * 74, 0, 22], 0, (g) => table(g, fine));
    seat(s * 86, 22, s > 0 ? PI : 0, 'damier');
    seat(s * 93, 38, s > 0 ? 0.2 : PI - 0.2, 'jaune');
    p.group([s * 104, 0, 38], 0, (g) => table(g, fine, false));
    seat(s * 104, 27, -PI / 2, 'jaune');
    cask(p, fine, s * (H + 12), 8);
  }
  // guirlandes entre quatre mâts et le toit
  const T0 = TERRACE - 4,
    top = 46;
  for (const s of [-1, 1]) {
    for (const z of [5, 42]) {
      p.add(drum(1, top, fine ? 10 : 5, 0.7), 'boisFonceY', [s * T0, 0, z]);
      p.add(ball(1.1, 8), 'or', [s * T0, top + 0.4, z]);
    }
    garland(p, [s * T0, top, 5], [s * H, h + 3, 10], 5, fine);
    garland(p, [s * T0, top, 42], [s * H, h + 3, d1 + 2], 5, fine);
    garland(p, [s * T0, top, 5], [s * T0, top, 42], 3, fine);
  }
  garland(p, [-T0, top, 42], [T0, top, 42], 9, fine);
}
/** Tonneau debout, douelles et cerclages. */
function cask(p, fine, x, z) {
  p.add(
    lathe(
      [
        [0, 0],
        [4.2, 0],
        [4.9, 3.4],
        [5.1, 5.6],
        [4.9, 7.8],
        [4.2, 11],
        [3.8, 11],
        [3.8, 10.4],
        [0, 10.4],
      ],
      fine ? 22 : 9,
      fine ? { flutes: 22, depth: 0.025 } : {},
    ),
    'boisY',
    [x, 0, z],
  );
  for (const [y, r] of [
    [1.2, 4.55],
    [3.4, 5],
    [7.8, 5],
    [9.9, 4.5],
  ])
    p.add(drum(r, 0.8, fine ? 22 : 9), 'fonte', [x, y - 0.4, z]);
}

function buildBeach(b) {
  const L = b.x1 - b.x0;
  place('plage-' + L, (p) => beach(p, L), at((b.x0 + b.x1) / 2, fromWall(b.bank, 0), turn(b.bank), LOW_Y));
}
function beach(p, L) {
  p.box('sable', [0, 0.4, 23], [L, 0.9, 40]);
  p.box('boisX', [0, 0.9, 43.6], [L + 2, 2, 2]);
  for (const s of [-1, 1]) p.box('boisZ', [(s * L) / 2, 0.9, 23], [2, 2, 42]);
  // le sable n'est jamais plat : tas et creux autour des transats
  const rnd = mulberry(L);
  for (let i = 0; i < L / 7; i++) {
    const r = 3 + rnd() * 6;
    p.add(ball(1, 12), 'sable', [(rnd() - 0.5) * (L - 16), 0.7, 7 + rnd() * 32], undefined, [
      r,
      0.5 + rnd() * 0.6,
      r * 0.7,
    ]);
  }
  p.box('boisFonceX', [0, 47, 4], [106, 14, 1]);
  p.add(quad(103, 12.5), 'PANAME PLAGES', [0, 47, 4.6]);
  // fanions sur leur corde, au-dessus du sable
  p.add(
    tube(
      [
        [-L / 2, 37.6, 4],
        [0, 37, 4],
        [L / 2, 37.6, 4],
      ],
      0.18,
      { seg: 3, steps: 8 },
    ),
    'blanc',
  );
  const flag = new T.ShapeGeometry(
    new T.Shape([new T.Vector2(-2, 0), new T.Vector2(0, -5.4), new T.Vector2(2, 0)]),
  );
  for (let x = -L / 2 + 6, k = 0; x < L / 2; x += 6, k++)
    p.add(
      flag,
      ['rouge', 'blanc', 'bleu', 'jaune'][k % 4],
      [x, 37.2, 4.1],
      [0.12 * Math.sin(k), 0.3 * Math.sin(k * 2.3), 0],
    );
  // château de sable, seau, ballon
  for (const [x, z, h] of [
    [0, 36, 7],
    [-5, 33, 5],
    [5, 33, 5],
  ]) {
    p.add(
      lathe(
        [
          [3.4, 0],
          [2.5, 1.4],
          [2.3, h],
          [2.7, h + 0.1],
          [2.7, h + 1],
          [2, h + 1],
          [2, h + 0.4],
          [0, h + 0.4],
        ],
        16,
      ),
      'sable',
      [x, 0.6, z],
    );
    around(6, (a) =>
      p.box('sable', [x + Math.cos(a) * 2.35, h + 2, z - Math.sin(a) * 2.35], [0.7, 1, 0.9], [0, a, 0]),
    );
  }
  p.box('sable', [0, 2.8, 33], [9, 4.4, 1.6]);
  p.add(
    lathe(
      [
        [0, 0],
        [1.4, 0],
        [2, 3.4],
        [1.8, 3.4],
        [1.3, 0.4],
        [0, 0.4],
      ],
      14,
    ),
    'rouge',
    [13, 0.9, 35],
  );
  p.add(ring(1.9, 0.14, 14, 4), 'blanc', [13, 4.4, 35], [0.5, 0, 0]);
  p.add(ball(2.6, 18), 'raye-rouge', [-22, 3.4, 37], [0.5, 0, 0.4]);
}

function buildPetanque(b) {
  const L = b.x1 - b.x0;
  place('petanque-' + L, (p) => pitch(p, L), at((b.x0 + b.x1) / 2, fromWall(b.bank, 0), turn(b.bank), LOW_Y));
}
function pitch(p, L) {
  p.box('stabilise', [0, 0.3, 23], [L, 0.7, 38]);
  // traverses de chemin de fer en bordure
  const n = Math.round(L / 24);
  for (const z of [4, 42])
    for (let k = 0; k < n; k++)
      p.box('boisFonceX', [-L / 2 + ((k + 0.5) * L) / n, 1.1, z], [L / n - 0.5, 2.4, 2.2]);
  for (const s of [-1, 1]) p.box('boisFonceZ', [(s * L) / 2, 1.1, 23], [2.2, 2.4, 36]);
  p.add(ball(0.6, 10), 'jaune', [8, 1.2, 24]);
  for (const [x, z] of [
    [4, 21],
    [11, 27],
    [14, 21],
    [-4, 27],
    [1, 31],
  ])
    p.add(ball(1.2, 14), 'metal', [x, 1.8, z], [x, z, 0]);
}

export { buildBeach, buildGuinguette, buildPetanque, buildSpot, garland };
