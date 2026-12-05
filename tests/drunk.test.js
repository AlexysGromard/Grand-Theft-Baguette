import { describe, expect, it } from 'vitest';
import {
  HANGOVER_HP,
  cure,
  drink,
  drunkLevel,
  freshDrunk,
  stageOf,
  stepDrunk,
} from '../src/systems/drunk.js';

const MIN = 3600;
/** Fait passer t images par pas d'une image ; renvoie les PV perdus. */
const live = (d, t) => {
  let hp = 0;
  for (let i = 0; i < t; i++) hp += stepDrunk(d, 1);
  return hp;
};

describe('alcool', () => {
  it('ne fait rien au premier verre, puis monte progressivement', () => {
    expect(drunkLevel(1)).toBe(0);
    expect(stageOf(1)).toBe(0);
    let prev = 0;
    for (let a = 1.2; a <= 6; a += 0.4) {
      expect(drunkLevel(a)).toBeGreaterThan(prev);
      prev = drunkLevel(a);
    }
    expect(stageOf(1.5)).toBe(1);
    expect(stageOf(3)).toBe(2);
    expect(stageOf(5)).toBe(3);
  });

  it('dessoûle petit à petit, plus vite sous Dégrisol', () => {
    const d = freshDrunk();
    drink(d, 3);
    live(d, MIN);
    expect(d.alc).toBeCloseTo(2, 5);
    const e = freshDrunk();
    drink(e, 3);
    e.fast = MIN;
    live(e, MIN);
    expect(e.alc).toBeCloseTo(0, 5);
  });

  it('gueule de bois seulement si on a trop bu', () => {
    const sage = freshDrunk();
    drink(sage, 3);
    expect(live(sage, 5 * MIN)).toBe(0);
    const fetard = freshDrunk();
    drink(fetard, 5);
    expect(live(fetard, 8 * MIN)).toBeCloseTo(HANGOVER_HP, 3);
  });

  it("l'Alka-Seltzer évite la gueule de bois", () => {
    const d = freshDrunk();
    drink(d, 5);
    cure(d);
    expect(live(d, 8 * MIN)).toBe(0);
  });
});
