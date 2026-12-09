// La ville se répare loin des joueurs : mobilier remis debout, voitures garées rendues à leur place.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, PROPS, breakProp, insideSolid, update;
beforeEach(async () => {
  vi.resetModules();
  // la simulation tire au hasard (circulation, passants) : avec une graine, ces tests se rejouent toujours à
  // l'identique. Sans elle, « rend sa voiture » échouait de temps en temps dans la suite complète.
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(7));
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ PROPS, breakProp } = await import('../src/world/props.js'));
  ({ insideSolid } = await import('../src/world/city.js'));
  ({ update } = await import('../src/game/update.js'));
});

afterEach(async () => (await import('../src/core/utils.js')).setRandom());

// deux secondes de simulation : la réparation fait sa ronde à ce rythme

const twoSeconds = () => {
  for (let i = 0; i < 250; i++) update(0.5);
};
const solidProp = () => PROPS.find((p) => p.solid);
function smash(p) {
  breakProp(p);
  S.broken.push(p);
  S.propsV++;
}

describe('réparation de la ville', { timeout: 30_000 }, () => {
  it('remet debout le mobilier cassé quand tout le monde est loin, et il bloque de nouveau', () => {
    const p = solidProp(),
      pl = world.addPlayer();
    smash(p);
    expect(insideSolid(p.x, p.y)).toBe(false);
    pl.x = p.x + 200;
    pl.y = p.y;
    twoSeconds();
    expect(p.broken).toBe(true); // un joueur est à côté : on n'y touche pas
    pl.x = p.x + 3000;
    const v = S.propsV;
    twoSeconds();
    expect(p.broken).toBe(false);
    expect(S.broken).not.toContain(p);
    expect(S.propsV).not.toBe(v);
    expect(insideSolid(p.x, p.y)).toBe(true);
  });

  it('envoie à chacun la liste du mobilier cassé quand elle change, réparations comprises', () => {
    const p = solidProp(),
      pl = world.addPlayer();
    expect(world.snapshot(pl, 0).br).toEqual([]);
    expect(world.snapshot(pl, 0).br).toBeUndefined();
    smash(p);
    expect(world.snapshot(pl, 0).br).toEqual([PROPS.indexOf(p)]);
    pl.x = p.x + 3000;
    pl.y = p.y;
    twoSeconds();
    expect(world.snapshot(pl, 0).br).toEqual([]);
  });

  it('rend sa voiture à une place de stationnement vidée, une fois tout le monde parti', () => {
    const pl = world.addPlayer(),
      spot = S.parking.find((s) => S.parking.every((o) => o === s || Math.hypot(o.x - s.x, o.y - s.y) > 200)),
      stolen = spot.car;
    // un joueur la vole et part avec
    pl.x = stolen.x;
    pl.y = stolen.y;
    expect(world.carAction(pl, true)).not.toBe(null);
    twoSeconds();
    expect(S.cars.filter((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < 2)).toEqual([stolen]);
    stolen.x = pl.x = spot.x + 3000;
    twoSeconds();
    const back = S.cars.find((c) => c !== stolen && Math.hypot(c.x - spot.x, c.y - spot.y) < 2);
    expect(back).toBeTruthy();
    expect(back.model).toBe(spot.model);
    expect(back.parked).toBe(true);
    expect(S.cars).toContain(stolen); // celle qu'il conduit reste à lui
  });

  it('remplace une voiture garée abîmée, sans en laisser deux', () => {
    const pl = world.addPlayer(),
      spot = S.parking[0],
      car = spot.car;
    car.hp = 40;
    pl.x = spot.x + 3000;
    pl.y = spot.y;
    twoSeconds();
    twoSeconds();
    expect(S.cars).not.toContain(car);
    const here = S.cars.filter((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < 2);
    expect(here.length).toBe(1);
    expect(here[0].hp).toBe(100);
  });
});
