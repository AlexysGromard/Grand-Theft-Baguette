// Monter dans un véhicule et en descendre (pur) : où l'on marche, quand la portière s'ouvre, quand on s'assoit. La
// simulation, elle, change d'état tout de suite. Repère du véhicule : x vers l'avant, y vers le haut, z à droite.
import { PI, angDiff, clamp } from '../../core/utils.js';

const { abs, cos, hypot, min, sin } = Math;
const ease = (k) => k * k * (3 - 2 * k);
/** Part faite, 0 à 1, d'un geste qui dure `n` images à partir de `from`. */
const part = (t, from, n) => ease(clamp((t - from) / n, 0, 1));

const STEP = 2.8, // allure pour rejoindre la portière, en unités par image
  LONGEST = 34, // tour du véhicule : au-delà, il se dépêche
  MARGIN = 7; // place prise par un corps le long de la tôle

/** Chemin jusqu'à `to` depuis `from` ([x, z]), en contournant le véhicule (l, w) s'il est de l'autre côté. */
function pathTo(from, to, side, { l, w }) {
  const ends = l / 2 + MARGIN,
    out = w / 2 + MARGIN,
    path = [from];
  if (from[1] * side < w / 2) {
    const lap = (e) => abs(from[0] - e * ends) + abs(to[0] - e * ends),
      e = lap(1) < lap(-1) ? 1 : -1;
    if (abs(from[0]) < l / 2) path.push([e * ends, from[1]]);
    path.push([e * ends, side * out]);
  }
  path.push(to);
  let length = 0;
  for (let i = 1; i < path.length; i++)
    length += hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return { path, length };
}
/** Point du chemin à la distance d, et direction de la marche. */
function along(path, d) {
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      dx = path[i][0] - x,
      dz = path[i][1] - z,
      l = hypot(dx, dz);
    if (d <= l || i === path.length - 1) {
      const k = l ? min(1, d / l) : 1;
      return [x + dx * k, z + dz * k, Math.atan2(dz, dx)];
    }
    d -= l;
  }
}

/** Où l'on se tient pour ouvrir la portière, ou pour enfourcher : [x, z]. */
const spotOf = ({ spot, side, handle }) => spot || [handle[0] - 2.6, side * (abs(handle[2]) + 6.5)];

/**
 * Montée. from : le personnage { x, z, a } dans le repère du véhicule ; door : voir doorOf (vehicleModels.js), ou
 * { side, spot } pour un deux-roues, qu'on enfourche ; size { l, w }. owner : quelqu'un est au volant, il faut
 * d'abord l'en sortir.
 */
function boardPlan(from, door, size) {
  const { side } = door,
    spot = spotOf(door),
    { path, length } = pathTo([from.x, from.z], spot, side, size),
    walk = length < 1.5 ? 0 : clamp(length / STEP, 6, LONGEST);
  return { side, path, length, walk, a0: from.a, bike: !!door.spot };
}
const OPEN = 13, // la portière s'ouvre
  PULL = 24, // on sort le conducteur
  SIT = 20,
  SHUT = 11;
/**
 * Où en est la montée à l'image t. Renvoie x, z, a (debout), walking, door (ouverture), sit (part assise), grip (main
 * sur la poignée), pull (main qui tire le conducteur), owner (le conducteur est encore à bord : sa part assise) et
 * done.
 */
function boardAt(plan, t, thief = false) {
  const { walk, side, bike } = plan,
    [x, z, course] = along(plan.path, plan.length * (walk ? clamp(t / walk, 0, 1) : 1)),
    face = bike ? 0 : -side * (PI / 2), // devant la portière ; le long de l'engin à deux roues
    walking = t < walk,
    turned = part(t, walk - 5, 9),
    course0 = walk ? plan.a0 + angDiff(plan.a0, course) * part(t, 0, 5) : plan.a0,
    a = course0 + angDiff(course0, face) * turned,
    open = bike ? 0 : 3,
    pull = thief ? PULL : 0,
    sitAt = walk + (bike ? 3 : open + OPEN - 3) + pull,
    sit = part(t, sitAt, SIT + (bike ? 2 : 0)),
    end = sitAt + SIT + (bike ? 2 : SHUT - 4),
    // un pas en arrière pour laisser sortir le conducteur
    aside = thief ? part(t, walk + 12, 9) * (1 - part(t, sitAt - 7, 9)) : 0;
  return {
    x: x - 8 * aside,
    z,
    a,
    walking,
    sit,
    door: bike ? 0 : min(part(t, walk + open, OPEN), 1 - part(t, end - SHUT, SHUT)),
    grip: bike ? 0 : part(t, walk - 4, 6) * (1 - part(t, walk + open + OPEN - 4, 6)),
    pull: thief ? part(t, walk + (bike ? 2 : 10), 6) * (1 - part(t, sitAt - 8, 8)) : 0,
    owner: thief ? 1 - part(t, walk + (bike ? 5 : 14), 20) : 0,
    done: t >= end,
  };
}

const LEAVE = 20;
/**
 * La simulation pose celui qui descend au milieu du véhicule, à `far` de la portière (un camion est long) : il y
 * court. stay : la part du chemin qui reste, t images après être sorti.
 */
function runOff(t, far) {
  const run = far < 10 ? 0 : clamp(far / 3.2, 6, 30);
  return { stay: run ? 1 - part(t, 0, run) : 0, done: t >= run };
}
/** Descente à l'image t : door, sit (part encore assise), stay (voir runOff) et done. */
function leaveAt(t, bike = false, far = 0) {
  const wait = bike ? 0 : 6,
    { stay, done } = runOff(t - wait - LEAVE + 3, far);
  return {
    door: bike ? 0 : min(part(t, 0, 10), 1 - part(t, wait + LEAVE - 1, SHUT)),
    sit: 1 - part(t, wait, LEAVE),
    stay,
    done: done && t >= wait + LEAVE + (bike ? 0 : SHUT),
  };
}
/** Point (x, z) d'une portière battante ouverte à `open` (0 à 1), par exemple sa poignée. */
function onDoor({ hinge, side, kind }, [x, y, z], open) {
  if (kind !== 'swing') return [x, y, z];
  const a = -side * ((65 * PI) / 180) * open,
    dx = x - hinge[0],
    dz = z - hinge[2];
  return [hinge[0] + dx * cos(a) - dz * sin(a), y, hinge[2] + dx * sin(a) + dz * cos(a)];
}

export { boardAt, boardPlan, leaveAt, onDoor, runOff, spotOf };
