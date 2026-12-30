// Ce que partagent les missions du commandant Pastis (pur).
import { POLICE_DOOR } from '../../world/places.js';

/** Devant le commissariat central, à quelques pas de la porte. */
const PASTIS_AT = { x: POLICE_DOOR.x + 110, y: POLICE_DOOR.y + 6 };

/** Position d'un joueur : sa voiture s'il conduit. */
const posOf = (pl) => pl.car || pl;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Distance du plus proche équipier à `p`. */
const teamDist = (m, p) => Math.min(...m.team.map((pl) => dist(posOf(pl), p)));

const GUNS = ['pistol', 'shotgun', 'frf2', 'famas', 'aa52', 'lrac'];
/** Première arme à feu chargée du joueur, celle en main en priorité, ou null. */
const gunOf = (pl) =>
  [pl.weapon, ...GUNS].find((w) => GUNS.includes(w) && pl.owned[w] && pl.ammo[w] > 0) || null;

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

export { PASTIS_AT, chatter, dist, gunOf, posOf, teamDist };
