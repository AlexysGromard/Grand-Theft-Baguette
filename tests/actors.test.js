// Acteurs des missions (systems/actors.js) : ils se battent, suivent, roulent et disparaissent avec leur partie.
import { describe, expect, it, vi } from 'vitest';
import { LANE, RC } from '../src/world/layout.js';

/** Ville neuve seedée, une partie `m` menée par le joueur, placé au milieu d'une rue. */
async function world(seed = 1) {
  vi.resetModules();
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const sim = await import('../src/game/update.js');
  const { S, player, makePlayer } = await import('../src/core/state.js');
  const actors = await import('../src/systems/actors.js');
  const act = await import('../src/entities/player.js');
  sim.respawnWorld();
  S.running = true;
  const x = RC(8) - 300,
    y = RC(6);
  Object.assign(player, { x, y });
  const m = { pl: player, team: [player] };
  /** Fait tourner `seconds` secondes ; s'arrête dès que `until` est vrai. */
  const run = (seconds, until = () => false) => {
    for (let i = 0; i < seconds * 120; i++) {
      sim.update(sim.STEP);
      actors.update(m, sim.STEP);
      if (until()) return true;
    }
    return false;
  };
  // la rue devant le joueur, sans passants ni circulation qui gênent la mesure
  const clearStreet = () => {
    S.peds = S.peds.filter((p) => p.mission || Math.hypot(p.x - x, p.y - y) > 700);
    S.cars = S.cars.filter((c) => c.mission || Math.hypot(c.x - x, c.y - y) > 700);
  };
  return { S, player, makePlayer, actors, act, sim, m, x, y, run, clearStreet };
}

