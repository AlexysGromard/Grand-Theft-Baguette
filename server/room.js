// La partie en ligne : une seule salle « paris » de 10 places, créée au démarrage du serveur.
// Étape 1 : le serveur ne fait que relayer l'état de chaque joueur, après validation.
import { CloseCode, Room, ServerError } from '@colyseus/core';
import { ALLOWED } from './guard.js';
import { originAllowed } from './origin.js';
import { schema, t } from '@colyseus/schema';
import { MAX_PLAYERS, ROOM, playerName, sanitizeState, uniqueName } from '../src/net/protocol.js';

const Player = schema(
  {
    name: t.string(),
    t: t.float64(), // heure de l'émetteur, pour l'interpolation chez les autres
    x: t.float32(),
    y: t.float32(),
    a: t.float32(),
    car: t.string(),
    color: t.string(),
    weapon: t.string(),
    moving: t.boolean(),
    dead: t.boolean(),
    low: t.boolean(),
  },
  'Player',
);
const ParisState = schema({ players: t.map(Player) }, 'ParisState');

// délai pour revenir après une coupure réseau (tunnel, wifi qui saute) avant de perdre sa place
const RECONNECT_S = 15;

class ParisRoom extends Room {
  maxClients = MAX_PLAYERS;
  autoDispose = false;
  // le client envoie 15 états par seconde : de la marge, mais un client qui inonde est déconnecté
  maxMessagesPerSecond = 40;
  // une place réservée par la requête HTTP doit être prise vite : sinon des réservations jamais utilisées
  // (15 s par défaut) suffiraient à remplir la partie
  seatReservationTimeout = 5;
  state = new ParisState();

  messages = {
    s(client, msg) {
      const p = this.state.players.get(client.sessionId),
        v = sanitizeState(msg);
      if (p && v) Object.assign(p, v);
    },
  };

  // appelé sur la requête HTTP de connexion, avant de réserver une place
  static onAuth(token, options, context) {
    if (!originAllowed(context.headers.get('origin'), ALLOWED)) throw new ServerError(403, 'origine refusée');
    return true;
  }

  onCreate() {
    this.roomId = ROOM; // adresse fixe : on rejoint toujours la même partie
  }

  onJoin(client, options) {
    const p = new Player();
    p.name = uniqueName(
      playerName(options?.name),
      [...this.state.players.values()].map((o) => o.name),
    );
    p.car = '';
    p.color = '';
    p.weapon = 'fists';
    this.state.players.set(client.sessionId, p);
    console.log(`+ ${p.name} (${this.clients.length}/${MAX_PLAYERS})`);
  }

  async onDrop(client, code) {
    const name = this.state.players.get(client.sessionId)?.name;
    // un client éjecté (trop de messages, message inconnu) ne garde pas sa place
    if (code === CloseCode.CONSENTED || code === CloseCode.WITH_ERROR) {
      console.log(`x ${name} coupé (code ${code})`);
      return;
    }
    console.log(`~ ${name} coupé (code ${code}), place gardée ${RECONNECT_S} s`);
    try {
      await this.allowReconnection(client, RECONNECT_S);
    } catch {
      /* pas revenu à temps : onLeave libère la place */
    }
  }

  onReconnect(client) {
    console.log(`~ ${this.state.players.get(client.sessionId)?.name} revenu`);
  }

  onLeave(client, code) {
    const p = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    console.log(`- ${p?.name} (${this.clients.length}/${MAX_PLAYERS}, code ${code})`);
  }
}

export { ParisRoom };
