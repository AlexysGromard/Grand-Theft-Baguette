import { describe, expect, it } from 'vitest';
import { Track } from '../src/net/interp.js';
import { CHAT_MAX, playerName, readChat, sanitizeState, uniqueName } from '../src/net/protocol.js';
import { sanitizeName } from '../src/game/saveFormat.js';
import { WORLD } from '../src/world/layout.js';
import { originAllowed, parseOrigins } from '../server/origin.js';

const st = (t, x, y, extra = {}) => ({ t, x, y, a: 0, car: '', ...extra });

describe('pseudo', () => {
  it('garde un texte court et imprimable', () => {
    expect(sanitizeName('  Jean\u0000  <b>Mi  ')).toBe('Jean bMi');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(16);
    expect(sanitizeName('Zoé 🥖')).toBe('Zoé 🥖');
  });
  it('coupe par caractère sans casser un emoji', () => {
    const s = sanitizeName('a'.repeat(15) + '🥖🥖');
    expect(Array.from(s)).toHaveLength(16);
    expect(s.endsWith('🥖')).toBe(true);
  });
  it('rend un pseudo déjà pris unique, sans tenir compte de la casse', () => {
    expect(uniqueName('Zoé', ['Bob'])).toBe('Zoé');
    expect(uniqueName('zoé', ['Zoé'])).toBe('zoé 2');
    expect(uniqueName('Zoé', ['Zoé', 'Zoé 2'])).toBe('Zoé 3');
    expect(Array.from(uniqueName('x'.repeat(16), ['x'.repeat(16)])).length).toBeLessThanOrEqual(16);
  });
  it('refuse ce qui n est pas du texte', () => {
    expect(sanitizeName(42)).toBe('');
    expect(sanitizeName(null)).toBe('');
    expect(playerName('   ')).toBe('Anonyme');
  });
});

describe('état reçu d un joueur', () => {
  it('rejette un message incomplet ou mal formé', () => {
    expect(sanitizeState(null)).toBeNull();
    expect(sanitizeState([])).toBeNull();
    expect(sanitizeState({ t: 1, x: 'a', y: 0, a: 0 })).toBeNull();
    expect(sanitizeState({ t: 1, x: NaN, y: 0, a: 0 })).toBeNull();
  });
  it('garde la position dans la carte et un angle normalisé', () => {
    const s = sanitizeState({ t: 1, x: -50, y: 1e9, a: 7 });
    expect(s.x).toBe(0);
    expect(s.y).toBe(WORLD);
    expect(s.a).toBeCloseTo(7 - 2 * Math.PI);
  });
  it('ne laisse passer que des noms de véhicule, couleurs et armes bien formés', () => {
    const ok = sanitizeState({ t: 1, x: 0, y: 0, a: 0, car: 'clio', color: '#AABBCC', weapon: 'pistol' });
    expect([ok.car, ok.color, ok.weapon]).toEqual(['clio', '#AABBCC', 'pistol']);
    const bad = sanitizeState({ t: 1, x: 0, y: 0, a: 0, car: '<script>', color: 'red;', weapon: 'bazooka!' });
    expect([bad.car, bad.color, bad.weapon]).toEqual(['', '', 'fists']);
    expect(sanitizeState({ t: 1, x: 0, y: 0, a: 0, moving: 'yes' }).moving).toBe(false);
  });
  it('borne le compteur de portes', () => {
    const door = (d) => sanitizeState({ t: 1, x: 0, y: 0, a: 0, door: d }).door;
    expect([door(3), door(70000), door(-1), door('3'), door(1.5), door(undefined)]).toEqual([
      3, 4464, 65535, 0, 0, 0,
    ]);
  });
});

