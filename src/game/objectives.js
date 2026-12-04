// Objectifs, messages à l'écran et radars (flash).
import { sfxCoin, sfxFlash } from '../audio/audio.js';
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
function obj(id) {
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
function toast(s) {
  S.toasts.push({ s, t: 260 });
  if (S.toasts.length > 5) S.toasts.shift();
}
function bigMsg(t, s, c, d) {
  S.big = { t, s, c, life: d || 170, max: d || 170 };
}
function flashed(kmh, lim) {
  const ex = kmh - lim,
    pts = ex < 20 ? 1 : ex < 30 ? 2 : ex < 40 ? 3 : ex < 50 ? 4 : 6,
    fine = ex < 50 ? 135 : 1500;
  const paid = Math.min(player.money, fine);
  player.money -= paid;
  player.permis = Math.max(0, player.permis - pts);
  S.flash = 1;
  sfxFlash();
  bigMsg(
    '📸 FLASHÉ !',
    `${Math.round(kmh)} km/h au lieu de ${lim} — −${pts} pt${pts > 1 ? 's' : ''}, −${fine} €`,
    '#fff',
    150,
  );
  obj('flash');
  if (player.permis <= 0) {
    player.permis = 12;
    setTimeout(() => {
      bigMsg(
        'PERMIS ANNULÉ',
        'Conduite sans permis : les flics arrivent. (Tu repasseras le code en ligne.)',
        '#ef4135',
        200,
      );
      if (S.wanted < 2) addWanted(2 - S.wanted, 'Conduite sans permis !');
    }, 1300);
  }
}

export { OBJ, flashed, obj, toast };
