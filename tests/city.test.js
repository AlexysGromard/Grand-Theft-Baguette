import { describe, expect, it } from 'vitest';
import { blocks, collideCircle, insideSolid, los, nearestS, perimPos } from '../src/world/city.js';
import { RADARS, SHOPS } from '../src/world/places.js';
import { NB, NR, RC, SIDEWALK, WORLD } from '../src/world/layout.js';

describe('génération de la ville', () => {
  it('produit une grille NB × NB de blocs', () => {
    expect(blocks).toHaveLength(NB);
    for (const row of blocks) expect(row).toHaveLength(NB);
  });

  it('est identique à chaque chargement (RNG seedé)', () => {
    const summary = blocks.flat().map((b) => [b.type, b.roof ?? null, b.trees.length, b.ptrees.length]);
    expect(summary).toMatchSnapshot();
    expect(blocks[0][0].chim[0]).toMatchSnapshot();
  });

  it('chaque bloc a un type connu et un nom de quartier', () => {
    const types = [
      'haus',
      'parc',
      'jardin',
      'place',
      'cite',
      'hopital',
      'police',
      'garage',
      'seine',
      'trocadero',
      'periph',
      'notredame',
      'louvre',
      'pavillons',
      'entrepot',
      'mall',
      'bois',
      'usine',
    ];
    for (const b of blocks.flat()) {
      expect(types, `${b.bx},${b.by}`).toContain(b.type);
      expect(b.name, `${b.bx},${b.by}`).toBeTruthy();
    }
  });

  it("les jardins ont un bassin solide et des allées libres jusqu'à lui", () => {
    const jardins = blocks.flat().filter((b) => b.type === 'jardin');
    expect(jardins.length).toBeGreaterThan(0);
    for (const b of jardins) {
      const [cx, cy] = b.fountain;
      expect(insideSolid(cx, cy)).toBe(true);
      expect(insideSolid(cx, b.in.y0 + 30)).toBe(false);
    }
  });
});

describe('mise à l’échelle', () => {
  const rects = (b) => [
    ...b.solids
      .filter(
        (r) => !r.prop && !r.water && !r.wall && !r.talus && !r.arc && !r.bollard && !r.drop && !r.under,
      )
      .map((r) => [r.x0, r.y0, r.x1, r.y1]),
    ...(b.cite?.stade ? [b.cite.stade] : []),
    ...(b.cite?.basket ? [b.cite.basket] : []),
  ];
  const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

  it('aucun bâtiment (ni terrain de sport) ne se chevauche dans un bloc', () => {
    for (const b of blocks.flat()) {
      const rs = rects(b);
      for (let i = 0; i < rs.length; i++)
        for (let j = i + 1; j < rs.length; j++)
          expect(overlap(rs[i], rs[j]), `${b.name} ${i}/${j}`).toBe(false);
    }
  });

  it('les bâtiments restent derrière le trottoir', () => {
    for (const b of blocks.flat())
      for (const r of rects(b)) {
        expect(r[0]).toBeGreaterThanOrEqual(b.x0 + SIDEWALK);
        expect(r[1]).toBeGreaterThanOrEqual(b.y0 + SIDEWALK);
        expect(r[2]).toBeLessThanOrEqual(b.x1 - SIDEWALK);
        expect(r[3]).toBeLessThanOrEqual(b.y1 - SIDEWALK);
      }
  });
});

describe('collisions', () => {
  it("l'extérieur du monde est solide", () => {
    expect(insideSolid(-1, 100)).toBe(true);
    expect(insideSolid(100, WORLD + 1)).toBe(true);
  });

  it('les carrefours sont libres, les immeubles sont pleins', () => {
    for (let i = 0; i < NR; i++) for (let j = 0; j < NR; j++) expect(insideSolid(RC(i), RC(j))).toBe(false);
    const b = blocks[0][0]; // immeuble haussmannien
    expect(insideSolid((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)).toBe(true);
  });

  it('collideCircle repousse un cercle hors d’un mur et renvoie la normale', () => {
    const I = blocks[0][0].in;
    const o = { x: I.x1 + 3, y: (I.y0 + I.y1) / 2 }; // rayon 8, déborde de 5 dans le mur est
    const n = collideCircle(o, 0, 0, 8);
    expect(n).toEqual({ nx: 1, ny: 0 });
    expect(o.x).toBeCloseTo(I.x1 + 8);
  });

  it('collideCircle ne touche pas un cercle libre', () => {
    const o = { x: RC(2), y: RC(2) };
    expect(collideCircle(o, 0, 0, 8)).toBeNull();
    expect(o).toEqual({ x: RC(2), y: RC(2) });
  });

  it('los : bloquée par un immeuble, libre le long d’une rue', () => {
    expect(los(RC(0), 448, RC(1), 448)).toBe(false);
    expect(los(RC(1), 100, RC(1), 1500)).toBe(true);
  });
});

describe('trottoirs (périmètre des blocs)', () => {
  it('nearestS est l’inverse de perimPos', () => {
    const pr = blocks[2][2].pr;
    for (const s of [0, 37, pr.w + 12, pr.w + pr.h + 99, pr.P - 5]) {
      const [x, y] = perimPos(pr, s);
      expect(nearestS(pr, x, y)).toBeCloseTo(s);
    }
  });
});

describe('lieux', () => {
  it('chaque porte de boutique est accessible', () => {
    for (const s of SHOPS) expect(insideSolid(s.dx, s.dy), s.name).toBe(false);
  });

  it('chaque radar est sur la chaussée', () => {
    for (const r of RADARS) expect(insideSolid(r.x, r.y)).toBe(false);
  });
});
