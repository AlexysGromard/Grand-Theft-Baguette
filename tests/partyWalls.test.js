import { describe, expect, it } from 'vitest';
import { exposed } from '../src/render/three/partyWalls.js';

const wall = { a: [100, 0], u: [0, 1], n: [1, 0], len: 100 }, // côté est d'une parcelle de 100 de profondeur
  next = (y0, y1, h) => ({ x0: 100, x1: 200, y0, y1, h });

describe('murs mitoyens', () => {
  it('montre tout le mur sans voisin', () => {
    expect(exposed(wall, 200, [])).toEqual([[0, 100, 0]]);
  });
  it('ne montre rien derrière un voisin plus haut', () => {
    expect(exposed(wall, 200, [next(0, 100, 250)])).toEqual([]);
  });
  it('suit la hauteur de chaque voisin quand le mur en touche deux', () => {
    expect(exposed(wall, 200, [next(-50, 30, 150), next(30, 160, 100)])).toEqual([
      [0, 30, 150],
      [30, 100, 100],
    ]);
    expect(exposed(wall, 200, [next(-50, 30, 250), next(30, 160, 100)])).toEqual([[30, 100, 100]]);
  });
  it('ne coupe pas le mur entre deux voisins de même hauteur', () => {
    expect(exposed(wall, 200, [next(0, 30, 150), next(30, 100, 150)])).toEqual([[0, 100, 150]]);
  });
});
