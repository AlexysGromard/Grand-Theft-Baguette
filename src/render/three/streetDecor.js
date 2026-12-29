// Petites installations posées à un endroit précis : ronds-points, radars et leurs panneaux, drapeau du
// commissariat, table du bonneteur, bassin des jardins.
import * as T from 'three';
import { PI, TAU, mulberry } from '../../core/utils.js';
import { FOUNTAIN } from '../../world/city.js';
import { RC } from '../../world/layout.js';
import { LANES, dipDepth } from '../../world/periph.js';
import { POLICE_DOOR, RADARS, RADAR_SIGN, ROUNDS } from '../../world/places.js';
import { scene } from './engine.js';
import { around } from './furniture.js';
import { granite, grassMat } from './ground.js';
import { at, place } from './kit.js';
import { ball, drum, lathe, plate, quad, ring, tube } from './shapes.js';
import { addBush } from './trees.js';

/* ---------- ronds-points : bordure de granit, gazon bombé et massif fleuri ---------- */
function roundabout(p) {
  p.add(drum(8.4, 0.4, 24), 'terre', [0, 3.7, 0]);
  const rnd = mulberry(1907);
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU,
      r = 5.6 + rnd() * 3;
    p.add(
      ball(0.6, 6),
      ['rose', 'jaune', 'blanc', 'rouge'][i % 4],
      [Math.cos(a) * r, 4.8 + rnd() * 1.4, Math.sin(a) * r],
      undefined,
      [1, 0.6, 1],
    );
  }
}
const RIM = lathe(
    [
      [20, 0],
      [19.8, 2],
      [19.2, 2.6],
      [16.6, 2.6],
      [16.4, 1.8],
    ],
    40,
  ),
  MOUND = lathe(
    [
      [16.8, 2.2],
      [12, 3.3],
      [6, 4],
      [0, 4.2],
    ],
    32,
  );
{
  // la bordure de granit attend une longueur en uv.x (ground.js)
  const { uv } = RIM.attributes;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 20 * TAU);
}
function buildRounds() {
  for (const [i, j] of ROUNDS) {
    const m = at(RC(i), RC(j));
    for (const [geo, material] of [
      [RIM, granite],
      [MOUND, grassMat],
    ]) {
      const o = new T.Mesh(geo, material);
      o.applyMatrix4(m);
      o.receiveShadow = true;
      scene.add(o);
    }
    place('rond-point', roundabout, m, { reach: 2200 });
    addBush(m, 0, 4, 0, 5.6, i);
    around(7, (a, k) => addBush(m, Math.cos(a) * 6.4, 3.9, Math.sin(a) * 6.4, 3, k));
  }
}

/* ---------- radars ---------- */
/** Mât, cabine à deux objectifs tournée vers les voitures (-x). */
function radar(p) {
  p.add(drum(5, 1, 16), 'pierreOmbre');
  p.add(drum(1.7, 22, 12), 'metal', [0, 1, 0]);
  p.box('anthracite', [0, 28, 0], [10, 13, 11], undefined, 0.12);
  p.box('jaune', [0, 35, 0], [10.4, 1.4, 11.4], undefined, 0.3);
  p.box('noir', [-5, 28.6, 0], [0.5, 9, 8.4]);
  for (const [y, r] of [
    [30.6, 1.9],
    [26.4, 1.4],
  ]) {
    p.add(drum(r, 0.9, 16), 'verre', [-5, y, 0], [0, 0, PI / 2]);
    p.add(ring(r, 0.25, 16, 6), 'metal', [-5.8, y, 0], [0, PI / 2, 0]);
  }
  p.box('metal', [0, 28, 5.7], [5, 7, 0.4]); // trappe
}
/** Panneau rond de limitation, face aux voitures (-x). */
function limit(p) {
  p.add(drum(0.75, 40, 10), 'metal');
  p.add(drum(7.2, 0.5, 28), 'metal', [-0.8, 32, 0], [0, 0, PI / 2]);
  p.add(new T.CircleGeometry(7, 32), 'limite', [-1.4, 32, 0], [0, -PI / 2, 0]);
}
function warning(p) {
  p.add(drum(1.1, 66, 10), 'metal');
  p.box('metal', [-1.2, 54, 0], [0.8, 27.6, 36.6]);
  p.add(quad(36, 27), 'radar', [-1.8, 54, 0], [0, -PI / 2, 0]);
}
function buildRadars() {
  for (const r of RADARS) {
    // tous sur un côté horizontal de l'anneau (world/places.js) ; le modèle regarde les voitures qui arrivent
    const y = r.y + r.off,
      ry = r.dir > 0 ? 0 : PI,
      sx = r.x - r.dir * RADAR_SIGN,
      sy = r.y - LANES[1]; // axe du périph, au milieu du terre-plein
    place('radar', radar, at(r.x, y, ry));
    place('limite', limit, at(r.x - r.dir * 26, y, ry));
    place('controle-radar', warning, at(sx, sy, ry, dipDepth(sx, sy)));
  }
}

