// Gestes que tout le monde voit : l'enveloppe, le grattage, le verre levé, la java (pur : solo et serveur).
const SEC = 60; // images
const EMOTES = { envelope: 2.5 * SEC, scratch: 3 * SEC, toast: 3 * SEC, dance: 5 * SEC };
const DANCE_SPIN = 0.045; // radians par image : la java tourne

const isEmote = (kind) => typeof kind === 'string' && Object.hasOwn(EMOTES, kind);

function emote(pl, kind) {
  pl.emote = { kind, t: 0, time: EMOTES[kind], hit: pl.hitN || 0, a0: pl.a };
}
/** Le geste passe ; un coup, une mort ou monter en voiture le coupe. */
function updEmote(pl, dt) {
  const e = pl.emote;
  if (e && ((e.t += dt) >= e.time || pl.car || pl.over || (pl.hitN || 0) !== e.hit)) pl.emote = null;
}
/** Cap du danseur à cet instant de la java, ou null s'il ne danse pas. */
const danceHeading = (pl) => (pl.emote?.kind === 'dance' ? pl.emote.a0 + pl.emote.t * DANCE_SPIN : null);

export { EMOTES, danceHeading, emote, isEmote, updEmote };
