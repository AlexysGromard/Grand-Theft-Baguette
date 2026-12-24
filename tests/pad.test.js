import { afterEach, describe, expect, it } from 'vitest';
import {
  fillButtons,
  keyName,
  kindOf,
  lookCurve,
  makeRepeat,
  makeTracker,
  pad,
  padText,
  readPad,
  rumbleFor,
  stick,
  stickDir,
} from '../src/core/pad.js';
import { sanitizeSettings } from '../src/core/settings.js';
import { nearest, neighbor, nudge } from '../src/ui/padFocus.js';

/** Manette « standard » : boutons enfoncés par numéro, valeurs des gâchettes, axes. */
function raw({ down = [], lt = 0, rt = 0, axes = [0, 0, 0, 0] } = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: down.includes(i),
    value: down.includes(i) ? 1 : 0,
  }));
  buttons[6] = { pressed: lt > 0.1, value: lt };
  buttons[7] = { pressed: rt > 0.1, value: rt };
  return { buttons, axes };
}

afterEach(() => Object.assign(pad, { on: false, kind: 'xbox' }));

describe('sticks', () => {
  it('au repos, un stick usé ne bouge rien', () => {
    expect(stick(0.09, -0.08, 0.15)).toEqual({ x: 0, y: 0 });
    expect(readPad(raw({ axes: [0.1, 0.05, -0.12, 0.08] }), 0.15)).toMatchObject({
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
      steer: 0,
    });
  });

  it('part de zéro au bord de la zone morte et atteint 1 au bout', () => {
    expect(stick(0.16, 0, 0.15).x).toBeLessThan(0.02);
    expect(stick(1, 0, 0.15).x).toBeCloseTo(1);
    const diag = stick(1, 1, 0.15);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1); // pas plus vite en diagonale
  });

  it('garde la direction, même près des axes', () => {
    const s = stick(0.8, 0.1, 0.15);
    expect(Math.atan2(s.y, s.x)).toBeCloseTo(Math.atan2(0.1, 0.8));
  });

  it('la caméra est plus douce près du centre', () => {
    expect(lookCurve({ x: 0.5, y: 0 }).x).toBe(0.25);
    expect(lookCurve({ x: -1, y: 0 }).x).toBe(-1);
  });

  it('sert de croix dans les menus', () => {
    expect(stickDir({ x: 0.2, y: -0.9 })).toBe('up');
    expect(stickDir({ x: 0.7, y: 0.1 })).toBe('right');
    expect(stickDir({ x: 0.3, y: 0.3 })).toBe(null);
  });
});

