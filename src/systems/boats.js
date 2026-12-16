// Bateaux-mouches et péniches sur la Seine : ils vont et viennent en passant sous les ponts.
// À pied, on saute sur un bateau depuis un pont ou un quai bas (Espace), et on en redescend sur un quai bas.
import { S, player } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { ORIGIN, WORLD } from '../world/layout.js';
import { PATH, STRIPS, WATER_Y, fromWall } from '../world/quais.js';
import { RIVER_MID, bridgeAt } from '../world/seine.js';

const MARGIN = 2500; // ils filent au-delà de la ville avant de faire demi-tour (hors de vue)
const KINDS = {
  peniche: { len: 220, w: 44, deck: 12, speed: 0.8 },
  mouche: { len: 240, w: 50, deck: 12, speed: 1.2 },
};
// deux sens, chacun sur sa moitié de la rivière ; les piles des ponts sont près des berges et au milieu
const LANE = 70;
const BOATS = [];
[
  ['peniche', 1, 0.1],
  ['mouche', 1, 0.45],
  ['peniche', 1, 0.8],
  ['mouche', -1, 0.2],
  ['peniche', -1, 0.55],
  ['mouche', -1, 0.9],
].forEach(([kind, dir, t]) =>
  BOATS.push({
    kind,
    dir,
    ...KINDS[kind],
    x: -MARGIN + t * (WORLD + 2 * MARGIN),
    y: RIVER_MID + dir * LANE,
    hull: kind === 'peniche' ? ['#2a2522', '#6b4a2a', '#2f4f6f'][BOATS.length % 3] : '#f2f2ee',
  }),
);

/** Le bateau sous ce point (pont ou quai), s'il y en a un assez près pour sauter. */
function boatBelow(x, y, reach) {
  return (
    BOATS.find(
      (b) => inParis(b.x) && Math.abs(x - b.x) < b.len / 2 - 14 && Math.abs(y - b.y) < b.w / 2 + reach,
    ) || null
  );
}
/** Hors de Paris, les quais bas n'ont pas de sortie : on n'y monte pas à bord, et on n'y débarque pas. */
const inParis = (x) => x > ORIGIN && x < WORLD - ORIGIN;
/** Pose le joueur sur la promenade d'un quai bas. */
function landOn(pl, strip) {
  pl.boat = null;
  pl.z = pl.vz = 0;
  pl.low = true;
  pl.x = Math.max(ORIGIN + 10, Math.min(WORLD - ORIGIN - 10, pl.x));
  pl.y = fromWall(strip.bank, PATH.mid);
}

/** Où sauter depuis la position du joueur à pied : { boat } pour monter, { strip } pour descendre, sinon null. */
function jumpTarget(pl) {
  if (pl.car) return null;
  if (pl.boat) {
    const s = STRIPS.find((q) => Math.abs((q.y0 + q.y1) / 2 - pl.y) < 180);
    return s ? { strip: s } : null;
  }
  if (pl.low) return 'quai'; // sur un quai bas : un bateau qui longe le quai
  return bridgeAt(pl.x, pl.y) ? 'pont' : null;
}
function boatToBoard(pl) {
  const t = jumpTarget(pl);
  if (!t || t.strip) return null;
  return boatBelow(pl.x, pl.y, t === 'pont' ? 8 : 150);
}

/** Espace à pied : sauter sur un bateau ou en redescendre. Renvoie le message à afficher, ou null. */
function jumpBoat(pl = player) {
  const t = jumpTarget(pl);
  if (t && t.strip) {
    landOn(pl, t.strip);
    return '🦶 Sur le quai !';
  }
  const b = boatToBoard(pl);
  if (!b) return null;
  pl.z = pl.vz = 0;
  pl.boat = b;
  pl.low = false;
  pl.x = Math.max(b.x - b.len / 2 + 16, Math.min(b.x + b.len / 2 - 16, pl.x));
  pl.y = b.y;
  return b.kind === 'peniche' ? '⛴️ À bord de la péniche !' : '📸 À bord du bateau-mouche !';
}

/** Texte d'aide à afficher, ou ''. */
function boatHint(pl = player) {
  if (pl.car) return '';
  if (pl.boat) return jumpTarget(pl) ? 'Espace — Sauter sur le quai' : '';
  const b = boatToBoard(pl);
  return b ? `Espace — Sauter sur ${b.kind === 'peniche' ? 'la péniche' : 'le bateau-mouche'}` : '';
}

function updBoats(dt) {
  for (const b of BOATS) {
    const dx = b.dir * b.speed * dt;
    b.x += dx;
    if (b.x > WORLD + MARGIN) b.x = -MARGIN;
    if (b.x < -MARGIN) b.x = WORLD + MARGIN;
    for (const pl of S.players) carry(pl, b, dx);
  }
}
/** Le joueur à bord est porté par le bateau, et reste sur son pont. */
function carry(pl, b, dx) {
  if (pl.boat !== b) return;
  if (!inParis(b.x)) {
    // le bateau quitte Paris : on dépose le joueur sur le quai bas le plus proche
    const s = STRIPS.reduce((q, r) =>
      Math.abs((r.y0 + r.y1) / 2 - pl.y) < Math.abs((q.y0 + q.y1) / 2 - pl.y) ? r : q,
    );
    landOn(pl, s);
    return;
  }
  pl.x = Math.max(b.x - b.len / 2 + 14, Math.min(b.x + b.len / 2 - 14, pl.x + dx));
  pl.y = Math.max(b.y - b.w / 2 + 8, Math.min(b.y + b.w / 2 - 8, pl.y));
}

const deckY = (b) => WATER_Y + b.deck;
/** Bateau qui navigue sous le point (x, y). */
const boatUnder = (x, y) => BOATS.find((b) => Math.abs(b.x - x) < b.len / 2 && Math.abs(b.y - y) < b.w / 2);
const nearBoat = (x, y, d) => BOATS.some((b) => hyp(b.x - x, b.y - y) < d);

export { BOATS, LANE as BOAT_LANE, boatHint, boatUnder, deckY, jumpBoat, nearBoat, updBoats };
