// Barrer le pont avec des véhicules (pur) : part de la largeur occupée par les véhicules arrêtés dans la zone.
// Les piétons sont repoussés par les voitures arrêtées (entities/vehicles.js) : les gorilles doivent les casser.
import { hyp } from '../../core/utils.js';

/** Les véhicules arrêtés entre y0 et y1 qui font barrage, les plus au nord d'abord. */
export function blockers(cars, { x0, x1, y0, y1 }) {
  return cars
    .filter((c) => !c.wreck && !c.ai && !c.low && hyp(c.vx, c.vy) < 0.5)
    .filter((c) => c.y > y0 && c.y < y1 && c.x > x0 && c.x < x1)
    .sort((a, b) => a.y - b.y);
}

/** Encombrement d'un véhicule tourné : { x, y }, en travers et en long du pont. */
export const extent = (c) => ({
  x: Math.abs(Math.cos(c.a)) * c.m.l + Math.abs(Math.sin(c.a)) * c.m.w,
  y: Math.abs(Math.sin(c.a)) * c.m.l + Math.abs(Math.cos(c.a)) * c.m.w,
});

/** 0 à 1 : part de la largeur [x0, x1] couverte par les véhicules du barrage. */
export function coverage(cars, zone) {
  const { x0, x1 } = zone,
    spans = blockers(cars, zone)
      .map((c) => {
        const half = extent(c).x / 2;
        return [Math.max(x0, c.x - half), Math.min(x1, c.x + half)];
      })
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