describe('lecture de la manette', () => {
  it('ne croit aucune valeur du navigateur', () => {
    const s = readPad(
      { buttons: [{ pressed: true }, null, { value: NaN }], axes: [NaN, 40, undefined, -Infinity] },
      0.15,
    );
    expect(s.held).toEqual(['a']);
    expect([s.lt, s.rt, s.steer]).toEqual([0, 0, 0]);
    for (const v of [s.left.x, s.left.y, s.right.x, s.right.y]) {
      expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
    expect(readPad({}, 0.15).held).toEqual([]);
  });

  it('une gâchette est progressive, et ne tremble pas à mi-course', () => {
    expect(readPad(raw({ rt: 0.03 }), 0.15).rt).toBe(0);
    expect(readPad(raw({ rt: 0.5 }), 0.15).rt).toBeCloseTo(0.468, 2);
    expect(readPad(raw({ rt: 0.3 }), 0.15).held).not.toContain('rt');
    expect(readPad(raw({ rt: 0.3 }), 0.15, new Set(['rt'])).held).toContain('rt');
  });

  it('reconnaît la famille de la manette', () => {
    expect(kindOf('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
    expect(kindOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
    expect(kindOf('054c-0ce6-DualSense Wireless Controller')).toBe('playstation');
    expect(kindOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(kindOf(undefined)).toBe('xbox');
  });
});

describe('suivi des boutons', () => {
  it("distingue l'appui, le maintien et le relâchement", () => {
    const t = makeTracker();
    t.update(['a'], 0);
    expect([t.hit('a'), t.hold('a'), t.up('a')]).toEqual([true, true, false]);
    t.update(['a'], 400);
    expect([t.hit('a'), t.hold('a'), t.heldFor('a', 400)]).toEqual([false, true, 400]);
    t.update([], 416);
    expect([t.hold('a'), t.up('a')]).toEqual([false, true]);
  });

  it("un bouton qui a fermé un menu ne sert plus à rien jusqu'à ce qu'on le relâche", () => {
    const t = makeTracker();
    t.update(['a', 'rt'], 0);
    t.drop(['rt']);
    expect([t.hold('a'), t.hold('rt')]).toEqual([false, true]);
    t.update(['a', 'rt'], 16);
    expect(t.hold('a')).toBe(false);
    t.update(['rt'], 32);
    expect(t.up('a')).toBe(false); // son relâchement non plus
    t.update(['a'], 48);
    expect(t.hit('a')).toBe(true);
  });

  it('une direction maintenue se répète après un temps', () => {
    const r = makeRepeat(),
      got = [];
    for (let now = 0; now <= 600; now += 20) if (r.step('down', now)) got.push(now);
    expect(got).toEqual([0, 380, 500]);
    r.hush('up', 1000);
    expect(r.step('up', 1010)).toBe(null);
    expect(r.step(null, 1020)).toBe(null);
    expect(r.step('up', 1030)).toBe('up');
  });
});

describe('noms des boutons', () => {
  const texts = [
    ["Vole une caisse (F près d'une voiture)", "Vole une caisse (Y près d'une voiture)"],
    ['E - Entrer : Boulangerie', 'B - Entrer : Boulangerie'],
    ['F — Voler : Clio', 'Y — Voler : Clio'],
    ['Espace — Sauter sur le quai', 'X — Sauter sur le quai'],
    ['🔥 Burn ! Lâche Espace pour un départ canon', '🔥 Burn ! Lâche RB pour un départ canon'],
    ['Lit, frigo : tout marche à la touche E.', 'Lit, frigo : tout marche à la touche B.'],
    ['Il passe sur les quais. (B : acheter)', 'Il passe sur les quais. (Croix ▼ : acheter)'],
    ['Pointer (T)', 'Pointer (L3)'],
    ['Pistolet équipé (touche 2).', 'Pistolet équipé.'],
    ['🚗 Renault Espace - « La navette »', '🚗 Renault Espace - « La navette »'],
  ];

  it('au clavier, les textes ne changent pas', () => {
    for (const [s] of texts) expect(padText(s)).toBe(s);
    expect(keyName('Espace', 'a')).toBe('Espace');
  });

  it('à la manette, les touches citées deviennent des boutons', () => {
    pad.on = true;
    for (const [s, want] of texts) expect(padText(s)).toBe(want);
  });

  it("suit la famille de la manette, et laisse le reste d'un modèle intact", () => {
    Object.assign(pad, { on: true, kind: 'playstation' });
    expect(fillButtons('{a} : acheter · {lb} {rb} · {autre}')).toBe('✕ : acheter · L1 R1 · {autre}');
    pad.kind = 'nintendo';
    expect(keyName('E', 'b')).toBe('A'); // le bouton de droite s'appelle A chez Nintendo
  });
});

describe('vibrations', () => {
  const calm = { shake: 0, hurtT: 0, cd: 0, gun: true };
  it('seulement quand quelque chose arrive', () => {
    expect(rumbleFor(calm, calm)).toBe(null);
    expect(rumbleFor({ ...calm, shake: 8, cd: 10 }, { ...calm, shake: 7.5, cd: 9 })).toBe(null);
  });
  it('plus fortes pour une explosion que pour un tir, et toujours entre 0 et 1', () => {
    const shot = rumbleFor(calm, { ...calm, cd: 20 }),
      boom = rumbleFor(calm, { ...calm, shake: 40, hurtT: 20 });
    expect(boom.strong).toBeGreaterThan(shot.strong);
    for (const r of [shot, boom]) for (const v of [r.strong, r.weak]) expect(v > 0 && v <= 1).toBe(true);
  });
});

describe('navigation dans les menus', () => {
  // deux rangées de trois boutons, puis un bouton large
  const grid = [0, 1, 2, 3, 4, 5].map((i) => ({
    x: (i % 3) * 110,
    y: Math.floor(i / 3) * 60,
    w: 100,
    h: 50,
  }));
  const rects = [...grid, { x: 0, y: 130, w: 320, h: 40 }];
  const go = (i, dir) => neighbor(rects, rects[i], dir);

  it('va au voisin dans la direction demandée', () => {
    expect([go(0, 'right'), go(1, 'down'), go(5, 'left'), go(4, 'up')]).toEqual([1, 4, 4, 1]);
    expect([go(3, 'down'), go(5, 'down')]).toEqual([6, 6]);
  });
  it('ne change pas de rangée de côté, et ne sort pas du menu', () => {
    expect([go(2, 'right'), go(0, 'left'), go(0, 'up'), go(6, 'down')]).toEqual([-1, -1, -1, -1]);
  });
  it("de côté, prend une autre rangée seulement s'il n'y a rien sur la sienne", () => {
    const [chart, low, far] = [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 150, y: 80, w: 50, h: 20 },
      { x: 400, y: 10, w: 50, h: 20 },
    ];
    expect(neighbor([chart, low], chart, 'right')).toBe(1);
    expect(neighbor([chart, low, far], chart, 'right')).toBe(2);
  });
  it("retrouve la place d'un bouton disparu", () => {
    expect(nearest(grid, { x: 112, y: 3, w: 100, h: 50 })).toBe(1);
    expect(nearest([], grid[0])).toBe(-1);
  });
  it('les montants suivent leur ordre de grandeur', () => {
    expect([nudge(10, 1), nudge(90, 1), nudge(100, 1), nudge(1000, -1), nudge(100, -1)]).toEqual([
      20, 100, 200, 900, 90,
    ]);
    expect([nudge(1, -1), nudge(NaN, 1), nudge(-5, -1), nudge(154, 1), nudge(154, -1)]).toEqual([
      1, 2, 1, 200, 100,
    ]);
  });
});

describe('montants bornés', () => {
  it('tous les numéros de la roulette sont accessibles, zéro compris', () => {
    const seen = [];
    for (let v = 0, i = 0; i < 40; i++, v = nudge(v, 1, 0, 36)) seen.push(v);
    expect(new Set(seen).size).toBe(37);
    expect([nudge(1, -1, 0, 36), nudge(0, -1, 0, 36), nudge(36, 1, 0, 36), nudge(NaN, 1, 0, 36)]).toEqual([
      0, 0, 36, 1,
    ]);
  });
});

describe('réglages de la manette', () => {
  it('sont nettoyés comme les autres', () => {
    expect(sanitizeSettings({ padSens: 12, padDead: 'x', rumble: 0, aimAssist: false })).toMatchObject({
      padSens: 1,
      padDead: 0.35,
      rumble: true,
      aimAssist: false,
    });
  });
});
