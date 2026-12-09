// Compte en ligne retenu par ce navigateur : la clé que le serveur a donnée et le pseudo, dans le
// localStorage (relu par sanitizeAccount, comme toute donnée du stockage).
import { sanitizeAccount } from '../game/saveFormat.js';

const KEY = 'gtb.account';

function savedAccount() {
  try {
    return sanitizeAccount(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return null;
  }
}
function storeAccount(key, name) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ key, name }));
  } catch {
    /* stockage indisponible : il faudra une passkey ou un code pour revenir */
  }
}
function forgetAccount() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* rien à oublier */
  }
}

export { forgetAccount, savedAccount, storeAccount };
