import { beforeEach, describe, expect, it } from 'vitest';
import { flocks, initPigeons, updPigeons } from '../src/systems/pigeons.js';
import { S, player } from '../src/core/state.js';
import { insideSolid } from '../src/world/city.js';

const far = () => {
  player.x = -5000; // loin de tout
  player.y = -5000;
};

beforeEach(() => {
  far();
  player.car = null;
  S.cars = [];
  S.dangers = [];
  S.time = 1000;
  initPigeons();
});

describe('pigeons', () => {
  it('se posent en groupes, jamais dans un mur', () => {
    expect(flocks.length).toBeGreaterThan(5);
    for (const f of flocks) {
      expect(f.flying).toBe(false);
      expect(insideSolid(f.x, f.y)).toBe(false);
    }
  });

  it('restent posés si personne ne les dérange', () => {
    for (let i = 0; i < 300; i++) updPigeons(1);
    expect(flocks.every((f) => !f.flying)).toBe(true);
  });

  it("s'envolent quand le joueur approche à pied", () => {
    const f = flocks[0];
    player.x = f.x + 20;
    player.y = f.y;
    updPigeons(1);
    expect(f.flying).toBe(true);
    // ils montent et s'éloignent du joueur
    const z0 = f.birds[0].z;
    for (let i = 0; i < 30; i++) updPigeons(1);
    expect(f.birds[0].z).toBeGreaterThan(z0 + 20);
  });

  it('se reposent ailleurs, loin de ce qui les a effrayés', () => {
    const f = flocks[0],
      from = { x: f.x, y: f.y };
    player.x = f.x + 20;
    player.y = f.y;
    updPigeons(1);
    far();
    for (let i = 0; i < 300; i++) updPigeons(1);
    expect(f.flying).toBe(false);
    expect(Math.hypot(f.x - from.x, f.y - from.y)).toBeGreaterThan(300);
  });

  it("s'envolent au moindre coup de feu", () => {
    const f = flocks[0];
    S.dangers = [{ x: f.x + 200, y: f.y, r: 380, t: S.time }];
    updPigeons(1);
    expect(f.flying).toBe(true);
  });

  it('une voiture garée ne les dérange pas, une voiture rapide si', () => {
    const f = flocks[0];
    S.cars = [{ x: f.x + 30, y: f.y, vx: 0, vy: 0, parked: true }];
    updPigeons(1);
    expect(f.flying).toBe(false);
    S.cars = [{ x: f.x + 30, y: f.y, vx: 5, vy: 0 }];
    updPigeons(1);
    expect(f.flying).toBe(true);
  });
});
