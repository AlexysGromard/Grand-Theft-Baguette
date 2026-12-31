import { describe, expect, it } from 'vitest';
import { S, player } from '../src/core/state.js';
import { makePed, updPed } from '../src/entities/peds.js';
import { nearDoor } from '../src/entities/player.js';
import { makeView, readRow, snapshotFor } from '../src/net/snapshot.js';
import { alarm } from '../src/systems/danger.js';
import { updRiverLife } from '../src/systems/riverLife.js';
import { purchase, shopItems } from '../src/systems/shops.js';
import { BOATS, BOAT_LANE, deckY, jumpBoat, updBoats } from '../src/systems/boats.js';
import { collideCircle, insideSolid } from '../src/world/city.js';
import { ORIGIN, WORLD } from '../src/world/layout.js';
import { FOLK, GUINGUETTES, SPOTS } from '../src/world/berges.js';
import {
  ACCESSES,
  ACCESS_W,
  BARGES,
  LOW_Y,
  OPENING,
  PATH,
  QUAY_WALKS,
  STRIPS,
  fromWall,
  groundY,
  onBarge,
} from '../src/world/quais.js';
import { BRIDGES, PIER_HALF, RIVER, RIVER_MID, bridgePiers } from '../src/world/seine.js';

const north = STRIPS.find((s) => s.bank === 'N');
const mid = (s) => fromWall(s.bank, PATH.mid); // la promenade
const IN_PARIS = [ORIGIN, WORLD - ORIGIN];
const RAMP = ACCESSES.find((q) => q.bank === 'N' && q.kind === 'ramp');
/** Fait avancer un cercle vers (tx, ty) par petits pas, avec les collisions du jeu. */
function walk(o, tx, ty, r = 6) {
  for (let k = 0; k < 400; k++) {
    const d = Math.hypot(tx - o.x, ty - o.y);
    if (d < 2) break;
    o.x += ((tx - o.x) / d) * Math.min(3, d);
    o.y += ((ty - o.y) / d) * Math.min(3, d);
    collideCircle(o, 0, 0, r);
  }
  return o;
}

describe('quais bas', () => {
  it('on ne saute pas du quai haut, sauf en haut des rampes et sur les ponts', () => {
    const r = RAMP;
    expect(insideSolid(r.top + r.dir * 400, mid(north))).toBe(true); // vu d'en haut, la chute
    expect(insideSolid(r.top + r.dir * 10, north.y0 + 20)).toBe(false); // le haut de la rampe
    for (const br of BRIDGES) expect(insideSolid(br.x + 26, mid(north))).toBe(false); // le tablier
  });

  it('en bas, on reste sur le quai (le mur ne se grimpe pas)', () => {
    const r = RAMP;
    expect(insideSolid(r.top + r.dir * 400, mid(north), false, true)).toBe(false);
    expect(insideSolid(r.top + r.dir * 400, north.y0 - 20, false, true)).toBe(true);
    expect(insideSolid(r.top + r.dir * 400, RIVER_MID, false, true)).toBe(true); // l'eau
  });

  it('chaque rampe ou escalier mène du quai haut au quai bas, et on en remonte', () => {
    for (const r of ACCESSES) {
      const name = `${r.bank} ${r.top}`,
        lane = fromWall(r.bank, ACCESS_W / 2),
        foot = r.top + r.dir * (r.len + 30),
        o = { x: r.top + r.dir * 20, y: fromWall(r.bank, -20) };
      walk(o, r.top + r.dir * 20, lane);
      expect(o.low, name).toBe(true);
      // la pente part du niveau de la rue, là où le parapet s'ouvre : pas de chute
      for (const d of [1, OPENING / 2, OPENING - 1])
        expect(groundY(r.top + r.dir * d, lane, true), name).toBeCloseTo(0, 5);
      walk(o, foot, lane);
      walk(o, foot, mid(r.strip));
      expect(o.low, name).toBe(true);
      expect(groundY(o.x, o.y, o.low), name).toBe(LOW_Y);
      expect(Math.hypot(o.x - foot, o.y - mid(r.strip)), name).toBeLessThan(3);
      walk(o, foot, lane);
      walk(o, r.top + r.dir * 20, lane);
      walk(o, r.top + r.dir * 20, fromWall(r.bank, -20));
      expect(o.low, `${name} : revenu sur le quai haut`).toBeFalsy();
    }
  });

  it('on longe toute la Seine sur la promenade, sans rien heurter', () => {
    for (const s of STRIPS)
      for (const d of [PATH.near, PATH.mid, PATH.far])
        for (let x = IN_PARIS[0] - 140; x < IN_PARIS[1] + 140; x += 4) {
          const o = { x, y: fromWall(s.bank, d), low: true };
          collideCircle(o, 0, 0, 6);
          expect(Math.hypot(o.x - x, o.y - fromWall(s.bank, d)), `${s.bank} ${x - ORIGIN} ${d}`).toBe(0);
        }
  });

  it('une sortie à moins de 60 m, où qu’on soit dans Paris', () => {
    for (const s of STRIPS)
      for (let x = IN_PARIS[0]; x < IN_PARIS[1]; x += 50) {
        const near = Math.min(...ACCESSES.filter((r) => r.strip === s).map((r) => Math.abs(r.top - x)));
        expect(near, `${s.bank} ${x - ORIGIN}`).toBeLessThan(60 * 14);
      }
  });

  it('en bas, on passe sous les ponts ; en haut, on les traverse sans tomber', () => {
    const br = BRIDGES.find((b) => b.kind === 'pierre');
    const low = { x: br.x - br.half - 100, y: mid(north), low: true };
    walk(low, br.x + br.half + 100, mid(north));
    expect(low.x).toBeCloseTo(br.x + br.half + 100, 0);
    expect(low.low).toBe(true);
    const high = { x: br.x + 26, y: RIVER.y0 - 60 };
    walk(high, br.x + 26, RIVER.y1 + 60);
    expect(high.y).toBeCloseTo(RIVER.y1 + 60, 0);
    expect(high.low).toBeFalsy();
  });
});

