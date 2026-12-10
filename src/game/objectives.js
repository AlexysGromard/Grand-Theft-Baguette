// Objectifs, messages à l'écran et radars (flash).
import { sfxFor } from '../core/sfx.js';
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
  { id: 'vtc', t: 'Termine une course VTC (Pôle Boulot)', r: 100 },
  { id: 'convoi', t: 'Livre une voiture de luxe sur commande', r: 300 },
  { id: 'course', t: 'Gagne une course de rue', r: 200 },
  { id: 'fourgon', t: 'Braque un fourgon blindé', r: 500 },
  { id: 'joconde', t: 'Vole la Joconde au musée', r: 500 },
  { id: 'proprio', t: "Deviens propriétaire à l'agence immobilière", r: 200 },
];
/** Objectifs déjà faits par `pl` : OBJ pour le joueur local, sa propre liste pour un joueur du serveur. */
function doneBy(pl) {
  if (pl === player) return new Set(OBJ.filter((o) => o.done).map((o) => o.id));
  return (pl.objs ||= new Set());
}

function obj(id, pl = player) {
  const o = OBJ.find((o) => o.id === id);
  if (!o || doneBy(pl).has(id)) return;
  if (pl === player) o.done = true;
  else pl.objs.add(id);
  pl.money += o.r;
  toast(`✅ ${o.t} (+${o.r} €)`, pl);
  sfxFor(pl, 'coin');
  if (doneBy(pl).size === OBJ.length)
    bigMsg(
      'PARISIEN CERTIFIÉ',
      'Tous les objectifs sont faits. Tu râles déjà comme un pro.',
      '#7fe08a',
      300,
      pl,
    );
  if (pl === player) S.allDone = OBJ.every((o) => o.done);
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
  obj('flash', pl);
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

export { doneBy, OBJ, flashed, obj, permisVoided, toast };
