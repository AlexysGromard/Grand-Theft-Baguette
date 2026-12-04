import { describe, expect, it } from 'vitest';
import { navTarget } from '../src/world/navigation.js';
import { RC, RING } from '../src/world/layout.js';

const PC = (k) => RC(k + RING); // carrefours de Paris (la grille commence par la banlieue et le périph)

const chaser = (x, y) => ({ x, y, navT: 0, nav: null });

describe('navTarget', () => {
  it('fonce droit sur la cible quand elle est en vue', () => {
    const e = chaser(PC(1), PC(1));
    expect(navTarget(e, { x: PC(1), y: PC(3) })).toBeNull();
  });

  it('passe par le carrefour suivant quand un immeuble bloque la vue', () => {
    const e = chaser(PC(1), PC(1));
    expect(navTarget(e, { x: PC(3), y: PC(3) })).toEqual({ x: PC(2), y: PC(1) });
  });

  it('ne recalcule le trajet que toutes les 12 frames', () => {
    const e = chaser(PC(1), PC(1));
    const first = navTarget(e, { x: PC(3), y: PC(3) });
    expect(e.navT).toBe(12);
    expect(navTarget(e, { x: PC(1), y: PC(3) })).toBe(first);
    expect(e.navT).toBe(11);
  });
});
