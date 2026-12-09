import { describe, expect, it } from 'vitest';
import { RADARS, RADAR_SIGN, RADAR_WARN, radarAhead } from '../src/world/places.js';
import { AXIS, LANES, MEDIAN, ROAD, dipAt, ringNearest } from '../src/world/periph.js';
import { UNITS_PER_METER } from '../src/world/layout.js';

const M = UNITS_PER_METER;

describe('radars (#122)', () => {
  it('il ne reste que deux radars, sur le périph, un par sens de l anneau', () => {
    expect(RADARS).toHaveLength(2);
    for (const r of RADARS) expect(ringNearest(r.x, r.y).d).toBeLessThan(ROAD);
    expect(RADARS.map((r) => r.y - LANES[1]).sort()).toEqual([AXIS.y0, AXIS.y1]);
  });

  const [r] = RADARS;
  const east = 0,
    west = Math.PI;

  it('l avertisseur prévient à 300 m, devant soi et dans le sens du radar', () => {
    expect(radarAhead(r.x - 250 * M, r.y, east)).toMatchObject({ r, d: 250 * M });
    expect(radarAhead(r.x - 350 * M, r.y, east)).toBeNull(); // trop loin
    expect(radarAhead(r.x - 250 * M, r.y, west)).toBeNull(); // on s'en éloigne
    expect(radarAhead(r.x + 100 * M, r.y, west)).toBeNull(); // l'autre sens ne passe pas devant
    expect(radarAhead(r.x - 250 * M, r.y - 2 * LANES[1], east)).toBeNull(); // voies d'en face
    expect(radarAhead(r.x + 20, r.y, east)).toMatchObject({ r, d: 0 }); // sous le radar
    expect(radarAhead(r.x + 100, r.y, east)).toBeNull(); // passé
  });

  it('le panneau est sur le terre-plein, avant l avertisseur et hors des tranchées', () => {
    expect(RADAR_SIGN).toBeLessThan(RADAR_WARN);
    for (const q of RADARS) {
      const sx = q.x - q.dir * RADAR_SIGN,
        sz = q.y - LANES[1];
      expect(ringNearest(sx, sz).d).toBeLessThan(MEDIAN);
      expect(dipAt(sx, sz)).toBeFalsy();
    }
  });
});
