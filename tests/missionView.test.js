import { describe, expect, it } from 'vitest';
import { pad } from '../src/core/pad.js';
import {
  BANNER_FRAMES,
  STALL_FRAMES,
  choicePad,
  dialogueBottom,
  edgePoint,
  keyParts,
  lineFrames,
  makeStepWatch,
  makeTalk,
  makeToastGate,
  words,
} from '../src/ui/missionView.js';

const line = (n, text = 'Salut') => ({ n, name: 'Rocco', emoji: '🧥', color: '#8a7560', text });

it('ne laisse pas un guillemet ni un point d’interrogation seul à la ligne', () => {
  expect(words('« Tu viens ? » dit-il')).toEqual(['«\u00a0Tu', 'viens\u00a0?\u00a0»', 'dit-il']);
});

describe('répliques', () => {
  it('passe les répliques une à une, assez longtemps pour les lire', () => {
    const talk = makeTalk();
    talk.feed([line(1, 'a'.repeat(100)), line(2)]);
    expect(talk.current(0).n).toBe(1);
    expect(talk.current(lineFrames('a'.repeat(100)) - 1).n).toBe(1);
    expect(talk.current(lineFrames('a'.repeat(100))).n).toBe(2);
    expect(lineFrames('a'.repeat(1000))).toBe(10 * 60);
  });

  it('ne répète pas une réplique, mais suit une numérotation qui repart de zéro', () => {
    const talk = makeTalk();
    talk.feed([line(4), line(5)]);
    talk.feed([line(4), line(5)]);
    expect(talk.log.map((l) => l.n)).toEqual([4, 5]);
    talk.feed([line(1)]);
    expect(talk.log.map((l) => l.n)).toEqual([4, 5, 1]);
  });
});

describe('bandeau « Nouvelle étape »', () => {
  const mission = (seq) => ({ story: 'rocco', id: 'r1', seq, target: { x: 0, y: 0 }, markers: [] });

  it('s affiche à chaque étape, puis revient après 20 s sans avancer', () => {
    const watch = makeStepWatch();
    expect(watch(mission(1), 1000, 0).fresh).toBe(true);
    expect(watch(mission(1), 1000, BANNER_FRAMES)).toBe(null);
    expect(watch(mission(1), 1000, STALL_FRAMES)).toMatchObject({ fresh: true, again: true });
    expect(watch(mission(2), 1000, STALL_FRAMES + 1)).toMatchObject({ fresh: true, again: false });
  });

  it('ne revient pas tant qu on se rapproche, et attend que le centre de l écran soit libre', () => {
    const watch = makeStepWatch();
    expect(watch(mission(1), 3000, 0, true)).toBe(null);
    expect(watch(mission(1), 3000, 10).fresh).toBe(true);
    for (let t = 600, d = 2800; t <= 3 * STALL_FRAMES; t += 600, d -= 100)
      expect(watch(mission(1), d, t)).toBe(null);
  });
});

it('retient les messages ordinaires pendant une réplique, puis les montre', () => {
  const gate = makeToastGate(),
    toasts = [{ s: 'argent', t: 260 }];
  expect(gate(toasts, true, 1)).toEqual([]);
  // le message d'origine a expiré pendant la réplique
  expect(gate([], false, 1).map((t) => t.s)).toEqual(['argent']);
});

it('découpe une consigne en texte et en touches, avec les boutons à la manette', () => {
  expect(keyParts('Devant la porte, appuie sur E')).toEqual(['Devant la porte, appuie sur ', { key: 'E' }]);
  expect(keyParts("Enfin, l'Elysée")).toEqual(["Enfin, l'Elysée"]);
  pad.on = true;
  try {
    expect(keyParts('E - Couper le froid')).toEqual([{ key: 'B' }, ' - Couper le froid']);
    expect(choicePad(2)).toEqual(['left', 'right']);
  } finally {
    pad.on = false;
  }
});

it('en appel, laisse la croix du haut au téléphone', () => {
  expect(choicePad(3)).toEqual(['left', 'up', 'right']);
  expect(choicePad(3, true)).toEqual(['left', 'down', 'right']);
});

it('remonte les répliques au-dessus de la minimap et du compte-tours quand la place manque', () => {
  const map = { w: 224, h: 228 },
    dial = { w: 156, h: 200 };
  expect(dialogueBottom(1440, 900, 400, 640, map, dial)).toBe(900 - 36);
  expect(dialogueBottom(900, 700, 130, 640, map, dial)).toBe(700 - 228);
  expect(dialogueBottom(1440, 900, 300, 1100, null, dial)).toBe(900 - 200);
});

it('range au bord de l écran un repère hors champ, du bon côté', () => {
  const margin = { l: 50, r: 50, t: 50, b: 50 };
  expect(edgePoint({ x: 500, y: 300 }, 1000, 600, margin)).toEqual({ x: 500, y: 300, off: false });
  expect(edgePoint({ x: 3000, y: 300 }, 1000, 600, margin)).toMatchObject({ x: 950, y: 300, off: true });
  // derrière la caméra, la projection est inversée : un point projeté à droite est à gauche
  expect(edgePoint({ x: 900, y: 300, behind: true }, 1000, 600, margin).x).toBeLessThan(500);
});
