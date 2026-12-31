import { describe, expect, it } from 'vitest';
import { S, makePlayer } from '../src/core/state.js';
import { runAction } from '../src/game/actions.js';
import josiane from '../src/missions/josiane/index.js';
import { startEating, toggleHeld, updInventory } from '../src/systems/inventory.js';
import { missionSpot } from '../src/systems/missions.js';
import { closedWhy, purchase, shopItems } from '../src/systems/shops.js';
import { TUTO_REWARD, eatStep, updTutorial } from '../src/systems/tutorial.js';
import { SHOPS } from '../src/world/places.js';

S.running = true;
const bakery = SHOPS.find((s) => s.name.includes('Chez Josiane'));
const tick = (pl, frames = 1) => {
  for (let i = 0; i < frames; i++) {
    updInventory(pl, 1);
    updTutorial(pl);
  }
};
const croissant = (pl) => shopItems(pl, 'boulangerie').findIndex((it) => it.food === 'croissant');

describe('tutoriel « Premier jour à Paname »', () => {
  it('GPS, Josiane, croissant acheté puis mangé : 100 € une seule fois', () => {
    const pl = Object.assign(makePlayer(josiane.at.x, josiane.at.y), { inv: {} });
    tick(pl);
    expect(pl.tutoStep).toBe('gps');
    runAction(pl, 'tutoGps');
    expect(pl.tutoStep).toBe('talk');
    pl.talk = [{ n: 40, text: 'une réplique d’avant' }];
    expect(runAction(pl, 'tutoTalk')).toBe(true);
    expect(pl.talk.at(-1).n).toBe(41); // même numérotation que les missions
    expect(pl.tutoStep).toBe('buy');
    expect(purchase(pl, bakery, croissant(pl)).ok).toBe(true);
    tick(pl);
    expect(pl.tutoStep).toBe('eat');
    // le croissant n'est pas en main : R le sort ; une fois en main, un clic suffit
    expect(eatStep(pl)).toBe('draw');
    const money = pl.money;
    toggleHeld(pl);
    expect(eatStep(pl)).toBe('bite');
    expect(startEating(pl)).toBe(true); // même à vie pleine
    tick(pl, 100);
    expect(pl.tuto).toBe(true);
    expect(pl.money).toBe(money + TUTO_REWARD);
    tick(pl, 100);
    expect(pl.money).toBe(money + TUTO_REWARD);
  });

  it('un croissant avalé au comptoir compte aussi ; loin de Josiane, rien à dire', () => {
    const pl = Object.assign(makePlayer(josiane.at.x + 300, josiane.at.y), { inv: {} });
    tick(pl);
    expect(runAction(pl, 'tutoTalk')).toBe(false);
    pl.tutoStep = 'buy';
    tick(pl);
    expect(purchase(pl, bakery, croissant(pl), undefined, { now: true }).ok).toBe(true);
    tick(pl);
    expect(pl.tuto).toBe(true);
  });

  it('un E de trop après Josiane ne lance pas sa mission, et les congés d’août ne bloquent pas', () => {
    const pl = Object.assign(makePlayer(josiane.at.x, josiane.at.y), { inv: {} });
    S.running = true;
    pl.tutoStep = 'buy';
    expect(missionSpot(pl)).toBe(null);
    S.event = { icon: '🏖️', closed: ['boulangerie'] };
    expect(closedWhy('boulangerie', pl)).toBe('');
    pl.tutoStep = '';
    pl.tuto = true;
    expect(missionSpot(pl)).toMatchObject({ kind: 'start', story: 'josiane' });
    expect(closedWhy('boulangerie', pl)).toMatch(/congés/);
    S.event = null;
  });
});
