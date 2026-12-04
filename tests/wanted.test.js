import { describe, expect, it } from 'vitest';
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
      if (typeof DISPATCH[MAX_WANTED][k] === 'number' && k !== 'block') expect(UNITS).toContain(k);
  });

  it("le rayon de fouille s'élargit tant qu'on reste caché, sans limite infinie", () => {
    expect(searchSpread(0)).toBe(320);
    expect(searchSpread(2000)).toBeGreaterThan(searchSpread(500));
    expect(searchSpread(1e9)).toBe(1420);
  });
});