describe('interpolation des autres joueurs', () => {
  it('affiche un joueur entre deux états, en effaçant la gigue de réception', () => {
    const tr = new Track();
    // émis toutes les 66 ms, reçus avec 50 à 90 ms de latence
    tr.push(st(1000, 0, 0), 1050);
    tr.push(st(1066, 66, 0), 1156);
    tr.push(st(1132, 132, 0), 1185);
    // décalage retenu : le plus petit écart vu (50 ms), donc à 1250 avec 100 ms de retard on montre t = 1100
    expect(tr.sample(1250, 100).x).toBeCloseTo(100, 0);
  });
  it('reste fluide quand l horloge de l autre joueur dérive pendant une longue partie', () => {
    const tr = new Track();
    // son horloge retarde de 100 ppm sur la nôtre : après 2 h, ses états paraissent arriver 720 ms plus tard
    let x = 0;
    for (let now = 0; now < 7_200_000; now += 66) {
      const t = now * (1 - 1e-4);
      tr.push(st(t, x, 0), now + 50);
      x += 2;
    }
    const a = tr.sample(7_200_000, 100).x,
      b = tr.sample(7_200_033, 100).x;
    // entre deux états : la position avance d'une image à l'autre au lieu de rester sur le dernier état reçu
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(x);
  });
  it('un joueur annoncé avant son premier état (sans heure ni position) reste visible ensuite', () => {
    const tr = new Track();
    tr.push({ a: 0, car: '' }, 900); // ce qu'envoie la salle à l'arrivée d'un joueur
    tr.push(st(1000, 0, 0), 1050);
    tr.push(st(1066, 66, 0), 1116);
    expect(tr.sample(1250, 100).x).toBeCloseTo(66);
  });
  it('tient la dernière position connue si les paquets n arrivent plus', () => {
    const tr = new Track();
    tr.push(st(0, 0, 0), 0);
    tr.push(st(66, 50, 0), 66);
    expect(tr.sample(5000, 100).x).toBe(50);
  });
  it('ignore les paquets en retard ou en double', () => {
    const tr = new Track();
    tr.push(st(100, 10, 0), 100);
    tr.push(st(50, 999, 0), 120);
    tr.push(st(100, 999, 0), 130);
    expect(tr.buf).toHaveLength(1);
  });
  it('ne fait pas glisser un joueur téléporté ou qui monte en voiture', () => {
    const tr = new Track();
    tr.push(st(0, 0, 0), 0);
    tr.push(st(100, 5000, 0), 100);
    expect(tr.sample(150, 100).x).toBe(5000);
    const car = new Track();
    car.push(st(0, 0, 0), 0);
    car.push(st(100, 40, 0, { car: 'clio' }), 100);
    expect(car.sample(150, 100).car).toBe('clio');
  });
  it('tourne par le chemin le plus court', () => {
    const tr = new Track();
    tr.push({ ...st(0, 0, 0), a: Math.PI - 0.1 }, 0);
    tr.push({ ...st(100, 0, 0), a: -Math.PI + 0.1 }, 100);
    const a = tr.sample(150, 100).a;
    expect(Math.abs(Math.cos(a) + 1)).toBeLessThan(1e-9); // au milieu : exactement vers l'arrière
  });
});

describe('origines autorisées sur le serveur', () => {
  it('lit une liste séparée par des virgules, sans / final', () => {
    expect([...parseOrigins(' https://a.fr/, https://b.fr ')]).toEqual(['https://a.fr', 'https://b.fr']);
    expect(parseOrigins('')).toBeNull();
    expect(parseOrigins(undefined)).toBeNull();
  });
  it('refuse les autres sites, accepte le jeu et les programmes sans origine', () => {
    const ok = parseOrigins('https://gtb.fr');
    expect(originAllowed('https://gtb.fr', ok)).toBe(true);
    expect(originAllowed('https://pirate.example', ok)).toBe(false);
    expect(originAllowed('https://gtb.fr.pirate.example', ok)).toBe(false);
    expect(originAllowed(undefined, ok)).toBe(true);
    expect(originAllowed('https://pirate.example', null)).toBe(true); // développement
  });
});

describe('messages entre joueurs (#125)', () => {
  it('nettoie le texte et refuse le vide ou le trop long', () => {
    expect(readChat('  salut   toi ')).toBe('salut toi');
    expect(readChat('a\nb‮c\u0007')).toBe('a b c');
    expect(readChat('   ')).toBe(null);
    expect(readChat(42)).toBe(null);
    expect(readChat({ text: 'x' })).toBe(null);
    expect(readChat('é'.repeat(CHAT_MAX))).toBe('é'.repeat(CHAT_MAX));
    expect(readChat('x'.repeat(CHAT_MAX + 1))).toBe(null);
    expect(readChat('🥖'.repeat(CHAT_MAX))).toBe('🥖'.repeat(CHAT_MAX)); // un emoji compte pour un
  });
});
