import { describe, expect, it } from 'vitest';
import { METROS, PROPS, STATIONS, canBreak, propRadius } from '../src/world/props.js';
import { blocks, insideSolid } from '../src/world/city.js';
import { POLICE_DOOR, RADARS, SHOPS, curbSpot } from '../src/world/places.js';
import { ORIGIN, SIDEWALK } from '../src/world/layout.js';

const count = (type) => PROPS.filter((p) => p.type === type).length;

describe('mobilier urbain', () => {
  it('chaque type est présent dans la ville', () => {
    for (const t of ['lamp', 'morris', 'wallace', 'kiosque', 'banc', 'poubelle', 'terrasse'])
      expect(count(t), t).toBeGreaterThan(0);
    expect(count('metro')).toBe(METROS.length);
  });

  it('tout est sur le trottoir (entre la rue et les façades)', () => {
    for (const p of PROPS) {
      const b = p.block;
      expect(p.x, p.type).toBeGreaterThan(b.x0);
      expect(p.x, p.type).toBeLessThan(b.x1);
      expect(p.y, p.type).toBeGreaterThan(b.y0);
      expect(p.y, p.type).toBeLessThan(b.y1);
      const depth = Math.min(p.x - b.x0, b.x1 - p.x, p.y - b.y0, b.y1 - p.y);
      expect(depth, p.type).toBeLessThan(SIDEWALK);
    }
  });

  it('les obstacles ne chevauchent ni les bâtiments ni les autres obstacles', () => {
    const ov = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    for (const b of PROPS.map((p) => p.block).filter((v, i, a) => a.indexOf(v) === i)) {
      const props = b.solids.filter((r) => r.prop),
        buildings = b.solids.filter((r) => !r.prop);
      for (const p of props) for (const s of buildings) expect(ov(p, s)).toBe(false);
      for (let i = 0; i < props.length; i++)
        for (let j = i + 1; j < props.length; j++) expect(ov(props[i], props[j])).toBe(false);
    }
  });

  it('les portes, radars et points de réapparition restent accessibles', () => {
    for (const s of SHOPS) expect(insideSolid(s.dx, s.dy), s.name).toBe(false);
    expect(insideSolid(POLICE_DOOR.x, POLICE_DOOR.y)).toBe(false);
    for (const r of RADARS) expect(insideSolid(r.x, r.y)).toBe(false);
    expect(insideSolid(1526 + ORIGIN, 1526 + ORIGIN)).toBe(false); // départ du joueur
  });

  it('aucun obstacle ne coupe le chemin des passants (milieu du trottoir)', () => {
    const path = SIDEWALK / 2;
    for (const b of PROPS.map((p) => p.block).filter((v, i, a) => a.indexOf(v) === i))
      for (const r of b.solids.filter((r) => r.prop)) {
        // profondeur de l'obstacle depuis le bord du trottoir le plus proche
        const ranges = [
          [r.y0 - b.y0, r.y1 - b.y0],
          [b.y1 - r.y1, b.y1 - r.y0],
          [r.x0 - b.x0, r.x1 - b.x0],
          [b.x1 - r.x1, b.x1 - r.x0],
        ];
        const [lo, hi] = ranges.reduce((m, v) => (v[0] < m[0] ? v : m));
        expect(lo <= path && hi >= path, `obstacle ${lo.toFixed(0)}..${hi.toFixed(0)} dans ${b.name}`).toBe(
          false,
        );
      }
  });

  it('les coins de rue restent dégagés', () => {
    for (const p of PROPS) {
      const b = p.block;
      const nearX = Math.min(p.x - b.x0, b.x1 - p.x),
        nearY = Math.min(p.y - b.y0, b.y1 - p.y);
      expect(Math.max(nearX, nearY), p.type).toBeGreaterThan(40);
    }
  });

  it('aucun arbre ne bouche une porte de boutique, du commissariat ou une bouche de métro', () => {
    const trees = blocks.flatMap((row) => row.flatMap((b) => b.trees)),
      doors = [...SHOPS.map((s) => [s.dx, s.dy, s.name]), ...STATIONS.map((s) => [s.dx, s.dy, s.name])];
    doors.push([POLICE_DOOR.x, POLICE_DOOR.y, 'commissariat']);
    for (const [x, y, name] of doors)
      expect(trees.filter(([tx, ty]) => Math.hypot(tx - x, ty - y) < 30).length, name).toBe(0);
  });

  it('des terrasses devant chaque café', () => {
    for (const s of SHOPS.filter((s) => ['boulangerie', 'tabac', 'grec'].includes(s.kind))) {
      const near = PROPS.filter((p) => p.type === 'terrasse' && Math.hypot(p.x - s.dx, p.y - s.dy) < 110);
      expect(near.length, s.name).toBeGreaterThan(0);
    }
  });

  it("aucun objet n'est posé dans un autre (banc dans une terrasse...)", () => {
    const r = (p) => (p.type === 'terrasse' ? 10 : propRadius(p));
    const hits = [];
    for (let i = 0; i < PROPS.length; i++)
      for (let j = i + 1; j < PROPS.length; j++) {
        const a = PROPS[i],
          b = PROPS[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) < r(a) + r(b) - 2)
          hits.push(`${a.type}/${b.type} ${a.x},${a.y}`);
      }
    expect(hits).toEqual([]);
  });
});

describe('places de stationnement devant les boutiques', () => {
  it('sont sur la chaussée, pas dans un bâtiment (vitrine de la concession comprise)', () => {
    for (const s of SHOPS)
      for (const along of s.kind === 'concession' ? [-250, -170, 0, 110, 190, 270] : [0]) {
        const q = curbSpot(s, along);
        expect(insideSolid(q.x, q.y), s.name + ' ' + along).toBe(false);
      }
  });
});

describe('mobilier cassable', () => {
  it("le poids compte : un bus renverse ce qu'une citadine ne fait que heurter", () => {
    expect(canBreak('wallace', 1.2, 6)).toBe(false); // Clio à fond
    expect(canBreak('wallace', 19, 1.5)).toBe(true); // bus au pas
    expect(canBreak('lamp', 1.2, 5)).toBe(true);
    expect(canBreak('banc', 0.15, 4)).toBe(true); // même un scooter
    expect(canBreak('metro', 19, 6)).toBe(false); // indestructible
    expect(canBreak('banc', 19, 0.3)).toBe(false); // à l'arrêt, rien ne casse
  });
});
