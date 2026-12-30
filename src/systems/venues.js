// Monuments qui se visitent (Notre-Dame, le Louvre) : portes entre la ville et l'intérieur, silence de rigueur, et
// visiteurs. Les plans sont dans world/ ; la vie de chaque lieu dans cathedral.js et museum.js.
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { hyp, pick, rand, rnd } from '../core/utils.js';
import { makePed } from '../entities/peds.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import { LOUVRE, blocks, perimPos } from '../world/city.js';
import { venueAt } from '../world/interiors.js';
import * as LV from '../world/louvre.js';
import { NIGHT } from '../world/louvreHeist.js';
import * as ND from '../world/notredame.js';

const nd = blocks.flat().find((b) => b.type === 'notredame').nd;
const PARVIS = { x: nd.fx - 46, y: nd.cz, a: Math.PI };

/**
 * exit : où l'on réapparaît en ville (sauvegarde, cartes). doors : id, place (x, y), to : où elle mène, hint : ce
 * que dit la touche E, inside : elle s'ouvre de l'intérieur, enter : on entre dans le monument.
 */
const VENUES = {
  notredame: {
    exit: PARVIS,
    closed: '⛪ Porte close : messe en cours. Revenez sans les gyrophares.',
    welcome: '⛪ Bienvenue à Notre-Dame de Paris. Armes rangées, voix basse.',
    hush: ['🤫 Chut ! On est dans une cathédrale.', '🤫 Pas de ça ici.', '🤫 Rangez-moi ça.'],
    doors: [
      { id: 'in', x: nd.fx - 12, y: nd.cz, to: ND.ARRIVAL, enter: true, hint: 'E - Entrer dans Notre-Dame' },
      { id: 'out', ...ND.DOOR, to: PARVIS, inside: true, hint: 'E - Sortir sur le parvis' },
    ],
  },
  louvre: {
    exit: LOUVRE.exit,
    closed: '🖼️ Plan Vigipirate : la pyramide est fermée. Revenez sans les gyrophares.',
    welcome: "🖼️ Bienvenue au Louvre. La Joconde, c'est tout droit, puis à gauche.",
    hush: [
      '🤫 On ne touche pas aux œuvres !',
      '🤫 Pas de ça au musée.',
      "🤫 Rangez-moi ça, c'est du Louis XV.",
    ],
    doors: [
      { id: 'louvre:in', ...LOUVRE.entry, to: LV.ARRIVAL, enter: true, hint: 'E - Entrer au Louvre' },
      { id: 'louvre:out', ...LV.DOOR, to: LOUVRE.exit, inside: true, hint: 'E - Remonter dans la cour' },
      {
        id: 'louvre:service',
        ...LV.SERVICE_DOOR,
        to: LOUVRE.service,
        inside: true,
        hint: 'E - Sortie de service, côté quai',
      },
    ],
  },
};
const DOORS = Object.entries(VENUES).flatMap(([venue, v]) => v.doors.map((d) => ({ ...d, venue })));
const REACH = 46;

/** Porte de monument devant laquelle se tient le joueur, ou null. */
function doorAt(pl) {
  if (pl.car || pl.over || pl.low) return null;
  const P = posOf(pl),
    here = venueAt(P.x, P.y)?.id;
  return (
    DOORS.find(
      (d) =>
        (d.inside ? here === d.venue : !here) &&
        Math.abs(P.x - d.x) < REACH &&
        hyp(P.x - d.x, P.y - d.y) < REACH,
    ) || null
  );
}
/** Son identifiant ('in', 'out', 'louvre:in'...), ou null. */
const portalOf = (pl) => doorAt(pl)?.id ?? null;

/** Passe la porte : renvoie la nouvelle position, ou null si on ne peut pas. */
function crossPortal(pl) {
  const d = doorAt(pl);
  if (!d) return null;
  const v = VENUES[d.venue];
  if (d.enter && d.venue === 'louvre' && S.thief) {
    toast('🌙 Le Louvre est fermé pour la nuit.', pl);
    return null;
  }
  if (d.enter && pl.wanted > 0) {
    toast(v.closed, pl);
    return null;
  }
  const { x, y, a } = d.to;
  Object.assign(pl, { x, y, a, low: false, kx: 0, ky: 0 });
  if (d.enter) toast(v.welcome, pl);
  sfxFor(pl, 'thud', 0.6);
  return { x, y, a };
}

/** Où réapparaître en ville pour qui est à pied en (x, y) dans un monument, sinon null. */
const venueExit = (x, y) => VENUES[venueAt(x, y)?.id]?.exit ?? null;

/** Tirer ou frapper dans un monument : refusé, avec un rappel à l'ordre de temps en temps. */
function hushed(pl) {
  const v = !pl.car && VENUES[venueAt(pl.x, pl.y)?.id];
  if (!v || pl.heist?.step === NIGHT) return false; // pendant son casse, le voleur se bat
  if (!pl.hushT || S.time > pl.hushT) {
    toast(pick(v.hush), pl);
    pl.hushT = S.time + 240;
  }
  return true;
}

/** Joueurs présents dans le monument `id`. */
const guests = (id) => S.players.filter((pl) => !pl.over && !pl.car && venueAt(pl.x, pl.y)?.id === id);

/** Visiteur qui suit une des promenades ; tag : à quel monument il appartient. */
function stroller(walks, tag) {
  const w = pick(walks),
    s = rand(0, w.pr.P),
    [x, y] = perimPos(w.pr, s),
    p = makePed('civ', x, y);
  return Object.assign(p, { blk: w, s, dirS: rnd() < 0.5 ? 1 : -1, [tag]: true, spd: rand(0.4, 0.7) });
}

addActions({ portal: { run: (pl) => crossPortal(pl) } });

export { DOORS, crossPortal, doorAt, guests, hushed, portalOf, stroller, venueExit };
