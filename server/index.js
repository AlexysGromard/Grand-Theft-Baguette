// Serveur de jeu multijoueur. En local : `npm run server` à la racine du dépôt.
import { createEndpoint, createRouter, defineRoom, defineServer, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM } from '../src/net/protocol.js';
import { ParisRoom } from './room.js';
import { ALLOWED, checkOrigin } from './guard.js';

const PORT = Number(process.env.PORT) || 2567;
// en local on n'écoute que la machine ; dans Docker, HOST=0.0.0.0 et c'est le proxy qui est exposé
const HOST = process.env.HOST || '127.0.0.1';

const server = defineServer({
  rooms: { [ROOM]: defineRoom(ParisRoom) },
  // un état de joueur fait moins de 200 octets : on refuse les messages anormalement gros
  transport: new WebSocketTransport({
    maxPayload: 4 * 1024,
    beforeUpgrade: (req) => checkOrigin(req.headers.get('origin')),
  }),
  greet: false,
  // la page d'accueil par défaut affiche la version exacte de Colyseus : inutile de renseigner un attaquant
  routes: createRouter({
    root: createEndpoint('/', { method: 'GET' }, async () => new Response('', { status: 404 })),
  }),
});

// Par défaut, n'importe quel client peut créer des salles par HTTP : elles ne se fermeraient jamais
// (autoDispose désactivé) et satureraient la mémoire. La seule salle est créée ici, au démarrage.
matchMaker.controller.exposedMethods = ['joinById', 'reconnect'];
// CORS. Les valeurs par défaut de Colyseus (toute origine, cookies autorisés, toutes les méthodes) sont
// fusionnées avec getCorsHeaders : on les remplace aussi, sinon une origine refusée hériterait du « * ».
// Pas de cookies ni de session : jamais d'Access-Control-Allow-Credentials.
matchMaker.controller.DEFAULT_CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
};
matchMaker.controller.getCorsHeaders = (headers) => {
  const origin = headers.get('origin');
  if (!ALLOWED) return { 'Access-Control-Allow-Origin': origin || '*' };
  return origin && ALLOWED.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {};
};

await server.listen(PORT, HOST);
await matchMaker.createRoom(ROOM, {});
console.log(`Serveur de jeu prêt sur ${HOST}:${PORT}`);
console.log(
  ALLOWED
    ? `Origines autorisées : ${[...ALLOWED].join(', ')}`
    : 'ALLOWED_ORIGINS vide : toutes les origines sont acceptées (dev)',
);
