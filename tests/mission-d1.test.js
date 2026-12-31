// D1 « La Poudre » dans la simulation, via le serveur : les trois façons de passer, l'explosion et l'équipe à deux.
// Les téléportations prouvent l'enchaînement, pas la conduite.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, sim, dede, d1, progress;

beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  sim = await import('../src/game/update.js');
  progress = await import('../src/missions/progress.js');
  d1 = await import('../src/missions/dede/d1.js');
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
  pl.story.done = { a: true, b: true, c: true };
  return pl;
}
const truck = () => S.cars.find((c) => c.actor?.key === 'camion');
/** Pose le camion (et son conducteur) quelque part, arrêté. */
function place(at, a = -Math.PI / 2) {
  const c = truck();
  Object.assign(c, { x: at.x, y: at.y, a, vx: 0, vy: 0, fwd: 0, low: false });
  if (c.player) Object.assign(c.player, { x: at.x, y: at.y });
  run(2);
}
/** Monte dans le camion depuis sa portière. */
async function steal(pl) {
  const { vehicleAction } = await import('../src/entities/player.js');
  const c = truck();
  Object.assign(pl, { x: c.x, y: c.y + 20 });
  vehicleAction(pl);
  expect(pl.car).toBe(c);
  run(2);
}
/** Lance la mission de jour ; `night` : répondre « attendre la nuit ». */
async function start(pl, night = false) {
  expect(act(pl, 'start', 'd1')).toBe(true);
  run(2);
  if (pl.choice) answer(pl, night ? 'nuit' : 'jour');
  Object.assign(pl, { x: d1.TRUCK.x - 300, y: d1.TRUCK.y + 150 });
  run(2);
}

