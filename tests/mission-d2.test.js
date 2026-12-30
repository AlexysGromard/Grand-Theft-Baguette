// D2 « Le Siège du pont d'Iéna » dans la simulation, via le serveur : les vagues, le barrage de véhicules, Kevin
// (rallié ou battu), l'échec et l'équipe à deux. Les ennemis sont abattus par le test : il prouve l'enchaînement.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, sim, dede, d2, barricade;

beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  sim = await import('../src/game/update.js');
  d2 = await import('../src/missions/dede/d2.js');
  barricade = await import('../src/missions/dede/barricade.js');
  dede = (await import('../src/missions/dede/index.js')).default;
});

const run = (frames) => {
  for (let i = 0; i < frames / sim.STEP; i++) sim.update(sim.STEP);
};
const act = (pl, k, id, n) => world.action(pl, 'mission', { k, id, n });
const answer = (pl, id) => act(pl, 'choose', id, pl.choice.n);
function join(name, dx = 0) {
  const pl = world.addPlayer(name);
  Object.assign(pl, { x: dede.at.x + dx, y: dede.at.y });
  pl.story.done = { a: true, b: true, c: true, d1: true };
  return pl;
}
const foes = () => S.peds.filter((p) => p.actor?.role === 'foe' && p.hp > 0);
const kill = (list = foes()) =>
  list.forEach((p) => Object.assign(p, { hp: 0, state: 'dead', actor: p.actor }));
function hold(pl, at, frames) {
  Object.assign(pl, { x: at.x, y: at.y - 4 });
  pl.cmd.use = true;
  run(frames);
  pl.cmd.use = false;
  run(1);
}
function prepare(pl) {
  expect(act(pl, 'start', 'd2')).toBe(true);
  run(2);
  for (const at of d2.MORTARS) hold(pl, at, 90);
  expect(pl.mission.step).toBe('preparer');
}
/** Passe la pause et fait descendre les fourgons, loin de la bagarre. */
function arrive(pl) {
  pl.hp = 100;
  run(5 * 60 + 2);
}
function clearWave(pl, next) {
  for (let i = 0; i < 20 && pl.mission.step !== next; i++) {
    pl.hp = 100;
    kill();
    run(60);
  }
  expect(pl.mission.step).toBe(next);
}
function light(pl) {
  expect(pl.mission.step).toBe('allumer');
  hold(pl, { x: d2.MORTARS[1].x, y: d2.MORTARS[1].y + 28 }, 160);
  expect(pl.mission.step).toBe('bouquet');
  run(6 * 60 + 30);
}

