import { describe, expect, it } from 'vitest';
import { findRoute, nextTurn, snapToRoad } from '../src/world/gps.js';
import { insideSolid } from '../src/world/city.js';
import { NB, RC, SEG } from '../src/world/layout.js';
import { SHOPS } from '../src/world/places.js';

const pathLen = (pts) => pts.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - pts[k].x, p.y - pts[k].y), 0);

describe('snapToRoad', () => {
  it("ramène un point du trottoir sur l'axe de la rue la plus proche", () => {
    const p = snapToRoad(RC(1) + 300, RC(2) + 50);
    expect(p).toMatchObject({ x: RC(1) + 300, y: RC(2) });
  });

  it('un carrefour reste sur place', () => {
    expect(snapToRoad(RC(3), RC(4))).toMatchObject({ x: RC(3), y: RC(4) });
  });

  it('un point hors de la ville est ramené dans la grille', () => {
    const p = snapToRoad(-500, -500);
    expect(p.x).toBe(RC(0));
    expect(p.y).toBe(RC(0));
  });
});

describe('findRoute', () => {
  it('va tout droit sur un même tronçon', () => {
    const r = findRoute(RC(1) + 100, RC(2), RC(1) + 500, RC(2));
    expect(r.road).toEqual([
      { x: RC(1) + 100, y: RC(2) },
      { x: RC(1) + 500, y: RC(2) },
    ]);
    expect(r.len).toBeCloseTo(400);
  });

  it('prend le plus court chemin en « Manhattan » entre deux carrefours', () => {
    const r = findRoute(RC(0), RC(0), RC(3), RC(2));
    expect(r.len).toBeCloseTo(5 * SEG);
    expect(pathLen(r.road)).toBeCloseTo(r.len);
  });

  it("traverse toute la ville, d'un coin à l'autre", () => {
    const r = findRoute(RC(0), RC(0), RC(NB), RC(NB));
    expect(r.len).toBeCloseTo(2 * NB * SEG);
    expect(r.road.at(-1)).toMatchObject({ x: RC(NB), y: RC(NB) });
  });

  it('reste toujours sur la chaussée (jamais dans un immeuble)', () => {
    for (const s of SHOPS) {
      const r = findRoute(RC(0) + 10, RC(5) - 200, s.dx, s.dy);
      for (let k = 1; k < r.road.length; k++) {
        const a = r.road[k - 1],
          b = r.road[k];
        for (let t = 0; t <= 1; t += 0.05)
          expect(insideSolid(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)).toBe(false);
      }
    }
  });

  it('chaque segment est horizontal ou vertical', () => {
    const r = findRoute(RC(4) + 200, RC(1) + 30, RC(1), RC(4) + 400);
    for (let k = 1; k < r.road.length; k++) {
      const a = r.road[k - 1],
        b = r.road[k];
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });
});

describe('nextTurn', () => {
  it('annonce un virage à droite (y vers le bas : est → sud)', () => {
    // vers l'est sur la rue j=1, puis vers le sud sur la rue i=3
    const road = [
      { x: RC(1), y: RC(1) },
      { x: RC(3), y: RC(1) },
      { x: RC(3), y: RC(3) },
    ];
    const t = nextTurn(road, RC(1), RC(1));
    expect(t.dir).toBe('droite');
    expect(t.dist).toBeCloseTo(2 * SEG);
  });

  it('annonce un virage à gauche (est → nord)', () => {
    const road = [
      { x: RC(1), y: RC(3) },
      { x: RC(2), y: RC(3) },
      { x: RC(2), y: RC(1) },
    ];
    expect(nextTurn(road, RC(1), RC(3)).dir).toBe('gauche');
  });

  it("annonce l'arrivée avec la distance restante", () => {
    const road = [
      { x: RC(1), y: RC(2) },
      { x: RC(1) + 300, y: RC(2) },
    ];
    const t = nextTurn(road, RC(1) - 50, RC(2));
    expect(t.dir).toBe('arrivée');
    expect(t.dist).toBeCloseTo(350);
  });
});
