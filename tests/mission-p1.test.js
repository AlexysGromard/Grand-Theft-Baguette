// P1, la tournée des étrennes : braquer ou négocier, l'ordre des visites, l'échec et la reprise, à deux.
import { beforeEach, describe, expect, it } from 'vitest';
import { setup } from './helpers/pastis.js';

let g;
beforeEach(async () => {
  g = await setup();
});

const WORDS = { grec: 'Sandwich-Frites', tabac: 'Le Narval', caviste: "Le Pinard d'Or" };
const keeper = () => g.actor('shop');
const talkAt = () => g.S.runs[0].m.vars.shop;

/** Arrive devant la boutique, ce qui lance l'accueil. */
function arrive(pl, id) {
  const d = g.shop(WORDS[id]);
  g.goto(pl, { x: d.x - 20, y: d.y });
  g.run(3);
  expect(talkAt()).toBe(id);
}
/** E devant le commerçant : il demande un service. */
function talk(pl, id) {
  arrive(pl, id);
  g.goto(pl, keeper());
  g.hold(pl, 30);
}
/** Braque le commerçant jusqu'au bout, en se défendant à l'occasion. */
function threaten(pl, id) {
  arrive(pl, id);
  const k = { x: keeper().x, y: keeper().y };
  g.goto(pl, { x: k.x - 60, y: k.y });
  for (let t = 0; t < 8 * 60 && pl.mission.step.startsWith('accueil'); t++) {
    g.aim(pl, k);
    pl.hp = 100;
    g.run(1);
  }
  g.aim(pl);
}
/** Rend le service demandé. */
function serve(pl) {
  if (g.actor('voleur')) {
    const v = g.actor('voleur');
    g.goto(pl, v);
    g.run(3);
  } else {
    pl.weapon = 'pistol';
    g.run(60 * 3, () => void (pl.hp = 100));
    g.fight(pl);
  }
  pl.hp = 100;
}
function handOver(pl) {
  expect(pl.mission.step).toBe('rapporter');
  g.goto(pl, g.pastis.at);
  g.hold(pl, 50);
}

