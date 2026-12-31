// La ville du serveur : ce qu'il accepte des navigateurs (positions, voitures) et ce qu'il refuse.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, insideSolid;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ insideSolid } = await import('../src/world/city.js'));
});

// rien ne barre les 300 unités à l'est (les tests de marche avancent vers l'est)
const clearEast = (c) =>
  Array.from({ length: 31 }, (_, i) => i * 10).every((d) => !insideSolid(c.x + d, c.y, true));
// un joueur posé à côté d'une voiture garée, dont la dernière position date de `ms` millisecondes
function besideParkedCar(ms = 100, walk = true) {
  const pl = world.addPlayer(),
    car = S.cars.find((c) => c.parked && !c.wreck && (!walk || clearEast(c)));
  pl.x = car.x;
  pl.y = car.y;
  pl.movedAt = performance.now() - ms;
  return { pl, car };
}
const state = (o) => ({ a: 0, vx: 0, vy: 0, moving: true, low: false, ...o });

describe('serveur : déplacements envoyés par les navigateurs', { timeout: 30_000 }, () => {
  it('accepte un pas de marche et refuse une téléportation', () => {
    const { pl } = besideParkedCar();
    const x = pl.x;
    expect(world.moveFromClient(pl, state({ x: x + 10, y: pl.y }))).toBe(null);
    expect(pl.x).toBe(x + 10);
    pl.movedAt = performance.now() - 100;
    expect(world.moveFromClient(pl, state({ x: x + 2000, y: pl.y }))).toMatchObject({ x: x + 10, y: pl.y });
    expect(pl.x).toBe(x + 10);
  });

  it('un tricheur qui multiplie les messages ne va pas plus vite qu en courant', () => {
    const { pl } = besideParkedCar(0);
    pl.budget = 0;
    const x0 = pl.x;
    // 40 messages par seconde pendant 2 s, chacun 25 unités plus loin (~6 fois la course)
    for (let i = 0; i < 80; i++) {
      pl.movedAt -= 25;
      world.moveFromClient(pl, state({ x: pl.x + 25, y: pl.y }));
    }
    const run = world.FOOT_MAX * 120; // 2 s de course (sur un bateau qui avance), marge comprise
    expect(pl.x - x0).toBeLessThanOrEqual(run + 1);
    expect(pl.x - x0).toBeGreaterThan(run * 0.5);
  });

  it('renvoie toute la ville à un navigateur qui a perdu le fil, au plus une fois par seconde', () => {
    const { pl } = besideParkedCar();
    const first = world.snapshot(pl, 0);
    expect(first.full).toBe(true);
    expect(first.nc.length).toBeGreaterThan(0);
    expect(world.snapshot(pl, 0)).toMatchObject({ full: false, nc: [] });
    world.resetView(pl);
    const again = world.snapshot(pl, 0);
    expect(again.full).toBe(true);
    expect(again.nc.length).toBe(first.nc.length);
    world.resetView(pl); // trop tôt : ignoré
    expect(world.snapshot(pl, 0).full).toBe(false);
  });

  it('fait monter et descendre de voiture, sans inverser sur un message répété', () => {
    const { pl, car } = besideParkedCar();
    expect(world.carAction(pl, false)).toBe(null);
    const r = world.carAction(pl, true);
    expect(r.id).toBe(car.id);
    expect(pl.car).toBe(car);
    expect(car.player).toBe(pl);
    expect(world.carAction(pl, true)).toBe(null);
    const out = world.carAction(pl, false);
    expect(out.id).toBe(0);
    expect(pl.car).toBe(null);
    expect(car.player).toBe(false);
    expect(Math.hypot(out.x - car.x, out.y - car.y)).toBeLessThan(60);
  });

  it('suit la voiture conduite par le navigateur, dans la limite de sa vitesse', () => {
    const { pl, car } = besideParkedCar();
    world.carAction(pl, true);
    const x0 = car.x,
      y0 = car.y;
    // 100 ms à fond : ~6 images, moins de 60 unités
    pl.movedAt = performance.now() - 100;
    expect(world.moveFromClient(pl, state({ car: car.model, x: x0, y: y0, a: car.a, vx: 1, vy: 0 }))).toBe(
      null,
    );
    expect([car.vx, pl.x]).toEqual([1, x0]);
    pl.movedAt = performance.now() - 100;
    const fix = world.moveFromClient(pl, state({ car: car.model, x: x0 + 1500, y: y0, a: car.a }));
    expect(fix).toMatchObject({ x: x0, y: y0, car: car.id });
    expect(car.x).toBe(x0);
  });

  it('ignore les messages partis avant de monter ou de descendre de voiture', () => {
    const { pl, car } = besideParkedCar();
    const x0 = car.x,
      a0 = car.a;
    world.carAction(pl, true);
    // le navigateur n'a pas encore la réponse : il envoie encore le piéton, à côté et tourné ailleurs
    pl.movedAt = performance.now() - 66;
    expect(world.moveFromClient(pl, state({ x: x0 + 15, y: car.y, a: a0 + 1.5 }))).toBe(null);
    expect([car.x, car.a]).toEqual([x0, a0]);
    world.carAction(pl, false);
    const px = pl.x;
    pl.movedAt = performance.now() - 66;
    expect(world.moveFromClient(pl, state({ car: car.model, x: x0 + 5, y: car.y }))).toBe(null);
    expect(pl.x).toBe(px);
  });

  it('fait descendre un joueur dont le navigateur se croit à pied depuis plus d une seconde', () => {
    const { pl, car } = besideParkedCar();
    world.carAction(pl, true);
    pl.modeAt = performance.now() - 1500;
    const fix = world.moveFromClient(pl, state({ x: car.x, y: car.y }));
    expect(pl.car).toBe(null);
    expect(fix).toEqual({ x: pl.x, y: pl.y });
  });

  it('ne ramène pas en arrière un joueur dont les messages arrivent groupés (serveur en retard)', () => {
    const { pl } = besideParkedCar(66);
    pl.budget = 0;
    let t = 1000;
    world.moveFromClient(pl, state({ t, x: pl.x, y: pl.y }));
    // le serveur a calé 2 s : 30 messages d'une course normale arrivent au même instant
    pl.movedAt = performance.now() - 2000;
    for (let i = 0; i < 30; i++) {
      t += 66.7;
      expect(world.moveFromClient(pl, state({ t, x: pl.x + 3.3 * 4, y: pl.y }))).toBe(null);
      pl.movedAt = performance.now();
    }
  });

  it('juge lui-même si le joueur court, sans se fier à ce qu il annonce', () => {
    const { pl } = besideParkedCar(66);
    let t = 1000;
    const go = (speed) => {
      for (let i = 0; i < 12; i++) {
        t += 66.7;
        pl.budget = 100;
        world.moveFromClient(pl, state({ t, x: pl.x, y: pl.y + (i % 2 ? 4 : -4) * speed, moving: true }));
        pl.movedAt = performance.now() - 66.7;
      }
    };
    go(2.1);
    expect(pl.cmd.run).toBe(false);
    go(3.3);
    expect(pl.cmd.run).toBe(true);
    go(2.1);
    expect(pl.cmd.run).toBe(false);
  });

  it('un tricheur qui met du temps de côté ne peut pas le dépenser d un coup pour sauter loin', async () => {
    const { RIVER } = await import('../src/world/seine.js');
    // au milieu de la Seine (permise à pied, à cause des bateaux) : rien ne barre la route sur des milliers d'unités
    const pl = world.addPlayer();
    pl.x = 3000;
    pl.y = (RIVER.y0 + RIVER.y1) / 2;
    pl.movedAt = performance.now();
    let t = 0;
    world.moveFromClient(pl, state({ t, x: pl.x, y: pl.y }));
    // 10 s sans bouger en n'annonçant presque rien, puis des messages qui réclament une seconde chacun
    for (let i = 0; i < 150; i++) {
      pl.movedAt -= 66;
      t += 1;
      world.moveFromClient(pl, state({ t, x: pl.x, y: pl.y }));
    }
    const x0 = pl.x;
    for (let i = 0; i < 20; i++) {
      pl.movedAt -= 10;
      t += 500;
      world.moveFromClient(pl, state({ t, x: pl.x + 150, y: pl.y }));
    }
    // au plus la réserve, plus une seconde rattrapée, l'avance permise et le temps réellement passé
    const most = world.FOOT_MAX * (30 + (1000 + 250 + 200) / 16.667) + 24;
    expect(pl.x - x0).toBeLessThanOrEqual(most);
  });

  it('un tricheur qui avance son horloge ne gagne pas de temps', () => {
    const { pl } = besideParkedCar(0);
    pl.budget = 0;
    const x0 = pl.x;
    let t = 0;
    // un message toutes les 25 ms qui en annonce 1000, et avance de 25 unités à chaque fois
    for (let i = 0; i < 80; i++) {
      pl.movedAt -= 25;
      t += 1000;
      world.moveFromClient(pl, state({ t, x: pl.x + 25, y: pl.y }));
    }
    const run = world.FOOT_MAX * 120 + 30 * world.FOOT_MAX + 24; // 2 s de course, plus la réserve
    expect(pl.x - x0).toBeLessThanOrEqual(run);
  });

  it('la voiture d un joueur avance sur sa lancée entre deux messages, sans physique du serveur', async () => {
    const { pl, car } = besideParkedCar();
    world.carAction(pl, true);
    car.vx = car.vy = 0;
    S.players[0].cmd.fwd = 1; // accélérateur enfoncé : ignoré, c'est le navigateur qui conduit
    const x0 = car.x,
      y0 = car.y,
      { advance } = await import('../src/game/update.js');
    for (let i = 0; i < 60; i++) advance(1);
    expect(Math.hypot(car.x - x0, car.y - y0)).toBeLessThan(2);
    car.vx = 2;
    for (let i = 0; i < 10; i++) advance(1);
    expect(car.x).toBeGreaterThan(x0 + 10);
    expect(pl.x).toBe(car.x);
  });
});

