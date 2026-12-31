// J3, le concours : Josiane en voiture, Théo suivi ou percuté, les échecs et le jeu à deux.
import { describe, expect, it } from 'vitest';
import { josianeWorld } from './josiane-world.js';

const OPERA = { x: 2768, y: 3092 };
const JURY = { x: 2768, y: 3052 };

/** La mission lancée, Josiane montée dans la voiture. */
async function aboard(players = 1) {
  const w = await josianeWorld();
  const team = ['A', 'B'].slice(0, players).map((n) => w.join(n));
  const [pl] = team;
  for (const p of team) Object.assign(p.story.done, { j1: true, j2: true });
  w.run(5);
  expect(w.act(pl, 'start', 'j3')).toBe(true);
  if (players > 1) expect(w.act(team[1], 'join', 'j3')).toBe(true);
  const m = w.S.runs[0].m;
  w.enter(pl, w.actor('clio').car);
  for (let i = 0; i < 100 && pl.mission.step === 'monter'; i++) w.run(30);
  expect(pl.mission.step).toBe('route');
  return { w, pl, team, m };
}
/** Jusqu'à l'Opéra : les fourgons surgissent, puis restent loin derrière. */
function toOpera(w, pl) {
  w.run(5 * 60 + 30);
  expect(w.actor('fourgon1')).toBeTruthy();
  for (const key of ['fourgon1', 'fourgon2']) Object.assign(w.actor(key).car, { x: 8800, y: 8800 });
  w.run(260);
  expect(w.said(pl, 'Semés')).toBe(true);
  w.at(pl, OPERA);
  w.run(5);
  expect(pl.mission.step).toBe('theo');
}
function knockTheo(w, pl) {
  w.actor('theo').car.hp = 5;
  w.run(5);
  expect(pl.mission.step).toBe('reprendre');
}
/** Descend, ramasse le sac et revient à pied devant le jury, Josiane avec soi. */
function bringBread(w, pl, who = pl) {
  if (pl.car) w.vehicleAction(pl);
  const sac = w.actor('sac');
  w.hold(who, { x: sac.x, y: sac.y - 16 }, 70);
  expect(pl.mission.step).toBe('jury');
  w.enter(pl, w.actor('clio').car);
  w.run(200);
  w.at(pl, OPERA);
  w.run(5);
  w.vehicleAction(pl);
  w.run(120);
}

