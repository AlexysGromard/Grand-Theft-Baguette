// Sauvegarde de la progression dans le localStorage (argent, armes, objectifs, permis, position).
import { S, cam, player } from '../core/state.js';
import { insideSolid } from '../world/city.js';
import { venueExit } from '../systems/venues.js';
import { VALET_TIP, homeExit, rememberCars } from '../systems/homes.js';
import { ORIGIN } from '../world/layout.js';
import { OBJ } from './objectives.js';
import { sanitizeSave } from './saveFormat.js';
import { KNOWN, readWanted, restoreWanted } from './progress.js';
import { storyToSave } from '../missions/progress.js';
import { patronLoad, patronSave } from './casino.js';
import { freshDrunk } from '../systems/drunk.js';
import { freshFisc } from '../systems/fisc.js';
import { RATE0 } from '../systems/finance.js';

const KEY = 'gtb.save.v1';
// 2 : Paris décalé de ORIGIN pour faire place au périph et à la banlieue
const MAP_VERSION = 2;
const AUTOSAVE_MS = 5000; // temps réel : la sauvegarde ne dépend pas de la fluidité du jeu

// Valeurs de départ, pour pouvoir recommencer sans recharger la page.
const FRESH = structuredClone({
  x: player.x,
  y: player.y,
  hp: player.hp,
  armor: player.armor,
  money: player.money,
  weapon: player.weapon,
  owned: player.owned,
  cars: player.cars,
  homes: player.homes,
  look: player.look,
  looks: player.looks,
  garage: player.garage,
  carSt: player.carSt,
  safe: player.safe,
  patron: player.patron,
  ammo: player.ammo,
  permis: player.permis,
  bagDur: player.bagDur,
  bank: player.bank,
  livret: player.livret,
  shares: player.shares,
  cost: player.cost,
  fisc: player.fisc,
  ldds: player.ldds,
  loans: player.loans,
  bonds: player.bonds,
  av: player.av,
  story: player.story,
  inv: player.inv,
  tuto: player.tuto,
});

let disabled = false;
let lastSave = performance.now();

function snapshot() {
  rememberCars(player);
  const onFoot = !player.car,
    at = onFoot ? player : player.car,
    // dans un monument, sa porte sur la ville ; dans un appartement ou son parking, la porte cochère
    out = (onFoot && venueExit(player.x, player.y)) || homeExit(at.x, at.y);
  return {
    v: 1,
    map: MAP_VERSION,
    savedAt: Date.now(),
    // en voiture, on sauvegarde la position de la voiture (le joueur réapparaîtra à pied à côté)
    x: out ? out.x : at.x,
    y: out ? out.y : at.y,
    hp: Math.max(1, Math.round(player.hp)),
    armor: Math.round(player.armor),
    // un voiturier encore en route : son pourboire n'est pas perdu si la partie s'arrête là
    money: player.money + (player.valet ? VALET_TIP : 0),
    weapon: player.weapon,
    owned: player.owned,
    cars: player.cars,
    homes: player.homes,
    look: player.look,
    looks: player.looks,
    garage: player.garage,
    carSt: player.carSt,
    safe: player.safe,
    patron: player.patron,
    ammo: player.ammo,
    permis: player.permis,
    bagDur: player.bagDur,
    bank: player.bank,
    livret: player.livret,
    shares: player.shares,
    cost: player.cost,
    fisc: { ...player.fisc, last: null },
    ldds: player.ldds,
    loans: player.loans,
    bonds: player.bonds,
    av: player.av,
    market: S.market ? S.market.price : S.marketSaved,
    rate: S.rate,
    day: S.day,
    clock: S.clock,
    objectives: OBJ.filter((o) => o.done).map((o) => o.id),
    jobs: S.jobs || 0,
    louvreT: Math.round(player.louvreT || 0),
    vanT: Math.round(player.vanT || 0),
    fenceT: Math.round(player.fenceT || 0),
    wanted: Math.round(player.wanted || 0),
    story: storyToSave(player),
    inv: player.inv,
    tuto: player.tuto,
    ...patronSave(player),
  };
}

