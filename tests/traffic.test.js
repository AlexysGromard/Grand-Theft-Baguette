// Circulation en ville : virages en courbe, priorité à droite, pas de voitures qui se traversent.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let S, player, V, T, L;
beforeEach(async () => {
  vi.resetModules();
  ({ S, player } = await import('../src/core/state.js'));
  V = await import('../src/entities/vehicles.js');
  T = await import('../src/entities/traffic.js');
  L = await import('../src/world/layout.js');
  S.running = true;
  S.cars = [];
  S.peds = [];
  player.x = 0;
  player.y = 0;
});

const I = 3; // carrefour de test (RC(3), RC(3)), dégagé de tous côtés
/** Voiture de la circulation à `dist` du carrefour de test, venant dans la direction d, qui ira vers turn. */
function carTo(d, dist, turn = d) {
  const x = L.RC(I) - L.DX[d] * dist - L.DY[d] * L.LANE,
    y = L.RC(I) - L.DY[d] * dist + L.DX[d] * L.LANE;
  const c = V.makeCar('clio', x, y, L.ANG[d]);
  Object.assign(c, { ai: true, driver: true, dir: d, ti: I, tj: I, spd: 2.6, box: null, waitT: 0, turn });
  c.cur = c.spd;
  S.cars.push(c);
  return c;
}
const step = () => {
  for (const c of S.cars) V.updCar(c, 0.5);
};
const overlap = (a, b) =>
  V.carCircles(a).some((p) => V.carCircles(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < a.m.w));
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('mouvements compatibles dans un carrefour', () => {
  it('se suivre, se croiser en face ou tourner à droite ensemble, oui ; se couper la route, non', () => {
    expect(T.compatible([0, 1], [0, 3])).toBe(true); // même entrée
    expect(T.compatible([0, 0], [2, 2])).toBe(true); // tout droit face à face
    expect(T.compatible([0, 1], [2, 3])).toBe(true); // à droite face à face
    expect(T.compatible([0, 3], [2, 2])).toBe(false); // à gauche devant celui d'en face
    expect(T.compatible([0, 0], [3, 3])).toBe(false); // deux rues qui se croisent
    expect(T.compatible([0, 1], [3, 0])).toBe(true); // deux virages à droite
  });
});

describe('une voiture qui tourne', () => {
  it('ralentit et prend le virage en courbe, sans pivoter sur place', () => {
    const c = carTo(0, 400, 1);
    let maxTurn = 0,
      minV = Infinity,
      maxJump = 0;
    for (let n = 0; n < 900 && c.dir === 0; n++) {
      const { x, y, a } = c;
      step();
      maxTurn = Math.max(maxTurn, angDiff(c.a, a));
      maxJump = Math.max(maxJump, Math.hypot(c.x - x, c.y - y));
      if (c.path) minV = Math.min(minV, c.cur);
    }
    expect(c.dir).toBe(1);
    expect(maxTurn).toBeLessThan(0.06); // ~7 degrés par demi-image au plus
    expect(maxJump).toBeLessThan(3);
    expect(minV).toBeLessThan(1.6); // ~30 km/h au plus dans le virage
    expect(minV).toBeGreaterThan(0.3); // sans s'arrêter
    // sur la voie de droite de la rue de sortie
    expect(Math.abs(c.x - (L.RC(I) - L.LANE))).toBeLessThan(1);
    expect(c.a).toBeCloseTo(L.ANG[1], 2);
  });
});

describe('priorité à droite', () => {
  it('celle qui vient de droite passe la première, et personne ne se touche', () => {
    const a = carTo(0, 300),
      b = carTo(3, 300); // vient du sud, donc de la droite de a
    const entered = new Map();
    for (let n = 0; n < 1200; n++) {
      step();
      for (const c of [a, b]) if (!entered.has(c) && c.box) entered.set(c, n);
      expect(overlap(a, b)).toBe(false);
    }
    expect(entered.get(b)).toBeLessThan(entered.get(a));
    expect(a.ti).toBe(I + 1);
    expect(b.tj).toBe(I - 1);
  });

  it('à quatre arrivées en même temps, tout le monde finit par passer', () => {
    const cars = [0, 1, 2, 3].map((d) => carTo(d, 250));
    for (let n = 0; n < 2400; n++) step();
    for (const c of cars) expect([c.ti, c.tj]).not.toEqual([I, I]);
    expect(cars.every((c) => !c.ghost || c.ghost <= 0)).toBe(true);
  });

  it("on n'entre pas dans un carrefour dont la sortie est bouchée", () => {
    const jam = carTo(0, -L.HALF_ROAD - 30);
    Object.assign(jam, { cur: 0, spd: 0, ti: I + 1 });
    const c = carTo(0, 300);
    for (let n = 0; n < 800; n++) {
      jam.cur = 0;
      step();
    }
    expect(c.box).toBe(null);
    expect(overlap(c, jam)).toBe(false);
  });

  it('une épave qui bouche la sortie ne bloque pas les autres indéfiniment', () => {
    const wreck = carTo(0, -L.HALF_ROAD - 30);
    Object.assign(wreck, { ai: false, wreck: true });
    const c = carTo(1, 300, 0); // tourne à gauche vers la rue bouchée : l'épave n'est pas droit devant elle
    for (let n = 0; n < 900; n++) step();
    expect(c.box).toBe(null);
    for (let n = 0; n < 900 && !c.box; n++) step();
    expect(c.box).not.toBe(null);
    expect(c.ghost || 0).toBeLessThanOrEqual(0);
  });
});

describe("place de l'Étoile", () => {
  it("aucune voiture n'apparaît au milieu de la place : elle filerait tout droit à travers l'Arc", async () => {
    const { ETOILE_C, RO } = await import('../src/world/etoile.js');
    for (let n = 0; n < 300; n++) {
      S.cars = [];
      const c = T.spawnTraffic(ETOILE_C, true, null, [0, 700]);
      if (c) expect(Math.hypot(c.x - ETOILE_C.x, c.y - ETOILE_C.y)).toBeGreaterThan(RO);
    }
  });
});
