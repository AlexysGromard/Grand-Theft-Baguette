// R2 « Copie conforme » : embuscade, péniche à l'abordage ou au fusil, rapport à Rocco, échecs et équipe.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world,
  S,
  update,
  runAction,
  progressOf,
  ROCCO,
  FENCE,
  BOATS,
  jumpBoat,
  ORIGIN,
  WORLD,
  PATH,
  fromWall,
  hurtFoes;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ update } = await import('../src/game/update.js'));
  ({ runAction } = await import('../src/game/actions.js'));
  ({ progressOf } = await import('../src/game/progress.js'));
  ({ ROCCO } = await import('../src/missions/rocco/spot.js'));
  ({ FENCE } = await import('../src/world/louvreHeist.js'));
  ({ BOATS, jumpBoat } = await import('../src/systems/boats.js'));
  ({ ORIGIN, WORLD } = await import('../src/world/layout.js'));
  ({ PATH, fromWall } = await import('../src/world/quais.js'));
  // coups mortels de l'équipe, sans viser : le tir a son propre test
  hurtFoes = (pl, prefix) => {
    for (const p of S.peds)
      if (p.actor?.key.startsWith(prefix) && p.hp > 0) p.actor.hit(p, 999, 0, 0, 'player', 0, pl);
  };
  S.running = true;
});

const run = (frames) => {
  for (let i = 0; i < frames; i++) update(1);
};
/** Les joueurs sont invulnérables ici : la difficulté se juge à la main. */
function runSafe(pl, frames) {
  for (let i = 0; i < frames; i++) {
    pl.hp = 100;
    update(1);
  }
}
const go = (pl, p) => Object.assign(pl, { x: p.x, y: p.y, low: !!p.low });
function start(pl) {
  pl.story.done.r1 = true;
  go(pl, ROCCO);
  return runAction(pl, 'mission', { k: 'start', id: 'r2' });
}
const foe = (key) => S.peds.find((p) => p.actor?.key === key && !p.remove);
const boat = () => BOATS[foe('receleur').actor.boat];
/** Sur le quai du receleur, puis l'embuscade réglée. */
function ambush(pl) {
  go(pl, { x: FENCE.x, y: fromWall('S', PATH.mid), low: true });
  run(1);
  expect(pl.mission.step).toBe('embuscade');
  hurtFoes(pl, 'quai');
  runSafe(pl, 2);
  expect(pl.mission.step).toBe('poursuite');
  // la péniche peut arriver de hors de la ville : on la place à mi-parcours, comme si on l'avait attendue
  boat().x = 4600;
  run(1);
}
/** Le saut depuis le quai bas, comme avec Espace. */
const board = (pl) => {
  const b = boat();
  go(pl, { x: b.x, y: fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid), low: true });
  expect(jumpBoat(pl)).toBeTruthy();
  expect(pl.boat).toBe(b);
};
/** Vide la péniche et la deuxième vague. */
function clearOut(pl) {
  for (let i = 0; i < 6 && pl.mission?.step === 'poursuite'; i++) {
    hurtFoes(pl, 'gars');
    hurtFoes(pl, 'renfort');
    runSafe(pl, 2);
  }
}
/** Ramasse la toile (E maintenue), puis rentre la montrer à Rocco. */
function bringBack(pl, choice = 'rocco') {
  expect(pl.mission.step).toBe('toile');
  const t = pl.mission.target;
  if (!pl.boat) go(pl, { ...t, low: true });
  else Object.assign(pl, { x: t.x, y: t.y });
  pl.cmd.use = true;
  runSafe(pl, 60);
  pl.cmd.use = false;
  expect([pl.mission.step, pl.carry]).toEqual(['rocco', 'toile']);
  pl.boat = null;
  go(pl, ROCCO);
  run(1);
  pl.cmd.use = true;
  run(1);
  pl.cmd.use = false;
  expect(pl.choice.options.map((o) => o.id)).toEqual(['rocco', 'louvre']);
  runAction(pl, 'mission', { k: 'choose', id: choice, n: pl.choice.n });
}

