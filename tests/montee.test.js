// Monter en voiture et en descendre : chemin jusqu'à la portière, ordre des gestes, pose assise (modules purs).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODELS } from '../src/entities/vehicles.js';
import { boardAt, boardPlan, leaveAt, onDoor, runOff, spotOf } from '../src/render/three/boarding.js';
import { makeHands, steer } from '../src/render/three/hands.js';
import { animate, makeBody, makeSettled, ride, settle } from '../src/render/three/motion.js';
import { openPeople } from '../src/render/three/rig.js';
import { doorOf } from '../src/render/three/vehicleModels.js';

const size = MODELS.clio,
  door = doorOf('clio', size),
  from = (x, z) => ({ x, z, a: 0 });
/** Toutes les images d'une montée. */
function film(plan, thief) {
  const out = [];
  for (let t = 0; t < 300; t++) {
    out.push(boardAt(plan, t, thief));
    if (out.at(-1).done) return out;
  }
  throw new Error('montée sans fin');
}

describe('montée en voiture', () => {
  it('dure à peu près une seconde, un peu plus s’il faut faire le tour ou sortir le conducteur', () => {
    expect(film(boardPlan(from(0, -30), door, size)).length).toBeLessThan(65);
    expect(film(boardPlan(from(0, 30), door, size)).length).toBeLessThan(90);
    expect(film(boardPlan(from(0, -30), door, size), true).length).toBeLessThan(95);
  });

  it('on ne traverse pas la voiture, d’où que l’on vienne', () => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI,
        plan = boardPlan(from(Math.cos(a) * 50, Math.sin(a) * 34), door, size);
      for (const s of film(plan))
        if (s.sit === 0) expect(Math.abs(s.x) < size.l / 2 && Math.abs(s.z) < size.w / 2, `${i}`).toBe(false);
    }
  });

  it('la portière est ouverte pendant qu’on s’assoit, fermée à la fin ; le conducteur sort avant', () => {
    for (const thief of [false, true]) {
      const all = film(boardPlan(from(0, -30), door, size), thief);
      for (const s of all) if (s.sit > 0.15 && s.sit < 0.85) expect(s.door).toBeGreaterThan(0.8);
      for (const s of all) if (s.sit > 0.3) expect(s.owner).toBeLessThan(0.05);
      expect(all[0].door).toBe(0);
      expect(all.at(-1)).toMatchObject({ door: 0, sit: 1, owner: 0 });
    }
  });

  it('on descend portière ouverte, elle se referme derrière', () => {
    let t = 0;
    for (; !leaveAt(t).done; t++) {
      const { sit, door } = leaveAt(t);
      if (sit > 0.15 && sit < 0.85) expect(door).toBeGreaterThan(0.8);
    }
    expect(t).toBeLessThan(45);
    expect(leaveAt(t)).toMatchObject({ sit: 0, door: 0, stay: 0 });
    expect(runOff(0, 40).stay).toBe(1);
    expect(runOff(30, 40)).toMatchObject({ stay: 0, done: true });
  });

  it('la poignée suit la portière vers le dehors, celui qui l’ouvre est à portée de bras', () => {
    for (const k in MODELS) {
      const d = doorOf(k, MODELS[k]);
      if (d.kind !== 'swing' || d.sill > 20) continue; // la trappe du char est sur son toit
      const open = onDoor(d, d.handle, 1),
        [x, z] = spotOf(d);
      expect(open[2] * d.side, k).toBeGreaterThan(d.handle[2] * d.side + 3);
      expect(Math.hypot(x - d.handle[0], z - d.handle[2]), k).toBeLessThan(9);
    }
  });

  it('de debout à assis, le corps passe sans à-coup et finit sur le siège', () => {
    const bytes = readFileSync('public/people/people.bin'),
      rig = openPeople(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)),
      b = makeBody(rig, 'm', 0.3),
      s = makeBody(rig, 'm', 0.3),
      out = makeSettled(rig),
      hands = makeHands(),
      seat = { seat: [-3, 6], bars: [3, 11, 1.7], pegs: [5.5, 4.6, 1.7], lean: -0.3 };
    let before = null;
    for (let i = 0; i <= 40; i++) {
      animate(rig, b, { x: 0, y: 0, a: 0 }, { moving: false, size: 1 }, 1);
      steer(hands, seat.bars);
      ride(rig, s, seat, hands, 1);
      settle(rig, out, b, { x: -1, y: 0, z: -18, a: Math.PI / 2 }, s, -5, i / 40, { duck: 1 });
      const P = Array.from(out.pose.P.subarray(0, rig.bones.length * 3));
      expect(P.every(Number.isFinite)).toBe(true);
      if (before)
        for (const [j, v] of P.entries())
          expect(Math.abs(v - before[j]), `${rig.bones[Math.floor(j / 3)]} ${i}`).toBeLessThan(2.5);
      before = P;
    }
    expect(before[0]).toBeCloseTo(s.pose.P[0], 1);
    expect(before[2]).toBeCloseTo(s.pose.P[2] - 5, 1);
  });
});
