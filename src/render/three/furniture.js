// Meubles communs aux rues et aux quais : chaises de bistrot, guéridons, bancs, vélos, lanternes. `fine` : modèle
// détaillé, sinon version simple pour le lointain. L'avant de chaque meuble est vers +x.
import * as T from 'three';
import { PI, TAU } from '../../core/utils.js';
import { drum, lathe, plate, ring, roundBox, tube } from './shapes.js';

/** Répète draw(angle, k) n fois autour de y. */
const around = (n, draw, from = 0) => {
  for (let k = 0; k < n; k++) draw(from + (k / n) * TAU, k);
};

/** Chaise de bistrot : cannage tressé, dossier en rotin cintré. */
function chair(p, fine, look = 'damier') {
  const seat = 6.4,
    seg = fine ? 5 : 3,
    leg = (x, z, top) =>
      p.add(
        tube(
          [
            [x * 1.18, 0, z * 1.18],
            [x, top, z],
          ],
          0.27,
          { seg, steps: 1 },
        ),
        'boisClairY',
      );
  for (const z of [-1.8, 1.8]) {
    leg(1.8, z, seat);
    leg(-1.8, z, seat);
  }
  p.add(drum(2.7, 0.5, fine ? 16 : 8), 'boisClairX', [0, seat - 0.2, 0]);
  p.add(new T.CircleGeometry(2.45, fine ? 16 : 8), look, [0, seat + 0.32, 0], [-PI / 2, 0, 0]);
  // dossier : un arceau, et le tressage tendu dedans
  p.add(
    tube(
      [
        [-1.9, seat, -2.1],
        [-2.7, seat + 4, -2.2],
        [-3, seat + 6.2, -1.3],
        [-3.05, seat + 6.6, 0],
        [-3, seat + 6.2, 1.3],
        [-2.7, seat + 4, 2.2],
        [-1.9, seat, 2.1],
      ],
      0.3,
      { seg, steps: fine ? 16 : 6 },
    ),
    'boisClairY',
  );
  p.add(roundBox(0.3, 4.2, 3.8), look, [-2.7, seat + 3.9, 0], [0, 0, 0.13]);
  if (fine)
    p.add(ring(2.1, 0.17, 14, 4), 'boisClairX', [0, 2.6, 0], [0, 0, 0], [1, 1, 1]).add(
      tube(
        [
          [2, 3, -1.9],
          [2, 3, 1.9],
        ],
        0.17,
        { seg: 4, steps: 1 },
      ),
      'boisClairZ',
    );
}
/** Guéridon : plateau de marbre cerclé de laiton, pied en fonte. */
function table(p, fine, served = true) {
  const seg = fine ? 32 : 10;
  p.add(drum(4.7, 0.6, seg), 'marbre', [0, 10.5, 0]);
  if (fine) p.add(ring(4.75, 0.24, seg, 5), 'or', [0, 10.75, 0], [PI / 2, 0, 0]);
  p.add(
    lathe(
      [
        [0.9, 1.2],
        [0.5, 2.6],
        [0.62, 4],
        [0.42, 5.5],
        [0.42, 9],
        [1.6, 10.5],
      ],
      fine ? 10 : 5,
    ),
    'fonte',
  );
  if (!fine) p.add(drum(2.6, 0.6, 6), 'fonte');
  else
    around(3, (a) =>
      p.group([0, 0, 0], a, (g) =>
        g.add(
          tube(
            [
              [0.4, 1.9, 0],
              [1.8, 1.3, 0],
              [3.1, 0.3, 0],
              [3.6, 0.35, 0],
            ],
            [0.5, 0.4, 0.3],
          ),
          'fonte',
        ),
      ),
    );
  if (!served || !fine) return;
  p.add(
    lathe(
      [
        [0, 0],
        [0.6, 0.05],
        [0.1, 0.2],
        [0.1, 1],
        [0.6, 1.5],
        [0.66, 2.1],
        [0.5, 2.6],
      ],
      18,
    ),
    'vin',
    [-1.5, 11.1, 1.2],
  );
  p.add(
    lathe(
      [
        [0, 0],
        [0.45, 0],
        [0.62, 2],
      ],
      18,
    ),
    'biere',
    [1.7, 11.1, -1.4],
  );
  p.add(drum(0.64, 0.4, 18), 'ecume', [1.7, 13.1, -1.4]);
  p.add(drum(0.95, 0.12, 20), 'blanc', [0.6, 11.1, 2.4]);
  p.add(
    lathe(
      [
        [0, 0],
        [0.4, 0],
        [0.52, 0.85],
        [0.42, 0.85],
      ],
      18,
    ),
    'blanc',
    [0.6, 11.2, 2.4],
  );
}

