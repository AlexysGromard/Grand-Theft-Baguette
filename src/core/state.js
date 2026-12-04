// État global du jeu : monde (S), joueur, caméra, manif, souris, clavier.
import { ORIGIN } from '../world/layout.js';
import { freshFisc } from '../systems/fisc.js';
import { RATE0, freshAV } from '../systems/finance.js';

/* ================= ÉTAT ================= */
const S = {
  market: null, // Bourse de Paname (systems/market.js), créée à la première cotation
  marketSaved: null, // derniers cours de la sauvegarde
  cars: [],
  peds: [],
  bullets: [],
  parts: [],
  fw: [], // feux d'artifice : fusées et étoiles, en 3D (z : altitude)
  texts: [],
  pickups: [],
  gas: [],
  nades: [],
  boules: [], // pétanque : boules et cochonnet posés au sol
  debris: [], // morceaux de mobilier renversé
  bonnClosed: 0, // le bonneteur a fui : temps avant son retour
  broken: [], // mobilier cassé à effacer du décor fusionné (rendu)
  skids: [],
  toasts: [],
  big: null,
  time: 0,
  clock: 9, // heure du jour (systems/daynight.js)
  day: 2, // jour de la partie, 0 = lundi : on commence un mercredi
  event: null, // événement parisien en cours (game/events.js)
  rate: RATE0, // taux directeur (systems/finance.js), recalculé à chaque cotation
  wanted: 0,
  heat: 0, // points de recherche accumulés (systems/wanted.js)
  search: false, // hors de vue : les flics fouillent autour de lkx, lky
  lkx: 0,
  lky: 0,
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
const player = {
  x: 1526 + ORIGIN,
  y: 1526 + ORIGIN,
  a: 0,
  hp: 100,
  armor: 0,
  money: 300,
  car: null,
  weapon: 'fists',
  owned: { fists: true },
  cars: [], // modèles achetés à la concession
  boulMode: 'pointer',
  ammo: {
    pistol: 0,
    shotgun: 0,
    frf2: 0,
    famas: 0,
    aa52: 0,
    petanque: 0,
    grenade: 0,
    lrac: 0,
    mortier: 0,
    artifice: 0,
  },
  permis: 12,
  look: 'mariniere', // tenue achetée à la friperie
  homes: [], // biens immobiliers (loyers)
  drunk: { alc: 0, peak: 0, hang: 0, fast: 0, inv: 0 }, // alcool (systems/drunk.js)
  patron: false, // table secrète du casino débloquée
  cd: 0,
  walk: 0,
  moving: false,
  arrest: 0,
  kx: 0,
  ky: 0,
  hitCd: 0,
  swing: 0,
  bagDur: 0,
  bank: 0, // compte courant
  livret: 0, // Livret A
  ldds: 0, // Livret de développement durable et solidaire
  loans: [], // crédits en cours (systems/finance.js)
  bonds: [], // lots d'OAT : { qty, rate, age, paid }
  av: freshAV(), // assurance vie
  shares: {}, // actions : id de l'entreprise -> nombre
  cost: {}, // prix de revient des actions (pour la flat tax sur les plus-values)
  fisc: freshFisc(),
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

export { K, M, S, cam, mouse, player, pp, releaseInput, viewR };
