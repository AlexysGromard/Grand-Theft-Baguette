import { describe, expect, it } from 'vitest';
import { HOMES, rentOf } from '../src/systems/poi.js';

describe('immobilier', () => {
  it('additionne les loyers et ignore un bien inconnu', () => {
    expect(rentOf([])).toBe(0);
    expect(rentOf(['bonne', 'studio', 'inconnu'])).toBe(HOMES.bonne.rent + HOMES.studio.rent);
  });

  it('chaque bien se rembourse en 2 à 4 heures de jeu, les plus chers un peu plus vite', () => {
    const payback = Object.values(HOMES).map((h) => h.p / h.rent / 60);
    for (const hours of payback) {
      expect(hours).toBeGreaterThan(2);
      expect(hours).toBeLessThan(4);
    }
    expect(payback.at(-1)).toBeLessThan(payback[0]);
  });
});
