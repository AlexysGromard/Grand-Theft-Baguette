// La ville du serveur : ce qu'il accepte des navigateurs (positions, voitures) et ce qu'il refuse.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
});

// un joueur posé à côté d'une voiture garée, dont la dernière position date de `ms` millisecondes
function besideParkedCar(ms = 100) {
  const pl = world.addPlayer(),
    car = S.cars.find((c) => c.parked && !c.wreck);
  pl.x = car.x;
  pl.y = car.y;
  pl.movedAt = performance.now() - ms;
  return { pl, car };
}
const state = (o) => ({ a: 0, vx: 0, vy: 0, moving: true, low: false, ...o });

describe('serveur : déplacements envoyés par les navigateurs', () => {
  it('accepte un pas de marche et refuse une téléportation', () => {
    const { pl } = besideParkedCar();
    const x = pl.x;
    expect(world.moveFromClient(pl, state({ x: x + 10, y: pl.y }))).toBe(null);
    expect(pl.x).toBe(x + 10);
    pl.movedAt = performance.now() - 100;
    expect(world.moveFromClient(pl, state({ x: x + 2000, y: pl.y }))).toEqual({ x: x + 10, y: pl.y });
    expect(pl.x).toBe(x + 10);
  });

  it('fait monter et descendre de voiture, sans inverser sur un message répété', () => {
    const { pl, car } = besideParkedCar();
    expect(world.carAction(pl, false)).toBe(null);
    const r = world.carAction(pl, true);
    expect(r.id).toBe(car.id);
    expect(pl.car).toBe(car);
    expect(car.player).toBe(pl);
    expect(world.carAction(pl, true)).toBe(null);
    const out = world.carAction(pl, false);
    expect(out.id).toBe(0);
    expect(pl.car).toBe(null);
    expect(car.player).toBe(false);
    expect(Math.hypot(out.x - car.x, out.y - car.y)).toBeLessThan(60);
  });

  it('suit la voiture conduite par le navigateur, dans la limite de sa vitesse', () => {
    const { pl, car } = besideParkedCar();
    world.carAction(pl, true);
    const x0 = car.x,
      y0 = car.y;
    // 100 ms à fond : ~6 images, moins de 60 unités
    pl.movedAt = performance.now() - 100;
    expect(world.moveFromClient(pl, state({ x: x0, y: y0, a: car.a, vx: 1, vy: 0 }))).toBe(null);
    expect([car.vx, pl.x]).toEqual([1, x0]);
    pl.movedAt = performance.now() - 100;
    const fix = world.moveFromClient(pl, state({ x: x0 + 1500, y: y0, a: car.a }));
    expect(fix).toMatchObject({ x: x0, y: y0, car: car.id });
    expect(car.x).toBe(x0);
  });

  it('la voiture d un joueur avance sur sa lancée entre deux messages, sans physique du serveur', async () => {
    const { pl, car } = besideParkedCar();
    world.carAction(pl, true);
    car.vx = car.vy = 0;
    S.players[0].cmd.fwd = 1; // accélérateur enfoncé : ignoré, c'est le navigateur qui conduit
    const x0 = car.x,
      y0 = car.y,
      { advance } = await import('../src/game/update.js');
    for (let i = 0; i < 60; i++) advance(1);
    expect(Math.hypot(car.x - x0, car.y - y0)).toBeLessThan(2);
    car.vx = 2;
    for (let i = 0; i < 10; i++) advance(1);
    expect(car.x).toBeGreaterThan(x0 + 10);
    expect(pl.x).toBe(car.x);
  });
});
