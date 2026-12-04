// Origines (sites) autorisées à se connecter au serveur de jeu, lues dans ALLOWED_ORIGINS.
// Empêche un autre site d'embarquer le jeu ou d'y envoyer ses visiteurs. Un programme hors navigateur
// n'envoie pas d'en-tête Origin (ou le falsifie) : ce n'est pas une authentification.

/** "https://a.fr, https://b.fr" -> Set ; vide -> null (tout accepter, pour le développement). */
function parseOrigins(raw) {
  const list = String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? new Set(list) : null;
}

/** Une requête sans Origin vient d'un programme (bot, test) et non d'une page web : on la laisse passer. */
function originAllowed(origin, allowed) {
  if (!allowed || !origin) return true;
  return allowed.has(origin);
}

export { originAllowed, parseOrigins };
