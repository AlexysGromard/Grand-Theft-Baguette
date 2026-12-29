// Pigeons : posés, tête baissée quand ils picorent, ou en vol, ailes à part. L'avant est vers +x.
import * as T from 'three';
import { PI, TAU } from '../../core/utils.js';
import { ball, lathe, plate, tube } from './shapes.js';

/** Corps en goutte, couché ; lift : inclinaison vers l'avant. */
function body(p, lift) {
  p.add(
    lathe(
      [
        [0, -3.6],
        [0.7, -2.6],
        [1.35, -1],
        [1.5, 0.4],
        [1.15, 1.8],
        [0.6, 2.7],
        [0, 3],
      ],
      14,
    ),
    'plumage',
    [0, 2.9, 0],
    [0, 0, -PI / 2 + lift],
    [1, 1, 0.92],
  );
  p.add(
    plate(
      [
        [-2.2, -0.6],
        [-4.9, -0.95],
        [-5.2, -0.5],
        [-5.3, 0],
        [-5.2, 0.5],
        [-4.9, 0.95],
        [-2.2, 0.6],
      ],
      0.14,
      { bevel: 0.04 },
    ),
    'plumageSombre',
    [0, 2.7 - lift * 3, 0],
    [PI / 2, 0, 0],
  );
}
function head(p, x, y) {
  p.add(
    tube(
      [
        [1.6, 3.3, 0],
        [(1.6 + x) / 2 + 0.3, (3.3 + y) / 2, 0],
        [x, y, 0],
      ],
      [1.05, 0.78, 0.62],
      { seg: 9 },
    ),
    'irise',
  );
  p.add(ball(0.8, 10), 'plumageSombre', [x + 0.1, y + 0.2, 0], undefined, [1.1, 1, 0.92]);
  p.add(
    lathe(
      [
        [0.26, 0],
        [0, 0.95],
      ],
      6,
    ),
    'noir',
    [x + 0.75, y + 0.1, 0],
    [0, 0, -PI / 2 - 0.25],
  );
  for (const s of [-1, 1]) p.add(ball(0.17, 6), 'orange', [x + 0.4, y + 0.35, s * 0.66]);
}
// aile repliée, de la pointe à l'épaule : [demi-hauteur, x]
const WING = [
  [0, -4.6],
  [0.28, -3.9],
  [0.62, -2.9],
  [0.72, -2.55],
  [0.83, -2.25],
  [1.06, -1.4],
  [1.16, -0.7],
  [1.19, -0.45],
  [1.12, 0.7],
  [0.75, 1.6],
  [0, 2.1],
];
function folded(p, lift) {
  for (const s of [-1, 1]) {
    const part = (a, b, look, out) =>
      p.add(
        lathe(
          WING.slice(a, b).map(([r, x]) => [r && r + out, x]),
          14,
        ),
        look,
        [-0.2, 3.15, s * 1.05],
        [0, s * 0.1, -PI / 2 + lift],
        [1, 1, 0.55],
      );
    part(0, 11, 'plumage', 0);
    // rémiges sombres et les deux barres du biset, posées sur la même courbe
    part(0, 3, 'plumageSombre', 0.03);
    part(3, 5, 'plumageSombre', 0.03);
    part(6, 8, 'plumageSombre', 0.03);
    p.add(
      tube(
        [
          [0.2, 1.6, s * 0.6],
          [0.3, 0, s * 0.7],
          [1, 0.1, s * 0.75],
        ],
        0.16,
        { seg: 4, steps: 4 },
      ),
      'rose',
    );
  }
}
/** Aile déployée du côté `side` de z, articulée à l'épaule. */
function wing(p, side) {
  p.add(
    plate(
      [
        [1.2, 0],
        [1.5, 2.6],
        [0.4, 5.4],
        [-1, 7.2],
        [-1.3, 5.6],
        [-1.9, 5.2],
        [-1.9, 3.6],
        [-2.4, 3],
        [-2.2, 0],
      ],
      0.2,
      { bevel: 0.06 },
    ),
    'plumage',
    undefined,
    [PI / 2, 0, 0],
    [1, side, 1],
  );
  for (const outline of [
    [
      [0.4, 5.3],
      [-1, 7.3],
      [-1.4, 5.6],
      [-2, 5.2],
      [-1.95, 4.4],
    ],
    [
      [-1.3, 0.2],
      [-1.3, 3.4],
      [-1.7, 3.4],
      [-1.7, 0.2],
    ],
  ])
    p.add(plate(outline, 0.26, { bevel: 0.03 }), 'plumageSombre', undefined, [PI / 2, 0, 0], [1, side, 1]);
}
const BIRD_MODELS = {
  pigeon(p) {
    body(p, 0.28);
    folded(p, 0.28);
    head(p, 2.5, 5.5);
  },
  picore(p) {
    body(p, -0.18);
    folded(p, -0.18);
    head(p, 3.5, 1.5);
  },
  vol(p) {
    body(p, 0.05);
    head(p, 3, 3.7);
  },
  aileDroite: (p) => wing(p, 1),
  aileGauche: (p) => wing(p, -1),
};

const _q = new T.Quaternion(),
  _e = new T.Euler(),
  _p = new T.Vector3(),
  _s = new T.Vector3(1, 1, 1),
  _m = new T.Matrix4();
const SHOULDER = 3.3;
/** Dessine un pigeon (systems/pigeons.js) dans le lot des objets mobiles. */
function drawBird(movers, b, flying) {
  const put = (model, y, z, tilt) => {
    _q.setFromEuler(_e.set(tilt, -b.a, 0, 'YXZ'));
    // le décalage latéral de l'aile suit le cap
    _p.set(b.x + Math.sin(-b.a) * z, b.z + y, b.y + Math.cos(b.a) * z);
    movers.put(model, _m.compose(_p, _q, _s));
  };
  if (!flying) return put(Math.sin(b.t * 0.15) > 0.7 ? 'picore' : 'pigeon', 0, 0, 0);
  put('vol', 0, 0, 0);
  const flap = Math.sin((b.t * 0.9) % TAU) * 0.9;
  put('aileDroite', SHOULDER, 0.8, -flap);
  put('aileGauche', SHOULDER, -0.8, flap);
}

export { BIRD_MODELS, drawBird };