describe('mission p1 : la tournée des étrennes', { timeout: 120_000 }, () => {
  it('se réussit en parlant : bagarre, poursuite, fusillade, et il manque une part', () => {
    const pl = g.start('p1');
    const money = pl.money;
    expect(pl.owned.pistol).toBe(true); // l'arme de service prêtée
    talk(pl, 'grec');
    expect(pl.mission.step).toBe('action1');
    serve(pl);
    talk(pl, 'tabac');
    expect(g.actor('voleur')).toBeDefined();
    serve(pl);
    talk(pl, 'caviste');
    expect(g.actors().filter((e) => e.actor.key.startsWith('moretti'))).toHaveLength(3); // à la troisième visite, ils viennent à trois
    serve(pl);
    handOver(pl);
    expect(pl.story.done.p1).toBe(true);
    expect(pl.money - money).toBeGreaterThanOrEqual(2000 - 600);
    expect(pl.money - money).toBeLessThan(1600);
    expect(pl.owned.pistol).toBeFalsy();
    expect(g.actors()).toEqual([]);
  });

  it('se réussit arme braquée : plein tarif, l alarme et le fusil, la police', () => {
    const pl = g.start('p1');
    const money = pl.money;
    threaten(pl, 'grec');
    expect(pl.mission.step).toBe('v2');
    expect(pl.wanted).toBe(1);
    pl.wanted = pl.heat = 0;
    // prévenue, la buraliste déclenche l'alarme
    threaten(pl, 'tabac');
    expect(pl.wanted).toBeGreaterThanOrEqual(2);
    expect(pl.mission.step).toBe('v3');
    pl.wanted = pl.heat = 0;
    threaten(pl, 'caviste');
    expect(pl.mission.step).toBe('action3'); // il sort le fusil
    serve(pl);
    pl.wanted = pl.heat = 0;
    handOver(pl);
    expect(pl.money - money).toBeGreaterThanOrEqual(2000);
  });

  it('accueille selon le commerçant et l ordre : la première visite au tabac ne déclenche rien', () => {
    const pl = g.start('p1');
    arrive(pl, 'tabac');
    g.goto(pl, { x: keeper().x - 60, y: keeper().y });
    g.aim(pl, keeper());
    g.run(30);
    expect(pl.wanted).toBe(0);
    expect(g.actor('mari')).toBeUndefined();
  });

  it('regarder le caviste arme en main ne braque pas (vue du dessus) ; on peut lui parler', () => {
    const pl = g.start('p1');
    arrive(pl, 'caviste');
    pl.weapon = 'pistol';
    g.goto(pl, { x: keeper().x - 40, y: keeper().y });
    // en vue du dessus, le personnage suit la souris : cmd.look est toujours vrai
    Object.assign(pl.cmd, { look: true, lookX: keeper().x, lookY: keeper().y });
    g.run(60);
    expect(g.actor('cav0')).toBeUndefined();
    g.hold(pl, 30);
    expect(pl.mission.step).toBe('action1');
    expect(g.actor('moretti0')).toBeDefined();
  });

  it('un coup presse le commerçant sans remplacer le braquage', () => {
    const pl = g.start('p1');
    arrive(pl, 'grec');
    g.goto(pl, { x: keeper().x - 200, y: keeper().y });
    keeper().hp -= 5;
    g.run(2);
    expect(pl.mission.step).toBe('accueil1');
    expect(g.S.runs[0].m.vars.aim).toBeCloseTo(0.3, 1);
  });

  it('au tabac, elle ne reste pas en double une fois le voleur lancé', () => {
    const pl = g.start('p1');
    talk(pl, 'tabac');
    expect(g.actor('voleur')).toBeDefined();
    expect(keeper()).toBeUndefined();
  });

  it('en ligne, le serveur ne braque que si le navigateur tient la visée', () => {
    const pl = g.start('p1');
    arrive(pl, 'caviste');
    g.goto(pl, { x: keeper().x - 60, y: keeper().y });
    pl.a = 0;
    const msg = { aim: 60, up: null, fire: false, use: false, weapon: 'pistol' };
    g.world.commandFromClient(pl, { ...msg, aimHeld: false });
    g.run(60);
    expect(pl.mission.step).toBe('accueil1');
    g.world.commandFromClient(pl, { ...msg, aimHeld: true });
    g.run(60);
    expect(pl.mission.step).toBe('action1'); // le fusil sort
  });

  it('rate au temps, puis reprend à la visite suivante', () => {
    const pl = g.start('p1');
    threaten(pl, 'grec');
    pl.wanted = pl.heat = 0;
    g.expire();
    expect(pl.mission).toBeNull();
    expect(pl.talk.at(-1).text).toMatch(/facteur/);
    expect(g.actors()).toEqual([]);
    g.restart(pl, 'p1');
    expect(pl.mission).toMatchObject({ step: 'v2', n: 2 });
    arrive(pl, 'tabac');
    expect(pl.mission.step).toBe('accueil2');
  });

  it('à deux : l équipier reçoit l arme et la moitié', () => {
    const lead = g.start('p1');
    const mate = g.join('p1', lead);
    expect(mate.owned.pistol).toBe(true);
    const [a, b] = [lead.money, mate.money];
    // l'équipier attend à l'écart (au milieu de la bagarre, il paierait l'hôpital)
    g.goto(mate, g.pastis.at);
    for (const id of ['grec', 'tabac', 'caviste']) {
      talk(lead, id);
      serve(lead);
    }
    handOver(lead);
    expect(lead.money - a).toBeGreaterThanOrEqual(1400);
    expect(mate.money - b).toBeGreaterThanOrEqual(700);
    expect(mate.money - b).toBeLessThan(800);
    expect(mate.story.done.p1).toBe(true);
    expect(mate.owned.pistol).toBeFalsy();
  });
});
