// Frein contre les essais à la chaîne (codes de récupération, création de comptes), en mémoire.

/** Au plus `max` essais par IP sur `ms`, et `global` en tout. */
class Tries {
  constructor(max, global, ms) {
    Object.assign(this, { max, global, ms, ips: new Map(), all: [] });
  }
  allow(ip, now = Date.now()) {
    this.all = this.all.filter((t) => now - t < this.ms);
    const mine = (this.ips.get(ip) || []).filter((t) => now - t < this.ms);
    if (mine.length >= this.max || this.all.length >= this.global) return false;
    mine.push(now);
    this.ips.set(ip, mine);
    this.all.push(now);
    if (this.ips.size > 10_000) this.ips.clear(); // la mémoire ne grossit pas sans fin
    return true;
  }
}

export { Tries };
