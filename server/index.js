// Serveur de jeu multijoueur. En local : `npm run server` à la racine du dépôt.
import { defineRoom, defineServer, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM } from '../src/net/protocol.js';
import { ParisRoom } from './room.js';

const PORT = Number(process.env.PORT) || 2567;
// en local on n'écoute que la machine ; dans Docker, HOST=0.0.0.0 et c'est le proxy qui est exposé
const HOST = process.env.HOST || '127.0.0.1';

const server = defineServer({
  rooms: { [ROOM]: defineRoom(ParisRoom) },
  // un état de joueur fait moins de 200 octets : on refuse les messages anormalement gros
  transport: new WebSocketTransport({ maxPayload: 4 * 1024 }),
  greet: false,
});

// Par défaut, n'importe quel client peut créer des salles par HTTP : elles ne se fermeraient jamais
// (autoDispose désactivé) et satureraient la mémoire. La seule salle est créée ici, au démarrage.
matchMaker.controller.exposedMethods = ['joinById', 'reconnect'];

await server.listen(PORT, HOST);
await matchMaker.createRoom(ROOM, {});
console.log(`Serveur de jeu prêt sur ${HOST}:${PORT}`);
