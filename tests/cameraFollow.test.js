import { describe, expect, it } from 'vitest';
import { followStep, movementYaw } from '../src/game/cameraFollow.js';
import { PI, angDiff } from '../src/core/utils.js';

describe('followStep', () => {
  it('rapproche progressivement la caméra du cap visé', () => {
    let yaw = 0;
    yaw = followStep(yaw, 1, 1);
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(0.1); // progressif, pas instantané
    for (let i = 0; i < 600; i++) yaw = followStep(yaw, 1, 1);
    expect(yaw).toBeCloseTo(1, 3);
  });

  it('prend le chemin le plus court en passant par ±π', () => {
    const yaw = followStep(PI - 0.1, -PI + 0.1, 1); // 0,2 rad d'écart en passant par π
    expect(yaw).toBeGreaterThan(PI - 0.1);
  });
});

describe('movementYaw', () => {
  it('fige le repère tant que les mêmes touches restent enfoncées', () => {
    const frame = { yaw: 0, keys: '' };
    expect(movementYaw(frame, '-1,0', 0.5, false)).toBe(0.5);
    expect(movementYaw(frame, '-1,0', 2, false)).toBe(0.5); // la caméra a tourné, le repère non
  });

  it('reprend le cap de la caméra quand les touches changent', () => {
    const frame = { yaw: 0, keys: '' };
    movementYaw(frame, '1,0', 0.5, false);
    expect(movementYaw(frame, '1,1', 2, false)).toBe(2);
  });

  it('suit la caméra en direct en visée ou à la souris', () => {
    const frame = { yaw: 0, keys: '' };
    movementYaw(frame, '1,0', 0.5, false);
    expect(movementYaw(frame, '1,0', 2, true)).toBe(2);
  });
});

/**
 * Simule « maintenir S » (reculer, vers la caméra) avec l'auto-suivi : même logique que player.js
 * (le personnage se tourne vers sa direction de marche) et view.js (la caméra suit le personnage).
 */
function holdBackward(latched, frames = 360) {
  const frame = { yaw: 0, keys: '' };
  let camYaw = 0,
    playerA = 0;
  const dirs = [];
  for (let i = 0; i < frames; i++) {
    const ref = movementYaw(frame, '-1,0', camYaw, !latched);
    const dir = ref + PI; // reculer = sens opposé au repère
    dirs.push(dir);
    playerA += angDiff(playerA, dir) * 0.25;
    camYaw = followStep(camYaw, playerA, 1);
  }
  return { dirs, camYaw, playerA };
}

describe('auto-suivi en maintenant « reculer »', () => {
  it('le personnage court tout droit et la caméra repasse dans son dos', () => {
    const { dirs, camYaw, playerA } = holdBackward(true);
    for (const d of dirs) expect(Math.abs(angDiff(d, dirs[0]))).toBeLessThan(1e-9); // ligne droite
    expect(Math.abs(angDiff(camYaw, playerA))).toBeLessThan(0.05); // caméra derrière lui
  });

  it('sans repère figé, il tournerait en rond (régression)', () => {
    const { dirs } = holdBackward(false);
    const turned = Math.abs(angDiff(dirs.at(-1), dirs[0]));
    expect(turned).toBeGreaterThan(1); // la direction de marche dérive de plus d'un radian
  });
});
