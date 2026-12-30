// Moteur des missions, sans navigateur : en solo et à plusieurs (server/world.js), avec une mission d'essai.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, sim, jobs, progress, missions, personal, josiane, spot;

// deux étapes : une action E maintenue à côté du personnage, puis une question qui fait gagner
const mock = () => ({
  id: 'test',
  title: 'Essai',
  pitch: '',
  reward: 1000,
  risk: 'faible',
  coop: true,
  total: 2,
  first: 'a',
  steps: {
    a: {
      n: 1,
      text: 'Appuie',
      target: () => ({ ...spot, label: 'ici' }),
      use: { at: () => spot, hint: 'E - Faire', hold: 60, do: (m) => m.next('b') },
    },
    b: {
      n: 2,
      text: 'Choisis',
      time: 600,
      update: (m) => m.choice('Alors ?', [{ id: 'oui', label: 'Oui' }], () => m.win({ bonus: 100 })),
    },
  },
});

beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  sim = await import('../src/game/update.js');
  jobs = await import('../src/systems/jobs.js');
  progress = await import('../src/missions/progress.js');
  missions = await import('../src/systems/missions.js');
  personal = await import('../src/net/personal.js');
  const { STORIES } = await import('../src/missions/registry.js');
  josiane = STORIES[0];
  josiane.missions = [mock()];
  spot = { x: josiane.at.x + 12, y: josiane.at.y };
});

/** Fait avancer la ville de `frames` images. */
const run = (frames) => {
  for (let i = 0; i < frames / sim.STEP; i++) sim.update(sim.STEP);
};
function join(name) {
  const pl = world.addPlayer(name);
  Object.assign(pl, { x: josiane.at.x - 10, y: josiane.at.y });
  return pl;
}
const act = (pl, k, id, n) => world.action(pl, 'mission', { k, id, n });
const hold = (pl, frames = 70) => {
  pl.cmd.use = true;
  run(frames);
  pl.cmd.use = false;
};
const answer = (pl) => act(pl, 'choose', 'oui', pl.choice.n);

