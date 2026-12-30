// Progression d'un joueur en ligne, gardée par le serveur d'une session à l'autre (pur : le serveur l'utilise).
// Même format que la sauvegarde du solo, relu par la même validation (saveFormat.js), avec les étoiles en
// plus : se déconnecter ne doit pas suffire à semer la police. Le monde (Bourse, heure) n'en fait pas partie.
import { AMMO, WEAP } from '../entities/player.js';
import { missionIds } from '../missions/registry.js';
import { storyToSave } from '../missions/progress.js';
import { MODELS } from '../entities/vehicles.js';
import { venueExit } from '../systems/venues.js';
import { freshDrunk } from '../systems/drunk.js';
import { freshFisc } from '../systems/fisc.js';
import { COMPANIES } from '../systems/market.js';
import { HOMES, LOOKS } from '../systems/poi.js';
import { insideSolid } from '../world/city.js';
import { PLACES } from '../world/homes.js';
import { VALET_TIP, homeExit, rememberCars } from '../systems/homes.js';
import { HEAT_STARS } from '../systems/wanted.js';
import { patronLoad, patronSave } from './casino.js';
import { OBJ, doneBy } from './objectives.js';
import { sanitizeSave } from './saveFormat.js';

const MAP_VERSION = 2;
const MAX_WANTED = 5;

/** Ce que la validation accepte : armes, objectifs, véhicules, biens, tenues et entreprises qui existent. */
const KNOWN = {
  weapons: WEAP,
  ammo: AMMO,
  objectives: OBJ.map((o) => o.id),
  cars: Object.keys(MODELS).filter((k) => MODELS[k].tier || MODELS[k].cat),
  homes: Object.keys(HOMES),
  looks: Object.keys(LOOKS),
  companies: COMPANIES.map((c) => c.id),
  places: PLACES,
  // relu à chaque validation : les missions de test s'ajoutent après le chargement
  get missions() {
    return missionIds();
  },
};

/** Progression de `pl`, prête à être enregistrée (JSON). */
function progressOf(pl) {
  rememberCars(pl);
  const onFoot = !pl.car,
    at = onFoot ? pl : pl.car,
    // dans un monument, sa porte sur la ville ; dans un appartement ou son parking, la porte cochère
    out = (onFoot && venueExit(pl.x, pl.y)) || homeExit(at.x, at.y);
  return {
    v: 1,
    map: MAP_VERSION,
    savedAt: Date.now(),
    // en voiture, la position de la voiture
    x: Math.round(out ? out.x : at.x),
    y: Math.round(out ? out.y : at.y),
    hp: Math.max(1, Math.round(pl.hp)),
    armor: Math.round(pl.armor),
    // un voiturier encore en route : son pourboire n'est pas perdu si la partie s'arrête là
    money: pl.money + (pl.valet ? VALET_TIP : 0),
    weapon: pl.weapon,
    owned: pl.owned,
    cars: pl.cars,
    homes: pl.homes,
    look: pl.look,
    looks: pl.looks,
    garage: pl.garage,
    carSt: pl.carSt,
    safe: pl.safe,
    patron: pl.patron,
    ammo: pl.ammo,
    permis: pl.permis,
    bagDur: pl.bagDur,
    bank: pl.bank,
    livret: pl.livret,
    shares: pl.shares,
    cost: pl.cost,
    fisc: { ...pl.fisc, last: null },
    ldds: pl.ldds,
    loans: pl.loans,
    bonds: pl.bonds,
    av: pl.av,
    objectives: [...doneBy(pl)],
    jobs: pl.jobs || 0,
    louvreT: Math.round(pl.louvreT || 0),
    vanT: Math.round(pl.vanT || 0),
    fenceT: Math.round(pl.fenceT || 0),
    wanted: Math.round(pl.wanted || 0),
    story: storyToSave(pl),
    inv: pl.inv,
    tuto: pl.tuto,
    ...patronSave(pl),
  };
}

/** Étoiles enregistrées : sans elles, recharger la partie juste après un braquage effaçait la police. */
const readWanted = (w) => (Number.isInteger(w) ? Math.min(MAX_WANTED, Math.max(0, w)) : 0);
/** Les étoiles retrouvées : la police repart de l'endroit où le joueur réapparaît. */
function restoreWanted(pl, w) {
  Object.assign(pl, { wanted: w, heat: HEAT_STARS[w], calm: 0, search: false, lkx: pl.x, lky: pl.y });
}

/** Progression relue (base de données, donc à valider comme le reste), ou null si inutilisable. */
function readProgress(raw) {
  const d = sanitizeSave(raw, KNOWN);
  if (!d) return null;
  d.wanted = readWanted(raw.wanted);
  return d;
}

/** Remet la progression `d` (déjà validée) sur le joueur `pl`. */
function applyProgress(pl, d) {
  Object.assign(pl, {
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
    jobs: d.jobs,
    louvreT: d.louvreT || 0,
    vanT: d.vanT || 0,
    fenceT: d.fenceT || 0,
    story: structuredClone(d.story),
    inv: { ...d.inv },
    tuto: d.tuto,
    objs: new Set(d.objectives),
  });
  // une position dans un mur (carte modifiée depuis) : on garde le point de départ donné par le serveur
  if (d.map === MAP_VERSION && Number.isFinite(d.x) && Number.isFinite(d.y) && !insideSolid(d.x, d.y)) {
    pl.x = d.x;
    pl.y = d.y;
  }
  restoreWanted(pl, d.wanted || 0);
  patronLoad(pl, d.patronWon, d.patronLeft);
}

export { KNOWN, applyProgress, progressOf, readProgress, readWanted, restoreWanted };
