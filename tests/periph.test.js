import { describe, expect, it, vi } from 'vitest';
import { carPhysics } from '../src/entities/carPhysics.js';
import { blockAt, blocks, collideCircle, insideSolid } from '../src/world/city.js';
import { findRoute } from '../src/world/gps.js';
import { CELL, LANE, NB, RC, RING, SEG } from '../src/world/layout.js';
import {
  AXIS,
  DIPS,
  DIP_HALF,
  LANES,
  LOOP,
  PERIPH_HI,
  PERIPH_LO,
  PERIPH_RAMPS,
  PORTES,
  RAMP_PTS,
  WALL0,
  WALL1,
  dipAt,
  isRing,
  periphEdgeOpen,
  porteAt,
  ringNearest,
  ringPoint,
  toLocal,
  toWorld,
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
        // aux portes, la chaussée passe en bas, sous l'avenue
        expect(insideSolid(p.x, p.y, false, !!dipAt(p.x, p.y)), `voie ${off}, s=${s}`).toBe(false);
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
    expect(rs).toHaveLength(2);
    for (const r of rs) expect(insideSolid(r.x, r.y)).toBe(false);
  });
});

describe('le périph et la ville (#99)', () => {
  const side = (s) => (s === 'N' || s === 'W' ? PERIPH_LO : PERIPH_HI);
  const talusAt = (x, y) => blockAt(x, y)?.talus?.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);

  it('plus aucune rue ne bute sur une glissière : elle s’arrête au boulevard, le bout est du talus', () => {
    for (const s of ['N', 'S', 'W', 'E'])
      for (let k = RING; k <= PERIPH_HI; k++) {
        if (PORTES.some((p) => p.side === s && p.k === k)) continue;
        const c = side(s),
          horiz = s === 'N' || s === 'S',
          axis = horiz ? (s === 'N' ? AXIS.y0 : AXIS.y1) : s === 'W' ? AXIS.x0 : AXIS.x1;
        if (blocks[horiz ? c : k]?.[horiz ? k : c]?.type === 'seine') continue;
        for (const off of [-250, -180, 180, 250]) {
          const [x, y] = horiz ? [RC(k), axis + off] : [axis + off, RC(k)];
          expect(talusAt(x, y), `${s}${k} ${off}`).toBe(true);
          expect(insideSolid(x, y), `${s}${k} ${off}`).toBe(false);
        }
      }
  });

  it('on roule sur l’herbe du talus, mais plus lentement que sur la chaussée', () => {
    const p = PORTES.find((q) => q.name === 'Porte de Clichy'),
      f = DIPS.find((d) => d.p === p);
    const speedAt = ([x, y]) => {
      const c = { x, y, a: 0, vx: 0, vy: 0, m: { acc: 0.12, max: 6, turn: 0.05, grip: 0.2 } };
      for (let i = 0; i < 300; i++) {
        carPhysics(c, 1, 0, false, 1);
        Object.assign(c, { x, y });
      }
      return c.fwd;
    };
    const grass = toWorld(f, -600, 250),
      road = ringPoint(ringNearest(grass[0], AXIS.y0).s, LANES[1]);
    expect(talusAt(...grass)).toBe(true);
    expect(insideSolid(...grass)).toBe(false);
    expect(speedAt(grass)).toBeLessThan(speedAt([road.x, road.y]) * 0.7);
  });

  it('aux portes, le périph passe sous l’avenue : chacun reste à son niveau', () => {
    for (const f of DIPS) {
      // une voiture qui suit sa voie descend sous le pont puis remonte, sans buter
      const walker = { x: 0, y: 0 },
        lane = LANES[1];
      let wasLowUnder = false;
      for (let a = -DIP_HALF - 80; a <= DIP_HALF + 80; a += 4) {
        const [x, y] = toWorld(f, a, lane);
        Object.assign(walker, { x, y });
        expect(collideCircle(walker, 0, 0, 10), `${f.p.name} voie, ${a}`).toBe(null);
        // l'avant et l'arrière d'une voiture, encore hors de la tranchée ou déjà dedans
        for (const k of [-35, 35]) {
          const [rx, ry] = toWorld(f, a + k, lane);
          collideCircle(walker, rx - x, ry - y, 10);
          expect(Math.hypot(walker.x - x, walker.y - y), `${f.p.name} voie, ${a}, ${k}`).toBeLessThan(1);
        }
        if (Math.abs(a) < 40) wasLowUnder ||= walker.low;
      }
      expect(wasLowUnder, f.p.name).toBe(true);
      expect(walker.low, f.p.name).toBe(false);
      // sur l'avenue, on traverse le pont en haut
      const top = { x: 0, y: 0 };
      for (let c = -WALL1 - 60; c <= WALL1 + 60; c += 4) {
        const [x, y] = toWorld(f, LANE, c);
        Object.assign(top, { x, y });
        expect(collideCircle(top, 0, 0, 10), `${f.p.name} pont, ${c}`).toBe(null);
        expect(!!top.low).toBe(false);
      }
      // et depuis le pont, on ne saute pas dans la tranchée
      const [x, y] = toWorld(f, 60, 60),
        o = { x, y };
      const [tx, ty] = toWorld(f, 160, 60);
      for (let i = 0; i < 40; i++) {
        o.x += (tx - x) / 20;
        o.y += (ty - y) / 20;
        collideCircle(o, 0, 0, 10);
      }
      expect(Math.abs(toLocal(f, o.x, o.y)[0]), f.p.name).toBeLessThan(DIP_HALF / 2);
      expect(!!o.low).toBe(false);
    }
  });

  it('descendre de voiture sous le pont laisse le joueur en bas, pas sur le pont', async () => {
    const { S, makePlayer } = await import('../src/core/state.js');
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { exitCar } = await import('../src/entities/player.js');
    for (const f of DIPS) {
      const [x, y] = toWorld(f, 0, LANES[1]),
        c = Object.assign(makeCar('clio', x, y, 0), { low: true }),
        pl = makePlayer(x, y);
      S.players = [pl];
      S.cars = [c];
      Object.assign(c, { player: pl, driver: true });
      pl.car = c;
      pl.low = false; // monté depuis l'avenue, au-dessus
      exitCar(pl);
      expect(pl.low, f.p.name).toBe(true);
    }
  });

  it('sous le pont, les voitures allument leurs phares comme dans un tunnel', async () => {
    const { S } = await import('../src/core/state.js');
    const { lightsOn, makeCar } = await import('../src/entities/vehicles.js');
    S.clock = 12; // en plein jour
    for (const f of DIPS) {
      const [x, y] = toWorld(f, 0, LANES[1]),
        under = Object.assign(makeCar('clio', x, y, 0), { low: true, driver: true }),
        above = Object.assign(makeCar('clio', x, y, 0), { driver: true });
      expect(lightsOn(under), f.p.name).toBe(true);
      expect(lightsOn(above), f.p.name).toBe(false);
      // loin du pont, sur la voie du périph à ciel ouvert : éteints
      const [ox, oy] = toWorld(f, DIP_HALF + 300, LANES[1]);
      expect(lightsOn(Object.assign(makeCar('clio', ox, oy, 0), { driver: true })), f.p.name).toBe(false);
    }
  });

  it('les bretelles sont continues, dans le talus, et rejoignent la voie de droite du périph', () => {
    expect(PERIPH_RAMPS.length).toBeGreaterThanOrEqual(PORTES.length * 3);
    for (const r of PERIPH_RAMPS) {
      for (let i = 1; i < r.segs.length; i++) {
        const a = r.segs[i - 1].p,
          b = r.segs[i].p;
        expect(Math.hypot(a[6] - b[0], a[7] - b[1])).toBeLessThan(0.01);
      }
      for (const [x, y] of RAMP_PTS[PERIPH_RAMPS.indexOf(r)]) {
        expect(insideSolid(x, y), `${r.porte.name} ${r.exit ? 'sortie' : 'entrée'}`).toBe(false);
        expect(dipAt(x, y)).toBe(null);
      }
      const end = r.exit ? r.segs[0].p : r.segs.at(-1).p,
        [ex, ey] = r.exit ? [end[0], end[1]] : [end[6], end[7]],
        q = ringPoint(r.ring.s, r.ring.off);
      expect(Math.hypot(q.x - ex, q.y - ey)).toBeLessThan(4);
      expect(Math.abs(r.ring.off)).toBe(LANES[2]);
    }
  });
});

