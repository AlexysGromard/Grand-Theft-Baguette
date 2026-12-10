// Côté navigateur : lance une action du joueur local (voir game/actions.js). En solo, elle s'applique tout de
// suite ; en ligne, le serveur la joue et répond. Renvoie toujours une promesse de la réponse.
import { player } from '../core/state.js';
import { isOnline, requestAction } from '../net/client.js';
import { runAction } from './actions.js';
import { saveGame } from './save.js';

function act(name, arg) {
  if (isOnline()) return requestAction(name, arg);
  const r = runAction(player, name, arg);
  // en solo, une mise perdue ou un ticket perdant est enregistré tout de suite : quitter le navigateur
  // de force avant la sauvegarde automatique ne doit pas permettre de rejouer le tirage
  saveGame();
  return Promise.resolve(r);
}

export { act };
