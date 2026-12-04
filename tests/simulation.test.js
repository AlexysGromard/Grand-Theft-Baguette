// La simulation tourne sans navigateur : c'est ce qui permettra au serveur de faire vivre la ville.
import { describe, expect, it, vi } from 'vitest';

/** Charge une simulation neuve (modules rechargés), seedée, et la fait tourner `steps` pas fixes (1/120 s). */
async function simulate(seed, steps, script = () => {}) {
  vi.resetModules();
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const sim = await import('../src/game/update.js');
  const state = await import('../src/core/state.js');
  const player = await import('../src/entities/player.js');
  sim.respawnWorld();
  state.S.running = true;
  for (let i = 0; i < steps; i++) {
    script(i, state, player);
    sim.update(sim.STEP);
  }
  utils.setRandom();
  return state;
}

const finite = (o) => Number.isFinite(o.x) && Number.isFinite(o.y);
const snapshot = ({ S, player }) => ({
  player: [player.x, player.y, player.hp, player.money],
  cars: S.cars.map((c) => [c.m.name, Math.round(c.x * 100), Math.round(c.y * 100)]),
  peds: S.peds.map((p) => [p.type, Math.round(p.x * 100), Math.round(p.y * 100)]),
});

describe('simulation hors navigateur', () => {
  it('fait vivre la ville quelques secondes sans erreur', async () => {
    const { S, player } = await simulate(1, 1200);
    expect(S.cars.length).toBeGreaterThan(40);
    expect(S.peds.length).toBeGreaterThan(30);
    expect(S.cars.every(finite)).toBe(true);
    expect(S.peds.every(finite)).toBe(true);
    expect(player.hp).toBe(100);
  });

  it('le joueur marche, monte en voiture et roule avec ses commandes', async () => {
    let start, car;
    const { player } = await simulate(2, 1000, (i, { S, player: p }, actions) => {
      const cmd = p.cmd;
      if (i === 0) start = { x: p.x, y: p.y };
      // marche vers le nord pendant 2 s
      cmd.fwd = i < 240 ? 1 : 0;
      cmd.my = i < 240 ? -1 : 0;
      if (i === 240) {
        expect(p.y).toBeLessThan(start.y - 200);
        // téléporté à côté d'une voiture garée, puis touche F
        car = S.cars.find((c) => c.parked && !c.wreck);
        p.x = car.x;
        p.y = car.y;
        actions.vehicleAction();
        expect(p.car).toBe(car);
        start = { x: car.x, y: car.y };
      }
      if (i > 240) cmd.fwd = 1; // accélérateur
    });
    expect(player.car).toBe(car);
    expect(Math.hypot(car.x - start.x, car.y - start.y)).toBeGreaterThan(100);
    expect([player.x, player.y]).toEqual([car.x, car.y]);
  });

  it('avance de 120 pas par seconde, quelle que soit la cadence de l écran', async () => {
    vi.resetModules();
    const sim = await import('../src/game/update.js');
    const count = (fps) => {
      let steps = 0;
      for (let i = 0; i < fps; i++) sim.advance(60 / fps, () => steps++);
      return steps;
    };
    for (const fps of [60, 120, 144]) expect(Math.abs(count(fps) - 120)).toBeLessThanOrEqual(1);
    // gros à-coup (onglet en arrière-plan) : on ne rattrape pas tout d'un coup
    let steps = 0;
    sim.advance(300, () => steps++);
    expect(steps).toBeLessThanOrEqual(8);
  });

  it('rejoue exactement la même partie avec la même graine', async () => {
    const a = snapshot(await simulate(7, 600));
    const b = snapshot(await simulate(7, 600));
    expect(b).toEqual(a);
    const c = snapshot(await simulate(8, 600));
    expect(c).not.toEqual(a);
  });
});
