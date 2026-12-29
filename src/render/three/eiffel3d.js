// La tour Eiffel : poutrelles en treillis, dans les proportions de la vraie (330 m ramenés à 655 unités).
import { PI } from '../../core/utils.js';
import { at, place } from './kit.js';
import { drum, lathe, plate, tube } from './shapes.js';

const FIRST = 114,
  SECOND = 230,
  THIRD = 592,
  TOP = 655;
/** Interpolation dans une liste [altitude, valeur...]. */
function profile(rows, h) {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < h) i++;
  const a = rows[i - 1],
    b = rows[i],
    t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * t);
}
// un pilier : distance de son axe au centre de la tour, demi-largeur ; en bas, l'emprise des obstacles du jeu
const LEG = [
  [0, 100, 11.5],
  [40, 84, 10.4],
  [80, 71, 9.4],
  [FIRST, 62, 8.6],
  [160, 48.5, 7.6],
  [200, 38.5, 6.8],
  [SECOND, 32.5, 6.2],
];
// au-dessus du deuxième étage, les quatre piliers n'en font plus qu'un : demi-largeur
const SPIRE = [
  [SECOND, 34],
  [280, 26.5],
  [340, 20],
  [410, 14.6],
  [490, 10.4],
  [560, 8],
  [THIRD, 7.2],
];

