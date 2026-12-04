// Petites scènes de la vie parisienne : trottinettes, péage des gilets jaunes, vendeur de bières sur les quais.
import { sfxCoin, sfxThump } from '../audio/audio.js';
import { K, S, player, pp } from '../core/state.js';
import { hyp, pick } from '../core/utils.js';
import { drink } from '../systems/drunk.js';
import { ETOILE_C, RO } from '../world/etoile.js';
import { QUAY_WALKS } from '../world/quais.js';
import { toast } from './objectives.js';

const MIN = 3600;
const last = { x: 0, y: 0 };
let inToll = false,
  vendorT = 0, // temps avant le prochain vendeur à la sauvette
  offer = 0; // offre en cours (images restantes)

function updCliches(dt) {
  const P = pp(),
    moved = hyp(P.x - last.x, P.y - last.y) / Math.max(dt, 0.01);
  last.x = P.x;
  last.y = P.y;
  const ev = S.event;

  // trottinettes couchées sur le trottoir : en courant, on finit par en prendre une
  if (ev?.trip && !player.car && moved > 2.4 && moved < 40 && Math.random() < 0.004 * dt) {
    player.hp = Math.max(1, player.hp - 6);
    S.shake = Math.max(S.shake, 6);
    sfxThump(0.5);
    toast(
      pick([
        "🛴 Tu t'étales sur une trottinette garée en travers du trottoir. -6 PV.",
        '🛴 Une trottinette en libre-service te fauche les chevilles. Elle est à 12 % de batterie.',
      ]),
    );
  }

  // péage solidaire au rond-point de l'Étoile
  const c = player.car,
    inside = !!c && hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) < RO;
  if (ev?.toll && inside && !inToll) {
    const n = Math.min(ev.toll, Math.max(0, player.money));
    player.money -= n;
    toast(
      n
        ? `🦺 Péage solidaire : -${n} € « pour la cause ». On te souhaite bonne route.`
        : '🦺 Pas un sou ? Les gilets jaunes te laissent passer en râlant.',
    );
  }
  inToll = inside;

  // quais de Seine : un vendeur à la sauvette passe de temps en temps
  const onQuay =
    !player.car &&
    QUAY_WALKS.some(({ pr }) => P.x > pr.x0 && P.x < pr.x1 && P.y > pr.y0 - 18 && P.y < pr.y1 + 18);
  if (offer > 0) {
    offer -= dt;
    if (K.KeyB && onQuay) {
      offer = 0;
      if (player.money < 3) toast("🍺 « T'as même pas 3 balles ? » Le vendeur repart, vexé.");
      else {
        player.money -= 3;
        drink(player.drunk, 1);
        sfxCoin();
        toast('🍺 Canette tiède à 3 €, en liquide, sans ticket. Pique-nique sur les quais réussi.');
      }
    }
  } else if (onQuay && (vendorT -= dt) <= 0) {
    vendorT = (1 + Math.random()) * MIN;
    offer = 8 * 60;
    toast('🍺 « Bière, bière fraîche, 3 € ! » Un vendeur à la sauvette passe sur les quais. (B : acheter)');
  }
}

export { updCliches };
