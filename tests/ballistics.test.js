// Tirs en hauteur : une balle touche ce qui est dans sa ligne, en haut comme en bas (#158).
import { beforeEach, describe, expect, it } from 'vitest';
import { S, makePlayer } from '../src/core/state.js';
import { mulberry, setRandom } from '../src/core/utils.js';
import { makePed } from '../src/entities/peds.js';
import { updatePlayer } from '../src/entities/player.js';
import { blast, makeCar } from '../src/entities/vehicles.js';
import { feetOf } from '../src/entities/jump.js';
import { collectFx, readFx } from '../src/net/fx.js';
import { sanitizeState } from '../src/net/protocol.js';
import { MUZZLE, climb, floorUnder, hitsWorld, traceAim } from '../src/systems/ballistics.js';
import { updBullets, updNades, updParts } from '../src/systems/effects.js';
import { commandFromClient } from '../server/world.js';
import { insideSolid, landBlocks } from '../src/world/city.js';
import { LOW_Y, STRIPS, WATER_Y } from '../src/world/quais.js';
import { BRIDGES, RIVER_MID, SEINE_ROW } from '../src/world/seine.js';

const N = STRIPS[0],
  QX = 4900,
  ROAD = N.y0 - 60;
let pl;
beforeEach(() => {
  setRandom(mulberry(5));
  for (const k of ['cars', 'peds', 'bullets', 'nades', 'parts', 'fw', 'texts', 'gas', 'boules']) S[k] = [];
  pl = makePlayer(QX, ROAD);
  S.players.length = 0;
  S.players.push(pl);
  S.running = true;
});
const ped = (x, y, low = false) => {
  const p = makePed('civ', x, y);
  p.low = low;
  S.peds.push(p);
  return p;
};
/** Tire avec l'arme w vers le point { x, y, z }, comme le ferait le viseur, puis laisse voler. */
function shootAt(w, t, frames = 100) {
  const d = Math.hypot(t.x - pl.x, t.y - pl.y);
  pl.owned[w] = true;
  pl.weapon = w;
  pl.ammo[w] = 5;
  pl.cd = 0;
  pl.a = Math.atan2(t.y - pl.y, t.x - pl.x);
  const up = climb(feetOf(pl) + MUZZLE, t.z, d - 12);
  Object.assign(pl.cmd, { fire: true, look: true, lookX: t.x, lookY: t.y, up });
  updatePlayer(pl, 1);
  pl.cmd.fire = false;
  fly(frames);
}
function fly(frames) {
  for (let i = 0; i < frames; i++) {
    updBullets(1);
    S.bullets = S.bullets.filter((b) => b.life > 0);
    updNades(1);
    updParts(1);
  }
}

describe('altitudes du décor', () => {
  it('rue, quai bas, eau, pont au-dessus et en dessous', () => {
    const br = BRIDGES.find((b) => b.kind !== 'periph');
    expect(floorUnder(QX, ROAD, 10)).toBe(0);
    expect(floorUnder(QX, N.y0 + 60, 10)).toBe(LOW_Y);
    expect(floorUnder(QX, RIVER_MID, 10)).toBe(WATER_Y);
    expect(floorUnder(br.x, RIVER_MID, 10)).toBe(0);
    expect(floorUnder(br.x, RIVER_MID, -10)).toBe(WATER_Y);
    // un tir du dessous s'arrête au tablier
    expect(hitsWorld(br.x, RIVER_MID, 2, -4)).toBe(true);
    expect(hitsWorld(QX, RIVER_MID, 2, -4)).toBe(false);
    // sous la rue, c'est de la terre
    expect(hitsWorld(QX, ROAD, -20, -20)).toBe(true);
  });

  it('un tir passe au-dessus des toits, pas à travers les façades', () => {
    const b = landBlocks.find((o) => o.type === 'haus' && o.j !== SEINE_ROW),
      x = (b.x0 + b.x1) / 2,
      y = (b.y0 + b.y1) / 2;
    expect(insideSolid(x, y)).toBe(true);
    expect(hitsWorld(x, y, 60)).toBe(true);
    expect(hitsWorld(x, y, 600)).toBe(false);
  });
});

