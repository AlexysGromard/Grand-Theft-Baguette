// Les personnages de la guerre de la baguette et ce que partagent les missions de Josiane (pur).
import { hyp } from '../../core/utils.js';
import { blocks } from '../../world/city.js';
import { findRoute, snapToRoad } from '../../world/gps.js';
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

const NEAR = 420, // assez près pour rattraper, trop loin pour surgir sous le nez
  AHEAD = 900,
  SHAKEN_T = 240;
/** Un point de chaussée à ~`NEAR` de `p`, du côté opposé à `goal`. */
function behind(p, goal) {
  const back = Math.atan2(p.y - goal.y, p.x - goal.x);
  // droit derrière d'abord, puis de plus en plus sur les côtés, et plus loin si la rue s'y prête mal
  for (const r of [NEAR, NEAR * 1.4])
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
      const q = snapToRoad(p.x + Math.cos(back + turn) * r, p.y + Math.sin(back + turn) * r, false),
        d = hyp(q.x - p.x, q.y - p.y);
      if (d > NEAR * 0.75 && d < NEAR * 1.6) return { x: q.x, y: q.y };
    }
  return snapToRoad(p.x, p.y, false);
}
/** Un point de la route de `p` à `goal`, à `AHEAD` d'ici : au-delà du premier carrefour, donc rarement en vue. */
function onRoute(p, goal) {
  const { road } = findRoute(p.x, p.y, goal.x, goal.y);
  let left = AHEAD;
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1],
      b = road[i],
      d = hyp(b.x - a.x, b.y - a.y);
    if (d >= left) return { x: a.x + ((b.x - a.x) * left) / d, y: a.y + ((b.y - a.y) * left) / d };
    left -= d;
  }
  return null;
}
/** Les deux poursuivants prennent `p` en tenaille sur la route de `goal` : un derrière, un en face. */
const pincers = (p, goal) =>
  [behind(p, goal), onRoute(p, goal) || behind(p, { x: 2 * p.x - goal.x, y: 2 * p.y - goal.y })].map((q) => ({
    x: q.x,
    y: q.y,
    a: Math.atan2(p.y - q.y, p.x - q.x),
  }));

/** Vrai quand tous les poursuivants `keys` sont restés 4 s à plus de `far` du meneur. À pied, on ne sème personne. */
function shaken(m, keys, far, dt) {
  if (!m.pl.car) return false;
  const P = m.pl.car,
    close = keys.some((k) => {
      const c = m.get(k);
      return c?.alive && hyp(c.x - P.x, c.y - P.y) < far;
    });
  m.vars.away = close ? 0 : m.vars.away + dt;
  return m.vars.away >= SHAKEN_T;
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
  pincers,
  placeOf,
  shaken,
};
