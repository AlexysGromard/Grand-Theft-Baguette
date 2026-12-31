// État global du jeu : monde (S), joueurs, caméra, manif, souris, clavier.
import { ORIGIN } from '../world/layout.js';
import { freshFisc } from '../systems/fisc.js';
import { RATE0, freshAV } from '../systems/finance.js';

/* ================= ÉTAT ================= */
// Le monde, commun à tous les joueurs. L'état personnel de chaque joueur est dans son objet (makePlayer).
const S = {
  market: null, // Bourse de Paname (systems/market.js), créée à la première cotation
  marketSaved: null, // derniers cours de la sauvegarde
  news: null, // dernière nouvelle de la Bourse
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
  missionProps: [], // objets des missions (systems/actorProps.js)
  bonnClosed: 0, // le bonneteur a fui : temps avant son retour
  broken: [], // mobilier cassé en ce moment (effacé du décor fusionné)
  parking: [], // places des voitures garées au lancement, où la ville les remet (systems/repair.js)
  propsV: 0, // change à chaque mobilier cassé ou réparé : le rendu et le réseau se remettent à jour
  skids: [],
  players: [],
  time: 0,
  clock: 9, // heure du jour (systems/daynight.js)
  day: 2, // jour de la partie, 0 = lundi : on commence un mercredi
  event: null, // événement parisien en cours (game/events.js)
  rate: RATE0, // taux directeur (systems/finance.js), recalculé à chaque cotation
  running: false,
  paused: false,
  shop: null,
  dangers: [], // coups de feu, explosions entendus (systems/danger.js)
  thief: null, // joueur pour qui le Louvre est fermé la nuit (systems/heist.js)
  restos: [], // stands ouverts après un don (systems/restos.js)
  runs: [], // parties de mission en cours (systems/missions.js)
  muted: false,
};
/**
 * Commandes d'un joueur pour la prochaine étape de simulation, remplies par le navigateur (game/local.js)
 * ou reçues du réseau. fwd, strafe : accélérateur et direction, de -1 à 1 ; mx, my : direction de marche dans le
 * monde (plus courte que 1 : au pas) ; look : point (lookX, lookY) vers lequel se tourner ; turn : se tourner dans le sens de la marche ;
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
  aimHeld: false, // clic droit ou LT maintenu : l'arme est braquée, dans toutes les vues
  turn: false,
  look: false,
  lookX: 0,
  lookY: 0,
  up: null, // montée du tir (3e personne) ; null : à plat
  fire: false,
  use: false, // E maintenue (action d'une étape de mission)
  brake: false,
  jump: false,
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
  heat: 0, // points de recherche accumulés (systems/wanted.js)
  search: false, // hors de vue : les flics fouillent autour de lkx, lky
  lkx: 0,
  lky: 0,
  seen: false,
  seeT: 0,
  patrolT: 0, // après une poursuite : les voitures ratissent encore le quartier
  hot5: 0, // temps passé à 5 étoiles sans être semé (l'armée arrive au bout de ARMY_AFTER)
  blockT: 300, // prochain barrage
  call: null, // témoin en train d'appeler la police (entities/peds.js)
  heist: null, // vol de la Joconde en cours (systems/heist.js)
  louvreT: 0, // casse du Louvre : délai avant que le musée rouvre
  vanT: 0, // fourgon blindé : délai avant le prochain
  fenceT: 0, // garage : délai avant qu'il rachète une autre voiture volée
  prefTries: 0, // guichets de préfecture visités pour le même papier
  rentT: 0, // loyers : temps depuis le dernier encaissement
  taxT: 0, // impôts : temps depuis le dernier prélèvement
  financeT: 0, // banque : temps depuis la dernière échéance
  clicheT: 0,
  metroFrom: null,
  mission: null, // étape de mission affichée (systems/missions.js)
  talk: [], // répliques récentes des personnages : { n, name, emoji, color, text }
  choice: null, // choix à faire en mission : { n, prompt, options: [{ id, label }] }
  invite: null, // équipe qu'on peut rejoindre ici : { story, id, name, title }
  busy: {}, // histoires jouées par un autre joueur : id -> pseudo
  replay: null, // mission à rejouer, choisie dans la liste « Missions »
  lent: null, // armes prêtées par une mission : id -> { owned, ammo } d'avant le prêt (jamais sauvegardées)
  carry: null, // objet de mission porté, visible des autres : 'dossier' | 'toile' | 'mallette'
};
/** Munitions de chaque arme à feu ou de jet (voir WEAPONS dans entities/player.js). */
const noAmmo = () => ({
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
});
function makePlayer(x = 1526 + ORIGIN, y = 1526 + ORIGIN) {
  return {
    cmd: idleCmd(),
    x,
    y,
    z: 0, // hauteur des pieds au-dessus du sol, pendant un saut (entities/jump.js)
    vz: 0,
    a: 0,
    hp: 100,
    armor: 0,
    money: 300,
    car: null,
    weapon: 'fists',
    owned: { fists: true },
    cars: [], // modèles achetés à la concession
    boulMode: 'pointer',
    ammo: noAmmo(),
    look: 'mariniere', // tenue achetée à la friperie
    looks: ['mariniere'], // tenues dans l'armoire
    homes: [], // biens immobiliers (loyers)
    garage: {}, // voitures rangées au parking de chaque appartement (systems/homes.js)
    carSt: {}, // état de chaque voiture achetée, gardé quand on la range : { hp, color, tuned }
    safe: 0, // argent dans le coffre-fort de l'appartement : on ne le perd pas en mourant
    drunk: { alc: 0, peak: 0, hang: 0, fast: 0, inv: 0 }, // alcool (systems/drunk.js)
    patron: false, // table secrète du casino débloquée
    held: '', // aliment du sac tenu à la place de l'arme (systems/inventory.js)
    lastHeld: '',
    eating: null, // geste en cours { id, t, time, hit }
    eatCd: 0,
    buffs: {}, // effets en cours : nom -> images restantes
    frigo: {}, // aliment du frigo -> images avant qu'il revienne
    ateId: '', // dernier aliment avalé, et un compteur, pour les interfaces
    ateN: 0,
    emote: null, // geste en cours, visible de tous (systems/emotes.js)
    vest: false, // gilet pare-balles porté (tant qu'il reste de l'armure)
    cd: 0,
    walk: 0,
    moving: false,
    arrest: 0,
    kx: 0,
    ky: 0,
    hitCd: 0,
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
    taxEvery: 30, // minutes de jeu entre deux prélèvements (réglage du joueur)
    story: { done: {}, cd: {}, flags: {}, at: {} }, // progression de la campagne (missions/progress.js)
    inv: {}, // inventaire : id d'objet -> quantité
    tuto: false, // tutoriel terminé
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
  noAmmo,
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
