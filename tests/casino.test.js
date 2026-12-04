import { describe, expect, it } from 'vitest';
import { mulberry } from '../src/core/utils.js';
import {
  QUIZ,
  blackjackGain,
  carreauGain,
  crashPoint,
  dealerPlay,
  handValue,
  newShoe,
  quizShuffle,
  SLOTS,
  jackpot,
  makeRace,
  BONNETEAU,
  bonneteauRound,
  rouletteGain,
  runRace,
  slotGain,
  slotRTP,
  tierceOdds,
} from '../src/systems/casino.js';

describe('casino', () => {
  it('roulette : vraies règles, un seul zéro', () => {
    const total = (bet, pick) =>
      Array.from({ length: 37 }, (_, n) => rouletteGain(bet, n, pick)).reduce((a, b) => a + b);
    for (const bet of ['rouge', 'noir', 'pair', 'impair', 'manque', 'passe', 'd1', 'd2', 'd3'])
      expect(total(bet)).toBe(36);
    expect(total('plein', 17)).toBe(36);
    expect(rouletteGain('pair', 0)).toBe(0); // le zéro fait perdre les chances simples
  });

  it('machines à sous : ~85 % redistribués, jackpots x100, x1000, x50000', () => {
    for (const level of Object.keys(SLOTS)) {
      expect(slotRTP(level)).toBeGreaterThan(0.82);
      expect(slotRTP(level)).toBeLessThan(0.88);
    }
    expect([jackpot('pepere'), jackpot('normal'), jackpot('kamikaze')]).toEqual([100, 1000, 50000]);
    expect(slotGain('kamikaze', [5, 5, 5, 5])).toBe(50000);
    expect(slotGain('normal', [0, 1, 0, 0])).toBe(0); // il faut aligner depuis la gauche
  });

  it('tiercé : cotes de x1,5 à x80 et la maison garde ~15 %', () => {
    const r = mulberry(7);
    for (let k = 0; k < 200; k++) {
      const race = makeRace(r),
        inv = race.reduce((a, h) => a + 1 / h.odds, 0);
      for (const h of race) {
        expect(h.odds).toBeGreaterThanOrEqual(1.5);
        expect(h.odds).toBeLessThanOrEqual(80);
      }
      expect(1 / inv).toBeGreaterThan(0.75);
      expect(1 / inv).toBeLessThanOrEqual(0.86);
      expect(race.reduce((a, h) => a + h.p, 0)).toBeCloseTo(1);
      // tiercé dans l'ordre : chaque pari rend au plus 85 % en moyenne
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++)
          for (let c = 0; c < 8; c++) {
            if (a === b || b === c || a === c) continue;
            const pa = race[a].p,
              pb = race[b].p;
            expect(
              pa * (pb / (1 - pa)) * (race[c].p / (1 - pa - pb)) * tierceOdds(race, [a, b, c]),
            ).toBeLessThanOrEqual(0.851);
          }
    }
  });

  it('tiercé : le favori gagne plus souvent', () => {
    const r = mulberry(3),
      race = makeRace(r),
      fav = race.indexOf(race.reduce((a, h) => (h.odds < a.odds ? h : a))),
      wins = Array.from({ length: 4000 }, () => runRace(race, r)[0]).filter((w) => w === fav).length;
    expect(wins / 4000).toBeCloseTo(race[fav].p, 1);
    expect(runRace(race, r).slice().sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('bonneteau : la dame suit les échanges, la première partie est honnête, la maison gagne', () => {
    const r = mulberry(11);
    let won = 0;
    for (let k = 0; k < 5000; k++) {
      const m = bonneteauRound(k === 0, r);
      let q = m.start;
      for (const [a, b] of m.swaps) q = q === a ? b : q === b ? a : q;
      expect(m.seen).toBe(q);
      if (k === 0) expect(m.queen).toBe(m.seen);
      if (m.queen === m.seen) won++; // joueur qui suit parfaitement
    }
    expect(won / 5000).toBeCloseTo(1 - BONNETEAU.cheat, 1);
    expect((won / 5000) * BONNETEAU.pay).toBeLessThan(1);
  });
});

describe('nouveaux jeux', () => {
  it('compte les as comme 1 ou 11', () => {
    expect(handValue([1, 13])).toBe(21);
    expect(handValue([1, 1, 9])).toBe(21);
    expect(handValue([1, 5, 9])).toBe(15);
    expect(handValue([10, 12, 2])).toBe(22);
  });

  it('paie le vingt-et-un comme au casino', () => {
    expect(blackjackGain([1, 12], [10, 9])).toBe(2.5);
    expect(blackjackGain([1, 12], [1, 13])).toBe(1);
    expect(blackjackGain([10, 9], [10, 7])).toBe(2);
    expect(blackjackGain([10, 7], [10, 7])).toBe(1);
    expect(blackjackGain([10, 5, 9], [10, 12, 5])).toBe(0);
    expect(blackjackGain([10, 6], [10, 12, 5])).toBe(2);
    const shoe = newShoe(mulberry(3));
    expect(shoe).toHaveLength(312);
    expect(handValue(dealerPlay([10, 2], () => shoe.pop()))).toBeGreaterThanOrEqual(17);
  });

  it("le coq rend environ 96 % quelle que soit la cible d'encaissement", () => {
    const rnd = mulberry(11);
    const crashes = Array.from({ length: 200000 }, () => crashPoint(rnd()));
    for (const target of [1.5, 2, 5]) {
      const rtp = (crashes.filter((c) => c > target).length * target) / crashes.length;
      expect(rtp).toBeGreaterThan(0.93);
      expect(rtp).toBeLessThan(0.98);
    }
  });

  it('le carreau récompense la précision', () => {
    expect(carreauGain(0)).toBe(4);
    expect(carreauGain(0.03)).toBe(1.8);
    expect(carreauGain(0.07)).toBe(0.8);
    expect(carreauGain(0.3)).toBe(0);
    // tirer au hasard rapporte peu : on ne gagne qu'en visant
    let s = 0;
    for (let k = 0; k < 1000; k++) s += carreauGain(Math.abs(k / 1000 - 0.5));
    expect(s / 1000).toBeLessThan(0.4);
  });

  it('le quiz garde la bonne réponse après mélange', () => {
    const rnd = mulberry(5);
    for (const item of QUIZ) {
      expect(item.a).toHaveLength(4);
      const s = quizShuffle(item, rnd);
      expect(s.a[s.ok]).toBe(item.a[item.ok]);
    }
    expect(new Set(QUIZ.map((i) => i.q)).size).toBe(QUIZ.length);
  });
});
