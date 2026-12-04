// Crédits, obligations et assurance vie du joueur, dans le temps du jeu (calculs : systems/finance.js).
import { player } from '../core/state.js';
import { settings } from '../core/settings.js';
import { fmt } from '../core/utils.js';
import { AV, BOND, LOAN, avTick, coupon, loanStep, reprice } from '../systems/finance.js';
import { r2 } from '../systems/fisc.js';
import { toast } from './objectives.js';

const MIN = 3600;

/** Débite le compte courant puis le liquide ; renvoie ce qui n'a pas pu être payé. */
function take(amount) {
  let left = amount;
  for (const k of ['bank', 'money']) {
    const t = Math.min(left, Math.max(0, player[k]));
    player[k] = r2(player[k] - t);
    left = r2(left - t);
  }
  return left;
}

/** Échéances de crédit, à chaque période d'impôts. Un impayé est ajouté au capital, majoré, et te fait ficher. */
function payLoans() {
  if (!player.loans.length) return;
  let paid = 0,
    interest = 0,
    late = 0;
  for (const l of player.loans) {
    reprice(l, Number(settings.taxEvery)); // la période d'impôts se règle en jeu, le taux annuel reste celui signé
    const s = loanStep(l),
      miss = take(s.pay);
    paid = r2(paid + s.pay - miss);
    interest = r2(interest + s.interest);
    if (miss > 0) {
      l.due = r2(l.due + miss * (1 + LOAN.late));
      l.left++;
      l.late = true;
      late = r2(late + miss);
    }
  }
  player.loans = player.loans.filter((l) => l.left > 0 && l.due > 0);
  toast(
    `🏦 Échéances de crédit : -${fmt(paid)} € (dont ${fmt(interest)} € d'intérêts).` +
      (late
        ? ` Impayé de ${fmt(late)} € : +10 %, et te voilà fiché à la Banque de France.`
        : player.loans.length
          ? ''
          : ' Crédit soldé, ton banquier te sourit (presque).'),
  );
}

/** Hors des menus : coupons et remboursement des OAT, intérêts et frais de l'assurance vie. */
function updFinance(dt) {
  const m = dt / MIN;
  let coupons = 0,
    back = 0;
  for (const b of player.bonds) {
    b.age = Math.min(BOND.life, b.age + m);
    while (b.paid < BOND.life / BOND.every && (b.paid + 1) * BOND.every <= b.age + 1e-9) {
      b.paid++;
      coupons = r2(coupons + coupon(b) * b.qty);
      if (b.paid === BOND.life / BOND.every) back += BOND.face * b.qty;
    }
  }
  if (coupons) {
    player.bank = r2(player.bank + coupons + back);
    player.fisc.gains = r2(player.fisc.gains + coupons); // coupons : flat tax au prochain avis
    player.bonds = player.bonds.filter((b) => b.paid < BOND.life / BOND.every);
    toast(
      `🏛️ OAT : +${fmt(coupons)} € de coupons${back ? `, et ${fmt(back)} € de nominal remboursés. L'État a tenu parole` : ''}.`,
    );
  }
  const av = player.av;
  if (av.value <= 0) return;
  av.age += m;
  av.t += m;
  if (av.t >= AV.every) {
    av.t -= AV.every;
    const { euro, fee } = avTick(av);
    toast(
      `🛡️ Assurance vie : ${euro ? `+${fmt(euro)} € du fonds euros, ` : ''}-${fmt(fee)} € de frais de gestion. Ton conseiller te remercie.`,
    );
  }
}

/** Capital restant dû, tous crédits. */
const debtLeft = () => player.loans.reduce((s, l) => s + l.due, 0);
const blacklisted = () => player.loans.some((l) => l.late);

export { blacklisted, debtLeft, payLoans, take, updFinance };
