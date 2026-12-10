import { describe, expect, it, vi } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import {
  DISPATCH,
  HEAT_PER,
  MAX_WANTED,
  UNITS,
  searchPoint,
  searchSpread,
  searchTime,
  starsOf,
} from '../src/systems/wanted.js';

describe('niveaux de recherche', () => {
  it('monte vite à une étoile, lentement jusqu à trois', () => {
    expect(starsOf(0)).toBe(0);
    expect(starsOf(HEAT_PER)).toBe(1);
    expect(starsOf(HEAT_PER * 2)).toBe(1);
    expect(starsOf(HEAT_PER * 6)).toBe(2);
    expect(starsOf(HEAT_PER * 7)).toBe(3);
    expect(starsOf(1e6)).toBe(5);
  });

  it('chaque niveau envoie au moins autant de monde, avec du nouveau', () => {
    const total = (d) => UNITS.reduce((s, k) => s + (d[k] || 0), 0);
    for (let s = 1; s <= 5; s++) {
      expect(total(DISPATCH[s])).toBeGreaterThanOrEqual(total(DISPATCH[s - 1]));
      expect(DISPATCH[s].label).toBeTruthy();
    }
    expect(DISPATCH[1].shoot).toBeFalsy();
    expect(DISPATCH[3].block).toBeGreaterThan(0);
    expect(DISPATCH[4].crs).toBeGreaterThan(0);
    expect(DISPATCH[5].raid).toBeGreaterThan(0);
  });

  it('plus on est recherché, plus il faut se cacher longtemps', () => {
    for (let s = 2; s <= 5; s++) expect(searchTime(s)).toBeGreaterThan(searchTime(s - 1));
  });

  it('fouille autour de la dernière position connue, pas sur le joueur', () => {
    const cop = { x: 0, y: 0 },
      rnd = mulberry(4);
    const a = searchPoint(cop, 1000, 1000, rnd);
    expect(Math.hypot(a.x - 1000, a.y - 1000)).toBeGreaterThanOrEqual(80);
    expect(Math.hypot(a.x - 1000, a.y - 1000)).toBeLessThanOrEqual(400);
    expect(searchPoint(cop, 1000, 1000, rnd)).toEqual(a);
    Object.assign(cop, a);
    expect(searchPoint(cop, 1000, 1000, rnd)).not.toEqual(a);
  });
});

describe('6e étoile et fouille', () => {
  it("la 6e étoile n'est jamais atteinte par la seule chaleur", () => {
    expect(starsOf(1e9)).toBe(5);
    expect(DISPATCH[MAX_WANTED].leclerc).toBeGreaterThan(0);
    for (const k of Object.keys(DISPATCH[MAX_WANTED]))
      if (typeof DISPATCH[MAX_WANTED][k] === 'number' && k !== 'block' && k !== 'blocks')
        expect(UNITS).toContain(k);
  });

  it("le rayon de fouille s'élargit tant qu'on reste caché, sans limite infinie", () => {
    expect(searchSpread(0)).toBe(320);
    expect(searchSpread(2000)).toBeGreaterThan(searchSpread(500));
    expect(searchSpread(1e9)).toBe(1420);
  });
});

describe('barrages', { timeout: 60_000 }, () => {
  it('pas de barrage à chaque carrefour : un délai, et un seul dressé à la fois à 3 étoiles', async () => {
    vi.resetModules();
    const world = await import('../server/world.js');
    const { S } = await import('../src/core/state.js');
    const { update } = await import('../src/game/update.js');
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { RC, RING, SEG } = await import('../src/world/layout.js');
    const pl = world.addPlayer();
    // au milieu d'une rue droite est-ouest, en plein Paris
    const c = makeCar('clio', RC(RING + 3) + SEG / 2, RC(RING + 4), 0);
    S.cars.push(c);
    Object.assign(c, { player: pl, driver: true });
    Object.assign(pl, { car: c, x: c.x, y: c.y, blockT: 0 });
    S.running = true;
    const seen = new Set();
    let most = 0;
    for (let f = 0; f < 60 * 120; f++) {
      Object.assign(pl, { wanted: 3, search: false, over: null, hp: 100, arrest: 0 });
      update(1);
      const up = S.cars.filter((o) => o.block && o.target === pl && !o.wreck && o.model !== 'beton');
      for (const o of up) seen.add(o.id);
      most = Math.max(most, up.length / 2);
    }
    expect(seen.size / 2).toBeLessThanOrEqual(1); // sur place, le barrage dressé suffit
    expect(most).toBeLessThanOrEqual(DISPATCH[3].blocks);
  });
});
