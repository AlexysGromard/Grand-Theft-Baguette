// Le Louvre (#174) : on peut le traverser à pied de la pyramide au tableau et à la sortie de service, la cour reste
// libre pour les passants, les portes s'ouvrent quand il faut et une sauvegarde ramène toujours en ville.
import { beforeEach, describe, expect, it } from 'vitest';
import { S, player } from '../src/core/state.js';
import { updMuseum } from '../src/systems/museum.js';
import { DOORS, crossPortal, portalOf, venueExit } from '../src/systems/venues.js';
import { LOUVRE, blocks, collideCircle, los, perimPos } from '../src/world/city.js';
import { inHome } from '../src/world/homes.js';
import { interiorSolids, offMap, venueAt } from '../src/world/interiors.js';
import { WORLD } from '../src/world/layout.js';
import * as LV from '../src/world/louvre.js';
import { navTarget } from '../src/world/navigation.js';
import * as ND from '../src/world/notredame.js';
import { SHOPS } from '../src/world/places.js';

const R = 10; // rayon d'un piéton
const hits = (list, x, y, r = R) =>
  list.some((s) => x > s.x0 - r && x < s.x1 + r && y > s.y0 - r && y < s.y1 + r);
/** Cases (de 8 unités) qu'on atteint à pied depuis `from`, sans traverser un obstacle. */
function flood(from) {
  const STEP = 8,
    B = LV.BOUNDS,
    seen = new Set(),
    todo = [[Math.round(from.x / STEP), Math.round(from.y / STEP)]];
  while (todo.length) {
    const [i, j] = todo.pop(),
      k = i + ',' + j,
      [x, y] = [i * STEP, j * STEP];
    if (seen.has(k) || x < B.x0 || x > B.x1 || y < B.y0 || y > B.y1 || hits(LV.SOLIDS, x, y)) continue;
    seen.add(k);
    todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return (p, reach = STEP) => {
    for (let i = -Math.ceil(reach / STEP); i <= Math.ceil(reach / STEP); i++)
      for (let j = -Math.ceil(reach / STEP); j <= Math.ceil(reach / STEP); j++)
        if (seen.has(Math.round(p.x / STEP) + i + ',' + (Math.round(p.y / STEP) + j))) return true;
    return false;
  };
}

describe("l'intérieur", () => {
  const reach = flood(LV.ARRIVAL);
  it("mène de l'entrée au tableau, à la réserve et aux deux sorties", () => {
    expect(reach(LV.JOCONDE.stand)).toBe(true);
    expect(reach(LV.DOOR)).toBe(true);
    expect(reach(LV.SERVICE_DOOR)).toBe(true);
    expect(reach({ x: LV.wx(1448), y: LV.wy(-300) })).toBe(true);
  });
  it('est fermé : on ne sort pas par les murs', () => {
    for (const [u, v] of [
      [-40, 0],
      [1760, 0],
      [600, 130],
      [1100, -410],
    ])
      expect(reach({ x: LV.wx(u), y: LV.wy(v) }, 0)).toBe(false);
  });
  it('laisse libres les promenades, les rondes et la foule', () => {
    for (const w of LV.WALKS)
      for (let s = 0; s < w.pr.P; s += 6) expect(hits(LV.SOLIDS, ...perimPos(w.pr, s), 6)).toBe(false);
    for (const [name, points] of Object.entries(LV.PATROLS))
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        for (let t = 0; t <= 1; t += 0.05) {
          const [x, y] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
          expect(hits(LV.SOLIDS, x, y, 6), `${name} ${i}`).toBe(false);
        }
      });
    for (const p of LV.CROWD) expect(hits(LV.SOLIDS, p.x, p.y, 6)).toBe(false);
  });
  it('est hors de la carte, loin de Notre-Dame et des appartements', () => {
    const B = LV.BOUNDS;
    expect(B.x0).toBeGreaterThan(WORLD);
    for (let x = B.x0; x <= B.x1; x += 40)
      for (let y = B.y0; y <= B.y1; y += 40) {
        expect(ND.inCathedral(x, y)).toBe(false);
        expect(inHome(x, y)).toBe(false);
      }
    expect(venueAt(LV.JOCONDE.x, LV.JOCONDE.y).id).toBe('louvre');
    expect(offMap(LV.ARRIVAL.x, LV.ARRIVAL.y)).toBe(true);
    expect(interiorSolids(LV.ARRIVAL.x, LV.ARRIVAL.y)).toBe(LV.SOLIDS);
  });
  it('donne la salle où on se trouve', () => {
    expect(LV.roomAt(LV.ARRIVAL.x, LV.ARRIVAL.y)).toBe('hall');
    expect(LV.roomAt(LV.JOCONDE.stand.x, LV.JOCONDE.stand.y)).toBe('joconde');
    expect(LV.roomAt(LV.SERVICE_DOOR.x, LV.SERVICE_DOOR.y)).toBe('couloir');
    expect(LV.roomAt(0, 0)).toBe(null);
  });
});

