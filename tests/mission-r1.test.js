// R1 « Le Sourire » : le casse vu par la campagne (panneau d'étape, paie, rejeu, à deux). Les règles du casse
// sont dans heist.test.js.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, H, LV, update, venues, runAction, ROCCO, missionMarkers, missionSpot;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  H = await import('../src/world/louvreHeist.js');
  LV = await import('../src/world/louvre.js');
  venues = await import('../src/systems/venues.js');
  ({ update } = await import('../src/game/update.js'));
  ({ runAction } = await import('../src/game/actions.js'));
  ({ ROCCO } = await import('../src/missions/rocco/spot.js'));
  ({ missionMarkers } = await import('../src/missions/progress.js'));
  ({ missionSpot } = await import('../src/systems/missions.js'));
  S.running = true;
});

const run = (frames) => {
  for (let i = 0; i < frames; i++) update(1);
};
function go(pl, p) {
  Object.assign(pl, { x: p.x, y: p.y, low: !!p.low });
  if (pl.heist) Object.assign(pl.heist, { px: p.x, py: p.y });
}
const start = (pl) => {
  go(pl, ROCCO);
  return runAction(pl, 'mission', { k: 'start', id: 'r1' });
};
const lines = (pl) => pl.talk.map((t) => t.text).join(' ');
/** Le casse de bout en bout, sans gardiens ; `force` : l'alarme est donnée avant de décrocher. */
function heist(pl, { force = false } = {}) {
  const seen = [];
  const note = () => {
    run(1);
    seen.push(pl.mission?.step);
  };
  note();
  go(pl, LV.ARRIVAL);
  note();
  go(pl, H.HIDEOUT);
  runAction(pl, 'heist');
  note();
  S.peds = S.peds.filter((p) => !p.night);
  if (force) pl.heist.alarm = true;
  go(pl, LV.JOCONDE.stand);
  runAction(pl, 'heist');
  run(160);
  note();
  go(pl, force ? LV.DOOR : LV.SERVICE_DOOR);
  venues.crossPortal(pl);
  Object.assign(pl.heist, { px: pl.x, py: pl.y });
  note();
  S.pickups = []; // pas de billets ramassés par hasard sur le chemin
  go(pl, { ...H.FENCE, low: true });
  run(2);
  return seen;
}

describe('R1, Le Sourire', { timeout: 60_000 }, () => {
  it('affiche chaque étape avec sa destination et paie 30 000 € sans alarme', () => {
    const pl = world.addPlayer();
    expect(start(pl)).toBe(true);
    run(1);
    expect(pl.mission).toMatchObject({ id: 'r1', step: 'entrer', n: 1, total: 5 });
    expect(pl.mission.target).toMatchObject({ label: 'La pyramide' });
    expect(pl.mission.text).toBeTruthy();
    const money = pl.money;
    expect(heist(pl)).toEqual(['entrer', 'cacher', 'decrocher', 'sortir', 'livrer']);
    expect(pl.money - money).toBe(30000);
    expect([pl.mission, pl.heist, pl.story.done.r1, pl.story.flags.r1]).toEqual([
      null,
      null,
      true,
      'discret',
    ]);
    expect(lines(pl)).toContain('Sans un bruit');
  });

  it('rejouée en force, ne paie que 40 % et retient la méthode', () => {
    const pl = world.addPlayer();
    pl.story.done.r1 = true;
    pl.replay = 'r1';
    pl.objs = new Set(['w3']); // l'objectif des 3 étoiles paierait 150 € de plus
    start(pl);
    const money = pl.money;
    heist(pl, { force: true });
    expect(pl.money - money).toBe(10000);
    expect(pl.story.flags.r1).toBe('force');
  });

  it('à deux : un seul voleur, sans équipe, et l’autre voit qu’elle est prise', () => {
    const a = world.addPlayer('Arsène'),
      b = world.addPlayer('Lupin');
    start(a);
    go(b, ROCCO);
    run(1);
    expect(b.busy.rocco).toBe('Arsène');
    expect(b.invite).toBe(null);
    expect(start(b)).toBe(false);
    expect(runAction(b, 'mission', { k: 'join', id: 'r1' })).toBe(false);
  });

  it('abandonnée, elle ne laisse rien derrière elle', () => {
    const pl = world.addPlayer();
    start(pl);
    runAction(pl, 'mission', { k: 'abort' });
    expect([pl.mission, pl.heist, pl.job]).toEqual([null, null, null]);
    expect(lines(pl)).toContain('Je ne vous connais pas');
  });

  it('musée encore fermé : marquée indisponible, E ne la lance pas et ne compte pas d’échec', () => {
    const pl = world.addPlayer(),
      marker = () => missionMarkers(pl).find((k) => k.id === 'r1');
    pl.louvreT = 7 * 60 * 60;
    expect(marker().locked).toBe('Le Louvre rouvre dans 7 min');
    go(pl, ROCCO);
    expect(missionSpot(pl)).toMatchObject({ kind: 'locked', hint: 'Rocco : Le Louvre rouvre dans 7 min' });
    expect(start(pl)).toBe(false);
    expect([pl.mission, pl.heist, S.runs.length, pl.story.cd.r1]).toEqual([null, null, 0, undefined]);
    pl.louvreT = 0;
    expect(marker().locked).toBe(null);
  });
});
