// Bateaux de la Seine vus par les missions : lequel prendre, où l'attendre, qui est à bord, quand il quitte Paris.
// Les bateaux sont ceux de systems/boats.js, jamais modifiés (ils avancent aussi chez chaque joueur en ligne) ; on
// pose dessus des tireurs (acteurs, option boat). Même approche que R2 « Copie conforme ».
import { hyp } from '../core/utils.js';
import { BOATS } from '../systems/boats.js';
import { ORIGIN, WORLD } from '../world/layout.js';
import { PATH, fromWall } from '../world/quais.js';
import { BRIDGES, bridgeAt } from '../world/seine.js';

const SEC = 60;
const LOOP = WORLD + 2 * 2500, // tour complet d'un bateau, marge hors de la ville comprise (boats.js)
  EXIT = { 1: WORLD - ORIGIN, [-1]: ORIGIN },
  SPAN = WORLD - 2 * ORIGIN; // la Seine dans Paris

const inParis = (x) => x > ORIGIN && x < WORLD - ORIGIN;
/** Distance restant au bateau avant de sortir de Paris. */
const remaining = (b) => ((((EXIT[b.dir] - b.x) * b.dir) % LOOP) + LOOP) % LOOP;
/** Temps avant qu'il quitte Paris, « m:ss ». */
function exitIn(b) {
  const s = Math.ceil(remaining(b) / b.speed / SEC);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Indice du bateau à prendre près de P : déjà dans Paris ou bientôt, et pour au moins `stay` images. `kind` :
 * 'peniche' ou 'mouche' pour s'y limiter.
 */
function pickBoat(P, { kind = null, stay = 75 * SEC } = {}) {
  const cost = (b) => {
    const left = remaining(b),
      wait = Math.max(0, left - SPAN) / b.speed,
      inside = Math.min(left, SPAN) / b.speed;
    return wait * 2 + Math.max(0, stay - inside) * 4 + Math.abs(b.x - P.x) / 6;
  };
  return BOATS.map((b, i) => i)
    .filter((i) => !kind || BOATS[i].kind === kind)
    .sort((i, j) => cost(BOATS[i]) - cost(BOATS[j]))[0];
}

/** Ordonnée de la promenade du quai bas que longe le bateau. */
const quayY = (dir) => fromWall(dir > 0 ? 'S' : 'N', PATH.mid);
/** Point du quai bas, à hauteur du bateau et `ahead` devant lui. */
const abreast = (b, ahead) => ({
  x: Math.min(WORLD - ORIGIN - 60, Math.max(ORIGIN + 60, b.x + b.dir * ahead)),
  y: quayY(b.dir),
});
/** Ponts que le bateau n'a pas encore passés, du plus proche au plus lointain. */
const bridgesAhead = (b) =>
  BRIDGES.filter((br) => inParis(br.x) && (br.x - b.x) * b.dir > br.half).sort((u, v) => (u.x - v.x) * b.dir);

/**
 * Point du quai bas où l'on arrive avant le bateau, le plus près de P : en face de soi s'il n'est pas encore passé,
 * sinon plus loin devant lui. À défaut, à sa hauteur.
 */
function rendezvous(b, P) {
  const y = quayY(b.dir),
    lo = ORIGIN + 120,
    hi = WORLD - ORIGIN - 120,
    from = Math.min(hi, Math.max(lo, P.x));
  for (let k = 0; k < 40; k++) {
    const x = from + b.dir * k * 150;
    if (x < lo || x > hi) break;
    const boatT = ((x - b.x) * b.dir) / b.speed,
      walkT = hyp(x - P.x, y - P.y) / 2.6;
    if (boatT > walkT + 3 * SEC) return { x, y };
  }
  return abreast(b, 160);
}

/**
 * Où l'attendre depuis P : le prochain pont atteignable avant lui (si `bridges`), sinon le quai bas. Le texte
 * dit quoi faire.
 */
function intercept(b, P, bridges = true) {
  if (bridges)
    for (const br of bridgesAhead(b)) {
      const boatT = ((br.x - b.x) * b.dir) / b.speed,
        walkT = hyp(br.x - P.x, b.y - P.y) / 2.6;
      if (boatT > walkT + 3 * SEC && boatT < 45 * SEC)
        return { x: br.x, y: b.y, label: `${br.name} : saute quand elle passe dessous` };
    }
  return { ...rendezvous(b, P), label: 'Le quai bas, sur son passage' };
}

/**
 * `pl` est-il sur le bateau `b` ? Le serveur ignore pl.boat, et sous un pont la position seule le placerait sur
 * le tablier : qui était à bord (`aboard`, un Set gardé par la mission) le reste tant qu'il est dans ses limites.
 */
function onBoard(b, pl, aboard) {
  const within =
      !pl.car && !pl.low && !pl.over && Math.abs(pl.x - b.x) < b.len / 2 && Math.abs(pl.y - b.y) < b.w / 2,
    on = pl.boat === b || (within && (aboard.has(pl) || !bridgeAt(pl.x, pl.y)));
  if (on) aboard.add(pl);
  else aboard.delete(pl);
  return on;
}
/** Nombre de joueurs de `team` à bord (chacun est examiné, pour le suivre sous les ponts). */
const countAboard = (b, team, aboard) => team.filter((pl) => onBoard(b, pl, aboard)).length;

/**
 * Le bateau a-t-il quitté Paris ? `track` = { left } (gardé par la mission) : la distance restante ne fait que
 * baisser, elle remonte d'un coup quand il sort.
 */
function leftParis(b, track) {
  const left = remaining(b),
    passed = left > track.left + 200 || left < 4;
  if (!passed) track.left = left;
  return passed;
}

/** Les hommes abattus partent avec le bateau, au lieu de rester en l'air au-dessus de l'eau. */
function carryFallen(b, riders, track) {
  const dx = b.x - (track.bx ?? b.x);
  track.bx = b.x;
  if (Math.abs(dx) > 100) return;
  for (const p of riders) if (p.hp <= 0) p.x += dx;
}

export {
  BOATS,
  abreast,
  bridgesAhead,
  carryFallen,
  countAboard,
  exitIn,
  inParis,
  intercept,
  leftParis,
  onBoard,
  pickBoat,
  quayY,
  remaining,
  rendezvous,
};
