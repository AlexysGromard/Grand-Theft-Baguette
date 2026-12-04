import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CALLS,
  CARS,
  GPS_ARRIVED,
  PANAME_ROTATION,
  allLines,
  callSegment,
  clipId,
  gpsLine,
  musetteLine,
  panameSegment,
  wantedFlash,
} from '../src/audio/radioScript.js';
import { ZN } from '../src/world/layout.js';

const VOICE_DIR = new URL('../public/voice/', import.meta.url);
const ZONES = [...new Set(ZN.flat())];
const ids = new Set(allLines(ZONES).map(clipId));
const known = (lines) => lines.every((l) => ids.has(clipId(l)));

describe('textes de la radio', () => {
  it('toute réplique jouable fait partie de la liste à générer', () => {
    for (let k = 0; k < 40; k++)
      for (const kind of PANAME_ROTATION)
        expect(known(panameSegment(kind, { hour: k % 24, zone: ZONES[k % ZONES.length] }))).toBe(true);
    for (let i = 0; i < CALLS.length; i++) expect(known(callSegment(i))).toBe(true);
    for (const zone of ZONES)
      for (const car of [null, ...Object.keys(CARS)])
        expect(known(wantedFlash(car, zone, 1 + (zone.length % 5)))).toBe(true);
    expect(known(musetteLine())).toBe(true);
    for (let m = 0; m <= 200; m += 3) expect(known([gpsLine(m, 'droite'), gpsLine(m, 'gauche')])).toBe(true);
    expect(known([GPS_ARRIVED])).toBe(true);
  });

  it('chaque véhicule du jeu a sa forme parlée pour le flash spécial', () => {
    const src = readFileSync(new URL('../src/entities/vehicles.js', import.meta.url), 'utf8');
    const names = [...src.matchAll(/^ {4}name: '([^']+)'/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    for (const n of names) expect(CARS, n).toHaveProperty([n]);
  });
});

describe('fichiers audio (npm run voices)', () => {
  const files = readdirSync(VOICE_DIR).filter((f) => f.endsWith('.mp3'));

  it('chaque réplique a son fichier, et aucun fichier ne traîne', () => {
    const missing = [...ids].filter((id) => !existsSync(new URL(id + '.mp3', VOICE_DIR)));
    expect(missing).toEqual([]);
    expect(files.length).toBe(ids.size);
  });

  it('les voix pèsent moins de 5 Mo', () => {
    const total = files.reduce((s, f) => s + statSync(new URL(f, VOICE_DIR)).size, 0);
    expect(total).toBeLessThan(5 * 1024 * 1024);
  });
});