describe('R2, Copie conforme', { timeout: 60_000 }, () => {
  it('à l’abordage : vendue à Rocco, 12 000 € mais le Louvre porte plainte', () => {
    const pl = world.addPlayer();
    expect(start(pl)).toBe(true);
    run(1);
    expect(pl.mission).toMatchObject({ step: 'quai', n: 1, total: 5 });
    ambush(pl);
    const b = boat(),
      x = b.x;
    // prêt du FR-F2 : jamais sauvegardé, repris à la fin
    expect([pl.owned.frf2, pl.ammo.frf2]).toEqual([true, 16]);
    expect(progressOf(pl).owned.frf2).toBeFalsy();
    run(30);
    expect(b.x - x).toBeCloseTo(30 * b.speed * b.dir);
    const gars = foe('gars0');
    expect(Math.abs(gars.x - b.x)).toBeLessThan(b.len / 2);
    expect(gars.y).toBeCloseTo(b.y + gars.actor.offset.v);
    board(pl);
    runSafe(pl, 1);
    expect(pl.mission.text).toBe('Nettoie le pont de la péniche');
    expect(S.peds.some((p) => p.actor?.key === 'renfort0')).toBe(true); // deuxième vague
    clearOut(pl);
    const money = pl.money;
    bringBack(pl);
    expect(pl.money - money).toBe(12000);
    expect(pl.wanted).toBeGreaterThanOrEqual(2);
    expect(pl.story.flags).toMatchObject({ r2: 'abordage', toile: 'rocco' });
    expect([pl.owned.frf2, pl.ammo.frf2, pl.mission, pl.carry]).toEqual([false, 0, null, null]);
    expect(S.peds.some((p) => p.type === 'actor')).toBe(false);
  });

  it('au fusil depuis la berge : la toile jetée sur le quai, rendue au Louvre, les étoiles tombent', () => {
    const pl = world.addPlayer();
    start(pl);
    ambush(pl);
    clearOut(pl);
    expect(pl.mission.step).toBe('toile');
    expect(S.missionProps.some((o) => o.kind === 'briefcase')).toBe(true);
    const money = pl.money;
    bringBack(pl, 'louvre');
    expect([pl.money - money, pl.wanted]).toEqual([8000, 0]);
    expect(pl.story.flags).toMatchObject({ r2: 'tireur', toile: 'louvre' });
    expect(S.missionProps).toEqual([]);
  });

  it('en ligne, sans pl.boat côté serveur, le passage sous un pont ne débarque personne', () => {
    const pl = world.addPlayer();
    start(pl);
    ambush(pl);
    const b = boat();
    const sail = (x) => {
      S.runs[0].vars.left = Infinity; // le bateau est déplacé à la main
      b.x = x;
      Object.assign(pl, { x, y: b.y, low: false, boat: null });
      runSafe(pl, 1);
    };
    sail(3536 - b.dir * 200);
    sail(3536); // sous le pont d'Iéna
    expect(pl.mission.text).toBe('Nettoie le pont de la péniche');
    pl.x = b.x + b.dir * 150; // le bateau du navigateur en avance sur celui du serveur
    runSafe(pl, 1);
    expect(pl.mission.text).toBe('Nettoie le pont de la péniche');
    clearOut(pl);
    expect(pl.mission.step).toBe('toile');
    expect(S.missionProps.some((o) => o.kind === 'briefcase')).toBe(false);
  });

  it('le receleur part toujours sur une péniche, même si un bateau-mouche est mieux placé', () => {
    const pl = world.addPlayer();
    start(pl);
    // les trois péniches viennent de quitter Paris, un bateau-mouche est au milieu
    for (const b of BOATS)
      if (b.kind === 'peniche') b.x = b.dir > 0 ? WORLD - ORIGIN + 100 : ORIGIN - 100;
      else b.x = 3000;
    ambush(pl);
    expect(boat().kind).toBe('peniche');
  });

  it('en ligne, monter près de la proue ou de la poupe est vu, mais pas depuis le quai', () => {
    for (const end of [1, -1]) {
      const pl = world.addPlayer();
      start(pl);
      ambush(pl);
      const b = boat(),
        // le bateau du navigateur dépasse celui du serveur, qui ne connaît pas pl.boat
        at = () => ({ x: b.x + end * (b.len / 2 + 28), y: b.y, boat: null });
      Object.assign(pl, at(), { low: true });
      runSafe(pl, 1);
      expect(pl.mission.text).toBe('Monte à bord ou abats l’équipage');
      Object.assign(pl, at(), { low: false });
      runSafe(pl, 1);
      expect(pl.mission.text).toBe('Nettoie le pont de la péniche');
      world.removePlayer(pl);
      run(1);
    }
  });

  it('un tir de FR-F2 depuis le quai touche un homme sur la péniche', () => {
    const pl = world.addPlayer();
    start(pl);
    ambush(pl);
    const b = boat();
    // la péniche au milieu d'un long tronçon sans pont, le tireur sur le quai de son côté
    const gars = foe('gars0'),
      y = fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid);
    go(pl, { x: gars.x, y, low: true });
    pl.weapon = 'frf2';
    const a = Math.atan2(gars.y - pl.y, gars.x - pl.x);
    Object.assign(pl.cmd, { fire: true, look: true, lookX: gars.x, lookY: gars.y, up: null });
    pl.a = a;
    runSafe(pl, 30);
    expect(gars.hp).toBeLessThanOrEqual(0);
  });

  it('échoue quand la péniche quitte Paris, et rend le fusil', () => {
    const pl = world.addPlayer();
    start(pl);
    ambush(pl);
    const b = boat();
    b.x = b.dir > 0 ? WORLD - ORIGIN - 2 : ORIGIN + 2;
    runSafe(pl, 10);
    expect(pl.mission).toBe(null);
    expect([pl.owned.frf2, pl.ammo.frf2, pl.story.done.r2]).toEqual([false, 0, undefined]);
    expect(pl.story.cd.r2).toBeGreaterThan(0);
    expect(pl.talk.at(-1).text).toContain('Rouen');
  });

  it('sur le quai bas, les gros bras voient et blessent un joueur immobile', () => {
    const pl = world.addPlayer();
    start(pl);
    run(1);
    go(pl, { x: FENCE.x + 200, y: fromWall('S', PATH.mid), low: true });
    run(1);
    // ils surgissent de l'autre côté de la péniche, pas dans son dos
    for (const p of S.peds.filter((q) => q.actor?.key.startsWith('quai'))) expect(p.x).toBeLessThan(FENCE.x);
    run(5 * 60);
    expect(pl.hp).toBeLessThan(100);
  });

  it('l’équipage à terre, l’écran parle des renforts ; la toile ne se prend pas depuis la rue', () => {
    const pl = world.addPlayer();
    start(pl);
    run(1);
    ambush(pl);
    const b = boat();
    go(pl, { x: b.x, y: fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid), low: true });
    hurtFoes(pl, 'gars');
    runSafe(pl, 2);
    expect(pl.mission.text).toContain('renforts');
    hurtFoes(pl, 'renfort');
    runSafe(pl, 2);
    expect(pl.mission.step).toBe('toile');
    go(pl, { ...pl.mission.target, y: pl.mission.target.y + 80, low: false });
    pl.cmd.use = true;
    runSafe(pl, 60);
    pl.cmd.use = false;
    expect(pl.mission.step).toBe('toile');
  });

  it('échoue au temps écoulé avant même d’arriver au quai', () => {
    const pl = world.addPlayer();
    start(pl);
    run(1);
    S.runs[0].time = 2;
    run(3);
    expect([pl.mission, S.runs.length]).toEqual([null, 0]);
  });

  it('à deux : l’équipier rejoint, voit la même péniche et touche la moitié', () => {
    const a = world.addPlayer('Arsène'),
      b = world.addPlayer('Lupin');
    a.story.done.r1 = b.story.done.r1 = true;
    start(a);
    go(b, ROCCO);
    run(1);
    expect(b.invite).toMatchObject({ id: 'r2', name: 'Arsène' });
    expect(runAction(b, 'mission', { k: 'join', id: 'r2' })).toBe(true);
    go(b, { x: FENCE.x + 40, y: fromWall('S', PATH.mid), low: true });
    ambush(a);
    expect(b.mission.step).toBe('poursuite');
    expect(b.ammo.frf2).toBe(16);
    expect(S.peds.filter((p) => p.actor?.key.startsWith('gars'))).toHaveLength(3);
    board(b);
    runSafe(a, 1);
    clearOut(a);
    const money = [a.money, b.money];
    // le meneur saute à son tour : la toile se reprend à bord
    board(a);
    bringBack(a, 'louvre');
    expect([a.money - money[0], b.money - money[1]]).toEqual([8000, 4000]);
    expect(b.story.flags).toMatchObject({ r2: 'abordage', toile: 'louvre' });
    expect(b.owned.frf2).toBe(false);
  });
});
