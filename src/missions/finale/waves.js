// Deuxième vague de la finale : les vigiles de Vasselin en fourgons, puis les CRS. Les fourgons roulent jusqu'à
// l'équipe ; leur équipage descend quand ils s'arrêtent près d'elle (systems/actorCars.js, option crew).
import { hyp } from '../../core/utils.js';
import { findRoute } from '../../world/gps.js';
import { crossings } from './stage.js';

const SEC = 60,
  SHORT = 120; // les fourgons s'arrêtent avant `at`, où attend Rocco

/** Le point de la route de `q` à `at` situé à SHORT de l'arrivée. */
function stopBefore(at, q) {
  const road = findRoute(at.x, at.y, q.x, q.y).road;
  let left = SHORT;
  for (let i = 1; i < road.length; i++) {
    const [a, b] = [road[i - 1], road[i]],
      d = hyp(b.x - a.x, b.y - a.y);
    if (d >= left) return { x: a.x + ((b.x - a.x) * left) / d, y: a.y + ((b.y - a.y) * left) / d };
    left -= d;
  }
  return { x: q.x, y: q.y };
}

/**
 * Les fourgons `list` ([{ key, model, color, crew }]) partent de deux carrefours à ~1,4 km de `at`, de deux côtés
 * différents, et foncent jusqu'à côté de `at`.
 */
function sendVans(m, at, list) {
  const from = crossings(at, 1000, 1900, 1400),
    first = from[0],
    other =
      from.find((q) => {
        const a = Math.atan2(first.y - at.y, first.x - at.x),
          b = Math.atan2(q.y - at.y, q.x - at.x);
        return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > Math.PI / 2;
      }) || from[1];
  const vans = [];
  list.forEach(({ key, model, color, crew }, i) => {
    const q = (i % 2 ? other : first) || at;
    m.car(key, {
      model,
      color,
      at: { x: q.x, y: q.y },
      angle: Math.atan2(at.y - q.y, at.x - q.x),
      route: [stopBefore(at, q)],
      speed: 65,
      hp: 180,
      crew,
      marker: 'foe',
    });
    vans.push({ key, n: crew.length, t: 0, seen: false });
  });
  return vans;
}

const deployed = (m, v) => !!m.get(`${v.key}.0`) || !m.get(v.key)?.alive;
/** Clés de l'équipage d'un fourgon. */
const crewKeys = (v) => Array.from({ length: v.n }, (_, i) => `${v.key}.${i}`);

/**
 * Un pas des fourgons : arrivés sans trouver personne, ils repartent vers le meneur. Renvoie les fourgons dont
 * l'équipage vient de descendre (pour la farine de Josiane, la réplique...).
 */
function tickVans(m, vans, dt) {
  const fresh = [];
  for (const v of vans) {
    v.t += dt;
    if (!v.seen && deployed(m, v)) {
      v.seen = true;
      fresh.push(v);
      continue;
    }
    if (v.seen || v.t % (3 * SEC) >= dt) continue;
    const a = m.get(v.key),
      P = m.pl.car || m.pl;
    if (a?.arrived && !m.near(a, 260)) m.order(v.key, { route: [{ x: P.x, y: P.y }], mode: 'route' });
  }
  return fresh;
}

/** Équipiers encore debout dans les fourgons `vans` (ceux qui ne sont pas descendus comptent). */
function vansLeft(m, vans) {
  let n = 0;
  for (const v of vans) n += deployed(m, v) ? m.alive(`${v.key}.`) : v.n;
  return n;
}

/** Le fourgon le plus proche de P encore en route, ou null. */
function incoming(m, vans, P, min, max) {
  for (const v of vans) {
    const a = m.get(v.key);
    if (!a?.alive || deployed(m, v)) continue;
    const d = hyp(a.x - P.x, a.y - P.y);
    if (d > min && d < max) return v;
  }
  return null;
}

/** Retire les fourgons `keys` et tout leur équipage, debout ou à terre (crew : 6 au plus). */
function clearVans(m, keys) {
  for (const key of keys) {
    m.remove(key);
    for (let i = 0; i < 6; i++) m.remove(`${key}.${i}`);
  }
}

export { clearVans, crewKeys, incoming, sendVans, tickVans, vansLeft };
