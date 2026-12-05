import { describe, expect, it } from 'vitest';
import { LIFE, landBoule, pickBoules, stepBoules } from '../src/systems/petanque.js';

const open = () => false;
const settle = (list) => {
  const ev = [];
  for (let i = 0; i < 600; i++) ev.push(...stepBoules(list, 1, open));
  return ev;
};

describe('pétanque', () => {
  it('une boule pointée roule un peu puis s’arrête', () => {
    const list = [];
    landBoule(list, 'pointer', 0, 0, 1, 0);
    settle(list);
    expect(list[0].vx).toBe(0);
    expect(list[0].x).toBeGreaterThan(5);
    expect(list[0].x).toBeLessThan(40);
  });

  it('un tir sur une boule fait un carreau : la cible part, le tireur prend sa place', () => {
    const list = [{ kind: 'boule', x: 100, y: 0, vx: 0, vy: 0, life: LIFE }];
    expect(landBoule(list, 'tirer', 101, 0, 1, 0)).toBe('carreau');
    expect(list[1]).toMatchObject({ x: 100, y: 0, vx: 0 });
    settle(list);
    expect(list[0].x).toBeGreaterThan(150);
  });

  it('donne la distance au cochonnet quand une boule s’arrête', () => {
    const list = [];
    landBoule(list, 'cochonnet', 50, 0, 1, 0);
    settle(list);
    landBoule(list, 'pointer', 0, 0, 1, 0);
    const stop = settle(list).find((e) => e.type === 'stop' && e.dist !== undefined);
    expect(stop.dist).toBeGreaterThan(0);
  });

  it('un seul cochonnet à la fois', () => {
    const list = [];
    landBoule(list, 'cochonnet', 0, 0, 1, 0);
    landBoule(list, 'cochonnet', 80, 0, 1, 0);
    expect(list.filter((b) => b.kind === 'cochon')).toHaveLength(1);
  });

  it('se ramasse une fois arrêtée, et disparaît si on l’oublie', () => {
    const list = [];
    landBoule(list, 'pointer', 0, 0, 1, 0);
    expect(pickBoules(list, 0, 0)).toBe(0); // elle roule encore
    settle(list);
    expect(pickBoules(list, list[0].x, list[0].y)).toBe(1);
    landBoule(list, 'pointer', 0, 0, 1, 0);
    for (let t = 0; t < LIFE + 1; t++) stepBoules(list, 1, open);
    expect(list).toHaveLength(0);
  });

  it('rebondit sur un mur au lieu de le traverser', () => {
    const list = [];
    landBoule(list, 'tirer', 0, 0, 1, 0);
    for (let i = 0; i < 600; i++) stepBoules(list, 1, (x) => x > 20);
    expect(list[0].x).toBeLessThanOrEqual(20);
  });
});
