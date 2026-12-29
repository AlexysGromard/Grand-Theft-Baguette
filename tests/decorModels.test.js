import { describe, expect, it } from 'vitest';
import { deckOf, drum, frond, hull, lathe, plate, roundBox, tube } from '../src/render/three/shapes.js';
import {
  CLEAR,
  HEIGHT,
  LEAF,
  LOD,
  RADIUS,
  bushGeometry,
  ivyGeometry,
  treeGeometry,
  treeShadow,
} from '../src/render/three/treeModel.js';

const triangles = (g) => g.index.count / 3;
/** Nombres finis, normales de longueur 1, indices dans les bornes. */
function checkMesh(g) {
  const { position, normal } = g.attributes;
  expect([...position.array].every(Number.isFinite)).toBe(true);
  for (let i = 0; i < normal.count; i++)
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 1);
  expect(Math.max(...g.index.array)).toBeLessThan(position.count);
}
/** Volume signé : positif si les faces regardent vers l'extérieur, et le même où qu'on place une forme fermée. */
function volume(g, dx = 0) {
  const p = g.attributes.position,
    at = (i) => [p.getX(i) + dx, p.getY(i), p.getZ(i)];
  let v = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(g.index.getX(i + k)));
    v +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return v / 6;
}

describe('formes du mobilier', () => {
  const stations = [
    [-20, 4, 3, 0],
    [0, 6, 3, -2],
    [20, 1, 4, 0],
  ];
  it('donne des maillages valides', () => {
    for (const g of [
      roundBox(4, 2, 3),
      drum(2, 5),
      lathe(
        [
          [2, 0],
          [3, 4],
          [0, 6],
        ],
        20,
        { flutes: 5 },
      ),
      tube(
        [
          [0, 0, 0],
          [0, 5, 0],
          [3, 8, 0],
        ],
        0.5,
      ),
      plate(
        [
          [0, 0],
          [4, 0],
          [2, 3],
        ],
        0.5,
      ),
      hull(stations),
      deckOf(stations),
      frond(10, 3),
    ])
      checkMesh(g);
  });
  it("oriente les faces vers l'extérieur, à la bonne taille", () => {
    expect(volume(roundBox(4, 2, 3))).toBeGreaterThan(22);
    expect(volume(roundBox(4, 2, 3))).toBeLessThan(24);
    expect(volume(drum(2, 5, 48))).toBeCloseTo(Math.PI * 20, -1);
  });
  it('ferme la coque aux deux bouts, une fois le pont posé', () => {
    const boat = (dx) => volume(hull(stations), dx) + volume(deckOf(stations), dx);
    expect(boat(0)).toBeGreaterThan(0);
    expect(boat(500)).toBeCloseTo(boat(0), 1);
  });
});

describe('platanes', () => {
  it('ne dépend que de la graine', () => {
    const shape = (seed) => [...treeGeometry(seed, LOD.near).attributes.position.array];
    expect(shape(1601)).toEqual(shape(1601));
    expect(shape(1601)).not.toEqual(shape(1789));
  });
  it('donne des maillages valides à toutes les distances, de plus en plus légers', () => {
    const [near, mid, far] = [LOD.near, LOD.mid, LOD.far].map((lod) => treeGeometry(1853, lod));
    for (const g of [near, mid, far, treeShadow(1853), bushGeometry(3), ivyGeometry(3)]) checkMesh(g);
    expect(triangles(mid)).toBeLessThan(triangles(near) / 2);
    expect(triangles(far)).toBeLessThan(triangles(mid) / 2);
  });
  it('laisse voir la rue sous la couronne', () => {
    for (const seed of [1601, 1789, 1853, 1968]) {
      const { position, tree } = treeGeometry(seed, LOD.near).attributes;
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i);
        expect(y).toBeLessThan(HEIGHT * 1.2);
        if (tree.getX(i) === LEAF) expect(y).toBeGreaterThan(CLEAR * 0.6);
        else if (y < CLEAR * 0.6)
          expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThan(RADIUS / 3);
      }
    }
  });
});