describe('J3, le concours', { timeout: 90_000 }, () => {
  it('percuter Théo : baguette cabossée, les photos de Saint-Ouen sauvent le concours', async () => {
    const { w, pl } = await aboard();
    toOpera(w, pl);
    knockTheo(w, pl);
    bringBread(w, pl);
    const money = pl.money;
    w.hold(pl, JURY, 70);
    expect(w.S.runs).toEqual([]);
    expect(pl.money - money).toBe(6000);
    expect(w.said(pl, 'toute cabossée')).toBe(true);
  });

  it('frapper le maire avant de présenter la baguette : le verdict change, avec une étoile', async () => {
    const { w, pl } = await aboard();
    toOpera(w, pl);
    knockTheo(w, pl);
    bringBread(w, pl);
    w.S.peds.find((p) => p.actor?.key === 'maire').hp -= 20;
    w.hold(pl, JURY, 70);
    expect(pl.wanted).toBeGreaterThan(0);
    expect(w.said(pl, 'On frappe un élu')).toBe(true);
  });

  it('suivre Théo de loin jusqu’à sa planque : baguette intacte, unanimité', async () => {
    const { w, pl, m } = await aboard();
    toOpera(w, pl);
    for (let i = 0; i < 120 && pl.mission.step === 'theo'; i++) {
      const t = w.actor('theo');
      w.at(pl, { x: t.x, y: t.y + 420 });
      w.run(60);
    }
    expect(m.vars.method).toBe('suivi');
    for (let i = 0; i < 20 && w.actor('theo_pied'); i++) w.run(60);
    pl.hp = 100;
    bringBread(w, pl);
    w.hold(pl, JURY, 70);
    expect(pl.story.done.j3).toBe(true);
    expect(w.said(pl, 'Unanimité')).toBe(true);
  });

  it('les fourgons surgissent près de la voiture, et ne se sèment pas à pied', async () => {
    const { w, pl, m } = await aboard();
    w.run(125);
    for (const k of ['fourgon1', 'fourgon2'])
      expect(Math.hypot(w.actor(k).x - pl.car.x, w.actor(k).y - pl.car.y)).toBeLessThan(950);
    w.vehicleAction(pl);
    for (const key of ['fourgon1', 'fourgon2']) Object.assign(w.actor(key).car, { x: 8800, y: 8800 });
    w.run(400);
    expect(m.vars.vans).toBe('on');
  });

  it('laisser filer Théo sans le suivre ne donne pas la meilleure fin', async () => {
    const { w, pl, m } = await aboard();
    toOpera(w, pl);
    for (let i = 0; i < 60 && pl.mission?.step === 'theo'; i++) w.run(60);
    expect(m.vars.method).not.toBe('suivi');
  });

  it('en route, chaque choc secoue Josiane, jusqu’à l’hôpital', async () => {
    const { w, pl, m } = await aboard();
    w.run(2);
    w.actor('clio').car.hp -= 10;
    w.run(2);
    expect(w.actor('josiane').hp).toBe(95);
    for (let i = 0; i < 10 && w.S.runs.length; i++) {
      m.vars.shock = 0; // le répit après un choc est passé
      w.actor('clio').car.hp -= 5; // un coup de fourgon
      w.run(2);
    }
    expect(w.S.runs).toEqual([]);
    expect(w.said(pl, 'Sainte-Baguette')).toBe(true);
    expect(w.said(pl, 'L’hôpital aussi')).toBe(true);
  });

  it('Josiane blessée ou Théo perdu : la mission échoue', async () => {
    const a = await aboard();
    a.w.run(10);
    a.w.S.peds.find((p) => p.actor?.key === 'josiane').hp = 30;
    a.w.run(2);
    expect(a.w.S.runs).toEqual([]);
    expect(a.w.said(a.pl, 'L’hôpital aussi')).toBe(true);

    const { w, pl } = await aboard();
    toOpera(w, pl);
    w.at(pl, { x: 8800, y: 8800 });
    w.run(11 * 60);
    expect(w.S.runs).toEqual([]);
    expect(w.said(pl, 'Théo est parti')).toBe(true);
  });

  it('une baguette percutée de trop finit écrasée', async () => {
    const { w, pl } = await aboard();
    toOpera(w, pl);
    knockTheo(w, pl);
    w.vehicleAction(pl);
    const sac = w.actor('sac');
    w.hold(pl, { x: sac.x, y: sac.y - 16 }, 70);
    w.enter(pl, w.actor('clio').car);
    w.run(2);
    w.actor('clio').car.hp -= 100;
    w.run(2);
    expect(w.S.runs).toEqual([]);
    expect(w.said(pl, 'chapelure')).toBe(true);
  });

  it('à deux : l’équipier ramasse et présente la baguette', async () => {
    const { w, pl, team } = await aboard(2);
    const [, b] = team;
    toOpera(w, pl);
    knockTheo(w, pl);
    bringBread(w, pl, b);
    // c'est l'équipier qui a le sac : le meneur ne peut pas la présenter à sa place
    w.hold(pl, JURY, 70);
    expect(pl.mission.step).toBe('jury');
    expect(w.said(pl, `C’est ${b.name} qui l’a`)).toBe(true);
    const [ma, mb] = [pl.money, b.money];
    w.hold(b, JURY, 70);
    expect([pl.money - ma, b.money - mb]).toEqual([6000, 3000]);
  });
});