/** Banc parisien : lattes de bois sur des pieds en fonte, long de `len` le long de z. */
function bench(p, fine, len = 26) {
  const L = len;
  for (const x of fine ? [-2.2, -0.75, 0.7, 2.15] : [0]) {
    const w = fine ? 1.25 : 5.6;
    p.box('boisVertZ', [x, 6.6 + (x > 2 ? -0.25 : 0), 0], [w, 0.6, L], [0, 0, x > 2 ? -0.18 : 0]);
  }
  for (const [x, y] of [
    [-3.35, 9.4],
    [-3.75, 11.6],
  ])
    p.box('boisVertZ', [x, y, 0], [0.55, 1.6, L], [0, 0, 0.16]);
  for (const z of [-L / 2 + 2.4, L / 2 - 2.4]) {
    if (!fine) {
      p.box('fonte', [-0.6, 3, z], [5.4, 6, 0.7]);
      p.box('fonte', [-3, 8.6, z], [0.7, 6.4, 0.7], [0, 0, 0.16]);
      continue;
    }
    // joue en fonte : deux pieds galbés réunis sous l'assise, et le montant du dossier
    p.add(
      plate(
        [
          [-3.3, 0],
          [-2.2, 0.1],
          [-1.4, 2.6],
          [0, 3.6],
          [1.4, 2.6],
          [2.4, 0.1],
          [3.5, 0],
          [2.7, 3.2],
          [3.2, 6],
          [0, 6.3],
          [-2.6, 6.4],
          [-3.5, 12.4],
          [-4.2, 12.2],
          [-3.5, 6],
        ],
        0.8,
      ),
      'fonte',
      [0, 0, z],
    );
    p.add(ring(0.9, 0.22, 10, 5), 'fonte', [0, 4.7, z]);
    p.box('fonte', [-2.8, 0.25, z], [1.8, 0.5, 1.8]);
    p.box('fonte', [3, 0.25, z], [1.8, 0.5, 1.8]);
  }
}

/** Vélo de ville, façon libre-service, roues dans l'axe x ; hauteur 11 environ. */
function bike(p, fine, color) {
  const R = 3.4,
    B = 5,
    seg = fine ? 6 : 3,
    bar = (a, b, r, look = color) => p.add(tube([a, b], r, { seg, steps: 1 }), look);
  for (const x of [-B, B]) {
    p.add(ring(R, 0.42, fine ? 20 : 10, fine ? 6 : 3), 'caoutchouc', [x, R + 0.4, 0]);
    if (!fine) continue;
    p.add(ring(R - 0.45, 0.14, 20, 4), 'metal', [x, R + 0.4, 0]);
    p.add(drum(0.5, 1, 8), 'metal', [x, R + 0.4, -0.5], [PI / 2, 0, 0]);
    around(5, (a) => p.box('metal', [x, R + 0.4, 0], [2 * R - 0.8, 0.09, 0.09], [0, 0, a / 2]));
    // garde-boue
    const arc = [];
    for (let k = 0; k <= 5; k++) {
      const t = x < 0 ? 0.35 + k * 0.5 : 0.35 + k * 0.42;
      arc.push([x + Math.cos(t) * (R + 0.75), R + 0.4 + Math.sin(t) * (R + 0.75), 0]);
    }
    p.add(tube(arc, 0.5, { seg: 5, steps: 10 }), color);
  }
  // cadre bas à enjamber, selle, guidon et panier
  bar([-B, R + 0.4, 0], [-0.6, 3.1, 0], 0.4);
  bar([-0.6, 3.1, 0], [3.7, 7.6, 0], 0.75);
  bar([-0.6, 3.1, 0], [-1.9, 8.8, 0], 0.42);
  bar([B, R + 0.4, 0], [3.5, 9.4, 0], 0.4);
  p.box('noir', [-2.1, 9.2, 0], [3.2, 0.9, 1.9], [0, 0, 0.05], 0.4);
  if (!fine) return p.box('noir', [3.2, 10.2, 0], [0.7, 0.6, 6]);
  p.add(
    tube(
      [
        [2.2, 10.2, -3.2],
        [3.3, 10.4, -1.4],
        [3.4, 10, 0],
        [3.3, 10.4, 1.4],
        [2.2, 10.2, 3.2],
      ],
      0.24,
      { steps: 8 },
    ),
    'metal',
  );
  for (const z of [-3, 3]) p.add(drum(0.4, 1.7, 7), 'noir', [1.7, 10.2, z], [0, 0, -PI / 2]);
  p.box('anthracite', [5.5, 8.7, 0], [3, 2.4, 3.6], ZERO3, 0.2);
  p.box('noir', [5.5, 9.8, 0], [2.4, 0.4, 3]);
  p.add(drum(1.1, 0.5, 12), 'anthracite', [-0.6, 3.1, 0.6], [PI / 2, 0, 0]);
  for (const s of [-1, 1]) p.box('noir', [-0.6 + s * 1.3, 3.1 + s, s * 1.5], [1.2, 0.3, 1.2]);
}
const ZERO3 = [0, 0, 0];

