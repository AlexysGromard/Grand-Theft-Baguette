// Bateaux-mouches et péniches sur la Seine : ils vont et viennent en passant sous les ponts.
// À pied, on saute sur un bateau depuis un pont ou un quai bas (Espace), et on en redescend sur un quai bas.
import { player } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { ORIGIN, WORLD } from '../world/layout.js';
import { STRIPS, WATER_Y } from '../world/quais.js';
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
  return BOATS.find((b) => Math.abs(x - b.x) < b.len / 2 - 14 && Math.abs(y - b.y) < b.w / 2 + reach) || null;
}

/** Où sauter depuis la position du joueur à pied : { boat } pour monter, { strip } pour descendre, sinon null. */
function jumpTarget() {
  if (player.car) return null;
  if (player.boat) {
    const s = STRIPS.find((q) => Math.abs((q.y0 + q.y1) / 2 - player.y) < 180);
    return s ? { strip: s } : null;
  }
  if (player.low) return 'quai'; // sur un quai bas : un bateau qui longe le quai
  return bridgeAt(player.x, player.y) ? 'pont' : null;
}
function boatToBoard() {
  const t = jumpTarget();
  if (!t || t.strip) return null;
  return boatBelow(player.x, player.y, t === 'pont' ? 8 : 150);
}

/** Espace à pied : sauter sur un bateau ou en redescendre. Renvoie le message à afficher, ou null. */
function jumpBoat() {
  const t = jumpTarget();
  if (t && t.strip) {
    player.boat = null;
    player.y = (t.strip.y0 + t.strip.y1) / 2;
    player.low = true;
    return '🦶 Sur le quai !';
  }
  const b = boatToBoard();
  if (!b) return null;
  player.boat = b;
  player.low = false;
  player.x = Math.max(b.x - b.len / 2 + 16, Math.min(b.x + b.len / 2 - 16, player.x));
  player.y = b.y;
  return b.kind === 'peniche' ? '⛴️ À bord de la péniche !' : '📸 À bord du bateau-mouche !';
}

/** Texte d'aide à afficher, ou ''. */
function boatHint() {
  if (player.car) return '';
  if (player.boat) return jumpTarget() ? 'Espace — Sauter sur le quai' : '';
  const b = boatToBoard();
  return b ? `Espace — Sauter sur ${b.kind === 'peniche' ? 'la péniche' : 'le bateau-mouche'}` : '';
}

function updBoats(dt) {
  for (const b of BOATS) {
    const dx = b.dir * b.speed * dt;
    b.x += dx;
    if (b.x > WORLD + MARGIN) b.x = -MARGIN;
    if (b.x < -MARGIN) b.x = WORLD + MARGIN;
    if (player.boat !== b) continue;
    if (b.x < ORIGIN || b.x > WORLD - ORIGIN) {
      // le bateau quitte Paris : on dépose le joueur sur le quai bas le plus proche
      const s = STRIPS.reduce((q, r) =>
        Math.abs((r.y0 + r.y1) / 2 - player.y) < Math.abs((q.y0 + q.y1) / 2 - player.y) ? r : q,
      );
      player.boat = null;
      player.low = true;
      player.y = (s.y0 + s.y1) / 2;
      continue;
    }
    // le joueur est porté, et reste sur le pont du bateau
    player.x = Math.max(b.x - b.len / 2 + 14, Math.min(b.x + b.len / 2 - 14, player.x + dx));
    player.y = Math.max(b.y - b.w / 2 + 8, Math.min(b.y + b.w / 2 - 8, player.y));
  }
}

const deckY = (b) => WATER_Y + b.deck;
const nearBoat = (x, y, d) => BOATS.some((b) => hyp(b.x - x, b.y - y) < d);

export { BOATS, LANE as BOAT_LANE, boatHint, deckY, jumpBoat, nearBoat, updBoats };