describe('serveur : tir, état personnel et effets', { timeout: 30_000 }, () => {
  it('tire seulement avec une arme possédée et chargée, et envoie le tir et le son aux joueurs proches', async () => {
    const { advance } = await import('../src/game/update.js');
    const { pl } = besideParkedCar(100, false);
    const other = world.addPlayer();
    other.x = pl.x + 5000; // trop loin pour voir ou entendre
    world.commandFromClient(pl, { fire: true, weapon: 'pistol' });
    expect(pl.weapon).toBe('fists'); // pas encore de pistolet
    pl.owned.pistol = true;
    pl.ammo.pistol = 3;
    world.commandFromClient(pl, { fire: true, weapon: 'pistol' });
    expect(pl.weapon).toBe('pistol');
    advance(1);
    world.tick();
    expect(pl.ammo.pistol).toBe(2);
    const m = world.snapshot(pl, 0);
    expect(m.me.ammo.slice(0, 2)).toEqual([2, 0]); // pistolet, fusil, puis les autres armes
    expect(m.fx.some((e) => e[0] === 'u')).toBe(true);
    expect(m.fx.some((e) => e[0] === 's' && e[3] === 'weapon' && e[4][0] === 'pistol')).toBe(true);
    const far = world.snapshot(other, 0);
    expect(far.fx.some((e) => e[0] === 'u' || e[3] === 'weapon')).toBe(false);
    world.clearFx();
    expect(world.snapshot(pl, 0).fx).toEqual([]);
  });

  it('les messages et les sons personnels ne vont qu au joueur concerné', async () => {
    const { addWanted } = await import('../src/entities/player.js');
    const { pl } = besideParkedCar();
    const other = world.addPlayer();
    other.x = pl.x;
    other.y = pl.y;
    addWanted(pl, 1, 'Test');
    world.tick();
    const mine = world.snapshot(pl, 0),
      theirs = world.snapshot(other, 0);
    expect(mine.me.wanted).toBe(1);
    expect(mine.me.toasts.some((s) => s.includes('Test'))).toBe(true);
    expect(mine.fx.some((e) => e[3] === 'alert')).toBe(true);
    expect(mine.fx.every((e) => e.length <= 9 && typeof e[6] !== 'object')).toBe(true);
    expect(theirs.me.wanted).toBe(0);
    expect(theirs.me.toasts).toEqual([]);
    expect(theirs.fx.some((e) => e[3] === 'alert')).toBe(false);
    // un message n'est envoyé qu'une fois
    expect(world.snapshot(pl, 0).me.toasts).toEqual([]);
  });

  it('le navigateur ignore un état ou un effet mal formé', async () => {
    const { readPersonal } = await import('../src/net/personal.js');
    const { readFx } = await import('../src/net/fx.js');
    const { pl } = besideParkedCar();
    const me = world.snapshot(pl, 0).me;
    expect(readPersonal(me)).toMatchObject({ hp: 100, money: 300, owned: { fists: true }, over: null });
    expect(readPersonal({ ...me, money: 'beaucoup' })).toBe(null);
    expect(readPersonal({ ...me, owned: ['bazooka', 'constructor'] }).owned).toEqual({ fists: true });
    expect(readPersonal({ ...me, big: ['<b>', 'x', 'url(x)', 1] }).big.c).toBe('#fff');
    expect(readFx(['s', 0, 0, 'constructor', [1], 0])).toMatchObject({ name: 'constructor' }); // audio.js filtre
    expect(readFx(['s', 0, 0, 'gun', [{}], 0])).toBe(null);
    expect(readFx(['s', 0, 0, 'Gun()', [], 0])).toBe(null);
    expect(readFx(['u', 0, 0, 1, 1, 1e6, 0])).toBe(null);
    expect(readFx(['t', 0, 0, 'x'.repeat(500), '#fff', 16])).toBe(null);
    expect(readFx(['p', 0, 0, 1, 1, 10, 10, 2, 7])).toBe(null);
    expect(readFx(['z', 0, 0])).toBe(null);
    expect(readFx(null)).toBe(null);
  });
});