describe('balles', () => {
  it('touche un passant visé au corps, passe au-dessus de sa tête sinon', () => {
    const a = ped(QX + 150, ROAD);
    shootAt('frf2', { x: a.x, y: a.y, z: 45 });
    expect(a.hp).toBe(makePed('civ', 0, 0).hp);
    shootAt('frf2', { x: a.x, y: a.y, z: 14 });
    expect(a.hp).toBeLessThanOrEqual(0);
  });

  it('une balle tirée dans le sol n ira pas plus loin', () => {
    const a = ped(QX + 200, ROAD);
    shootAt('frf2', { x: QX + 60, y: ROAD, z: 0 });
    expect(a.state).not.toBe('knock');
  });

  it('passe au-dessus d une voiture ou la touche, selon la hauteur', () => {
    const c = makeCar('clio', QX + 120, ROAD, Math.PI / 2);
    S.cars.push(c);
    const hp = c.hp;
    shootAt('frf2', { x: c.x, y: c.y, z: 40 });
    expect(c.hp).toBe(hp);
    shootAt('frf2', { x: c.x, y: c.y, z: 10 });
    expect(c.hp).toBeLessThan(hp);
  });

  it('du haut du quai, on touche quelqu un en bas, et l inverse', () => {
    Object.assign(pl, { x: QX, y: N.y0 - 12 });
    const below = ped(QX, N.y0 + 80, true);
    shootAt('frf2', { x: below.x, y: below.y, z: feetOf(below) + 12 });
    expect(below.hp).toBeLessThanOrEqual(0);
    S.peds = [];
    Object.assign(pl, { x: QX, y: N.y0 + 80, low: true });
    const above = ped(QX, N.y0 - 12);
    shootAt('frf2', { x: above.x, y: above.y, z: 14 });
    expect(above.hp).toBeLessThanOrEqual(0);
  });

  it('à plat depuis la rue, on ne touche plus quelqu un sur le quai d en bas', () => {
    Object.assign(pl, { x: QX, y: N.y0 - 12 });
    const below = ped(QX, N.y0 + 80, true),
      hp = below.hp;
    shootAt('frf2', { x: below.x, y: below.y, z: MUZZLE });
    expect(below.hp).toBe(hp);
  });

  it('vue du dessus : tir à plat, et vers le bas si on pointe le quai bas', () => {
    Object.assign(pl, { x: QX, y: N.y0 - 12, weapon: 'frf2' });
    pl.owned.frf2 = true;
    pl.ammo.frf2 = 2;
    Object.assign(pl.cmd, { fire: true, look: true, lookX: QX + 200, lookY: pl.y, up: null });
    updatePlayer(pl, 1);
    expect(S.bullets[0].vz).toBe(0);
    S.bullets = [];
    pl.cd = 0;
    pl.a = Math.PI / 2;
    Object.assign(pl.cmd, { lookX: QX, lookY: N.y0 + 80 });
    const below = ped(QX, N.y0 + 80, true);
    updatePlayer(pl, 1);
    expect(S.bullets[0].vz).toBeLessThan(-5);
    pl.cmd.fire = false;
    fly(30);
    expect(below.hp).toBeLessThanOrEqual(0);
  });
});

describe('explosions, grenades et fusées', () => {
  it('une roquette tirée vers le ciel ne blesse personne au sol', () => {
    const a = ped(QX + 60, ROAD),
      hp = a.hp;
    shootAt('lrac', { x: QX + 200, y: ROAD, z: 400 }, 120);
    expect(S.bullets.length).toBe(0);
    expect(a.hp).toBe(hp);
    expect(pl.hp).toBe(100);
  });

  it('le souffle en bas du quai n atteint pas le trottoir au-dessus', () => {
    const up = ped(QX, N.y0 - 12),
      down = ped(QX, N.y0 + 40, true),
      hp = up.hp;
    blast(QX, N.y0 + 30, 60, null, null, false, LOW_Y + 8);
    expect(down.hp).toBeLessThan(hp);
    expect(up.hp).toBe(hp);
  });

  it('un feu d artifice part dans l axe visé et éclate sur ce qu il rencontre', () => {
    shootAt('artifice', { x: QX + 300, y: ROAD, z: 200 }, 0);
    const f = S.fw.find((s) => s.fuse !== undefined);
    expect(Math.atan2(f.vz, Math.hypot(f.vx, f.vy))).toBeCloseTo(Math.atan2(200 - MUZZLE, 288), 1);
    S.fw = [];
    // vers le sol, tout près : elle éclate là, sans s'enfoncer
    shootAt('artifice', { x: QX + 60, y: ROAD, z: 0 }, 14);
    expect(S.fw.some((s) => s.fuse !== undefined)).toBe(false);
    expect(S.fw.length).toBeGreaterThan(20);
    expect(Math.min(...S.fw.map((s) => s.z))).toBeGreaterThan(-1);
  });

  it('sans viser en hauteur, le feu d artifice monte au ciel', () => {
    Object.assign(pl, { weapon: 'artifice', cd: 0 });
    pl.owned.artifice = true;
    pl.ammo.artifice = 1;
    Object.assign(pl.cmd, { fire: true, up: null });
    updatePlayer(pl, 1);
    pl.cmd.fire = false;
    for (let i = 0; i < 38; i++) updParts(1);
    expect(S.fw.find((s) => s.fuse !== undefined).z).toBeGreaterThan(220);
  });

  it('une grenade lancée du quai haut tombe sur le quai bas', () => {
    Object.assign(pl, { x: QX, y: N.y0 - 12 });
    shootAt('grenade', { x: QX, y: N.y0 + 60, z: LOW_Y }, 10);
    expect(S.nades[0].z1).toBeLessThan(LOW_Y + 5);
  });
});

