// Livraisons du grec : une course commandée à la boutique, payée si on arrive à temps.
import { sfxFor } from '../core/sfx.js';
import { posOf } from '../core/state.js';
import { hyp, rand, ri } from '../core/utils.js';
import { obj, toast } from '../game/objectives.js';
import { landBlocks, perimPos } from '../world/city.js';
import { popText } from './effects.js';

function startJob(pl) {
  const P = posOf(pl);
  for (let t = 0; t < 60; t++) {
    const b = landBlocks[ri(0, landBlocks.length - 1)],
      q = perimPos(b.pr, rand(0, b.pr.P)),
      d = hyp(q[0] - P.x, q[1] - P.y);
    if (d < 700) continue;
    pl.job = {
      x: q[0],
      y: q[1],
      t: Math.round(d / 2.6 + 900),
      reward: Math.round(40 + d * 0.12),
      name: b.name,
    };
    return;
  }
}
function updJob(pl, dt) {
  const j = pl.job;
  if (!j || pl.over) return;
  j.t -= dt;
  const P = posOf(pl);
  if (hyp(j.x - P.x, j.y - P.y) < 40) {
    const bonus = Math.round(j.t / 60) * 2;
    pl.money += j.reward + bonus;
    popText(j.x, j.y - 16, `+${j.reward + bonus} €`, '#7fe08a', 22);
    toast(`🛵 Livré à ${j.name} ! ${j.reward} € + ${bonus} € de pourboire`, pl);
    sfxFor(pl, 'coin');
    obj('livraison', pl);
    pl.job = null;
    pl.jobs++;
  } else if (j.t <= 0) {
    toast('🥶 Trop tard, le grec est froid. Client furieux, pas de paie.', pl);
    pl.job = null;
  }
}

export { startJob, updJob };