describe('serveur : boutiques, livraisons et objectifs de chaque joueur', { timeout: 30_000 }, () => {
  const at = async (pl, kind) => {
    const { SHOPS } = await import('../src/world/places.js');
    const sh = SHOPS.find((s) => s.kind === kind);
    pl.x = sh.dx;
    pl.y = sh.dy;
  };

  it('vend seulement à qui est devant le comptoir et peut payer', async () => {
    const pl = world.addPlayer();
    expect(world.buy(pl, 0).ok).toBe(false); // loin de toute boutique
    await at(pl, 'armurerie');
    pl.money = 100;
    expect(world.buy(pl, 0)).toMatchObject({ ok: false }); // pistolet à 300 €
    expect(pl.owned.pistol).toBeFalsy();
    pl.money = 1000;
    expect(world.buy(pl, 0).ok).toBe(true);
    expect(pl.owned.pistol).toBe(true);
    expect(pl.money).toBe(1000 - 360 + 100); // 300 € HT + 20 % de TVA, + la prime de l objectif « arme »
    expect(pl.fisc.tva).toBe(60);
    expect(world.buy(pl, 0).ok).toBe(false); // déjà possédé
    expect(world.buy(pl, 99).ok).toBe(false);
  });

  it('chaque joueur a ses objectifs et sa livraison', async () => {
    const a = world.addPlayer(),
      b = world.addPlayer();
    await at(a, 'grec');
    await at(b, 'grec');
    a.money = b.money = 100;
    expect(world.buy(a, 0).ok).toBe(true); // grec-frites : objectif « grec »
    expect([...a.objs]).toEqual(['grec']);
    expect(b.objs?.size || 0).toBe(0);
    expect(world.buy(a, 3).ok).toBe(true); // livraison
    expect(a.job).toBeTruthy();
    expect(b.job).toBe(null);
    const me = world.snapshot(a, 0).me;
    expect(me.objs).toEqual(['grec']);
    expect(me.job[4]).toBe(a.job.name);
    expect(world.snapshot(b, 0).me.job).toBe(null);
  });

  it('une voiture repeinte au garage change aussi chez ceux qui la voient', async () => {
    const { pl, car } = besideParkedCar();
    const watcher = world.addPlayer();
    watcher.x = car.x;
    watcher.y = car.y;
    world.snapshot(watcher, 0);
    world.carAction(pl, true);
    await at(pl, 'garage');
    car.x = pl.x;
    car.y = pl.y;
    pl.money = 500;
    const before = car.color;
    expect(world.buy(pl, 0).ok).toBe(true);
    expect(car.color).not.toBe(before);
    watcher.x = car.x;
    watcher.y = car.y;
    const looks = world.snapshot(watcher, 0).nc;
    expect(looks.find((l) => l.id === car.id)?.color).toBe(car.color);
  });
});

