// Progression d'un joueur en ligne, gardée par le serveur d'une session à l'autre (pur : le serveur l'utilise).
// Même format que la sauvegarde du solo, relu par la même validation (saveFormat.js), avec les étoiles en
// plus : se déconnecter ne doit pas suffire à semer la police. Le monde (Bourse, heure) n'en fait pas partie.
import { AMMO, WEAP } from '../entities/player.js';
import { MODELS } from '../entities/vehicles.js';
import { EXIT } from '../systems/cathedral.js';
import { freshDrunk } from '../systems/drunk.js';
import { freshFisc } from '../systems/fisc.js';
import { COMPANIES } from '../systems/market.js';
import { HOMES, LOOKS } from '../systems/poi.js';
import { insideSolid } from '../world/city.js';
import { inCathedral } from '../world/notredame.js';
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
};

/** Progression de `pl`, prête à être enregistrée (JSON). */
function progressOf(pl) {
  const onFoot = !pl.car,
    inND = onFoot && inCathedral(pl.x, pl.y);
  return {
    v: 1,
    map: MAP_VERSION,
    savedAt: Date.now(),
    // en voiture, la position de la voiture ; dans Notre-Dame, le parvis
    x: Math.round(inND ? EXIT.x : onFoot ? pl.x : pl.car.x),
    y: Math.round(inND ? EXIT.y : onFoot ? pl.y : pl.car.y),
    hp: Math.max(1, Math.round(pl.hp)),
    armor: Math.round(pl.armor),
    money: pl.money,
    weapon: pl.weapon,
    owned: pl.owned,
    cars: pl.cars,
    homes: pl.homes,
    look: pl.look,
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
    wanted: Math.round(pl.wanted || 0),
  };
}

/** Progression relue (base de données, donc à valider comme le reste), ou null si inutilisable. */
function readProgress(raw) {
  const d = sanitizeSave(raw, KNOWN);
  if (!d) return null;
  const w = raw.wanted;
  d.wanted = Number.isInteger(w) ? Math.min(MAX_WANTED, Math.max(0, w)) : 0;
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
    wanted: d.wanted,
    objs: new Set(d.objectives),
  });
  // une position dans un mur (carte modifiée depuis) : on garde le point de départ donné par le serveur
  if (d.map === MAP_VERSION && Number.isFinite(d.x) && Number.isFinite(d.y) && !insideSolid(d.x, d.y)) {
    pl.x = d.x;
    pl.y = d.y;
  }
}

export { KNOWN, applyProgress, progressOf, readProgress };