describe('la cour Napoléon', () => {
  it('laisse passer les promeneurs, sans pyramide ni bassin en travers', () => {
    for (let s = 0; s < LOUVRE.walk.pr.P; s += 6)
      expect(hits(LOUVRE.solids, ...perimPos(LOUVRE.walk.pr, s), 6)).toBe(false);
  });
  it('a ses portes, sa billetterie et ses sorties dégagées', () => {
    for (const p of [LOUVRE.entry, LOUVRE.exit, LOUVRE.tickets, LOUVRE.service])
      expect(hits(LOUVRE.solids, p.x, p.y, 8)).toBe(false);
  });
  it('accueille la billetterie du musée, et un seul Louvre existe', () => {
    const musee = SHOPS.find((s) => s.kind === 'musee');
    expect([musee.dx, musee.dy]).toEqual([LOUVRE.tickets.x, LOUVRE.tickets.y]);
    expect(blocks.flat().filter((b) => b.type === 'louvre')).toHaveLength(1);
  });
});

describe('les portes', () => {
  const door = (id) => DOORS.find((d) => d.id === id);
  beforeEach(() => {
    Object.assign(player, { car: null, over: null, low: false, wanted: 0 });
    S.peds.length = 0;
  });
  it('font entrer par la pyramide et ressortir dans la cour', () => {
    Object.assign(player, { x: LOUVRE.entry.x, y: LOUVRE.entry.y });
    expect(portalOf(player)).toBe('louvre:in');
    expect(crossPortal(player)).toEqual(LV.ARRIVAL);
    Object.assign(player, { x: LV.DOOR.x, y: LV.DOOR.y });
    expect(portalOf(player)).toBe('louvre:out');
    expect(crossPortal(player)).toEqual(LOUVRE.exit);
    expect(offMap(player.x, player.y)).toBe(false);
  });
  it('ont une sortie de service qui donne sur le quai, sans entrée', () => {
    Object.assign(player, { x: LV.SERVICE_DOOR.x, y: LV.SERVICE_DOOR.y });
    expect(crossPortal(player)).toEqual(LOUVRE.service);
    expect(portalOf(player)).not.toBe('louvre:service');
  });
  it('restent closes quand la police cherche le joueur', () => {
    Object.assign(player, { x: door('louvre:in').x, y: door('louvre:in').y, wanted: 2 });
    expect(crossPortal(player)).toBe(null);
    expect(player.x).toBe(LOUVRE.entry.x);
  });
  it("ramènent dans la cour une partie sauvée à l'intérieur", () => {
    expect(venueExit(LV.JOCONDE.x, LV.JOCONDE.y)).toEqual(LOUVRE.exit);
    expect(venueExit(LOUVRE.exit.x, LOUVRE.exit.y)).toBe(null);
  });
  it('le musée se peuple quand on y entre, et se vide après', () => {
    Object.assign(player, { x: LV.ARRIVAL.x, y: LV.ARRIVAL.y });
    if (!S.players.includes(player)) S.players.push(player);
    for (let i = 0; i < 900; i++) updMuseum(1);
    const crowd = S.peds.filter((p) => p.lv && !p.remove);
    expect(crowd.filter((p) => p.lv === 'guard')).toHaveLength(2);
    expect(crowd.length).toBeGreaterThan(30);
    Object.assign(player, { x: LOUVRE.exit.x, y: LOUVRE.exit.y });
    updMuseum(1);
    expect(S.peds.every((p) => !p.lv || p.remove)).toBe(true);
  });

  it("un policier à pied entre par le quai et rejoint n'importe quel coin de la cour", () => {
    const { court, exit } = LOUVRE;
    for (const P of [
      { x: court.x0 + 30, y: court.y0 + 40 },
      { x: court.x1 - 30, y: court.y0 + 40 },
      { x: court.x0 + 30, y: court.y1 - 200 },
      { x: exit.x, y: exit.y + 20 },
    ])
      for (const start of [
        { x: exit.x, y: court.y0 - 200 },
        { x: court.x0 + 32, y: court.y1 - 230 },
        { x: exit.x - 60, y: court.y0 + 110 },
      ]) {
        const e = { ...start };
        let seen = false;
        for (let i = 0; i < 6000 && !seen; i++) {
          const to = navTarget(e, P) || P,
            d = Math.hypot(to.x - e.x, to.y - e.y) || 1;
          e.x += ((to.x - e.x) / d) * 1.5;
          e.y += ((to.y - e.y) / d) * 1.5;
          collideCircle(e, 0, 0, 7);
          seen = Math.hypot(P.x - e.x, P.y - e.y) < 200 && los(e.x, e.y, P.x, P.y);
        }
        expect(seen).toBe(true);
      }
  });
});
