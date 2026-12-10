// Raccourcis de console pour tester en développement. Chargé seulement par le serveur de dev (voir main.js) :
// le build de production ne le contient pas.
import { S, player } from './core/state.js';
import { saveGame } from './game/save.js';
import { isOnline } from './net/client.js';

window.gtb = {
  S,
  player,
  /** Ajoute de l'argent à la partie solo et l'enregistre. */
  give(n = 50_000_000) {
    if (isOnline()) return "En ligne, l'argent est tenu par le serveur : ça ne marche qu'en solo.";
    if (!S.running) return "Lance d'abord une partie solo.";
    player.money += n;
    saveGame();
    return player.money;
  },
};
console.info('Dev : gtb.give() ajoute 50 M€ à la partie solo.');
