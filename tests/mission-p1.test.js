// P1, la tournée des étrennes : négocier ou racketter, seul ou à deux, et les échecs.
import { beforeEach, describe, expect, it } from 'vitest';
import { setup } from './helpers/pastis.js';

let g;
beforeEach(async () => {
  g = await setup();
});

const CLOSE = { grec: 'Sandwich-Frites', tabac: 'Le Narval', caviste: "Le Pinard d'Or" };

/** Va à la boutique `word`, maintient E, puis répond. */
function visit(pl, word, answer) {
  g.goto(pl, g.shop(word));
  g.hold(pl, 50);
  if (answer) g.choose(pl, answer);
}

describe('mission p1 : la tournée des étrennes', { timeout: 60_000 }, () => {
  it('se réussit en négociant, les compléments retenus sur la prime', () => {
    const pl = g.start('p1');
    const money = pl.money;
    expect(pl.mission).toMatchObject({ step: 'v1', n: 1, total: 4 });
    visit(pl, CLOSE.grec);
    expect(pl.choice.options.map((o) => o.id)).toEqual(['force', 'nego']);
    g.choose(pl, 'nego');
    visit(pl, CLOSE.tabac, 'tournee');
    visit(pl, CLOSE.caviste, 'part');
    expect(pl.mission.step).toBe('rapporter');
    g.goto(pl, g.pastis.at);
    g.hold(pl, 50);
    expect(pl.story.done.p1).toBe(true);
    expect(pl.money - money).toBe(2000 - 250 - 200 - 500);
    expect(pl.wanted).toBe(0);
    expect(g.actors()).toEqual([]);
  });

  it('se réussit en force : arme au poing, bagarre aux poings et fusillade', () => {
    const pl = g.start('p1');
    Object.assign(pl, { owned: { fists: true, pistol: true }, ammo: { ...pl.ammo, pistol: 30 } });
    const money = pl.money;
    visit(pl, CLOSE.tabac, 'force');
    expect(pl.weapon).toBe('pistol');
    expect(pl.wanted).toBe(2);
    pl.wanted = pl.heat = 0;
    visit(pl, CLOSE.grec, 'cogner');
    expect(pl.mission.step).toBe('bagarre');
    g.fight(pl);
    expect(pl.over).toBeNull();
    pl.hp = 100;
    visit(pl, CLOSE.caviste, 'feu');
    expect(pl.mission.step).toBe('fusillade');
    g.fight(pl);
    expect(pl.over).toBeNull();
    g.goto(pl, g.pastis.at);
    g.hold(pl, 50);
    expect(pl.money - money).toBe(2000);
    expect(g.actors()).toEqual([]);
  });

  it('frapper avant de répondre lance la bagarre, et le temps écoulé rate la mission', () => {
    const pl = g.start('p1');
    visit(pl, CLOSE.grec, 'nego');
    visit(pl, CLOSE.tabac);
    const thug = g.actor('bras0');
    thug.actor.hit(thug, 10, 0, 0, 'fist', 0, pl);
    g.run(2);
    expect(pl.mission.step).toBe('bagarre');
    g.expire();
    expect(pl.mission).toBeNull();
    expect(pl.story.done.p1).toBeUndefined();
    expect(pl.talk.at(-1).text).toMatch(/Pornichet/);
    expect(g.actors()).toEqual([]);
  });

  it('à deux : l équipier touche la moitié', () => {
    const lead = g.start('p1');
    const mate = g.join('p1', lead);
    const [a, b] = [lead.money, mate.money];
    visit(lead, CLOSE.grec, 'nego');
    visit(lead, CLOSE.tabac, 'tournee');
    visit(lead, CLOSE.caviste, 'part');
    expect(mate.mission.step).toBe('rapporter');
    g.goto(lead, g.pastis.at);
    g.goto(mate, g.pastis.at);
    g.hold(lead, 50);
    expect(lead.money - a).toBe(1050);
    expect(mate.money - b).toBe(525);
    expect(mate.story.done.p1).toBe(true);
  });
});
