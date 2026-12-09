// La partie en ligne : une seule salle « paris » de 10 places, créée au démarrage du serveur. Le serveur fait
// vivre la ville (world.js) et l'envoie à chacun ; il relaie aussi l'état des joueurs, après vérification.
import { CloseCode, Room, ServerError } from '@colyseus/core';
import { ALLOWED } from './guard.js';
import { originAllowed } from './origin.js';
import { schema, t } from '@colyseus/schema';
import {
  MAX_PLAYERS,
  ROOM,
  playerName,
  readArg,
  readChat,
  readVoice,
  sanitizeState,
  uniqueName,
} from '../src/net/protocol.js';
import { Calls } from './calls.js';
import { SNAP_HZ } from '../src/net/snapshot.js';
import {
  action,
  addPlayer,
  buy,
  carAction,
  census,
  clearFx,
  commandFromClient,
  idle,
  moveFromClient,
  removePlayer,
  resetView,
  setPing,
  snapshot,
  takeKills,
  takeSlowest,
  tick,
} from './world.js';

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
    // compteurs de gestes (tir, coup) et de coups encaissés : chaque hausse se rejoue chez les autres
    act: t.uint16(),
    hit: t.uint16(),
  },
  'Player',
);
const ParisState = schema({ players: t.map(Player) }, 'ParisState');

// délai pour revenir après une coupure réseau (tunnel, wifi qui saute) avant de perdre sa place
const RECONNECT_S = 15;
// mesure du ping de chaque joueur, pour juger ses tirs là où il voyait les autres (src/systems/rewind.js)
const PING_EVERY = 2000;

class ParisRoom extends Room {
  maxClients = MAX_PLAYERS;
  autoDispose = false;
  // le client envoie 15 états par seconde, et ~17 paquets de voix pendant un appel : de la marge, mais un
  // client qui inonde est déconnecté
  maxMessagesPerSecond = 60;
  // une place réservée par la requête HTTP doit être prise vite : sinon des réservations jamais utilisées
  // (15 s par défaut) suffiraient à remplir la partie
  seatReservationTimeout = 5;
  state = new ParisState();
  sims = new Map(); // sessionId -> joueur de la simulation
  calls = new Calls();

  messages = {
    s(client, msg) {
      const p = this.state.players.get(client.sessionId),
        pl = this.sims.get(client.sessionId),
        v = sanitizeState(msg);
      if (!p || !pl || !v) return;
      const fix = moveFromClient(pl, v);
      commandFromClient(pl, v);
      // position impossible : le joueur est remis là où le serveur l'a vu en dernier
      if (fix) client.send('pos', fix);
      // ce que voient les autres vient du serveur (voiture, arme, mort), pas de ce que le client annonce
      Object.assign(p, {
        t: v.t,
        x: pl.x,
        y: pl.y,
        a: v.a,
        car: pl.car?.model || '',
        color: pl.car?.color || '',
        weapon: pl.weapon,
        moving: v.moving,
        dead: pl.over?.type === 'dead',
        low: v.low,
        act: (pl.actN || 0) & 0xffff,
        hit: (pl.hitN || 0) & 0xffff,
      });
    },
    // le navigateur a perdu le fil : il veut toute la ville autour de lui
    sync(client) {
      const pl = this.sims.get(client.sessionId);
      if (pl) resetView(pl);
    },
    // achat de l'article i dans la boutique où se trouve le joueur
    buy(client, m) {
      const pl = this.sims.get(client.sessionId),
        i = m?.i,
        l = m?.l;
      if (!pl || !Number.isInteger(i) || i < 0 || i > 200 || typeof l !== 'string' || l.length > 120) return;
      const { ok, msg, say, leave } = buy(pl, i, l);
      client.send('shop', { ok, msg, say, leave });
    },
    // action du joueur (game/actions.js) : le nom et l'argument sont jugés par l'action elle-même
    a(client, m) {
      const pl = this.sims.get(client.sessionId);
      if (!pl || !m || typeof m !== 'object' || !Number.isInteger(m.id)) return;
      client.send('ar', { id: m.id, r: action(pl, m.n, readArg(m.v)) });
    },
    // monter (1) ou descendre (0) de voiture : le serveur choisit la voiture et la place du joueur
    f(client, want) {
      const pl = this.sims.get(client.sessionId);
      if (!pl || (want !== 0 && want !== 1)) return;
      const r = carAction(pl, want === 1);
      if (r) client.send('car', r);
    },
    // message privé à un autre joueur, relayé avec le pseudo que le serveur connaît (pas celui qu'on annonce)
    pm(client, m) {
      const pl = this.sims.get(client.sessionId),
        from = this.state.players.get(client.sessionId),
        text = readChat(m?.text),
        now = performance.now();
      if (!pl || !from || !text || typeof m.to !== 'string' || m.to === client.sessionId) return;
      // une rafale de messages ne passe pas : un toutes les 0,7 s
      if (now - (pl.pmAt || 0) < 700) return client.send('pmr', { to: m.to, ok: false });
      pl.pmAt = now;
      const dest = this.clients.find((c) => c.sessionId === m.to);
      if (dest) dest.send('pm', { id: client.sessionId, from: from.name, text });
      client.send('pmr', { to: m.to, ok: !!dest });
    },
    // appel audio : sonner (ring), décrocher (accept), raccrocher ou refuser (end)
    call(client, m) {
      const me = client.sessionId,
        name = this.state.players.get(me)?.name,
        pl = this.sims.get(me),
        now = performance.now();
      if (!name || !pl || !m || typeof m !== 'object') return;
      if (m.op === 'ring' && typeof m.to === 'string') {
        // pas plus d'un appel lancé toutes les 2 s
        if (now - (pl.callAt || 0) < 2000) return;
        pl.callAt = now;
        const exists = (id) => this.clients.some((c) => c.sessionId === id);
        this.relayCalls(this.calls.ring(me, m.to, name, now, exists));
      } else if (m.op === 'accept') this.relayCalls(this.calls.accept(me));
      else if (m.op === 'end') this.relayCalls(this.calls.end(me, 'end', now));
    },
    // voix pendant un appel décroché, transmise telle quelle à l'autre (~3 ko/s par sens à 24 kbit/s)
    v(client, m) {
      const pl = this.sims.get(client.sessionId),
        peer = this.calls.peerOf(client.sessionId),
        frames = readVoice(m);
      if (!pl || !peer || !frames) return;
      const now = performance.now(),
        bytes = frames.reduce((n, f) => n + f.length, 0);
      // seau de 8 ko qui se remplit à 8 ko/s : une voix normale n'y touche pas, un flot est coupé
      pl.vBudget = Math.min(8000, (pl.vBudget ?? 8000) + ((now - (pl.vAt || now)) / 1000) * 8000) - bytes;
      pl.vAt = now;
      if (pl.vBudget < 0) return;
      this.clients.find((c) => c.sessionId === peer)?.send('v', frames);
    },
    // réponse au ping : seule la dernière demande compte, une seule fois (un client ne peut que l'allonger,
    // et rewindOf plafonne le retard accordé)
    po(client, n) {
      const pl = this.sims.get(client.sessionId);
      if (!pl || n !== pl.pingN) return;
      pl.pingN = null;
      setPing(pl, performance.now() - pl.pingAt);
    },
  };

