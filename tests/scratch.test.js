import { describe, expect, it } from 'vitest';
import { PRIZES, SCRATCH_PRICE, drawScratch } from '../src/systems/scratch.js';
import { mulberry } from '../src/core/utils.js';

describe('ticket à gratter', () => {
  it('environ un ticket sur trois gagne', () => {
    const pWin = PRIZES.reduce((s, x) => s + x.p, 0);
    expect(pWin).toBeGreaterThan(0.3);
    expect(pWin).toBeLessThan(0.36);
  });

  it('rend en moyenne moins que sa mise (environ 3 EUR pour 5 EUR)', () => {
    const ev = PRIZES.reduce((s, x) => s + x.win * x.p, 0);
    expect(ev).toBeLessThan(SCRATCH_PRICE * 0.75);
    expect(ev).toBeGreaterThan(SCRATCH_PRICE * 0.55);
  });

  it('le jackpot reste rare', () => {
    const top = PRIZES.reduce((a, b) => (b.win > a.win ? b : a));
    expect(top.p).toBeLessThan(1 / 5000);
  });

  it('sur 200 000 tickets tirés, le joueur perd de l argent', () => {
    const rnd = mulberry(42);
    let total = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) total += drawScratch(rnd());
    expect(total / n).toBeLessThan(SCRATCH_PRICE * 0.8);
    expect(total / n).toBeGreaterThan(SCRATCH_PRICE * 0.5);
  });
});
