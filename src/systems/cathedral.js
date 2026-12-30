// La vie dans Notre-Dame (#105) : visiteurs, fidèles assis, sacristain, orgue et cloches. Le plan est dans
// world/notredame.js, le portail dans venues.js.
import { sfxNear } from '../core/sfx.js';
import { S } from '../core/state.js';
import { hyp, pick, rand, ri, rnd } from '../core/utils.js';
import { makePed, say } from '../entities/peds.js';
import { CHAIRS, CY, LENGTH, WALKS, wx, wy } from '../world/notredame.js';
import { DOORS, crossPortal, guests, portalOf, stroller } from './venues.js';

// Le portail, vu du parvis. Cherché à la demande : selon le premier module chargé, venues.js n'a pas encore
// ses portes quand celui-ci est évalué (import en boucle par les passants).
const front = () => DOORS.find((d) => d.id === 'in');
const PORTAL = {
  get x() {
    return front().x;
  },
  get y() {
    return front().y;
  },
};
const CENTER = { x: wx(LENGTH / 2), y: CY };

const VISITORS = 18,
  FAITHFUL = 26;
const TOURIST_SAY = [
  'Magnifique...',
  'Regarde la rosace !',
  "C'est encore plus beau qu'avant",
  'Il fait frais, ici',
  'Tu as vu la hauteur ?',
  'On dirait que la pierre est neuve',
  "Chut, c'est une église",
];
const SACRISTAN_SAY = [
  'Pas de flash, je vous prie.',
  'Tenue correcte exigée.',
  'Chut !',
  'Les chewing-gums, dehors.',
  'On ne court pas dans la nef.',
  "La quête, c'est par là.",
];

function faithful(used) {
  for (let t = 0; t < 8; t++) {
    const c = CHAIRS[ri(0, CHAIRS.length - 1)],
      k = `${c.u},${c.v}`;
    if (used.has(k)) continue;
    used.add(k);
    const p = makePed('civ', wx(c.u), wy(c.v));
    Object.assign(p, { state: 'sit', a: 0, nd: true, moving: false, seat: k });
    return p;
  }
  return null;
}
function sacristan() {
  const p = makePed('civ', wx(1060), wy(0));
  Object.assign(p, {
    blk: WALKS[2],
    s: 0,
    dirS: 1,
    nd: true,
    sacristan: true,
    spd: 0.45,
    shirt: '#151515',
    pants: '#151515',
    hat: null,
    stripes: false,
    baguette: false,
    acc: null,
    hairStyle: 'chauve',
  });
  return p;
}

/** La cathédrale s'anime tant qu'un joueur y est ; vide, on la laisse au calme. */
function updCathedral(dt) {
  const there = guests('notredame');
  if (!there.length) {
    for (const p of S.peds) if (p.nd) p.remove = true;
    return;
  }
  let walkers = 0,
    seated = 0,
    sac = null;
  const used = new Set();
  for (const p of S.peds) {
    if (!p.nd || p.remove) continue;
    if (p.sacristan) sac = p;
    else if (p.state === 'sit') {
      seated++;
      used.add(p.seat);
    } else walkers++;
  }
  if (walkers < VISITORS && rnd() < 0.2 * dt) S.peds.push(stroller(WALKS, 'nd'));
  if (seated < FAITHFUL && rnd() < 0.3 * dt) {
    const p = faithful(used);
    if (p) S.peds.push(p);
  }
  if (!sac) S.peds.push(sacristan());
  // quelques mots, quand un joueur passe à côté
  for (const p of S.peds) {
    if (!p.nd || p.sayT > 0 || p.state === 'sit') continue;
    const near = there.some((pl) => hyp(pl.x - p.x, pl.y - p.y) < 220);
    if (near && rnd() < (p.sacristan ? 0.004 : 0.0015) * dt)
      say(p, pick(p.sacristan ? SACRISTAN_SAY : TOURIST_SAY));
  }
  // l'orgue joue de temps en temps, pour tous ceux qui sont dedans
  S.organT = (S.organT ?? rand(600, 1500)) - dt;
  if (S.organT <= 0) {
    S.organT = rand(2400, 5400);
    sfxNear(CENTER.x, CENTER.y, 3000, 'organ', ri(0, 5));
  }
}

/** Les cloches sonnent les heures : dans la cathédrale et sur le parvis. */
function bells() {
  const h = Math.floor(S.clock);
  if (S.bellH === h) return;
  const first = S.bellH === undefined;
  S.bellH = h;
  if (first) return;
  const n = h % 12 || 12;
  sfxNear(CENTER.x, CENTER.y, 3000, 'bell', n);
  sfxNear(PORTAL.x, PORTAL.y, 1500, 'bell', n);
}

export { PORTAL, bells, crossPortal, portalOf, updCathedral };
