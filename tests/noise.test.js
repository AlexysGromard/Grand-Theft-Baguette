import { describe, expect, it } from 'vitest';
import { tileNoise } from '../src/render/three/noise.js';

describe('bruit raccordable', () => {
  const N = 64,
    a = tileNoise(N, { seed: 3, cells: 4, octaves: 3 });
  it('reste entre 0 et 1, et ne dépend que de la graine', () => {
    expect(Math.min(...a)).toBe(0);
    expect(Math.max(...a)).toBe(1);
    expect(tileNoise(N, { seed: 3, cells: 4, octaves: 3 })).toEqual(a);
    expect(tileNoise(N, { seed: 4, cells: 4, octaves: 3 })).not.toEqual(a);
  });
  it('se raccorde : le saut entre deux bords ne dépasse pas celui entre deux voisins', () => {
    let inside = 0,
      seam = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 1; x < N; x++) inside = Math.max(inside, Math.abs(a[y * N + x] - a[y * N + x - 1]));
      seam = Math.max(seam, Math.abs(a[y * N] - a[y * N + N - 1]), Math.abs(a[y] - a[(N - 1) * N + y]));
    }
    expect(seam).toBeLessThanOrEqual(inside);
  });
});