/* ---------- drapeau du commissariat ---------- */
function flag(p) {
  p.add(drum(0.8, 60, 10, 0.55), 'metal');
  p.add(ball(1.3, 12), 'or', [0, 60.6, 0]);
  for (const back of [false, true]) {
    const cloth = new T.PlaneGeometry(26, 17, 18, 1),
      { position } = cloth.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) + 13;
      position.setZ(i, Math.sin(x * 0.42) * x * 0.085);
    }
    if (back) cloth.index.array.reverse();
    cloth.computeVertexNormals();
    p.add(cloth, 'drapeau', [13.6, 50, 0]);
  }
}
const buildFlag = () => place('drapeau', flag, at(POLICE_DOOR.x + 30, POLICE_DOOR.y - 50, 0, 140));

/* ---------- table du bonneteur : un carton retourné et trois cartes ---------- */
function cardTable(p) {
  p.box('boisClairX', [0, 4.4, 0], [15, 8.8, 9.4], undefined, 0.03);
  p.box('boisClairX', [0, 9, 0], [16, 0.35, 10.4], undefined, 0);
  for (const s of [-1, 1]) p.box('boisClairX', [s * 8.6, 7.4, 0], [0.3, 3.6, 9.2], [0, 0, s * 0.5], 0); // rabats
  p.box('papier', [0, 9.22, 0], [2.2, 0.12, 10.2], undefined, 0); // ruban adhésif
  for (const k of [-1, 0, 1]) {
    p.box('blanc', [k * 4.5, 9.45, 0.4], [3, 0.14, 4.4], [0, k * 0.12, 0], 0);
    if (k) p.box('marine', [k * 4.5, 9.54, 0.4], [2.5, 0.08, 3.9], [0, k * 0.12, 0], 0);
    else p.box('rouge', [0, 9.54, 0.4], [1.1, 0.08, 1.1], [0, PI / 4, 0], 0);
  }
}
/** (x, y) : centre de la table ; ry : cap du trottoir. */
const buildCardTable = (x, y, ry) => place('bonneteau', cardTable, at(x, y, ry));