describe('vie des quais', () => {
  it('les promeneurs tournent en bas, sur un chemin libre', () => {
    expect(QUAY_WALKS.length).toBeGreaterThanOrEqual(6);
    for (const w of QUAY_WALKS)
      for (const y of [w.pr.y0, w.pr.y1])
        for (let x = w.pr.x0; x <= w.pr.x1; x += 8)
          expect(insideSolid(x, y, false, true), `${x} ${y}`).toBe(false);
  });

  it('on monte à bord des péniches amarrées et on en redescend', () => {
    for (const b of BARGES) {
      const s = STRIPS.find((q) => q.bank === b.bank),
        o = { x: b.gx, y: mid(s), low: true };
      walk(o, b.gx, (b.y0 + b.y1) / 2);
      expect(onBarge(o.x, o.y), b.name).toBe(true);
      expect(groundY(o.x, o.y, o.low), b.name).toBe(LOW_Y);
      walk(o, b.x0 - 60, (b.y0 + b.y1) / 2); // l'eau nous retient
      expect(o.x, b.name).toBeGreaterThan(b.x0);
      walk(o, b.gx, (b.y0 + b.y1) / 2);
      walk(o, b.gx, mid(s));
      expect(Math.hypot(o.x - b.gx, o.y - mid(s)), b.name).toBeLessThan(3);
    }
  });

  it('les guinguettes se rejoignent à pied', () => {
    expect(GUINGUETTES.length).toBeGreaterThanOrEqual(4);
    for (const g of GUINGUETTES) {
      const s = STRIPS.find((q) => q.bank === g.bank),
        x = g.barge ? g.barge.gx : g.x,
        o = { x, y: mid(s), low: true };
      if (g.barge) walk(o, x, g.dy);
      walk(o, g.dx, g.dy);
      expect(Math.hypot(o.x - g.dx, o.y - g.dy), g.name).toBeLessThan(3);
    }
  });

  it('mobilier et habitués : sur le quai, hors des rampes, et personne dans un mur', () => {
    const inAccess = (x, bank) => ACCESSES.some((r) => r.bank === bank && x > r.x0 && x < r.x1);
    for (const s of SPOTS)
      if (s.type !== 'bitte') expect(inAccess(s.x, s.bank), `${s.type} ${s.x}`).toBe(false);
    for (const f of FOLK) expect(insideSolid(f.x, f.y, false, true), `${f.x} ${f.y}`).toBe(false);
  });
});

