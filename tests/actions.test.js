// Actions des écrans (banque, casino, métro, boutiques) jugées par le serveur : lieu, argent et arguments.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, STATIONS, SHOPS, readArg, readAnswer;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ STATIONS } = await import('../src/world/props.js'));
  ({ SHOPS } = await import('../src/world/places.js'));
  ({ readArg, readAnswer } = await import('../src/net/protocol.js'));
});
const at = (pl, kind) => {
  const sh = SHOPS.find((s) => s.kind === kind);
  pl.x = sh.dx;
  pl.y = sh.dy;
  return sh;
};

describe('actions des joueurs', { timeout: 30_000 }, () => {
  it('refuse une action inconnue ou un argument mal formé', () => {
    const pl = world.addPlayer();
    expect(world.action(pl, 'constructor')).toBe(null);
    expect(world.action(pl, 'signal', 7)).toBe(null);
    expect(world.action(pl, 'bank', { op: 'move', from: 'money', to: 'livret', v: 10 })).toBe(null);
    expect(readArg({ a: { b: { c: 1 } } })).toEqual({ a: { b: null } });
    expect(readArg({ __proto__x: 1, ok: 'x'.repeat(200) })).toEqual({ ok: null });
    expect(readAnswer([1, 'a', true, NaN])).toEqual([1, 'a', true, null]);
  });

  it("la banque n'ouvre qu'au guichet, et ne prête pas l'argent qu'on n'a pas", () => {
    const pl = world.addPlayer();
    pl.money = 500;
    const dep = { op: 'move', from: 'money', to: 'bank', v: 200 };
    expect(world.action(pl, 'bank', dep).kind).toBe('lose'); // loin de la banque
    expect(pl.bank).toBe(0);
    at(pl, 'banque');
    expect(world.action(pl, 'bank', dep).kind).toBe('win');
    expect([pl.money, pl.bank]).toEqual([300, 200]);
    expect(world.action(pl, 'bank', { ...dep, v: 1000 }).kind).toBe('lose');
    expect(world.action(pl, 'bank', { op: 'move', from: 'bank', to: 'livret', v: 50 }).kind).toBe('win');
    expect(pl.livret).toBe(50);
  });

  it('le casino prend la mise et paie selon le tirage fait sur le serveur', () => {
    const pl = world.addPlayer();
    at(pl, 'casino');
    pl.money = 100;
    const r = world.action(pl, 'casino', { op: 'play', game: 'roulette', stake: 10, bet: 'rouge' });
    expect(Number.isInteger(r.n)).toBe(true);
    expect(pl.money).toBe(90 + r.gain);
    expect(
      world.action(pl, 'casino', { op: 'play', game: 'roulette', stake: 1000, bet: 'rouge' }).refused,
    ).toBeTruthy();
    // vingt-et-un : la carte cachée du croupier ne part pas avant la fin de la main
    const d = world.action(pl, 'casino', { op: 'bjDeal', stake: 5 });
    if (d.phase === 'turn') expect(d.dl[1]).toBe(0);
    // la table du patron reste fermée sans le code
    expect(world.action(pl, 'casino', { op: 'play', game: 'patron', stake: 1 }).refused).toBe('');
    expect(world.action(pl, 'casino', { op: 'unlock', code: 'PASTIS' })).toEqual({});
    expect(pl.patron).toBe(true);
  });

  it('le coq ne paie pas un multiplicateur pas encore atteint', async () => {
    const pl = world.addPlayer();
    at(pl, 'casino');
    pl.money = 100;
    // le point de chute reste sur le serveur pendant le vol (tirage fixé : un coq tombé d'emblée à x1 se dirait tout de suite)
    const { setRandom } = await import('../src/core/utils.js');
    setRandom(() => 0.5);
    expect(world.action(pl, 'casino', { op: 'coqStart', stake: 10 })).toEqual({});
    expect(world.action(pl, 'casino', { op: 'coqPeek' })).toEqual({});
    const r = world.action(pl, 'casino', { op: 'coqCash', m: 50 });
    expect(r.gain).toBe(0);
    expect(pl.money).toBe(90);
  });

  it("un lot d'OAT se revend même si la liste a bougé entre-temps", () => {
    const pl = world.addPlayer();
    at(pl, 'banque');
    pl.bank = 1e6;
    pl.bonds = [
      { qty: 1, rate: 0.03, age: 0, paid: 0 },
      { qty: 2, rate: 0.04, age: 0, paid: 0 },
    ];
    const b = pl.bonds[1];
    pl.bonds.shift(); // le premier lot vient d'arriver à échéance
    const sell = { op: 'bondSell', i: 1, qty: 2, rate: 0.04 };
    expect(world.action(pl, 'bank', sell).kind).not.toBe('lose');
    expect(pl.bonds).not.toContain(b);
    expect(world.action(pl, 'bank', sell).kind).toBe('lose');
  });

  it('les comptes ne repartent pas à chaque image', async () => {
    const { personalOf } = await import('../src/net/personal.js');
    const pl = world.addPlayer();
    personalOf(pl);
    pl.fisc.t += 1;
    pl.av.age += 0.001;
    expect(personalOf(pl).assets).toBeUndefined();
  });

  it("deux joueurs n'apparaissent pas au même endroit, ni dans un mur", async () => {
    const { insideSolid } = await import('../src/world/city.js');
    const a = world.addPlayer(),
      b = world.addPlayer(),
      c = world.addPlayer();
    for (const [p, q] of [
      [a, b],
      [a, c],
      [b, c],
    ])
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(20);
    for (const p of [a, b, c]) expect(insideSolid(p.x, p.y)).toBe(false);
    // le navigateur part du point habituel : sa première position est refusée, le serveur lui donne la sienne
    const fix = world.moveFromClient(b, { x: a.x, y: a.y, a: 0, moving: false, low: false, vx: 0, vy: 0 });
    expect(fix).toMatchObject({ x: b.x, y: b.y });
  });

  it('le métro fait payer le ticket et emmène le joueur à la station choisie', () => {
    const pl = world.addPlayer(),
      from = STATIONS[0],
      to = STATIONS.findIndex((s) => s.station !== from.station);
    pl.x = from.dx;
    pl.y = from.dy;
    pl.money = 10;
    const r = world.action(pl, 'metro', to);
    expect(r).toEqual({ x: STATIONS[to].dx, y: STATIONS[to].dy });
    expect(pl.money).toBeLessThan(10);
    expect(world.action(pl, 'metro', STATIONS.length)).toBe(null);
  });

  it("un achat désigne son article par sa place et son libellé : une liste qui a changé n'achète rien", () => {
    const pl = world.addPlayer();
    at(pl, 'armurerie');
    pl.money = 10000;
    expect(world.buy(pl, 0, 'autre chose').ok).toBe(false);
    expect(pl.owned.pistol).toBeFalsy();
    expect(world.buy(pl, 0, '🔫 Pistolet 9 mm').ok).toBe(true);
    expect(pl.owned.pistol).toBe(true);
    // concession : la voiture achetée est garée devant, au nom de l'acheteur
    at(pl, 'concession');
    const before = S.cars.length,
      r = world.buy(pl, 0);
    expect(r.ok).toBe(true);
    expect(S.cars.length).toBe(before + 1);
    expect(S.cars.at(-1).owner).toBe(pl);
    expect(pl.cars).toHaveLength(1);
  });
  it('au téléphone : virements entre comptes partout, espèces seulement au guichet (#125)', () => {
    const pl = world.addPlayer();
    pl.money = 500;
    pl.bank = 300;
    expect(world.action(pl, 'bank', { op: 'move', from: 'bank', to: 'livret', v: 100 }).kind).toBe('win');
    expect(world.action(pl, 'bank', { op: 'move', from: 'livret', to: 'bank', v: 40 }).kind).toBe('win');
    expect([pl.bank, pl.livret]).toEqual([240, 60]);
    expect(world.action(pl, 'bank', { op: 'move', from: 'money', to: 'bank', v: 100 }).kind).toBe('lose');
    expect(world.action(pl, 'bank', { op: 'move', from: 'bank', to: 'money', v: 100 }).kind).toBe('lose');
    expect(world.action(pl, 'bank', { op: 'trade', id: 'x', qty: 1, buy: true }).kind).toBe('lose');
    expect(pl.money).toBe(500);
  });

  it('au téléphone : une voiture neuve livrée devant la concession, rien d autre (#125)', async () => {
    const { shopItems } = await import('../src/systems/shops.js');
    const pl = world.addPlayer();
    const list = shopItems(pl, 'concession'),
      i = list.findIndex((it) => it.ownCar),
      it = list[i];
    Object.assign(pl, { money: 1e7, bank: 0 });
    expect(world.action(pl, 'phoneCar', { i, l: it.l }).ok).toBe(false); // par virement : le liquide ne sert pas
    pl.bank = 1e7;
    const before = S.cars.length,
      r = world.action(pl, 'phoneCar', { i, l: it.l });
    expect(r.ok).toBe(true);
    expect(pl.cars).toContain(it.ownCar);
    const car = S.cars.slice(before).find((c) => c.owner === pl);
    const sh = SHOPS.find((s) => s.kind === 'concession');
    expect(Math.hypot(car.x - sh.dx, car.y - sh.dy)).toBeLessThan(200);
    expect(world.action(pl, 'phoneCar', { i, l: it.l }).ok).toBe(false); // déjà à lui
    expect(world.action(pl, 'phoneCar', { i, l: 'autre chose' }).ok).toBe(false); // liste changée
    const out = list.findIndex((x) => !x.ownCar);
    if (out >= 0) expect(world.action(pl, 'phoneCar', { i: out, l: list[out].l }).ok).toBe(false);
    expect(world.action(pl, 'phoneCar', { i: -1, l: '' })).toBe(null);
  });
});
