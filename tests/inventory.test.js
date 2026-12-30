import { describe, expect, it } from 'vitest';
import { S, makePlayer } from '../src/core/state.js';
import { hurtPlayer } from '../src/entities/player.js';
import {
  FOOD,
  MAX_KINDS,
  addFood,
  carried,
  countOf,
  onDown,
  roomRefusal,
  startEating,
  toggleHeld,
  updInventory,
} from '../src/systems/inventory.js';

const run = (pl, frames) => {
  for (let i = 0; i < frames; i++) updInventory(pl, 1);
};
const player = () => Object.assign(makePlayer(), { inv: {} });
S.running = true; // les coups ne comptent qu'en partie

describe('sac', () => {
  it('refuse au-delà de la limite de la sorte ou de huit sortes', () => {
    const pl = player();
    for (let i = 0; i < FOOD.croissant.max; i++) addFood(pl, 'croissant');
    expect(roomRefusal(pl, 'croissant')).not.toBe('');
    for (const id of ['noir', 'demi', 'canette', 'bonbon', 'rose', 'saucisson', 'glace']) addFood(pl, id);
    expect(carried(pl).length).toBe(MAX_KINDS);
    expect(roomRefusal(pl, 'camembert')).toMatch(/plein/);
    expect(roomRefusal(pl, 'demi')).toBe('');
  });

  it('manger prend le temps du geste, puis deux secondes avant la prise suivante', () => {
    const pl = Object.assign(player(), { hp: 30 });
    addFood(pl, 'croissant');
    addFood(pl, 'croissant');
    expect(startEating(pl, 'croissant')).toBe(true);
    run(pl, 30);
    expect(pl.hp).toBe(30);
    run(pl, 31);
    expect(pl.hp).toBe(50);
    expect(countOf(pl, 'croissant')).toBe(1);
    expect(startEating(pl, 'croissant')).toBe(false);
    run(pl, 121);
    expect(startEating(pl, 'croissant')).toBe(true);
  });

  it('un coup reçu coupe le geste, sans rien perdre du sac', () => {
    const pl = Object.assign(player(), { hp: 30 });
    addFood(pl, 'croissant');
    startEating(pl, 'croissant');
    hurtPlayer(pl, 5);
    run(pl, 90);
    expect(pl.eating).toBe(null);
    expect(countOf(pl, 'croissant')).toBe(1);
  });

  it('un simple soin attend d’avoir mal ; le petit noir sert même à vie pleine', () => {
    const pl = player();
    addFood(pl, 'croissant');
    addFood(pl, 'noir');
    expect(startEating(pl, 'croissant')).toBe(false);
    pl.eatCd = 0;
    expect(startEating(pl, 'noir')).toBe(true);
  });

  it('le pastis fait encaisser 15 % de moins, puis l’effet passe', () => {
    const pl = player();
    addFood(pl, 'pastis');
    startEating(pl, 'pastis');
    run(pl, 100);
    hurtPlayer(pl, 20);
    expect(pl.hp).toBeCloseTo(100 - 17);
    run(pl, 20 * 60);
    hurtPlayer(pl, 20);
    expect(pl.hp).toBeCloseTo(100 - 17 - 20);
  });

  it('la baguette mangée est perdue comme arme', () => {
    const pl = Object.assign(player(), { hp: 30, weapon: 'baguette' });
    pl.owned.baguette = true;
    pl.held = 'baguette';
    startEating(pl);
    run(pl, 200);
    expect(pl.owned.baguette).toBe(false);
    expect(pl.weapon).toBe('fists');
    expect(pl.held).toBe('');
  });

  it('R passe de l’arme au dernier objet, et retour', () => {
    const pl = player();
    addFood(pl, 'croissant');
    addFood(pl, 'demi');
    toggleHeld(pl);
    expect(pl.held).toBe('croissant');
    toggleHeld(pl);
    expect(pl.held).toBe('');
  });

  it('l’arrestation confisque alcool et trousse, la mort laisse le sac', () => {
    const pl = player();
    for (const id of ['croissant', 'demi', 'trousse']) addFood(pl, id);
    onDown(pl, false);
    expect(carried(pl)).toEqual(['croissant', 'demi', 'trousse']);
    onDown(pl, true);
    expect(carried(pl)).toEqual(['croissant']);
  });
});
