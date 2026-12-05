import { describe, expect, it } from 'vitest';
import { blocks } from '../src/world/city.js';
import { BAY, STYLES, parcelsOf } from '../src/world/buildings.js';

const haus = blocks.flat().filter((b) => b.type === 'haus');

describe('immeubles', () => {
  it('les parcelles restent dans le bloc et ne se chevauchent pas', () => {
    for (const b of haus) {
      const ps = parcelsOf(b);
      for (const p of ps) {
        expect(p.x0).toBeGreaterThanOrEqual(b.in.x0 - 1e-6);
        expect(p.x1).toBeLessThanOrEqual(b.in.x1 + 1e-6);
        expect(p.y0).toBeGreaterThanOrEqual(b.in.y0 - 1e-6);
        expect(p.y1).toBeLessThanOrEqual(b.in.y1 + 1e-6);
      }
      for (let i = 0; i < ps.length; i++)
        for (let j = i + 1; j < ps.length; j++) {
          const a = ps[i],
            c = ps[j],
            overlap =
              Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 1e-6 &&
              Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 1e-6;
          expect(overlap).toBe(false);
        }
    }
  });

  it('chaque immeuble fait au moins 2 travées et un nombre d’étages de son style', () => {
    for (const b of haus)
      for (const p of parcelsOf(b)) {
        expect(p.bays).toBeGreaterThanOrEqual(2);
        expect(Math.max(p.x1 - p.x0, p.y1 - p.y0)).toBeGreaterThanOrEqual(2 * BAY);
        const [lo, hi] = STYLES[p.style].floors;
        expect(p.floors).toBeGreaterThanOrEqual(lo);
        expect(p.floors).toBeLessThanOrEqual(hi);
      }
  });

  it('les rues ne sont pas uniformes : plusieurs hauteurs et plusieurs styles', () => {
    const all = haus.flatMap(parcelsOf);
    expect(new Set(all.map((p) => p.floors)).size).toBeGreaterThan(3);
    expect(new Set(all.map((p) => p.style)).size).toBe(3);
  });

  it('est identique à chaque chargement', () => {
    expect(parcelsOf(haus[3])).toEqual(parcelsOf(haus[3]));
  });
});
