// Montées et descentes de véhicules : la simulation change d'état d'un coup, ici on montre le geste, tiré du seul
// changement d'état. Vaut donc aussi pour les autres joueurs en ligne. Calculs dans boarding.js.
import { S, player } from '../../core/state.js';
import { hyp } from '../../core/utils.js';
import { remotes } from '../../net/client.js';
import { groundY } from '../../world/quais.js';
import { seatOf } from './bikes3d.js';
import { boardAt, boardPlan, leaveAt, onDoor, runOff, spotOf } from './boarding.js';
import { entryDoor } from './cars3d.js';
import { drawBoarding, elapsed, plook, plookKey } from './people3d.js';

const NEAR = 60, // plus loin du véhicule d'une image à l'autre, c'est une téléportation
  FRESH = 12, // images : en ligne, le conducteur éjecté peut arriver un peu avant son voleur
  ROLLING = 0.35; // la voiture part : le geste s'abrège
const going = new Map(), // personnage -> geste en cours
  touched = new Set(); // véhicules dont la portière ou le conducteur ont changé

/** Par où monter dans ce véhicule, ou null s'il n'a pas de portière à hauteur d'homme. */
function entryOf(c, z) {
  if (c.m.scooter) {
    const side = z < 0 ? -1 : 1,
      seat = seatOf(c.m);
    return { side, spot: [seat.seat[0], side * (c.m.w / 2 + 4.5)], seat };
  }
  const door = entryDoor(c);
  if (door.kind === 'none' || door.sill > 20) return null; // un char se rejoint par la tourelle
  const [x, y, z0] = door.seat;
  return {
    ...door,
    // un peu plus bas et plus couché que le conducteur dessiné avec la voiture : le béret tient sous le toit
    seat: {
      seat: [x - 0.5, y - 2.8],
      bars: [x + 6.2, y + 3.4, 1.7],
      pegs: [x + 8.6, door.sill, 1.7],
      lean: -0.3,
      z: z0,
    },
  };
}
const inside = (c, o) => {
  const [dx, dy, cs, sn] = [o.x - c.x, o.y - c.y, Math.cos(c.a), Math.sin(c.a)];
  return { x: dx * cs + dy * sn, z: dy * cs - dx * sn, a: o.a - c.a };
};
/** La voiture affichée là où un autre joueur vient de quitter la sienne. */
const standIn = (c) =>
  S.cars.includes(c) ? c : S.cars.find((o) => o.model === c.model && hyp(o.x - c.x, o.y - c.y) < 40) || c;

/** Écart entre la portière et l'endroit où la simulation pose celui qui descend. */
function setDown(g, at) {
  const [x, z] = spotOf(g.entry);
  g.off = [x - at.x, z - at.z];
  g.far = Math.hypot(...g.off);
}
/** Arrête le geste de h ; celui qu'il sortait de force peut finir le sien. */
function drop(h) {
  const g = going.get(h);
  if (g) g.done = true;
  going.delete(h);
}
function start(h, was, car) {
  const old = going.get(h),
    cut = old && !old.done && (old.sit || 0) < 0.5 === !car;
  drop(h);
  if (cut) return; // il se ravise en chemin
  const c = car || was.car,
    from = inside(c, car ? was : h.view || h),
    entry = c.wreck ? null : entryOf(c, from.z);
  if (!entry) return;
  const g = { c, entry, t: 0, sit: car ? 0 : 1, manned: c.__manned };
  if (car) g.plan = boardPlan(from, entry, c.m);
  else setDown(g, from);
  going.set(h, g);
  // un joueur en sort un autre de force : la descente de l'un suit la montée de l'autre
  for (const o of going.values())
    if (o !== g && !o.plan !== !g.plan && o.t < 4 && hyp(o.c.x - c.x, o.c.y - c.y) < 20) {
      const [thief, victim] = g.plan ? [g, o] : [o, g];
      thief.thief = true;
      victim.by = thief;
    }
}
/** Retient où en est un personnage, et lance le geste s'il vient de monter ou de descendre. */
function track(h, o, car, gone) {
  const was = h.__was,
    P = car || o;
  h.__was = { car, x: P.x, y: P.y, a: P.a };
  if (gone) return drop(h);
  if (was && !was.car !== !car) {
    if (hyp(P.x - was.x, P.y - was.y) < NEAR + (car || was.car).m.l / 2) start(h, was, car);
    else drop(h);
  }
}
/** Le conducteur qu'on sort de sa voiture : un passant tout juste apparu au pied de la portière. */
function findOwner(g) {
  const p = S.peds.find(
    (p) => p.__seen < FRESH && !going.has(p) && hyp(p.x - g.c.x, p.y - g.c.y) < g.c.m.w / 2 + 30,
  );
  if (!p) return;
  g.thief = true;
  const out = { c: g.c, entry: g.entry, t: 0, sit: 1, by: g };
  setDown(out, inside(g.c, p));
  going.set(p, out);
}

