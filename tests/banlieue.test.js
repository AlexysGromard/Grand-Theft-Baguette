import { describe, expect, it } from 'vitest';
import { blocks, insideSolid, perimPos } from '../src/world/city.js';
import { NB, RING } from '../src/world/layout.js';
import { isRing } from '../src/world/periph.js';

const banlieue = blocks
  .flat()
  .filter((b) => b.bx < RING - 1 || b.by < RING - 1 || b.bx > NB - RING || b.by > NB - RING);
const types = new Set(banlieue.map((b) => b.type));

describe('banlieue', () => {
  it('a ses propres quartiers : pavillons, entrepôts, centres commerciaux, cités', () => {
    for (const t of ['pavillons', 'entrepot', 'mall', 'cite']) expect(types.has(t), t).toBe(true);
    // ces quartiers-là n'existent pas dans Paris
    for (const b of blocks.flat())
      if (['pavillons', 'entrepot', 'mall'].includes(b.type))
        expect(banlieue.includes(b) && !isRing(b.bx, b.by)).toBe(true);
  });

  it("garde les quartiers d'avant la v0.4 en grande banlieue : bois, ouest chic, faubourgs, zone industrielle", () => {
    const outer = blocks.flat().filter((b) => b.bx === 0 || b.by === 0 || b.bx === NB - 1 || b.by === NB - 1);
    const names = new Set(outer.map((b) => b.name));
    for (const n of [
      'Bois de Boulogne',
      'Avenue Foch',
      "Place de l'Étoile",
      'Barbès',
      "Goutte-d'Or",
      'Rungis',
      'Roissy Fret',
    ])
      expect(names.has(n), n).toBe(true);
    expect(outer.filter((b) => b.type === 'bois')).toHaveLength(6);
    expect(outer.filter((b) => b.type === 'usine')).toHaveLength(16);
  });

  it('les véhicules garés sont posés sur du libre, dans leur pâté', () => {
    for (const b of blocks.flat())
      for (const [x, y] of b.parking || []) {
        expect(insideSolid(x, y), b.name).toBe(false);
        expect(x > b.in.x0 && x < b.in.x1 && y > b.in.y0 && y < b.in.y1).toBe(true);
      }
  });

  it('on entre en voiture sur le parking du centre commercial', () => {
    for (const b of blocks.flat().filter((q) => q.type === 'mall')) {
      const [x0, y0, x1, y1] = b.lot;
      for (let t = 0; t <= 1; t += 0.1) expect(insideSolid(x0 + (x1 - x0) * t, (y0 + y1) / 2)).toBe(false);
      expect(insideSolid((x0 + x1) / 2, b.y1 - 5)).toBe(false); // depuis la rue
    }
  });

  it('les passants restent sur les trottoirs (rien ne leur barre le tour du pâté)', () => {
    for (const b of blocks.flat().filter((q) => ['pavillons', 'entrepot', 'mall'].includes(q.type)))
      for (let s = 0; s < b.pr.P; s += 10) {
        const [x, y] = perimPos(b.pr, s);
        expect(insideSolid(x, y), b.name).toBe(false);
      }
  });
});