/** Lanterne carrée parisienne, posée sur y = 0 ; 9 de haut avant le chapeau. */
function lantern(p, fine) {
  const quarter = { turn: PI / 4 };
  p.add(
    lathe(
      [
        [3.1, 0.6],
        [5.1, 8.6],
      ],
      4,
      quarter,
    ),
    'lanterne',
  );
  p.add(
    lathe(
      [
        [0.6, -0.8],
        [2, 0],
        [3.5, 0],
        [3.5, 0.7],
        [3, 0.9],
      ],
      4,
      quarter,
    ),
    'fonte',
  );
  // chapeau à deux pentes et son lanternon
  p.add(
    lathe(
      [
        [4.9, 8.4],
        [6, 8.4],
        [6, 9.1],
        [3.1, 11.1],
        [2.2, 11.3],
        [2.2, 12.2],
        [2.8, 12.4],
        [0.9, 13.8],
        [0, 14],
      ],
      4,
      quarter,
    ),
    'fonte',
  );
  if (!fine) return;
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    p.add(
      tube(
        [
          [sx * 2.2, 0.5, sz * 2.2],
          [sx * 3.65, 8.6, sz * 3.65],
        ],
        0.28,
        { seg: 4, steps: 1 },
      ),
      'fonte',
    );
  p.add(
    lathe(
      [
        [0, 0],
        [0.5, 0.2],
        [0.3, 0.7],
        [0.55, 1],
        [0, 1.9],
      ],
      8,
    ),
    'fonte',
    [0, 13.8, 0],
  );
}

// creux d'une cassure à la position a (un angle ou une abscisse), de 0 à 1
const crack = (a) => 0.5 + 0.3 * Math.sin(a * 5.3 + 1) + 0.2 * Math.sin(a * 11.7);
/** Débris de taille 1, étirés et teintés à l'affichage. */
const SCRAP_MODELS = {
  // planche ou panneau à plat, éclaté aux deux bouts, avec ses deux baguettes
  planche(p) {
    const end = (s) =>
      Array.from({ length: 9 }, (_, i) => [
        s * (0.5 - 0.13 * crack(i * 1.9 + s)) - (i % 2) * s * 0.05,
        s * (i / 8 - 0.5),
      ]);
    p.add(plate([...end(1), ...end(-1)], 0.7, { bevel: 0.05 }), 'blanc', [0, -0.15, 0], [PI / 2, 0, 0]);
    for (const s of [-1, 1]) p.box('blanc', [s * 0.04, 0.05, s * 0.42], [0.74, 0.9, 0.1], undefined, 0);
  },
  // tôle ronde arrachée en haut : fût, dôme, corbeille
  fut(p) {
    const g = lathe(
        [
          [0.5, -0.5],
          [0.5, -0.36],
          [0.44, -0.32],
          [0.42, 0.5],
          [0.38, 0.5],
          [0.38, -0.4],
          [0, -0.4],
        ],
        24,
        { sharp: true },
      ),
      { position: v } = g.attributes;
    for (let i = 0; i < v.count; i++) {
      const [x, y, z] = [v.getX(i), v.getY(i), v.getZ(i)],
        a = Math.atan2(z, x),
        bump = 1 + 0.07 * Math.sin(a * 2 + 0.6) * (y + 0.5);
      v.setXYZ(i, x * bump, y > 0.4 ? y - 0.5 * crack(Math.sin(a) * 0.45 + Math.cos(a) * 0.3) : y, z * bump);
    }
    g.computeVertexNormals();
    p.add(g, 'blanc');
  },
  // journal ou affiche gondolés
  feuillet(p) {
    const g = new T.BoxGeometry(1, 0.2, 1, 10, 1, 4),
      { position: v } = g.attributes;
    for (let i = 0; i < v.count; i++)
      v.setY(i, v.getY(i) + 1.4 * Math.sin(v.getX(i) * 5 + v.getZ(i) * 2) + 1.2);
    g.computeVertexNormals();
    p.add(g, 'papier');
  },
  mat(p) {
    p.add(
      lathe(
        [
          [0, -0.5],
          [1, -0.5],
          [1, -0.42],
          [0.55, -0.38],
          [0.45, 0.44],
          [0.7, 0.46],
          [0.4, 0.5],
          [0, 0.49],
        ],
        12,
      ),
      'blanc',
      undefined,
      [0, 0, -PI / 2],
    );
  },
};

export { SCRAP_MODELS, around, bench, bike, chair, lantern, table };
