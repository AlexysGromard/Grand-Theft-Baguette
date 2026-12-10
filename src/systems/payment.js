// Moyens de paiement (pur, testable). Les gros achats se règlent par virement (compte courant d'abord),
// l'armurerie et le cabinet offshore en liquide seulement (pas de traces), le reste en liquide complété par la
// carte. Au téléphone : le compte seul.
import { r2 } from './fisc.js';

const TRANSFER = new Set(['concession', 'immo']),
  CASH_ONLY = new Set(['armurerie', 'offshore']);
/** Poches débitées, dans l'ordre, pour chaque moyen de paiement. */
const POCKETS = { cash: ['money'], bank: ['bank'], card: ['money', 'bank'], transfer: ['bank', 'money'] };

const cashOnly = (kind) => CASH_ONLY.has(kind);
const payWay = (kind, phone = false) =>
  phone ? 'bank' : CASH_ONLY.has(kind) ? 'cash' : TRANSFER.has(kind) ? 'transfer' : 'card';

/** Ce que `pl` peut dépenser chez `kind`. */
const spendable = (pl, kind, phone = false) =>
  r2(POCKETS[payWay(kind, phone)].reduce((t, k) => t + Math.max(0, pl[k]), 0));

/** Débite `amount` (à vérifier avant avec spendable) ; renvoie la part prise sur le compte courant. */
function pay(pl, kind, amount, phone = false) {
  let left = amount,
    card = 0;
  for (const k of POCKETS[payWay(kind, phone)]) {
    const t = r2(Math.min(left, Math.max(0, pl[k])));
    pl[k] = r2(pl[k] - t);
    left = r2(left - t);
    if (k === 'bank') card = t;
  }
  return card;
}

export { cashOnly, pay, payWay, spendable };
