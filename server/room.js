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
} from '../src/net/protocol.js';
import { Calls } from './calls.js';
import {
  accounts,
  codeTries,
  loginOptions,
  newTries,
  passkeyList,
  loginPasskey,
  registerPasskey,
  registrationOptions,
} from './auth.js';
import { applyProgress, progressOf, readProgress } from '../src/game/progress.js';
import { on } from '../src/core/events.js';
import { leaveHomes } from '../src/systems/homes.js';
import { LOOKS } from '../src/systems/poi.js';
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
  leaving,
  marketState,
  restoreMarket,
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
    item: t.string(), // aliment tenu à la place de l'arme
    eat: t.boolean(), // en train de manger ou boire
    emote: t.string(), // geste en cours (enveloppe, java...)
    vest: t.boolean(), // gilet pare-balles sur le dos
    outfit: t.string(), // tenue portée
    moving: t.boolean(),
    dead: t.boolean(),
    low: t.boolean(),
    z: t.float32(), // pieds au-dessus du sol (saut)
    up: t.float32(), // vers le haut ou le bas : inclinaison de l'arme
    // compteurs de gestes (tir, coup), de coups encaissés (avec leur sens dans les 4 bits du bas), de portes
    // ouvertes et d'objets ramassés : chaque hausse se rejoue chez les autres
    act: t.uint16(),
    hit: t.uint16(),
    door: t.uint16(),
    pick: t.uint16(),
    art: t.boolean(), // la Joconde dans le dos
    carry: t.string(), // objet de mission porté (dossier, toile, mallette), ou ''
  },
  'Player',
);
const ParisState = schema({ players: t.map(Player) }, 'ParisState');

