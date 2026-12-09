// Ce que la ville du serveur partage avec tous les joueurs en dehors des voitures et des passants : heure et
// jour, événement parisien, Bourse et taux, mobilier renversé, boules de pétanque (pur : partagé par le
// serveur et le navigateur). Chaque partie n'est renvoyée à un joueur que lorsqu'elle a changé pour lui.
import { EVENTS } from '../systems/events.js';
import { COMPANIES } from '../systems/market.js';
import { PROPS } from '../world/props.js';
import { VIEW } from './snapshot.js';

const q = (v) => Math.round(v * 4);
const INDEX = new Map(PROPS.map((p, i) => [p, i]));
const BOULES = ['boule', 'cochon'];

/** Côté serveur : ajoute à l'instantané `m` du joueur `pl`, placé en P, ce qui a changé dans S pour lui. */
function addShared(m, pl, P, S) {
  const sent = (pl.sharedSent ??= { mk: -1, pv: -1, bo: '' });
  const ev = S.event;
  m.w = [
    Math.round(S.clock * 1000),
    S.day,
    ev ? ev.id : '',
    ev ? Math.round(ev.left) : 0,
    Math.round(S.rate * 1e6),
  ];
  const mk = S.market;
  if (mk && mk.t !== sent.mk) {
    // la première fois tout l'historique (les courbes), ensuite les derniers cours seulement
    m.mk = {
      t: mk.t ?? 0,
      p: COMPANIES.map((c) => mk.price[c.id]),
      h: sent.mk === -1 ? COMPANIES.map((c) => mk.hist[c.id]) : undefined,
      n: S.news ? [S.news.id, S.news.text, S.news.up ? 1 : 0] : null,
    };
    sent.mk = mk.t;
  }
  // tout le mobilier cassé à chaque changement (casse ou réparation) : la liste reste courte
  if (S.propsV !== sent.pv) {
    m.br = S.broken.map((p) => INDEX.get(p));
    sent.pv = S.propsV;
  }
  const bo = S.boules
    .filter((b) => Math.hypot(b.x - P.x, b.y - P.y) < VIEW)
    .map((b) => [q(b.x), q(b.y), BOULES.indexOf(b.kind)]);
  const key = bo.join(';');
  if (key !== sent.bo) {
    m.bo = bo;
    sent.bo = key;
  }
}

// --- côté navigateur : lecture prudente ---

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12;
const int = (v) => Number.isInteger(v) && Math.abs(v) < 1e12;
const price = (v) => num(v) && v > 0;

/** Parties partagées reçues, nettoyées (chacune absente si invalide). */
function readShared(m) {
  const o = {};
  const w = m.w;
  if (Array.isArray(w) && int(w[0]) && int(w[1]) && typeof w[2] === 'string' && num(w[3]) && int(w[4])) {
    const ev = w[2] ? EVENTS.find((e) => e.id === w[2]) : null;
    o.world = { clock: w[0] / 1000, day: w[1], event: ev ? { ...ev, left: w[3] } : null, rate: w[4] / 1e6 };
  }
  const mk = m.mk;
  if (mk && typeof mk === 'object' && int(mk.t) && Array.isArray(mk.p) && mk.p.length === COMPANIES.length) {
    if (mk.p.every(price)) {
      const hist =
        Array.isArray(mk.h) &&
        mk.h.length === COMPANIES.length &&
        mk.h.every((h) => Array.isArray(h) && h.length > 1 && h.length <= 400 && h.every(price))
          ? mk.h
          : null;
      const n = mk.n;
      const news =
        Array.isArray(n) && typeof n[0] === 'string' && typeof n[1] === 'string' && n[1].length <= 200
          ? { id: n[0], text: n[1], up: n[2] === 1 }
          : null;
      o.market = { t: mk.t, price: mk.p, hist, news };
    }
  }
  if (Array.isArray(m.br) && m.br.length <= PROPS.length)
    o.broken = m.br.filter((i) => Number.isInteger(i) && i >= 0 && i < PROPS.length);
  if (Array.isArray(m.bo))
    o.boules = m.bo
      .filter((b) => Array.isArray(b) && int(b[0]) && int(b[1]) && BOULES[b[2]])
      .map((b) => ({ x: b[0] / 4, y: b[1] / 4, kind: BOULES[b[2]], vx: 0, vy: 0, life: 1e9 }));
  return o;
}

export { addShared, readShared };
