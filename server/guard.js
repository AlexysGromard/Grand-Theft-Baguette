// Réglages de sécurité du serveur, lus une fois au démarrage.
import { originAllowed, parseOrigins } from './origin.js';

const ALLOWED = parseOrigins(process.env.ALLOWED_ORIGINS);

/** Pour le transport WebSocket : une réponse 403 refuse la connexion, rien la laisse passer. */
function checkOrigin(origin) {
  if (!originAllowed(origin, ALLOWED)) return new Response('origine refusée', { status: 403 });
}

export { ALLOWED, checkOrigin };
