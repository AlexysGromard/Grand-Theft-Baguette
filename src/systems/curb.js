// Place libre au bord du trottoir devant une boutique, pour y garer un véhicule livré ou prêté sans le poser
// sur un autre (pur : partagé par le solo et le serveur).
import { S } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { MODELS } from '../entities/vehicles.js';
import { curbSpot } from '../world/places.js';

// décalages le long du trottoir, du plus près de la porte au plus loin, sans aller jusqu'au carrefour
const ALONG = [0, 65, -65, 130, -130];

/** Place libre pour `model` devant la boutique `sh` : { x, y, a }, ou null si le trottoir est plein. */
function freeCurb(sh, model) {
  const m = MODELS[model];
  for (const d of ALONG) {
    const q = curbSpot(sh, d);
    if (!S.cars.some((c) => !c.remove && hyp(c.x - q.x, c.y - q.y) < (c.m.l + m.l) / 2 + 6)) return q;
  }
  return null;
}

export { freeCurb };
