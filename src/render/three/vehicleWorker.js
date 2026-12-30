// Construit les véhicules hors du fil principal, à l'avance : aucun à-coup quand un modèle apparaît dans la rue.
import { buildParts, doorOf } from './vehicleModels.js';

self.onmessage = ({ data: { key, model, m, lod } }) => {
  const parts = buildParts(model, m, lod);
  self.postMessage(
    { key, parts, model, door: lod === 2 ? doorOf(model, m) : null },
    parts.flatMap((p) => Object.values(p).map((a) => a.buffer)),
  );
};
