// Déclenche les événements de systems/events.js : un toutes les 3 à 6 minutes de jeu.
import { sfxAlert } from '../audio/audio.js';
import { S, player } from '../core/state.js';
import { rollEvent } from '../systems/events.js';
import { toast } from './objectives.js';

const MIN = 3600;
let wait = 2 * MIN,
  lastId = null;

function updEvents(dt) {
  if (S.event) {
    if ((S.event.left -= dt) > 0) return;
    toast(`${S.event.icon} Fin de l'épisode « ${S.event.name} ». Retour à la normale (parisienne).`);
    S.event = null;
    return;
  }
  if ((wait -= dt) > 0) return;
  const ev = rollEvent(Math.random, lastId);
  lastId = ev.id;
  wait = (3 + Math.random() * 3) * MIN;
  S.event = { ...ev, left: ev.min * MIN };
  if (ev.taxReset) player.fisc.t = 0;
  sfxAlert();
  toast(`${ev.icon} ${ev.text}`);
}

export { updEvents };
