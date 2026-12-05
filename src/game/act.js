// Côté navigateur : lance une action du joueur local (voir game/actions.js). En solo, elle s'applique tout de
// suite ; en ligne, le serveur la joue et répond. Renvoie toujours une promesse de la réponse.
import { player } from '../core/state.js';
import { isOnline, requestAction } from '../net/client.js';
import { runAction } from './actions.js';

function act(name, arg) {
  if (isOnline()) return requestAction(name, arg);
  return Promise.resolve(runAction(player, name, arg));
}

export { act };
