// Scènes posées dans la ville : le stand des Restos (devant son bénévole) et le péage des gilets jaunes à l'Étoile.
// Dessinées avec les réserves des armes et des passants : aucun appel de dessin en plus.
import * as T from 'three';
import { S } from '../../core/state.js';
import { PI, hyp } from '../../core/utils.js';
import { AV_ROAD, ETOILE_C, RO } from '../../world/etoile.js';
import { HALF_ROAD } from '../../world/layout.js';
import { color } from './instancing.js';
import { drawPed } from './people3d.js';
import { POOL, local } from './pools.js';

const COL = {
  wood: color('#8a5a32'),
  cloth: color('#f4f1ea'),
  red: color('#d6336c'),
  white: color('#f2f2f2'),
  pole: color('#c9ccd1'),
  crate: color('#b07a45'),
  bread: color('#d8a23f'),
  soup: color('#3f7d3a'),
  yellow: color('#f4d20a'),
  black: color('#26282c'),
  fire: color('#ff8a2a'),
};
const _base = new T.Matrix4(),
  _m = new T.Matrix4(),
  _part = new T.Matrix4();
/** Repère d'une scène : x vers l'avant (cap a), y vers le haut. */
function frame(x, y, a) {
  _base.makeRotationY(-a).setPosition(x, 0, y);
}
const put = (pool, col, x, y, z, sx, sy, sz, rx = 0, rz = 0) =>
  POOL[pool].push(_m.multiplyMatrices(_base, local(x, y, z, sx, sy, sz, rx, rz, _part)), col);

/** La table, les caisses et l'auvent rouge et blanc, devant le bénévole. */
function stand(p) {
  frame(p.x, p.y, p.a);
  put('box', COL.cloth, 7, 10.2, 0, 6, 0.8, 18);
  put('box', COL.red, 10.1, 7.8, 0, 0.3, 4.2, 18);
  for (const z of [-8, 8]) put('box', COL.wood, 7, 4.9, z, 5, 9.8, 0.8);
  for (const [z, col] of [
    [-6, COL.bread],
    [-2.5, COL.crate],
    [2, COL.soup],
  ])
    put('box', col, 7, 11.6, z, 3.4, 2, 3);
  put('cyl', COL.pole, 7, 12.4, 6, 1.6, 3.6, 1.6); // la marmite
  for (const [x, z] of [
    [-6, -12],
    [-6, 12],
    [12, -12],
    [12, 12],
  ])
    put('cyl', COL.pole, x, 14, z, 0.35, 28, 0.35);
  for (let i = 0; i < 6; i++) put('box', i % 2 ? COL.white : COL.red, 3, 28.6, -10 + i * 4, 20, 1.2, 4);
  put('box', COL.red, 13.2, 27, 0, 0.4, 3, 24);
}

/* ---------- péage des gilets jaunes : aux quatre entrées du rond-point ---------- */

const protester = (shirt, sign) => ({
  type: 'civ',
  skin: '#e0ac80',
  shirt,
  pants: '#2c3440',
  hair: '#3a2a20',
  vest: '#ffe11a',
  sign,
});
// côté par rapport à la chaussée (1 : à droite de qui entre), recul vers l'extérieur
const CREW = [
  { side: 1, off: 6, out: 4, look: protester('#3b4a6b', 'PÉAGE SOLIDAIRE') },
  { side: 1, off: 20, out: 18, look: protester('#5a3b2c') },
  { side: -1, off: 10, out: 10, look: protester('#2f4f3a', 'FIN DU MOIS !') },
];
const HOLDS = CREW.map(() => [{}, {}, {}, {}]);
// l'avenue des Champs-Élysées, à l'est, est bien plus large que les autres rues
const ENTRIES = [0, 1, 2, 3].map((k) => ({ a: (k * PI) / 2, half: k === 0 ? AV_ROAD : HALF_ROAD }));

function toll(cam) {
  for (const [k, { a, half }] of ENTRIES.entries()) {
    const c = Math.cos(a),
      s = Math.sin(a),
      ex = ETOILE_C.x + c * (RO + 30),
      ey = ETOILE_C.y + s * (RO + 30);
    if (hyp(ex - cam.x, ey - cam.y) > 1500) continue;
    // repère de l'entrée : x vers l'extérieur, z en travers
    frame(ex, ey, a);
    const edge = half - 6;
    for (const side of [1, -1]) {
      put('box', COL.black, 0, 5, side * edge, 2.6, 10, 2.6);
      // la barrière levée, rayée rouge et blanc
      for (let i = 0; i < 5; i++) {
        const u = 3 + i * 6;
        put(
          'box',
          i % 2 ? COL.white : COL.red,
          0,
          10 + u * 0.82,
          side * (edge - u * 0.57),
          1.4,
          1.4,
          6,
          side * -0.96,
        );
      }
      put('box', COL.wood, 12, 2, side * (edge + 4), 9, 4, 14); // palettes
    }
    // le brasero
    put('cyl', COL.black, 20, 4.5, edge - 14, 3.6, 9, 3.6);
    put('light', COL.fire, 20, 10 + Math.random() * 1.5, edge - 14, 4, 3 + Math.random() * 2, 4);
    for (const [i, m] of CREW.entries()) {
      const d = RO + 30 + m.out,
        z = m.side * (half + m.off - 12),
        o = {
          x: ETOILE_C.x + c * d - s * z,
          y: ETOILE_C.y + s * d + c * z,
          a: a + PI + (m.side * PI) / 6,
          moving: false,
        };
      drawPed(o, m.look, false, false, { hold: HOLDS[i][k], key: 'gilet' });
    }
  }
}

/** À chaque image (entities3d.js). cam : point regardé. */
function drawScenes(cam) {
  for (const p of S.peds) if (p.stand && p.state !== 'dead' && hyp(p.x - cam.x, p.y - cam.y) < 1100) stand(p);
  if (S.event?.toll) toll(cam);
}

export { drawScenes };
