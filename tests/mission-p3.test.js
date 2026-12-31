// P3, témoin à décharge : le lieu décide (docks ou préfecture), l'embuscade, la mort du témoin, la reprise, à deux.
import { beforeEach, describe, expect, it } from 'vitest';
import { setup } from './helpers/pastis.js';

let g;
beforeEach(async () => {
  g = await setup();
});

const gege = () => g.actor('gege');
/** Déplace la voiture de `pl` (et donc ses passagers) en `at`, à l'arrêt. */
function drive(pl, at) {
  Object.assign(pl.car, { x: at.x, y: at.y, vx: 0, vy: 0, fwd: 0 });
  Object.assign(pl, { x: at.x, y: at.y });
  g.run(3);
}
/** Prend la 2CV et attend que Gégé monte. */
function board(pl) {
  g.goto(pl, g.actor('deuche'));
  g.world.carAction(pl, true);
  g.run(5 * 60);
  expect(gege().state).toBe('ride');
}
/** Va chercher Gégé, puis passe l'embuscade jusqu'à l'appel de Pastis. */
function toCall(pl) {
  g.goto(pl, gege());
  g.run(3);
  expect(pl.mission.step).toBe('planque');
  board(pl);
  const planque = pl.mission.target;
  drive(pl, { x: pl.x - 1200, y: pl.y });
  expect(pl.mission.step).toBe('embuscade');
  expect(g.S.peds.filter((p) => p.actor?.key.startsWith('truand'))).toHaveLength(3);
  // on force le passage, sans encore arriver
  drive(pl, { x: planque.x - 500, y: planque.y - 40 });
  g.run(4 * 60);
  expect(pl.mission.step).toBe('abri');
  drive(pl, { x: planque.x, y: planque.y - 40 });
  expect(pl.mission.step).toBe('choisir');
  return planque;
}
/** Gare la voiture à `at`, descend avec Gégé et maintient E. */
function handOver(pl, at) {
  drive(pl, at);
  g.world.carAction(pl, false);
  g.goto(pl, at);
  g.run(60);
  g.hold(pl, 70);
}
const places = () => {
  const lorgnon = g.actor('lorgnon'),
    client = g.actor('client0');
  return { pref: { x: lorgnon.x, y: lorgnon.y }, docks: { x: client.x - 40, y: client.y + 30 } };
};

describe('mission p3 : témoin à décharge', { timeout: 200_000 }, () => {
  it('conduit à la préfecture : Gégé sauvé, casier effacé, puis la vengeance', () => {
    const pl = g.start('p3');
    const money = pl.money;
    expect(pl.owned.pistol).toBe(true);
    toCall(pl);
    pl.wanted = 2;
    handOver(pl, places().pref);
    expect(pl.mission.step).toBe('vengeance');
    expect(pl.wanted).toBe(0);
    expect(gege()).toBeUndefined();
    // ils partent de loin : filer avant de les avoir vus ne suffit pas
    g.run(3 * 60);
    g.goto(pl, { x: pl.x - 1800, y: pl.y });
    g.run(5);
    expect(pl.mission.step).toBe('vengeance');
    // rattrapé, puis semé
    g.goto(pl, { x: g.actor('vcar0').x + 300, y: g.actor('vcar0').y });
    g.run(2);
    g.goto(pl, { x: pl.x - 1800, y: pl.y });
    g.run(5);
    expect(pl.story.done.p3).toBe(true);
    expect(pl.story.flags.gege).toBe('sauve');
    expect(pl.money - money).toBeGreaterThanOrEqual(6000);
    expect(pl.money - money).toBeLessThan(6200);
    expect(g.actors()).toEqual([]);
  });

  it('seul, une Clio ; à deux, une chacun ; à la reprise, une 2CV attend tout près', () => {
    const clios = () => g.actors().filter((e) => e.actor.key.startsWith('vcar')).length;
    const pl = g.start('p3');
    toCall(pl);
    handOver(pl, places().pref);
    expect(clios()).toBe(1);
    g.expire();
    expect(pl.mission).toBeNull();
    g.restart(pl, 'p3');
    expect(pl.mission.step).toBe('vengeance');
    expect(Math.hypot(g.actor('deuche').x - pl.x, g.actor('deuche').y - pl.y)).toBeLessThan(400);
    g.expire();
    const lead = g.start('p3');
    g.join('p3', lead);
    toCall(lead);
    handOver(lead, places().pref);
    expect(clios()).toBe(2);
  });

  it('l embuscade ne se passe pas en repartant en sens inverse', () => {
    const pl = g.start('p3');
    g.goto(pl, gege());
    g.run(3);
    board(pl);
    drive(pl, { x: pl.x - 1200, y: pl.y });
    expect(pl.mission.step).toBe('embuscade');
    drive(pl, { x: pl.x + 1500, y: pl.y });
    g.run(5 * 60);
    expect(pl.mission?.step).toBe('embuscade');
  });

  it('conduit aux docks : la prime pleine et la police', () => {
    const pl = g.start('p3');
    const money = pl.money;
    toCall(pl);
    handOver(pl, places().docks);
    expect(pl.mission.step).toBe('fuite');
    expect(pl.wanted).toBe(3);
    g.run(2 * 60);
    pl.wanted = pl.heat = 0;
    g.run(3);
    expect(pl.story.flags.gege).toBe('livre');
    expect(pl.money - money).toBeGreaterThanOrEqual(9000);
    expect(pl.money - money).toBeLessThan(9200);
    expect(g.actors()).toEqual([]);
  });

  it('rate si Gégé tombe ; après l appel, on reprend à l appel', () => {
    const pl = g.start('p3');
    const planque = toCall(pl);
    Object.assign(gege(), { hp: 0, state: 'dead' });
    g.run(3);
    expect(pl.mission).toBeNull();
    expect(pl.story.flags.gege).toBeUndefined();
    expect(pl.talk.at(-1).text).toMatch(/Gégé est tombé/);
    expect(g.actors()).toEqual([]);
    g.world.carAction(pl, false);
    g.restart(pl, 'p3');
    expect(pl.mission.step).toBe('choisir');
    // Gégé attend devant la planque, pas chez lui, et l'objectif mène à lui avant les docks
    expect(Math.hypot(gege().x - planque.x, gege().y - planque.y)).toBeLessThan(40);
    expect(pl.mission.text).toBe('Reprends Gégé devant la planque');
    expect(pl.mission.target).toMatchObject({ x: planque.x, y: planque.y, label: 'Gégé' });
    g.goto(pl, gege());
    g.run(3);
    expect(pl.mission.target.label).toBe('Docks (Pastis)');
    board(pl);
    handOver(pl, places().docks);
    expect(pl.mission.step).toBe('fuite');
  });

  it('à deux : les deux gardent le choix', () => {
    const lead = g.start('p3');
    const mate = g.join('p3', lead);
    const money = mate.money;
    toCall(lead);
    handOver(lead, places().docks);
    expect(mate.wanted).toBe(3);
    for (const pl of [lead, mate]) pl.wanted = pl.heat = 0;
    g.run(2 * 60);
    expect([lead.story.flags.gege, mate.story.flags.gege]).toEqual(['livre', 'livre']);
    expect(mate.money - money).toBeGreaterThanOrEqual(4500);
  });
});
