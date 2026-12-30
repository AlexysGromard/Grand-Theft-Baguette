// Combat entre joueurs en ligne : c'est le serveur qui juge les coups (arme, munitions, cadence, portée),
// en tenant compte de la latence du tireur.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromOctant } from '../src/core/utils.js';
import { posAt, recordTrail, rewindOf, MAX_REWIND } from '../src/systems/rewind.js';

describe('compensation de latence', () => {
  it('retrouve la position passée d un joueur, interpolée entre deux états reçus', () => {
    const pl = { x: 200, y: 0 };
    recordTrail(pl, 0, 0, 0, 0);
    recordTrail(pl, 10, 100, 0, 0);
    recordTrail(pl, 20, 200, 0, 20); // il saute
    expect(posAt(pl, 0, 20)).toBe(pl);
    expect(posAt(pl, 5, 20)).toEqual({ x: 150, y: 0, h: 10 });
    expect(posAt(pl, 15, 20)).toEqual({ x: 50, y: 0, h: 0 });
    // sans historique (solo) : la position actuelle
    expect(posAt({ x: 1, y: 2 }, 10, 20)).toEqual({ x: 1, y: 2 });
  });

  it('plafonne le retard accordé, même à un client qui traîne exprès', () => {
    expect(rewindOf(0, 0)).toBe(0);
    expect(rewindOf(100, 135)).toBeCloseTo(235 / 16.667);
    expect(rewindOf(5000, 135)).toBe(MAX_REWIND);
    const pl = { x: 500, y: 0 };
    for (let t = 0; t <= 100; t += 5) recordTrail(pl, t, t * 5, 0);
    expect(posAt(pl, 1000, 100).x).toBeGreaterThanOrEqual((100 - MAX_REWIND) * 5 - 25);
  });
});

let world, S, advance, insideSolid;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ advance } = await import('../src/game/update.js'));
  ({ insideSolid } = await import('../src/world/city.js'));
});

/** Deux joueurs face à face sur une chaussée dégagée, sans passant ni voiture autour. */
function duel(gap = 80) {
  const spot = S.cars.find(
    (c) =>
      c.parked &&
      Array.from({ length: 61 }, (_, i) => i * 10 - 100).every((d) => !insideSolid(c.x + d, c.y, true)),
  );
  const a = world.addPlayer('Alice'),
    b = world.addPlayer('Bob');
  Object.assign(a, { x: spot.x - 100, y: spot.y, a: 0 });
  Object.assign(b, { x: spot.x - 100 + gap, y: spot.y, a: Math.PI });
  calm(a);
  S.pickups = S.pickups.filter((k) => Math.hypot(k.x - a.x, k.y - a.y) > 1200);
  return { a, b };
}
// la ville se repeuple au hasard : on écarte passants et voitures qui pourraient arrêter une balle
function calm(a) {
  const far = (e) => Math.hypot(e.x - a.x, e.y - a.y) > 1200;
  S.peds = S.peds.filter(far);
  S.cars = S.cars.filter(far);
}
function arm(pl, w = 'pistol', n = 10) {
  pl.owned[w] = true;
  pl.ammo[w] = n;
  world.commandFromClient(pl, { fire: true, weapon: w });
}
function run(frames, a) {
  for (let i = 0; i < frames; i++) {
    advance(1);
    if (a) calm(a);
  }
}