describe('D2 Le Siège du pont d Iéna', { timeout: 240_000 }, () => {
  it('au combat : trois vagues, Kevin rallié, bouquet et prime', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    expect(S.clock).toBeGreaterThan(21);
    hold(pl, d2.DEDE, 70); // prêt avant la fin des 90 s
    expect(pl.mission.step).toBe('vague1');
    arrive(pl);
    expect(foes()).toHaveLength(4);
    clearWave(pl, 'vague2');
    arrive(pl);
    expect(S.cars.filter((c) => c.actor?.key.startsWith('van'))).toHaveLength(2);
    run(12 * 60);
    expect(foes().length).toBeGreaterThanOrEqual(4);
    clearWave(pl, 'vague3');
    arrive(pl);
    const kevin = S.peds.find((p) => p.actor?.key === 'kevin');
    Object.assign(pl, { x: kevin.x + 100, y: kevin.y });
    run(2);
    expect(pl.choice.options.map((o) => o.id)).toEqual(['rallie', 'battu']);
    answer(pl, 'rallie');
    clearWave(pl, 'allumer');
    const money = pl.money;
    light(pl);
    expect(pl.story.done.d2).toBe(true);
    expect(pl.story.flags.kevin).toBe('rallie');
    expect(pl.money).toBe(money + 10000 + 1000 + 500);
  });

  it('pont barré par des véhicules : moins d assaillants, par le quai ; Kevin abattu', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    const cars = S.cars.filter((c) => c.actor?.key.startsWith('camionnette'));
    cars.forEach((c, i) =>
      Object.assign(c, { x: d2.ZONE.x0 + 45 + i * 75, y: d2.ZONE.y0 + 60, a: 0, vx: 0, vy: 0 }),
    );
    expect(barricade.coverage(S.cars, d2.ZONE)).toBeGreaterThan(d2.BARRED);
    run(2);
    expect(pl.mission.gauge.value).toBe(1);
    run(90 * 60 + 2);
    expect(pl.mission.step).toBe('vague1');
    arrive(pl);
    expect(foes()).toHaveLength(3);
    clearWave(pl, 'vague2');
    arrive(pl);
    run(12 * 60);
    expect(foes()).toHaveLength(3);
    clearWave(pl, 'vague3');
    arrive(pl);
    clearWave(pl, 'allumer'); // Kevin est tombé avec les autres
    light(pl);
    expect(pl.story.flags.kevin).toBe('battu');
  });

  it('laissés libres, les gorilles attaquent les mortiers et la mission échoue sans rien bloquer', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    hold(pl, d2.DEDE, 70);
    Object.assign(pl, { x: dede.at.x, y: dede.at.y + 900 }); // le joueur abandonne le pont
    const hurt = () => S.missionProps.reduce((n, o) => n + o.maxHp - o.hp, 0);
    run(20 * 60);
    expect(hurt()).toBeGreaterThan(100);
    // la première vague suffit à casser les trois mortiers
    for (let i = 0; i < 20 && pl.mission; i++) run(5 * 60);
    expect(pl.mission).toBe(null);
    expect(pl.story.done.d2).toBeUndefined();
    expect(pl.story.cd.d2).toBeGreaterThan(0);
    expect(S.peds.some((p) => p.actor)).toBe(false);
    expect(S.missionProps).toEqual([]);
  });

  it('plafond d acteurs atteint : la vague attend au lieu d être vaincue d office', async () => {
    const actors = await import('../src/systems/actors.js');
    const pl = join('A');
    run(2);
    prepare(pl);
    const { m } = S.runs[0];
    for (let i = 0; i < 60; i++) actors.foe(m, `x${i}`, { at: { x: 1600, y: 1600 }, aggressive: false });
    hold(pl, d2.DEDE, 70);
    run(20 * 60);
    expect(pl.mission.step).toBe('vague1');
    expect(S.peds.some((p) => p.actor?.key.startsWith('f1.'))).toBe(false);
    for (let i = 0; i < 60; i++) actors.remove(m, `x${i}`);
    run(60);
    expect(S.peds.some((p) => p.actor?.key.startsWith('f1.'))).toBe(true);
  });

  it('une vague perdue se reprend là, avec les mortiers et le matériel prêté', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    hold(pl, d2.DEDE, 70);
    arrive(pl);
    clearWave(pl, 'vague2');
    act(pl, 'abort');
    expect(pl.owned.grenade).toBeFalsy();
    pl.story.cd = {};
    Object.assign(pl, { x: dede.at.x, y: dede.at.y });
    expect(act(pl, 'start', 'd2')).toBe(true);
    run(2);
    expect(pl.mission.step).toBe('vague2');
    expect(S.missionProps).toHaveLength(3);
    expect(pl.owned.grenade).toBe(true);
  });

  it('Dédé à terre : échec', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    const d = S.peds.find((p) => p.actor?.key === 'dede');
    d.actor.hit(d, 999, 0, 0, 'foe');
    run(2);
    expect(pl.mission).toBe(null);
  });

  it('à deux : un gorille de plus par vague, les deux sont payés et gardent le choix', () => {
    const a = join('A'),
      b = join('B', 20);
    run(2);
    expect(act(a, 'start', 'd2')).toBe(true);
    run(2);
    expect(act(b, 'join', 'd2')).toBe(true);
    for (const at of d2.MORTARS) hold(b, at, 90);
    hold(b, d2.DEDE, 70);
    arrive(a);
    expect(foes()).toHaveLength(5);
    const step = (next) => {
      b.hp = 100;
      clearWave(a, next);
    };
    step('vague2');
    step('vague3');
    arrive(a);
    step('allumer');
    const money = b.money;
    light(a);
    expect(b.story.done.d2).toBe(true);
    expect(b.story.flags.kevin).toBe('battu');
    expect(b.money).toBeGreaterThan(money + 5000);
  });
});
