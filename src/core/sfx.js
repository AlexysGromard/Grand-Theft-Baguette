// Sons demandés par la simulation, joués par audio/audio.js s'il est chargé (navigateur uniquement).
import { emit } from './events.js';

const sound =
  (name) =>
  (...args) =>
    emit('sfx', name, args);

const sfxAlert = sound('alert'),
  sfxBeep = sound('beep'),
  sfxCoin = sound('coin'),
  sfxCrash = sound('crash'),
  sfxFlash = sound('flash'),
  sfxGun = sound('gun'),
  sfxHit = sound('hit'),
  sfxHonk = sound('honk'),
  sfxNoise = sound('noise'),
  sfxScrape = sound('scrape'),
  sfxShotgun = sound('shotgun'),
  sfxThump = sound('thump');

/** Son entendu seulement si l'auditeur (la caméra) est à moins de `range` du point (x, y). */
const sfxNear = (x, y, range, name, ...args) => emit('sfx', name, args, { x, y, range });

export {
  sfxAlert,
  sfxBeep,
  sfxCoin,
  sfxCrash,
  sfxFlash,
  sfxGun,
  sfxHit,
  sfxHonk,
  sfxNear,
  sfxNoise,
  sfxScrape,
  sfxShotgun,
  sfxThump,
};
