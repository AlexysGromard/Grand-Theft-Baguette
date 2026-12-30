// Messages à l'écran et radars (flash).
import { sfxFor } from '../core/sfx.js';
import { player } from '../core/state.js';
import { addWanted } from '../entities/player.js';

/** Message en bas de l'écran du joueur `pl` (le joueur local par défaut). */
function toast(s, pl = player) {
  pl.toasts.push({ s, t: 260 });
  if (pl.toasts.length > 5) pl.toasts.shift();
}
function bigMsg(t, s, c, d, pl = player) {
  pl.big = { t, s, c, life: d || 170, max: d || 170 };
}
function flashed(pl, kmh, lim) {
  const ex = kmh - lim,
    pts = ex < 20 ? 1 : ex < 30 ? 2 : ex < 40 ? 3 : ex < 50 ? 4 : 6,
    fine = ex < 50 ? 135 : 1500;
  const paid = Math.min(pl.money, fine);
  pl.money -= paid;
  if (paid > 0) pl.fine = paid; // la dernière amende, qu'on peut contester à la préfecture
  pl.permis = Math.max(0, pl.permis - pts);
  pl.flash = 1;
  sfxFor(pl, 'flash');
  bigMsg(
    '📸 FLASHÉ !',
    `${Math.round(kmh)} km/h au lieu de ${lim} — −${pts} pt${pts > 1 ? 's' : ''}, −${fine} €`,
    '#fff',
    150,
    pl,
  );
  if (pl.permis <= 0) {
    pl.permis = 12;
    pl.voidT = 78; // l'annonce suit le flash, ~1,3 s plus tard (temps de jeu : voir permisVoided)
  }
}
/** Permis annulé par le dernier flash : annonce et police, une fois le message du radar lu. */
function permisVoided(pl, dt) {
  if (!(pl.voidT > 0) || (pl.voidT -= dt) > 0) return;
  bigMsg(
    'PERMIS ANNULÉ',
    'Conduite sans permis : les flics arrivent. (Tu repasseras le code en ligne.)',
    '#ef4135',
    200,
    pl,
  );
  addWanted(pl, 1, 'Conduite sans permis !', 2);
}

export { bigMsg, flashed, permisVoided, toast };
