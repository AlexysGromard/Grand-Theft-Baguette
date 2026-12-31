// J2, décongélation : en douce ou au camion, l'évacuation des preuves et le jeu à deux.
import { describe, expect, it } from 'vitest';
import { josianeWorld } from './josiane-world.js';

const GATE_SIDE = { x: 2794, y: 460 };
const PALETTES = { x: 2625, y: 466 };
const COLD = { x: 2716, y: 456 };
const FAR = { x: 3700, y: 700 };
const GUARDS = ['vig1', 'vig2', 'vig3'];

async function started(players = 1) {
  const w = await josianeWorld();
  const team = ['A', 'B'].slice(0, players).map((n) => w.join(n));
  const [pl] = team;
  for (const p of team) p.story.done.j1 = true;
  w.run(5);
  expect(w.act(pl, 'start', 'j2')).toBe(true);
  if (players > 1) expect(w.act(team[1], 'join', 'j2')).toBe(true);
  return { w, pl, team, m: w.S.runs[0].m };
}
/** Les vigiles regardent ailleurs : on les retire pour jouer l'enchaînement. */
const noGuards = (m) => GUARDS.forEach((k) => m.remove(k));
function photoAndCold(w, pl) {
  w.hold(pl, PALETTES, 160);
  expect(pl.mission.step).toBe('froid');
  expect(pl.carry).toBe('dossier'); // les autres voient le dossier de preuves
  w.hold(pl, COLD, 190);
  expect(pl.mission.step).toBe('sortir');
}

describe('J2, décongélation', { timeout: 60_000 }, () => {
  it('en douce par le portail : la photo, le froid, la sortie et la prime de discrétion', async () => {
    const { w, pl, m } = await started();
    pl.look = 'bleu';
    noGuards(m);
    w.hold(pl, GATE_SIDE, 190);
    expect(w.actor('porte1')).toBe(null);
    w.at(pl, { x: 2700, y: 460 });
    w.run(2);
    expect(pl.mission.step).toBe('photo');
    photoAndCold(w, pl);
    m.remove('vig4');
    m.remove('vig5');
    const money = pl.money;
    w.at(pl, FAR);
    w.run(2);
    expect(w.S.runs).toEqual([]);
    expect(pl.money - money).toBe(3000);
  });

  it('au camion : le portail vole, l’alarme sonne, et la mission réussit sans bonus', async () => {
    const { w, pl, m } = await started();
    const truck = w.actor('camion').car;
    w.enter(pl, truck);
    // en ligne, c'est le navigateur qui conduit : on fait avancer le camion à sa vitesse de pointe
    for (let i = 0; i < 120 && w.actor('porte2')?.alive; i++) {
      Object.assign(truck, { x: truck.x - 5, vx: -5, fwd: 5 });
      w.run(1);
    }
    expect(w.actor('porte2').alive).toBe(false);
    w.run(2);
    expect(w.said(pl, 'rénovation participative')).toBe(true);
    noGuards(m);
    m.vars.alarm = true;
    w.vehicleAction(pl);
    pl.hp = 100;
    w.at(pl, { x: 2700, y: 460 });
    w.run(2);
    expect(pl.mission.step).toBe('photo');
    photoAndCold(w, pl);
    expect(w.actor('vigchef')).toBeTruthy();
    for (const k of ['vigchef', 'vig4']) m.remove(k);
    const money = pl.money;
    w.at(pl, FAR);
    w.run(2);
    expect(pl.story.done.j2).toBe(true);
    expect(pl.money - money).toBe(2500);
  });

  /** Se montre au vigile du portail jusqu'à ce qu'il donne l'alerte. */
  function getSeen(w, pl, m) {
    const guard = w.actor('vig2');
    w.at(pl, { x: guard.x - 60, y: guard.y });
    for (let i = 0; i < 40 && !m.vars.alarm; i++) w.run(30);
    expect(m.vars.alarm).toBe(true);
    noGuards(m);
    pl.hp = 100;
    pl.wanted = 0;
    w.at(pl, FAR);
    w.run(2);
  }

  it('repéré avant la photo, le camion chargé part et les preuves arrivent à Rungis', async () => {
    const { w, pl, m } = await started();
    getSeen(w, pl, m);
    expect(pl.mission.gauge.label).toBe('Chargement');
    w.run(21 * 60);
    expect(w.actor('palette1')).toBe(null);
    expect(pl.mission).toMatchObject({ step: 'poursuite', target: { label: 'Camion PainPain' } });
    // on ne le poursuit pas : au bout de sa route (testée à part), les preuves sont perdues
    const truck = w.actor('evac').car,
      end = truck.actor.path.at(-1);
    truck.actor.i = truck.actor.path.length - 1;
    Object.assign(truck, { x: end.x, y: end.y - 20 });
    w.run(60);
    expect(w.S.runs).toEqual([]);
    expect(w.said(pl, 'À Rungis')).toBe(true);
    expect(pl.story.done.j2).toBeUndefined();
  });

  it('barrer la route au camion finit par le caler, malgré ses marches arrière', async () => {
    const { w, pl, m } = await started();
    getSeen(w, pl, m);
    w.run(30 * 60);
    const { car } = w.actor('evac');
    for (let i = 0; i < 40 * 60 && !m.vars.stopped; i++) {
      const d = car.m.l / 2 + 14;
      Object.assign(pl, { x: car.x + Math.cos(car.a) * d, y: car.y + Math.sin(car.a) * d, hp: 100 });
      pl.wanted = 0;
      w.run(1);
    }
    expect(m.vars.stopped).toBe(true);
  });

  it('repéré tard à l’étape photo, la poursuite repart avec son propre temps', async () => {
    const { w, pl, m } = await started();
    w.at(pl, { x: 2700, y: 460 });
    w.run(2);
    expect(pl.mission.step).toBe('photo');
    w.S.runs[0].time = 30 * 60; // il ne reste que 30 s pour la photo
    getSeen(w, pl, m);
    w.run(21 * 60);
    expect(pl.mission.step).toBe('poursuite');
    expect(pl.mission.time).toBeGreaterThan(2 * 60 * 60);
  });

  it('le camion rattrapé et cabossé cale : la photo à l’arrière suffit', async () => {
    const { w, pl, m } = await started();
    getSeen(w, pl, m);
    w.run(30 * 60);
    const truck = w.actor('evac').car;
    truck.hp = 40;
    w.run(120);
    expect(m.vars.stopped).toBe(true);
    const at = pl.mission.target,
      money = pl.money;
    pl.wanted = 1;
    w.hold(pl, at, 160);
    expect(pl.story.done.j2).toBe(true);
    expect(pl.money - money).toBe(2500);
    expect(pl.wanted).toBe(0); // avec les preuves, la police lâche l'affaire
  });

  it('à deux : l’un photographie, l’autre coupe le froid, chacun est payé', async () => {
    const { w, pl, team, m } = await started(2);
    const [, b] = team;
    noGuards(m);
    w.at(b, { x: 2700, y: 460 });
    w.run(2);
    w.hold(b, PALETTES, 160);
    w.hold(pl, COLD, 190);
    expect(pl.mission.step).toBe('sortir');
    m.remove('vig4');
    m.remove('vig5');
    const [ma, mb] = [pl.money, b.money];
    w.at(pl, FAR);
    w.at(b, FAR);
    w.run(2);
    expect([pl.money - ma, b.money - mb]).toEqual([3000, 1500]);
  });
});
