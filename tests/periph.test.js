import { describe, expect, it } from 'vitest';
import { blocks, insideSolid } from '../src/world/city.js';
import { findRoute } from '../src/world/gps.js';
import { CELL, LANE, NB, RC, RING, SEG } from '../src/world/layout.js';
import {
  AXIS,
  LANES,
  LOOP,
  PERIPH_HI,
  PERIPH_LO,
  PORTES,
  WALL0,
  isRing,
  periphEdgeOpen,
  porteAt,
  ringPoint,
} from '../src/world/periph.js';
import { RADARS } from '../src/world/places.js';

describe('le périphérique', () => {
  it('entoure Paris : toutes les cases de l’anneau sont le périph (ou la Seine qu’il enjambe)', () => {
    for (const b of blocks.flat())
      if (isRing(b.bx, b.by)) expect(['periph', 'seine'], `${b.bx},${b.by}`).toContain(b.type);
      else expect(b.type).not.toBe('periph');
  });

  it('ses six voies font le tour sans rencontrer d’obstacle', () => {
    for (const off of [...LANES, ...LANES.map((l) => -l)])
      for (let s = 0; s < LOOP; s += 25) {
        const p = ringPoint(s, off);
        expect(insideSolid(p.x, p.y), `voie ${off}, s=${s}`).toBe(false);
      }
  });

  it('la trajectoire est continue, y compris dans les virages', () => {
    for (let s = 0; s < LOOP; s += 10) {
      const a = ringPoint(s),
        b = ringPoint(s + 10);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(10, 0);
    }
    expect(ringPoint(LOOP).x).toBeCloseTo(ringPoint(0).x);
  });

  it('on ne le traverse qu’aux portes', () => {
    const portes = new Set(PORTES.map((p) => `${p.side}${p.k}`));
    for (let k = RING; k <= PERIPH_HI; k++) {
      expect(periphEdgeOpen(k, PERIPH_LO, k, PERIPH_LO + 1)).toBe(portes.has(`N${k}`));
      expect(periphEdgeOpen(k, PERIPH_HI, k, PERIPH_HI + 1)).toBe(portes.has(`S${k}`));
      expect(periphEdgeOpen(PERIPH_LO, k, PERIPH_LO + 1, k)).toBe(portes.has(`W${k}`));
      expect(periphEdgeOpen(PERIPH_HI, k, PERIPH_HI + 1, k)).toBe(portes.has(`E${k}`));
    }
    // les rues de part et d'autre de l'anneau restent ouvertes
    expect(periphEdgeOpen(1, 1, 1, 2)).toBe(true);
    expect(periphEdgeOpen(3, 1, 4, 1)).toBe(true);
  });

  it('aux portes, l’avenue passe de Paris à la banlieue', () => {
    for (const p of PORTES) {
      const vertical = p.side === 'N' || p.side === 'S',
        inner = p.side === 'N' || p.side === 'W' ? RING : NB - RING,
        outer = p.side === 'N' || p.side === 'W' ? RING - 1 : NB - RING + 1;
      for (let t = 0; t <= 1; t += 0.02) {
        const along = RC(outer) + (RC(inner) - RC(outer)) * t;
        for (const side of [-LANE, LANE]) {
          const [x, y] = vertical ? [RC(p.k) + side, along] : [along, RC(p.k) + side];
          expect(insideSolid(x, y), `${p.name} t=${t}`).toBe(false);
        }
      }
      const [cx, cy] = vertical
        ? [RC(p.k), p.side === 'N' ? AXIS.y0 : AXIS.y1]
        : [p.side === 'W' ? AXIS.x0 : AXIS.x1, RC(p.k)];
      expect(porteAt(cx, cy)?.name).toBe(p.name);
    }
  });

  it('ailleurs, une glissière ferme la rue', () => {
    const k = RING + 1; // pas de porte ici
    expect(PORTES.some((p) => p.side === 'N' && p.k === k)).toBe(false);
    expect(insideSolid(k * SEG + CELL / 2, AXIS.y0 - WALL0 - 4)).toBe(true);
  });

  it('le GPS sort de Paris par une porte', () => {
    const r = findRoute(RC(RING + 3), RC(RING + 3), RC(RING + 3), RC(0));
    const crossing = r.road.find((q, i) => i > 0 && r.road[i - 1].y > AXIS.y0 && q.y < AXIS.y0);
    expect(crossing).toBeTruthy();
    expect(PORTES.filter((p) => p.side === 'N').map((p) => RC(p.k))).toContain(crossing.x);
  });

  it('ses radars flashent à 90 km/h, sur la chaussée', () => {
    const rs = RADARS.filter((r) => r.lim === 90);
    expect(rs).toHaveLength(4);
    for (const r of rs) expect(insideSolid(r.x, r.y)).toBe(false);
  });
});
