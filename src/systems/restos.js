// Don aux Restos du Coeur : un stand près du donateur et une file servie pendant deux minutes (pur : solo et serveur).
// Le bénévole et la file sont des passants : en ligne, tout le monde les voit.
import { S } from '../core/state.js';
import { hyp, pick, rnd } from '../core/utils.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { makePed, say } from '../entities/peds.js';

const SEC = 60;
const LIFE = 2 * 60 * SEC;
const SERVE = 8 * SEC; // un repas toutes les 8 s
const QUEUE = 4,
  FIRST = 20, // premier de la file devant la table
  GAP = 13;
const THANKS = ['Merci !', 'C’est gentil.', 'Ça fait chaud au coeur.', 'Merci Coluche !'];

const spot = (st, k) => ({ x: st.x + st.dx * (FIRST + k * GAP), y: st.y + st.dy * (FIRST + k * GAP) });

function someone(x, y, a) {
  const p = makePed('civ', x, y);
  Object.assign(p, { blk: nearestBlock(x, y), state: 'queue', a, moving: false });
  S.peds.push(p);
  return p;
}
function joinQueue(st) {
  const k = st.queue.length,
    { x, y } = spot(st, k);
  const p = someone(x, y, Math.atan2(-st.dy, -st.dx));
  collideCircle(p, 0, 0, 6);
  st.queue.push(p);
}

/** Ouvre le stand à côté de `pl`, le long de la façade de la boutique `sh`. */
function openStand(pl, sh) {
  const old = S.restos.find((s) => s.owner === pl);
  if (old) {
    old.t = LIFE;
    return;
  }
  const along = sh.side === 'N' || sh.side === 'S',
    st = {
      owner: pl,
      x: pl.x + (along ? 34 : 0),
      y: pl.y + (along ? 0 : 34),
      dx: along ? 1 : 0,
      dy: along ? 0 : 1,
      t: LIFE,
      next: SERVE,
      queue: [],
    };
  st.host = someone(st.x, st.y, Math.atan2(st.dy, st.dx));
  Object.assign(st.host, { stand: true, sign: 'RESTOS DU COEUR', baguette: false, acc: null });
  for (let k = 0; k < QUEUE; k++) joinQueue(st);
  S.restos.push(st);
}

/** Ferme le stand : la file se disperse, le bénévole plie bagage. */
function close(st) {
  st.host.remove = true;
  for (const p of st.queue) if (p.state === 'queue') p.state = 'walk';
}

function updRestos(dt) {
  S.restos = S.restos.filter((st) => {
    if ((st.t -= dt) <= 0 || st.host.state !== 'queue') {
      close(st);
      return false;
    }
    st.queue = st.queue.filter((p) => p.state === 'queue' && !p.remove);
    if ((st.next -= dt) <= 0) {
      st.next = SERVE + rnd() * SEC;
      const served = st.queue.shift();
      if (served) {
        served.state = 'walk';
        say(served, pick(THANKS));
      }
    }
    // la file avance, et un nouveau arrive
    st.queue.forEach((p, k) => {
      const q = spot(st, k),
        d = hyp(q.x - p.x, q.y - p.y);
      p.moving = d > 1;
      if (p.moving) {
        const step = Math.min(d, 0.6 * dt);
        p.x += ((q.x - p.x) / d) * step;
        p.y += ((q.y - p.y) / d) * step;
      }
    });
    if (st.queue.length < QUEUE && rnd() < 0.01 * dt) joinQueue(st);
    return true;
  });
}

export { openStand, updRestos };
