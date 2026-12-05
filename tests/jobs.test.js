import { describe, expect, it } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import { convoyPay, raceRoute, vtcFare } from '../src/systems/jobPay.js';

describe('boulots', () => {
  it('le client VTC note de 1 à 5 étoiles et paie moins une conduite brutale', () => {
    expect(vtcFare(1500, 0).stars).toBe(5);
    expect(vtcFare(1500, 100).stars).toBe(1);
    expect(vtcFare(1500, 20).pay).toBeLessThan(vtcFare(1500, 0).pay);
    expect(vtcFare(3000, 0).pay).toBeGreaterThan(vtcFare(1500, 0).pay);
  });

  it('le convoyage paie selon l état de la voiture', () => {
    expect(convoyPay(10000, 100)).toBe(4500);
    expect(convoyPay(10000, 0)).toBe(1350);
    expect(convoyPay(10000, -20)).toBe(1350);
  });

  it('le parcours reste dans la grille, sans doublon, avec des étapes de 2 ou 3 rues', () => {
    for (let seed = 1; seed < 40; seed++) {
      const r = raceRoute(seed % 9, 8 - (seed % 9), 8, mulberry(seed));
      expect(r).toHaveLength(6);
      expect(new Set(r.map((p) => p.join())).size).toBe(6);
      for (let k = 1; k < r.length; k++) {
        const [a, b] = r[k];
        expect(Math.min(a, b)).toBeGreaterThanOrEqual(0);
        expect(Math.max(a, b)).toBeLessThanOrEqual(8);
        const step = Math.abs(a - r[k - 1][0]) + Math.abs(b - r[k - 1][1]);
        expect([2, 3]).toContain(step);
      }
    }
  });
});
