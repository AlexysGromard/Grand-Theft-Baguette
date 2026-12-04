// État global du jeu : monde (S), joueur, caméra, manif, souris, clavier.
import { ORIGIN } from '../world/layout.js';

/* ================= ÉTAT ================= */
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
  toasts: [],
  big: null,
  time: 0,
  wanted: 0,
  calm: 0,
  flash: 0,
  shake: 0,
  running: false,
  paused: false,
  over: null,
  shop: null,
  zone: '',
  zoneT: 0,
  noise: null,
  crsAngry: 0,
  copT: 0,
  lawHitCd: 0,
  ramCd: 0,
  gasOn: 0,
  hurtT: 0,
  muted: false,
  allDone: false,
};
/**
 * Commandes d'un joueur pour la prochaine étape de simulation, remplies par le navigateur (game/local.js)
 * ou reçues du réseau. fwd, strafe : touches de direction (-1, 0, 1) ; mx, my : direction de marche dans le
 * monde ; look : point (lookX, lookY) vers lequel se tourner ; turn : se tourner dans le sens de la marche ;
 * yaw : cap de la caméra (sortie de voiture) ; steering : réglage de direction (voir STEERING).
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
const player = {
  cmd: idleCmd(),
  x: 1526 + ORIGIN,
  y: 1526 + ORIGIN,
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
};
const cam = { x: player.x, y: player.y };
const M = { x: 1820 + ORIGIN, dir: 1, pause: 0, chantT: 120, nadeT: 300 };
const mouse = { x: 0, y: 0, down: false };
const K = {};
const pp = () => player.car || player;
/** Relâche tout à l'ouverture d'un menu : sinon une touche enfoncée resterait « collée ». */
function releaseInput() {
  for (const k in K) K[k] = false;
  mouse.down = false;
}
const viewR = () => 950;

export { K, M, S, cam, idleCmd, mouse, player, pp, releaseInput, viewR };