function tower(p, fine) {
  const bar = (a, b, r) => p.add(tube([a, b], r, { seg: 4, steps: 1 }), 'eiffel');
  /**
   * Treillis entre deux sections carrées, données par leurs coins : montants, traverses et croix de
   * Saint-André (n croix côte à côte par face).
   */
  const lattice = (low, high, r, n) => {
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    for (let k = 0; k < 4; k++) {
      const [a, b, c, d] = [low[k], low[(k + 1) % 4], high[k], high[(k + 1) % 4]];
      bar(a, c, r);
      bar(c, d, r * 0.62);
      for (let i = 0; i < n; i++) {
        bar(mix(a, b, i / n), mix(c, d, (i + 1) / n), r * 0.45);
        bar(mix(a, b, (i + 1) / n), mix(c, d, i / n), r * 0.45);
      }
    }
  };
  const square = (cx, cz, half, h) => [
    [cx - half, h, cz - half],
    [cx + half, h, cz - half],
    [cx + half, h, cz + half],
    [cx - half, h, cz + half],
  ];
  // les quatre piliers
  const levels = [];
  for (let h = 0; h < FIRST; h += FIRST / (fine ? 9 : 5)) levels.push(h);
  for (let h = FIRST; h < SECOND; h += (SECOND - FIRST) / (fine ? 9 : 5)) levels.push(h);
  levels.push(SECOND);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const section = (h) => {
        const [c, half] = profile(LEG, h);
        return square(sx * c, sz * c, half, h);
      };
      for (let i = 0; i + 1 < levels.length; i++)
        lattice(section(levels[i]), section(levels[i + 1]), fine ? 1.15 : 1.4, fine ? 2 : 1);
      p.box('pierreOmbre', [sx * 100, 3, sz * 100], [27, 6, 27], undefined, 0.2);
      p.box('pierre', [sx * 100, 7.4, sz * 100], [24.5, 3, 24.5], undefined, 0.3);
    }
  // la flèche
  const N = fine ? 24 : 11;
  let from = SECOND;
  for (let i = 1; i <= N; i++) {
    // panneaux de plus en plus courts en montant, comme leur largeur
    const h = SECOND + (THIRD - SECOND) * (1 - (1 - i / N) ** 1.35);
    lattice(
      square(0, 0, profile(SPIRE, from)[0], from),
      square(0, 0, profile(SPIRE, h)[0], h),
      fine ? 1.05 : 1.25,
      from < 330 ? 2 : 1,
    );
    from = h;
  }
  // grands arcs entre les piliers, sous le premier étage
  for (let k = 0; k < 4; k++)
    p.group([0, 0, 0], (k * PI) / 2, (g) => {
      const M = fine ? 22 : 10,
        point = (r, i) => {
          const a = PI * (0.06 + (0.88 * i) / M),
            y = 34 + Math.sin(a) * r * 0.94,
            z = Math.cos(a) * r,
            [c, half] = profile(LEG, y);
          return [c + half - 1.5, y, z];
        };
      const inner = [],
        outer = [];
      for (let i = 0; i <= M; i++) {
        inner.push(point(66, i));
        outer.push(point(74, i));
        if (i && fine) g.add(tube([inner[i - 1], outer[i]], 0.45, { seg: 4, steps: 1 }), 'eiffel');
        g.add(tube([inner[i], outer[i]], 0.5, { seg: 4, steps: 1 }), 'eiffel');
      }
      for (const arc of [inner, outer]) g.add(tube(arc, 1.1, { seg: 4, steps: M }), 'eiffel');
    });
  // étages : poutre, frise d'arcades, plancher et garde-corps
  const floor = (h, half, tall, arches) => {
    for (let k = 0; k < 4; k++)
      p.group([0, h, 0], (k * PI) / 2, (g) => {
        g.box('eiffel', [half, 0, 0], [3, 2.2, half * 2 + 3]);
        g.box('eiffel', [half + 1.6, tall, 0], [6, 1.6, half * 2 + 9]);
        const w = (half * 2) / arches;
        for (let i = 0; i < arches; i++) {
          const z = -half + (i + 0.5) * w;
          if (fine)
            g.add(
              plate(
                [
                  [-w / 2, 0],
                  [-w / 2 + 0.7, 0],
                  [-w / 2 + 0.7, tall * 0.45],
                  [-w * 0.3, tall * 0.72],
                  [0, tall * 0.84],
                  [w * 0.3, tall * 0.72],
                  [w / 2 - 0.7, tall * 0.45],
                  [w / 2 - 0.7, 0],
                  [w / 2, 0],
                  [w / 2, tall],
                  [-w / 2, tall],
                ],
                1.2,
              ),
              'eiffel',
              [half, 0, z],
              [0, PI / 2, 0],
            );
          else g.box('eiffel', [half, tall / 2, z], [1.4, tall, 1.4]);
        }
        for (const y of [tall + 3.4, tall + 6]) g.box('eiffel', [half + 4, y, 0], [0.5, 0.5, half * 2 + 8]);
        if (fine)
          for (let i = 0; i <= arches; i++)
            g.box('eiffel', [half + 4, tall + 3.4, -half + i * w], [0.5, 5.6, 0.5]);
      });
  };
  floor(FIRST - 9, 73, 9, 16);
  floor(SECOND - 7, 41, 7, 11);
  // planchers en anneau : on voit le ciel au milieu du premier
  const deck = (h, half, hole) => {
    for (const s of [-1, 1]) {
      const w = (half - hole) / 2;
      p.box('eiffel', [s * (hole + w), h, 0], [w * 2, 1.4, half * 2]);
      p.box('eiffel', [0, h, s * (hole + w)], [hole * 2, 1.4, w * 2]);
    }
  };
  deck(FIRST, 73, 30);
  deck(SECOND, 41, 8);
  // pavillons vitrés du premier étage, boutiques du deuxième
  for (const s of [-1, 1]) {
    p.box('verre', [s * 52, FIRST + 8, 0], [22, 13, 58]);
    p.box('eiffel', [s * 52, FIRST + 15.4, 0], [25, 1.8, 61]);
    p.box('eiffel', [0, SECOND + 7, s * 24], [42, 12, 10]);
  }
  // troisième étage, campanile, antenne
  p.box('eiffel', [0, THIRD, 0], [24, 2.4, 24]);
  p.box('verre', [0, THIRD + 5.6, 0], [17, 9, 17]);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) p.box('eiffel', [sx * 8.4, THIRD + 5.6, sz * 8.4], [1.4, 9.4, 1.4]);
  p.box('eiffel', [0, THIRD + 11, 0], [22, 1.8, 22]);
  p.add(
    lathe(
      [
        [7, 0],
        [6.6, 5],
        [4.4, 9],
        [2.2, 11],
        [2.2, 15],
        [1, 17],
      ],
      8,
    ),
    'eiffel',
    [0, THIRD + 11.8, 0],
  );
  p.add(drum(0.9, TOP - THIRD - 27, 6, 0.35), 'gris', [0, THIRD + 27, 0]);
}
function buildEiffel([x, y]) {
  place('eiffel', tower, at(x, y), { close: 900, reach: 3700 });
}

export { buildEiffel };
