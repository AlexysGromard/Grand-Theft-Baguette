import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { materialKey, patchShader } from '../src/render/three/materials.js';

const std = (p) => new T.MeshStandardMaterial(p);

describe('clé des matériaux (fusion du décor)', () => {
  it('réunit deux matériaux identiques', () => {
    expect(materialKey(std({ color: '#abc', roughness: 0.4 }))).toBe(
      materialKey(std({ color: '#abc', roughness: 0.4 })),
    );
  });
  it('sépare deux matières qui ne diffèrent que par une propriété physique', () => {
    const base = materialKey(std({ color: '#abc' })),
      tex = new T.Texture();
    for (const p of [
      { roughness: 0.2 },
      { metalness: 1 },
      { envMapIntensity: 2 },
      { normalMap: tex },
      { roughnessMap: tex },
      { aoMap: tex },
      { envMap: tex },
      { normalScale: new T.Vector2(2, 2) },
      { vertexColors: true },
      { side: T.DoubleSide },
    ])
      expect(materialKey(std({ color: '#abc', ...p })), Object.keys(p)[0]).not.toBe(base);
  });
  it('sépare un shader retouché à la main, et réunit ceux qui portent les mêmes retouches', () => {
    const custom = () => Object.assign(std(), { onBeforeCompile: () => {} });
    expect(materialKey(custom())).not.toBe(materialKey(custom()));
    const patched = (name) => patchShader(std(), name, () => {});
    expect(materialKey(patched('a'))).toBe(materialKey(patched('a')));
    expect(materialKey(patched('a'))).not.toBe(materialKey(patched('b')));
  });
  it('cumule les retouches, une fois chacune', () => {
    const m = std(),
      calls = [];
    patchShader(m, 'a', () => calls.push('a'));
    patchShader(m, 'b', () => calls.push('b'));
    patchShader(m, 'a', () => calls.push('encore'));
    m.onBeforeCompile({});
    expect(calls).toEqual(['a', 'b']);
    expect(m.customProgramCacheKey()).toBe('a+b');
  });
});
