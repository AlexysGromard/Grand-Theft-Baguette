// Crédit, obligations d'État (OAT) et assurance vie. Pur : pas de DOM, testable.
// Comme pour le Livret A, un an de jeu dure 12 minutes : un taux annuel se convertit au prorata des minutes.
import { r2 } from './market.js';

const YEAR = 12; // minutes de jeu par an
const perMin = (annual, minutes) => (annual * minutes) / YEAR;

/* taux directeur : marche aléatoire lente, rappelée vers 3,5 %, entre 0,5 et 9 % */
const RATE0 = 0.035;
function stepRate(rate, rnd) {
  const g = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  return Math.min(0.09, Math.max(0.005, rate + (RATE0 - rate) * 0.003 + g * 0.0004));
}

/* crédit amortissable : échéances constantes, taux fixé à la signature */
// La banque prête au plus `ratio` fois le patrimoine net (sans descendre sous `floor`), et pas plus de `max` en
// tout : sans ce garde-fou, on empruntait le maximum dès le départ pour ne jamais rembourser.
const LOAN = { spread: 0.015, max: 200000, floor: 5000, ratio: 2, early: 0.03, late: 0.1, terms: [4, 8, 12] };
// crédits et lots d'OAT en cours au plus : la sauvegarde n'en garde pas davantage
const MAX_LOANS = 20,
  MAX_BONDS = 100;
/** Échéance constante d'un prêt de principal à r par échéance, sur n échéances. */
const annuity = (principal, r, n) => r2(r ? (principal * r) / (1 - (1 + r) ** -n) : principal / n);
/** Nouveau prêt : rate annuel, minutes entre deux échéances. */
function newLoan(amount, rate, n, minutes) {
  const r = perMin(rate, minutes);
  return { amount, rate, r, n, left: n, due: amount, pay: annuity(amount, r, n) };
}
/** Une échéance : renvoie { pay, interest } et met à jour le capital restant dû. */
function loanStep(l) {
  const interest = r2(l.due * l.r),
    pay = l.left <= 1 ? r2(l.due + interest) : l.pay;
  l.due = r2(Math.max(0, l.due - (pay - interest)));
  l.left--;
  return { pay, interest };
}
/** Change la période entre deux échéances : même taux annuel, échéance recalculée sur ce qui reste dû. */
function reprice(l, minutes) {
  const r = perMin(l.rate, minutes);
  if (r === l.r) return;
  l.r = r;
  l.pay = annuity(l.due, r, l.left);
}
/** Coût total des intérêts d'un prêt neuf. */
const loanCost = (l) => r2(l.pay * l.n - l.amount);
/** Remboursement anticipé : le capital restant plus 3 % d'indemnité. */
const earlyRepay = (l) => r2(l.due * (1 + LOAN.early));

/* OAT : 1 000 € de nominal, 30 minutes de vie, un coupon toutes les 5 minutes */
const BOND = { face: 1000, life: 30, every: 5 };
const coupon = (b) => r2(BOND.face * perMin(b.rate, BOND.every));
/** Prix de revente d'une OAT (âge en minutes) : ses flux restants actualisés au taux du marché. */
function bondPrice(b, rate) {
  const c = coupon(b),
    r = perMin(rate, BOND.every);
  let v = 0;
  for (let k = b.paid + 1; k <= BOND.life / BOND.every; k++) {
    const df = (1 + r) ** -((k * BOND.every - b.age) / BOND.every);
    v += (c + (k === BOND.life / BOND.every ? BOND.face : 0)) * df;
  }
  return r2(v);
}

/* assurance vie : frais d'entrée, frais de gestion prélevés toutes les 5 minutes, trois profils */
const AV = {
  entry: 0.02,
  fee: 0.01, // par an
  euro: 0.025, // rendement du fonds euros, par an
  every: 5,
  old: 96, // 8 ans de jeu : la fiscalité devient douce
  allowance: 4600,
  oldTax: 0.247, // 7,5 % + 17,2 % de prélèvements sociaux
  profiles: [
    { name: 'Prudent', note: '100 % fonds euros garanti', share: 0 },
    { name: 'Équilibré', note: 'moitié fonds euros, moitié Bourse', share: 0.5 },
    { name: 'Dynamique', note: '100 % unités de compte (Bourse)', share: 1 },
  ],
};
const freshAV = () => ({ value: 0, paid: 0, risk: 0, age: 0, t: 0 });
/** Part en Bourse : suit le rendement moyen du marché à chaque cotation. */
function avMarket(av, ret) {
  av.value = r2(av.value * (1 + AV.profiles[av.risk].share * ret));
}
/** Toutes les 5 minutes : intérêts du fonds euros, puis frais de gestion. */
function avTick(av) {
  const euro = r2(av.value * (1 - AV.profiles[av.risk].share) * perMin(AV.euro, AV.every)),
    fee = r2((av.value + euro) * perMin(AV.fee, AV.every));
  av.value = r2(av.value + euro - fee);
  return { euro, fee };
}
/** Versement : 2 % de frais d'entrée. */
function avDeposit(av, amount) {
  const fee = r2(amount * AV.entry);
  av.value = r2(av.value + amount - fee);
  av.paid = r2(av.paid + amount);
  return fee;
}
/** Rachat : seuls les gains compris dans le retrait sont taxés, moins après 8 ans (avec abattement). */
function avWithdraw(av, amount) {
  amount = Math.min(amount, av.value);
  const gainShare = av.value > 0 ? Math.max(0, av.value - av.paid) / av.value : 0,
    gain = r2(amount * gainShare),
    tax = r2(av.age >= AV.old ? Math.max(0, gain - AV.allowance) * AV.oldTax : gain * 0.3);
  av.paid = r2(Math.max(0, av.paid - (amount - gain)));
  av.value = r2(av.value - amount);
  return { amount, gain, tax, net: r2(amount - tax) };
}

export {
  AV,
  BOND,
  LOAN,
  MAX_BONDS,
  MAX_LOANS,
  RATE0,
  YEAR,
  annuity,
  avDeposit,
  avMarket,
  avTick,
  avWithdraw,
  bondPrice,
  coupon,
  earlyRepay,
  freshAV,
  loanCost,
  loanStep,
  newLoan,
  perMin,
  reprice,
  stepRate,
};
