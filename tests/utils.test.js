import { describe, expect, it } from 'vitest';
import { PI, angDiff, clamp, fmt, fromOctant, mulberry, octant, shade } from '../src/core/utils.js';

describe('utils', () => {
  it('clamp borne une valeur', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });

  it('angDiff renvoie le plus court chemin angulaire dans [-PI, PI]', () => {
    expect(angDiff(0, PI / 2)).toBeCloseTo(PI / 2);
    expect(angDiff(PI - 0.1, -PI + 0.1)).toBeCloseTo(0.2);
    expect(angDiff(-PI + 0.1, PI - 0.1)).toBeCloseTo(-0.2);
  });

  it('mulberry est déterministe pour une même graine', () => {
    const a = mulberry(42),
      b = mulberry(42);
    const sa = [a(), a(), a()],
      sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    for (const v of sa) (expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThan(1));
  });

  it('fmt formate les prix à la française (centimes sur 2 chiffres)', () => {
    expect(fmt(300)).toBe('300');
    expect(fmt(1.2)).toBe('1,20');
    expect(fmt(7.5)).toBe('7,50');
    expect(fmt(15000).replace(/\s/g, ' ')).toBe('15 000');
  });

  it('octant garde le sens d’un coup à un huitième de tour près', () => {
    expect(octant(0, 0)).toBe(0);
    expect(fromOctant(0)).toBeNull();
    for (let a = -PI; a <= PI; a += 0.1) {
      const o = octant(Math.cos(a), Math.sin(a)),
        [x, y] = fromOctant(o);
      expect(o).toBeGreaterThan(0);
      expect(o).toBeLessThan(9);
      expect(Math.abs(angDiff(a, Math.atan2(y, x)))).toBeLessThanOrEqual(PI / 8 + 1e-9);
    }
  });

  it('shade assombrit et éclaircit une couleur', () => {
    expect(shade('#808080', 0)).toBe('rgb(128,128,128)');
    expect(shade('#ffffff', -0.5)).toBe('rgb(127,127,127)');
    expect(shade('#000', 1)).toBe('rgb(255,255,255)');
  });
});
