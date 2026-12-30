// Ce qu'on achète ne se perd pas, et ne se paie qu'une fois (#153).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, shops, SHOPS;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  shops = await import('../src/systems/shops.js');
  ({ SHOPS } = await import('../src/world/places.js'));
});
const shop = (kind) => SHOPS.find((s) => s.kind === kind);

describe('achats', { timeout: 30_000 }, () => {
  it('pas de munitions au-delà de ce que garde la sauvegarde', async () => {
    const { AMMO_MAX } = await import('../src/game/saveFormat.js');
    const pl = world.addPlayer(),
      sh = shop('armurerie'),
      list = shops.shopItems(pl, 'armurerie'),
      i = list.findIndex((it) => it.ammoOf === 'aa52');
    pl.money = 1e7;
    pl.owned.aa52 = true;
    pl.ammo.aa52 = AMMO_MAX - 100;
    const money = pl.money;
    expect(shops.purchase(pl, sh, i, list[i].l).ok).toBe(false);
    expect(pl.money).toBe(money);
    expect(pl.ammo.aa52).toBe(AMMO_MAX - 100);
  });

  it('une tenue déjà achetée se remet sans la repayer', () => {
    const pl = world.addPlayer(),
      sh = shop('fripes'),
      buy = (k) => {
        const list = shops.shopItems(pl, 'fripes'),
          i = list.findIndex((it) => it.look === k);
        return shops.purchase(pl, sh, i, list[i].l);
      };
    pl.money = 1000;
    expect(buy('costard').ok).toBe(true);
    const after = pl.money;
    expect(after).toBeLessThan(1000);
    expect(buy('mariniere').ok).toBe(true); // la tenue du départ
    expect(buy('costard').ok).toBe(true);
    expect(pl.money).toBe(after);
    expect(pl.look).toBe('costard');
  });

  it('rien d’inutile n’est débité : armure pleine, bonne santé, voiture intacte, baguette neuve', () => {
    const pl = world.addPlayer(),
      buy = (kind, label) => {
        const list = shops.shopItems(pl, kind),
          i = list.findIndex((it) => it.l.includes(label));
        return shops.purchase(pl, shop(kind), i, list[i].l);
      };
    Object.assign(pl, { money: 5000, hp: 100, armor: 100, car: { hp: 100, burning: 0 } });
    pl.owned.baguette = true;
    pl.bagDur = 15;
    for (const [kind, label] of [
      ['armurerie', 'Gilet'],
      ['hopital', 'Consultation'],
      ['garage', 'Réparation'],
      ['boulangerie', 'Baguette'],
    ])
      expect(buy(kind, label), label).toMatchObject({ ok: false });
    expect(pl.money).toBe(5000);
    Object.assign(pl, { hp: 40, armor: 50, bagDur: 3, car: { hp: 60, burning: 0 } });
    for (const [kind, label] of [
      ['armurerie', 'Gilet'],
      ['hopital', 'Consultation'],
      ['garage', 'Réparation'],
      ['boulangerie', 'Baguette'],
    ])
      expect(buy(kind, label), label).toMatchObject({ ok: true });
    expect([pl.hp, pl.armor, pl.car.hp, pl.bagDur]).toEqual([100, 100, 100, 15]);
  });

  it('se changer à l’armoire ne retire pas d’étoiles : seule une tenue neuve', () => {
    const pl = world.addPlayer(),
      buy = (kind, k) => {
        const list = shops.shopItems(pl, kind),
          i = list.findIndex((it) => it.look === k);
        return shops.purchase(pl, shop('fripes'), i, list[i].l);
      };
    Object.assign(pl, { money: 1000, wanted: 4 });
    buy('fripes', 'survet');
    expect(pl.wanted).toBe(2);
    for (const k of ['mariniere', 'survet']) shops.purchase(pl, { kind: 'armoire' }, index(pl, k));
    buy('fripes', 'mariniere');
    expect(pl.wanted).toBe(2);
    function index(p, k) {
      return shops.shopItems(p, 'armoire').findIndex((it) => it.look === k);
    }
  });

  it('repeinture : 3 étoiles au plus, et pas sous les yeux d’un flic', async () => {
    const { S } = await import('../src/core/state.js');
    const { makePed } = await import('../src/entities/peds.js');
    const pl = world.addPlayer(),
      sh = shop('garage'),
      list = shops.shopItems(pl, 'garage'),
      i = list.findIndex((it) => it.l.includes('Repeinture'));
    pl.money = 1000;
    pl.car = { x: pl.x, y: pl.y, color: '#c8102e', hp: 100, m: {} };
    S.peds.length = S.cars.length = 0;
    pl.wanted = 4;
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    pl.wanted = 3;
    const cop = makePed('cop', pl.x + 20, pl.y);
    S.peds.push(cop);
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    expect([pl.money, pl.wanted]).toEqual([1000, 3]);
    S.peds.length = 0;
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    expect(pl.wanted).toBe(0);
  });

  it("on ne dort pas dans le lit d'un autre", () => {
    const pl = world.addPlayer();
    pl.wanted = 3;
    expect(shops.purchase(pl, { kind: 'lit' }, 0).ok).toBe(false);
    expect(pl.wanted).toBe(3);
  });
});
