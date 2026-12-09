// Appels audio entre joueurs : qui appelle qui et où en est l'appel. Pur : chaque méthode renvoie les messages
// « call » à envoyer, sous la forme [{ to: sessionId, m: { id, op, from? } }], id étant l'autre joueur.
// op : ring (appel entrant), accept, end (raccroché ou refusé), busy, gone (plus là), missed (pas de réponse).
const RING_MS = 30000;

class Calls {
  of = new Map(); // sessionId -> { peer, out (c'est lui qui appelle), live, at }

  ring(a, b, name, now, exists) {
    if (a === b || this.of.has(a)) return [];
    if (!exists(b)) return [{ to: a, m: { id: b, op: 'gone' } }];
    if (this.of.has(b)) return [{ to: a, m: { id: b, op: 'busy' } }];
    this.of.set(a, { peer: b, out: true, live: false, at: now });
    this.of.set(b, { peer: a, out: false, live: false, at: now });
    return [{ to: b, m: { id: a, op: 'ring', from: name } }];
  }

  accept(b) {
    const c = this.of.get(b);
    if (!c || c.out || c.live) return [];
    c.live = this.of.get(c.peer).live = true;
    return [{ to: c.peer, m: { id: b, op: 'accept' } }];
  }

  end(a, op = 'end') {
    const c = this.of.get(a);
    if (!c) return [];
    this.of.delete(a);
    this.of.delete(c.peer);
    return [{ to: c.peer, m: { id: a, op } }];
  }

  /** Appels sans réponse depuis trop longtemps : l'appelant l'apprend, la sonnerie s'arrête chez l'autre. */
  tick(now) {
    const out = [];
    for (const [a, c] of this.of)
      if (c.out && !c.live && now - c.at > RING_MS) {
        out.push(...this.end(a), { to: a, m: { id: c.peer, op: 'missed' } });
      }
    return out;
  }

  /** À qui envoyer la voix de `a` : seulement pendant un appel décroché. */
  peerOf(a) {
    const c = this.of.get(a);
    return c?.live ? c.peer : null;
  }
}

export { Calls, RING_MS };
