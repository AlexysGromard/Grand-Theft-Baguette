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
    expect(b.choice).toMatchObject({ prompt: 'Alors ?', wait: 'Karim' }); // seul le meneur choisit
    expect(act(b, 'choose', 'oui', b.choice.n)).toBe(false);
    world.removePlayer(a);
    run(1);
    expect(b.choice).toMatchObject({ prompt: 'Alors ?' });
    expect(b.choice.wait).toBeUndefined();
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

// mission d'essai réglable : a (E maintenue) -> b (point de reprise) -> c (question), `hooks` remplace ce qu'il faut
const custom = (hooks = {}, log = []) => ({
  ...mock(),
  id: 'test',
  total: 3,
  cleanup: (m, issue, reason) => log.push([issue, reason]),
  ...hooks,
  steps: {
    a: { ...mock().steps.a, use: { at: () => spot, hold: 60, do: (m) => m.next('b') } },
    b: { n: 2, text: 'Reprise', checkpoint: true, enter: (m) => (m.vars.passe = (m.vars.passe || 0) + 1) },
    c: { n: 3, text: 'Fin' },
    ...hooks.steps,
  },
});
const runOf = (pl) => S.runs.find((r) => r.team.includes(pl));

describe('campagne : socle des histoires', { timeout: 60_000 }, () => {
  it('numérote les répliques par joueur, du tutoriel à la mission, sans en perdre', async () => {
    const { say } = await import('../src/missions/talk.js'),
      { makeTalk } = await import('../src/ui/missionView.js');
    const pl = join('A'),
      ui = makeTalk();
    for (const t of ['un', 'deux', 'trois', 'quatre', 'cinq', 'six'])
      say(pl, { name: 'Tuto', emoji: '👋', color: '#fff' }, t);
    ui.feed(pl.talk);
    josiane.missions = [
      custom({
        setup: (m) => {
          m.say('josiane', 'Salut toi');
          m.sms('josiane', 'Ramène du beurre');
        },
      }),
    ];
    act(pl, 'start', 'test');
    ui.feed(pl.talk);
    expect(ui.log.slice(-3).map((l) => [l.text, l.kind])).toEqual([
      ['six', undefined],
      ['Salut toi', undefined],
      ['Ramène du beurre', 'sms'],
    ]);
  });

  it('prête une arme le temps de la mission, sans jamais la sauvegarder', async () => {
    const { on } = await import('../src/core/events.js'),
      { progressOf } = await import('../src/game/progress.js');
    josiane.missions = [custom({ setup: (m) => m.lend('frf2', 30) })];
    const a = join('A'),
      b = join('B');
    a.ammo.frf2 = 4;
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    expect([a.owned.frf2, a.ammo.frf2, b.owned.frf2, b.ammo.frf2]).toEqual([true, 34, true, 30]);
    a.weapon = 'frf2';
    a.ammo.frf2 = 20; // il a tiré
    expect(progressOf(a)).toMatchObject({ weapon: 'fists', owned: { frf2: false }, ammo: { frf2: 4 } });
    runOf(a).m.give('pistol', 12);
    const saved = [];
    on('progress', (pl) => saved.push([pl.name, pl.owned.frf2, pl.ammo.frf2]));
    act(a, 'abort');
    expect(saved).toContainEqual(['A', false, 4]);
    expect([a.owned.frf2, a.weapon, a.ammo.frf2, b.owned.frf2, b.lent]).toEqual([
      false,
      'fists',
      4,
      false,
      null,
    ]);
    expect([a.owned.pistol, b.owned.pistol, b.ammo.pistol]).toEqual([true, true, 12]);
  });

  it("dit à cleanup l'issue de la partie", () => {
    const log = [];
    josiane.missions = [custom({}, log)];
    const pl = join('A');
    const go = () => {
      pl.story.cd = {};
      pl.story.done = {};
      pl.over = null;
      expect(act(pl, 'start', 'test')).toBe(true);
      return runOf(pl).m;
    };
    go().fail('Josiane est vexée.');
    go().win();
    go();
    act(pl, 'abort');
    const m = go();
    m.next('c');
    runOf(pl).time = 1;
    run(1);
    go();
    pl.over = { type: 'busted', t: 220 };
    run(1);
    go();
    pl.over = { type: 'dead', t: 220 };
    run(1);
    pl.over = null;
    go();
    world.removePlayer(pl);
    run(1);
    expect(log.map(([issue]) => issue)).toEqual([
      'fail',
      'win',
      'abort',
      'timeout',
      'arrest',
      'death',
      'disconnect',
    ]);
    expect(log[0]).toEqual(['fail', 'Josiane est vexée.']);
  });

  it('tient les statistiques de la méthode', async () => {
    const { hitPed, makePed } = await import('../src/entities/peds.js');
    josiane.missions = [
      custom({
        setup: (m) => {
          m.foe('brute', { at: { x: spot.x + 200, y: spot.y }, weapon: 'fists', aggressive: false });
          const far = { x: spot.x, y: spot.y + 1500 }; // loin de la bagarre, il ne l'entend pas
          m.foe('vigile', { at: far, guard: { path: [far], range: 50, fov: 30 } });
        },
      }),
    ];
    const pl = join('A');
    act(pl, 'start', 'test');
    run(1);
    const { m } = runOf(pl),
      brute = S.peds.find((p) => p.mission === m && p.actor?.role === 'foe' && !p.actor.guard);
    Object.assign(pl, { weapon: 'pistol', actN: (pl.actN || 0) + 3, hp: pl.hp - 20, wanted: 2 });
    brute.actor.hit(brute, 999, 0, 0, 'player', 0, pl);
    const civ = makePed('civ', spot.x, spot.y + 300);
    S.peds.push(civ);
    hitPed(civ, 5, 0, 0, 'player', 0, pl);
    run(1);
    expect(m.stats).toEqual({ shots: 3, kills: 1, civHits: 1, wantedMax: 2, damageTaken: 20, alarm: false });
    const { engage } = await import('../src/systems/actorPeds.js');
    engage(
      S.peds.find((p) => p.actor?.guard),
      pl,
    );
    run(1);
    expect(m.stats.alarm).toBe(true);
  });

  it("pose les drapeaux de la réussite à toute l'équipe éligible", () => {
    josiane.missions = [custom()];
    const a = join('A'),
      b = join('B'),
      c = join('C');
    c.story.cd.test = 1000;
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    act(c, 'join', 'test');
    runOf(a).m.win({ flags: { gege: 'sauve', mauvais: '<b>' } });
    expect([a.story.flags, b.story.flags, c.story.flags]).toEqual([{ gege: 'sauve' }, { gege: 'sauve' }, {}]);
  });

  it('appels, SMS et flash radio : à l équipe, et le flash en simple message aux joueurs libres', () => {
    josiane.missions = [custom()];
    const a = join('A'),
      libre = join('Libre');
    act(a, 'start', 'test');
    const { m } = runOf(a);
    m.call('josiane', ['Allô ?', 'Tu fais quoi ?']);
    m.news('Panique au fournil.');
    expect(a.talk.slice(-3).map((l) => [l.kind, l.name, l.text])).toEqual([
      ['call', 'Josiane', 'Allô ?'],
      ['call', 'Josiane', 'Tu fais quoi ?'],
      ['news', 'Flash info', 'Panique au fournil.'],
    ]);
    expect(libre.talk).toEqual([]);
    expect(libre.toasts.at(-1).s).toBe('📻 Panique au fournil.');
    const me = personal.readPersonal(JSON.parse(JSON.stringify(personal.personalOf(a))));
    expect(me.live.talk.at(-1).kind).toBe('news');
  });

  it('montre l objet porté sur le meneur, et le passe au suivant', () => {
    josiane.missions = [custom()];
    const a = join('A'),
      b = join('B');
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    const { m } = runOf(a);
    expect(() => m.carry('piano')).toThrow();
    m.carry('dossier');
    expect([a.carry, b.carry]).toEqual(['dossier', null]);
    expect(personal.readPersonal(personal.personalOf(a)).live.carry).toBe('dossier');
    world.removePlayer(a);
    run(1);
    expect(b.carry).toBe('dossier');
    m.win();
    expect(b.carry).toBe(null);
  });

  it('efface les étoiles de toute l équipe', () => {
    josiane.missions = [custom()];
    const a = join('A');
    act(a, 'start', 'test');
    a.wanted = 3;
    runOf(a).m.clearWanted();
    run(1);
    expect(a.wanted).toBe(0);
  });

  it('reprend au dernier point de reprise après un échec, sans changer prime ni délais', async () => {
    const { progressOf, readProgress } = await import('../src/game/progress.js');
    const resumed = [];
    josiane.missions = [custom({ setup: (m) => resumed.push(m.resume) })];
    const pl = join('A');
    act(pl, 'start', 'test');
    hold(pl);
    expect(pl.mission.step).toBe('b');
    runOf(pl).m.fail('Raté.');
    expect(readProgress(progressOf(pl)).story.at.test).toEqual({ step: 'b', vars: {} });
    expect(act(pl, 'start', 'test')).toBe(false); // le délai d'échec tient toujours
    pl.story.cd = {};
    expect(act(pl, 'start', 'test')).toBe(true);
    expect([pl.mission.step, runOf(pl).vars.passe, resumed]).toEqual(['b', 1, [null, 'b']]);
    const money = pl.money;
    runOf(pl).m.win();
    expect(pl.money - money).toBe(1000);
    expect(pl.story.at.test).toBeUndefined();
    expect(pl.story.cd.test).toBeCloseTo(progress.WIN_CD);
  });

  it('en équipe : un équipier debout prend la tête, le mort revient, échec si tous sont à terre', () => {
    const log = [];
    josiane.missions = [custom({}, log)];
    const a = join('A'),
      b = join('B');
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    a.over = { type: 'dead', t: 30 };
    run(1);
    expect(runOf(b)?.leader).toBe(b);
    expect(runOf(a)).toBe(runOf(b));
    run(60); // a réapparaît
    expect(a.over).toBe(null);
    expect(a.mission?.id).toBe('test');
    a.over = { type: 'dead', t: 220 };
    b.over = { type: 'busted', t: 220 };
    run(1);
    expect(S.runs).toEqual([]);
    expect(log).toEqual([['arrest', "Toute l'équipe est à terre."]]);
  });

  it('montre la question aux équipiers et prend l option par défaut après le délai', () => {
    const got = [];
    josiane.missions = [
      custom({
        steps: {
          b: {
            n: 2,
            text: 'Choisis',
            enter: (m) =>
              m.choice(
                'Qui ?',
                [
                  { id: 'oui', label: 'Oui' },
                  { id: 'non', label: 'Non' },
                ],
                (m, id) => got.push(id),
                {
                  default: 'non',
                  time: 120,
                },
              ),
          },
        },
      }),
    ];
    const a = join('Karim'),
      b = join('Léa');
    act(a, 'start', 'test');
    act(b, 'join', 'test');
    hold(a);
    expect(b.choice).toMatchObject({ prompt: 'Qui ?', wait: 'Karim' });
    expect(a.choice.time).toBeGreaterThan(0);
    run(130);
    expect([got, a.choice, b.choice]).toEqual([['non'], null, null]);
  });

  it('refuse deux histoires au même lieu en même temps, avec la raison', async () => {
    const { STORIES } = await import('../src/missions/registry.js'),
      pastis = STORIES[1];
    josiane.missions = [custom({ place: 'docks' })];
    pastis.missions = [{ ...custom({ place: 'docks' }), id: 'docks2' }];
    const a = join('Karim'),
      b = world.addPlayer('Léa');
    Object.assign(b, { x: pastis.at.x + 10, y: pastis.at.y });
    act(a, 'start', 'test');
    run(1);
    expect(progress.missionMarkers(b).find((k) => k.id === 'docks2').locked).toMatch(/^Lieu occupé : Karim/);
    expect(act(b, 'start', 'docks2')).toBe(false);
    act(a, 'abort');
    run(1);
    expect(act(b, 'start', 'docks2')).toBe(true);
  });
});

describe('campagne : personnage joué par la mission', { timeout: 60_000 }, () => {
  it("retire le personnage de la rue tant qu'un acteur à son nom joue, et le remet à la fin", () => {
    josiane.missions = [
      {
        ...mock(),
        setup: (m) => m.ally('josiane', { at: { x: spot.x, y: spot.y + 20 }, look: josiane.look }),
      },
    ];
    const pl = join('A'),
      street = () => S.peds.filter((p) => p.giver === 'josiane' && !p.remove);
    run(2);
    expect(street()).toHaveLength(1);
    act(pl, 'start', 'test');
    run(2);
    expect(street()).toHaveLength(0);
    expect(S.peds.filter((p) => p.mission && p.actor && !p.remove)).toHaveLength(1);
    act(pl, 'abort');
    run(2);
    expect(street()).toHaveLength(1);
  });
});