describe('serveur : une ville qui ne grossit pas', { timeout: 30_000 }, () => {
  it('retire les voitures abandonnées loin de tous, garde les garées et celles des joueurs présents', async () => {
    const { update } = await import('../src/game/update.js');
    const { makeCar } = await import('../src/entities/vehicles.js');
    const pl = world.addPlayer(),
      far = { x: pl.x + 3000, y: pl.y };
    const at = (props) => Object.assign(makeCar('clio', far.x, far.y, 0), props);
    // conducteur parti, voiture volée puis laissée : rien ne la retient
    const left = at({}),
      parked = at({ parked: true }),
      mine = at({ owner: pl }),
      gone = at({ owner: world.addPlayer() });
    S.cars.push(left, parked, mine, gone);
    world.removePlayer(gone.owner);
    update(0.5);
    expect(S.cars).not.toContain(left);
    expect(S.cars).not.toContain(gone);
    expect(S.cars).toContain(parked);
    expect(S.cars).toContain(mine);
    expect(world.census().cars).toBe(S.cars.length);
  });

  it('garde une voiture abandonnée tant qu un joueur est assez près pour la voir', async () => {
    const { update } = await import('../src/game/update.js');
    const { makeCar } = await import('../src/entities/vehicles.js');
    const pl = world.addPlayer(),
      c = makeCar('clio', pl.x + 300, pl.y, 0);
    S.cars.push(c);
    update(0.5);
    expect(S.cars).toContain(c);
  });
});

