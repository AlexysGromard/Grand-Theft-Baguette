// Objets à ramasser : billets, merguez, munitions.
import { sfxFor } from '../core/sfx.js';
import { S, nextId, posOf } from '../core/state.js';
import { rand, ri, rnd } from '../core/utils.js';
import { heal } from '../entities/player.js';
import { AMMO_MAX } from '../game/saveFormat.js';
import { popText } from './effects.js';
import { landBlocks, perimPos } from '../world/city.js';

/* pickups */
function spawnPickup(x, y, kind, v) {
  S.pickups.push({ id: nextId(), x, y, kind, v, t: rnd() * 10, life: kind === 'world' ? 1e9 : 1800 });
}
function spawnWorldCash() {
  const b = landBlocks[ri(0, landBlocks.length - 1)],
    q = perimPos(b.pr, rand(0, b.pr.P));
  const big = rnd() < 0.1;
  S.pickups.push({
    id: nextId(),
    x: q[0],
    y: q[1],
    kind: 'cash',
    v: big ? ri(150, 300) : ri(15, 50),
    t: rnd() * 10,
    life: 1e9,
    world: true,
  });
}
/** Joueur en jeu assez près de l'objet pour le ramasser, ou null. */
function collector(k) {
  for (const pl of S.players) {
    const P = posOf(pl),
      r = pl.car ? 30 : 20;
    if (!pl.over && Math.abs(k.x - P.x) < r && Math.abs(k.y - P.y) < r) return pl;
  }
  return null;
}
function updPickups(dt) {
  for (const k of S.pickups) {
    k.t += dt;
    k.life -= dt;
    const pl = collector(k);
    if (pl) {
      k.life = 0;
      if (!pl.car) pl.pickN = (pl.pickN || 0) + 1; // le geste de se baisser
      if (k.kind === 'cash') {
        pl.money += k.v;
        popText(k.x, k.y - 10, `+${k.v} €`, '#7fe08a');
        sfxFor(pl, 'coin');
      } else if (k.kind === 'merguez') {
        heal(pl, 15);
        popText(k.x, k.y - 10, 'Merguez ! +15 PV', '#ffb26b');
        sfxFor(pl, 'coin');
      } else if (k.kind === 'ammo') {
        if (pl.owned.pistol) {
          pl.ammo.pistol = Math.min(AMMO_MAX, pl.ammo.pistol + k.v);
          popText(k.x, k.y - 10, `+${k.v} balles`, '#ffd93b');
        } else {
          pl.money += 10;
          popText(k.x, k.y - 10, '+10 €', '#7fe08a');
        }
        sfxFor(pl, 'coin');
      }
    }
  }
  S.pickups = S.pickups.filter((k) => k.life > 0);
}

export { spawnPickup, spawnWorldCash, updPickups };