describe('D1 La Poudre', { timeout: 60_000 }, () => {
  it('en douce : la nuit, vol sans alerte, arrêt au contrôle et livraison bonifiée', async () => {
    const pl = join('A');
    run(2);
    await start(pl, true);
    expect(S.clock).toBeGreaterThan(22);
    expect(pl.mission.step).toBe('voler');
    // la nuit, le chef dort : deux vigiles seulement
    expect(S.peds.filter((p) => p.actor?.key.startsWith('vigile'))).toHaveLength(2);
    await steal(pl);
    expect(pl.mission.step).toBe('barrage');
    expect(pl.wanted).toBe(0);
    expect(pl.mission.gauge).toMatchObject({ label: 'Poudre', value: 1 });
    place({ x: d1.BARRAGE.x, y: d1.BARRAGE.y + 150 });
    run(100);
    expect(pl.mission.gauge.label).toBe('Contrôle');
    run(100);
    expect(pl.choice).toBe(null); // le contrôle se joue à l'arrêt, pas dans un menu
    expect(S.cars.some((c) => c.actor?.key === 'herse1')).toBe(false);
    place({ x: d1.BARRAGE.x + 36, y: d1.BARRAGE.y - 100 });
    expect(pl.wanted).toBe(0);
    place({ x: d1.BARRAGE.x, y: d1.BARRAGE.y - 600 });
    expect(pl.mission.step).toBe('livrer');
    const money = pl.money,
      camion = truck();
    place(d1.DROP, 0);
    expect(pl.story.done.d1).toBe(true);
    expect(pl.money).toBe(money + 5000);
    expect(S.cars.includes(camion)).toBe(true); // le camion, conduit, reste un véhicule ordinaire
  });

  it('un coup dans le dos assomme un vigile sans alerte ; de face, il donne l alerte', async () => {
    const pl = join('A');
    run(2);
    await start(pl);
    const guard = (key) => S.peds.find((p) => p.actor?.key === key);
    /** Frappe à bout portant : side -1 dans son dos, 1 de face. */
    const punch = (g, side) => {
      const a = g.a + (side < 0 ? 0 : Math.PI);
      Object.assign(pl, { x: g.x - Math.cos(a) * 24, y: g.y - Math.sin(a) * 24, a, weapon: 'fists' });
      pl.cmd.fire = true;
      run(1);
      pl.cmd.fire = false;
      Object.assign(pl, { x: d1.TRUCK.x - 400, y: d1.TRUCK.y + 200 });
      run(90);
    };
    const first = guard('vigile1');
    punch(first, -1);
    expect(first.hp).toBe(0);
    expect(first.state).toBe('dead');
    expect(S.runs[0].vars.alerte).toBe(false);
    expect(guard('vigile2').actor.engaged).toBeFalsy();
    punch(guard('vigile2'), 1);
    expect(S.runs[0].vars.alerte).toBe(true);
  });

  it('en force : alerte à Vitry, barrage enfoncé avec des étoiles, gorilles à la livraison', async () => {
    const pl = join('A');
    run(2);
    await start(pl);
    const guard = S.peds.find((p) => p.actor?.key === 'vigile1');
    guard.actor.hit(guard, 10, 0, 0, 'player', 0, pl);
    run(2);
    await steal(pl);
    expect(pl.wanted).toBeGreaterThanOrEqual(1);
    place({ x: d1.BARRAGE.x, y: d1.BARRAGE.y - 60 });
    expect(pl.wanted).toBeGreaterThanOrEqual(2);
    pl.wanted = 0;
    pl.hp = 100;
    place({ x: d1.BARRAGE.x, y: d1.BARRAGE.y - 600 });
    expect(pl.mission.step).toBe('livrer');
    run(5 * 60);
    expect(S.cars.some((c) => c.actor?.key === 'gros')).toBe(true);
    place(d1.DROP, 0);
    expect(pl.story.done.d1).toBe(true);
  });

  it('au contrôle cabossé : 500 € de « simplification » et ça passe', async () => {
    const pl = join('A');
    run(2);
    await start(pl);
    await steal(pl);
    truck().hp = 60;
    pl.money = 800;
    place({ x: d1.BARRAGE.x, y: d1.BARRAGE.y + 150 });
    run(200);
    expect(pl.money).toBe(300);
    expect(pl.wanted).toBe(0);
  });

  it('par les bretelles : entrer dans Paris loin du barrage suffit', async () => {
    const pl = join('A');
    run(2);
    await start(pl);
    await steal(pl);
    place({ x: d1.BARRAGE.x - 1500, y: d1.BARRAGE.y - 600 });
    expect(pl.mission.step).toBe('livrer');
  });

  it('cargaison à zéro : feu d artifice, échec, délai, et la mission se relance après', async () => {
    const pl = join('A');
    run(2);
    await start(pl);
    await steal(pl);
    truck().hp = 10;
    run(2);
    expect(pl.mission.step).toBe('boum');
    expect(S.fw.length).toBeGreaterThan(8);
    expect(truck().burning).toBeGreaterThan(0);
    const { vehicleAction } = await import('../src/entities/player.js');
    vehicleAction(pl); // il saute à temps
    pl.x += 600;
    run(270);
    expect(pl.mission).toBe(null);
    expect(pl.over).toBeFalsy();
    expect(pl.story.done.d1).toBeUndefined();
    expect(pl.story.cd.d1).toBeGreaterThan(progress.FAIL_CD - 100);
    expect(pl.talk.at(-1)).toMatchObject({ kind: 'sms', name: 'Dédé la Mèche' });
    pl.story.cd = {};
    pl.wanted = 0;
    Object.assign(pl, { x: dede.at.x, y: dede.at.y });
    expect(act(pl, 'start', 'd1')).toBe(true);
  });

  it('à deux : l équipier peut conduire, chacun est payé, le meneur parti ne bloque personne', async () => {
    const a = join('A'),
      b = join('B', 20);
    run(2);
    expect(act(a, 'start', 'd1')).toBe(true);
    expect(a.choice).toBe(null); // en ligne, pas question de changer l'heure pour tout le monde
    run(2);
    expect(act(b, 'join', 'd1')).toBe(true);
    Object.assign(a, { x: d1.TRUCK.x - 300, y: d1.TRUCK.y + 150 });
    run(2);
    await steal(b);
    expect(b.mission.step).toBe('barrage');
    world.removePlayer(a);
    run(2);
    expect(b.mission.step).toBe('barrage');
    place({ x: d1.BARRAGE.x - 1500, y: d1.BARRAGE.y - 600 });
    const money = b.money;
    place(d1.DROP, 0);
    expect(b.story.done.d1).toBe(true);
    expect(b.money).toBeGreaterThanOrEqual(money + 4000);
  });
});
