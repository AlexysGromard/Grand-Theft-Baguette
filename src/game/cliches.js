// Petites scènes de la vie parisienne : trottinettes, péage des gilets jaunes, vendeur de bières sur les quais.
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { hyp, pick, rnd } from '../core/utils.js';
import { addFood, roomRefusal } from '../systems/inventory.js';
import { ETOILE_C, RO } from '../world/etoile.js';
import { QUAY_WALKS } from '../world/quais.js';
import { addActions } from './actions.js';
import { toast } from './objectives.js';

const MIN = 3600;

const onQuay = (pl, P) =>
  !pl.car && QUAY_WALKS.some(({ pr }) => P.x > pr.x0 && P.x < pr.x1 && P.y > pr.y0 - 18 && P.y < pr.y1 + 18);

/** État des scènes propre à chaque joueur : position précédente, péage, vendeur. */
function scene(pl) {
  pl.cliche ||= { x: pl.x, y: pl.y, inToll: false, vendorT: 0, offer: 0 };
  return pl.cliche;
}

function updCliches(pl, dt) {
  const P = posOf(pl),
    k = scene(pl),
    moved = hyp(P.x - k.x, P.y - k.y) / Math.max(dt, 0.01);
  k.x = P.x;
  k.y = P.y;
  const ev = S.event;

  // trottinettes couchées sur le trottoir : en courant, on finit par en prendre une
  if (ev?.trip && !pl.car && moved > 2.4 && moved < 40 && rnd() < 0.004 * dt) {
    pl.hp = Math.max(1, pl.hp - 6);
    pl.shake = Math.max(pl.shake, 6);
    sfxFor(pl, 'thump', 0.5);
    toast(
      pick([
        "🛴 Tu t'étales sur une trottinette garée en travers du trottoir. -6 PV.",
        '🛴 Une trottinette en libre-service te fauche les chevilles. Elle est à 12 % de batterie.',
      ]),
      pl,
    );
  }

  // péage solidaire au rond-point de l'Étoile
  const c = pl.car,
    inside = !!c && hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) < RO;
  if (ev?.toll && inside && !k.inToll) {
    const n = Math.min(ev.toll, Math.max(0, pl.money));
    pl.money -= n;
    toast(
      n
        ? `🦺 Péage solidaire : -${n} € « pour la cause ». On te souhaite bonne route.`
        : '🦺 Pas un sou ? Les gilets jaunes te laissent passer en râlant.',
      pl,
    );
  }
  k.inToll = inside;

  // quais de Seine : un vendeur à la sauvette passe de temps en temps
  if (k.offer > 0) k.offer -= dt;
  else if (onQuay(pl, P) && (k.vendorT -= dt) <= 0) {
    k.vendorT = (1 + rnd()) * MIN;
    k.offer = 8 * 60;
    toast(
      '🍺 « Bière, bière fraîche, 3 € ! » Un vendeur à la sauvette passe sur les quais. (B : acheter)',
      pl,
    );
  }
}

/** Touche B : la canette du vendeur à la sauvette, s'il est encore là. Elle va dans le sac. */
function buyBeer(pl) {
  const k = scene(pl);
  if (k.offer <= 0 || !onQuay(pl, posOf(pl))) return;
  const full = roomRefusal(pl, 'biere');
  if (full) return void toast(`🍺 ${full}`, pl);
  k.offer = 0;
  if (pl.money < 3) toast("🍺 « T'as même pas 3 balles ? » Le vendeur repart, vexé.", pl);
  else {
    pl.money -= 3;
    addFood(pl, 'biere');
    sfxFor(pl, 'coin');
    toast('🍺 Canette tiède à 3 €, en liquide, sans ticket. Elle est dans ton sac.', pl);
  }
}

addActions({ beer: { run: (pl) => buyBeer(pl) } });

export { buyBeer, updCliches };