function saveGame() {
  if (disabled || !S.running || S.over) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot()));
  } catch {
    /* stockage indisponible : on joue sans sauvegarde */
  }
}

function readSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY)),
      d = sanitizeSave(raw, KNOWN);
    if (d) d.wanted = readWanted(raw.wanted);
    return d;
  } catch {
    return null;
  }
}

function applyState(d) {
  Object.assign(player, {
    hp: d.hp,
    armor: d.armor,
    money: d.money,
    weapon: d.weapon,
    owned: structuredClone(d.owned),
    cars: [...d.cars],
    homes: [...d.homes],
    look: d.look,
    looks: [...d.looks],
    garage: structuredClone(d.garage),
    carSt: structuredClone(d.carSt),
    safe: d.safe,
    patron: d.patron,
    drunk: freshDrunk(),
    ammo: structuredClone(d.ammo),
    permis: d.permis,
    bagDur: d.bagDur,
    bank: d.bank,
    livret: d.livret,
    shares: { ...d.shares },
    cost: { ...d.cost },
    fisc: { ...freshFisc(), ...d.fisc },
    ldds: d.ldds,
    loans: structuredClone(d.loans),
    bonds: structuredClone(d.bonds),
    av: { ...d.av },
    louvreT: d.louvreT || 0,
    vanT: d.vanT || 0,
    fenceT: d.fenceT || 0,
    story: structuredClone(d.story || { done: {}, cd: {}, flags: {} }),
    inv: { ...d.inv },
    tuto: !!d.tuto,
    replay: null,
  });
  // les cours repartent des derniers connus (le marché est recréé à la première cotation)
  S.market = null;
  S.marketSaved = d.market;
  S.rate = d.rate;
  S.day = d.day;
  S.clock = d.clock;
  const shift = d.map < MAP_VERSION ? ORIGIN : 0,
    x = d.x + shift,
    y = d.y + shift;
  // une position dans un mur (carte modifiée entre deux versions) -> point de départ
  const ok = Number.isFinite(x) && Number.isFinite(y) && !insideSolid(x, y);
  player.x = ok ? x : FRESH.x;
  player.y = ok ? y : FRESH.y;
  cam.x = player.x;
  cam.y = player.y;
  restoreWanted(player, d.wanted || 0);
  patronLoad(player, d.patronWon, d.patronLeft);
  const done = new Set(d.objectives || []);
  for (const o of OBJ) o.done = done.has(o.id);
  S.allDone = OBJ.every((o) => o.done);
  S.jobs = d.jobs || 0;
}

/** Charge la sauvegarde si elle existe. Renvoie ses infos (pour l'écran titre) ou null. */
function loadGame() {
  const d = readSave();
  if (!d) return null;
  applyState(d);
  return { money: d.money, objectives: (d.objectives || []).length, total: OBJ.length, savedAt: d.savedAt };
}

/** Efface la sauvegarde et remet le joueur à zéro. */
function resetGame() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* rien à effacer */
  }
  applyState({ ...structuredClone(FRESH), objectives: [], jobs: 0, rate: RATE0, day: 2, clock: 9 });
}

/** Sauvegarde automatique toutes les 5 s, appelée à chaque frame de simulation. */
function updSave() {
  const now = performance.now();
  if (now - lastSave >= AUTOSAVE_MS) {
    lastSave = now;
    saveGame();
  }
}

function disableSave() {
  disabled = true;
}

/** Départ à zéro pour le multijoueur : la sauvegarde solo n'est ni lue ni écrasée. */
function freshOnline() {
  disableSave();
  applyState({ ...structuredClone(FRESH), objectives: [], jobs: 0, rate: RATE0, day: 2, clock: 9 });
}

addEventListener('pagehide', saveGame);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveGame();
});

export { disableSave, freshOnline, loadGame, resetGame, saveGame, updSave };
