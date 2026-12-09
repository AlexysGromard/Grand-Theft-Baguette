// Comportement des passants et de la police pendant une fusillade (#97).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let S, peds, world, city, danger, utils;
beforeEach(async () => {
  vi.resetModules();
  utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(7));
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  peds = await import('../src/entities/peds.js');
  city = await import('../src/world/city.js');
  danger = await import('../src/systems/danger.js');
  S.peds = [];
  S.cars = [];
  S.bullets = [];
  S.dangers = [];
});

/** Un passant sur le trottoir d'un pâté ordinaire de la grille. */
function civOn(bx = 3, by = 3, s = 40) {
  const b = city.blocks[by][bx],
    q = city.perimPos(b.pr, s),
    p = peds.makePed('civ', q[0], q[1]);
  Object.assign(p, { blk: b, s, dirS: 1, scan: 0 });
  S.peds.push(p);
  return p;
}
function step(n, each = () => {}) {
  for (let i = 0; i < n; i++) {
    S.time += 1;
    each(i);
    for (const p of S.peds) peds.updPed(p, 1);
  }
}

describe('passants pris dans une fusillade', () => {
  it('fuient le tireur sans faire demi-tour, même s il bouge', () => {
    const p = civOn(),
      shooter = { x: p.x + 120, y: p.y };
    const start = Math.hypot(p.x - shooter.x, p.y - shooter.y),
      track = [];
    step(240, (i) => {
      if (i % 12 === 0) {
        danger.alarm(shooter.x, shooter.y + Math.sin(i / 10) * 60);
        track.push([p.x, p.y]);
      }
    });
    expect(Math.hypot(p.x - shooter.x, p.y - shooter.y)).toBeGreaterThan(start + 250);
    let back = 0;
    for (let i = 2; i < track.length; i++) {
      const ax = track[i - 1][0] - track[i - 2][0],
        ay = track[i - 1][1] - track[i - 2][1],
        bx = track[i][0] - track[i - 1][0],
        by = track[i][1] - track[i - 1][1];
      if (ax * bx + ay * by < -0.5 * Math.hypot(ax, ay) * Math.hypot(bx, by)) back++;
    }
    expect(back).toBe(0);
  });

  it('la panique part du tir : les plus proches réagissent d abord', () => {
    const near = civOn(3, 3, 330),
      far = civOn(3, 3, 40),
      q = city.perimPos(near.blk.pr, 390);
    expect(Math.hypot(far.x - q[0], far.y - q[1])).toBeLessThan(danger.SHOT);
    danger.alarm(q[0], q[1]);
    let tNear = null,
      tFar = null;
    for (let i = 0; i < 60 && (tNear === null || tFar === null); i++) {
      S.time += 1;
      for (const p of S.peds) peds.updPed(p, 1);
      if (tNear === null && near.state !== 'walk') tNear = i;
      if (tFar === null && far.state !== 'walk') tFar = i;
    }
    expect(tNear).not.toBeNull();
    expect(tFar).not.toBeNull();
    expect(tFar).toBeGreaterThan(tNear + 5);
  });

  it('un passant qui n a rien entendu suit un voisin qui détale', () => {
    const runner = civOn(),
      calm = civOn();
    calm.x = runner.x + 60;
    calm.y = runner.y;
    peds.hitPed(runner, 1, 0.5, 0, 'player', 0); // il sursaute et part en courant, sans bruit de tir
    expect(['flee', 'cower']).toContain(runner.state);
    let i = 0;
    while (calm.state === 'walk' && i++ < 300) step(1);
    expect(calm.state).not.toBe('walk');
  });
});

