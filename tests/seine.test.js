import { describe, expect, it } from 'vitest';
import { blocks, insideSolid, landBlocks } from '../src/world/city.js';
import { findRoute } from '../src/world/gps.js';
import { LANE, NB, NR, RC, RING } from '../src/world/layout.js';
import { navTarget } from '../src/world/navigation.js';
import { PROPS } from '../src/world/props.js';
import {
  BRIDGES,
  BRIDGE_WALKS,
  RIVER,
  RIVER_MID,
  SEINE_ROW,
  bridgeAt,
  edgeOpen,
} from '../src/world/seine.js';

const PC = (k) => RC(k + RING); // carrefours de Paris (la grille commence par la banlieue et le périph)

const carBridges = BRIDGES.filter((b) => b.cars);
const inWater = (x, y) =>
  blocks.flat().some((b) => b.solids.some((s) => s.water && x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1));

describe('la Seine', () => {
  it('traverse toute la carte : on ne passe pas à pied sec hors des ponts', () => {
    for (let x = 0.5; x < RC(NB) + 80; x += 7) {
      if (bridgeAt(x, RIVER_MID)) continue;
      expect(insideSolid(x, RIVER_MID), `x=${x}`).toBe(true);
    }
  });

  it('chaque pont se traverse de quai à quai', () => {
    for (const br of BRIDGES)
      for (let y = RC(SEINE_ROW); y <= RC(SEINE_ROW + 1); y += 10)
        expect(insideSolid(br.x + LANE, y), `${br.name} y=${y}`).toBe(false); // sur une file
  });

  it('les balles passent au-dessus de l’eau', () => {
    expect(insideSolid(PC(5), RIVER_MID)).toBe(true);
    expect(insideSolid(PC(5), RIVER_MID, true)).toBe(false);
  });

  it('les quais restent des rues : on longe la Seine des deux côtés', () => {
    for (let x = PC(0); x <= PC(8); x += 20) {
      // dans Paris : le périph coupe les quais à ses bords
      expect(insideSolid(x, RC(SEINE_ROW))).toBe(false);
      expect(insideSolid(x, RC(SEINE_ROW + 1))).toBe(false);
    }
    expect(RIVER.y0).toBeGreaterThan(RC(SEINE_ROW));
    expect(RIVER.y1).toBeLessThan(RC(SEINE_ROW + 1));
  });

  it('la tour Eiffel est sur la rive gauche, dans l’axe du pont d’Iéna et face au Trocadéro', () => {
    const champ = blocks.flat().find((b) => b.type === 'parc'),
      troca = blocks.flat().find((b) => b.type === 'trocadero'),
      iena = BRIDGES.find((b) => b.kind === 'iena');
    expect(champ.by).toBe(SEINE_ROW + 1);
    expect(troca.by).toBe(SEINE_ROW - 1);
    expect(troca.bx).toBe(champ.bx);
    expect(champ.eif[0]).toBeCloseTo(iena.x);
  });

  it('personne n’apparaît dans l’eau', () => {
    expect(landBlocks.some((b) => b.type === 'seine')).toBe(false);
    for (const p of PROPS)
      expect(insideSolid(p.x, p.y) && !p.block.solids.some((s) => !s.water), p.type).toBe(false);
    for (const w of BRIDGE_WALKS)
      for (let s = 0; s < w.pr.P; s += 15) {
        const x = s < w.pr.w ? w.pr.x0 + s : w.pr.x1,
          y = s < w.pr.w ? w.pr.y0 : Math.min(w.pr.y1, w.pr.y0 + s - w.pr.w);
        expect(insideSolid(x, y), w.name).toBe(false);
      }
  });
});

describe('réseau routier et Seine', () => {
  it('seules les rues prolongées par un pont franchissent la Seine', () => {
    for (let i = 0; i < NR; i++)
      expect(edgeOpen(i, SEINE_ROW, i, SEINE_ROW + 1)).toBe(carBridges.some((b) => b.k === i));
    expect(edgeOpen(0, 1, 0, 2)).toBe(true);
    expect(edgeOpen(3, SEINE_ROW, 4, SEINE_ROW)).toBe(true); // le long du quai
  });

  it('le GPS passe par un pont pour changer de rive', () => {
    const r = findRoute(PC(4), PC(2), PC(4), PC(7));
    const crossing = r.road.filter((p, k) => k > 0 && r.road[k - 1].y < RIVER_MID !== p.y < RIVER_MID);
    expect(crossing).toHaveLength(1);
    expect(carBridges.map((b) => b.x)).toContain(crossing[0].x);
    for (let k = 1; k < r.road.length; k++)
      for (let t = 0; t <= 1; t += 0.05) {
        const a = r.road[k - 1],
          b = r.road[k];
        expect(inWater(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)).toBe(false);
      }
  });

  it('un point au bord de l’eau est ramené sur le quai, pas sur une rue coupée', () => {
    const r = findRoute(PC(4), PC(2), PC(4), RIVER.y0 + 5);
    expect(r.road.at(-1).y).toBe(RC(SEINE_ROW));
  });

  it('la police rejoint l’autre rive par un pont', () => {
    const P = { x: PC(4), y: PC(7) },
      e = { x: PC(4), y: PC(4), navT: 0 };
    let crossedAt = null;
    for (let step = 0; step < 30 && !crossedAt; step++) {
      e.navT = 0;
      const t = navTarget(e, P);
      if (!t) break;
      if (e.y < RIVER_MID !== t.y < RIVER_MID) crossedAt = t.x;
      e.x = t.x;
      e.y = t.y;
    }
    expect(carBridges.map((b) => b.x)).toContain(crossedAt);
  });
});
