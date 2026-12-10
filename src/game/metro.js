// Trajet en métro (pur : joué en solo sur le joueur local, en ligne par le serveur). Le plan est dans ui/bigmap.js.
import { sfxFor } from '../core/sfx.js';
import { S } from '../core/state.js';
import { fmt, pick } from '../core/utils.js';
import { nearDoor } from '../entities/player.js';
import { priceTTC, r2, tvaRate } from '../systems/fisc.js';
import { pay, spendable } from '../systems/payment.js';
import { metroRoute } from '../world/metro.js';
import { STATIONS } from '../world/props.js';
import { addActions } from './actions.js';
import { toast } from './objectives.js';

const METRO_HT = 2.27; // ticket t+ à 2,50 € TTC (TVA transport 10 %)
const METRO_SAY = [
  'Accident de voyageur à la station précédente. Tu arrives quand même.',
  'Un musicien a joué tout le trajet. Tu as donné une pièce, par lassitude.',
  "Ça sentait la frite dans le wagon. Personne n'a avoué.",
  'Tu as fait le trajet debout, le nez sous une aisselle. Bienvenue.',
  'Contrôleurs à la sortie. Heureusement, tu avais un ticket.',
  "« En raison d'un colis suspect, le trafic est interrompu. » Ah non, ça repart.",
];
const ticket = () => priceTTC(METRO_HT, tvaRate('metro'));
const legsText = (r) =>
  r.legs.map((l, i) => `${i ? 'puis ligne' : 'Ligne'} ${l.line} jusqu'à ${l.to}`).join(', ');

/** Le temps passe pour un joueur seul ; en ligne l'heure est commune à toute la ville, elle ne saute pas. */
function passTime(h) {
  if (S.players.length <= 1) S.clock += h;
}

/** Trajet depuis la station où se tient `pl` jusqu'à STATIONS[to]. Renvoie la position d'arrivée, ou null. */
function ride(pl, to) {
  const from = nearDoor(pl),
    dest = STATIONS[to];
  if (from?.kind !== 'metro' || dest.station === from.station) return null;
  if (S.event?.metro === false) return null;
  const r = metroRoute(from.station, dest.station),
    c = ticket();
  if (spendable(pl, 'metro') < c.ttc) {
    toast('🚇 Pas de quoi payer un ticket. Et sauter le tourniquet devant les contrôleurs, non.', pl);
    return null;
  }
  pay(pl, 'metro', c.ttc);
  pl.fisc.tva = r2(pl.fisc.tva + c.tva);
  pl.x = dest.dx;
  pl.y = dest.dy;
  passTime((r.stops * 2) / 60 + (S.event?.metroSlow ? 1 : 0)); // deux minutes par arrêt ; update.js passe au jour suivant
  if (S.event?.metroSlow)
    toast(
      "🎫 Contrôle en grève du zèle : ticket, carte d'identité, justificatif de domicile. Une heure de perdue.",
      pl,
    );
  sfxFor(pl, 'coin');
  toast(
    `🚇 ${legsText(r)} : arrivée à ${dest.station}, ${r.stops} arrêt${r.stops > 1 ? 's' : ''}, ${fmt(c.ttc)} €. ${pick(METRO_SAY)}`,
    pl,
  );
  return { x: pl.x, y: pl.y };
}

addActions({
  metro: {
    ok: (v) => Number.isInteger(v) && v >= 0 && v < STATIONS.length,
    run: (pl, v) => (pl.car ? null : ride(pl, v)),
  },
});

export { legsText, passTime, ticket };
