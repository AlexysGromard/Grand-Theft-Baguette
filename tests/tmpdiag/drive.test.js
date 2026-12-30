// TEMPORAIRE : fiabilite des itineraires, poursuite et suivi
import { it, vi } from 'vitest';
import { LANE, RC } from '../../src/world/layout.js';

async function world(seed) {
  vi.resetModules();
  const utils = await import('../../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const sim = await import('../../src/game/update.js');
  const { S, player } = await import('../../src/core/state.js');
  const actors = await import('../../src/systems/actors.js');
  const act = await import('../../src/entities/player.js');
  const veh = await import('../../src/entities/vehicles.js');
  sim.respawnWorld();
  S.running = true;
  const m = { pl: player, team: [player] };
  const run = (seconds, until = () => false, each = () => {}) => {
    for (let i = 0; i < seconds * 120; i++) {
      each(i);
      sim.update(sim.STEP);
      actors.update(m, sim.STEP);
      player.hp = 100;
      player.wanted = 0;
      if (until()) return i / 120;
    }
    return -1;
  };
  return { S, player, actors, act, veh, m, run };
}

it('routes', { timeout: 600_000 }, async () => {
  const trips = [
    [[8, 5], [11, 9]],
    [[5, 6], [12, 12]],
    [[12, 4], [4, 11]],
    [[9, 9], [9, 13]],
    [[13, 13], [3, 3]],
    [[6, 12], [13, 5]],
  ];
  for (const [seed, [a, b]] of trips.entries()) {
    const { S, player, actors, m, run } = await world(seed + 20);
    const at = { x: RC(a[0]) + 100, y: RC(a[1]) + LANE },
      end = { x: RC(b[0]) - 200, y: RC(b[1]) + LANE };
    actors.car(m, 'c', { model: seed % 2 ? 'trafic' : 'clio', at, angle: 0, route: [end], speed: 70 });
    // le joueur suit a distance : la circulation vit autour
    const c = S.cars.find((c) => c.mission);
    let jumps = 0,
      last = { x: c.x, y: c.y };
    const t = run(150, () => actors.get(m, 'c').arrived, () => {
      if (Math.hypot(c.x - last.x, c.y - last.y) > 40) jumps++;
      last = { x: c.x, y: c.y };
      player.x = c.x + 300;
      player.y = c.y + 100;
    });
    const dist = Math.hypot(a[0] - b[0], a[1] - b[1]) * 768;
    console.log('trip', seed, 'time', t, 'dist', Math.round(dist), 'hp', Math.round(c.hp), 'left', Math.round(Math.hypot(c.x - end.x, c.y - end.y)), 'jumps', jumps, Math.round(c.x), Math.round(c.y));
  }
});

it('chase moving', { timeout: 600_000 }, async () => {
  for (let seed = 40; seed < 43; seed++) {
    const { S, player, actors, act, veh, m, run } = await world(seed);
    const car = veh.makeCar('p308', RC(8), RC(6) + LANE, 0);
    S.cars.push(car);
    player.x = car.x;
    player.y = car.y;
    act.enterCar(player, car);
    for (let k = 0; k < 2; k++)
      actors.car(m, 'ch' + k, { model: k ? 'trafic' : 'scooter', at: { x: RC(8) - 500 - k * 200, y: RC(6) + LANE }, angle: 0, mode: 'chase' });
    // le joueur roule vers l'est puis s'arrete
    let near = 0,
      rams = 0;
    run(30, () => false, (i) => {
      player.cmd.fwd = i < 960 ? 0.6 : 0;
      player.cmd.brake = i >= 960;
      car.hp = Math.max(car.hp, 60);
      for (const c of S.cars) if (c.mission && Math.hypot(c.x - car.x, c.y - car.y) < 80) near++;
    });
    for (const c of S.cars) if (c.mission) rams += c.actor.rams;
    console.log('chase', seed, 'nearFrames', near, 'rams', rams, 'car', Math.round(car.x), Math.round(car.y), S.cars.filter((c) => c.mission).map((c) => [Math.round(Math.hypot(c.x - car.x, c.y - car.y)), Math.round(c.hp), c.actor.out]));
  }
});

it('ally through city + foes cover', { timeout: 600_000 }, async () => {
  const { S, player, actors, m, run } = await world(50);
  const pts = [
    [RC(8) - 300, RC(6)],
  ];
  player.x = pts[0][0];
  player.y = pts[0][1];
  actors.ally(m, 'g', { at: { x: player.x - 50, y: player.y } });
  const dirs = [[1, 0], [0, -1], [1, 0], [0, 1], [-1, 0], [0, 1]];
  let worst = 0;
  for (const [mx, my] of dirs) {
    run(2.5, () => false, () => {
      player.cmd.mx = mx;
      player.cmd.my = my;
      const g = actors.get(m, 'g');
      worst = Math.max(worst, Math.hypot(g.x - player.x, g.y - player.y));
    });
  }
  player.cmd.mx = player.cmd.my = 0;
  run(6);
  const g = actors.get(m, 'g');
  console.log('ally end', Math.round(Math.hypot(g.x - player.x, g.y - player.y)), 'worst', Math.round(worst), g.hp);

  // combat dans les rues : etats des ennemis
  for (let k = 0; k < 5; k++)
    actors.foe(m, 'f' + k, { at: { x: player.x + 300 + k * 30, y: player.y + (k - 2) * 40 }, weapon: ['pistol', 'shotgun', 'rifle', 'bat', 'pistol'][k] });
  const seen = {};
  let shots = 0;
  const t0 = performance.now();
  run(20, () => false, () => {
    for (const p of S.peds) if (p.mission) seen[p.state] = (seen[p.state] || 0) + 1;
    shots += S.bullets.filter((b) => b.owner === 'foe' && b.life > 44).length;
  });
  console.log('states', seen, 'shots', shots, 'ms', Math.round(performance.now() - t0), S.peds.filter((p) => p.mission).map((p) => [p.weapon, p.state, Math.round(Math.hypot(p.x - player.x, p.y - player.y))]));
});
