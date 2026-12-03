import { describe, expect, it } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import {
  SLOTS,
  jackpot,
  makeRace,
  playBonneteau,
  rouletteGain,
  runRace,
  slotGain,
  slotRTP,
  tierceOdds,
} from '../src/systems/casino.js';

describe('casino', () => {
  it('roulette : vraies règles, un seul zéro', () => {
    const total = (bet, pick) =>
      Array.from({ length: 37 }, (_, n) => rouletteGain(bet, n, pick)).reduce((a, b) => a + b);
    for (const bet of ['rouge', 'noir', 'pair', 'impair', 'manque', 'passe', 'd1', 'd2', 'd3'])
      expect(total(bet)).toBe(36);
    expect(total('plein', 17)).toBe(36);
    expect(rouletteGain('pair', 0)).toBe(0); // le zéro fait perdre les chances simples
  });

  it('machines à sous : ~85 % redistribués, jackpots x100, x1000, x50000', () => {
    for (const level of Object.keys(SLOTS)) {
      expect(slotRTP(level)).toBeGreaterThan(0.82);
      expect(slotRTP(level)).toBeLessThan(0.88);
    }
    expect([jackpot('pepere'), jackpot('normal'), jackpot('kamikaze')]).toEqual([100, 1000, 50000]);
    expect(slotGain('kamikaze', [5, 5, 5, 5])).toBe(50000);
    expect(slotGain('normal', [0, 1, 0, 0])).toBe(0); // il faut aligner depuis la gauche
  });

  it('tiercé : cotes de x1,5 à x80 et la maison garde ~15 %', () => {
    const r = mulberry(7);
    for (let k = 0; k < 200; k++) {
      const race = makeRace(r),
        inv = race.reduce((a, h) => a + 1 / h.odds, 0);
      for (const h of race) {
        expect(h.odds).toBeGreaterThanOrEqual(1.5);
        expect(h.odds).toBeLessThanOrEqual(80);
      }
      expect(1 / inv).toBeGreaterThan(0.75);
      expect(1 / inv).toBeLessThanOrEqual(0.86);
      expect(race.reduce((a, h) => a + h.p, 0)).toBeCloseTo(1);
      // tiercé dans l'ordre : chaque pari rend au plus 85 % en moyenne
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++)
          for (let c = 0; c < 8; c++) {
            if (a === b || b === c || a === c) continue;
            const pa = race[a].p,
              pb = race[b].p;
            expect(
              pa * (pb / (1 - pa)) * (race[c].p / (1 - pa - pb)) * tierceOdds(race, [a, b, c]),
            ).toBeLessThanOrEqual(0.851);
          }
    }
  });

  it('tiercé : le favori gagne plus souvent', () => {
    const r = mulberry(3),
      race = makeRace(r),
      fav = race.indexOf(race.reduce((a, h) => (h.odds < a.odds ? h : a))),
      wins = Array.from({ length: 4000 }, () => runRace(race, r)[0]).filter((w) => w === fav).length;
    expect(wins / 4000).toBeCloseTo(race[fav].p, 1);
    expect(runRace(race, r).slice().sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('bonneteau : truqué, une fois sur cinq', () => {
    const r = mulberry(11);
    let won = 0;
    for (let k = 0; k < 5000; k++) if (playBonneteau(k % 3, r) === k % 3) won++;
    expect(won / 5000).toBeCloseTo(0.2, 1);
  });
});
