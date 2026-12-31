// Tutoriel « Premier jour à Paname » (pur : solo et serveur) : mettre le GPS sur Josiane, lui parler, lui acheter un
// croissant et le manger. pl.tuto est vrai une fois fini (sauvegardé) ; pl.tutoStep dit où on en est.
import { emit } from '../core/events.js';
import { sfxFor } from '../core/sfx.js';
import { hyp } from '../core/utils.js';
import { addActions } from '../game/actions.js';
import { bigMsg } from '../game/objectives.js';
import josiane from '../missions/josiane/index.js';
import { say } from '../missions/talk.js';
import { countOf, nextHeld } from './inventory.js';

const TUTO_REWARD = 100;
const TALK_R = 40;
const GPS_R = 260; // le repère du GPS se pose sur la chaussée voisine

/** Ce que Josiane peut faire pour le tutoriel à portée de touche E : { hint }, ou null. */
function tutoSpot(pl) {
  if (pl.tuto || pl.car || (pl.tutoStep !== 'gps' && pl.tutoStep !== 'talk')) return null;
  if (hyp(pl.x - josiane.at.x, pl.y - josiane.at.y) > TALK_R) return null;
  return { hint: 'E - Parler à Josiane' };
}
/** Le repère (x, y) du GPS vise-t-il Josiane ? */
const nearJosiane = (x, y) => hyp(x - josiane.at.x, y - josiane.at.y) < GPS_R;

/** Dernière étape : le croissant est en main ('bite'), R le sort ('draw'), sinon c'est la roue ('wheel'). */
const eatStep = (pl) => {
  if (pl.held === 'croissant') return 'bite';
  return !pl.held && nextHeld(pl) === 'croissant' ? 'draw' : 'wheel';
};

// la même numérotation que les missions : l'interface ne saute aucune réplique
const josianeSays = (pl, text) => say(pl, josiane, text);

function talk(pl) {
  if (!tutoSpot(pl)) return false;
  const has = countOf(pl, 'croissant') > 0;
  josianeSays(
    pl,
    has
      ? "T'as déjà un croissant ? Mange-le devant moi, que je voie ça."
      : "Toi, t'as rien avalé, ça se voit. Entre, prends un croissant. Et mange-le, pas comme les touristes.",
  );
  pl.tutoStep = has ? 'eat' : 'buy';
  pl.tutoAte = pl.ateN;
  return true;
}

function finish(pl) {
  pl.tuto = true;
  pl.tutoStep = '';
  pl.money += TUTO_REWARD;
  josianeSays(pl, "Voilà. Maintenant t'es d'ici. Reviens me voir, j'aurai du boulot.");
  bigMsg('BIENVENUE À PANAME', `Tutoriel terminé : +${TUTO_REWARD} €`, '#7fe08a', 220, pl);
  sfxFor(pl, 'coin');
  emit('progress', pl); // sauvegardé tout de suite
}

/** À chaque pas : le croissant acheté (ou avalé au comptoir) fait avancer. */
function updTutorial(pl) {
  if (pl.tuto) return;
  pl.tutoStep ||= 'gps';
  if (pl.tutoStep !== 'buy' && pl.tutoStep !== 'eat') return;
  if (pl.ateN !== pl.tutoAte && pl.ateId === 'croissant') return finish(pl);
  pl.tutoAte = pl.ateN;
  pl.tutoStep = countOf(pl, 'croissant') ? 'eat' : 'buy';
}

addActions({
  // le GPS est dans le navigateur : il signale qu'il vise Josiane
  tutoGps: {
    run: (pl) => {
      if (pl.tutoStep !== 'gps') return false;
      pl.tutoStep = 'talk';
      return true;
    },
  },
  tutoTalk: { run: talk },
});

export { TUTO_REWARD, eatStep, nearJosiane, tutoSpot, updTutorial };
