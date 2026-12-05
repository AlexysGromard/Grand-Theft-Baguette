import { describe, expect, it } from 'vitest';
import {
  assess,
  auditRisk,
  flatTax,
  incomeTax,
  malus,
  payslip,
  penalty,
  priceTTC,
  tvaRate,
} from '../src/systems/fisc.js';

describe('flat tax de la période', () => {
  it('porte sur le solde des plus et moins-values', () => {
    expect(assess({ income: 0, gains: 1000 }).pfu).toBe(300);
    expect(assess({ income: 0, gains: -500 }).pfu).toBe(0);
    expect(assess({ income: 0, gains: 1000 }).total).toBe(300);
  });
});

describe('fisc', () => {
  it('TVA à 5,5 % sur le pain, 10 % au grec, 20 % ailleurs', () => {
    expect(tvaRate('boulangerie')).toBe(0.055);
    expect(tvaRate('grec')).toBe(0.1);
    expect(tvaRate('armurerie')).toBe(0.2);
    expect(priceTTC(100, 0.2)).toEqual({ ht: 100, tva: 20, extra: 0, ttc: 120 });
    expect(priceTTC(2, 0.1).ttc).toBe(2.2);
  });

  it('les cotisations partent avant le net', () => {
    expect(payslip(1000)).toEqual({ gross: 1000, cotis: 220, net: 780 });
  });

  it('impôt progressif : rien sous le seuil, puis tranche par tranche', () => {
    expect(incomeTax(10000)).toBe(0);
    expect(incomeTax(29315)).toBeCloseTo((29315 - 11497) * 0.11, 1);
    expect(incomeTax(50000)).toBeCloseTo((29315 - 11497) * 0.11 + (50000 - 29315) * 0.3, 1);
    // jamais plus de 45 % du revenu
    expect(incomeTax(1e7)).toBeLessThan(1e7 * 0.45);
    expect(incomeTax(1e7) / 1e7).toBeGreaterThan(0.44);
  });

  it('flat tax de 30 % sur les gains seulement', () => {
    expect(flatTax(1000)).toBe(300);
    expect(flatTax(-500)).toBe(0);
  });

  it('malus pour les grosses sportives, pas pour les électriques', () => {
    expect(malus({ tier: 1, price: 900 })).toBe(0);
    expect(malus({ tier: 5, price: 75000 })).toBe(30000);
    expect(malus({ tier: 5, price: 1e6 })).toBe(70000);
    expect(malus({ tier: 4, price: 15000, sound: 'electric' })).toBe(0);
  });

  it("avis : la résidence principale échappe à la taxe d'habitation, les dons réduisent l'impôt", () => {
    const a = assess({ income: 50000, homes: [60000, 12000] });
    expect(a.fonciere).toBe(720);
    expect(a.habitation).toBe(480); // seul le studio, résidence secondaire
    expect(a.ifi).toBe(0);
    const b = assess({ income: 50000, homes: [60000, 12000], credit: 1000 });
    expect(b.ir).toBe(a.ir - 1000);
    expect(assess({ income: 1000, credit: 5000 }).ir).toBe(0);
    expect(assess({ income: 0, homes: [5e6] }).ifi).toBe(37000);
  });

  it('frauder fait baisser la base mais monter le risque', () => {
    expect(assess({ income: 50000, declared: 0.3 }).base).toBe(15000);
    expect(auditRisk(0, 1)).toBe(0);
    expect(auditRisk(0, 0.3)).toBeGreaterThan(0);
    expect(auditRisk(1e9, 0.3)).toBeGreaterThan(auditRisk(1e4, 1));
    expect(auditRisk(1e9, 0.3)).toBeLessThanOrEqual(0.6);
    expect(penalty(10000, 50000)).toEqual({
      seized: 5000,
      back: Math.round(incomeTax(50000) * 1.8 * 100) / 100,
    });
  });
});