/* ---------- bassin des jardins ---------- */
function basin(p, fine) {
  const F = FOUNTAIN;
  for (let k = 0; k < 4; k++)
    p.group([0, 0, 0], (k * PI) / 2, (g) => {
      g.box('pierreOmbre', [F - 2.6, 3.4, 0], [5.2, 6.8, 2 * F - 1]);
      g.box('pierre', [F - 3, 7.9, 0], [6, 2.2, 2 * F], undefined, 0.35);
      g.box('pierre', [F - 5, 9.6, F - 5], [9, 3.4, 9], undefined, 0.12);
      g.add(ball(2.8, 14), 'pierre', [F - 5, 13.4, F - 5]);
    });
  p.add(quad(2 * F - 9, 2 * F - 9), 'eau', [0, 6.6, 0], [-PI / 2, 0, 0]);
  // deux vasques sur un balustre
  p.add(
    lathe(
      [
        [9, 5],
        [8, 8],
        [4.4, 9.4],
        [3, 13],
        [3.6, 17],
        [15, 20.4],
        [16, 21.6],
        [15.2, 22.2],
        [13, 21],
        [0, 20.4],
      ],
      fine ? 32 : 12,
    ),
    'pierre',
  );
  p.add(drum(13.6, 0.3, 24), 'eau', [0, 21, 0]);
  p.add(
    lathe(
      [
        [3, 21],
        [1.8, 25],
        [2.2, 28],
        [7, 30.4],
        [7.6, 31.4],
        [6.6, 31.6],
        [0, 30.6],
      ],
      fine ? 24 : 10,
    ),
    'pierre',
  );
  const jet = (a, r0, h0, r1, h1, up, thick) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      m = (r0 + r1) / 2;
    p.add(
      tube(
        [
          [c * r0, h0, s * r0],
          [c * m, Math.max(h0, h1) + up, s * m],
          [c * r1, h1, s * r1],
        ],
        [thick, thick * 0.7, thick * 1.3],
        { seg: 5, steps: fine ? 8 : 4 },
      ),
      'ecume',
    );
  };
  p.add(
    lathe(
      [
        [0.9, 31],
        [0.55, 38],
        [0.8, 41],
        [0, 43],
      ],
      7,
    ),
    'ecume',
  );
  around(fine ? 12 : 6, (a) => jet(a, 7, 31.4, 10.5, 21.4, 0.2, 0.42));
  around(fine ? 16 : 8, (a) => jet(a, 15.4, 22, 22, 6.8, 0.6, 0.5));
  around(8, (a) => jet(a + 0.2, 37, 7, 24, 7, 11, 0.5));
}
const buildBasin = ([x, y]) => place('bassin', basin, at(x, y), { close: 600 });

/* ---------- bassin du Trocadéro : margelle, plan d'eau et jets ---------- */
function longBasin(p, fine, w, d) {
  for (const s of [-1, 1]) {
    p.box('pierre', [0, 4.2, s * (d / 2 + 3)], [w + 12, 8.4, 6], undefined, 0.2);
    p.box('pierre', [s * (w / 2 + 3), 4.2, 0], [6, 8.4, d], undefined, 0.2);
    for (const e of [-1, 1])
      p.box('pierre', [s * (w / 2 + 3), 6.4, e * (d / 2 + 3)], [9, 12.8, 9], undefined, 0.12);
  }
  p.add(quad(w, d), 'eau', [0, 6.8, 0], [-PI / 2, 0, 0]);
  for (let z = -d / 2 + 30; z < d / 2 - 20; z += 45)
    for (const x of [-30, 0, 30]) {
      const h = x ? 22 : 38;
      p.add(drum(1.6, 2.2, 10), 'bronze', [x, 6.6, z]);
      p.add(
        lathe(
          [
            [0.7, 0],
            [0.5, h * 0.5],
            [0.9, h * 0.86],
            [1.3, h * 0.95],
            [0, h],
          ],
          7,
        ),
        'ecume',
        [x, 8, z],
      );
      // le panache retombe tout autour
      around(fine ? 9 : 5, (a) =>
        p.add(
          tube(
            [
              [x, 8 + h * 0.93, z],
              [x + Math.cos(a) * h * 0.09, 8 + h * 0.98, z + Math.sin(a) * h * 0.09],
              [x + Math.cos(a) * h * 0.2, 8 + h * 0.6, z + Math.sin(a) * h * 0.2],
              [x + Math.cos(a) * h * 0.26, 6.8, z + Math.sin(a) * h * 0.26],
            ],
            [0.5, 0.4, 0.25],
            { seg: 4, steps: fine ? 8 : 5 },
          ),
          'ecume',
        ),
      );
    }
}
const buildLongBasin = ([x0, y0, x1, y1]) =>
  place('trocadero', (p, fine) => longBasin(p, fine, x1 - x0, y1 - y0), at((x0 + x1) / 2, (y0 + y1) / 2), {
    close: 700,
  });

