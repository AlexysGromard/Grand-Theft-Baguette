// Objets à ramasser : billets, merguez, munitions.
import { sfxCoin } from '../audio/audio.js';
import { S, player, pp } from '../core/state.js';
import { rand, ri } from '../core/utils.js';
import { heal } from '../entities/player.js';
import { popText } from './effects.js';
import { blocks, perimPos } from '../world/city.js';
import { NB } from '../world/layout.js';

/* pickups */
function spawnPickup(x, y, kind, v) {
  S.pickups.push({ x, y, kind, v, t: Math.random() * 10, life: kind === 'world' ? 1e9 : 1800 });
}
function spawnWorldCash() {
  const b = blocks[ri(0, NB - 1)][ri(0, NB - 1)],
    q = perimPos(b.pr, rand(0, b.pr.P));
  const big = Math.random() < 0.1;
  S.pickups.push({
    x: q[0],
    y: q[1],
    kind: 'cash',
    v: big ? ri(150, 300) : ri(15, 50),
    t: Math.random() * 10,
    life: 1e9,
    world: true,
  });
}
function updPickups(dt) {
  const P = pp(),
    r = player.car ? 30 : 20;
  for (const k of S.pickups) {
    k.t += dt;
    k.life -= dt;
    if (!S.over && Math.abs(k.x - P.x) < r && Math.abs(k.y - P.y) < r) {
      k.life = 0;
      if (k.kind === 'cash') {
        player.money += k.v;
        popText(k.x, k.y - 10, `+${k.v} €`, '#7fe08a');
        sfxCoin();
      } else if (k.kind === 'merguez') {
        heal(15);
        popText(k.x, k.y - 10, 'Merguez ! +15 PV', '#ffb26b');
        sfxCoin();
      } else if (k.kind === 'ammo') {
        if (player.owned.pistol) {
          player.ammo.pistol += k.v;
          popText(k.x, k.y - 10, `+${k.v} balles`, '#ffd93b');
        } else {
          player.money += 10;
          popText(k.x, k.y - 10, '+10 €', '#7fe08a');
        }
        sfxCoin();
      }
    }
  }
  S.pickups = S.pickups.filter((k) => k.life > 0);
}

export { spawnPickup, spawnWorldCash, updPickups };