  // appelé sur la requête HTTP de connexion, avant de réserver une place
  static onAuth(token, options, context) {
    if (!originAllowed(context.headers.get('origin'), ALLOWED)) throw new ServerError(403, 'origine refusée');
    return true;
  }

  // Sans ce gestionnaire, une erreur dans la simulation ou un minuteur arrête le processus : tout le monde
  // serait éjecté et la ville repartirait de zéro. On la note et la partie continue. Une erreur qui revient
  // à chaque image n'est écrite qu'une fois toutes les 10 s.
  errors = { last: 0, skipped: 0 };
  onUncaughtException(err, method) {
    const now = Date.now(),
      e = this.errors;
    if (now - e.last < 10_000) {
      e.skipped++;
      return;
    }
    const more = e.skipped ? ` (et ${e.skipped} autres depuis la précédente)` : '';
    console.error(`erreur dans ${method}${more} :`, err.cause || err);
    e.last = now;
    e.skipped = 0;
  }

  onCreate() {
    this.roomId = ROOM; // adresse fixe : on rejoint toujours la même partie
    this.setSimulationInterval(tick, 1000 / 60);
    this.clock.setInterval(() => this.sendWorld(), 1000 / SNAP_HZ);
    let pings = 0;
    this.clock.setInterval(() => {
      pings = (pings + 1) % 1e6;
      for (const client of this.clients) {
        const pl = this.sims.get(client.sessionId);
        if (!pl) continue;
        pl.pingN = pings;
        pl.pingAt = performance.now();
        client.send('pi', pings);
      }
    }, PING_EVERY);
    // une fois par minute, le pas de simulation le plus lent : de quoi voir si le serveur tient la cadence
    this.clock.setInterval(() => {
      const ms = takeSlowest(),
        { cars, peds } = census();
      if (this.clients.length)
        console.log(
          `pas le plus lent : ${ms.toFixed(1)} ms (${this.clients.length} joueurs, ${cars} voitures, ${peds} passants)`,
        );
    }, 60_000);
    this.clock.setInterval(() => this.relayCalls(this.calls.tick(performance.now())), 1000);
  }

  relayCalls(list) {
    for (const { to, m } of list) this.clients.find((c) => c.sessionId === to)?.send('call', m);
  }

  sendWorld() {
    const t = performance.now();
    for (const client of this.clients) {
      const pl = this.sims.get(client.sessionId);
      if (pl) client.send('w', snapshot(pl, t));
    }
    clearFx();
    for (const k of takeKills()) this.broadcast('k', k);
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
    this.sims.set(client.sessionId, addPlayer(p.name));
    console.log(`+ ${p.name} (${this.clients.length}/${MAX_PLAYERS})`);
  }

  async onDrop(client, code) {
    const name = this.state.players.get(client.sessionId)?.name,
      pl = this.sims.get(client.sessionId);
    if (pl) idle(pl);
    // l'autre ne parlerait plus qu'au vide : l'appel s'arrête dès la coupure
    this.relayCalls(this.calls.end(client.sessionId, 'gone'));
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
    const pl = this.sims.get(client.sessionId);
    if (pl) resetView(pl);
    console.log(`~ ${this.state.players.get(client.sessionId)?.name} revenu`);
  }

  onLeave(client, code) {
    const p = this.state.players.get(client.sessionId),
      pl = this.sims.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.relayCalls(this.calls.end(client.sessionId, 'gone'));
    if (pl) removePlayer(pl);
    this.sims.delete(client.sessionId);
    console.log(`- ${p?.name} (${this.clients.length}/${MAX_PLAYERS}, code ${code})`);
  }
}

export { ParisRoom };
