// Dangers entendus dans la ville (coups de feu, bagarres, explosions) : passants et pigeons y réagissent.
// Plusieurs à la fois et d'où qu'ils viennent (joueurs, police), pour qu'un tir n'en efface pas un autre.
import { S } from '../core/state.js';
import { hyp } from '../core/utils.js';

const LIFE = 30; // ~0,5 s : le temps qu'un passant proche réagisse au bruit
const MAX = 32;
const SHOT = 380, // ~27 m
  FIGHT = 150,
  BLAST = 650;

function alarm(x, y, r = SHOT) {
  S.dangers.push({ x, y, r, t: S.time });
  if (S.dangers.length > MAX) S.dangers.shift();
}

function updDangers() {
  if (S.dangers.length && S.time - S.dangers[0].t > LIFE)
    S.dangers = S.dangers.filter((d) => S.time - d.t <= LIFE);
}

/** Le danger le plus proche entendu depuis (x, y) : { x, y, dist }, ou null. r : portée imposée. */
function dangerNear(x, y, r = 0) {
  let best = null;
  for (const d of S.dangers) {
    if (S.time - d.t > LIFE) continue;
    const k = hyp(d.x - x, d.y - y);
    if (k < (r || d.r) && (!best || k < best.dist)) best = { x: d.x, y: d.y, dist: k };
  }
  return best;
}

export { BLAST, FIGHT, SHOT, alarm, dangerNear, updDangers };
