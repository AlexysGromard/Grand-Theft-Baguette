// J1, la fournée de 6 h : chaque façon de réussir, les échecs et le jeu à deux.
import { describe, expect, it } from 'vitest';
import { CLIENTS } from '../src/missions/josiane/j1.js';
import { josianeWorld } from './josiane-world.js';

async function started(players = 1) {
  const w = await josianeWorld();
  const team = ['A', 'B'].slice(0, players).map((n) => w.join(n));
  const [pl] = team;
  w.run(5);
  expect(w.act(pl, 'start', 'j1')).toBe(true);
  if (players > 1) expect(w.act(team[1], 'join', 'j1')).toBe(true);
  return { w, pl, team };
}
function load(w, pl) {
  const moby = w.actor('moby');
  w.hold(pl, moby, 100);
  expect(pl.mission.step).toBe('pichon');
  w.enter(pl, moby.car);
  expect(pl.car).toBe(moby.car);
}
/** Arrive à mobylette devant chez le client, descend et livre ; `who` : le livreur à pied. */
function deliver(w, pl, client, who = pl) {
  w.at(pl, CLIENTS[client].curb);
  if (pl.car) w.vehicleAction(pl);
  w.hold(who, CLIENTS[client], 60);
  if (w.S.runs.length && pl.car !== w.actor('moby').car) w.enter(pl, w.actor('moby').car);
}
/** Les scooters PainPain à terre : leur scooter encaisse. */
function crash(w) {
  for (const key of ['scoot1', 'scoot2']) w.actor(key).car.hp = 10;
  w.run(5);
}

