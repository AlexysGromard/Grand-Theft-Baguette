// Banc d'essai des missions de Josiane : la ville du serveur, des joueurs, et de quoi jouer les étapes.
import { vi } from 'vitest';

/** Une ville neuve et seedée, avec un joueur devant Josiane. */
async function josianeWorld(seed = 7) {
  vi.resetModules();
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const world = await import('../server/world.js');
  const { S } = await import('../src/core/state.js');
  const sim = await import('../src/game/update.js');
  const { vehicleAction } = await import('../src/entities/player.js');
  const { STORIES } = await import('../src/missions/registry.js');
  const { insideSolid } = await import('../src/world/city.js');
  const josiane = STORIES[0];

  /** Fait avancer la ville de `frames` images (60 par seconde). */
  const run = (frames) => {
    for (let i = 0; i < frames / sim.STEP; i++) sim.update(sim.STEP);
  };
  const join = (name, dx = -10) => {
    const pl = world.addPlayer(name);
    Object.assign(pl, { x: josiane.at.x + dx, y: josiane.at.y });
    return pl;
  };
  const act = (pl, k, id, n) => world.action(pl, 'mission', { k, id, n });
  const at = (pl, p) => Object.assign(pl.car || pl, { x: p.x, y: p.y, vx: 0, vy: 0, fwd: 0 });
  /** Maintient E `frames` images, à l'endroit `p`. */
  const hold = (pl, p, frames) => {
    at(pl, p);
    pl.cmd.use = true;
    run(frames);
    pl.cmd.use = false;
    run(2);
  };
  const choose = (pl, id) => act(pl, 'choose', id, pl.choice.n);
  const enter = (pl, car) => {
    Object.assign(pl, { x: car.x, y: car.y });
    vehicleAction(pl);
  };
  const actor = (key) => S.runs[0]?.m.get(key);
  const said = (pl, text) => pl.talk.some((t) => t.text.includes(text));
  return {
    S,
    world,
    josiane,
    run,
    join,
    act,
    at,
    hold,
    choose,
    enter,
    actor,
    said,
    vehicleAction,
    insideSolid,
  };
}

export { josianeWorld };
