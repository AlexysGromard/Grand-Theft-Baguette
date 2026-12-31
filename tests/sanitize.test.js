import { describe, expect, it } from 'vitest';
import { sanitizeSave } from '../src/game/saveFormat.js';
import { sanitizeSettings } from '../src/core/settings.js';

const known = {
  weapons: ['fists', 'baguette', 'pistol', 'shotgun'],
  ammo: ['pistol', 'shotgun'],
  cars: ['clio', 'chiron'],
  homes: ['bonne', 'studio'],
  looks: ['mariniere', 'costard'],
  companies: ['baguette', 'coin'],
  places: { studio: 1 },
};
const valid = {
  v: 1,
  savedAt: 1,
  map: 2,
  x: 1500,
  y: 1600,
  hp: 80,
  armor: 20,
  money: 1234,
  weapon: 'pistol',
  owned: { fists: true, pistol: true },
  cars: ['chiron'],
  homes: ['studio'],
  look: 'costard',
  looks: ['mariniere', 'costard'],
  garage: { studio: ['chiron'] },
  carSt: { chiron: { hp: 70, tuned: true, color: '#1d3c78' } },
  safe: 500.5,
  patron: true,
  ammo: { pistol: 24, shotgun: 0 },
  bagDur: 0,
  bank: 0,
  livret: 0,
  shares: {},
  cost: {},
  market: {},
  fisc: {
    declared: 1,
    t: 0,
    income: 0,
    tva: 0,
    cotis: 0,
    debt: 0,
    paid: 0,
    credit: 0,
    offshore: 0,
    audits: 0,
    gains: 0,
  },
  ldds: 0,
  loans: [],
  bonds: [],
  av: { value: 0, paid: 0, risk: 0, age: 0, t: 0 },
  jobs: 2,
  louvreT: 600,
  vanT: 0,
  fenceT: 0,
  patronWon: 0,
  patronLeft: 0,
  rate: 0.041,
  day: 13,
  clock: 18.5,
  story: { done: {}, cd: {}, flags: { gege: 'sauve' }, at: {} },
  inv: { croissant: 2 },
  tuto: true,
  frigo: { yaourt: 100 },
  vest: false,
};

