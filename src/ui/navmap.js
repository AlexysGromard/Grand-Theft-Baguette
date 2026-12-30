// Plan de l'appli Wazo : la même ville que la minimap, aux couleurs de Waze (rues blanches sur fond gris clair,
// périph en voie rapide violette, eau bleu pâle), en version jour et nuit. Dessiné une fois, à la demande.
import { TAU } from '../core/utils.js';
import { drawRamps } from '../render/draw2d.js';
import { blocks } from '../world/city.js';
import { ARC, ETOILE_C, ISLAND, RO } from '../world/etoile.js';
import { HALF_ROAD, RC, WORLD } from '../world/layout.js';
import { AXIS, CORNER_R, PORTES, ROAD, WALL1 } from '../world/periph.js';
import { ROUNDS } from '../world/places.js';
import { PEDESTRIAN, pedestrianRect } from '../world/roads.js';
import { BRIDGES, RIVER } from '../world/seine.js';
import { porteXY } from './minimap.js';

const NAV_PX = 2048;
// couleurs de la légende Waze (communauté des éditeurs de carte) : voie rapide violette, bretelles grises,
// rues blanches sur fond gris clair ; la nuit, les mêmes sur fond bleu nuit
const PALETTES = {
  day: {
    road: '#ffffff',
    edge: '#cfd2d6',
    block: '#e8e9eb',
    built: '#dcdde0',
    green: '#cfe8c4',
    water: '#a8d4f2',
    walk: '#f4f4f2',
    fast: '#c577d2',
    fastEdge: '#623b69',
    ramp: '#b9bcc2',
  },
  night: {
    road: '#4b5466',
    edge: '#262c38',
    block: '#1b202a',
    built: '#232934',
    green: '#1e2e26',
    water: '#16314a',
    walk: '#353d4c',
    fast: '#a35fb0',
    fastEdge: '#4a2d50',
    ramp: '#6b7383',
  },
};
const GREEN = new Set(['parc', 'jardin', 'bois', 'periph', 'pavillons']);
const cache = {};

function build(c) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = NAV_PX;
  const m = cv.getContext('2d'),
    s = NAV_PX / WORLD;
  m.scale(s, s);
  m.fillStyle = c.road;
  m.fillRect(0, 0, WORLD, WORLD);
  // pâtés : bordure de trottoir, puis l'intérieur (vert pour les parcs, plus soutenu pour les monuments)
  for (const row of blocks)
    for (const b of row) {
      const I = b.in;
      m.fillStyle = c.edge;
      m.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      m.fillStyle = b.type === 'seine' ? c.water : GREEN.has(b.type) ? c.green : c.block;
      m.fillRect(b.x0 + 6, b.y0 + 6, b.x1 - b.x0 - 12, b.y1 - b.y0 - 12);
      if (b.type === 'notredame' || b.type === 'trocadero' || b.type === 'hopital' || b.type === 'mall') {
        m.fillStyle = c.built;
        m.fillRect(I.x0, I.y0, I.x1 - I.x0, I.y1 - I.y0);
      }
      if (b.type === 'louvre') {
        m.fillStyle = c.built;
        for (const r of [...b.louvre.wings, ...b.louvre.pavilions])
          m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        const p = b.louvre.pyramid;
        m.fillRect(p.x - p.half, p.y - p.half, 2 * p.half, 2 * p.half);
      }
      m.fillStyle = c.green;
      for (const r of b.talus || []) m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    }
  // la Seine et ses ponts
  m.fillStyle = c.water;
  m.fillRect(0, RIVER.y0, WORLD, RIVER.y1 - RIVER.y0);
  for (const br of BRIDGES) {
    m.fillStyle = br.cars ? c.road : c.walk;
    m.fillRect(br.x - HALF_ROAD, RIVER.y0 - 4, 2 * HALF_ROAD, RIVER.y1 - RIVER.y0 + 8);
  }
  m.fillStyle = c.walk;
  for (const e of PEDESTRIAN) {
    const r = pedestrianRect(e);
    m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  }
  // l'Étoile : l'anneau, puis l'Arc au milieu
  m.fillStyle = c.road;
  m.beginPath();
  m.arc(ETOILE_C.x, ETOILE_C.y, RO, 0, TAU);
  m.fill();
  m.fillStyle = c.green;
  m.beginPath();
  m.arc(ETOILE_C.x, ETOILE_C.y, ISLAND, 0, TAU);
  m.fill();
  m.fillStyle = c.built;
  m.fillRect(ETOILE_C.x - ARC.hx, ETOILE_C.y - ARC.hz, 2 * ARC.hx, 2 * ARC.hz);
  // le périph en voie rapide, ses bretelles et les avenues qui le franchissent
  for (const [w, col] of [
    [ROAD + 10, c.fastEdge],
    [ROAD - 4, c.fast],
  ]) {
    m.strokeStyle = col;
    m.lineWidth = 2 * w;
    m.beginPath();
    m.roundRect(AXIS.x0, AXIS.y0, AXIS.x1 - AXIS.x0, AXIS.y1 - AXIS.y0, CORNER_R);
    m.stroke();
  }
  drawRamps(m, c.edge, c.ramp);
  m.fillStyle = c.road;
  for (const p of PORTES) {
    const { x, y } = porteXY(p),
      h = 2 * (WALL1 + 30);
    if (p.side === 'N' || p.side === 'S') m.fillRect(x - HALF_ROAD, y - h / 2, 2 * HALF_ROAD, h);
    else m.fillRect(x - h / 2, y - HALF_ROAD, h, 2 * HALF_ROAD);
  }
  m.fillStyle = c.green;
  for (const [i, j] of ROUNDS) {
    m.beginPath();
    m.arc(RC(i), RC(j), 22, 0, TAU);
    m.fill();
  }
  return cv;
}

/** Plan de jour ou de nuit, dessiné au premier usage. */
const navMap = (night) => (cache[night ? 'night' : 'day'] ||= build(PALETTES[night ? 'night' : 'day']));

export { navMap };
