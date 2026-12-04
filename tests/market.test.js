import { describe, expect, it } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import {
  COMPANIES,
  HIST,
  LIVRET_CAP,
  SECTORS,
  livretInterest,
  maxBuy,
  newMarket,
  order,
  sale,
  stepMarket,
} from '../src/systems/market.js';

describe('bourse', () => {
  it('impose seulement la plus-value sur la part vendue (prix de revient moyen)', () => {
    const buy = order(100, 10, true),
      sell = order(150, 4, false),
      s = sale(buy.total, 10, 4, sell.total);
    expect(s.basis).toBe(Math.round(buy.total * 40) / 100);
    expect(s.gain).toBeCloseTo(4 * 150 - sell.fee - (4 * 100 + buy.fee * 0.4), 2);
  });

  it('entre 10 et 20 entreprises, chacune dans un secteur connu', () => {
    expect(COMPANIES.length).toBeGreaterThanOrEqual(10);
    expect(COMPANIES.length).toBeLessThanOrEqual(20);
    expect(new Set(COMPANIES.map((c) => c.id)).size).toBe(COMPANIES.length);
    for (const c of COMPANIES) expect(SECTORS[c.sector], c.id).toBeTruthy();
  });

  it("l'historique inventé finit sur le cours sauvegardé", () => {
    const mk = newMarket(mulberry(1), { coin: 7.5 });
    expect(mk.price.coin).toBe(7.5);
    expect(mk.hist.coin).toHaveLength(HIST);
  });

  it('les cours bougent, restent positifs et ne partent pas à l infini', () => {
    const mk = newMarket(mulberry(2)),
      rnd = mulberry(3),
      start = { ...mk.price };
    for (let i = 0; i < 20000; i++) stepMarket(mk, rnd);
    for (const c of COMPANIES) {
      expect(mk.price[c.id]).not.toBe(start[c.id]);
      expect(mk.price[c.id]).toBeGreaterThan(c.p / 20);
      expect(mk.price[c.id]).toBeLessThan(c.p * 20);
      expect(mk.hist[c.id]).toHaveLength(HIST);
    }
  });

  it('un achat coûte le cours plus les frais, et on ne dépasse jamais son solde', () => {
    expect(order(10, 10, true).total).toBe(101);
    expect(order(10, 10, false).total).toBe(99);
    expect(order(1000, 10, true).total).toBe(10050);
    for (const [p, cash] of [
      [3.27, 100],
      [1900, 5000],
      [12, 11],
    ]) {
      const n = maxBuy(p, cash);
      if (n) expect(order(p, n, true).total).toBeLessThanOrEqual(cash);
      expect(order(p, n + 1, true).total).toBeGreaterThan(cash);
    }
  });

  it('le Livret A plein rapporte 3 % par an, versés chaque mois', () => {
    expect(livretInterest(LIVRET_CAP)).toBe(57.38);
    expect(livretInterest(0)).toBe(0);
  });
});