describe('viseur', () => {
  const eye = () => ({ x: QX - 60, y: ROAD, z: 40 });
  const look = (t) => {
    const o = eye(),
      d = [t.x - o.x, t.y - o.y, t.z - o.z],
      l = Math.hypot(...d);
    return { x: d[0] / l, y: d[1] / l, z: d[2] / l };
  };
  it('s arrête sur ce que la caméra voit : passant, sol, ou ciel au loin', () => {
    const p = ped(QX + 150, ROAD),
      bodies = [[p, 0]];
    const on = traceAim(eye(), look({ x: p.x, y: p.y, z: 15 }), 70, bodies, []);
    expect(Math.hypot(on.x - p.x, on.y - p.y)).toBeLessThan(13);
    const above = traceAim(eye(), look({ x: p.x, y: p.y, z: 60 }), 70, bodies, []);
    expect(above.x).toBeGreaterThan(p.x + 500);
    const floor = traceAim(eye(), look({ x: QX + 80, y: ROAD, z: 0 }), 70, bodies, []);
    expect(Math.abs(floor.z)).toBeLessThan(4);
  });
});

describe('tirs en ligne', () => {
  const over = (list) => list.map((e) => readFx(JSON.parse(JSON.stringify(e))));
  it('la hauteur arrive chez les autres joueurs', () => {
    shootAt('frf2', { x: QX + 150, y: ROAD, z: 80 }, 0);
    const out = [];
    collectFx(S, out);
    const b = over(out).find((f) => f?.kind === 'bullet'),
      mine = S.bullets[0];
    expect(b.z).toBeCloseTo(mine.z, 0);
    expect(b.vz).toBeCloseTo(mine.vz, 1);
  });

  it('une hauteur trafiquée est refusée ou bornée', () => {
    expect(readFx(['u', 0, 0, 1, 1, 10, 0, 0, 1e6, 0])).toBe(null);
    expect(readFx(['u', 0, 0, 1, 1, 10, 0, 0, 40])).toBe(null);
    expect(readFx(['b', 0, 0])).toBe(null);
    const s = (up) => sanitizeState({ t: 1, x: 1, y: 1, a: 0, up }).up;
    expect(s(99)).toBeLessThan(1.6);
    expect(s(-0.5)).toBe(-0.5);
    for (const v of [undefined, NaN, 'x']) expect(s(v)).toBe(null);
  });

  it('le serveur juge la hauteur avec la montée envoyée', () => {
    pl.remote = true;
    pl.owned.frf2 = true;
    pl.ammo.frf2 = 5;
    const foe = makePlayer(QX + 150, ROAD);
    foe.remote = true;
    S.players.push(foe);
    const fire = (up) => {
      commandFromClient(pl, { fire: true, weapon: 'frf2', aim: 150, up });
      pl.cd = 0;
      updatePlayer(pl, 1);
      pl.cmd.fire = false;
      fly(30);
    };
    fire(0.4);
    expect(foe.hp).toBe(100);
    foe.z = 40; // en plein saut, au-dessus du tir
    fire(0);
    expect(foe.hp).toBe(100);
    foe.z = 0;
    fire(0);
    expect(foe.hp).toBeLessThanOrEqual(0);
  });
});
