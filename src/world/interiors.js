// Lieux hors de la carte : l'intérieur de Notre-Dame et les appartements (pur, testable).
import { homeSolids, inHome } from './homes.js';
import { SOLIDS as ND_SOLIDS, inCathedral } from './notredame.js';

/** Vrai si (x, y) est dans un intérieur hors de la carte (où les bords de la ville ne s'appliquent pas). */
const offMap = (x, y) => inCathedral(x, y) || inHome(x, y);

/** Obstacles d'un intérieur hors de la carte, ou null si (x, y) n'est dans aucun. */
function interiorSolids(x, y) {
  if (inCathedral(x, y)) return ND_SOLIDS;
  return inHome(x, y) ? homeSolids(x, y) : null;
}

export { interiorSolids, offMap };
