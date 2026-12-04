import { describe, expect, it } from 'vitest';
import { BOLLARD_STEP, PARVIS_WALK, blocks, insideSolid } from '../src/world/city.js';
import { findRoute } from '../src/world/gps.js';
import { RC } from '../src/world/layout.js';
import { STREET_PROPS } from '../src/world/props.js';
import { PEDESTRIAN, PEDESTRIAN_WALKS, pedestrianAt, pedestrianRect, roadOpen } from '../src/world/roads.js';

const walkFree = (w) => {
  const { x0, y0, x1, y1 } = w.pr;
  for (let t = 0; t <= 1; t += 0.05)
    for (const [x, y] of [
      [x0 + (x1 - x0) * t, y0],
      [x0 + (x1 - x0) * t, y1],
      [x0, y0 + (y1 - y0) * t],
      [x1, y0 + (y1 - y0) * t],
    ])
      expect(insideSolid(x, y), w.name).toBe(false);
};

describe('rues piétonnes', () => {
  it('fermées aux voitures, ouvertes à pied', () => {
    for (const e of PEDESTRIAN) {
      expect(roadOpen(...e.a, ...e.b)).toBe(false);
      expect(roadOpen(...e.a, ...e.b, true)).toBe(true);
    }
  });

  it('le GPS en voiture les évite, le GPS à pied les emprunte', () => {
    for (const e of PEDESTRIAN) {
      const [a, b] = [e.a, e.b].map(([i, j]) => ({ x: RC(i), y: RC(j) }));
      const car = findRoute(a.x, a.y, b.x, b.y),
        foot = findRoute(a.x, a.y, b.x, b.y, true);
      expect(foot.len).toBeLessThan(car.len);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const passes = (r) =>
        r.road.some(
          (p, k) =>
            k > 0 && Math.hypot((p.x + r.road[k - 1].x) / 2 - mid.x, (p.y + r.road[k - 1].y) / 2 - mid.y) < 1,
        );
      expect(passes(car), e.name).toBe(false);
      expect(passes(foot), e.name).toBe(true);
    }
  });

  it('les potelets laissent passer un passant ou un scooter, pas une voiture', () => {
    const gap = BOLLARD_STEP - 5; // entre deux potelets de 5
    expect(gap).toBeGreaterThan(2 * 6); // un passant (rayon 6)
    expect(gap).toBeGreaterThan(7 * 1.4); // un scooter
    expect(gap).toBeLessThan(18 * 1.4); // la plus petite voiture
    for (const e of PEDESTRIAN) {
      const r = pedestrianRect(e),
        vertical = e.a[0] === e.b[0],
        y = vertical ? r.y0 + 12 : (r.y0 + r.y1) / 2,
        x = vertical ? (r.x0 + r.x1) / 2 : r.x0 + 12;
      expect(insideSolid(x, y), e.name).toBe(true); // un potelet au milieu de l'entrée
    }
  });

  it('on y flâne entre les terrasses, sans se cogner', () => {
    for (const w of PEDESTRIAN_WALKS) walkFree(w);
    expect(STREET_PROPS.length).toBeGreaterThan(10);
    for (const p of STREET_PROPS) expect(pedestrianAt(p.x, p.y)).toBeTruthy();
  });
});

describe('Notre-Dame', () => {
  const nd = blocks.flat().find((b) => b.type === 'notredame');

  it('se dresse au bord de la Seine, derrière son parvis', () => {
    expect(nd).toBeTruthy();
    expect(insideSolid(nd.nd.fx + 150, nd.nd.cz)).toBe(true); // la nef
    for (const t of nd.nd.towers) expect(insideSolid((t[0] + t[2]) / 2, (t[1] + t[3]) / 2)).toBe(true);
    expect(insideSolid((nd.in.x0 + nd.nd.fx) / 2, nd.nd.cz)).toBe(false); // le parvis est libre
  });

  it('les touristes font le tour du parvis sans traverser la cathédrale', () => {
    walkFree(PARVIS_WALK);
  });
});
