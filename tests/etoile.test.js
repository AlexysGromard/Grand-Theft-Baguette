import { describe, expect, it } from 'vitest';
import { blocks, insideSolid } from '../src/world/city.js';
import { findRoute } from '../src/world/gps.js';
import { DX, DY, HALF_ROAD, LANE, RC } from '../src/world/layout.js';
import {
  ARC_PIERS,
  AVENUE,
  AV_HALF,
  ETOILE,
  ETOILE_C as C,
  RING_R,
  RO,
  circleEntry,
  exitPoint,
  landmarkAt,
  ringPos,
} from '../src/world/etoile.js';

const DIRS = [0, 1, 2, 3]; // est, sud, ouest, nord

describe("place de l'Étoile", () => {
  it('aucun pâté n’empiète sur le rond-point', () => {
    for (const b of blocks.flat()) {
      const cx = Math.max(b.x0, Math.min(C.x, b.x1)),
        cy = Math.max(b.y0, Math.min(C.y, b.y1));
      expect(Math.hypot(cx - C.x, cy - C.y), b.name).toBeGreaterThanOrEqual(RO);
    }
  });

  it("on passe sous l'Arc, dans l'axe de l'avenue et en travers", () => {
    for (let t = -RO + 5; t < RO; t += 4) {
      expect(insideSolid(C.x + t, C.y), `est-ouest ${t}`).toBe(false);
      expect(insideSolid(C.x, C.y + t), `nord-sud ${t}`).toBe(false);
    }
    for (const r of ARC_PIERS) expect(insideSolid((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)).toBe(true);
  });

  it("l'anneau est libre tout autour", () => {
    for (let th = 0; th < 2 * Math.PI; th += 0.05) {
      const p = ringPos(th);
      expect(insideSolid(p.x, p.y)).toBe(false);
    }
  });

  it('on tourne dans le sens giratoire : à droite avant tout droit, tout droit avant à gauche', () => {
    for (const d of DIRS) {
      // la voiture arrive en roulant vers d, sur sa voie de droite (y vers le bas : à droite = (-dy, dx))
      const x = C.x - DX[d] * (RO - 10) - DY[d] * LANE,
        y = C.y - DY[d] * (RO - 10) + DX[d] * LANE;
      const right = circleEntry(x, y, (d + 1) % 4).left,
        straight = circleEntry(x, y, d).left,
        left = circleEntry(x, y, (d + 3) % 4).left;
      expect(right).toBeLessThan(straight);
      expect(straight).toBeLessThan(left);
      expect(left).toBeLessThan(2 * Math.PI);
    }
  });

  it('chaque sortie est sur la chaussée', () => {
    for (const d of DIRS) {
      const e = exitPoint(d);
      expect(insideSolid(e.x, e.y)).toBe(false);
      expect(Math.hypot(e.x - C.x, e.y - C.y)).toBeGreaterThan(RING_R);
    }
  });

  it('le GPS traverse la place', () => {
    const r = findRoute(RC(ETOILE.i - 1), RC(ETOILE.j), RC(ETOILE.i + 1), RC(ETOILE.j));
    expect(r.road.some((p) => p.x === C.x && p.y === C.y)).toBe(true);
  });

  it('les lieux ont leur nom', () => {
    expect(landmarkAt(C.x, C.y)).toBe("Place de l'Étoile");
    expect(landmarkAt(RC(AVENUE.i0 + 2), C.y + 60)).toBe('Avenue des Champs-Élysées');
  });
});

describe('Champs-Élysées', () => {
  it('l’avenue est au moins deux fois plus large qu’une rue', () => {
    for (let i = AVENUE.i0 + 1; i < AVENUE.i1; i++) {
      const north = blocks[AVENUE.j - 1][i],
        south = blocks[AVENUE.j][i];
      expect(south.y0 - north.y1).toBeGreaterThanOrEqual(4 * HALF_ROAD);
      expect(south.y0 - north.y1).toBeCloseTo(2 * AV_HALF);
    }
  });
});