describe('campagne : moteur', { timeout: 60_000 }, () => {
  it('mène une mission du personnage à la prime, en bloquant les autres boulots', () => {
    const pl = join('A');
    run(10);
    expect(S.peds.some((p) => p.giver === 'josiane')).toBe(true);
    expect(missions.missionSpot(pl)).toMatchObject({ kind: 'start', id: 'test' });
    pl.wanted = 1;
    expect(act(pl, 'start', 'test')).toBe(false);
    pl.wanted = 0;
    expect(act(pl, 'start', 'test')).toBe(true);
    expect(pl.story.cd.test).toBeCloseTo(progress.FAIL_CD);
    expect(pl.mission).toMatchObject({ step: 'a', n: 1, total: 2, target: { label: 'ici' } });
    expect(pl.job).toMatchObject({ kind: 'mission', x: Math.round(spot.x) });
    expect(progress.missionMarkers(pl)).toEqual([]);
    expect(jobs.startJob(pl, 'grec')).toMatch(/^!/);
    hold(pl, 30);
    expect(pl.mission.use.progress).toBeCloseTo(0.5, 1);
    hold(pl, 40);
    expect(pl.mission.step).toBe('b');
    expect(pl.job).toBe(null); // pas de destination à cette étape
    run(1);
    expect(act(pl, 'choose', 'non', pl.choice.n)).toBe(false);
    const money = pl.money;
    answer(pl);
    expect(pl.money).toBe(money + 1100);
    expect(pl.story.done.test).toBe(true);
    expect(pl.story.cd.test).toBeCloseTo(progress.WIN_CD);
    expect([S.runs.length, pl.mission, pl.choice, pl.job]).toEqual([0, null, null, null]);
  });

  it('échoue au temps, à la mort et à l abandon, puis rejoue à 40 %', () => {
    const pl = join('A');
    const retry = () => {
      pl.story.cd = {};
      expect(act(pl, 'start', 'test')).toBe(true);
    };
    retry();
    hold(pl);
    run(600);
    expect(S.runs).toEqual([]);
    expect(pl.story.cd.test).toBeGreaterThan(progress.FAIL_CD - 100);
    expect(pl.story.done.test).toBeUndefined();
    retry();
    pl.over = { type: 'dead', t: 220 };
    run(1);
    expect(S.runs).toEqual([]);
    pl.over = null;
    retry();
    act(pl, 'abort');
    expect([S.runs.length, pl.mission]).toEqual([0, null]);

    pl.story.done.test = true;
    expect(act(pl, 'replay', 'test')).toMatchObject({ x: josiane.at.x });
    retry();
    hold(pl);
    run(1);
    const money = pl.money;
    answer(pl);
    expect(pl.money).toBe(money + 440);
  });

  it('en équipe : on rejoint avant la première étape, moitié prime, et la tête passe si le meneur part', () => {
    const a = join('Karim'),
      b = join('Léa'),
      c = join('Momo');
    act(a, 'start', 'test');
    run(1);
    expect(b.busy).toEqual({ josiane: 'Karim' });
    expect(progress.missionMarkers(b)[0].locked).toBe('Karim est dessus');
    expect(b.invite).toMatchObject({ id: 'test', name: 'Karim' });
    expect(act(b, 'join', 'test')).toBe(true);
    hold(a);
    expect(act(c, 'join', 'test')).toBe(false); // trop tard
    expect(b.mission.step).toBe('b');
    run(1);
    expect(b.choice).toBe(null); // seul le meneur choisit
    world.removePlayer(a);
    run(1);
    expect(b.choice).toMatchObject({ prompt: 'Alors ?' });
    const money = b.money;
    answer(b);
    expect(b.money).toBe(money + 1100);
    expect(a.story.done.test).toBeUndefined();
    expect(S.runs).toEqual([]);
  });

  it('paie l équipier à moitié, et pas du tout s il est en délai', () => {
    const a = join('A'),
      b = join('B'),
      c = join('C');
    c.story.cd.test = 1000;
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    act(c, 'join', 'test');
    hold(a);
    run(1);
    const [mb, mc] = [b.money, c.money];
    answer(a);
    expect(b.money).toBe(mb + 550);
    expect(c.money).toBe(mc);
    expect(b.story.done.test).toBe(true);
    expect(c.story.done.test).toBe(true);
  });

  it('enregistre le délai d échec d une partie en cours, même longtemps après le lancement', async () => {
    const { progressOf, readProgress } = await import('../src/game/progress.js');
    const pl = join('A');
    act(pl, 'start', 'test');
    delete pl.story.cd.test; // plus de 3 minutes de mission : le délai du lancement est écoulé
    world.leaving(pl); // comme room.onLeave : départ, puis sauvegarde, puis removePlayer
    expect(readProgress(progressOf(pl)).story.cd.test).toBe(progress.FAIL_CD);
  });

  it('paie au taux de rejeu qui joue hors de son ordre, même devenu meneur', () => {
    josiane.missions = [mock(), { ...mock(), id: 'suite' }];
    const a = join('A'),
      b = join('B'),
      c = join('C');
    a.story.done = { test: true, suite: true };
    a.replay = 'suite';
    act(a, 'start', 'suite');
    act(b, 'join', 'suite');
    act(c, 'join', 'suite');
    hold(a);
    world.removePlayer(a);
    run(1);
    const [mb, mc] = [b.money, c.money];
    answer(b);
    expect([b.money - mb, c.money - mc]).toEqual([440, 220]);
    expect([b.story.done, c.story.done]).toEqual([{}, {}]);
  });

  it('paie au rejeu et ne marque rien à l équipier dont l histoire est encore verrouillée', () => {
    josiane.unlock = (done) => !!done.cle;
    const a = join('A'),
      b = join('B');
    a.story.done.cle = true;
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    hold(a);
    run(1);
    const money = b.money;
    answer(a);
    expect(b.money - money).toBe(220);
    expect(b.story.done).toEqual({});
  });

  it('envoie la mission au navigateur du joueur et garde la progression', async () => {
    const pl = join('A');
    act(pl, 'start', 'test');
    const me = personal.readPersonal(JSON.parse(JSON.stringify(personal.personalOf(pl))));
    expect(me.live.mission).toEqual({ ...pl.mission, markers: [] });
    expect(me.assets.story.cd.test).toBe(progress.FAIL_CD);
    expect(personal.personalOf(pl).live).toBeUndefined(); // rien n'a changé
    const { progressOf, readProgress } = await import('../src/game/progress.js');
    expect(readProgress(progressOf(pl)).story.cd.test).toBeGreaterThan(0);
  });
});
