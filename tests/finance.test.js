import { describe, expect, it } from 'vitest';
import {
  AV,
  annuity,
  avDeposit,
  avMarket,
  avTick,
  avWithdraw,
  bondPrice,
  coupon,
  earlyRepay,
  freshAV,
  loanStep,
  newLoan,
  reprice,
  stepRate,
} from '../src/systems/finance.js';
import { racePar, racePrize } from '../src/systems/jobPay.js';

describe('crédit', () => {
  it('rembourse exactement le capital en n échéances constantes', () => {
    const l = newLoan(10000, 0.06, 4, 6); // 3 % par échéance
    expect(l.pay).toBe(annuity(10000, 0.03, 4));
    let total = 0;
    while (l.left) total += loanStep(l).pay;
    expect(l.due).toBe(0);
    expect(total).toBeGreaterThan(10000);
    expect(total).toBeCloseTo(l.pay * 4, 0);
  });

  it('garde le même taux annuel si la période des échéances change', () => {
    const a = newLoan(100000, 0.06, 12, 5),
      b = newLoan(100000, 0.06, 12, 60);
    reprice(a, 60);
    expect(a.r).toBe(b.r);
    expect(a.pay).toBe(b.pay);
    // passer de 60 à 5 min ne rend pas le crédit 12 fois plus cher par an
    reprice(b, 5);
    expect(b.r).toBeCloseTo((0.06 * 5) / 12, 10);
  });

  it("sans intérêt, l'échéance est le capital divisé", () => {
    expect(annuity(1200, 0, 4)).toBe(300);
  });

  it('le remboursement anticipé coûte 3 %', () => {
    expect(earlyRepay({ due: 1000 })).toBe(1030);
  });
});

describe('obligations', () => {
  it("s'émettent au pair et perdent de la valeur quand les taux montent", () => {
    const b = { rate: 0.04, age: 0, paid: 0 };
    expect(bondPrice(b, 0.04)).toBeCloseTo(1000, 0);
    expect(bondPrice(b, 0.08)).toBeLessThan(1000);
    expect(bondPrice(b, 0.01)).toBeGreaterThan(1000);
    expect(coupon(b)).toBeCloseTo(16.67, 2);
  });

  it('à la veille du remboursement, valent le nominal plus le dernier coupon', () => {
    const b = { rate: 0.04, age: 30, paid: 5 };
    expect(bondPrice(b, 0.09)).toBeCloseTo(1000 + coupon(b), 1);
  });
});

describe('assurance vie', () => {
  it('le profil prudent ne bouge pas avec la Bourse, le dynamique la suit', () => {
    const a = { ...freshAV(), value: 1000 },
      d = { ...freshAV(), value: 1000, risk: 2 };
    avMarket(a, -0.1);
    avMarket(d, -0.1);
    expect(a.value).toBe(1000);
    expect(d.value).toBe(900);
  });

  it('prend des frais à l entrée et à chaque période', () => {
    const av = freshAV();
    expect(avDeposit(av, 1000)).toBe(20);
    expect(av.value).toBe(980);
    const { euro, fee } = avTick(av);
    expect(euro).toBeGreaterThan(fee); // le fonds euros rapporte plus que les frais
    av.risk = 2;
    const t = avTick(av);
    expect(t.euro).toBe(0);
    expect(t.fee).toBeGreaterThan(0);
  });

  it('ne taxe que les gains, moins après 8 ans', () => {
    const young = { value: 2000, paid: 1000, risk: 0, age: 0, t: 0 },
      old = { ...young, age: AV.old };
    expect(avWithdraw(young, 1000)).toMatchObject({ gain: 500, tax: 150 });
    expect(avWithdraw(old, 2000).tax).toBe(0); // 1000 de gains sous l'abattement
    expect(young.paid).toBe(500);
  });
});

describe('taux et courses', () => {
  it('le taux directeur reste entre 0,5 et 9 %', () => {
    let r = 0.035;
    for (let i = 0; i < 5000; i++) r = stepRate(r, Math.random);
    expect(r).toBeGreaterThanOrEqual(0.005);
    expect(r).toBeLessThanOrEqual(0.09);
  });

  it('la prime de course suit le chrono', () => {
    expect(racePar(800, 4)).toBe(40); // 80 km/h = 20 unités par image ici
    expect(racePrize(1000, 40, 40)).toBe(1000);
    expect(racePrize(1000, 20, 40)).toBe(1750);
    expect(racePrize(1000, 64, 40)).toBe(400);
  });
});
