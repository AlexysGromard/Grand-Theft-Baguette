// La simulation tourne sans navigateur : c'est ce qui permettra au serveur de faire vivre la ville.
import { describe, expect, it, vi } from 'vitest';
import { RC } from '../src/world/layout.js';
import { SHOPS } from '../src/world/places.js';

/** Charge une simulation neuve (modules rechargés), seedée, et la fait tourner `steps` pas fixes (1/120 s). */
async function simulate(seed, steps, script = () => {}, setup = () => {}) {
  vi.resetModules();
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const sim = await import('../src/game/update.js');
  const state = await import('../src/core/state.js');
  const player = await import('../src/entities/player.js');
  sim.respawnWorld();
  state.S.running = true;
  setup(state, player);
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

describe('simulation hors navigateur', { timeout: 30_000 }, () => {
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
        actions.vehicleAction(p);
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
      for (let i = 0; i < fps; i++) steps += sim.advance(60 / fps);
      return steps;
    };
    for (const fps of [60, 120, 144]) expect(Math.abs(count(fps) - 120)).toBeLessThanOrEqual(1);
    // gros à-coup (onglet en arrière-plan) : on ne rattrape pas tout d'un coup
    expect(sim.advance(300)).toBeLessThanOrEqual(8);
  });

  it('rejoue exactement la même partie avec la même graine', async () => {
    const a = snapshot(await simulate(7, 600));
    const b = snapshot(await simulate(7, 600));
    expect(b).toEqual(a);
    const c = snapshot(await simulate(8, 600));
    expect(c).not.toEqual(a);
  });
});

describe('plusieurs joueurs dans la même simulation', { timeout: 30_000 }, () => {
  // un second joueur au milieu d'une rue, loin du premier
  const two = ({ S, makePlayer }) => {
    const other = makePlayer(RC(8) - 300, RC(6));
    S.players.push(other);
    return other;
  };

  it('chacun bouge avec ses propres commandes, et la ville vit autour des deux', async () => {
    let other, start;
    const state = await simulate(
      3,
      1200,
      (i) => {
        other.cmd.fwd = 1;
        other.cmd.mx = 1;
      },
      (st) => {
        other = two(st);
        start = { me: [st.player.x, st.player.y], other: [other.x, other.y] };
      },
    );
    const { S, player } = state;
    expect([player.x, player.y]).toEqual(start.me);
    expect(other.x).toBeGreaterThan(start.other[0] + 300);
    const near = (pl, list) => list.filter((e) => Math.hypot(e.x - pl.x, e.y - pl.y) < 1200).length;
    expect(near(other, S.peds)).toBeGreaterThan(5);
    expect(near(other, S.cars)).toBeGreaterThan(5);
    expect(near(player, S.peds)).toBeGreaterThan(5);
  });

  it('les étoiles, la police et les messages ne concernent que le joueur recherché', async () => {
    let other,
      seen = false;
    await simulate(
      4,
      2400,
      (i, { S, player }) => {
        const cops = S.cars.filter((c) => c.cop);
        if (cops.length) seen = true;
        expect(cops.every((c) => c.target === other)).toBe(true);
        expect(player.wanted).toBe(0);
      },
      (st, actions) => {
        other = two(st);
        actions.addWanted(other, 2, 'Test', 2); // au moins 2 étoiles, quelle que soit la jauge de recherche
        expect(other.wanted).toBe(2);
        expect(other.toasts.some((t) => t.s.includes('Test'))).toBe(true);
        expect(st.player.toasts.some((t) => t.s.includes('Test'))).toBe(false);
      },
    );
    expect(seen).toBe(true);
  });

  it('un joueur meurt et réapparaît seul, sans toucher aux autres', async () => {
    let other;
    const { player } = await simulate(
      5,
      600,
      (i, st, actions) => {
        if (i === 10) {
          actions.hurtPlayer(other, 999);
          expect(other.over?.type).toBe('dead');
          expect(st.player.over).toBe(null);
        }
      },
      (st) => {
        other = two(st);
        other.money = 500;
      },
    );
    expect(other.over).toBe(null);
    // réapparition à l'hôpital le plus proche
    expect(SHOPS.some((s) => s.kind === 'hopital' && s.dx === other.x && s.dy === other.y)).toBe(true);
    expect(other.hp).toBe(100);
    expect(other.money).toBe(400);
    expect(player.over).toBe(null);
    expect(player.hp).toBe(100);
  });

  it('on sort un autre joueur de sa voiture quand il roule au pas, pas quand il file', async () => {
    await simulate(
      6,
      1,
      () => {},
      (st, actions) => {
        const other = two(st),
          car = st.S.cars.find((c) => c.parked && !c.wreck);
        other.x = st.player.x = car.x;
        other.y = st.player.y = car.y;
        actions.vehicleAction(other);
        expect(other.car).toBe(car);
        car.vx = 5;
        actions.vehicleAction(st.player);
        expect(st.player.car).not.toBe(car);
        expect(other.car).toBe(car);
        car.vx = 0.5;
        actions.vehicleAction(st.player);
        expect(st.player.car).toBe(car);
        expect(car.player).toBe(st.player);
        expect(other.car).toBe(null);
        expect(Math.hypot(other.x - car.x, other.y - car.y)).toBeLessThan(60);
      },
    );
  });
});
