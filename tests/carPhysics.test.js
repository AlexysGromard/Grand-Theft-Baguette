import { describe, expect, it } from 'vitest';
import { carPhysics } from '../src/entities/carPhysics.js';
import { RC } from '../src/world/layout.js';

const makeTestCar = () => ({
  x: RC(1),
  y: RC(2),
  a: 0,
  vx: 0,
  vy: 0,
  m: { acc: 0.12, max: 6, turn: 0.05, grip: 0.2 },
});

describe('carPhysics', () => {
  it("accélère jusqu'à la vitesse max sans la dépasser", () => {
    const c = makeTestCar();
    for (let i = 0; i < 600; i++) carPhysics(c, 1, 0, false, 1);
    expect(c.fwd).toBeLessThanOrEqual(c.m.max);
    expect(c.fwd).toBeGreaterThan(c.m.max * 0.95);
    expect(c.x).toBeGreaterThan(RC(1));
  });

  it('la marche arrière est limitée à 38 % de la vitesse max', () => {
    const c = makeTestCar();
    for (let i = 0; i < 600; i++) carPhysics(c, -1, 0, false, 1);
    expect(c.fwd).toBeGreaterThanOrEqual(-c.m.max * 0.38);
    expect(c.fwd).toBeLessThan(0);
  });

  it('freiner en roulant allume les feux stop', () => {
    const c = makeTestCar();
    for (let i = 0; i < 60; i++) carPhysics(c, 1, 0, false, 1);
    carPhysics(c, -1, 0, false, 1);
    expect(c.brake).toBe(true);
  });

  it("on ne tourne pas à l'arrêt", () => {
    const c = makeTestCar();
    carPhysics(c, 0, 1, false, 1);
    expect(c.a).toBe(0);
  });

  it('le glissement latéral est amorti par le grip', () => {
    const c = makeTestCar();
    c.vy = 4; // dérapage pur
    carPhysics(c, 0, 0, false, 1);
    expect(Math.abs(c.lat)).toBeCloseTo(4 * (1 - c.m.grip));
  });

  it('le frein à main réduit le grip (dérapage)', () => {
    const a = makeTestCar(),
      b = makeTestCar();
    a.vy = b.vy = 4;
    carPhysics(a, 0, 0, false, 1);
    carPhysics(b, 0, 0, true, 1);
    expect(Math.abs(b.lat)).toBeGreaterThan(Math.abs(a.lat));
    expect(b.brake).toBe(true);
  });
});