describe('bateaux', () => {
  it('passent entre les piles des ponts', () => {
    for (const br of BRIDGES)
      for (const z of bridgePiers(br))
        for (const b of BOATS) expect(Math.abs(b.y - z), br.name).toBeGreaterThan(PIER_HALF + b.w / 2);
    expect(BOATS.every((b) => Math.abs(Math.abs(b.y - RIVER_MID) - BOAT_LANE) < 1)).toBe(true);
  });

  it('passent sous les tabliers, cabine comprise', () => {
    for (const b of BOATS) expect(deckY(b) + 32).toBeLessThan(-12);
  });

  it('on saute d’un pont sur une péniche, elle nous emmène, on descend sur le quai', () => {
    const br = BRIDGES.find((q) => q.kind === 'pierre'),
      b = BOATS.find((q) => q.kind === 'peniche');
    b.x = br.x;
    Object.assign(player, { car: null, boat: null, low: false, x: br.x, y: b.y });
    expect(jumpBoat()).toMatch(/péniche/);
    expect(player.boat).toBe(b);
    const x0 = player.x;
    for (let k = 0; k < 60; k++) updBoats(1);
    expect(player.x - x0).toBeCloseTo(60 * b.speed * b.dir, 3);
    expect(jumpBoat()).toMatch(/quai/);
    expect(player.boat).toBe(null);
    expect(player.low).toBe(true);
    expect(insideSolid(player.x, player.y, false, true)).toBe(false);
  });

  it('un bateau ne nous laisse jamais hors de Paris, où les quais bas n’ont pas de sortie', () => {
    for (const dir of [-1, 1]) {
      const b = BOATS.find((q) => q.dir === dir),
        edge = dir < 0 ? ORIGIN : WORLD - ORIGIN;
      b.x = edge - dir * 30;
      Object.assign(player, { car: null, low: false, boat: b, x: edge + dir * 60, y: b.y });
      for (let k = 0; k < 60; k++) updBoats(1);
      expect(player.boat).toBe(null);
      expect(player.low).toBe(true);
      expect(player.x).toBeGreaterThanOrEqual(ORIGIN);
      expect(player.x).toBeLessThanOrEqual(WORLD - ORIGIN);
      expect(insideSolid(player.x, player.y, false, true)).toBe(false);
      // et on ne remonte pas sur un bateau déjà sorti de la ville
      b.x = edge + dir * 200;
      Object.assign(player, { low: true, x: b.x, y: STRIPS.find((s) => Math.abs(s.y0 - b.y) < 200).y0 + 40 });
      expect(jumpBoat()).toBe(null);
    }
  });
});

describe('guinguettes et habitués', () => {
  const pl = player;
  const at = (x, y, low) =>
    Object.assign(pl, { car: null, boat: null, over: false, x, y, low, hp: 40, money: 200, wanted: 0 });

  it('on commande à la guinguette depuis le quai bas, pas depuis la rue au-dessus', () => {
    const g = GUINGUETTES[0];
    at(g.dx, g.dy, true);
    expect(nearDoor(pl)).toBe(g);
    at(g.dx, fromWall(g.bank, -10), false);
    expect(nearDoor(pl)).not.toBe(g);
    at(g.dx, g.dy, true);
    const i = shopItems(pl, 'guinguette').findIndex((it) => it.l.includes('Friture'));
    const r = purchase(pl, g, i);
    expect(r.ok).toBe(true);
    expect(pl.inv).toEqual({ friture: 1 }); // elle va dans le sac
    expect(pl.money).toBeCloseTo(200 - 9.9, 2); // TVA à 10 %
    pl.inv = {};
  });

  it('les habitués reprennent leur place, et la quittent quand ça tire', () => {
    const f = FOLK.find((q) => q.rod);
    S.peds = [];
    S.players = [pl];
    at(f.x - 60, f.y, true);
    updRiverLife(60, (x, y) => Math.hypot(x - pl.x, y - pl.y));
    const p = S.peds.find((q) => q.spot === f);
    expect(p).toMatchObject({ low: true, rod: true, x: f.x, y: f.y });
    for (let k = 0; k < 60; k++) updPed(p, 1);
    expect(p.x).toBe(f.x);
    alarm(f.x - 60, f.y);
    let far = 0;
    for (let k = 0; k < 150; k++) {
      const { x, y } = p;
      updPed(p, 1);
      expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(6); // il court, il ne se téléporte pas
      far = Math.max(far, Math.hypot(p.x - f.x, p.y - f.y));
    }
    expect(p.folk).toBe(null);
    expect(far).toBeGreaterThan(200);
    // sa place reste vide tant qu'on regarde
    S.peds = [];
    updRiverLife(60, (x, y) => Math.hypot(x - pl.x, y - pl.y));
    expect(S.peds.some((q) => q.spot === f)).toBe(false);
  });

  it('en ligne, un passant du quai bas est dessiné en bas', () => {
    const p = Object.assign(makePed('civ', 0, 0), { low: true }),
      out = snapshotFor(makeView(), { x: 0, y: 0 }, { cars: [], peds: [p], pickups: [] }, [], 1);
    expect(readRow(out.p[0], false).low).toBe(true);
  });
});
