// Réseau de rues : quels tronçons de la grille existent (pur, testable).
import { periphEdgeOpen } from './periph.js';
import { edgeOpen } from './seine.js';

/** Le tronçon entre les carrefours voisins (i, j) et (ni, nj) est-il praticable ? */
const roadOpen = (i, j, ni, nj) => edgeOpen(i, j, ni, nj) && periphEdgeOpen(i, j, ni, nj);

export { roadOpen };
