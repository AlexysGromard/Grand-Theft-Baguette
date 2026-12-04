import { describe, expect, it } from 'vitest';
import { findRoute, nextTurn, snapToRoad } from '../src/world/gps.js';
import { insideSolid } from '../src/world/city.js';
import { NB, RC, SEG, RING } from '../src/world/layout.js';
import { SHOPS } from '../src/world/places.js';

const PC = (k) => RC(k + RING); // carrefours de Paris (la grille commence par la banlieue et le périph)

const pathLen = (pts) => pts.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - pts[k].x, p.y - pts[k].y), 0);

describe('snapToRoad', () => {
  it("ramène un point du trottoir sur l'axe de la rue la plus proche", () => {
    const p = snapToRoad(PC(1) + 300, PC(2) + 50);
    expect(p).toMatchObject({ x: PC(1) + 300, y: PC(2) });
  });

  it('un carrefour reste sur place', () => {
    expect(snapToRoad(PC(3), PC(4))).toMatchObject({ x: PC(3), y: PC(4) });
  });

  it('un point hors de la ville est ramené dans la grille', () => {
    const p = snapToRoad(-500, -500);
    expect(p.x).toBe(RC(0));
    expect(p.y).toBe(RC(0));
  });
});

describe('findRoute', () => {
  it('va tout droit sur un même tronçon', () => {
    const r = findRoute(PC(1) + 100, PC(2), PC(1) + 500, PC(2));
    expect(r.road).toEqual([
      { x: PC(1) + 100, y: PC(2) },
      { x: PC(1) + 500, y: PC(2) },
    ]);
    expect(r.len).toBeCloseTo(400);
  });

  it('prend le plus court chemin en « Manhattan » entre deux carrefours', () => {
    const r = findRoute(PC(0), PC(0), PC(3), PC(2));
    expect(r.len).toBeCloseTo(5 * SEG);
    expect(pathLen(r.road)).toBeCloseTo(r.len);
  });

  it("traverse toute la ville, d'un coin à l'autre", () => {
    const r = findRoute(RC(0), RC(0), RC(NB), RC(NB));
    expect(r.len).toBeGreaterThanOrEqual(2 * NB * SEG);
    expect(r.road.at(-1)).toMatchObject({ x: RC(NB), y: RC(NB) });
  });

  it('reste toujours sur la chaussée (jamais dans un immeuble)', () => {
    for (const s of SHOPS) {
      const r = findRoute(PC(0) + 10, PC(5) - 200, s.dx, s.dy);
      for (let k = 1; k < r.road.length; k++) {
        const a = r.road[k - 1],
          b = r.road[k];
        for (let t = 0; t <= 1; t += 0.05)
          expect(insideSolid(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)).toBe(false);
      }
    }
  });

  it('chaque segment est horizontal ou vertical', () => {
    const r = findRoute(PC(4) + 200, PC(1) + 30, PC(1), PC(4) + 400);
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
      { x: PC(1), y: PC(1) },
      { x: PC(3), y: PC(1) },
      { x: PC(3), y: PC(3) },
    ];
    const t = nextTurn(road, PC(1), PC(1));
    expect(t.dir).toBe('droite');
    expect(t.dist).toBeCloseTo(2 * SEG);
  });

  it('annonce un virage à gauche (est → nord)', () => {
    const road = [
      { x: PC(1), y: PC(3) },
      { x: PC(2), y: PC(3) },
      { x: PC(2), y: PC(1) },
    ];
    expect(nextTurn(road, PC(1), PC(3)).dir).toBe('gauche');
  });

  it("annonce l'arrivée avec la distance restante", () => {
    const road = [
      { x: PC(1), y: PC(2) },
      { x: PC(1) + 300, y: PC(2) },
    ];
    const t = nextTurn(road, PC(1) - 50, PC(2));
    expect(t.dir).toBe('arrivée');
    expect(t.dist).toBeCloseTo(350);
  });
});
