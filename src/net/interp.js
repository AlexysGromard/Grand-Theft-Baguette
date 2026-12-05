// Interpolation des autres joueurs (pur, testable) : on affiche chacun un peu dans le passé, entre
// deux états reçus, pour que le mouvement reste fluide malgré les à-coups du réseau.

// au-delà, on considère que le joueur a été téléporté (réapparition) : pas de glissade à travers la ville
const TELEPORT = 600;
const KEEP = 20;

const lerp = (a, b, k) => a + (b - a) * k;
function lerpAngle(a, b, k) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}

/**
 * Suivi d'un joueur distant. Les états portent l'heure de l'émetteur (`t`) : on en déduit le décalage
 * avec notre horloge en gardant le plus petit écart vu, ce qui efface la gigue de l'arrivée des paquets.
 */
class Track {
  constructor() {
    this.buf = [];
    this.offset = Infinity;
  }

  push(state, now) {
    // un joueur qui vient d'arriver est annoncé avant son premier état : sans heure ni position, il fausserait
    // le décalage d'horloge pour de bon, et le joueur resterait invisible
    if (![state.t, state.x, state.y].every(Number.isFinite)) return;
    const last = this.buf[this.buf.length - 1];
    if (last && state.t <= last.t) return; // doublon ou paquet en retard
    this.offset = Math.min(this.offset, now - state.t);
    this.buf.push({ ...state });
    if (this.buf.length > KEEP) this.buf.shift();
  }

  /** État à afficher à l'instant `now` (horloge locale), avec `delay` ms de retard. */
  sample(now, delay) {
    const b = this.buf;
    if (!b.length) return null;
    const t = now - this.offset - delay;
    if (t <= b[0].t) return { ...b[0] };
    for (let i = b.length - 1; i > 0; i--) {
      const p = b[i - 1],
        n = b[i];
      if (t < p.t) continue;
      if (t >= n.t) return { ...n };
      if (Math.hypot(n.x - p.x, n.y - p.y) > TELEPORT || n.car !== p.car) return { ...n };
      const k = (t - p.t) / (n.t - p.t);
      return { ...p, x: lerp(p.x, n.x, k), y: lerp(p.y, n.y, k), a: lerpAngle(p.a, n.a, k) };
    }
    return { ...b[b.length - 1] };
  }
}

export { Track, lerpAngle };