describe('réaction aux coups', () => {
  it('une balle fait reculer sans faire tomber, une voiture fait tomber', () => {
    const a = civOn(),
      b = civOn();
    peds.hitPed(a, 9, 3, 0, 'cop', 14);
    expect(a.state).not.toBe('knock');
    expect(a.flinch).toBeGreaterThan(0);
    const x0 = a.x;
    step(10);
    expect(a.x).toBeGreaterThan(x0); // repoussé dans le sens du tir
    peds.hitPed(b, 10, 8, 0, 'car', 0);
    expect(b.state).toBe('knock');
  });

  it('un coup mortel fait tomber, puis le corps reste au sol', () => {
    const p = civOn();
    peds.hitPed(p, 100, 3, 0, 'cop', 14);
    expect(p.state).toBe('knock');
    step(40);
    expect(p.state).toBe('dead');
  });

  it('un passant sans trottoir attitré (le bonneteur) encaisse un coup sans planter', () => {
    const p = peds.makePed('civ', city.blocks[3][3].pr.x0, city.blocks[3][3].pr.y0);
    S.peds.push(p);
    expect(() => {
      peds.hitPed(p, 5, 3, 0, 'player', 0);
      step(30);
    }).not.toThrow();
    expect(p.state).not.toBe('walk');
  });

  it('les agents équipés reculent moins que les civils', () => {
    const c = civOn(),
      r = peds.makePed('raid', c.x, c.y + 40);
    S.peds.push(r);
    peds.hitPed(c, 1, 3, 0, 'player', 0);
    peds.hitPed(r, 1, 3, 0, 'player', 0);
    expect(Math.abs(r.kx)).toBeLessThan(Math.abs(c.kx));
  });
});

describe('police en poursuite', () => {
  /** Un joueur recherché sur une chaussée dégagée, et un point d'où un agent le voit (ou pas). */
  function scene(wanted = 2) {
    const pl = world.addPlayer('Cible');
    S.peds = [];
    S.cars = [];
    S.bullets = [];
    pl.wanted = wanted;
    pl.search = false;
    return pl;
  }
  /** Points libres autour de P à distance d : avec ou sans ligne de vue. */
  function around(P, d, sees) {
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * Math.PI * 2 * 7,
        r = d * (0.8 + (k % 5) * 0.1),
        x = P.x + Math.cos(a) * r,
        y = P.y + Math.sin(a) * r;
      if (city.insideSolid(x, y)) continue;
      if (city.los(x, y, P.x, P.y) === sees) return { x, y };
    }
    return null;
  }
  function placeOnRoad(pl) {
    // un carrefour de la grille, loin de tout
    const b = city.blocks[4][4];
    pl.x = b.pr.x0 - 40;
    pl.y = b.pr.y0 - 40;
    while (city.insideSolid(pl.x, pl.y)) pl.x -= 10;
  }
  const copShots = () => S.bullets.filter((b) => b.owner === 'cop').length;

  it('aucun agent ne tire sans voir le joueur', () => {
    const pl = scene(3);
    placeOnRoad(pl);
    const q = around(pl, 260, false);
    expect(q).not.toBeNull();
    const c = peds.makePed('cop', q.x, q.y);
    Object.assign(c, { target: pl, cd: 0 });
    S.peds.push(c);
    step(300, () => {
      c.x = q.x; // il reste à son poste, derrière l'immeuble
      c.y = q.y;
    });
    expect(copShots()).toBe(0);
  });

  it('un agent qui voit le joueur s arrête à distance, vise, puis tire', () => {
    const pl = scene(2);
    placeOnRoad(pl);
    const q = around(pl, 220, true);
    expect(q).not.toBeNull();
    const c = peds.makePed('cop', q.x, q.y);
    Object.assign(c, { target: pl, cd: 0 });
    S.peds.push(c);
    let first = null;
    step(200, (i) => {
      if (first === null && copShots() > 0) first = i;
    });
    expect(first).not.toBeNull();
    expect(first).toBeGreaterThanOrEqual(peds.AIM - 1); // il a d'abord levé son arme
    expect(c.moving).toBe(false);
    expect(Math.hypot(c.x - pl.x, c.y - pl.y)).toBeGreaterThan(60); // pas collé au joueur
  });

  it('seuls quelques agents tirent en même temps, selon les étoiles', () => {
    const pl = scene(2);
    placeOnRoad(pl);
    const cops = [];
    for (let i = 0; i < 6; i++) {
      const q = around(pl, 200 + i * 15, true);
      const c = peds.makePed('cop', q.x, q.y);
      Object.assign(c, { target: pl, post: false, cd: 0 });
      S.peds.push(c);
      cops.push(c);
    }
    let most = 0;
    step(400, () => {
      most = Math.max(most, cops.filter((c) => c.token).length);
    });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(peds.SHOOTERS[2]);
    // et le jeton tourne : plus de deux agents ont tiré
    expect(cops.filter((c) => c.tokCd !== undefined).length).toBeGreaterThan(peds.SHOOTERS[2]);
  });
});
