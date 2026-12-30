// P2, le dossier Lorgnon : filature à pied puis en voiture, échange au café ou C5 emboutie, repérage et perte.
import { beforeEach, describe, expect, it } from 'vitest';
import { setup } from './helpers/pastis.js';

let g;
beforeEach(async () => {
  g = await setup();
});

/** Avance en gardant le joueur à (dx, dy) de l'acteur `key`, jusqu'à ce que `done` soit vrai. */
function shadow(pl, key, dx, dy, done, limit = 120 * 60) {
  for (let t = 0; t < limit && !done(); t++)
    g.run(1, () => {
      const a = g.actor(key);
      if (a) g.goto(pl, { x: a.x + dx, y: a.y + dy });
    });
}
/** Filature à bonne distance jusqu'à ce qu'elle soit au volant. */
function tailOnFoot(pl) {
  shadow(pl, 'lorgnon', -330, 0, () => pl.mission?.step !== 'rejoindre');
  shadow(pl, 'lorgnon', -330, 0, () => pl.mission?.step !== 'filer');
  expect(pl.mission?.step).toBe('rouler');
}
const driveAfter = (pl) => shadow(pl, 'c5', 0, 300, () => pl.mission?.step !== 'rouler');

describe('mission p2 : le dossier Lorgnon', { timeout: 200_000 }, () => {
  it('se réussit en douce : filature, détours, échange à la terrasse, disparition', () => {
    const pl = g.start('p2');
    const money = pl.money;
    tailOnFoot(pl);
    driveAfter(pl);
    expect(pl.mission?.step).toBe('cafe');
    const table = g.S.missionProps.find((o) => o.actor.key === 'dossier');
    g.goto(pl, table);
    g.hold(pl, 110);
    expect(pl.mission.step).toBe('semer');
    expect(pl.carry).toBe('dossier');
    g.goto(pl, { x: table.x + 1800, y: table.y });
    g.run(2);
    expect(pl.story.done.p2).toBe(true);
    expect(pl.carry).toBeFalsy();
    // (des pièces ramassées en route peuvent s'ajouter)
    expect(pl.money - money).toBeGreaterThanOrEqual(4000);
    expect(pl.money - money).toBeLessThan(4200);
    expect(g.actors()).toEqual([]);
  });

  it('se réussit en force, et reprend au volant après un échec', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    g.expire();
    expect(pl.mission).toBeNull();
    g.restart(pl, 'p2');
    expect(pl.mission.step).toBe('rouler');
    Object.assign(g.actor('c5'), { hp: 50, lastHitBy: pl });
    g.run(2);
    expect(pl.mission.step).toBe('ramasser');
    expect(pl.wanted).toBe(2);
    g.goto(pl, g.actor('dossier'));
    g.hold(pl, 50);
    expect(pl.mission.step).toBe('semer');
    g.goto(pl, { x: pl.x + 1800, y: pl.y });
    g.run(2);
    expect(pl.mission.step).toBe('semer'); // encore recherché
    pl.wanted = pl.heat = 0;
    g.run(2);
    expect(pl.story.done.p2).toBe(true);
  });

  it('rate si on la colle ou si on la perd', () => {
    const pl = g.start('p2');
    shadow(pl, 'lorgnon', -40, 0, () => !pl.mission);
    expect(pl.story.done.p2).toBeUndefined();
    expect(pl.talk.map((t) => t.text).join()).toMatch(/police des polices/);
    g.restart(pl, 'p2');
    shadow(pl, 'lorgnon', -330, 0, () => pl.mission?.step === 'filer');
    g.goto(pl, { x: pl.x - 1500, y: pl.y });
    g.run(9 * 60);
    expect(pl.mission).toBeNull();
    expect(g.actors()).toEqual([]);
  });

  it('à deux : l équipier suit et touche la moitié', () => {
    const lead = g.start('p2');
    const mate = g.join('p2', lead);
    const money = mate.money;
    tailOnFoot(lead);
    Object.assign(g.actor('c5'), { hp: 50, lastHitBy: mate });
    g.run(2);
    g.goto(mate, g.actor('dossier'));
    g.hold(mate, 50);
    expect(lead.mission.step).toBe('semer');
    for (const pl of [lead, mate]) {
      pl.wanted = pl.heat = 0;
      g.goto(pl, { x: pl.x + 1800, y: pl.y });
    }
    g.run(2);
    expect(mate.story.done.p2).toBe(true);
    expect(mate.money - money).toBeGreaterThanOrEqual(2000);
  });
});