describe('J1, la fournée de 6 h', { timeout: 60_000 }, () => {
  it('scooters couchés et gros bras payés en pain : réussie', async () => {
    const { w, pl } = await started();
    load(w, pl);
    expect(pl.owned.baguette).toBe(true); // prêtée le temps de la mission
    expect(pl.bagDur).toBe(15); // et neuve : à zéro, elle cassait au premier coup
    deliver(w, pl, 'pichon');
    expect(pl.mission.step).toBe('bertrand');
    expect(w.actor('scoot1')).toBeTruthy();
    crash(w);
    expect(w.said(pl, 'Couchés')).toBe(true);
    deliver(w, pl, 'bertrand');
    expect(pl.mission.step).toBe('roger');
    w.vehicleAction(pl);
    w.at(pl, { x: CLIENTS.roger.x, y: CLIENTS.roger.y - 260 });
    w.run(5);
    expect(pl.choice.options.map((o) => o.id)).toEqual(['offrir', 'baston']);
    w.choose(pl, 'offrir');
    const money = pl.money;
    w.at(pl.car || pl, CLIENTS.roger.curb);
    w.enter(pl, w.actor('moby').car);
    deliver(w, pl, 'roger');
    expect(w.S.runs).toEqual([]);
    expect(pl.story.done.j1).toBe(true);
    expect(pl.money - money).toBe(900);
    expect(pl.owned.baguette).toBeFalsy();
    expect(w.said(pl, 'gorilles')).toBe(true);
  });

  it('scooters semés et gros bras au tapis : réussie', async () => {
    const { w, pl } = await started();
    load(w, pl);
    deliver(w, pl, 'pichon');
    for (const key of ['scoot1', 'scoot2']) Object.assign(w.actor(key).car, { x: 8000, y: 8000 });
    w.run(250);
    expect(w.actor('scoot1')).toBe(null);
    expect(w.said(pl, 'Semés')).toBe(true);
    deliver(w, pl, 'bertrand');
    w.vehicleAction(pl);
    w.at(pl, { x: CLIENTS.roger.x, y: CLIENTS.roger.y - 260 });
    w.run(5);
    w.choose(pl, 'baston');
    // tant qu'un gros bras tient la porte, pas de livraison
    w.enter(pl, w.actor('moby').car);
    w.at(pl, CLIENTS.roger.curb);
    w.vehicleAction(pl);
    w.at(pl, CLIENTS.roger);
    w.run(2);
    expect(pl.mission.use).toBe(null);
    for (const k of ['gros1', 'gros2']) w.S.runs[0].m.order(k, { hp: 0 });
    pl.hp = 100;
    w.hold(pl, CLIENTS.roger, 60);
    expect(pl.story.done.j1).toBe(true);
    expect(w.said(pl, 'pas rattrapé')).toBe(true);
  });

  it('les scooters surgissent assez près pour rattraper, et ne sont pas semés à pied', async () => {
    const { w, pl } = await started();
    load(w, pl);
    w.at(pl, CLIENTS.pichon.curb);
    w.vehicleAction(pl);
    w.hold(pl, CLIENTS.pichon, 60);
    const away = () => ['scoot1', 'scoot2'].map((k) => Math.hypot(w.actor(k).x - pl.x, w.actor(k).y - pl.y));
    for (const d of away()) expect(d).toBeGreaterThan(250);
    for (const d of away()) expect(d).toBeLessThan(950);
    // à pied, même loin d'eux, on ne les a pas semés
    for (const key of ['scoot1', 'scoot2']) Object.assign(w.actor(key).car, { x: 8000, y: 8000 });
    w.run(400);
    expect(w.S.runs[0].vars.chase).toBe('on');
  });

  it('une baguette casse pendant le choix : l’offre ne fait plus perdre', async () => {
    const { w, pl } = await started();
    load(w, pl);
    deliver(w, pl, 'pichon');
    crash(w);
    deliver(w, pl, 'bertrand');
    w.S.runs[0].vars.bread = 4;
    w.vehicleAction(pl);
    w.at(pl, { x: CLIENTS.roger.x, y: CLIENTS.roger.y - 260 });
    w.run(5);
    w.S.runs[0].vars.bread = 3;
    w.choose(pl, 'offrir');
    w.run(5);
    expect(pl.mission?.step).toBe('roger');
    expect(w.S.runs[0].vars).toMatchObject({ bread: 3, goons: 'baston' });
  });

  it('les coups de scooter cassent des baguettes, même sans gros choc', async () => {
    const { w, pl } = await started();
    load(w, pl);
    deliver(w, pl, 'pichon');
    // arrêté sur la mobylette : les scooters viennent lui donner des coups de 2 PV
    for (let i = 0; i < 40 && w.S.runs[0]?.vars.bread === 6; i++) w.run(60);
    expect(w.S.runs[0].vars.bread).toBeLessThan(6);
  });

  it('la caisse secouée finit en miettes, et la mission échoue sans rien bloquer', async () => {
    const { w, pl } = await started();
    load(w, pl);
    for (let i = 0; i < 5; i++) {
      w.S.runs[0].vars.shock = 0; // le répit entre deux baguettes cassées est passé
      w.actor('moby').car.hp -= 10;
      w.run(5);
    }
    expect(w.S.runs).toEqual([]);
    expect(pl.mission).toBe(null);
    expect(w.said(pl, 'Des miettes !')).toBe(true);
    expect(pl.story.cd.j1).toBeGreaterThan(0);
  });

  it('le pain refroidit si le premier client attend trop', async () => {
    const { w, pl } = await started();
    load(w, pl);
    expect(w.S.runs[0].time).toBeGreaterThan(80 * 60);
    w.S.runs[0].time = 30;
    w.run(40);
    expect(w.S.runs).toEqual([]);
    expect(w.said(pl, 'Pain froid')).toBe(true);
  });

  it('à deux : l’équipier livre, et touche la moitié', async () => {
    const { w, pl, team } = await started(2);
    const [, b] = team;
    load(w, pl);
    deliver(w, pl, 'pichon', b);
    expect(b.mission.step).toBe('bertrand');
    crash(w);
    deliver(w, pl, 'bertrand', b);
    for (const k of ['gros1', 'gros2']) w.S.runs[0].m.order(k, { hp: 0 });
    const [ma, mb] = [pl.money, b.money];
    deliver(w, pl, 'roger', b);
    expect([pl.money - ma, b.money - mb]).toEqual([900, 450]);
    expect(b.story.done.j1).toBe(true);
  });
});
