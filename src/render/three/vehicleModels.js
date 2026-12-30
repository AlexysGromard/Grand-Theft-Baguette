// Construit n'importe quel véhicule de MODELS à un niveau de détail donné. Module pur : il tourne aussi bien dans la
// page que dans vehicleWorker.js.
import { CAR_LOOKS, SHAPES } from '../../entities/carLooks.js';
import { buildBike } from './bikes3d.js';
import { buildCar } from './carBody.js';
import { STYLES, kit } from './carStyles.js';
import { buildHeavy } from './trucks3d.js';
import { VANS } from './vanStyles.js';

const OWN_WING = ['cliors', 'meganers', 'ferrari', 'lambo'];
/** Maillages d'un modèle et sa portière, { solid, glass, door } ; lod : 0 de près, 1 à quelques rues, 2 au loin. */
function buildModel(model, m, lod) {
  if (m.scooter) return buildBike(m, lod);
  if (VANS[model]) return buildCar({ ...VANS[model](m), L: m.l, W: m.w, m }, lod);
  if (m.body) return buildHeavy(m, lod);
  const look = CAR_LOOKS[model] || CAR_LOOKS.clio,
    style = STYLES[model] || STYLES.clio,
    spec = { ...SHAPES[look.shape || 'hatch'], ...look, ...style, L: m.l, W: m.w * (style.bodyW || 1), m };
  if (m.spoiler && !OWN_WING.includes(model))
    spec.dress = (C) => {
      style.dress?.(C);
      kit(C);
    };
  return buildCar(spec, lod);
}

const doors = new Map(),
  NO_DOOR = { hinge: [0, 0, 0], handle: [0, 0, 0], seat: [0, 0, 0], sill: 0, side: -1, kind: 'none' };
/**
 * Où monter dans un véhicule, dans son repère (x vers l'avant, y vers le haut, z vers la droite) : charnière,
 * poignée (portière fermée), bassin du conducteur assis, hauteur du seuil, côté (-1 à gauche, 1 à droite) et façon
 * dont la portière s'ouvre : 'swing' battante, 'up' en élytre, 'fold' à deux vantaux, 'none' sans portière.
 */
function doorOf(model, m) {
  if (!doors.has(model)) doors.set(model, buildModel(model, m, 2).door || NO_DOOR);
  return doors.get(model);
}

/** Les mêmes, en tableaux à envoyer à la carte graphique : [carrosserie, vitres]. */
const buildParts = (...args) => {
  const { solid, glass } = buildModel(...args);
  return [solid.arrays(), glass.arrays()];
};

export { buildModel, buildParts, doorOf };
