import { beforeEach, describe, expect, it, vi } from 'vitest';

let loading, seen;
beforeEach(async () => {
  vi.resetModules();
  loading = await import('../src/core/loading.js');
  seen = [];
  loading.onProgress((k) => seen.push(k));
});
const STEPS = ['code', 'city', 'images', 'people', 'vehicles', 'shaders'];

describe('avancement du chargement', () => {
  it('va de 0 à 1 quand toutes les étapes sont faites', () => {
    for (const s of STEPS) loading.progress(s);
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen.at(-1)).toBeCloseTo(1);
  });
  it('ne recule jamais, même si une étape est annoncée en retard', () => {
    loading.progress('city', 0.8);
    loading.progress('city', 0.3);
    loading.progress('city', 7);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    loading.progress('code');
    expect(seen.at(-1)).toBeLessThan(1);
  });
  it('avance à chaque promesse, même refusée', async () => {
    const list = loading.follow('images', [Promise.resolve(), Promise.reject(new Error('404'))]);
    await Promise.allSettled(list);
    await new Promise((ok) => setTimeout(ok));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBeCloseTo(seen[0] * 2);
  });
});
