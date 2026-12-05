// On ne traverse pas les voitures : à pied (en solo comme en ligne), ni en voiture contre celle d'un autre joueur.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let S, player, V, update, insideSolid, RC;
beforeEach(async () => {
  vi.resetModules();
  ({ S, player } = await import('../src/core/state.js'));
  V = await import('../src/entities/vehicles.js');
  update = await import('../src/game/update.js');
  ({ insideSolid } = await import('../src/world/city.js'));
  ({ RC } = await import('../src/world/layout.js'));
  S.running = true;
  S.cars = [];
  S.peds = [];
});

// un carrefour : de la chaussée tout autour, loin des murs
const crossing = () => ({ x: RC(3), y: RC(3) });
// distance du joueur à l'axe de la voiture (le corps de la voiture est une gélule autour de cet axe)
function gap(pl, c) {
  const off = c.m.l / 2 - c.m.w / 2,
    fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    t = Math.max(-off, Math.min(off, (pl.x - c.x) * fx + (pl.y - c.y) * fy));
  return Math.hypot(pl.x - (c.x + fx * t), pl.y - (c.y + fy * t));
}

describe('à pied contre les voitures', () => {
  it('le carrefour de test est bien dégagé', () => {
    const { x, y } = crossing();
    expect([0, 40, -40].every((d) => !insideSolid(x + d, y) && !insideSolid(x, y + d))).toBe(true);
  });

  it('un joueur dans une voiture en est sorti par le flanc, même pile sur son axe', () => {
    const { x, y } = crossing(),
      c = V.makeCar('clio', x, y, 0);
    const pl = { x, y, car: null };
    V.pushOutOfCars(pl, [c]);
    expect(gap(pl, c)).toBeGreaterThanOrEqual(c.m.w / 2 + 6.9);
    expect(Math.abs(pl.x - x)).toBeLessThan(1); // sorti sur le côté, pas par l'avant
  });

  it('le bout d un bus est aussi un obstacle, loin de son centre', () => {
    const { x, y } = crossing(),
      bus = V.makeCar('bus', x, y, 0);
    const pl = { x: x + bus.m.l / 2 - 4, y: y + 2, car: null };
    expect(pl.x - x).toBeGreaterThan(70);
    V.pushOutOfCars(pl, [bus]);
    expect(gap(pl, bus)).toBeGreaterThanOrEqual(bus.m.w / 2 + 6.9);
  });

  it('en solo, marcher droit sur une voiture garée ou une épave ne la traverse pas', () => {
    for (const wreck of [false, true]) {
      const { x, y } = crossing(),
        c = Object.assign(V.makeCar('clio', x, y, Math.PI / 2), { parked: true, wreck });
      S.cars = [c];
      S.peds = [];
      Object.assign(player, { x: x - 60, y, car: null, over: null });
      let crossed = false;
      for (let i = 0; i < 240; i++) {
        Object.assign(player.cmd, { mx: 1, my: 0, fwd: 1 });
        update.update(update.STEP);
        S.cars = [c];
        if (player.x > x) crossed = true;
        expect(gap(player, c)).toBeGreaterThan(c.m.w / 2 + 6);
      }
      expect(crossed).toBe(false);
      expect(gap(player, c)).toBeLessThan(c.m.w / 2 + 9); // il a bien marché jusqu'à la voiture
    }
  });
});

describe('en ligne : notre voiture contre celle d un autre joueur', () => {
  it('bute dessus et rebondit, sans déplacer la voiture de l autre (le serveur en décide)', () => {
    const { x, y } = crossing(),
      own = V.makeCar('clio', x - 60, y, 0),
      other = Object.assign(V.makeCar('clio', x, y, 0), { mirrored: true, driver: true }),
      hp = other.hp;
    own.player = player;
    own.vx = 3;
    S.cars = [own]; // la voiture de l'autre joueur n'est pas dans S.cars, comme dans net/mirror.js
    for (let i = 0; i < 60; i++) {
      own.x += own.vx * 0.5;
      own.y += own.vy * 0.5;
      V.carPairs(own, [own, other]);
    }
    expect(own.x).toBeLessThan(x - own.m.l + 2);
    expect(own.vx).toBeLessThan(0.5);
    expect([other.x, other.y, other.hp]).toEqual([x, y, hp]);
  });
});
