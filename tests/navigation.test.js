import { describe, expect, it } from 'vitest';
import { navTarget } from '../src/world/navigation.js';
import { RC } from '../src/world/layout.js';

const chaser = (x, y) => ({ x, y, navT: 0, nav: null });

describe('navTarget', () => {
  it('fonce droit sur la cible quand elle est en vue', () => {
    const e = chaser(RC(1), RC(1));
    expect(navTarget(e, { x: RC(1), y: RC(3) })).toBeNull();
  });

  it('passe par le carrefour suivant quand un immeuble bloque la vue', () => {
    const e = chaser(RC(1), RC(1));
    expect(navTarget(e, { x: RC(3), y: RC(3) })).toEqual({ x: RC(2), y: RC(1) });
  });

  it('ne recalcule le trajet que toutes les 12 frames', () => {
    const e = chaser(RC(1), RC(1));
    const first = navTarget(e, { x: RC(3), y: RC(3) });
    expect(e.navT).toBe(12);
    expect(navTarget(e, { x: RC(1), y: RC(3) })).toBe(first);
    expect(e.navT).toBe(11);
  });
});
