import { describe, expect, it } from 'vitest';
import { player } from '../src/core/state.js';
import { BOATS, BOAT_LANE, deckY, jumpBoat, updBoats } from '../src/systems/boats.js';
import { collideCircle, insideSolid } from '../src/world/city.js';
import { LOW_Y, RAMPS, STRIPS, groundY } from '../src/world/quais.js';
import { BRIDGES, PIER_HALF, RIVER, RIVER_MID, bridgePiers } from '../src/world/seine.js';

const north = STRIPS.find((s) => s.bank === 'N');
const mid = (s) => (s.y0 + s.y1) / 2;
/** Fait avancer un cercle vers (tx, ty) par petits pas, avec les collisions du jeu. */
function walk(o, tx, ty, r = 6) {
  for (let k = 0; k < 400; k++) {
    const d = Math.hypot(tx - o.x, ty - o.y);
    if (d < 2) break;
    o.x += ((tx - o.x) / d) * Math.min(3, d);
    o.y += ((ty - o.y) / d) * Math.min(3, d);
    collideCircle(o, 0, 0, r);
  }
  return o;
}

describe('quais bas', () => {
  it('on ne saute pas du quai haut, sauf en haut des rampes et sur les ponts', () => {
    const r = RAMPS.find((q) => q.bank === 'N');
    expect(insideSolid(r.top + r.dir * 400, mid(north))).toBe(true); // vu d'en haut, la chute
    expect(insideSolid(r.top + r.dir * 10, mid(north))).toBe(false); // le haut de la rampe
    for (const br of BRIDGES) expect(insideSolid(br.x + 26, mid(north))).toBe(false); // le tablier
  });

  it('en bas, on reste sur le quai (le mur ne se grimpe pas)', () => {
    const r = RAMPS.find((q) => q.bank === 'N');
    expect(insideSolid(r.top + r.dir * 400, mid(north), false, true)).toBe(false);
    expect(insideSolid(r.top + r.dir * 400, north.y0 - 20, false, true)).toBe(true);
    expect(insideSolid(r.top + r.dir * 400, RIVER_MID, false, true)).toBe(true); // l'eau
  });

  it('une rampe mène du quai haut au quai bas, et on en remonte', () => {
    for (const r of RAMPS) {
      const s = r.strip,
        side = s.bank === 'N' ? -1 : 1,
        o = { x: r.top + r.dir * 20, y: (s.bank === 'N' ? s.y0 : s.y1) + side * 20 };
      walk(o, r.top + r.dir * 20, mid(s));
      expect(o.low, 'en haut de la rampe').toBe(true);
      walk(o, r.top + r.dir * (r.x1 - r.x0 + 80), mid(s));
      expect(o.low).toBe(true);
      expect(groundY(o.x, o.y, o.low)).toBe(LOW_Y);
      expect(Math.abs(o.x - (r.top + r.dir * (r.x1 - r.x0 + 80)))).toBeLessThan(3);
      walk(o, r.top + r.dir * 20, mid(s));
      walk(o, r.top + r.dir * 20, (s.bank === 'N' ? s.y0 : s.y1) + side * 20);
      expect(o.low, 'revenu sur le quai haut').toBeFalsy();
    }
  });

  it('en bas, on passe sous les ponts ; en haut, on les traverse sans tomber', () => {
    const br = BRIDGES.find((b) => b.kind === 'pierre');
    const low = { x: br.x - br.half - 100, y: mid(north), low: true };
    walk(low, br.x + br.half + 100, mid(north));
    expect(low.x).toBeCloseTo(br.x + br.half + 100, 0);
    expect(low.low).toBe(true);
    const high = { x: br.x + 26, y: RIVER.y0 - 60 };
    walk(high, br.x + 26, RIVER.y1 + 60);
    expect(high.y).toBeCloseTo(RIVER.y1 + 60, 0);
    expect(high.low).toBeFalsy();
  });
});

describe('bateaux', () => {
  it('passent entre les piles des ponts', () => {
    for (const br of BRIDGES)
      for (const z of bridgePiers(br))
        for (const b of BOATS) expect(Math.abs(b.y - z), br.name).toBeGreaterThan(PIER_HALF + b.w / 2);
    expect(BOATS.every((b) => Math.abs(Math.abs(b.y - RIVER_MID) - BOAT_LANE) < 1)).toBe(true);
  });

  it('passent sous les tabliers, cabine comprise', () => {
    for (const b of BOATS) expect(deckY(b) + 32).toBeLessThan(-12);
  });

  it('on saute d’un pont sur une péniche, elle nous emmène, on descend sur le quai', () => {
    const br = BRIDGES.find((q) => q.kind === 'pierre'),
      b = BOATS.find((q) => q.kind === 'peniche');
    b.x = br.x;
    Object.assign(player, { car: null, boat: null, low: false, x: br.x, y: b.y });
    expect(jumpBoat()).toMatch(/péniche/);
    expect(player.boat).toBe(b);
    const x0 = player.x;
    for (let k = 0; k < 60; k++) updBoats(1);
    expect(player.x - x0).toBeCloseTo(60 * b.speed * b.dir, 3);
    expect(jumpBoat()).toMatch(/quai/);
    expect(player.boat).toBe(null);
    expect(player.low).toBe(true);
    expect(insideSolid(player.x, player.y, false, true)).toBe(false);
  });
});