/* ---------- colonne de la place : socle à degrés, fût de bronze cerclé et Génie doré ---------- */
function column(p, fine) {
  p.box('pierreOmbre', [0, 2, 0], [44, 4, 44], undefined, 0.15);
  p.box('pierre', [0, 6, 0], [38, 4, 38], undefined, 0.15);
  p.box('pierre', [0, 12.5, 0], [26, 9, 26], undefined, 0.1);
  p.box('pierre', [0, 18, 0], [30, 2.4, 30], undefined, 0.3);
  p.box('bronze', [0, 21.5, 0], [17, 5, 17], undefined, 0.15);
  for (let k = 0; k < 4; k++)
    p.group([0, 0, 0], (k * PI) / 2, (g) => g.box('bronze', [13.1, 12.6, 0], [0.5, 6, 14], undefined, 0.3)); // plaques
  p.add(
    lathe(
      [
        [8, 24],
        [8, 25.6],
        [6.8, 27],
        [6.3, 28],
        [5.4, 78],
      ],
      fine ? 48 : 12,
      fine ? { flutes: 16, depth: 0.07 } : {},
    ),
    'bronze',
  );
  for (const y of [40, 53, 66])
    p.add(ring(6.05 - (y - 40) * 0.016, 0.45, 28, 6), 'or', [0, y, 0], [PI / 2, 0, 0]);
  p.add(
    lathe(
      [
        [5.4, 77.5],
        [6.6, 79],
        [6, 80],
        [8.6, 84.5],
        [9.4, 85.4],
        [9.4, 87],
        [0, 87],
      ],
      fine ? 28 : 12,
    ),
    'bronze',
  );
  p.add(ball(3, 16), 'or', [0, 89.4, 0]);
  // le Génie de la Liberté, sur la pointe d'un pied, flambeau levé
  p.add(
    tube(
      [
        [0, 91.6, 0],
        [0.5, 97, 0],
        [0.2, 102, 0],
      ],
      [0.6, 1, 1.3],
    ),
    'or',
  );
  p.add(
    tube(
      [
        [0.2, 102, 0.4],
        [-2, 97.5, 0.6],
        [-5.4, 95.6, 0.4],
      ],
      [1.2, 0.85, 0.4],
    ),
    'or',
  );
  p.add(
    tube(
      [
        [0.2, 101, 0],
        [0.7, 105, 0],
        [0.9, 109, 0],
      ],
      [1.4, 1.5, 1.7],
    ),
    'or',
  );
  p.add(ball(1.5, 12), 'or', [1.2, 112.4, 0]);
  p.add(
    tube(
      [
        [1, 109, 1.4],
        [3.6, 111.5, 3],
        [4.4, 116.5, 3.2],
      ],
      [0.7, 0.55, 0.45],
    ),
    'or',
  );
  p.add(
    tube(
      [
        [1, 109, -1.4],
        [0.6, 105.6, -3.6],
        [3, 104, -4.6],
      ],
      [0.7, 0.55, 0.4],
    ),
    'or',
  );
  p.add(
    lathe(
      [
        [0.3, 115],
        [0.8, 118.6],
        [0.4, 121],
        [0, 122.4],
      ],
      8,
    ),
    'or',
    [4.5, 0, 3.2],
  );
  for (const s of [-1, 1])
    p.add(
      plate(
        [
          [0, 0],
          [2.5, 4],
          [8, 8.5],
          [12, 9],
          [9, 4.5],
          [5, 0.5],
          [1.5, -2],
        ],
        0.5,
      ),
      'or',
      [-0.6, 107, s * 0.8],
      [0, PI + s * 0.75, 0],
    );
}
const buildColumn = ([x, y]) => place('colonne', column, at(x, y), { close: 700 });

