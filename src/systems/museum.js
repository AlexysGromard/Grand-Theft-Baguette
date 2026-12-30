// La vie au Louvre (#174) : visiteurs, foule devant la Joconde et gardiens. Plan dans world/louvre.js, portes dans
// venues.js.
import { S } from '../core/state.js';
import { hyp, pick, rand, rnd } from '../core/utils.js';
import { makePed, say } from '../entities/peds.js';
import { CROWD, JOCONDE, PATROLS, WALKS, roomAt } from '../world/louvre.js';
import { rectWalk } from '../world/roads.js';
import { guests, stroller } from './venues.js';

const VISITORS = 22;
const SAY = {
  visitor: [
    'On a déjà vu cette salle, non ?',
    "C'est par où, la sortie ?",
    "J'ai mal aux pieds.",
    'Tout ça pour 22 euros...',
    'Mon fils fait pareil à la maternelle.',
    "C'est un vrai ?",
    'Le cadre me plaît bien.',
    'Il est où, le café ?',
  ],
  crowd: [
    "C'est tout petit !",
    'Baisse ton téléphone, je vois rien !',
    'Elle me suit des yeux.',
    "C'est une tradition, la baguette ?",
    'Trois heures de queue pour ça ?',
    'Selfie !',
    "Elle a l'air de juger.",
  ],
  guard: [
    'Pas de flash !',
    'On ne touche pas, merci.',
    'Avancez, avancez...',
    "Non, elle n'est pas à vendre.",
    'Le musée ferme dans six heures.',
    'Reculez derrière le cordon.',
  ],
};
const [a, , c] = PATROLS.galerie,
  ROUND = rectWalk(a.x, a.y, c.x, c.y, 'Grande Galerie');

const SUIT = {
  shirt: '#1b2740',
  pants: '#151b2a',
  hat: null,
  stripes: false,
  baguette: false,
  acc: null,
  hairStyle: 'court',
};
/** Le gardien de la galerie fait sa ronde, celui de la Joconde surveille la foule. */
function guard(post) {
  const p = makePed('civ', JOCONDE.x + 66, JOCONDE.y + 22);
  Object.assign(p, SUIT, { lv: 'guard', post, spd: 0.5 });
  if (post === 'joconde') p.folk = { pose: 'walk', a: Math.PI / 2 };
  else {
    p.blk = ROUND;
    Object.assign(p, { x: a.x, y: a.y });
  }
  return p;
}
function watcher(k) {
  const q = CROWD[k],
    p = makePed('civ', q.x + rand(-3, 3), q.y + rand(-3, 3));
  Object.assign(p, {
    lv: 'crowd',
    seat: k,
    acc: null,
    folk: { pose: 'walk', a: JOCONDE.a + rand(-0.2, 0.2) },
  });
  return p;
}

/** Le musée s'anime tant qu'un joueur y est ; vide, on le laisse au calme. */
function updMuseum(dt) {
  const there = guests('louvre');
  if (!there.length) {
    for (const p of S.peds) if (p.lv) p.remove = true;
    return;
  }
  if (S.thief) {
    // fermé pour la nuit : seuls restent les gardiens de systems/heist.js
    for (const p of S.peds) if (p.lv && !p.night) p.remove = true;
    return;
  }
  let walkers = 0;
  const seats = new Set(),
    posts = new Set();
  for (const p of S.peds) {
    if (!p.lv || p.remove || p.night) continue;
    if (p.lv === 'guard') posts.add(p.post);
    else if (p.lv === 'crowd') seats.add(p.seat);
    else walkers++;
  }
  if (walkers < VISITORS && rnd() < 0.2 * dt) S.peds.push(stroller(WALKS, 'lv'));
  if (seats.size < CROWD.length && rnd() < 0.3 * dt)
    S.peds.push(watcher(CROWD.findIndex((_, k) => !seats.has(k))));
  for (const post of ['joconde', 'galerie']) if (!posts.has(post)) S.peds.push(guard(post));
  // quelques mots, quand un joueur passe à côté dans la même salle
  for (const p of S.peds) {
    if (!p.lv || p.sayT > 0) continue;
    const room = roomAt(p.x, p.y),
      near = there.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 220 && roomAt(pl.x, pl.y) === room);
    if (near && rnd() < (p.lv === 'guard' ? 0.004 : 0.0012) * dt) say(p, pick(SAY[p.lv] || SAY.visitor));
  }
}

export { updMuseum };
