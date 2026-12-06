// Intérieur de Notre-Dame (#105) : plan, entrée et sortie, vie dans la nef.
import { describe, expect, it, vi } from 'vitest';
import { perimPos, insideSolid } from '../src/world/city.js';
import { ARRIVAL, CHAIRS, DOOR, SOLIDS, WALKS, inCathedral, wx, wy } from '../src/world/notredame.js';
import { sanitizeState } from '../src/net/protocol.js';
import { WORLD } from '../src/world/layout.js';

async function simulate(seed, steps, script = () => {}, setup = () => {}) {
  vi.resetModules();
  const utils = await import('../src/core/utils.js');
  utils.setRandom(utils.mulberry(seed));
  const sim = await import('../src/game/update.js');
  const state = await import('../src/core/state.js');
  const nd = await import('../src/systems/cathedral.js');
  const player = await import('../src/entities/player.js');
  sim.respawnWorld();
  state.S.running = true;
  setup(state, nd);
  for (let i = 0; i < steps; i++) {
    script(i, state, nd, player);
    sim.update(sim.STEP);
  }
  utils.setRandom();
  return { ...state, nd };
}

describe('plan de la cathédrale', () => {
  it('est entièrement hors de la ville', () => {
    for (const s of SOLIDS) expect(s.x0).toBeGreaterThan(WORLD);
    expect(inCathedral(ARRIVAL.x, ARRIVAL.y)).toBe(true);
    expect(inCathedral(WORLD / 2, WORLD / 2)).toBe(false);
  });

  it('les promenades des visiteurs ne traversent ni pilier ni mur', () => {
    for (const w of WALKS)
      for (let s = 0; s < w.pr.P; s += 4) {
        const [x, y] = perimPos(w.pr, s);
        expect(insideSolid(x, y), `${w.name} à ${s}`).toBe(false);
      }
  });

  it('l arrivée et la porte sont libres, les chaises dans un rang', () => {
    expect(CHAIRS.length).toBeGreaterThan(400);
    for (const c of CHAIRS) expect(inCathedral(wx(c.u), wy(c.v))).toBe(true);
    expect(insideSolid(ARRIVAL.x, ARRIVAL.y)).toBe(false);
    expect(insideSolid(DOOR.x, DOOR.y)).toBe(false);
  });

  it('hors de la cathédrale, le dehors de la carte reste un mur', () => {
    expect(insideSolid(WORLD + 100, WORLD / 2)).toBe(true);
    expect(insideSolid(ARRIVAL.x, ARRIVAL.y, false, true)).toBe(true);
  });

  it('le serveur garde la position d un joueur dans la nef', () => {
    const m = sanitizeState({ t: 1, x: ARRIVAL.x, y: ARRIVAL.y, a: 0 });
    expect(m.x).toBe(ARRIVAL.x);
    expect(sanitizeState({ t: 1, x: WORLD + 99999, y: 10, a: 0 }).x).toBe(WORLD);
  });
});

describe('entrer dans Notre-Dame', { timeout: 30_000 }, () => {
  it('E devant le portail fait entrer, E au revers ressort sur le parvis', async () => {
    let inAt, outAt;
    await simulate(3, 4, (i, { player }, nd) => {
      if (i === 0) {
        Object.assign(player, { x: nd.PORTAL.x, y: nd.PORTAL.y, wanted: 0 });
        expect(nd.portalOf(player)).toBe('in');
        nd.crossPortal(player);
        inAt = { x: player.x, y: player.y };
      }
      if (i === 2) {
        Object.assign(player, { x: DOOR.x, y: DOOR.y });
        expect(nd.portalOf(player)).toBe('out');
        nd.crossPortal(player);
        outAt = { x: player.x, y: player.y };
      }
    });
    expect(inCathedral(inAt.x, inAt.y)).toBe(true);
    expect(outAt.x).toBeLessThan(WORLD);
    expect(insideSolid(outAt.x, outAt.y)).toBe(false);
  });

  it('la porte reste close à un joueur recherché', async () => {
    const { player } = await simulate(4, 1, (i, { player: p }, nd) => {
      Object.assign(p, { x: nd.PORTAL.x, y: nd.PORTAL.y, wanted: 2 });
      expect(nd.crossPortal(p)).toBe(null);
    });
    expect(inCathedral(player.x, player.y)).toBe(false);
  });

  it('dedans, on ne tire pas ; la nef se remplit, puis se vide quand on sort', async () => {
    let fired = 0,
      inside = 0,
      seated = 0;
    const { S, player } = await simulate(
      5,
      2400,
      (i, { S: s, player: p }, nd) => {
        if (i === 1800) {
          inside = s.peds.filter((q) => q.nd).length;
          seated = s.peds.filter((q) => q.nd && q.state === 'sit').length;
          Object.assign(p, { x: DOOR.x, y: DOOR.y });
          nd.crossPortal(p);
        }
        if (i < 1800 && i % 60 === 0) {
          p.cmd.fire = true;
          fired = s.bullets.length;
        }
      },
      ({ player: p }, nd) => {
        Object.assign(p, {
          x: nd.PORTAL.x,
          y: nd.PORTAL.y,
          wanted: 0,
          weapon: 'pistol',
          ammo: { pistol: 50 },
        });
        nd.crossPortal(p);
      },
    );
    expect(fired).toBe(0);
    expect(inside).toBeGreaterThan(20);
    expect(seated).toBeGreaterThan(10);
    expect(S.peds.filter((q) => q.nd).length).toBe(0);
    expect(Number.isFinite(player.x)).toBe(true);
  });
});
