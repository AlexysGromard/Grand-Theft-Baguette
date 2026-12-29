// Mobilier des trottoirs parisiens (placement dans world/props.js). Chaque objet est une instance d'un modèle du
// lot commun (kit.js) : tout le mobilier de la ville coûte un appel de dessin.
import * as T from 'three';
import { PI, TAU } from '../../core/utils.js';
import { PROPS, STREET_PROPS, TOUGH } from '../../world/props.js';
import { around, bench, chair, lantern, table } from './furniture.js';
import { at, place } from './kit.js';
import { ball, drum, lathe, plate, quad, ring, tube } from './shapes.js';

// Dans chaque modèle, +x pointe vers la rue et z longe le trottoir. fine : modèle de près.
const BUILD = {
  lamp(p, fine) {
    const seg = fine ? 16 : 6;
    p.add(
      lathe(
        [
          [3.2, 0],
          [3.2, 1.6],
          [2.7, 2.2],
          [2.5, 6.8],
          [2.8, 7.4],
          [2.8, 8.2],
          [1.9, 9],
        ],
        8,
        { turn: PI / 8 },
      ),
      'fonte',
    );
    p.add(
      lathe(
        [
          [2, 8.8],
          [1.5, 12],
          [1.9, 13],
          [1.9, 13.8],
          [1.2, 14.6],
        ],
        seg,
      ),
      'fonte',
    );
    p.add(
      lathe(
        [
          [1.25, 14.4],
          [0.85, 58],
        ],
        fine ? 32 : 6,
        fine ? { flutes: 8, depth: 0.2 } : {},
      ),
      'fonte',
    );
    p.add(
      lathe(
        [
          [0.85, 57.6],
          [1.5, 58.4],
          [1.5, 59.2],
          [0.9, 60],
          [0.75, 63],
          [1.3, 64.6],
          [2, 66.4],
          [0.8, 67],
        ],
        seg,
      ),
      'fonte',
    );
    p.group([0, 67, 0], 0, (g) => lantern(g, fine));
    if (!fine) return;
    // barre d'échelle de l'allumeur de réverbères
    p.add(
      tube(
        [
          [0, 61.5, -5],
          [0, 61.5, 5],
        ],
        0.32,
        { steps: 1 },
      ),
      'fonte',
    );
    for (const z of [-5, 5]) p.add(ball(0.62, 8), 'fonte', [0, 61.5, z]);
    around(4, (a) =>
      p.group([0, 63, 0], a, (g) =>
        g.add(
          tube(
            [
              [0.7, 0, 0],
              [2.2, 1.2, 0],
              [2.4, 3.2, 0],
              [1.7, 4, 0],
            ],
            0.24,
            { seg: 5 },
          ),
          'fonte',
        ),
      ),
    );
  },
  morris(p, fine) {
    const seg = fine ? 32 : 12;
    p.add(
      lathe(
        [
          [9.6, 0],
          [9.6, 1.8],
          [9, 2.4],
          [8.9, 5.4],
          [9.4, 6],
          [9.4, 6.8],
          [8.6, 7],
        ],
        seg,
      ),
      'vert',
    );
    // trois affiches collées sur le fût, séparées par des baguettes
    for (let k = 0; k < 3; k++) {
      const drumPart = lathe(
        [
          [8.55, 7],
          [8.55, 33],
        ],
        seg,
      );
      // un tiers du tour montre une image entière
      const { uv } = drumPart.attributes,
        third = seg / 3;
      const keep = [];
      for (let i = 0; i < drumPart.index.count; i += 6)
        if (Math.floor(i / 6 / third) === k)
          for (let j = 0; j < 6; j++) keep.push(drumPart.index.getX(i + j));
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 3 - k);
      drumPart.setIndex(keep);
      p.add(drumPart, 'affiche' + k);
      const a = (k / 3) * TAU;
      p.box('vert', [Math.cos(a) * 8.7, 20, -Math.sin(a) * 8.7], [0.7, 26, 1.1], [0, a, 0]);
    }
    p.add(
      lathe(
        [
          [8.6, 32.6],
          [9.4, 33.4],
          [9.4, 34.2],
          [9, 34.6],
          [9, 37.4],
          [10.6, 38.6],
          [10.9, 39.6],
          [10.2, 40],
          [8.8, 40.6],
          [8.2, 42.4],
          [6.6, 45.4],
          [4, 47.8],
          [1.6, 48.8],
          [1.1, 49.6],
          [1.7, 50.4],
          [1.2, 51.4],
          [0, 53.6],
        ],
        seg,
      ),
      'vert',
    );
    if (!fine) return;
    // lambrequin festonné et côtes du dôme
    around(24, (a) =>
      p.add(drum(1.2, 0.5, 10), 'vert', [Math.cos(a) * 10.3, 38.4, -Math.sin(a) * 10.3], [0, a, PI / 2]),
    );
    around(8, (a) =>
      p.group([0, 0, 0], a, (g) =>
        g.add(
          tube(
            [
              [8.9, 40.6, 0],
              [8.3, 42.4, 0],
              [6.7, 45.4, 0],
              [4.1, 47.8, 0],
              [1.6, 48.9, 0],
            ],
            0.28,
            { seg: 5, steps: 8 },
          ),
          'vert',
        ),
      ),
    );
    p.add(ring(9.05, 0.25, 32, 5), 'or', [0, 36, 0], [PI / 2, 0, 0]);
  },
  wallace(p, fine) {
    const seg = fine ? 20 : 8;
    p.add(
      lathe(
        [
          [6.4, 0],
          [6.4, 1.2],
          [5.4, 1.8],
          [5, 4.6],
          [5.7, 5.4],
          [5.7, 6.2],
        ],
        8,
        { turn: PI / 8 },
      ),
      'vert',
    );
    p.add(
      lathe(
        [
          [5.7, 6.1],
          [4.6, 6.6],
          [3.2, 6.4],
          [0, 6.2],
        ],
        seg,
      ),
      'vert',
    );
    // quatre cariatides drapées, bras levés sous le dôme
    around(
      4,
      (a) =>
        p.group([Math.cos(a) * 3.7, 6.2, -Math.sin(a) * 3.7], a, (g) => {
          g.add(
            lathe(
              [
                [1.45, 0],
                [1.25, 0.8],
                [1.05, 5.4],
                [0.72, 8.4],
                [0.98, 10.6],
                [0.86, 12],
                [0.34, 12.9],
              ],
              fine ? 14 : 5,
              fine ? { flutes: 7, depth: 0.16 } : {},
            ),
            'vert',
          );
          if (!fine) return;
          g.add(ball(0.72, 9), 'vert', [0.1, 13.9, 0], undefined, [1, 1.25, 1]);
          g.add(ball(0.5, 7), 'vert', [-0.55, 14.3, 0]);
          for (const s of [-1, 1])
            g.add(
              tube(
                [
                  [0, 11.8, s * 0.85],
                  [0.3, 13.6, s * 1.7],
                  [0, 16.6, s * 1.1],
                ],
                [0.36, 0.3, 0.24],
                { seg: 5 },
              ),
              'vert',
            );
          g.box('vert', [0, 16.4, 0], [2.4, 1.2, 2.8]);
        }),
      PI / 4,
    );
    p.add(
      lathe(
        [
          [5.4, 22.8],
          [6.2, 23.4],
          [6.4, 24.6],
          [5.9, 25.2],
          [5.4, 26.4],
          [4.4, 28.6],
          [2.8, 30.8],
          [1.4, 32],
          [1.5, 32.8],
          [0.8, 33.4],
          [0.9, 34.2],
          [0, 36],
        ],
        seg,
        fine ? { flutes: 10, depth: 0.05 } : {},
      ),
      'vert',
    );
    p.add(drum(5.4, 0.5, seg), 'vert', [0, 22.6, 0]);
    if (!fine) return;
    p.add(
      tube(
        [
          [0, 22.6, 0],
          [0, 7, 0],
        ],
        0.2,
        { steps: 1 },
      ),
      'verrine',
    ); // le filet d'eau
    p.add(drum(3, 0.2, 14), 'eau', [0, 6.35, 0]);
  },
  kiosque(p, fine) {
    const hex = { turn: PI / 6 };
    p.add(
      lathe(
        [
          [9.6, 0],
          [9.6, 2.4],
          [9, 2.8],
          [9, 26.6],
        ],
        6,
        hex,
      ),
      'vert',
    );
    const apothem = 9 * Math.cos(PI / 6);
    around(6, (a, k) =>
      p.group([0, 0, 0], a, (g) => {
        const x = apothem;
        if (k === 0) {
          // côté rue : l'ouverture, le comptoir et ses journaux
          g.box('noir', [x, 17.4, 0], [0.3, 13, 7.6]);
          g.box('vert', [x + 1.6, 10.4, 0], [4, 0.7, 8.6]);
          if (fine)
            for (let i = 0; i < 4; i++)
              g.box(['rouge', 'papier', 'bleu', 'papier'][i], [x + 1.9, 11.1, -3 + i * 2], [2.6, 0.7, 1.7]);
        } else {
          g.add(quad(7.4, 13.6), k % 3 === 2 ? 'affiche3' : 'presse', [x + 0.12, 16.4, 0], [0, PI / 2, 0]);
          if (fine)
            for (const [y, h, w] of [
              [16.4, 14.6, 0.5],
              [16.4, 14.6, -0.5],
            ])
              g.box('vert', [x + 0.2, y, w * 7.9], [0.7, h, 0.5]);
        }
        g.box('vert', [x + 0.2, 6, 0], [0.7, 4.8, 6.8], undefined, 0.3);
        g.add(quad(8.6, 2.6), 'kiosque', [x + 0.9, 28.2, 0], [0, PI / 2, 0]);
        if (!fine) return;
        // festons sous la marquise
        for (let i = -2; i <= 2; i++) g.add(drum(1, 0.4, 8), 'vert', [x + 3, 26.4, i * 2.1], [0, 0, PI / 2]);
      }),
    );
    p.add(
      lathe(
        [
          [9, 26.2],
          [9.9, 26.8],
          [9.9, 29.8],
          [13, 29.4],
          [13, 30.2],
          [10.4, 31.4],
        ],
        6,
        hex,
      ),
      'vert',
    );
    p.add(
      lathe(
        [
          [10, 31.2],
          [9.4, 32.8],
          [7.4, 36.2],
          [4.6, 38.8],
          [2, 40],
          [1.2, 40.8],
          [1.9, 41.8],
          [1.3, 42.8],
          [0, 45],
        ],
        fine ? 30 : 6,
        fine ? { flutes: 6, depth: 0.04 } : hex,
      ),
      'vert',
    );
    if (fine) p.add(ring(9.6, 0.3, 30, 5), 'or', [0, 31.9, 0], [PI / 2, 0, 0]);
  },
  banc: (p, fine) => bench(p, fine),
  poubelle(p, fine) {
    // le sac transparent, pendu à son cerceau
    const seg = fine ? 18 : 6;
    p.add(
      lathe(
        [
          [0, 1.2],
          [1.5, 1.3],
          [2.5, 1.9],
          [2.95, 3.2],
          [2.9, 5],
          [2.6, 7.2],
          [2.7, 9],
          [3, 10.6],
        ],
        fine ? 44 : 6,
        fine ? { flutes: 11, depth: 0.1 } : {},
      ),
      'sac',
    );
    // ce qui dépasse du sac
    if (fine)
      for (const [look, x, y, z, r] of [
        ['papier', 0.7, 9.6, 0.8, 1.5],
        ['orange', -1, 9.5, 0.7, 1.2],
        ['blanc', 0.1, 9.7, -1.3, 1.3],
        ['bleu', -1.3, 9.4, -1, 1],
      ])
        p.add(new T.IcosahedronGeometry(r, 1), look, [x, y, z], [x, y, z], [1, 0.7, 1.1]);
    p.add(ring(3, 0.4, fine ? 20 : 8, fine ? 6 : 3), 'vert', [0, 10.8, 0], [PI / 2, 0, 0]);
    p.add(
      tube(
        [
          [-3.4, 0, 0],
          [-3.4, 12.6, 0],
          [-2.6, 14.4, 0],
          [0, 14.9, 0],
        ],
        0.42,
        { seg: fine ? 7 : 4 },
      ),
      'vert',
    );
    p.add(drum(0.95, 0.7, 10), 'vert', [-3.4, 0, 0]);
    p.add(
      lathe(
        [
          [3.4, 14.6],
          [3.4, 15],
          [2, 15.8],
          [0, 16.2],
        ],
        seg,
      ),
      'vert',
    );
  },
  terrasse(p, fine) {
    table(p, fine);
    p.group([0, 0, -8], -PI / 2, (g) => chair(g, fine, 'damier'));
    p.group([0.6, 0, 8], PI / 2 + 0.2, (g) => chair(g, fine, 'damier'));
  },
  metro,
};

