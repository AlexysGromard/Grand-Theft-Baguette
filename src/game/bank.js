// Opérations au guichet de la banque (pur : jouées en solo sur le joueur local, en ligne par le serveur).
// Chacune renvoie { msg, kind } pour l'interface (ui/bank.js) : kind vaut 'win', 'lose' ou ''.
import { sfxFor } from '../core/sfx.js';
import { S } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { nearDoor } from '../entities/player.js';
import { FLAT_TAX, flatTax } from '../systems/fisc.js';
import {
  AV,
  BOND,
  LOAN,
  MAX_BONDS,
  MAX_LOANS,
  avDeposit,
  avWithdraw,
  bondPrice,
  earlyRepay,
  newLoan,
} from '../systems/finance.js';
import { COMPANIES, LDDS_CAP, LIVRET_CAP, order, r2, sale } from '../systems/market.js';
import { addActions } from './actions.js';
import { blacklisted, loanRoom, market } from './finance.js';

const euros = (v) => fmt(v) + ' €';
const pctRate = (r) => (r * 100).toFixed(2).replace('.', ',') + ' %';
const signed = (v) => (v >= 0 ? '+' : '') + euros(v);
const lose = (msg) => ({ msg, kind: 'lose' });
function win(pl, msg, kind = 'win') {
  sfxFor(pl, 'coin');
  return { msg, kind };
}

// virements permis entre deux poches, avec le plafond de la poche d'arrivée
const MOVES = {
  'money>bank': Infinity,
  'bank>money': Infinity,
  'bank>livret': LIVRET_CAP,
  'livret>bank': Infinity,
  'bank>ldds': LDDS_CAP,
  'ldds>bank': Infinity,
};
const NAMES = { livret: 'Livret A', ldds: 'LDDS' };

function move(pl, { from, to, v }) {
  const cap = MOVES[`${from}>${to}`];
  if (v > pl[from]) return lose("Fonds insuffisants. La banque n'aime pas les découverts.");
  const room = Math.max(0, Math.floor(cap - pl[to]));
  if (v > room) return lose(`Plafond atteint : tu peux encore verser ${euros(room)}.`);
  pl[from] = r2(pl[from] - v);
  pl[to] = r2(pl[to] + v);
  if (to === 'bank' && from === 'money') return win(pl, `${euros(v)} déposés sur ton compte.`);
  if (to === 'money')
    return win(pl, `${euros(v)} retirés au guichet. Le guichetier compte les billets deux fois.`);
  if (NAMES[to]) return win(pl, `${euros(v)} versés sur le ${NAMES[to]}. Sans risque, sans impôt.`);
  return win(pl, `${euros(v)} virés sur le compte courant.`);
}

function trade(pl, { id, qty, buy }) {
  const c = COMPANIES.find((o) => o.id === id);
  if (!c) return lose("Cette entreprise n'est pas cotée.");
  const p = market().price[c.id],
    have = pl.shares[c.id] || 0;
  if (!buy) qty = Math.min(qty, have);
  if (qty <= 0) return lose(buy ? 'Pas assez sur le compte courant.' : "Tu n'as pas d'actions à vendre.");
  const o = order(p, qty, buy);
  if (buy && o.total > pl.bank) return lose(`Il faut ${euros(o.total)} sur le compte courant.`);
  // prix de revient moyen : seule la plus-value réalisée compte, imposée au prochain avis (compte-titres)
  const { basis, gain } = buy ? { basis: o.total, gain: 0 } : sale(pl.cost[c.id] || 0, have, qty, o.total);
  pl.cost[c.id] = r2((pl.cost[c.id] || 0) + (buy ? basis : -basis));
  pl.bank = r2(pl.bank + (buy ? -o.total : o.total));
  pl.fisc.gains = r2(pl.fisc.gains + gain);
  pl.shares[c.id] = have + (buy ? qty : -qty);
  if (!pl.shares[c.id]) {
    delete pl.shares[c.id];
    delete pl.cost[c.id];
  }
  return win(
    pl,
    `${buy ? 'Achat' : 'Vente'} de ${qty} ${c.name} à ${euros(p)} : ${euros(o.total)} (frais ${euros(o.fee)})` +
      (buy
        ? '.'
        : `, ${gain >= 0 ? 'plus' : 'moins'}-value réalisée ${signed(gain)}. Bilan de la période : ${signed(pl.fisc.gains)}, flat tax ${Math.round(FLAT_TAX * 100)} % au prochain avis (${euros(flatTax(pl.fisc.gains))}).`),
    gain >= 0 ? 'win' : 'lose',
  );
}

/* OAT : on prête à l'État, au taux du jour, pour 30 minutes */
function bondBuy(pl, { qty }) {
  const cost = BOND.face * qty;
  if (pl.bonds.length >= MAX_BONDS)
    return lose(`Déjà ${MAX_BONDS} lots d'OAT : attends qu'un lot soit remboursé.`);
  if (cost > pl.bank) return lose(`Il faut ${euros(cost)} sur le compte courant.`);
  pl.bank = r2(pl.bank - cost);
  pl.bonds.push({ qty, rate: S.rate, age: 0, paid: 0 });
  return win(
    pl,
    `${qty} OAT à ${pctRate(S.rate)} achetées. Tu possèdes maintenant un bout de la dette française, félicitations.`,
  );
}
// un lot se désigne par sa place et ce qu'il contient : la liste a pu bouger entre l'écran et le serveur
// (lot arrivé à échéance, crédit soldé), on reprend alors le lot qui correspond
const lot = (list, i, same) => (list[i] && same(list[i]) ? list[i] : list.find(same));