describe(
  'serveur : appartements et voitures achetées, d une connexion à l autre',
  { timeout: 30_000 },
  () => {
    // ce que fait room.js quand un joueur part : parking rangé, progression enregistrée, puis départ
    async function leave(pl) {
      const { leaveHomes } = await import('../src/systems/homes.js');
      const { progressOf } = await import('../src/game/progress.js');
      leaveHomes(pl);
      const saved = JSON.parse(JSON.stringify(progressOf(pl)));
      world.removePlayer(pl);
      return saved;
    }
    async function comeBack(saved) {
      const { applyProgress, readProgress } = await import('../src/game/progress.js');
      const pl = world.addPlayer();
      applyProgress(pl, readProgress(saved));
      return pl;
    }
    const at = async (pl, kind) => {
      const { SHOPS } = await import('../src/world/places.js');
      const sh = SHOPS.find((s) => s.kind === kind);
      Object.assign(pl, { x: sh.dx, y: sh.dy });
    };
    const itemOf = async (pl, kind, pred) =>
      (await import('../src/systems/shops.js')).shopItems(pl, kind).findIndex(pred);

    it('une voiture achetée en ligne se retrouve après une reconnexion, avec ce qu on y a payé', async () => {
      const { carsOut } = await import('../src/systems/homes.js');
      const { advance } = await import('../src/game/update.js');
      const pl = world.addPlayer();
      pl.money = 1e7;
      await at(pl, 'immo');
      expect(world.buy(pl, await itemOf(pl, 'immo', (it) => it.ownHome === 'studio')).ok).toBe(true);
      await at(pl, 'concession');
      expect(world.buy(pl, await itemOf(pl, 'concession', (it) => it.ownCar === 'clio')).ok).toBe(true);
      expect(world.buy(pl, await itemOf(pl, 'concession', (it) => it.ownCar === 'p911')).ok).toBe(true);
      // une place au studio : la Clio y est rangée, la Porsche attend devant la concession
      expect(pl.garage.studio).toEqual(['clio']);
      expect(carsOut(pl)).toEqual(['p911']);
      const porsche = S.cars.find((c) => c.owner === pl && c.model === 'p911');
      // tunée au garage (payé), puis on se déconnecte sans l'avoir rangée
      world.carAction(pl, true);
      expect(pl.car).toBe(porsche);
      await at(pl, 'garage');
      Object.assign(porsche, { x: pl.x, y: pl.y });
      const tuneAt = await itemOf(pl, 'garage', (it) => /tuning/.test(it.l));
      expect(world.buy(pl, tuneAt).ok).toBe(true);
      expect(porsche.tuned).toBe(true);
      const money = pl.money,
        saved = await leave(pl);
      expect(S.cars.some((c) => c.owner === pl && !c.remove)).toBe(false);
      // retour : tout est là, la Porsche au dépôt, et le voiturier la ramène tunée
      const back = await comeBack(saved);
      expect(back.money).toBe(money);
      expect(back.homes).toContain('studio');
      expect(back.cars.sort()).toEqual(['clio', 'p911']);
      expect(back.garage.studio).toEqual(['clio']);
      await at(back, 'boulangerie');
      expect(world.action(back, 'valet', 'p911')?.ok).toBe(true);
      for (let i = 0; i < 400 && back.valet; i++) advance(1);
      const delivered = S.cars.find((c) => c.owner === back && c.model === 'p911' && !c.remove);
      expect(delivered).toBeTruthy();
      expect(delivered.tuned).toBe(true);
    });
  },
);