describe('la circulation prend le périph (#99)', { timeout: 120_000 }, () => {
  it('des voitures de la ville entrent sur le périph par une bretelle, d’autres en sortent', async () => {
    // une entrée à une porte donnée reste rare en 90 s : une seconde graine évite de dépendre d'un tirage
    let enter = 0,
      exit = 0,
      slow = 0; // cyclomoteurs, vélos et bus n'ont rien à faire sur le périph
    for (const seed of [7, 8]) {
      vi.resetModules();
      const utils = await import('../src/core/utils.js');
      utils.setRandom(utils.mulberry(seed));
      const sim = await import('../src/game/update.js');
      const { S, player } = await import('../src/core/state.js');
      const P = await import('../src/world/periph.js');
      sim.respawnWorld();
      S.running = true;
      const f = P.DIPS.find((d) => d.p.name === 'Porte de Clichy');
      [player.x, player.y] = P.toWorld(f, 0, 330);
      for (let n = 0; n < 2 * 60 * 90; n++) {
        const was = new Map(S.cars.map((c) => [c, !!c.ring]));
        sim.update(sim.STEP);
        for (const c of S.cars) {
          if (c.ring && c.m.noRing) slow++;
          if (!c.ai || !was.has(c)) continue;
          if (!was.get(c) && c.ring) enter++;
          if (was.get(c) && !c.ring && c.path) exit++;
        }
      }
      utils.setRandom();
      if (enter && exit) break;
    }
    expect(enter).toBeGreaterThan(0);
    expect(exit).toBeGreaterThan(0);
    expect(slow).toBe(0);
  });
});
