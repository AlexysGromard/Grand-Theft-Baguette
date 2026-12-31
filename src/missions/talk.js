// Répliques des personnages (pur). Une seule numérotation par joueur, partagée par le tutoriel, les missions, les
// SMS, appels et flashs : l'interface ne montre que les numéros plus grands que le dernier vu, une autre
// numérotation lui ferait sauter des répliques.

const TALK_KEPT = 10; // la fin d'une mission en aligne jusqu'à sept

/**
 * Ajoute à `pl.talk` une réplique de `who` ({ name, emoji, color }) et la renvoie. `kind` : facultatif, 'sms',
 * 'call' (appel) ou 'news' (flash radio), pour que l'interface la présente comme telle.
 */
function say(pl, who, text, kind = '') {
  const talk = pl.talk || [],
    n = talk.reduce((top, l) => Math.max(top, l.n), 0) + 1,
    line = { n, name: who.name, emoji: who.emoji, color: who.color, text, ...(kind && { kind }) };
  pl.talk = [...talk.slice(1 - TALK_KEPT), line];
  return line;
}

export { TALK_KEPT, say };