// délai pour revenir après une coupure réseau (tunnel, wifi qui saute) avant de perdre sa place
const RECONNECT_S = 15;
// progression enregistrée toutes les 30 s, et quand le joueur part
const SAVE_EVERY = 30_000;
// fins de session que le navigateur ne doit pas réparer en revenant tout seul
const CLOSE = { replaced: 4100, passkey: 4101, deleted: 4103 };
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
  accountOf = new Map(); // sessionId -> compte
  origins = new Map(); // sessionId -> origine de la page (domaine des passkeys)
  challenges = new Map(); // sessionId -> défi WebAuthn en cours { kind, challenge }
  waiting = new Map(); // sessionId -> reconnexion attendue (allowReconnection)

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
        item: pl.car ? '' : pl.held,
        eat: !!pl.eating,
        emote: pl.emote?.kind || '',
        vest: !!pl.vest && pl.armor > 0,
        outfit: Object.hasOwn(LOOKS, pl.look) ? pl.look : '',
        moving: v.moving,
        dead: pl.over?.type === 'dead',
        low: v.low,
        z: pl.car ? 0 : pl.z,
        up: v.up || 0,
        act: (pl.actN || 0) & 0xffff,
        hit: (((pl.hitN || 0) << 4) | (pl.hitDir || 0)) & 0xffff,
        door: v.door,
        pick: (pl.pickN || 0) & 0xffff,
        art: !!pl.heist?.art && !pl.car,
        carry: (!pl.car && pl.carry) || '',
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
      const { ok, msg, leave, gesture, food, now } = buy(pl, i, l, m.n === true);
      client.send('shop', { ok, msg, leave, gesture, food, now });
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
    // passkey : le navigateur répond au défi de connexion envoyé à l'arrivée (onJoin)
    async pka(client, response) {
      const sid = client.sessionId,
        c = this.challenges.get(sid);
      if (c?.kind !== 'login' || this.sims.has(sid)) return;
      this.challenges.delete(sid);
      const { account, unknown } = await loginPasskey(this.origins.get(sid), c.challenge, response);
      if (!this.clients.includes(client)) return; // parti pendant la vérification
      if (!account) {
        client.send('pk', { step: 'fail', unknown: !!unknown });
        return client.leave(CLOSE.passkey);
      }
      this.enter(client, { account, key: accounts.addKey(account.id), origin: this.origins.get(sid) });
    },
    // créer une passkey pour son compte (appli Compte du téléphone) : défi, puis réponse du navigateur
    async pkr(client) {
      const sid = client.sessionId,
        a = accounts.get(this.accountOf.get(sid)),
        pl = this.sims.get(sid),
        now = performance.now();
      if (!a || !pl || now - (pl.pkAt || 0) < 1000) return;
      pl.pkAt = now;
      const options = await registrationOptions(this.origins.get(sid), a);
      this.challenges.set(sid, { kind: 'register', challenge: options.challenge });
      client.send('pk', { step: 'register', options });
    },
    async pkv(client, response) {
      const sid = client.sessionId,
        c = this.challenges.get(sid),
        a = accounts.get(this.accountOf.get(sid));
      if (c?.kind !== 'register' || !a) return;
      this.challenges.delete(sid);
      const ok = await registerPasskey(this.origins.get(sid), a, c.challenge, response);
      client.send('pk', { step: 'registered', ok, passkeys: passkeyList(a.id) });
    },
    // nouveau code de récupération (l'ancien ne marche plus)
    rc(client) {
      const sid = client.sessionId,
        id = this.accountOf.get(sid),
        pl = this.sims.get(sid),
        now = performance.now();
      if (!id || !pl || now - (pl.rcAt || 0) < 3000) return;
      pl.rcAt = now;
      client.send('rc', accounts.newCode(id));
    },
    // supprimer son compte : la progression n'est plus enregistrée, la session se ferme
    del(client, m) {
      const id = this.accountOf.get(client.sessionId);
      if (!id || m !== 'supprimer') return;
      this.accountOf.delete(client.sessionId);
      accounts.remove(id);
      client.leave(CLOSE.deleted);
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
  /**
   * Avant de donner une place : quel compte rejoint la partie. La clé gardée par le navigateur, un code de
   * récupération, ou une passkey (vérifiée une fois dans la salle, voir pka). Sans rien (ou avec une clé que
   * le serveur ne connaît plus), un nouveau compte, créé seulement à l'arrivée dans la salle (enter).
   */
  static onAuth(token, options, context) {
    const origin = context.headers.get('origin');
    if (!originAllowed(origin, ALLOWED)) throw new ServerError(403, 'origine refusée');
    const o = options && typeof options === 'object' ? options : {};
    if (o.passkey === true) {
      if (typeof origin !== 'string') throw new ServerError(400, 'origine inconnue');
      return { passkey: true, origin };
    }
    if (o.code !== undefined) {
      if (!codeTries.allow(context.ip || ''))
        throw new ServerError(429, "Trop d'essais : réessaie dans 10 minutes.");
      const account = accounts.byCode(o.code);
      if (!account) throw new ServerError(401, 'Code de récupération inconnu.');
      return { account, key: accounts.addKey(account.id), origin };
    }
    const account = accounts.byKey(o.key);
    if (account) return { account, origin };
    if (!newTries.allow(context.ip || ''))
      throw new ServerError(429, 'Trop de comptes créés depuis ta connexion : réessaie dans une heure.');
    return { name: playerName(o.name), origin };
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
    restoreMarket(accounts.getWorld('market'));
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
    this.clock.setInterval(() => this.saveAll(), SAVE_EVERY);
    // dormir chez soi enregistre la partie ; les délais et réussites de mission aussi, tout de suite
    const save = (pl) => {
      for (const [sid, p] of this.sims) if (p === pl) this.saveOne(sid);
    };
    on('slept', save);
    on('progress', save);
  }

  /** Enregistre la progression d'une session (pas pendant une mort ou une arrestation : elle va changer). */
  saveOne(sid) {
    const id = this.accountOf.get(sid),
      pl = this.sims.get(sid);
    if (!id || !pl || pl.over) return;
    try {
      accounts.save(id, progressOf(pl));
    } catch (err) {
      console.error('sauvegarde impossible :', err);
    }
  }
  saveAll() {
    for (const sid of this.accountOf.keys()) this.saveOne(sid);
    try {
      const mk = marketState();
      if (mk) accounts.setWorld('market', mk);
    } catch (err) {
      console.error('sauvegarde de la Bourse impossible :', err);
    }
  }
  // arrêt du serveur (déploiement) : tout le monde est enregistré avant de partir
  onBeforeShutdown() {
    this.saveAll();
    super.onBeforeShutdown();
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

  async onJoin(client, options, auth) {
    this.origins.set(client.sessionId, auth.origin);
    if (!auth.passkey) return this.enter(client, auth);
    // connexion par passkey : pas encore de joueur, seulement un défi à signer (réponse dans pka)
    const o = await loginOptions(auth.origin);
    this.challenges.set(client.sessionId, { kind: 'login', challenge: o.challenge });
    client.send('pk', { step: 'login', options: o });
    this.clock.setTimeout(() => {
      if (this.sims.has(client.sessionId)) return;
      this.challenges.delete(client.sessionId);
      if (this.clients.includes(client)) client.leave(CLOSE.passkey);
    }, 120_000);
  }

  /** Le joueur du compte `account` (ou d'un nouveau compte au pseudo `name`) entre dans la ville. */
  enter(client, auth) {
    const sid = client.sessionId,
      { account, key } = auth.account ? auth : accounts.create(auth.name);
    // le même compte déjà en jeu (autre onglet, autre PC, session coupée) : l'ancienne session s'efface
    for (const [other, id] of this.accountOf) if (id === account.id && other !== sid) this.replace(other);
    const p = new Player();
    p.name = account.name;
    p.car = '';
    p.color = '';
    p.weapon = 'fists';
    const pl = addPlayer(account.name),
      saved = readProgress(accounts.progress(account.id));
    if (saved) applyProgress(pl, saved);
    p.x = pl.x;
    p.y = pl.y;
    this.state.players.set(sid, p);
    this.sims.set(sid, pl);
    this.accountOf.set(sid, account.id);
    // la clé n'est envoyée qu'une fois, quand elle est nouvelle : le navigateur la garde
    client.send('acct', {
      name: account.name,
      key,
      back: !!saved,
      x: pl.x,
      y: pl.y,
      passkeys: passkeyList(account.id),
      code: accounts.hasCode(account.id),
    });
    console.log(`+ ${p.name}${saved ? ' (retour)' : ''} (${this.clients.length}/${MAX_PLAYERS})`);
  }

  /** Ferme la session `sid` au profit d'une nouvelle du même compte, après avoir enregistré sa progression. */
  replace(sid) {
    const pl = this.sims.get(sid);
    if (pl) {
      leaving(pl);
      leaveHomes(pl);
    }
    this.saveOne(sid);
    this.accountOf.delete(sid);
    const waiting = this.waiting.get(sid);
    if (waiting) waiting.reject(new Error('remplacé'));
    else this.clients.find((c) => c.sessionId === sid)?.leave(CLOSE.replaced);
  }

  async onDrop(client, code) {
    const name = this.state.players.get(client.sessionId)?.name ?? '(connexion par passkey)',
      pl = this.sims.get(client.sessionId);
    if (pl) idle(pl);
    // l'autre ne parlerait plus qu'au vide : l'appel s'arrête dès la coupure
    this.relayCalls(this.calls.end(client.sessionId, 'gone'));
    // un client éjecté (trop de messages, message inconnu) ne garde pas sa place
    // ni un client éjecté par le serveur (compte ouvert ailleurs, supprimé, passkey refusée)
    if (
      code === CloseCode.CONSENTED ||
      code === CloseCode.WITH_ERROR ||
      Object.values(CLOSE).includes(code)
    ) {
      console.log(`x ${name} coupé (code ${code})`);
      return;
    }
    console.log(`~ ${name} coupé (code ${code}), place gardée ${RECONNECT_S} s`);
    const back = this.allowReconnection(client, RECONNECT_S);
    this.waiting.set(client.sessionId, back);
    try {
      await back;
    } catch {
      /* pas revenu à temps (ou revenu par une nouvelle session) : onLeave libère la place */
    } finally {
      this.waiting.delete(client.sessionId);
    }
  }

  onReconnect(client) {
    const pl = this.sims.get(client.sessionId);
    if (pl) resetView(pl);
    console.log(`~ ${this.state.players.get(client.sessionId)?.name} revenu`);
  }

  onLeave(client, code) {
    const sid = client.sessionId,
      p = this.state.players.get(sid),
      pl = this.sims.get(sid);
    // mort ou arrêté : il réapparaît ; voitures du parking rangées avec leur état, voiturier remboursé. Tout ça
    // avant l'enregistrement
    if (pl) {
      leaving(pl);
      leaveHomes(pl);
    }
    this.saveOne(sid);
    for (const m of [this.accountOf, this.origins, this.challenges]) m.delete(sid);
    this.state.players.delete(client.sessionId);
    this.relayCalls(this.calls.end(client.sessionId, 'gone'));
    if (pl) removePlayer(pl);
    this.sims.delete(client.sessionId);
    if (p) console.log(`- ${p.name} (${this.clients.length}/${MAX_PLAYERS}, code ${code})`);
  }
}

export { ParisRoom };
