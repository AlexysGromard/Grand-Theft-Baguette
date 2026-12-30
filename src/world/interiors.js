// Lieux hors de la carte : l'intérieur de Notre-Dame, le Louvre et les appartements (pur, testable).
import { homeSolids, inHome } from './homes.js';
import * as LV from './louvre.js';
import * as ND from './notredame.js';

/** Monuments qui se visitent : emprise et obstacles en coordonnées du monde, nom de l'endroit. */
const VENUES = {
  notredame: { id: 'notredame', bounds: ND.BOUNDS, solids: ND.SOLIDS, nameAt: () => 'Notre-Dame de Paris' },
  louvre: {
    id: 'louvre',
    bounds: LV.BOUNDS,
    solids: LV.SOLIDS,
    nameAt: (x, y) => LV.ROOMS[LV.roomAt(x, y)]?.name || 'Musée du Louvre',
  },
};
/** Monument où se trouve (x, y), ou null. */
function venueAt(x, y) {
  if (ND.inCathedral(x, y)) return VENUES.notredame;
  return LV.inLouvre(x, y) ? VENUES.louvre : null;
}

/** Vrai si (x, y) est dans un intérieur hors de la carte (où les bords de la ville ne s'appliquent pas). */
const offMap = (x, y) => venueAt(x, y) !== null || inHome(x, y);

/** Obstacles d'un intérieur hors de la carte, ou null si (x, y) n'est dans aucun. */
function interiorSolids(x, y) {
  const v = venueAt(x, y);
  if (v) return v.solids;
  return inHome(x, y) ? homeSolids(x, y) : null;
}

export { interiorSolids, offMap, venueAt };
