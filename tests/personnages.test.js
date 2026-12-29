// Personnages affichés : squelette, animations, mains et tenues (modules purs, sans navigateur).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makePed } from '../src/entities/peds.js';
import { MODELS } from '../src/entities/vehicles.js';
import { LOOKS } from '../src/systems/poi.js';
import { carry, holdWeapon, makeHands, steer, weaponAt } from '../src/render/three/hands.js';
import { seatOf } from '../src/render/three/bikes3d.js';
import { animate, makeBody, palmOf, ride } from '../src/render/three/motion.js';
import { MARK, ROW, TOP, dress } from '../src/render/three/outfits.js';
import { openPeople, turn } from '../src/render/three/rig.js';
import { GUNS } from '../src/render/three/weapons.js';

const DIR = 'public/people/',
  bytes = readFileSync(DIR + 'people.bin'),
  rig = openPeople(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const stand = { moving: false, down: false, size: 1 };
const at = (b, bone) => Array.from(b.pose.P.subarray(rig.index[bone] * 3, rig.index[bone] * 3 + 3));
const names = (wear) => [...wear.parts].map((i) => rig.parts[i]);

/** Fait marcher un personnage et rend le glissement moyen (unités par seconde) des pieds posés. */
function slip(sex, speed, dir) {
  const o = { x: 0, y: 0, a: 0 },
    b = makeBody(rig, sex, 0.3),
    tip = new Float32Array(3);
  let before = null,
    sum = 0,
    n = 0;
  for (let i = 0; i < 240; i++) {
    o.x += (speed / 60) * Math.cos(dir);
    o.y += (speed / 60) * Math.sin(dir);
    animate(rig, b, o, { ...stand, moving: true }, 1);
    const now = ['ball_l', 'ball_r'].map((name) => {
      const k = rig.index[name];
      turn(tip, 0, b.pose.Q, k * 4, 0.3, -0.25, 0, b.pose.P, k * 3);
      return [o.x + tip[0], tip[1], o.y + tip[2]];
    });
    if (i > 120)
      now.forEach((p, s) => {
        const q = before[s];
        if (p[1] > 0.12 || q[1] > 0.12) return;
        sum += Math.hypot(p[0] - q[0], p[2] - q[2]) * 60;
        n++;
      });
    before = now;
  }
  return { mean: sum / n, n };
}

describe('corps des personnages', () => {
  it('le fichier tient dans le budget de téléchargement', () => {
    const total = readdirSync(DIR).reduce((s, f) => s + statSync(DIR + f).size, 0);
    expect(total).toBeLessThan(7 * 1024 * 1024);
  });

  it('les pieds posés ne glissent pas, à toutes les allures', () => {
    for (const sex of 'mf')
      for (const speed of [15, 25, 36, 60, 100, 126, 198])
        for (const dir of [0, 0.8, 1.57]) {
          const { mean, n } = slip(sex, speed, dir);
          expect(n).toBeGreaterThan(10);
          expect(mean, `${sex} ${speed} ${dir}`).toBeLessThan(0.5);
        }
  });

  it('debout, assis et au sol, le corps est à la bonne hauteur', () => {
    const run = (act) => {
      const b = makeBody(rig, 'm', 0.3);
      for (let i = 0; i < 60; i++) animate(rig, b, { x: 0, y: 0, a: 0 }, { ...stand, ...act }, 1);
      return b;
    };
    expect(at(run({}), 'head')[1]).toBeGreaterThan(20);
    const sit = at(run({ sit: true }), 'pelvis')[1];
    expect(sit).toBeGreaterThan(7);
    expect(sit).toBeLessThan(9);
    expect(at(run({ crouch: true }), 'head')[1]).toBeLessThan(16);
    expect(at(run({ down: true }), 'head')[1]).toBeLessThan(4);
  });

  it('un corps déjà à terre quand on le découvre y est tout de suite', () => {
    const b = makeBody(rig, 'f', 0.3);
    animate(rig, b, { x: 0, y: 0, a: 0 }, { ...stand, down: true }, 1);
    expect(at(b, 'head')[1]).toBeLessThan(4);
  });

  it('en pause, plus rien ne bouge', () => {
    const b = makeBody(rig, 'm', 0.7),
      o = { x: 0, y: 0, a: 0 };
    animate(rig, b, o, stand, 1);
    animate(rig, b, o, stand, 0);
    const before = Array.from(b.pose.P);
    animate(rig, b, o, stand, 0);
    expect(Array.from(b.pose.P)).toEqual(before);
  });
});

describe('mains', () => {
  const settle = (prepare) => {
    const b = makeBody(rig, 'm', 0.3),
      h = makeHands();
    for (let i = 0; i < 40; i++) {
      prepare(h);
      animate(rig, b, { x: 0, y: 0, a: 0 }, { ...stand, hands: h, lean: h.lean, twist: h.twist }, 1);
    }
    return { b, h };
  };
  const gap = (b, h, side) => {
    const p = palmOf(rig, b, side, new Float32Array(3));
    return Math.hypot(...h[side].at.map((v, i) => v - p[i]));
  };

  it('la main droite reste sur la poignée de chaque arme en visée', () => {
    for (const gun in GUNS) {
      if (gun === 'fists') continue;
      const { b, h } = settle((x) => holdWeapon(x, { gun, aim: true }, 1));
      weaponAt(rig, b, h);
      const p = palmOf(rig, b, 'r', new Float32Array(3));
      expect(Math.hypot(...p.map((v, i) => v - h.at[i])), gun).toBeLessThan(0.5);
    }
  });

  it('les deux mains tiennent les armes longues, la poussette et la pancarte', () => {
    for (const gun in GUNS) {
      if (GUNS[gun].hold !== 'long') continue;
      const { b, h } = settle((x) => holdWeapon(x, { gun, aim: true }, 1));
      expect(gap(b, h, 'l'), gun).toBeLessThan(0.5);
    }
    for (const kind of ['stroller', 'sign']) {
      const { b, h } = settle((x) => carry(x, kind, 0));
      for (const side of 'lr') expect(gap(b, h, side), kind).toBeLessThan(0.5);
    }
  });

  it('sur chaque deux-roues, le pilote est assis sur la selle et tient le guidon', () => {
    for (const [name, m] of Object.entries(MODELS)) {
      if (!m.scooter) continue;
      for (const sex of 'mf') {
        const b = makeBody(rig, sex, 0.3),
          h = makeHands(),
          at = seatOf(m);
        steer(h, at.bars);
        ride(rig, b, at, h, 1);
        for (const side of 'lr') expect(gap(b, h, side), name).toBeLessThan(0.3);
        expect(Math.abs(b.pose.P[0] - at.seat[0]), name).toBeLessThan(0.5);
      }
    }
  });

  it('en visée, le buste se penche vers le regard même en marchant de côté', () => {
    const headAt = (lean) => {
      const b = makeBody(rig, 'm', 0.3),
        o = { x: 0, y: 0, a: 0 };
      for (let i = 0; i < 90; i++) {
        o.y += 1.2;
        animate(rig, b, o, { ...stand, moving: true, lean }, 1);
      }
      return at(b, 'head').map((v, i) => v - b.pose.P[i]);
    };
    const walk = headAt(0),
      aim = headAt(1);
    expect(aim[0] - walk[0]).toBeGreaterThan(1.5);
    expect(Math.abs(aim[2] - walk[2])).toBeLessThan(0.4);
  });

  it('un passant déjà reparti est vite debout', () => {
    const b = makeBody(rig, 'm', 0.3),
      o = { x: 0, y: 0, a: 0 };
    for (let i = 0; i < 60; i++) animate(rig, b, o, { ...stand, down: true }, 1);
    for (let i = 0; i < 14; i++) {
      o.x += 0.8;
      animate(rig, b, o, { ...stand, moving: true }, 1);
    }
    expect(b.fall).toBe(0);
  });
});

describe('tenues', () => {
  const wear = (p) => dress(p, rig.parts);

  it('chaque sorte de personnage porte des pièces qui existent', () => {
    for (const type of ['civ', 'manif', 'cop', 'crs', 'raid', 'mil', 'player'])
      for (let i = 0; i < 40; i++) {
        const w = wear({ ...makePed('civ', i * 10, 0), type });
        expect(w.parts.has(-1), names(w).join()).toBe(false);
        expect(w.row).toHaveLength(ROW * 4);
        expect(w.row.every(Number.isFinite)).toBe(true);
      }
  });

  it('police, militaires et manifestants se reconnaissent', () => {
    const of = (type) => wear(makePed(type, 0, 0));
    expect(names(of('crs'))).toEqual(expect.arrayContaining(['helmet', 'vest', 'guards']));
    expect(of('crs')).toMatchObject({ carry: 'shield', glass: true });
    expect(names(of('raid'))).toContain('mask');
    expect(names(of('cop'))).toContain('cap');
    expect(of('mil').row[7]).toBe(TOP.camo);
    expect(of('cop').row[35]).toBe(MARK.police);
    const striker = wear({ ...makePed('manif', 0, 0), sign: 'MERGUEZ POUR TOUS' });
    expect(striker.carry).toBe('sign');
    expect(names(striker)).toContain('pole');
  });

  it('chaque tenue du joueur est différente, béret compris', () => {
    const rows = Object.values(LOOKS).map((l) => wear({ type: 'player', skin: '#f1c9a5', ...l }));
    expect(new Set(rows.map((w) => w.row.join())).size).toBe(rows.length);
    expect(names(wear({ type: 'player', ...LOOKS.mariniere }))).toContain('beret');
  });

  it('un même passant garde la même tenue partout, un casque remplace la coiffe', () => {
    const p = { ...makePed('civ', 0, 0), hat: 'beret' };
    expect(wear({ ...p })).toEqual(wear({ ...p }));
    const rider = names(wear({ ...p, helmet: '#c0392b' }));
    expect(rider).toContain('crash');
    expect(rider).not.toContain('beret');
  });
});
