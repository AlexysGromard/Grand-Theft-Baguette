// P2, le dossier Lorgnon : filature à pied puis en voiture, échange au café ou C5 emboutie, repérage et perte.
import { beforeEach, describe, expect, it } from 'vitest';
import { setup } from './helpers/pastis.js';

let g;
beforeEach(async () => {
  g = await setup();
});

const STEP_LIMIT = 290 * 60; // un bus en travers peut coûter 40 s : on laisse le temps qu'accorde la mission
/** Avance en gardant le joueur à (dx, dy) de l'acteur `key`, jusqu'à ce que `done` soit vrai. */
function shadow(pl, key, dx, dy, done, limit = STEP_LIMIT) {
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
const vars = () => g.S.runs[0].m.vars;
/** Attend qu'elle démarre, puis lui rentre dedans : garée, sa C5 encaisse et part en trombe. */
function ram(pl) {
  shadow(pl, 'c5', 0, 300, () => vars().going, 30 * 60);
  Object.assign(g.actor('c5'), { hp: 50, lastHitBy: pl });
  g.run(2);
}
/** Suit la C5 de loin ; quand elle fait le tour du pâté de maisons, on l'attend au coin. */
function driveAfter(pl, wait = true) {
  for (let t = 0; t < STEP_LIMIT && pl.mission?.step === 'rouler'; t++)
    g.run(1, () => {
      const c = g.actor('c5');
      if (wait && vars().loop === 'on')
        g.goto(pl, { x: c.x > 4900 ? 4688 : c.x, y: c.x > 4900 ? 3500 : c.y + 300 });
      else g.goto(pl, { x: c.x, y: c.y + 300 });
    });
}
/** Met ses pas dans les siens et s'arrête à `keep`, sans jamais reculer. */
function follow(pl, keep, limit = 100 * 60) {
  const trail = [];
  g.goto(pl, { x: g.actor('lorgnon').x, y: g.actor('lorgnon').y - keep });
  for (let t = 0; t < limit && pl.mission && ['rejoindre', 'filer'].includes(pl.mission.step); t++) {
    const w = g.actor('lorgnon');
    if (!w) break;
    trail.push({ x: w.x, y: w.y });
    g.run(1, () => {
      if (Math.hypot(w.x - pl.x, w.y - pl.y) <= keep) return;
      // le point de sa trace le plus récent à `keep` d'elle
      const q = trail.findLast((p) => Math.hypot(p.x - w.x, p.y - w.y) >= keep) ?? trail[0];
      const a = Math.atan2(q.y - pl.y, q.x - pl.x),
        v = Math.min(2.1, Math.hypot(q.x - pl.x, q.y - pl.y));
      pl.x += Math.cos(a) * v;
      pl.y += Math.sin(a) * v;
    });
  }
}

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

  it('une filature naturelle, à une quinzaine de mètres, réussit sans réflexes', () => {
    const pl = g.start('p2');
    follow(pl, 200);
    expect(pl.mission?.step).toBe('rouler');
  });

  it('collé à sept mètres sans reculer, on se fait repérer', () => {
    const pl = g.start('p2');
    follow(pl, 100);
    expect(pl.mission).toBeNull();
  });

  it('au volant, faire tout son tour de pâté de maisons la rend méfiante', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    for (let t = 0; t < STEP_LIMIT && !vars().caught && pl.mission; t++)
      g.run(1, () => {
        const c = g.actor('c5');
        g.goto(pl, { x: c.x - Math.cos(c.a) * 280, y: c.y - Math.sin(c.a) * 280 });
      });
    expect(vars().caught).toBe(true);
    expect(pl.mission.gauge.value).toBeGreaterThan(0.45);
  });

  it('à la terrasse, courir la fait se retourner', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    driveAfter(pl);
    const file = g.actor('dossier');
    g.goto(pl, { x: file.x + 40, y: file.y });
    Object.assign(pl, { moving: true });
    pl.cmd.run = true;
    g.run(90);
    expect(vars().state).toBe('noise');
    expect(pl.mission.gauge.value).toBeGreaterThan(0.5);
  });

  it('se réussit en force, et reprend au volant après un échec', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    g.expire();
    expect(pl.mission).toBeNull();
    g.restart(pl, 'p2');
    expect(pl.mission.step).toBe('rouler');
    ram(pl);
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

  it('garée, elle démarre en trombe si on lui tire dessus, au lieu de céder la mallette', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    const c = g.actor('c5');
    expect(c.locked).toBe(true);
    Object.assign(c, { hp: 40, lastHitBy: pl });
    g.run(2);
    expect(pl.mission.step).toBe('rouler');
    expect(vars()).toMatchObject({ going: true, force: true, hurry: true });
    expect(pl.mission.gauge.label).toBe('C5 de Lorgnon');
    // la protection ne dure que six secondes
    g.run(7 * 60, () => g.goto(pl, { x: c.x, y: c.y + 300 }));
    Object.assign(c, { hp: 50, lastHitBy: pl });
    g.run(2);
    expect(pl.mission.step).toBe('ramasser');
  });

  it('à la terrasse, elle se souvient de qui elle a vu', () => {
    const pl = g.start('p2');
    tailOnFoot(pl);
    driveAfter(pl);
    expect(pl.mission.step).toBe('cafe');
    // planté devant elle, sans bouger : c'est perdu en quelques regards
    const w = g.actor('lorgnon');
    for (let t = 0; t < 60 * 60 && pl.mission; t++) g.run(1, () => g.goto(pl, { x: w.x - 130, y: w.y }));
    expect(pl.mission).toBeNull();
  });

  it('à deux, seul celui qui porte le dossier doit disparaître', () => {
    const lead = g.start('p2');
    const mate = g.join('p2', lead);
    tailOnFoot(lead);
    ram(lead);
    g.goto(mate, g.actor('dossier'));
    g.goto(lead, g.actor('dossier'));
    g.hold(lead, 50);
    expect(lead.mission.step).toBe('semer');
    lead.wanted = lead.heat = 0;
    g.goto(lead, { x: lead.x + 1800, y: lead.y });
    g.run(2);
    expect(lead.story.done.p2).toBe(true);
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
    ram(mate);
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