function bondSell(pl, { i, qty, rate }) {
  const b = lot(pl.bonds, i, (o) => o.qty === qty && o.rate === rate);
  if (!b) return lose('Ce lot a déjà été remboursé.');
  const v = r2(bondPrice(b, S.rate) * b.qty),
    gain = r2(v - BOND.face * b.qty);
  pl.bonds = pl.bonds.filter((o) => o !== b);
  pl.bank = r2(pl.bank + v);
  pl.fisc.gains = r2(pl.fisc.gains + gain);
  return win(
    pl,
    `Revendu ${euros(v)} sur le marché : ${signed(gain)} par rapport au nominal (compte-titres, flat tax à l'avis).`,
    gain >= 0 ? 'win' : 'lose',
  );
}

/* assurance vie */
function avRisk(pl, { i }) {
  const p = AV.profiles[i];
  pl.av.risk = i;
  return { msg: `Profil ${p.name} : ${p.note}. Arbitrage gratuit, pour cette fois.`, kind: 'win' };
}
function avIn(pl, { v }) {
  if (v > pl.bank) return lose('Fonds insuffisants sur le compte courant.');
  pl.bank = r2(pl.bank - v);
  const fee = avDeposit(pl.av, v);
  return win(
    pl,
    `${euros(v)} versés, dont ${euros(fee)} de frais d'entrée. Ton conseiller a déjà dépensé sa commission.`,
  );
}
function avOut(pl, { v }) {
  if (pl.av.value <= 0) return lose('Ton contrat est vide.');
  const w = avWithdraw(pl.av, v);
  pl.bank = r2(pl.bank + w.net);
  pl.fisc.paid = r2(pl.fisc.paid + w.tax);
  return win(
    pl,
    `Rachat de ${euros(w.amount)} : ${euros(w.gain)} de gains, ${euros(w.tax)} d'impôt prélevé à la source. ${euros(w.net)} sur ton compte.`,
  );
}

/* crédit : taux fixé à la signature, échéances à chaque avis d'imposition */
function loan(pl, { v, n }) {
  if (blacklisted(pl)) return lose('Fiché à la Banque de France : régularise tes impayés avant de revenir.');
  if (pl.loans.length >= MAX_LOANS)
    return lose(`Déjà ${MAX_LOANS} crédits en cours : rembourses-en un avant d'en signer un autre.`);
  const room = loanRoom(pl);
  if (v > room)
    return lose(
      `Taux d'endettement dépassé : la banque te prête encore ${euros(room)} au plus (selon ton patrimoine).`,
    );
  const rate = S.rate + LOAN.spread,
    l = newLoan(v, rate, n, pl.taxEvery);
  pl.loans.push(l);
  pl.bank = r2(pl.bank + v);
  return win(
    pl,
    `Prêt accordé : ${euros(v)} à ${pctRate(rate)}, ${n} échéances de ${euros(l.pay)}. Signe ici, ici, et là. Et l'assurance emprunteur ? On verra.`,
  );
}
function repay(pl, { i, amount: sum, rate }) {
  const l = lot(pl.loans, i, (o) => o.amount === sum && o.rate === rate);
  if (!l) return lose('Ce crédit est déjà soldé.');
  const v = earlyRepay(l);
  if (v > pl.bank) return lose(`Il faut ${euros(v)} sur le compte courant.`);
  pl.bank = r2(pl.bank - v);
  pl.loans = pl.loans.filter((o) => o !== l);
  return win(
    pl,
    `Crédit soldé, dont ${euros(v - l.due)} d'indemnités. La banque est triste de perdre ces intérêts.`,
  );
}

const amount = (v) => Number.isInteger(v) && v > 0 && v <= 1e9;
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const index = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
// chaque opération : son contrôle d'argument (venu du réseau) et sa fonction
const OPS = {
  move: [(a) => Object.hasOwn(MOVES, `${a.from}>${a.to}`) && amount(a.v), move],
  trade: [(a) => typeof a.id === 'string' && amount(a.qty) && typeof a.buy === 'boolean', trade],
  bondBuy: [(a) => amount(a.qty) && a.qty <= 1000, bondBuy],
  bondSell: [(a) => index(a.i, 1000) && amount(a.qty) && num(a.rate), bondSell],
  avRisk: [(a) => index(a.i, AV.profiles.length), avRisk],
  avIn: [(a) => amount(a.v), avIn],
  avOut: [(a) => amount(a.v), avOut],
  loan: [(a) => amount(a.v) && LOAN.terms.includes(a.n), loan],
  repay: [(a) => index(a.i, 1000) && amount(a.amount) && num(a.rate), repay],
};

/** Opération permise depuis l'appli du téléphone : un virement entre comptes. Le liquide passe au guichet. */
const remoteOk = (a) => a.op === 'move' && a.from !== 'money' && a.to !== 'money';

addActions({
  bank: {
    ok: (a) => !!a && typeof a === 'object' && Object.hasOwn(OPS, a.op) && OPS[a.op][0](a),
    // au guichet, ou un virement depuis le téléphone : le serveur ne croit pas l'écran ouvert sur parole
    run: (pl, a) =>
      nearDoor(pl)?.kind === 'banque' || remoteOk(a) ? OPS[a.op][1](pl, a) : lose('Approche-toi du guichet.'),
  },
});
