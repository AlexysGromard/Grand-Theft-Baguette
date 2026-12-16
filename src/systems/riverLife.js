// La vie des quais bas : pêcheurs, boulistes, vacanciers de Paname Plages et clients des guinguettes.
// Chacun a sa place dans world/berges.js ; entities/peds.js les fait réagir.
import { S } from '../core/state.js';
import { makePed } from '../entities/peds.js';
import { FOLK } from '../world/berges.js';
import { QUAY_WALKS } from '../world/quais.js';

const NEAR = 1200, // on les fait vivre dans ce rayon autour d'un joueur
  FAR = 700, // une place libérée n'est reprise que hors de vue...
  REST = 60 * 180; // ... ou au bout de trois minutes
const left = new Map(); // dernière fois que chaque place a été vue occupée
let timer = 0;

/** Promenade d'où l'on rejoint une place : celle de son quai, au plus près. */
function walkOf(f) {
  const gap = ({ pr }) => Math.max(0, pr.x0 - f.x, f.x - pr.x1) + Math.max(0, pr.y0 - f.y, f.y - pr.y1);
  return QUAY_WALKS.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}
/** nearestDist(x, y) : distance au joueur le plus proche. */
function updRiverLife(dt, nearestDist) {
  timer -= dt;
  if (timer > 0) return;
  timer = 30;
  const day = S.clock > 8.5 && S.clock < 21;
  for (const f of FOLK) {
    const d = nearestDist(f.x, f.y);
    if (d > NEAR) continue;
    if (S.peds.some((p) => p.spot === f)) {
      left.set(f, S.time);
      continue;
    }
    if (f.day && !day) continue;
    const since = S.time - (left.get(f) ?? -Infinity);
    if (d < FAR && since >= 0 && since < REST) continue;
    const p = makePed('civ', f.x, f.y);
    Object.assign(p, { folk: f, spot: f, blk: walkOf(f), low: true, a: f.a, state: f.pose, moving: false });
    Object.assign(p, { acc: null, baguette: false, rod: f.rod });
    S.peds.push(p);
    left.set(f, S.time);
  }
}

export { updRiverLife };