describe('combat entre joueurs', { timeout: 30_000 }, () => {
  it('une balle blesse un autre joueur, et le tireur entend qu il a touché', () => {
    const { a, b } = duel();
    a.rewind = 0;
    arm(a, 'pistol', 1);
    run(20, a);
    expect(a.ammo.pistol).toBe(0);
    expect(b.hp).toBe(100 - 26);
    world.tick();
    const fx = world.snapshot(a, 0).fx;
    expect(fx.some((e) => e[0] === 's' && e[3] === 'hit')).toBe(true);
  });

  it('touche là où le tireur voyait sa cible, pas là où elle est maintenant', () => {
    for (const [rewind, hurt] of [
      [15, true],
      [0, false],
    ]) {
      const { a, b } = duel();
      const x = b.x,
        y = b.y;
      // Bob se tenait dans la ligne de mire jusqu'à il y a 7 images, puis s'est écarté de 60
      b.trail = null;
      recordTrail(b, S.time - 40, x, y);
      recordTrail(b, S.time - 8, x, y);
      recordTrail(b, S.time - 7, x, y + 60);
      b.y = y + 60;
      a.rewind = rewind;
      arm(a, 'pistol', 1);
      run(20, a);
      expect(b.hp < 100).toBe(hurt);
      world.removePlayer(a);
      world.removePlayer(b);
    }
  });

  it('les coups de poing, les explosions et les voitures blessent aussi les autres joueurs', async () => {
    const { blast } = await import('../src/entities/vehicles.js');
    const { a, b } = duel(20);
    arm(a, 'fists');
    run(2, a);
    expect(b.hp).toBe(100 - 14);
    const [x, y] = fromOctant(b.hitDir); // le coup vient d'Alice
    expect(x * (b.x - a.x) + y * (b.y - a.y)).toBeGreaterThan(0);
    world.commandFromClient(a, { fire: false, weapon: 'fists' });
    blast(b.x, b.y + 30, 110, a);
    expect(b.hp).toBeLessThan(86 - 30);
  });

  it('un passant frappé sursaute dans le sens du coup, aussi chez les autres joueurs', async () => {
    const { hitPed, makePed } = await import('../src/entities/peds.js');
    const { readRow } = await import('../src/net/snapshot.js');
    const pl = world.addPlayer(),
      p = makePed('civ', pl.x + 40, pl.y);
    S.peds.push(p);
    hitPed(p, 1, 0, 1, 'player', 'fist', pl);
    const seen = readRow(
      world.snapshot(pl, 0).p.find((r) => r[0] === p.id),
      false,
    );
    expect(seen.hurt).toBe(true);
    expect(fromOctant(seen.hitDir)[1]).toBeCloseTo(1);
  });

  it('pousser une porte est un geste de piéton : au garage, en voiture, la main reste au volant', async () => {
    const { interact } = await import('../src/entities/player.js');
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { SHOPS } = await import('../src/world/places.js');
    const pl = world.addPlayer(),
      sh = SHOPS.find((s) => s.kind === 'garage');
    Object.assign(pl, { x: sh.dx, y: sh.dy });
    interact(pl);
    expect(pl.doorN).toBe(1);
    pl.car = makeCar('clio', pl.x, pl.y, 0);
    interact(pl);
    expect(pl.doorN).toBe(1);
  });

  it('un joueur tué lâche une partie de son argent, que le tueur ramasse ; le tueur prend une étoile', () => {
    const { a, b } = duel();
    a.rewind = 0;
    b.hp = 10;
    b.money = 400;
    arm(a, 'pistol', 1);
    run(20, a);
    expect(b.over?.type).toBe('dead');
    expect(b.money).toBe(300);
    const cash = S.pickups.find((k) => k.kind === 'cash' && k.v === 100);
    expect(Math.hypot(cash.x - b.x, cash.y - b.y)).toBeLessThan(1);
    expect(a.wanted).toBe(1);
    expect(b.toasts.some((t) => t.s.includes('Alice'))).toBe(true);
    expect(world.takeKills()).toEqual([['Alice', 'Bob', 'pistol']]);
    expect(world.takeKills()).toEqual([]);
    // Bob, mort, ne ramasse rien ; Alice passe dessus et empoche les billets
    const before = a.money;
    a.x = cash.x;
    a.y = cash.y;
    run(1);
    expect(a.money).toBe(before + 100);
    expect(a.pickN).toBe(1); // il s'est baissé
  });

  it('le tueur gagne une étoile de plus à chaque élimination, jusqu à cinq', () => {
    const { a, b } = duel();
    a.rewind = 0;
    a.wanted = 2;
    a.heat = 35;
    b.hp = 1;
    arm(a, 'pistol', 1);
    run(20, a);
    expect(a.wanted).toBe(3);
  });

  it('une mort sans adversaire (sa propre grenade) n est attribuée à personne', async () => {
    const { blast } = await import('../src/entities/vehicles.js');
    const { a } = duel();
    a.money = 400;
    blast(a.x, a.y, 110, a);
    blast(a.x, a.y, 110, a);
    expect(a.over?.type).toBe('dead');
    expect(a.money).toBe(400);
    expect(world.takeKills()).toEqual([]);
    expect(a.wanted).toBeLessThan(5);
  });

  it('un client modifié ne peut pas tirer sans arme, sans munitions, plus vite ou plus loin', () => {
    const { a, b } = duel();
    a.rewind = 0;
    world.commandFromClient(a, { fire: true, weapon: 'famas' }); // pas de FAMAS
    run(30, a);
    expect(b.hp).toBe(100);
    a.owned.pistol = true;
    world.commandFromClient(a, { fire: true, weapon: 'pistol' }); // pas de balles
    run(30, a);
    expect(b.hp).toBe(100);
    // cadence : une seconde de gâchette enfoncée avec 100 balles, au rythme du pistolet seulement
    a.ammo.pistol = 100;
    b.hp = 1000;
    run(60, a);
    const shots = 100 - a.ammo.pistol;
    expect(shots).toBeLessThanOrEqual(Math.ceil(60 / 13));
    expect(1000 - b.hp).toBeLessThanOrEqual(shots * 26);
    // portée : la balle est celle du serveur, qui s'éteint bien avant 1 000 unités
    a.cd = 0;
    advance(0.5);
    const shot = S.bullets.find((u) => u.by === a);
    expect(shot.life * Math.hypot(shot.vx, shot.vy)).toBeLessThan(700);
  });

  it('une voiture lancée renverse un joueur à pied, et la mort compte pour son conducteur', async () => {
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { a, b } = duel(200);
    const car = makeCar('clio', a.x, a.y, 0);
    S.cars.push(car);
    expect(world.carAction(a, true)?.id).toBe(car.id);
    b.hp = 10;
    car.vx = 4; // le navigateur d'Alice annonce sa vitesse ; le serveur prolonge la voiture
    for (let i = 0; i < 60 && !b.over; i++) advance(1);
    expect(b.over?.type).toBe('dead');
    expect(world.takeKills()).toEqual([['Alice', 'Bob', 'car']]);
  });

  it('une voiture qui explose tue son conducteur au compte de celui qui l a abîmée, s il y a peu', async () => {
    const { makeCar, carDamage } = await import('../src/entities/vehicles.js');
    for (const [ago, credited] of [
      [60, true],
      [3000, false],
    ]) {
      const { a, b } = duel(300);
      const car = makeCar('clio', b.x, b.y, 0);
      S.cars.push(car);
      world.carAction(b, true);
      Object.assign(car, { lastHitBy: a, lastHitT: S.time - ago });
      b.hp = 5;
      carDamage(car, 40);
      expect(b.over?.type).toBe('dead');
      expect(world.takeKills().length).toBe(credited ? 1 : 0);
      world.removePlayer(a);
      world.removePlayer(b);
    }
  });

  it('on sort un autre joueur de sa voiture et on part avec, son navigateur l apprend', async () => {
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { a, b } = duel(30);
    const car = makeCar('clio', b.x, b.y, 0);
    S.cars.push(car);
    world.carAction(b, true);
    expect(b.car).toBe(car);
    world.snapshot(b, 0);
    expect(world.carAction(a, true)).toMatchObject({ id: car.id });
    expect([a.car, car.player, b.car]).toEqual([car, a, null]);
    const me = world.snapshot(b, 0).me;
    expect(me.car).toBe(0);
    expect(Math.hypot(me.x - car.x, me.y - car.y)).toBeLessThan(60);
    expect(me.toasts.some((s) => s.includes('Alice'))).toBe(true);
  });
});