/** Bouche de métro Guimard : balustrade à écussons, deux candélabres en tige de plante et l'enseigne. */
function metro(p, fine) {
  const seg = fine ? 8 : 4;
  // l'escalier, peint en trompe-l'oeil : le sol de la rue n'est pas percé
  p.add(quad(14, 31), 'marches', [0, 0.75, 0], [-PI / 2, 0, 0]);
  for (const [at, size] of [
    [
      [-7.2, 0.9, 0],
      [1.8, 1.8, 34],
    ],
    [
      [0, 0.9, -16.3],
      [14, 1.8, 1.6],
    ],
    [
      [0, 0.9, 16.3],
      [14, 1.8, 1.6],
    ],
  ])
    p.box('pierreOmbre', at, size);
  /** Panneau de balustrade de largeur w dans le plan x, y. */
  const panel = (g, w) => {
    for (const y of [2.6, 9.4])
      g.add(
        tube(
          [
            [-w / 2, y, 0],
            [w / 2, y, 0],
          ],
          0.32,
          { seg: 5, steps: 1 },
        ),
        'vertClair',
      );
    // écusson : un cartouche galbé, tenu par deux volutes
    g.add(
      plate(
        [
          [-1.1, 3.4],
          [0, 2.9],
          [1.1, 3.4],
          [1.5, 6],
          [1, 8.4],
          [0, 9],
          [-1, 8.4],
          [-1.5, 6],
        ],
        0.6,
        { smooth: fine },
      ),
      'vertClair',
    );
    if (!fine) return;
    for (const s of [-1, 1])
      g.add(
        tube(
          [
            [s * 0.9, 3.4, 0],
            [s * (w / 2 - 0.5), 3.6, 0],
            [s * (w / 2 - 0.35), 6.4, 0],
            [s * (w / 2 - 1), 8.6, 0],
            [s * 1.1, 8, 0],
          ],
          [0.2, 0.26, 0.3, 0.26, 0.18],
          { seg: 5, steps: 12 },
        ),
        'vertClair',
      );
  };
  const post = (x, z) =>
    p.add(
      lathe(
        [
          [0.75, 1.6],
          [0.45, 2.6],
          [0.4, 8.8],
          [0.8, 9.8],
          [0.5, 10.8],
          [0, 11.3],
        ],
        seg,
      ),
      'vert',
      [x, 0, z],
    );
  for (let k = 0; k < 6; k++) p.group([-7.2, 0, -16.3 + (k + 0.5) * 5.43], PI / 2, (g) => panel(g, 5.4));
  for (let k = 0; k <= 6; k++) post(-7.2, -16.3 + k * 5.43);
  for (const z of [-16.3, 16.3]) {
    for (let k = 0; k < 2; k++) p.group([-4.1 + k * 6.2, 0, z], 0, (g) => panel(g, 6.1));
    post(-1, z);
  }
  for (const s of [-1, 1]) {
    const z = s * 15.6;
    // la tige sort d'un pied renflé, monte, puis se courbe vers la rue et porte sa fleur
    p.add(
      tube(
        [
          [5.6, 0, z],
          [5.6, 9, z],
          [5.2, 24, z],
          [5, 38, z * 1.01],
          [5.4, 46, z * 1.03],
          [6.8, 51.4, z * 1.02],
          [8.6, 52.6, z],
          [9.8, 50.8, z * 0.99],
        ],
        [1.7, 1.25, 0.95, 0.85, 0.85, 0.75, 0.6, 0.5],
        { seg, steps: fine ? 28 : 8 },
      ),
      'vert',
    );
    p.add(
      lathe(
        [
          [2.4, 0],
          [2.4, 1],
          [1.9, 2],
          [1.4, 5.4],
        ],
        fine ? 14 : 6,
        fine ? { flutes: 5, depth: 0.14 } : {},
      ),
      'vert',
      [5.6, 0, z],
    );
    // la lampe : un bouton de fleur ambré sous son calice
    p.group([9.9, 45, z * 0.99], 0, (g) => {
      g.add(
        lathe(
          [
            [0, 0],
            [1.1, 0.5],
            [2, 2.2],
            [1.9, 4],
            [0.9, 5.6],
          ],
          fine ? 14 : 6,
        ),
        'ambre',
      );
      g.add(
        lathe(
          [
            [2.55, 3.4],
            [2.3, 4.8],
            [1.1, 6.3],
            [0, 6.6],
          ],
          fine ? 14 : 6,
          fine ? { flutes: 5, depth: 0.18 } : {},
        ),
        'vert',
      );
    });
    if (!fine) continue;
    // feuille qui se détache de la tige, et la branche qui porte l'enseigne
    p.add(
      tube(
        [
          [5.1, 27, z],
          [5.3, 33, z - s * 1.6],
          [5.3, 37, z - s * 4.6],
        ],
        [0.7, 0.5, 0.25],
        { seg: 6 },
      ),
      'vert',
    );
  }
  // enseigne : un cartouche entre deux traverses cintrées
  const beam = (y, bow, r) =>
    p.add(
      tube(
        [
          [5.2, y, -15.4],
          [5.4, y + bow, -7],
          [5.4, y + bow * 1.3, 0],
          [5.4, y + bow, 7],
          [5.2, y, 15.4],
        ],
        r,
        { seg: fine ? 7 : 4, steps: fine ? 16 : 6 },
      ),
      'vert',
    );
  beam(36.8, 1, 0.55);
  beam(43.4, 1.6, 0.65);
  p.box('vert', [5.3, 40.8, 0], [0.8, 5.2, 27.6]);
  for (const s of [-1, 1])
    p.add(quad(26.4, 4.1), 'metropolitain', [5.3 + s * 0.45, 40.8, 0], [0, (s * PI) / 2, 0]);
}

// distance du modèle détaillé, et distance où l'objet disparaît quand il est petit
const RANGE = {
  lamp: { close: 380 },
  morris: { close: 420 },
  wallace: { close: 350 },
  kiosque: { close: 420 },
  metro: { close: 520 },
  banc: { close: 420, reach: 1500 },
  poubelle: { close: 200, reach: 900 },
  terrasse: { close: 240, reach: 1500 },
};
/** Pose tout le mobilier. Le numéro d'un objet cassable permet de l'effacer quand on le renverse (kit.js). */
function buildProps() {
  [...PROPS, ...STREET_PROPS].forEach((p, i) =>
    // +x du modèle vers la rue
    place(p.type, BUILD[p.type], at(p.x, p.y, -p.a), {
      ...RANGE[p.type],
      id: p.type in TOUGH ? i : undefined,
    }),
  );
}

/** Réverbères hors du mobilier de world/props.js (ponts) : [x, y], pour leur lumière (daynight.js). */
const bridgeLamps = [];
function placeLamp(x, y, ry) {
  bridgeLamps.push([x, y]);
  place('lamp', BUILD.lamp, at(x, y, ry), RANGE.lamp);
}

export { bridgeLamps, buildProps, placeLamp };
