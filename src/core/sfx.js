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
/** Comme sfxNear, pour ce que chaque navigateur simule lui-même en ligne : le serveur ne l'envoie pas en double. */
const sfxLocal = (x, y, range, name, ...args) => emit('sfx', name, args, { x, y, range, own: true });
/** Son qui ne concerne que le joueur `pl` (alerte, pièce ramassée...), où qu'il soit. */
const sfxFor = (pl, name, ...args) => emit('sfx', name, args, { pl });
/**
 * Choc de la voiture que conduit `pl`. En ligne, son navigateur calcule lui-même ces chocs et les entend
 * tout de suite : le serveur ne les lui renvoie pas.
 */
const sfxDriver = (pl, name, ...args) => emit('sfx', name, args, { pl, own: true });

export {
  sfxAlert,
  sfxBeep,
  sfxCoin,
  sfxCrash,
  sfxDriver,
  sfxFlash,
  sfxFor,
  sfxGun,
  sfxHit,
  sfxHonk,
  sfxLocal,
  sfxNear,
  sfxNoise,
  sfxScrape,
  sfxShotgun,
  sfxThump,
};
