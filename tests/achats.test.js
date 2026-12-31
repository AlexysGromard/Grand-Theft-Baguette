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

  it('les gestes : tournée à 110 €, les passants trinquent ; l’enveloppe et la java se voient', async () => {
    const { S } = await import('../src/core/state.js');
    const { costOf } = shops,
      pl = world.addPlayer(),
      buy = (kind, label) => {
        const list = shops.shopItems(pl, kind),
          i = list.findIndex((it) => it.l.includes(label)),
          sh = shop(kind) || { kind, dx: pl.x, dy: pl.y, side: 'S' };
        return shops.purchase(pl, sh, i, list[i].l);
      };
    S.peds.length = S.cars.length = 0;
    Object.assign(pl, { money: 5000, wanted: 2, polite: shop('cafe') });
    const i = shops.shopItems(pl, 'cafe').findIndex((it) => it.l.includes('Tournée'));
    expect(costOf(shops.shopItems(pl, 'cafe')[i], 'cafe').ttc).toBe(110);
    expect(buy('cafe', 'Tournée')).toMatchObject({ ok: true, leave: true });
    expect(pl.emote.kind).toBe('toast');
    expect(S.peds.filter((p) => p.state === 'toast').length).toBeGreaterThanOrEqual(3);

    pl.wanted = 3;
    const cop = (await import('../src/entities/peds.js')).makePed('cop', pl.x + 100, pl.y);
    S.peds.push(cop);
    expect(buy('prefecture', 'enveloppe').ok).toBe(true);
    expect([pl.wanted, pl.emote.kind]).toEqual([0, 'envelope']);
    expect(cop.sayT).toBeGreaterThan(0);

    expect(buy('guinguette', 'java').ok).toBe(true);
    expect(pl.emote.kind).toBe('dance');
  });

  it('le gilet se porte jusqu’à l’usure ; le tuyau « secret défense » finit par un treillis', async () => {
    const { updJob } = await import('../src/systems/jobs.js');
    const { hurtPlayer } = await import('../src/entities/player.js');
    const { progressOf, readProgress } = await import('../src/game/progress.js');
    const pl = world.addPlayer(),
      list = shops.shopItems(pl, 'armurerie'),
      i = list.findIndex((it) => it.l.includes('Gilet'));
    pl.money = 1000;
    expect(shops.purchase(pl, shop('armurerie'), i).ok).toBe(true);
    expect([pl.armor, readProgress(progressOf(pl)).vest]).toEqual([100, true]);
    hurtPlayer(pl, 70);
    expect(pl.vest).toBe(true);
    hurtPlayer(pl, 80);
    expect(pl.vest).toBe(false);

    pl.job = { kind: 'nuke', step: 2, x: pl.x, y: pl.y, t: 1000 };
    updJob(pl, 1);
    expect(pl.looks).toContain('treillis');
    expect(shops.shopItems(pl, 'fripes').find((it) => it.look === 'treillis').p).toBe(0);
    expect(shops.shopItems(world.addPlayer(), 'fripes').some((it) => it.look === 'treillis')).toBe(false);
  });

  it('un don aux Restos ouvre un stand deux minutes, la file est servie puis tout se range', async () => {
    const { S } = await import('../src/core/state.js');
    const { updRestos } = await import('../src/systems/restos.js');
    const { makeView, snapshotFor } = await import('../src/net/snapshot.js');
    const pl = world.addPlayer(),
      sh = shop('impots'),
      list = shops.shopItems(pl, 'impots'),
      i = list.findIndex((it) => it.l.includes('Restos'));
    Object.assign(pl, { x: sh.dx, y: sh.dy, money: 2000 });
    S.peds.length = 0;
    expect(shops.purchase(pl, sh, i)).toMatchObject({ ok: true, leave: true });
    const host = S.peds.find((p) => p.stand),
      queue = () => S.peds.filter((p) => p.state === 'queue' && !p.stand);
    expect(queue()).toHaveLength(4);
    const first = queue()[0];
    for (let k = 0; k < 10 * 60; k++) updRestos(1);
    expect(first.state).toBe('walk'); // servi, il repart
    const m = snapshotFor(makeView(), pl, S, [], 0);
    expect(m.np.some((l) => l.stand)).toBe(true); // les autres joueurs le voient
    for (let k = 0; k < 111 * 60; k++) updRestos(1);
    expect(host.remove).toBe(true);
    expect(S.restos).toHaveLength(0);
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
