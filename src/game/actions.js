// Actions d'un joueur hors déplacement (touches, menus) : la même fonction tourne en solo sur le joueur local
// et sur le serveur pour le joueur qui l'a demandée (pur : partagé par le serveur et le navigateur).
// Chaque action reçoit le joueur et un argument déjà validé, et renvoie la réponse affichée par l'interface.
import { cycleBoulMode, toggleBeam, toggleLights, toggleSignal } from '../entities/player.js';
import { buyBeer } from './cliches.js';

const ACTIONS = {
  signal: { ok: (v) => v === -1 || v === 1 || v === 2, run: (pl, v) => toggleSignal(pl, v) },
  lights: { run: (pl) => toggleLights(pl) },
  beam: { run: (pl) => toggleBeam(pl) },
  boulMode: { run: (pl) => cycleBoulMode(pl) },
  beer: { run: (pl) => buyBeer(pl) },
};

/** Ajoute des actions (menus de la banque, du casino...), chacune avec son contrôle d'argument. */
function addActions(list) {
  Object.assign(ACTIONS, list);
}

/**
 * Lance l'action `name` pour `pl`. Renvoie sa réponse, ou null si l'action n'existe pas ou si l'argument
 * est refusé (message venu du réseau).
 */
function runAction(pl, name, arg) {
  if (typeof name !== 'string' || !Object.hasOwn(ACTIONS, name)) return null;
  const a = ACTIONS[name];
  if (a.ok ? !a.ok(arg, pl) : arg !== undefined && arg !== null) return null;
  return a.run(pl, arg) ?? true;
}

export { ACTIONS, addActions, runAction };
