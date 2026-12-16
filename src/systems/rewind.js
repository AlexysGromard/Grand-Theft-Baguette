// Compensation de latence du combat en ligne (pur). Un tireur voit les autres joueurs un peu dans le passé
// (son ping, plus le retard d'interpolation) : pour qu'une balle qui touche sur son écran compte, le serveur
// juge l'impact contre la position qu'avait la cible à ce moment-là.
// Les positions sont datées en S.time (images à 60 i/s), à leur arrivée au serveur.

// au-delà, un ping énorme (ou un client qui retarde exprès ses réponses) ne permet plus de toucher le passé
const MAX_REWIND = 21; // ~350 ms
const KEEP = 40; // états gardés : bien plus que MAX_REWIND au rythme de 15 états par seconde

/** Note la position (x, y) du joueur `pl` à l'heure t, et l'altitude h de ses pieds. */
function recordTrail(pl, t, x, y, h) {
  const tr = (pl.trail ??= []);
  const last = tr[tr.length - 1];
  if (last && t <= last.t) {
    last.x = x;
    last.y = y;
    last.h = h;
    return;
  }
  tr.push({ t, x, y, h });
  if (tr.length > KEEP) tr.shift();
}

/** Retard d'affichage d'un tireur, en images, à partir de son aller-retour réseau et du retard d'interpolation (ms). */
function rewindOf(rttMs, interpMs) {
  return Math.max(0, Math.min(MAX_REWIND, (rttMs + interpMs) / 16.667));
}

/**
 * Position où il faut toucher `pl` pour un tireur qui le voit `back` images dans le passé (heure actuelle
 * `now`). Sans historique (solo, joueur à peine arrivé), c'est sa position actuelle.
 */
function posAt(pl, back, now) {
  const tr = pl.trail;
  if (!back || !tr?.length) return pl;
  const t = now - Math.min(back, MAX_REWIND);
  if (t >= tr[tr.length - 1].t) return pl;
  if (t <= tr[0].t) return tr[0];
  for (let i = tr.length - 1; i > 0; i--) {
    const p = tr[i - 1],
      n = tr[i];
    if (t < p.t) continue;
    const k = (t - p.t) / (n.t - p.t || 1);
    return { x: p.x + (n.x - p.x) * k, y: p.y + (n.y - p.y) * k, h: p.h + (n.h - p.h) * k };
  }
  return tr[0];
}

export { MAX_REWIND, posAt, recordTrail, rewindOf };
