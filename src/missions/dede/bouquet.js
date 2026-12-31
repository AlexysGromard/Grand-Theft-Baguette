// Fusées des artifices de Dédé. Le contexte de mission n'a pas de quoi en tirer : on les pousse dans S.fw, que la
// simulation fait monter et éclater, et que le serveur envoie aux joueurs proches (net/fx.js).
import { S } from '../../core/state.js';
import { rand, rnd } from '../../core/utils.js';

const TRAIL = { r: 1, g: 0.75, b: 0.35 };

/** n fusées qui partent autour de (x, y), dispersées sur `spread` unités. */
export function bouquet(at, n = 1, spread = 24) {
  for (let i = 0; i < n; i++)
    S.fw.push({
      x: at.x + rand(-spread, spread),
      y: at.y + rand(-spread, spread),
      z: 24,
      vx: rand(-0.8, 0.8),
      vy: rand(-0.8, 0.8),
      vz: rand(6.5, 8.5),
      fuse: Math.round(rand(35, 70)),
      ci: Math.floor(rnd() * 6),
      si: Math.floor(rnd() * 8),
      col: TRAIL,
    });
}
