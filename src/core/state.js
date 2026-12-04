// État global du jeu : monde (S), joueurs, caméra, manif, souris, clavier.
import { ORIGIN } from '../world/layout.js';

/* ================= ÉTAT ================= */
// Le monde, commun à tous les joueurs. L'état personnel de chaque joueur est dans son objet (makePlayer).
const S = {
  cars: [],
  peds: [],
  bullets: [],
  parts: [],
  texts: [],
  pickups: [],
  gas: [],
  nades: [],
  skids: [],
  players: [],
  time: 0,
  running: false,
  paused: false,
  shop: null,
  noise: null,
  muted: false,
  allDone: false,
};
/**
 * Commandes d'un joueur pour la prochaine étape de simulation, remplies par le navigateur (game/local.js)
 * ou reçues du réseau. fwd, strafe : touches de direction (-1, 0, 1) ; mx, my : direction de marche dans le
 * monde ; look : point (lookX, lookY) vers lequel se tourner ; turn : se tourner dans le sens de la marche ;
 * yaw : cap de la caméra (sortie de voiture) ; steering : réglage de direction (voir STEERING).
 * La simulation leur fait confiance : venues du réseau, elles doivent d'abord être validées (nombres finis
 * et bornés, booléens), comme les états dans net/protocol.js.
 */
const idleCmd = () => ({
  fwd: 0,
  strafe: 0,
  mx: 0,
  my: 0,
  run: false,
  aiming: false,
  turn: false,
  look: false,
  lookX: 0,
  lookY: 0,
  fire: false,
  brake: false,
  yaw: 0,
  steering: 'normal',
});
// État propre à chaque joueur, que l'interface lit pour le joueur local à travers S (S.wanted, S.over...).
const PERSONAL = {
  over: null, // mort ou arrêté : { type, t } jusqu'à la réapparition
  wanted: 0,
  calm: 0,
  copT: 0,
  crsAngry: 0,
  lawHitCd: 0,
  ramCd: 0,
  pedT: 0,
  hurtT: 0,
  gasOn: 0,
  shake: 0,
  flash: 0,
  toasts: [],
  big: null,
  job: null,
  jobs: 0,
  zone: '',
  zoneT: 0,
};
function makePlayer(x = 1526 + ORIGIN, y = 1526 + ORIGIN) {
  return {
    cmd: idleCmd(),
    x,
    y,
    a: 0,
    hp: 100,
    armor: 0,
    money: 300,
    car: null,
    weapon: 'fists',
    owned: { fists: true },
    ammo: { pistol: 0, shotgun: 0 },
    permis: 12,
    cd: 0,
    walk: 0,
    moving: false,
    arrest: 0,
    kx: 0,
    ky: 0,
    hitCd: 0,
    swing: 0,
    bagDur: 0,
    ...structuredClone(PERSONAL),
  };
}
/** Le joueur de ce navigateur. Sur le serveur, il ne fait pas partie de S.players. */
const player = makePlayer();
S.players.push(player);
for (const k of Object.keys(PERSONAL))
  Object.defineProperty(S, k, {
    get: () => player[k],
    set: (v) => {
      player[k] = v;
    },
    enumerable: true,
  });
const cam = { x: player.x, y: player.y };
const M = { x: 1820 + ORIGIN, dir: 1, pause: 0, chantT: 120, nadeT: 300 };
const mouse = { x: 0, y: 0, down: false };
const K = {};
// identifiant unique de chaque voiture, passant ou objet, pour les retrouver d'un message réseau à l'autre
let seq = 0;
const nextId = () => ++seq;
/** Position d'un joueur dans le monde : sa voiture s'il conduit. */
const posOf = (pl) => pl.car || pl;
const pp = () => posOf(player);
/** Joueur en jeu le plus proche de (x, y) qui vérifie `ok`, ou null. */
function nearestPlayer(x, y, ok = () => true) {
  let best = null,
    bd = Infinity;
  for (const pl of S.players) {
    if (pl.over || !ok(pl)) continue;
    const P = posOf(pl),
      d = Math.hypot(P.x - x, P.y - y);
    if (d < bd) {
      bd = d;
      best = pl;
    }
  }
  return best;
}
/** Relâche tout à l'ouverture d'un menu : sinon une touche enfoncée resterait « collée ». */
function releaseInput() {
  for (const k in K) K[k] = false;
  mouse.down = false;
}
const viewR = () => 950;

export {
  K,
  M,
  S,
  cam,
  idleCmd,
  makePlayer,
  mouse,
  nearestPlayer,
  nextId,
  player,
  posOf,
  pp,
  releaseInput,
  viewR,
};