describe('sanitizeSave', () => {
  it('garde le dossier fiscal sans valeur absurde ni troisième façon de déclarer', () => {
    const s = sanitizeSave(
      { ...valid, fisc: { declared: 0.01, debt: -5, offshore: 1e20, income: 'mille' } },
      known,
    );
    expect(s.fisc).toMatchObject({ declared: 1, debt: 0, offshore: 1e12, income: 0 });
    expect(sanitizeSave({ ...valid, fisc: { declared: 0.3 } }, known).fisc.declared).toBe(0.3);
  });

  it('borne le taux directeur et le calendrier', () => {
    const s = sanitizeSave({ ...valid, rate: 5, day: -3, clock: 'midi' }, known);
    expect([s.rate, s.day, s.clock]).toEqual([0.09, 0, 9]);
  });

  it('borne crédits, obligations et assurance vie', () => {
    const s = sanitizeSave(
      {
        ...valid,
        loans: [
          { amount: 1e4, rate: 0.05, r: 0.02, n: 4, left: 3, due: 7000, pay: 2600, late: 'oui' },
          { left: 0, due: 50 },
          'x',
        ],
        bonds: [{ qty: 3, rate: 0.04, age: 99, paid: 2 }, { qty: -1 }],
        av: { value: -5, paid: 100, risk: 7 },
        fisc: { gains: -250 },
      },
      known,
    );
    expect(s.loans).toEqual([
      { amount: 1e4, rate: 0.05, r: 0.02, n: 4, left: 3, due: 7000, pay: 2600, late: false },
    ]);
    expect(s.bonds).toEqual([{ qty: 3, rate: 0.04, age: 30, paid: 2 }]);
    expect(s.av).toEqual({ value: 0, paid: 100, risk: 2, age: 0, t: 0 });
    expect(s.fisc.gains).toBe(-250);
  });

  it('garde la banque et la Bourse, sans entreprise inconnue ni valeur absurde', () => {
    const s = sanitizeSave(
      {
        ...valid,
        bank: 1500.5,
        livret: -3,
        shares: { baguette: 12, coin: 'beaucoup', inconnue: 99 },
        market: { baguette: 41.2, coin: -5, inconnue: 3 },
      },
      known,
    );
    expect(s.bank).toBe(1500.5);
    expect(s.livret).toBe(0);
    expect(s.shares).toEqual({ baguette: 12 });
    expect(s.market).toEqual({ baguette: 41.2, coin: 0.01 });
    expect(sanitizeSave(valid, known).shares).toEqual({});
  });

  it("une sauvegarde d'avant le périph est marquée carte 1 (sa position sera recalée)", () => {
    const { map, ...old } = valid;
    expect(map).toBe(2);
    expect(sanitizeSave(old, known).map).toBe(1);
  });

  it('garde une sauvegarde valide telle quelle', () => {
    expect(sanitizeSave(valid, known)).toEqual(valid);
  });

  it('ignore les biens et tenues inconnus', () => {
    const s = sanitizeSave({ ...valid, homes: ['studio', 'tourEiffel', 'studio', 3], look: 'slip' }, known);
    expect(s.homes).toEqual(['studio']);
    expect(s.look).toBe('mariniere');
  });

  it("garage : seulement des voitures possédées, une fois, dans la limite des places d'un bien possédé", () => {
    const s = sanitizeSave(
      {
        ...valid,
        cars: ['chiron', 'clio'],
        homes: ['studio', 'bonne'],
        garage: { studio: ['chiron', 'clio', 'chiron'], bonne: ['clio'], foch: ['clio'], __proto__: ['x'] },
      },
      known,
    );
    expect(s.garage).toEqual({ studio: ['chiron'] });
    expect(sanitizeSave({ ...valid, garage: 'tout' }, known).garage).toEqual({});
  });

  it("état des voitures, tenues et coffre : des valeurs bornées, rien d'injecté", () => {
    const s = sanitizeSave(
      {
        ...valid,
        carSt: { chiron: { hp: 900, color: 'red;background:url(x)', tuned: 'oui' }, lambo: { hp: 50 } },
        looks: ['costard', 'slip', 3],
        safe: -40,
      },
      known,
    );
    expect(s.carSt).toEqual({ chiron: { hp: 100, tuned: false } });
    expect(s.looks).toEqual(['costard', 'mariniere']);
    expect(s.safe).toBe(0);
    expect(sanitizeSave({ ...valid, safe: 1e15 }, known).safe).toBe(1e9);
  });

  it('la table secrète ne se débloque que par un vrai booléen', () => {
    expect(sanitizeSave({ ...valid, patron: 'true' }, known).patron).toBe(false);
    expect(sanitizeSave({ ...valid, patron: 1 }, known).patron).toBe(false);
  });

  it('ne garde que les munitions des armes connues', () => {
    const s = sanitizeSave({ ...valid, ammo: { pistol: 5, lrac: 3, shotgun: -2 } }, known);
    expect(s.ammo).toEqual({ pistol: 5, shotgun: 0 });
  });

  it('ne garde que les voitures achetables, sans doublon', () => {
    expect(
      sanitizeSave({ ...valid, cars: ['chiron', 'chiron', 'police', 42, '__proto__'] }, known).cars,
    ).toEqual(['chiron']);
    expect(sanitizeSave({ ...valid, cars: 'chiron' }, known).cars).toEqual([]);
    expect(sanitizeSave({ ...valid, cars: undefined }, known).cars).toEqual([]);
  });

  it('rejette ce qui n’est pas une sauvegarde', () => {
    for (const raw of [null, 42, 'x', [], {}, { v: 2 }]) expect(sanitizeSave(raw, known)).toBeNull();
  });

  it('borne les nombres et remplace les valeurs invalides', () => {
    const s = sanitizeSave(
      {
        ...valid,
        hp: 1e9,
        armor: -5,
        money: 'beaucoup',
        x: 'nord',
        ammo: { pistol: 1e12, shotgun: NaN },
      },
      known,
    );
    expect(s).toMatchObject({
      hp: 100,
      armor: 0,
      money: 0,
      x: null,
      ammo: { pistol: 9999, shotgun: 0 },
    });
  });

  it('relit une sauvegarde d’avant la fin des objectifs et des points de permis', () => {
    const s = sanitizeSave({ ...valid, permis: 3, objectives: ['vol'], voidT: 40 }, known);
    expect(s.money).toBe(valid.money);
    expect(s).not.toHaveProperty('permis');
    expect(s).not.toHaveProperty('objectives');
  });

  it('ignore les armes inconnues', () => {
    const s = sanitizeSave(
      {
        ...valid,
        owned: { fists: false, bazooka: true, pistol: 'oui', shotgun: true },
      },
      known,
    );
    expect(s.owned).toEqual({ fists: true, pistol: false, shotgun: true });
    expect(s.weapon).toBe('fists'); // le pistolet n'est plus possédé
  });

  it('refuse une arme équipée inconnue', () => {
    expect(sanitizeSave({ ...valid, weapon: 'constructor' }, known).weapon).toBe('fists');
  });

  it('ne se laisse pas polluer par __proto__', () => {
    const raw = JSON.parse('{"v":1,"owned":{"__proto__":{"polluted":true}},"__proto__":{"polluted":true}}');
    const s = sanitizeSave(raw, known);
    expect(s.polluted).toBeUndefined();
    expect(s.owned.polluted).toBeUndefined();
    expect({}.polluted).toBeUndefined();
  });
});

describe('sanitizeSettings', () => {
  it('donne les valeurs par défaut pour une entrée absente ou invalide', () => {
    for (const raw of [null, 'x', [], 42])
      expect(sanitizeSettings(raw)).toMatchObject({ volume: 0.5, layout: 'auto' });
  });

  it('garde les réglages valides et rejette les autres', () => {
    const s = sanitizeSettings({
      volume: 0.8,
      radioVolume: 7,
      layout: 'dvorak',
      shake: 'non',
      invertY: true,
      footView: 'far',
      carView: 'cockpit',
      extra: 1,
    });
    expect(s).toMatchObject({
      volume: 0.8,
      radioVolume: 1,
      layout: 'auto',
      shake: true,
      invertY: true,
      footView: 'far',
      carView: 'chase', // vue inconnue -> valeur par défaut
    });
    expect(s.extra).toBeUndefined();
  });

  it('ne se laisse pas polluer par __proto__', () => {
    const s = sanitizeSettings(JSON.parse('{"__proto__":{"volume":0.1,"polluted":true}}'));
    expect(s.polluted).toBeUndefined();
    expect(Object.getPrototypeOf(s)).toBe(Object.prototype);
    expect(s.volume).toBe(0.5);
  });
});
