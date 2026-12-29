// Construit les véhicules hors du fil principal, à l'avance : aucun à-coup quand un modèle apparaît dans la rue.
import { buildParts } from './vehicleModels.js';

self.onmessage = ({ data: { key, model, m, lod } }) => {
  const parts = buildParts(model, m, lod);
  self.postMessage(
    { key, parts },
    parts.flatMap((p) => Object.values(p).map((a) => a.buffer)),
  );
};
