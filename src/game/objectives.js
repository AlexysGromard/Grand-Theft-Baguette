// Messages à l'écran et radars (flash).
import { sfxFor } from '../core/sfx.js';
import { player } from '../core/state.js';

/** Message en bas de l'écran du joueur `pl` (le joueur local par défaut). */
function toast(s, pl = player) {
  pl.toasts.push({ s, t: 260 });
  if (pl.toasts.length > 5) pl.toasts.shift();
}
function bigMsg(t, s, c, d, pl = player) {
  pl.big = { t, s, c, life: d || 170, max: d || 170 };
}
function flashed(pl, kmh, lim) {
  const fine = kmh - lim < 50 ? 135 : 1500;
  const paid = Math.min(pl.money, fine);
  pl.money -= paid;
  if (paid > 0) pl.fine = paid; // la dernière amende, qu'on peut contester à la préfecture
  pl.flash = 1;
  sfxFor(pl, 'flash');
  bigMsg('📸 FLASHÉ !', `${Math.round(kmh)} km/h au lieu de ${lim} : −${fine} €`, '#fff', 150, pl);
}

export { bigMsg, flashed, toast };
