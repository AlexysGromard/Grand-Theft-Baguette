// Déclenche les événements de systems/events.js : un toutes les 3 à 6 minutes de jeu.
import { sfxFor } from '../core/sfx.js';
import { S } from '../core/state.js';
import { rnd } from '../core/utils.js';
import { rollEvent } from '../systems/events.js';
import { toast } from './objectives.js';

const MIN = 3600;
let wait = 2 * MIN,
  lastId = null;

/** L'événement concerne toute la ville : chaque joueur est prévenu. */
function updEvents(dt) {
  if (S.event) {
    if ((S.event.left -= dt) > 0) return;
    for (const pl of S.players)
      toast(`${S.event.icon} Fin de l'épisode « ${S.event.name} ». Retour à la normale (parisienne).`, pl);
    S.event = null;
    return;
  }
  if ((wait -= dt) > 0) return;
  const ev = rollEvent(rnd, lastId);
  lastId = ev.id;
  wait = (3 + rnd() * 3) * MIN;
  S.event = { ...ev, left: ev.min * MIN };
  for (const pl of S.players) {
    if (ev.taxReset) pl.fisc.t = 0;
    sfxFor(pl, 'alert');
    toast(`${ev.icon} ${ev.text}`, pl);
  }
}

export { updEvents };
