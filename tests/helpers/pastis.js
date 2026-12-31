// Banc d'essai des missions du commandant Pastis : la ville du serveur, des joueurs qu'on téléporte et un tireur
// automatique. Ça prouve que les étapes s'enchaînent, pas que c'est amusant.
import { vi } from 'vitest';

export async function setup() {
  vi.resetModules();
  const world = await import('../../server/world.js'),
    { S } = await import('../../src/core/state.js'),
    sim = await import('../../src/game/update.js'),
    { SHOPS } = await import('../../src/world/places.js'),
    { OBJ } = await import('../../src/game/objectives.js'),
    { STORIES } = await import('../../src/missions/registry.js');
  const pastis = STORIES.find((s) => s.id === 'pastis');

  /** Fait avancer la ville de `frames` images ; `each` avant chaque pas. */
  const run = (frames, each) => {
    for (let i = 0; i < frames / sim.STEP; i++) {
      each?.();
      sim.update(sim.STEP);
    }
  };
  const act = (pl, k, id, n) => world.action(pl, 'mission', { k, id, n });
  const goto = (pl, at) => {
    if (pl.car) world.carAction(pl, false);
    Object.assign(pl, { x: at.x, y: at.y, z: 0 });
  };
  const player = (name, at) => {
    const pl = world.addPlayer(name);
    // les objectifs paient aussi : déjà faits, seule la prime de la mission bouge le porte-monnaie
    pl.objs = new Set(OBJ.map((o) => o.id));
    goto(pl, at);
    return pl;
  };
  const before = (pl, id) => {
    for (const m of pastis.missions) {
      if (m.id === id) break;
      pl.story.done[m.id] = true;
    }
    return pl;
  };
  /** Lance `id` (les précédentes considérées réussies). */
  const start = (id) => {
    const pl = before(player('Karim', { x: pastis.at.x - 10, y: pastis.at.y }), id);
    run(2);
    if (!act(pl, 'start', id)) throw new Error(`mission ${id} refusée`);
    return pl;
  };
  const join = (id, leader) => {
    const pl = before(player('Sami', { x: leader.x + 10, y: leader.y }), id);
    if (!act(pl, 'join', id)) throw new Error(`impossible de rejoindre ${id}`);
    return pl;
  };
  const hold = (pl, frames) => {
    pl.cmd.use = true;
    run(frames);
    pl.cmd.use = false;
    run(1);
  };
  const shop = (word) => {
    const s = SHOPS.find((x) => x.name.includes(word));
    return { x: s.dx, y: s.dy };
  };
  const actors = () => [...S.peds, ...S.cars, ...S.missionProps].filter((e) => e.actor && !e.remove);
  const actor = (key) => actors().find((e) => e.actor.key === key);
  const foes = () => S.peds.filter((p) => p.actor?.role === 'foe' && p.actor.engaged && p.hp > 0);
  const near = (pl, a) => Math.hypot(a.x - pl.x, a.y - pl.y);

  /** Tire ou frappe l'ennemi le plus proche jusqu'à ce qu'il n'en reste plus (30 s au plus). Images écoulées. */
  const fight = (pl, limit = 30 * 60) => {
    let t = 0;
    for (; t < limit && foes().length && !pl.over; t += sim.STEP) {
      const [p] = foes().sort((a, b) => near(pl, a) - near(pl, b));
      const d = near(pl, p),
        reach = pl.weapon === 'fists' ? 24 : 200;
      pl.cmd.look = false;
      pl.a = Math.atan2(p.y - pl.y, p.x - pl.x);
      if (d > reach && !pl.car) {
        pl.x += Math.cos(pl.a) * 2.1 * sim.STEP;
        pl.y += Math.sin(pl.a) * 2.1 * sim.STEP;
      }
      pl.cmd.fire = d <= reach + 10;
      run(sim.STEP);
    }
    pl.cmd.fire = false;
    run(2);
    return t;
  };

  /** Écourte le temps de l'étape en cours. */
  const expire = () => {
    S.runs[0].time = 1;
    run(2);
  };

  /** Arme au poing, braquée sur `at` (ou baissée sans `at`). */
  const aim = (pl, at) => {
    if (at) pl.weapon = 'pistol';
    Object.assign(
      pl.cmd,
      at ? { aimHeld: true, look: true, lookX: at.x, lookY: at.y } : { aimHeld: false, look: false },
    );
  };
  /** Relance `id` après un échec, sans attendre le délai. */
  const restart = (pl, id) => {
    pl.story.cd = {};
    goto(pl, { x: pastis.at.x - 10, y: pastis.at.y });
    run(2);
    if (!act(pl, 'start', id)) throw new Error(`mission ${id} refusée`);
  };

  return {
    world,
    S,
    sim,
    pastis,
    run,
    act,
    goto,
    player,
    start,
    restart,
    join,
    hold,
    shop,
    actors,
    actor,
    fight,
    expire,
    aim,
  };
}
