// Ce que partagent les missions du commandant Pastis (pur).
import { angDiff } from '../../core/utils.js';
import { POLICE_DOOR } from '../../world/places.js';

/** Devant le commissariat central, à quelques pas de la porte. */
const PASTIS_AT = { x: POLICE_DOOR.x + 110, y: POLICE_DOOR.y + 6 };

/** Position d'un joueur : sa voiture s'il conduit. */
const posOf = (pl) => pl.car || pl;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Distance du plus proche équipier à `p`. */
const teamDist = (m, p) => Math.min(...m.team.map((pl) => dist(posOf(pl), p)));

const GUNS = ['pistol', 'shotgun', 'frf2', 'famas', 'aa52', 'lrac'];

/**
 * Le joueur à pied braque-t-il son arme à feu sur `t` (clic droit ou LT maintenu, visée dans sa direction, à moins
 * de `range`) ? Regarder vers lui ne suffit pas : en vue du dessus, le personnage suit la souris en permanence.
 */
function aimsAt(pl, t, range = 220) {
  const braced = pl.cmd.aimHeld && pl.cmd.look && !pl.held; // un croissant ne menace personne
  if (pl.car || pl.over || !braced || !GUNS.includes(pl.weapon) || dist(pl, t) > range) return false;
  const look = { x: pl.cmd.lookX, y: pl.cmd.lookY },
    to = Math.atan2(t.y - pl.y, t.x - pl.x),
    aim = Math.atan2(look.y - pl.y, look.x - pl.x);
  // à bout portant, un petit écart du viseur fait un grand angle : le point visé compte aussi
  return dist(look, t) < 30 || Math.abs(angDiff(to, aim)) < 0.35;
}

/**
 * Une phrase chacun son tour, toutes les `every` images, dite à l'équipe et, en bulle, par l'acteur `actor`. Les
 * compteurs vivent dans m.vars.
 */
function chatter(m, dt, who, lines, every = 12 * 60, actor = null) {
  m.vars.chatT = (m.vars.chatT ?? every / 2) - dt;
  if (m.vars.chatT > 0) return;
  m.vars.chatT = every;
  m.vars.chatN = (m.vars.chatN || 0) + 1;
  const line = lines[m.vars.chatN % lines.length];
  m.say(who, line);
  if (actor) m.order(actor, { say: line });
}

export { PASTIS_AT, aimsAt, chatter, dist, posOf, teamDist };
