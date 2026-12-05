import { describe, expect, it } from 'vitest';
import { LINES, metroRoute } from '../src/world/metro.js';
import { STATIONS } from '../src/world/props.js';

describe('métro', () => {
  const names = STATIONS.map((s) => s.station);

  it('chaque arrêt est une vraie bouche de métro, et chaque bouche est desservie', () => {
    const served = new Set(LINES.flatMap((l) => l.stops));
    for (const s of served) expect(names).toContain(s);
    for (const n of names) expect(served).toContain(n);
  });

  it('toutes les stations sont reliées entre elles', () => {
    for (const n of names) expect(metroRoute(names[0], n)).not.toBeNull();
  });

  it('donne les correspondances', () => {
    expect(metroRoute('Opéra', 'Opéra')).toEqual({ stops: 0, legs: [] });
    expect(metroRoute('Opéra', 'Bir-Hakeim')).toEqual({
      stops: 4,
      legs: [
        { line: '1', to: 'République' },
        { line: '4', to: 'Bir-Hakeim' },
      ],
    });
  });
});
