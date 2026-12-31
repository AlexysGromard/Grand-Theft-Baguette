// Les personnages de la guerre de la baguette et ce que partagent les missions de Josiane (pur).
import { hyp } from '../../core/utils.js';
import { blocks } from '../../world/city.js';
import { SHOPS, curbSpot } from '../../world/places.js';
import { RC, RING, SIDEWALK } from '../../world/layout.js';

const SHOP = SHOPS.find((s) => s.name.includes('Chez Josiane'));
/** Place de stationnement devant la boulangerie (cap vers l'est). */
const CURB = curbSpot(SHOP);

/** Carrefour de Paris, compté depuis son coin nord-ouest. */
const crossing = (i, j) => ({ x: RC(RING + i), y: RC(RING + j) });

/**
 * Devant le pâté `name`, côté `side` ('N', 'S', 'E', 'W') : le point au milieu du trottoir, la place de
 * stationnement en face (curb) et le pâté.
 */
function frontOf(name, side) {
  const b = blocks.flat().find((q) => q.name === name),
    h = SIDEWALK / 2,
    x = side === 'W' ? b.x0 + h : side === 'E' ? b.x1 - h : (b.x0 + b.x1) / 2,
    y = side === 'N' ? b.y0 + h : side === 'S' ? b.y1 - h : (b.y0 + b.y1) / 2;
  return { x, y, curb: curbSpot({ b, side, dx: x, dy: y }), b };
}

// PainPain, du surgelé « façon artisan », et son patron, ami du maire Vasselin
const JOSIANE_LOOK = {
  skin: '#f1c9a5',
  shirt: '#e8862b',
  pants: '#4a3b2c',
  hair: '#a8763e',
  hairStyle: 'long',
  size: 0.96,
};
const JE = { name: 'Jean-Eudes de Surgel', emoji: '🧊', color: '#6cc3d8' };
const VASSELIN = { name: 'Maire Vasselin', emoji: '🎩', color: '#8e6cc0' };
const PAINPAIN = { shirt: '#7fc7e0', pants: '#f2f2f2', helmet: '#f2f2f2' };
const GROS_BRAS = {
  skin: '#e0ac80',
  shirt: '#7fc7e0',
  pants: '#2c3440',
  hairStyle: 'chauve',
  size: 1.14,
};

/** Position d'un joueur, ou de son véhicule. */
const placeOf = (pl) => pl.car || pl;

/** Distance de `p` à l'équipier en jeu le plus proche. */
const nearestDist = (m, p) =>
  Math.min(
    ...m.team.filter((pl) => !pl.over).map((pl) => hyp(placeOf(pl).x - p.x, placeOf(pl).y - p.y)),
    Infinity,
  );

/** `n` carrefours à bonne distance de `p`, du côté opposé à `goal` : les poursuivants surgissent derrière. */
function streetSpots(p, goal, n, min = 520) {
  const out = [],
    gx = goal.x - p.x,
    gy = goal.y - p.y;
  for (let i = 2; i <= 10; i++)
    for (let j = 2; j <= 10; j++) {
      const x = RC(i),
        y = RC(j),
        d = hyp(x - p.x, y - p.y);
      if (d >= min && (x - p.x) * gx + (y - p.y) * gy < 0)
        out.push({ x, y, d, a: Math.atan2(p.y - y, p.x - x) });
    }
  return out.sort((a, b) => a.d - b.d).slice(0, n);
}

/** Les poursuivants calent quand le meneur est à pied : sinon ils poussent son véhicule garé. */
function holdWhileOnFoot(m, keys) {
  const mode = m.pl.car ? 'chase' : 'parked';
  if (mode === m.vars.mode) return;
  m.vars.mode = mode;
  for (const k of keys) m.order(k, { mode });
}

const GRUMBLES = {
  death: 'Mort pour une baguette. C’est beau. C’est bête, mais c’est beau.',
  arrest: 'Au poste ? Dis-leur que je passe avec des croissants. Rassis.',
  abort: 'Tu abandonnes ? Comme mon ex au Salon de l’agriculture.',
  timeout: 'Trop tard ! Même un escargot surgelé serait arrivé.',
};
/** Josiane réagit à l'échec : selon l'issue, ou selon m.vars.why pour les échecs propres à la mission. */
function grumble(m, issue, lines) {
  if (issue === 'win') return;
  const text = issue === 'fail' ? lines[m.vars.why] : lines[issue] || GRUMBLES[issue];
  if (text) m.say('josiane', text);
}

export {
  CURB,
  GROS_BRAS,
  JE,
  JOSIANE_LOOK,
  PAINPAIN,
  SHOP,
  VASSELIN,
  crossing,
  frontOf,
  grumble,
  holdWhileOnFoot,
  nearestDist,
  placeOf,
  streetSpots,
};