/* ---------- ponts, rues piétonnes et périphérique ---------- */
/** Aigle du pont d'Iéna, ailes à demi ouvertes sur son socle, tourné vers +x. */
function eagle(p) {
  p.box('pierreOmbre', [0, 1.5, 0], [16, 3, 16], undefined, 0.15);
  p.box('pierre', [0, 11, 0], [12.6, 17, 12.6], undefined, 0.06);
  p.box('pierre', [0, 20.6, 0], [15, 2.8, 15], undefined, 0.3);
  p.add(
    tube(
      [
        [-2.4, 22, 0],
        [-0.6, 26.5, 0],
        [1.2, 31, 0],
        [2.4, 33.4, 0],
      ],
      [2, 3.1, 2.4, 1.3],
    ),
    'bronze',
  );
  p.add(ball(1.7, 12), 'bronze', [3, 34.2, 0]);
  p.add(
    tube(
      [
        [4, 34.4, 0],
        [5.4, 34, 0],
        [5.8, 32.9, 0],
      ],
      [0.8, 0.5, 0.15],
    ),
    'bronze',
  );
  p.add(
    tube(
      [
        [-1.8, 25, 0],
        [-4.6, 22.6, 0],
      ],
      [1.8, 1],
    ),
    'bronze',
  ); // queue
  for (const s of [-1, 1]) {
    p.add(
      tube(
        [
          [0.6, 26, s * 1.6],
          [1.4, 22, s * 2],
        ],
        [1.1, 0.6],
      ),
      'bronze',
    );
    p.add(
      plate(
        [
          [2.4, 0],
          [3.4, 5],
          [1.4, 8.4],
          [-2, 6],
          [-4.4, 1],
          [-5.6, -5],
          [-2, -4],
        ],
        1.1,
        { smooth: true },
      ),
      'bronze',
      [0, 28.4, s * 3],
      [0, s * -0.25, 0],
    );
  }
}
const buildEagle = (x, y, ry) => place('aigle', eagle, at(x, y, ry), { reach: 1800 });

/** Potelet parisien : fût en fonte et boule. */
function bollard(p, fine) {
  p.add(
    lathe(
      [
        [2.3, 0],
        [2.3, 1.2],
        [1.5, 2],
        [1.2, 9.6],
        [1.7, 10],
        [1.7, 10.6],
        [0.9, 11],
      ],
      fine ? 14 : 6,
    ),
    'fonte',
  );
  p.add(ball(1.5, fine ? 14 : 6), 'fonte', [0, 12, 0]);
}
const buildBollard = (r) =>
  place('potelet', bollard, at((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2), { close: 200, reach: 900 });

/** Lampadaire double du périphérique, bras le long de z. */
function mast(p, fine) {
  p.add(drum(3, 1.4, 12), 'pierreOmbre');
  p.add(drum(1.6, 70, fine ? 14 : 6, 0.9), 'metal');
  for (const s of [-1, 1]) {
    p.add(
      tube(
        [
          [0, 67, 0],
          [0, 71.5, s * 14],
          [0, 72, s * 44],
        ],
        [0.9, 0.7, 0.6],
        { seg: fine ? 8 : 4 },
      ),
      'metal',
    );
    p.box('gris', [0, 72, s * 48], [5, 1.8, 13], undefined, 0.4);
    p.box('lanterne', [0, 71, s * 48], [3.6, 0.6, 10], undefined, 0);
  }
}
/** Lanternes du périphérique, pour leur lumière sur la chaussée (daynight.js) : [x, y]. */
const ringLamps = [];
function buildMast(x, y, across) {
  for (const s of [-1, 1]) ringLamps.push(across ? [x, y + s * 48] : [x + s * 48, y]);
  place('mat-periph', mast, at(x, y, across ? 0 : PI / 2), { close: 500 });
}

export {
  buildBasin,
  buildBollard,
  buildCardTable,
  buildColumn,
  buildEagle,
  buildFlag,
  buildLongBasin,
  buildMast,
  buildRadars,
  buildRounds,
  ringLamps,
};
