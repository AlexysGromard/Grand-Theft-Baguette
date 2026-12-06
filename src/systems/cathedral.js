// Notre-Dame (#105) : entrer par le portail central et ressortir sur le parvis, et la vie à l'intérieur
// (visiteurs, fidèles assis, sacristain, orgue et cloches). Le plan est dans world/notredame.js.
import { sfxFor, sfxNear } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { hyp, pick, rand, ri, rnd } from '../core/utils.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import { makePed, say } from '../entities/peds.js';
import { blocks, perimPos } from '../world/city.js';
import { ARRIVAL, CHAIRS, CY, DOOR, LENGTH, WALKS, inCathedral, wx, wy } from '../world/notredame.js';

const ND = blocks.flat().find((b) => b.type === 'notredame').nd;
// portail central vu du parvis, et l'endroit où l'on ressort
const PORTAL = { x: ND.fx - 12, y: ND.cz },
  EXIT = { x: ND.fx - 46, y: ND.cz, a: Math.PI },
  REACH = 46;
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

/** 'in' devant le portail (dehors), 'out' au revers du portail (dedans), sinon null. */
function portalOf(pl) {
  if (pl.car || pl.over) return null;
  const P = posOf(pl);
  if (inCathedral(P.x, P.y)) return hyp(P.x - DOOR.x, P.y - DOOR.y) < REACH ? 'out' : null;
  return hyp(P.x - PORTAL.x, P.y - PORTAL.y) < REACH ? 'in' : null;
}
const inside = (pl) => !pl.car && inCathedral(pl.x, pl.y);

/** Passe le portail : renvoie la nouvelle position, ou null si on ne peut pas. */
function crossPortal(pl) {
  const w = portalOf(pl);
  if (!w) return null;
  if (w === 'in' && pl.wanted > 0) {
    toast('⛪ Porte close : messe en cours. Revenez sans les gyrophares.', pl);
    return null;
  }
  const to = w === 'in' ? ARRIVAL : EXIT;
  Object.assign(pl, { x: to.x, y: to.y, a: to.a, low: false, kx: 0, ky: 0 });
  if (w === 'in') toast('⛪ Bienvenue à Notre-Dame de Paris. Armes rangées, voix basse.', pl);
  sfxFor(pl, 'thud', 0.6);
  return { x: to.x, y: to.y, a: to.a };
}

/** Tirer ou frapper dans la cathédrale : refusé, avec un rappel à l'ordre de temps en temps. */
function hushed(pl) {
  if (!inside(pl)) return false;
  if (!pl.hushT || S.time > pl.hushT) {
    toast(pick(['🤫 Chut ! On est dans une cathédrale.', '🤫 Pas de ça ici.', '🤫 Rangez-moi ça.']), pl);
    pl.hushT = S.time + 240;
  }
  return true;
}

function visitor() {
  const w = pick(WALKS),
    s = rand(0, w.pr.P),
    [x, y] = perimPos(w.pr, s),
    p = makePed('civ', x, y);
  Object.assign(p, { blk: w, s, dirS: rnd() < 0.5 ? 1 : -1, nd: true, spd: rand(0.4, 0.7) });
  return p;
}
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
  const there = S.players.filter((pl) => !pl.over && inside(pl));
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
  if (walkers < VISITORS && rnd() < 0.2 * dt) S.peds.push(visitor());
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
  sfxNear(ND.fx, ND.cz, 1500, 'bell', n);
}

addActions({ cathedral: { run: (pl) => crossPortal(pl) } });

export { EXIT, PORTAL, bells, crossPortal, hushed, portalOf, updCathedral };
