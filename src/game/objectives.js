// Objectifs, messages à l'écran et radars (flash).
import { sfxCoin, sfxFor } from '../core/sfx.js';
import { S, player } from '../core/state.js';
import { addWanted } from '../entities/player.js';

/* objectifs, messages */
const OBJ = [
  { id: 'vol', t: "Vole une caisse (F près d'une voiture)", r: 50 },
  { id: 'baguette', t: 'Achète une baguette à la boulangerie', r: 30 },
  { id: 'manif', t: 'Trouve la manif place de la République', r: 50 },
  { id: 'flash', t: 'Fais-toi flasher par un radar 📸', r: 80 },
  { id: 'arme', t: "Achète un flingue à l'armurerie de la Cité", r: 100 },
  { id: 'w3', t: 'Atteins 3 gyrophares', r: 150 },
  { id: 'seme', t: 'Sème les flics (retour à 0 gyrophare)', r: 200 },
  { id: 'peinture', t: 'Repeins ta caisse au Garage du Rond-Point', r: 100 },
  { id: 'grec', t: 'Mange un grec-frites', r: 20 },
  { id: 'livraison', t: 'Fais une livraison pour le grec', r: 100 },
  { id: 'revente', t: 'Revends une caisse volée au garage', r: 100 },
];
// Les objectifs sont ceux du joueur local (solo) ; en ligne, chacun aura les siens (#69).
function obj(id, pl = player) {
  if (pl !== player) return;
  const o = OBJ.find((o) => o.id === id);
  if (!o || o.done) return;
  o.done = true;
  player.money += o.r;
  toast(`✅ ${o.t} (+${o.r} €)`);
  sfxCoin();
  if (!S.allDone && OBJ.every((o) => o.done)) {
    S.allDone = true;
    bigMsg('PARISIEN CERTIFIÉ', 'Tous les objectifs sont faits. Tu râles déjà comme un pro.', '#7fe08a', 300);
  }
}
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
  obj('flash', pl);
  if (pl.permis <= 0) {
    pl.permis = 12;
    setTimeout(() => {
      bigMsg(
        'PERMIS ANNULÉ',
        'Conduite sans permis : les flics arrivent. (Tu repasseras le code en ligne.)',
        '#ef4135',
        200,
        pl,
      );
      if (pl.wanted < 2) addWanted(pl, 2 - pl.wanted, 'Conduite sans permis !');
    }, 1300);
  }
}

export { OBJ, flashed, obj, toast };
