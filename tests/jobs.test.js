import { describe, expect, it, vi } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import { convoyPay, raceRoute, vtcFare } from '../src/systems/jobPay.js';

describe('boulots', () => {
  it('le client VTC note de 1 à 5 étoiles et paie moins une conduite brutale', () => {
    expect(vtcFare(1500, 0).stars).toBe(5);
    expect(vtcFare(1500, 100).stars).toBe(1);
    expect(vtcFare(1500, 20).pay).toBeLessThan(vtcFare(1500, 0).pay);
    expect(vtcFare(3000, 0).pay).toBeGreaterThan(vtcFare(1500, 0).pay);
  });

  it('le convoyage paie selon l état de la voiture', () => {
    expect(convoyPay(10000, 100)).toBe(4500);
    expect(convoyPay(10000, 0)).toBe(1350);
    expect(convoyPay(10000, -20)).toBe(1350);
  });

  it('le parcours reste dans la grille, sans doublon, avec des étapes de 2 ou 3 rues', () => {
    for (let seed = 1; seed < 40; seed++) {
      const r = raceRoute(seed % 9, 8 - (seed % 9), 8, mulberry(seed));
      expect(r).toHaveLength(6);
      expect(new Set(r.map((p) => p.join())).size).toBe(6);
      for (let k = 1; k < r.length; k++) {
        const [a, b] = r[k];
        expect(Math.min(a, b)).toBeGreaterThanOrEqual(0);
        expect(Math.max(a, b)).toBeLessThanOrEqual(8);
        const step = Math.abs(a - r[k - 1][0]) + Math.abs(b - r[k - 1][1]);
        expect([2, 3]).toContain(step);
      }
    }
  });
});

describe('course VTC de bout en bout', { timeout: 30_000 }, () => {
  it('le client attend au bord d’une rue ouverte aux voitures, monte, descend et paie', async () => {
    vi.resetModules();
    const world = await import('../server/world.js');
    const { S } = await import('../src/core/state.js');
    const { SHOPS } = await import('../src/world/places.js');
    const { pedestrianAt } = await import('../src/world/roads.js');
    const { startJob, updJob } = await import('../src/systems/jobs.js');
    const { exitCar } = await import('../src/entities/player.js');
    const sh = SHOPS.find((s) => s.kind === 'interim');
    // la rue doit border le trottoir où il attend : jamais une rue piétonne
    const curbOk = (j) =>
      [
        [45, 0],
        [-45, 0],
        [0, 45],
        [0, -45],
      ].some(([dx, dy]) => !pedestrianAt(j.x + dx, j.y + dy));
    for (let k = 0; k < 20; k++) {
      const pl = world.addPlayer();
      Object.assign(pl, { x: sh.dx, y: sh.dy });
      expect(startJob(pl, 'vtc', sh)[0]).not.toBe('!');
      const j = pl.job,
        c = pl.car;
      expect(c).toBeTruthy();
      expect(curbOk(j)).toBe(true);
      // arrivée au client, à l'arrêt : il monte
      Object.assign(c, { x: j.x, y: j.y, vx: 0, vy: 0 });
      updJob(pl, 1);
      expect(pl.job?.step).toBe(1);
      expect(curbOk(pl.job)).toBe(true);
      // à destination : payé, boulot terminé
      const before = pl.money + pl.bank;
      Object.assign(c, { x: pl.job.x, y: pl.job.y });
      updJob(pl, 1);
      expect(pl.job).toBe(null);
      expect(pl.money + pl.bank).toBeGreaterThan(before);
      exitCar(pl);
      S.players = S.players.filter((o) => o !== pl);
    }
  });
});
