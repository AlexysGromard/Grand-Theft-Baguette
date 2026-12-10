// Payer : la carte et le virement complètent le liquide, sauf là où l'on ne veut pas de traces.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { order } from '../src/systems/market.js';
import { pay, spendable } from '../src/systems/payment.js';

let world, SHOPS, shops, actions;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ SHOPS } = await import('../src/world/places.js'));
  shops = await import('../src/systems/shops.js');
  actions = await import('../src/game/actions.js');
});
const at = (pl, kind) => {
  const sh = SHOPS.find((s) => s.kind === kind);
  Object.assign(pl, { x: sh.dx, y: sh.dy });
  return sh;
};
const cheapCar = (pl) => {
  const list = shops.shopItems(pl, 'concession'),
    i = list.reduce((b, it, k) => (it.ownCar && it.p > 5000 && (b < 0 || it.p < list[b].p) ? k : b), -1);
  return { i, it: list[i], ttc: shops.costOf(list[i], 'concession').ttc };
};

describe('moyens de paiement', { timeout: 30_000 }, () => {
  it('une voiture se paie avec le compte courant, sans un euro en poche', () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'concession'),
      { i, it, ttc } = cheapCar(pl);
    Object.assign(pl, { money: 0, bank: ttc + 500 });
    const r = shops.purchase(pl, sh, i, it.l);
    expect(r.ok).toBe(true);
    expect(pl.cars).toContain(it.ownCar);
    expect(pl.bank).toBeCloseTo(500, 2);
    expect(r.msg).toMatch(/virement/);
  });

  it('à la concession, le virement passe avant le liquide, qui complète', () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'concession'),
      { i, it, ttc } = cheapCar(pl);
    Object.assign(pl, { money: 1000, bank: ttc - 400 });
    expect(shops.purchase(pl, sh, i, it.l).ok).toBe(true);
    expect(pl.bank).toBe(0);
    expect(pl.money).toBeCloseTo(600, 2);
  });

  it('pas assez en tout : refusé, rien de débité', () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'concession'),
      { i, it, ttc } = cheapCar(pl);
    Object.assign(pl, { money: 100, bank: ttc - 200 });
    expect(shops.purchase(pl, sh, i, it.l).ok).toBe(false);
    expect([pl.money, pl.bank]).toEqual([100, ttc - 200]);
  });

  it('au téléphone, seul le compte courant paie', () => {
    const pl = world.addPlayer(),
      { i, it, ttc } = cheapCar(pl);
    Object.assign(pl, { money: ttc * 2, bank: 0 });
    expect(actions.runAction(pl, 'phoneCar', { i, l: it.l }).ok).toBe(false);
    pl.bank = ttc;
    expect(actions.runAction(pl, 'phoneCar', { i, l: it.l }).ok).toBe(true);
    expect([pl.money, pl.bank]).toEqual([ttc * 2, 0]);
  });

  it('ailleurs, le liquide d abord puis la carte ; l armurerie ne prend que le liquide', () => {
    const pl = world.addPlayer();
    Object.assign(pl, { money: 3, bank: 10 });
    expect(spendable(pl, 'boulangerie')).toBe(13);
    expect(pay(pl, 'boulangerie', 5)).toBe(2);
    expect([pl.money, pl.bank]).toEqual([0, 8]);
    expect(spendable(pl, 'armurerie')).toBe(0);
    const sh = at(pl, 'armurerie'),
      k = shops.shopItems(pl, 'armurerie').findIndex((it) => it.own === 'pistol');
    pl.bank = 10000;
    const r = shops.purchase(pl, sh, k);
    expect(r.ok).toBe(false);
    expect(r.msg).toMatch(/liquide/);
  });
});

describe('Bourse', () => {
  it('vendre ne coûte jamais plus que ça ne rapporte', () => {
    expect(order(0.3, 1, false).total).toBe(0);
    expect(order(0.3, 1, true).total).toBe(1.3);
    expect(order(100, 10, false).total).toBe(995);
  });

  it("l'assurance vie en profil Dynamique suit le marché, sans grossir toute seule", async () => {
    const { S } = await import('../src/core/state.js');
    const { setRandom, mulberry } = await import('../src/core/utils.js');
    const { updMarket, market, marketIndex } = await import('../src/game/finance.js');
    const pl = world.addPlayer();
    const out = [];
    for (let seed = 1; seed <= 6; seed++) {
      setRandom(mulberry(seed));
      S.market = null;
      Object.assign(pl.av, { value: 10000, paid: 10000, risk: 2 });
      const i0 = marketIndex(market());
      for (let t = 0; t < 3600; t++) updMarket(60); // une heure de cotations
      out.push(pl.av.value / 10000);
      // le contrat suit l'indice, au centime près
      expect(pl.av.value / 10000).toBeCloseTo(marketIndex(market()) / i0, 1);
    }
    setRandom();
    expect(out.reduce((a, b) => a + b) / out.length).toBeLessThan(1.6); // avant : x2,5 en moyenne
  });

  it('le serveur garde les cours et le taux entre deux redémarrages', async () => {
    const { S } = await import('../src/core/state.js');
    const { market } = await import('../src/game/finance.js');
    market().price.lvmoche = 900;
    S.rate = 0.05;
    const saved = JSON.parse(JSON.stringify(world.marketState()));
    S.market = null;
    S.rate = 0.035;
    world.restoreMarket({ ...saved, price: { ...saved.price, pirate: 1, baguette: -4 } });
    expect(market().price.lvmoche).toBe(900);
    expect(market().price.baguette).toBe(42); // invalide : le prix de référence
    expect(market().price.pirate).toBeUndefined();
    expect(S.rate).toBe(0.05);
  });
});
