// Crédits, obligations et assurance vie du joueur, dans le temps du jeu (calculs : systems/finance.js).
import { sfxFor } from '../core/sfx.js';
import { S } from '../core/state.js';
import { fmt, rnd } from '../core/utils.js';
import {
  AV,
  BOND,
  LOAN,
  avMarket,
  avTick,
  bondPrice,
  coupon,
  loanStep,
  reprice,
  stepRate,
} from '../systems/finance.js';
import { r2 } from '../systems/fisc.js';
import { HOMES } from '../systems/poi.js';
import { COMPANIES, livretInterest, newMarket, stepMarket } from '../systems/market.js';
import { toast } from './objectives.js';

const MIN = 3600;
const MONTH = 3600; // une minute de jeu = un mois pour le Livret A
const TICK = 60; // une cotation par seconde
let tickT = 0;

/** La Bourse de Paname, commune à toute la ville, créée à la première cotation. */
const market = () => (S.market ??= newMarket(rnd, S.marketSaved || {}));

/**
 * Indice de la Bourse : chaque action pèse selon son cours rapporté à son prix de référence. La part Bourse de
 * l'assurance vie le suit. Avant, elle suivait la moyenne des variations de chaque seconde, ce qui revenait à
 * rééquilibrer sans cesse sur des cours qui reviennent vers leur prix de référence : x2,5 par heure, sans risque.
 */
const marketIndex = (mk) => COMPANIES.reduce((s, c) => s + mk.price[c.id] / c.p, 0) / COMPANIES.length;

/** Cotation chaque seconde : cours, taux directeur, et nouvelles pour ceux qui détiennent l'action. */
function updMarket(dt) {
  tickT += dt;
  while (tickT >= TICK) {
    tickT -= TICK;
    const mk = market();
    mk.t = (mk.t || 0) + 1; // numéro de cotation : les écrans ouverts s'en servent pour se rafraîchir
    const before = marketIndex(mk),
      news = stepMarket(mk, rnd),
      ret = marketIndex(mk) / before - 1;
    for (const pl of S.players) avMarket(pl.av, ret);
    S.rate = stepRate(S.rate, rnd);
    if (!news) continue;
    S.news = news;
    for (const pl of S.players)
      if (pl.shares[news.id]) {
        toast((news.up ? '📈 ' : '📉 ') + news.text, pl);
        sfxFor(pl, 'beep', news.up ? 880 : 300, 0.15, 'sine', 0.05);
      }
  }
}

/** Échéances du joueur hors des menus : obligations, assurance vie, intérêts des livrets chaque mois. */
function updAccounts(pl, dt) {
  updFinance(pl, dt);
  pl.monthT = (pl.monthT || 0) + dt;
  if (pl.monthT < MONTH) return;
  pl.monthT -= MONTH;
  const i = livretInterest(pl.livret),
    j = livretInterest(pl.ldds);
  pl.livret = r2(pl.livret + i);
  pl.ldds = r2(pl.ldds + j);
  if (i + j > 0) toast(`🇫🇷 Livrets : +${fmt(i + j)} € d'intérêts`, pl);
}

/**
 * Débite le compte courant, puis le liquide, puis les livrets (saisis par la banque) ; renvoie ce qui n'a pas
 * pu être payé.
 */
function take(pl, amount) {
  let left = amount;
  for (const k of ['bank', 'money', 'livret', 'ldds']) {
    const t = Math.min(left, Math.max(0, pl[k]));
    pl[k] = r2(pl[k] - t);
    left = r2(left - t);
  }
  return left;
}

/** Échéances de crédit, à chaque période d'impôts. Un impayé est ajouté au capital, majoré, et te fait ficher. */
function payLoans(pl) {
  if (!pl.loans.length) return;
  let paid = 0,
    interest = 0,
    late = 0;
  for (const l of pl.loans) {
    reprice(l, pl.taxEvery); // la période d'impôts se règle en jeu, le taux annuel reste celui signé
    const s = loanStep(l),
      miss = take(pl, s.pay);
    paid = r2(paid + s.pay - miss);
    interest = r2(interest + s.interest);
    if (miss > 0) {
      l.due = r2(l.due + miss * (1 + LOAN.late));
      l.left++;
      l.late = true;
      late = r2(late + miss);
    }
  }
  pl.loans = pl.loans.filter((l) => l.left > 0 && l.due > 0);
  toast(
    `🏦 Échéances de crédit : -${fmt(paid)} € (dont ${fmt(interest)} € d'intérêts).` +
      (late
        ? ` Impayé de ${fmt(late)} € : +10 %, et te voilà fiché à la Banque de France.`
        : pl.loans.length
          ? ''
          : ' Crédit soldé, ton banquier te sourit (presque).'),
    pl,
  );
}

/** Hors des menus : coupons et remboursement des OAT, intérêts et frais de l'assurance vie. */
function updFinance(pl, dt) {
  const m = dt / MIN;
  let coupons = 0,
    back = 0;
  for (const b of pl.bonds) {
    b.age = Math.min(BOND.life, b.age + m);
    while (b.paid < BOND.life / BOND.every && (b.paid + 1) * BOND.every <= b.age + 1e-9) {
      b.paid++;
      coupons = r2(coupons + coupon(b) * b.qty);
      if (b.paid === BOND.life / BOND.every) back += BOND.face * b.qty;
    }
  }
  if (coupons) {
    pl.bank = r2(pl.bank + coupons + back);
    pl.fisc.gains = r2(pl.fisc.gains + coupons); // coupons : flat tax au prochain avis
    pl.bonds = pl.bonds.filter((b) => b.paid < BOND.life / BOND.every);
    toast(
      `🏛️ OAT : +${fmt(coupons)} € de coupons${back ? `, et ${fmt(back)} € de nominal remboursés. L'État a tenu parole` : ''}.`,
      pl,
    );
  }
  const av = pl.av;
  if (av.value <= 0) return;
  av.age += m;
  av.t += m;
  if (av.t >= AV.every) {
    av.t -= AV.every;
    const { euro, fee } = avTick(av);
    toast(
      `🛡️ Assurance vie : ${euro ? `+${fmt(euro)} € du fonds euros, ` : ''}-${fmt(fee)} € de frais de gestion. Ton conseiller te remercie.`,
      pl,
    );
  }
}

/** Capital restant dû, tous crédits. */
const debtLeft = (pl) => pl.loans.reduce((s, l) => s + l.due, 0);
const blacklisted = (pl) => pl.loans.some((l) => l.late);

/** Patrimoine net : liquide, comptes, coffre, placements et biens immobiliers, crédits déduits. */
function netWorth(pl) {
  const price = market().price,
    shares = Object.entries(pl.shares).reduce((s, [id, n]) => s + (price[id] || 0) * n, 0),
    bonds = pl.bonds.reduce((s, b) => s + bondPrice(b, S.rate) * b.qty, 0),
    homes = pl.homes.reduce((s, k) => s + (HOMES[k]?.p || 0), 0);
  return r2(
    pl.money + pl.bank + pl.livret + pl.ldds + pl.safe + pl.av.value + shares + bonds + homes - debtLeft(pl),
  );
}
/** Ce que la banque prête encore à `pl` (voir LOAN). */
const loanRoom = (pl) =>
  Math.max(0, Math.floor(Math.min(LOAN.max, Math.max(LOAN.floor, LOAN.ratio * netWorth(pl))) - debtLeft(pl)));

export {
  blacklisted,
  debtLeft,
  loanRoom,
  market,
  marketIndex,
  netWorth,
  payLoans,
  take,
  updAccounts,
  updFinance,
  updMarket,
};
