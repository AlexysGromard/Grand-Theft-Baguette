import { describe, expect, it } from 'vitest';
import { EVENTS, priceMult, rollEvent } from '../src/systems/events.js';
import { DAYS, clockText, daylight, sundayJam, weekday } from '../src/systems/daynight.js';

describe('événements', () => {
  it('ont des identifiants uniques et une durée', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    for (const e of EVENTS) expect(e.min).toBeGreaterThan(0);
  });

  it('changent les prix des bonnes boutiques seulement', () => {
    const soldes = EVENTS.find((e) => e.id === 'soldes'),
      penurie = EVENTS.find((e) => e.id === 'boulangers');
    expect(priceMult(soldes, 'fripes', true)).toBe(0.7);
    expect(priceMult(soldes, 'impots', false)).toBe(1);
    expect(priceMult(penurie, 'boulangerie', true)).toBe(3);
    expect(priceMult(penurie, 'tabac', true)).toBe(1);
    expect(priceMult(null, 'tabac', true)).toBe(1);
    expect(
      priceMult(
        EVENTS.find((e) => e.id === 'jo'),
        'velib',
        false,
      ),
    ).toBe(0);
  });

  it('ne repassent jamais le même deux fois de suite', () => {
    for (let i = 0; i < 50; i++) {
      const r = i / 50;
      expect(rollEvent(() => r, 'greve').id).not.toBe('greve');
    }
    expect(rollEvent(() => 0.999999, null)).toBe(EVENTS.at(-1));
  });
});

describe('jour et nuit', () => {
  it('fait jour à midi, nuit à minuit, crépuscule au coucher', () => {
    expect(daylight(12).day).toBe(1);
    expect(daylight(0).day).toBe(0);
    expect(daylight(18).dusk).toBeGreaterThan(0.8);
    expect(daylight(12).dusk).toBe(0);
    for (const h of [0, 5, 6, 12, 18.5, 23]) {
      const d = daylight(h).dir;
      expect(Math.hypot(...d)).toBeCloseTo(1);
      expect(d[1]).toBeGreaterThan(0.4); // l'astre reste haut : jamais d'ombres infinies
    }
  });

  it('tient un calendrier : boulangerie fermée le lundi, bouchons le dimanche soir', () => {
    expect(DAYS[weekday(7)]).toBe('Lun.');
    expect(DAYS[weekday(13)]).toBe('Dim.');
    expect(sundayJam(13, 18)).toBe(true);
    expect(sundayJam(13, 12)).toBe(false);
    expect(sundayJam(12, 18)).toBe(false);
  });

  it("affiche l'heure", () => {
    expect(clockText(9.5)).toBe('09:30');
    expect(clockText(23.999)).toBe('23:59');
    expect(clockText(24.25)).toBe('00:15');
  });
});
