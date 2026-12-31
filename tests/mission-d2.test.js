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
const kill = (list = foes()) => list.forEach((p) => Object.assign(p, { hp: 0, state: 'dead' }));
const actor = (key) => S.peds.find((p) => p.actor?.key === key);
const trucks = () => S.cars.filter((c) => c.actor?.key.startsWith('camionnette') && !c.wreck);
/** Les trois camionnettes en travers de l'entrée nord. */
const barricade3 = () =>
  trucks().forEach((c, i) =>
    Object.assign(c, { x: d2.ZONE.x0 + 45 + i * 75, y: d2.ZONE.y0 + 60, a: 0, vx: 0, vy: 0 }),
  );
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
/** E près de Dédé : on lance la vague sans attendre la fin de la préparation. */
function launch(pl, step) {
  hold(pl, d2.DEDE, 70);
  expect(pl.mission.step).toBe(step);
}
/** Laisse arriver la vague, loin de la bagarre. */
function arrive(pl) {
  pl.hp = 100;
  run(5 * 60 + 2);
}
/** Jusqu'à 110 s : le jeu clôt lui-même une vague coincée au bout de 100 s (GIVE_UP). */
function clearWave(pl, next) {
  for (let i = 0; i < 110 && pl.mission.step !== next; i++) {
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
/** Jusqu'à la dernière vague, Kevin à portée de voix : la question est posée. */
function meetKevin(pl) {
  run(2);
  prepare(pl);
  launch(pl, 'vague1');
  arrive(pl);
  clearWave(pl, 'pause2');
  launch(pl, 'vague2');
  arrive(pl);
  clearWave(pl, 'pause3');
  launch(pl, 'vague3');
  arrive(pl);
  const kevin = actor('kevin');
  Object.assign(pl, { x: kevin.x + 100, y: kevin.y });
  run(2);
  expect(pl.choice.options.map((o) => o.id)).toEqual(['rallie', 'battu']);
  return kevin;
}

describe('D2 Le Siège du pont d Iéna', { timeout: 240_000 }, () => {
  it('au combat : trois vagues, Kevin hésite sans être mêlé à la bagarre, rallié, bouquet et prime', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    expect(S.clock).toBeGreaterThan(21);
    launch(pl, 'vague1'); // prêt avant la fin des 90 s
    arrive(pl);
    expect(foes()).toHaveLength(4);
    clearWave(pl, 'pause2');
    launch(pl, 'vague2');
    arrive(pl);
    expect(S.cars.filter((c) => c.actor?.key.startsWith('van'))).toHaveLength(2);
    run(12 * 60);
    expect(foes().length).toBeGreaterThanOrEqual(4);
    clearWave(pl, 'pause3');
    launch(pl, 'vague3');
    arrive(pl);
    const kevin = actor('kevin');
    Object.assign(pl, { x: kevin.x + 100, y: kevin.y });
    run(2);
    const { n } = pl.choice;
    // on prend son temps : la bagarre continue autour, Dédé tire, Kevin reste hors du coup
    for (let i = 0; i < 8; i++) {
      pl.hp = 100;
      run(60);
    }
    expect(foes().length).toBeGreaterThan(0);
    expect(pl.choice?.n).toBe(n);
    expect(actor('kevin')).toBe(kevin);
    expect(kevin.hp).toBe(160);
    answer(pl, 'rallie');
    run(2);
    expect(actor('kevin').actor.role).toBe('ally');
    clearWave(pl, 'allumer');
    const money = pl.money;
    light(pl);
    expect(pl.story.done.d2).toBe(true);
    expect(pl.story.flags.kevin).toBe('rallie');
    expect(pl.money).toBe(money + 10000 + 1000 + 500);
  });

  it('frapper Kevin pendant qu il hésite : il se bat, et la question disparaît', () => {
    const pl = join('A');
    const kevin = meetKevin(pl);
    kevin.actor.hit(kevin, 10, 0, 0, 'player', 0, pl);
    run(2);
    expect(pl.choice).toBe(null);
    expect(pl.mission.step).toBe('vague3b');
    expect(actor('kevin').actor.role).toBe('foe');
    clearWave(pl, 'allumer');
    light(pl);
    expect(pl.story.flags.kevin).toBe('battu');
  });

  it('pont barré : des casseurs cognent le barrage, les autres font le tour, et il se répare entre les vagues', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    barricade3();
    expect(barricade.coverage(S.cars, d2.ZONE)).toBeGreaterThan(d2.BARRED);
    run(2);
    expect(pl.mission.gauge.value).toBe(1);
    launch(pl, 'vague1');
    arrive(pl);
    expect(foes()).toHaveLength(2); // les casseurs ; les autres font encore le tour
    run(8 * 60);
    expect(foes().every((p) => p.y < d2.ZONE.y0 + 60)).toBe(true);
    expect(Math.min(...trucks().map((c) => c.hp))).toBeLessThan(90);
    expect(pl.mission.gauge.label).toMatch(/Barrage/);
    expect(S.missionProps.every((o) => o.hp === o.maxHp)).toBe(true);
    run(8 * 60);
    expect(foes()).toHaveLength(4);
    clearWave(pl, 'pause2');
    trucks().forEach((c) => Object.assign(c, { x: c.x - 600 }));
    barricade3();
    launch(pl, 'vague2');
    arrive(pl);
    run(20 * 60);
    expect(foes()).toHaveLength(4);
    clearWave(pl, 'pause3');
    launch(pl, 'vague3');
    arrive(pl);
    clearWave(pl, 'allumer'); // Kevin n'a pas eu de réponse : il est tombé avec les autres
    light(pl);
    expect(pl.story.flags.kevin).toBe('battu');
  });

  it('barrage laissé sans surveillance : il saute, les casseurs passent, la pause remplace les camionnettes', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    barricade3();
    launch(pl, 'vague1');
    Object.assign(pl, { x: dede.at.x, y: dede.at.y + 900 });
    for (let i = 0; i < 60 && barricade.coverage(S.cars, d2.ZONE) >= d2.BARRED; i++) run(60);
    expect(barricade.coverage(S.cars, d2.ZONE)).toBeLessThan(d2.BARRED);
    run(60);
    expect(S.runs[0].vars.wave.smashers).toEqual([]);
    clearWave(pl, 'pause2');
    expect(trucks()).toHaveLength(3);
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

  it('une vague perdue se reprend à la pause, mortiers en place, avec le temps de refaire le barrage', () => {
    const pl = join('A');
    run(2);
    prepare(pl);
    launch(pl, 'vague1');
    arrive(pl);
    clearWave(pl, 'pause2');
    launch(pl, 'vague2');
    act(pl, 'abort');
    expect(pl.owned.grenade).toBeFalsy();
    pl.story.cd = {};
    Object.assign(pl, { x: dede.at.x, y: dede.at.y });
    expect(act(pl, 'start', 'd2')).toBe(true);
    run(2);
    expect(pl.mission.step).toBe('pause2');
    expect(S.runs[0].vars.prep).toBeGreaterThan(80 * 60);
    expect(S.missionProps).toHaveLength(3);
    expect(trucks()).toHaveLength(3);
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

  it('à deux : deux gorilles de plus par vague, les deux sont payés et gardent le choix', () => {
    const a = join('A'),
      b = join('B', 20);
    run(2);
    expect(act(a, 'start', 'd2')).toBe(true);
    run(2);
    expect(act(b, 'join', 'd2')).toBe(true);
    for (const at of d2.MORTARS) hold(b, at, 90);
    hold(b, d2.DEDE, 70);
    arrive(a);
    expect(foes()).toHaveLength(6);
    const step = (next) => {
      b.hp = 100;
      clearWave(a, next);
    };
    step('pause2');
    launch(b, 'vague2');
    step('pause3');
    launch(b, 'vague3');
    arrive(a);
    step('allumer');
    const money = b.money;
    light(a);
    expect(b.story.done.d2).toBe(true);
    expect(b.story.flags.kevin).toBe('battu');
    expect(b.money).toBeGreaterThan(money + 5000);
  });
});