/** À chaque image, avant de dessiner les véhicules. */
function updPassages() {
  for (const c of touched) c.doorShown = c.cabin = undefined;
  touched.clear();
  track(player, player, player.car, !!S.over);
  for (const r of remotes.values()) if (r.view) track(r, r.view, r.car, r.view.dead);
  const dt = elapsed();
  for (const p of S.peds) p.__seen = (p.__seen ?? -dt) + dt;
  for (const [h, g] of going) {
    const { plan } = g;
    if (plan) {
      if (h.car) g.c = h.car;
      if (g.manned && !g.thief && g.t < plan.walk + 8) findOwner(g);
      g.t += dt * (hyp(g.c.vx, g.c.vy) > ROLLING ? 5 : 1);
      Object.assign(g, boardAt(plan, g.t, g.thief));
    } else if (g.by) {
      g.sit = g.by.done ? Math.max(0, g.sit - dt / 10) : (g.by.owner ?? g.sit);
      if (g.sit <= 0) g.t += dt;
      Object.assign(g, runOff(g.t, g.far));
      g.done &&= g.sit <= 0;
      g.door = 0;
    } else {
      g.c = standIn(g.c);
      g.t += dt;
      Object.assign(g, leaveAt(g.t, !!g.entry.spot, g.far));
    }
    const { c } = g;
    if (g.done || c.wreck || h.state === 'dead' || h.state === 'knock') {
      g.done = true;
      going.delete(h);
      continue;
    }
    touched.add(c);
    c.doorShown = Math.max(c.doorShown || 0, g.door);
    if (plan) c.cabin = g.owner === 1 || (g.manned && g.t < plan.walk + 8) ? 'owner' : 'empty';
  }
}

/** Dessine h s'il est entre la rue et son siège. Faux s'il n'a pas de geste en cours. */
function drawPassage(h) {
  const g = going.get(h);
  if (!g) return false;
  const { c, entry, plan, sit } = g,
    frame = { x: c.x, y: c.y, a: c.a, alt: groundY(c.x, c.y, c.low) };
  if (g.by && sit === 1) return true; // encore au volant
  if (!plan && sit <= 0 && !g.stay) return false; // sorti : la portière se referme derrière lui
  let o = h.view || h,
    hold = null;
  const cs = Math.cos(c.a),
    sn = Math.sin(c.a),
    street = (x, z) => [x * cs - z * sn, x * sn + z * cs];
  if (g.stay) {
    const [x, y] = street(...g.off),
      run = g.stay < 1;
    o = { ...o, x: o.x + x * g.stay, y: o.y + y * g.stay, a: run ? Math.atan2(-y, -x) : o.a, moving: run };
  }
  if (plan) {
    const [x, y] = street(g.x, g.z);
    o = {
      x: c.x + x,
      y: c.y + y,
      a: c.a + g.a,
      moving: g.walking,
      low: c.low,
      z: 0,
    };
    if (g.grip > 0 || g.pull > 0) {
      const near = entry.side < 0 ? 'l' : 'r';
      hold = { lean: Math.max(g.pull, g.grip * 0.5) };
      if (g.grip > 0) hold[near] = [onDoor(entry, entry.handle, g.door), g.grip];
      if (g.pull > 0)
        hold[near === 'l' ? 'r' : 'l'] = [[entry.seat.seat[0], 14, entry.side * (c.m.w / 2 - 2)], g.pull];
    }
  }
  const own = h === player,
    view = !own && h.view,
    [look, key] = own
      ? [plook(), plookKey()]
      : view
        ? [view.vest ? { ...h.look, vest: true } : h.look, view.vest ? 'vest' : 'plain']
        : [h.look || h];
  drawBoarding(h, look, key, o, frame, entry.seat, sit, hold, entry.spot ? entry.side : 0);
  return true;
}

export { drawPassage, updPassages };
