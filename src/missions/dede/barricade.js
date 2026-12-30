// Barrer le pont avec des véhicules (pur) : part de la largeur occupée par les véhicules arrêtés dans la zone.
// Les piétons sont repoussés par les voitures arrêtées (entities/vehicles.js), les fourgons butent dessus.
import { hyp } from '../../core/utils.js';

/** 0 à 1 : part de la largeur [x0, x1] couverte par les véhicules arrêtés entre y0 et y1. */
export function coverage(cars, { x0, x1, y0, y1 }) {
  const spans = cars
    .filter((c) => !c.wreck && !c.ai && !c.low && hyp(c.vx, c.vy) < 0.5 && c.y > y0 && c.y < y1)
    .map((c) => {
      // encombrement en x d'un véhicule tourné : sa longueur en travers, sa largeur en long
      const half = (Math.abs(Math.cos(c.a)) * c.m.l + Math.abs(Math.sin(c.a)) * c.m.w) / 2;
      return [Math.max(x0, c.x - half), Math.min(x1, c.x + half)];
    })
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  let total = 0,
    end = x0;
  for (const [a, b] of spans) {
    if (b <= end) continue;
    total += b - Math.max(a, end);
    end = b;
  }
  return total / (x1 - x0);
}