describe('acteurs de mission', { timeout: 60_000 }, () => {
  it('un ennemi armé tire sur le meneur, sans toucher les passants, et ne laisse rien en mourant', async () => {
    const { S, player, actors, m, x, y, run, clearStreet } = await world();
    clearStreet();
    const civ = (await import('../src/entities/peds.js')).makePed('civ', x + 90, y);
    civ.state = 'sit';
    S.peds.push(civ);
    actors.foe(m, 'gars', { at: { x: x + 180, y }, weapon: 'pistol' });
    run(10, () => player.hp < 90);
    expect(player.hp).toBeLessThan(90);
    expect(civ.hp).toBe(40);
    expect(actors.spotted(m, 'gars')).toBe(0);

    const foe = S.peds.find((p) => p.mission === m),
      pickups = S.pickups.length;
    const { hitPed } = await import('../src/entities/peds.js');
    hitPed(foe, 999, 3, 0, 'player', 0, player);
    run(2);
    expect(actors.alive(m)).toBe(0);
    expect(actors.get(m, 'gars').alive).toBe(false);
    expect(S.pickups.length).toBe(pickups);
    expect(player.wanted).toBe(0);
  });

  it('un ennemi au corps à corps vient jusqu’au joueur et le frappe', async () => {
    const { player, actors, m, x, y, run, clearStreet } = await world(2);
    clearStreet();
    actors.foe(m, 'costaud', { at: { x: x + 260, y: y + 30 }, weapon: 'bat' });
    run(8, () => player.hp < 100);
    expect(player.hp).toBeLessThan(100);
    const g = actors.get(m, 'costaud');
    expect(Math.hypot(g.x - player.x, g.y - player.y)).toBeLessThan(45);
  });

  it('un gardien ne voit que devant lui, et donne l’alerte quand il vous voit', async () => {
    const { actors, m, x, y, run, clearStreet } = await world(3);
    clearStreet();
    // dos tourné au joueur
    actors.foe(m, 'vigile', { at: { x: x + 120, y, a: 0 }, guard: { range: 200 } });
    run(0.5);
    expect(actors.spotted(m, 'vigile')).toBe(0);
    actors.foe(m, 'vigile', { at: { x: x + 120, y, a: Math.PI }, guard: { range: 200 } });
    run(0.3);
    const some = actors.spotted(m, 'vigile');
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(1);
    run(4);
    expect(actors.spotted(m, 'vigile')).toBe(1);
  });

  it('dehors, un gardien voit à sa portée et pas à travers les immeubles', async () => {
    const { S, actors, m, x, y, run, clearStreet } = await world(3);
    clearStreet();
    actors.foe(m, 'loin', { at: { x: x + 300, y, a: Math.PI }, guard: { range: 400 } });
    run(0.3);
    expect(actors.spotted(m, 'loin')).toBeGreaterThan(0);
    const { insideSolid } = await import('../src/world/city.js');
    // de l'autre côté du pâté de maisons : à portée, mais un immeuble au milieu
    const north = y - 100;
    let far = north;
    while (!insideSolid(x, far)) far -= 10;
    while (insideSolid(x, far)) far -= 10;
    actors.foe(m, 'cache', { at: { x, y: far, a: Math.PI / 2 }, guard: { range: y - far + 200 } });
    S.players[0].y = y;
    run(0.3);
    expect(actors.spotted(m, 'cache')).toBe(0);
  });

  it('un allié suit à pied, monte avec le meneur, descend avec lui, et les joueurs ne le blessent pas', async () => {
    const { S, player, makePlayer, actors, act, m, x, y, run, clearStreet } = await world(4);
    clearStreet();
    actors.ally(m, 'gege', { at: { x: x - 60, y } });
    player.cmd.mx = 1;
    run(3);
    player.cmd.mx = 0;
    run(3);
    let g = actors.get(m, 'gege');
    expect(player.x).toBeGreaterThan(x + 300);
    expect(Math.hypot(g.x - player.x, g.y - player.y)).toBeLessThan(70);

    const { makeCar } = await import('../src/entities/vehicles.js');
    const car = makeCar('clio', player.x + 30, player.y, 0);
    S.cars.push(car);
    act.enterCar(player, car);
    expect(run(5, () => actors.get(m, 'gege').car === car)).toBe(true);
    player.cmd.fwd = 1;
    run(2);
    player.cmd.fwd = 0;
    g = actors.get(m, 'gege');
    expect(Math.hypot(g.x - car.x, g.y - car.y)).toBeLessThan(1);

    player.cmd.brake = true;
    run(3);
    act.exitCar(player);
    expect(run(2, () => !actors.get(m, 'gege').car)).toBe(true);

    const outsider = makePlayer(player.x, player.y);
    S.players.push(outsider);
    const ped = S.peds.find((p) => p.mission === m),
      { hitPed } = await import('../src/entities/peds.js');
    hitPed(ped, 500, 0, 0, 'player', 0, outsider);
    expect(ped.hp).toBe(100);
  });

  it('un véhicule suit son itinéraire par les rues jusqu’à destination', async () => {
    const { actors, m, run } = await world(5);
    const end = { x: RC(11) - 200, y: RC(9) + LANE };
    actors.car(m, 'fourgon', {
      model: 'trafic',
      at: { x: RC(8) + 100, y: RC(5) + LANE },
      angle: 0,
      route: [end],
      speed: 60,
    });
    expect(run(60, () => actors.get(m, 'fourgon').arrived)).toBe(true);
    const c = actors.get(m, 'fourgon');
    expect(Math.hypot(c.x - end.x, c.y - end.y)).toBeLessThan(60);
  });

  it('à pied, il contourne une voiture arrêtée devant lui au lieu d’attendre qu’elle parte', async () => {
    const { S, player, actors, m, x, y, run, clearStreet } = await world();
    clearStreet();
    Object.assign(player, { x: x - 250, y });
    const { makeCar } = await import('../src/entities/vehicles.js');
    S.cars.push(makeCar('espace', x, y, 0));
    actors.walker(m, 'elle', { at: { x, y: y - 70 }, path: [{ x, y: y + 70 }], speed: 0.7 });
    expect(run(10, () => actors.get(m, 'elle').arrived)).toBe(true);
  });

  it('un poursuivant rattrape la voiture du meneur et l’abîme', async () => {
    const { S, player, actors, act, m, x, y, run, clearStreet } = await world(6);
    clearStreet();
    const { makeCar } = await import('../src/entities/vehicles.js');
    const car = makeCar('clio', x, y + LANE, 0);
    S.cars.push(car);
    act.enterCar(player, car);
    actors.car(m, 'chien', { model: 'golfgti', at: { x: x - 600, y: y + LANE }, angle: 0, mode: 'chase' });
    expect(run(20, () => car.hp < 100)).toBe(true);
  });

  it('un scooter est couché à coups de baguette, les objets se cassent', async () => {
    const { S, player, actors, m, x, y, run, clearStreet } = await world(7);
    clearStreet();
    actors.car(m, 'scooter', { model: 'scooter', at: { x: x + 24, y }, angle: 0 });
    actors.prop(m, 'caisse', { at: { x, y: y + 24 }, kind: 'crate', hp: 20 });
    player.a = 0;
    player.owned.baguette = true;
    player.weapon = 'baguette';
    player.bagDur = 10;
    player.cmd.fire = true;
    run(0.2);
    expect(actors.get(m, 'scooter').alive).toBe(false);
    player.a = Math.PI / 2;
    run(1);
    player.cmd.fire = false;
    expect(actors.get(m, 'caisse').alive).toBe(false);
    expect(S.missionProps[0].broken).toBe(true);
  });

  it('un ennemi abattu ne se relève pas, même s’il n’était pas encore en alerte', async () => {
    const { S, player, actors, m, x, y, run, clearStreet } = await world(10);
    clearStreet();
    const { hitPed } = await import('../src/entities/peds.js');
    actors.foe(m, 'calme', { at: { x: x + 200, y }, aggressive: false });
    actors.foe(m, 'bouscule', { at: { x: x + 200, y: y + 60 }, aggressive: false });
    const [dead, down] = S.peds.filter((p) => p.mission === m);
    hitPed(dead, 999, 3, 0, 'player', 0, player);
    hitPed(down, 10, 8, 0, 'player', 0, player);
    expect([dead.state, down.state]).toEqual(['knock', 'knock']);
    run(3);
    expect(dead.state).toBe('dead');
    expect(down.state).toBe('chase');
    expect(actors.alive(m)).toBe(1);
  });

  it('un protégé armé abat les ennemis en alerte, sans toucher le meneur', async () => {
    const { player, actors, m, x, y, run, clearStreet } = await world(11);
    clearStreet();
    actors.ally(m, 'dede', { at: { x: x - 40, y }, weapon: 'pistol', follow: false });
    actors.foe(m, 'gorille', { at: { x: x + 150, y }, hp: 20 });
    expect(run(15, () => !actors.alive(m, 'gorille'))).toBe(true);
    expect(actors.get(m, 'dede').alive).toBe(true);
    expect(player.wanted).toBe(0);
  });

  it('en légitime défense, la police ne s’en mêle que si la fusillade dure', async () => {
    const { S, player, actors, m, x, y, run, clearStreet } = await world(12);
    clearStreet();
    const { makePed } = await import('../src/entities/peds.js');
    S.peds.push(Object.assign(makePed('crs', x - 200, y + 60), { hx: x - 200, hy: y + 60 })); // un CRS en faction
    actors.foe(m, 'gorille', { at: { x: x + 200, y }, hp: 1e6 });
    run(2);
    Object.assign(player, { weapon: 'pistol', owned: { fists: true, pistol: true }, a: -Math.PI / 2 });
    player.ammo.pistol = 500;
    const fire = (seconds) => {
      for (let i = 0; i < seconds; i++) {
        Object.assign(player, { x, y, hp: 100 });
        player.cmd.fire = true;
        run(1);
      }
    };
    fire(5);
    expect(player.wanted).toBe(0);
    fire(6);
    expect(player.wanted).toBeGreaterThan(0);
  });

  it('plafonne les acteurs de chaque partie, les garde loin des joueurs et les retire tous avec clear', async () => {
    const { S, player, actors, m, run } = await world(8);
    const far = { x: RC(2), y: RC(2) };
    for (let i = 0; i < actors.MAX_ACTORS + 5; i++) actors.foe(m, 'f' + i, { at: far, aggressive: false });
    actors.car(m, 'trop', { model: 'clio', at: far });
    expect(actors.alive(m)).toBe(actors.MAX_ACTORS);
    // une partie pleine n'empêche pas les vagues d'une autre d'apparaître
    const other = { pl: player, team: [player] };
    actors.foe(other, 'vague', { at: far, aggressive: false });
    expect(actors.alive(other, 'vague')).toBe(1);
    actors.clear(other);
    actors.remove(m, 'f0');
    actors.car(m, 'loin', { model: 'clio', at: { x: RC(3) + 200, y: RC(3) } });
    run(1);
    expect(actors.alive(m, 'f')).toBe(actors.MAX_ACTORS - 1);
    expect(actors.alive(m, 'loin')).toBe(1);
    actors.clearActors(player);
    expect(S.peds.some((p) => p.mission)).toBe(false);
    expect(S.cars.some((c) => c.mission)).toBe(false);
    expect(S.missionProps).toEqual([]);
  });

  it('l’équipage d’un fourgon ne descend qu’une fois le véhicule arrêté près de l’équipe', async () => {
    const { actors, m, x, y, run, clearStreet } = await world(13);
    clearStreet();
    actors.car(m, 'van', { model: 'trafic', at: { x: x + 150, y }, crew: [{ weapon: 'bat' }] });
    run(0.2);
    expect(actors.alive(m, 'van.')).toBe(0);
    run(1);
    expect(actors.alive(m, 'van.')).toBe(1);
  });

  it('les tirs des ennemis traversent les joueurs extérieurs et leur voiture', async () => {
    const { S, player, makePlayer, actors, act, m, x, y, run, clearStreet } = await world(14);
    clearStreet();
    const { makeCar } = await import('../src/entities/vehicles.js');
    const walker = makePlayer(x + 70, y),
      driver = makePlayer(x + 130, y),
      car = makeCar('clio', x + 130, y, 0);
    S.players.push(walker, driver);
    S.cars.push(car);
    act.enterCar(driver, car);
    actors.foe(m, 'gars', { at: { x: x + 220, y }, weapon: 'pistol' });
    expect(run(20, () => player.hp < 90)).toBe(true);
    expect([walker.hp, driver.hp, car.hp]).toEqual([100, 100, 100]);
  });

  it('en ligne, les autres voient les passagers, les armes et les objets', async () => {
    const { S, actors, m, x, y, run, clearStreet } = await world(9);
    clearStreet();
    const { makeView, readRow, readProp, snapshotFor } = await import('../src/net/snapshot.js');
    actors.foe(m, 'tireur', { at: { x: x + 500, y }, weapon: 'shotgun', aggressive: false });
    actors.prop(m, 'froid', { at: { x, y: y + 80 }, kind: 'coldunit', solid: false });
    run(0.1);
    const view = makeView(),
      id = S.peds.find((p) => p.mission).id,
      rowOf = (out) =>
        readRow(
          out.p.find((r) => r[0] === id),
          false,
        ),
      out = snapshotFor(view, { x, y }, S, [], 1);
    expect(rowOf(out)).toMatchObject({ actN: 0, seat: 0, weapon: 'shotgun' });
    expect(out.o.map(readProp)).toMatchObject([{ kind: 'coldunit', broken: false, solid: false }]);
    // une arme changée en cours de route est renvoyée
    actors.order(m, 'tireur', { weapon: 'bat' });
    actors.order(m, 'froid', { sabotage: true });
    const next = snapshotFor(view, { x, y }, S, [], 2);
    expect(rowOf(next).weapon).toBe('bat');
    expect(next.o.map(readProp)).toMatchObject([{ broken: true }]);
  });
});
