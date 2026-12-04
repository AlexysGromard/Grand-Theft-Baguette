// Agence bancaire : compte courant, Livret A et Bourse de Paname. Surcouche 2D comme le casino :
// le jeu est en pause (S.shop reste posé) mais les cours continuent de tomber pendant qu'on regarde.
import { sfxBeep, sfxCoin } from '../audio/audio.js';
import { S, mouse, player } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import { settings } from '../core/settings.js';
import { FLAT_TAX, flatTax } from '../systems/fisc.js';
import {
  AV,
  BOND,
  LOAN,
  avDeposit,
  avMarket,
  avWithdraw,
  bondPrice,
  coupon,
  earlyRepay,
  loanCost,
  newLoan,
  stepRate,
} from '../systems/finance.js';
import { blacklisted, debtLeft, updFinance } from '../game/finance.js';
import {
  COMPANIES,
  FEE,
  LDDS_CAP,
  LIVRET_CAP,
  LIVRET_RATE,
  SECTORS,
  livretInterest,
  maxBuy,
  newMarket,
  order,
  r2,
  sale,
  stepMarket,
} from '../systems/market.js';

const MONTH = 3600; // une minute de jeu = un mois pour le Livret A
const TICK = 60; // une cotation par seconde
const $ = (id) => document.getElementById(id);
const root = $('bank'),
  tabsEl = $('btabs'),
  body = $('bbody'),
  msg = $('bmsg');
const B = { open: false, tab: 'compte', pick: COMPANIES[0].id, t: 0, month: 0, news: null, rows: null };
const TABS = [
  ['compte', '💳 Compte'],
  ['livret', '🇫🇷 Livrets'],
  ['bourse', '📈 Bourse'],
  ['wallet', '💼 Mon portefeuille'],
  ['oat', '🏛️ Obligations'],
  ['av', '🛡️ Assurance vie'],
  ['credit', '🏠 Crédit'],
];

const market = () => (S.market ??= newMarket(Math.random, S.marketSaved || {}));
const euros = (v) => fmt(v) + ' €';
const change = (id) => {
  const h = market().hist[id];
  return (h.at(-1) - h[0]) / h[0];
};
const pct = (v) => (v >= 0 ? '+' : '') + (v * 100).toFixed(2).replace('.', ',') + ' %';
const portfolio = () => COMPANIES.reduce((s, c) => s + (player.shares[c.id] || 0) * market().price[c.id], 0);
const pctRate = (r) => (r * 100).toFixed(2).replace('.', ',') + ' %';
const signed = (v) => (v >= 0 ? '+' : '') + euros(v);
/** Ligne d'une action détenue : quantité, prix de revient unitaire (PRU), valeur, plus-value latente. */
function holding(id) {
  const n = player.shares[id] || 0,
    cost = player.cost[id] || 0,
    value = r2(n * market().price[id]);
  return {
    n,
    cost,
    pru: n ? r2(cost / n) : 0,
    value,
    gain: r2(value - cost),
    pct: cost ? value / cost - 1 : 0,
  };
}
const bondsValue = () => player.bonds.reduce((s, b) => s + bondPrice(b, S.rate) * b.qty, 0);
const periodMin = () => Number(settings.taxEvery);

function el(tag, cls, text, on) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (on) e.onclick = on;
  return e;
}
function say(text, kind = '') {
  msg.textContent = text;
  msg.className = kind;
}

/** Montant saisi : entier positif, ou null. */
function amountOf(input) {
  const v = Math.floor(Number(input.value));
  if (!Number.isFinite(v) || v <= 0) {
    say('Indique un montant, en euros.', 'lose');
    return null;
  }
  return v;
}
const ask = (input, fn) => {
  const v = amountOf(input);
  if (v) fn(v);
};
function moneyForm(label, actions) {
  const box = el('div', 'bform'),
    input = el('input');
  input.type = 'number';
  input.min = '1';
  input.step = '1';
  input.value = '100';
  box.append(el('label', null, label), input);
  for (const [text, fn] of actions) box.append(el('button', 'chip', text, () => fn(input)));
  return box;
}
function card(title, value, note) {
  const c = el('div', 'bcard');
  c.append(el('small', null, title), el('b', null, value));
  if (note) c.append(el('small', null, note));
  return c;
}

/* compte courant */
function move(from, to, v, ok) {
  if (v > player[from]) return say("Fonds insuffisants. La banque n'aime pas les découverts.", 'lose');
  player[from] = r2(player[from] - v);
  player[to] = r2(player[to] + v);
  sfxCoin();
  say(ok, 'win');
  render();
}
function renderCompte() {
  body.replaceChildren(
    el('div', 'bcards'),
    moneyForm('Montant', [
      ['Déposer', (i) => ask(i, (v) => move('money', 'bank', v, `${euros(v)} déposés sur ton compte.`))],
      ['Retirer', (i) => ask(i, (v) => move('bank', 'money', v, `${euros(v)} retirés au guichet.`))],
      [
        'Tout déposer',
        () => player.money > 0 && move('money', 'bank', player.money, "Tout ton liquide est à l'abri."),
      ],
      [
        'Tout retirer',
        () =>
          Math.floor(player.bank) > 0 &&
          move('bank', 'money', Math.floor(player.bank), 'Le guichetier compte les billets deux fois.'),
      ],
    ]),
    el('p', 'fine', 'Le compte courant sert aussi à alimenter le Livret A et à acheter des actions.'),
  );
  body.firstChild.append(
    card('Liquide sur toi', euros(player.money)),
    card('Compte courant', euros(player.bank)),
    card('Livrets', euros(player.livret + player.ldds)),
    card('Actions', euros(portfolio())),
    card('OAT', euros(bondsValue())),
    card('Assurance vie', euros(player.av.value)),
    card('Crédits', '-' + euros(debtLeft())),
    card('Patrimoine net', euros(netWorth()), 'tout compris, dettes déduites'),
  );
}
const netWorth = () =>
  r2(
    player.money +
      player.bank +
      player.livret +
      player.ldds +
      portfolio() +
      bondsValue() +
      player.av.value -
      debtLeft(),
  );

/* livrets réglementés : Livret A et LDDS, même taux, sans impôt */
function livretBox(key, name, cap) {
  const room = Math.max(0, Math.floor(cap - player[key])),
    box = el('div', 'bsection');
  box.append(
    el('h3', null, `${name} · ${euros(player[key])}`),
    el(
      'small',
      'fine',
      `Encore versable : ${euros(room)} (plafond ${euros(cap)}). Prochains intérêts : +${euros(livretInterest(player[key]))}.`,
    ),
    moneyForm('Montant', [
      [
        'Verser',
        (i) =>
          ask(i, (v) =>
            v > room
              ? say(`Plafond atteint : tu peux encore verser ${euros(room)}.`, 'lose')
              : move('bank', key, v, `${euros(v)} versés sur le ${name}. Sans risque, sans impôt.`),
          ),
      ],
      ['Retirer', (i) => ask(i, (v) => move(key, 'bank', v, `${euros(v)} virés sur le compte courant.`))],
    ]),
  );
  return box;
}
function renderLivret() {
  body.replaceChildren(
    livretBox('livret', 'Livret A', LIVRET_CAP),
    livretBox('ldds', 'LDDS', LDDS_CAP),
    el(
      'p',
      'fine',
      `Taux : ${(LIVRET_RATE * 100).toFixed(0)} % par an, net d'impôt. Ici, un an dure 12 minutes : les intérêts tombent chaque minute (un mois). Versements depuis le compte courant (${euros(player.bank)}).`,
    ),
  );
}

/* Bourse */
function trade(qty, buying) {
  const c = COMPANIES.find((o) => o.id === B.pick),
    p = market().price[c.id],
    have = player.shares[c.id] || 0;
  if (!buying) qty = Math.min(qty, have);
  if (qty <= 0)
    return say(buying ? 'Pas assez sur le compte courant.' : "Tu n'as pas d'actions à vendre.", 'lose');
  const o = order(p, qty, buying);
  if (buying && o.total > player.bank) return say(`Il faut ${euros(o.total)} sur le compte courant.`, 'lose');
  // prix de revient moyen : seule la plus-value réalisée compte, imposée au prochain avis (compte-titres)
  const { basis, gain } = buying
    ? { basis: o.total, gain: 0 }
    : sale(player.cost[c.id] || 0, have, qty, o.total);
  player.cost[c.id] = r2((player.cost[c.id] || 0) + (buying ? basis : -basis));
  player.bank = r2(player.bank + (buying ? -o.total : o.total));
  player.fisc.gains = r2(player.fisc.gains + gain);
  player.shares[c.id] = have + (buying ? qty : -qty);
  if (!player.shares[c.id]) {
    delete player.shares[c.id];
    delete player.cost[c.id];
  }
  sfxCoin();
  say(
    `${buying ? 'Achat' : 'Vente'} de ${qty} ${c.name} à ${euros(p)} : ${euros(o.total)} (frais ${euros(o.fee)})` +
      (buying
        ? '.'
        : `, ${gain >= 0 ? 'plus' : 'moins'}-value réalisée ${signed(gain)}. Bilan de la période : ${signed(player.fisc.gains)}, flat tax ${Math.round(FLAT_TAX * 100)} % au prochain avis (${euros(flatTax(player.fisc.gains))}).`),
    gain >= 0 ? 'win' : 'lose',
  );
  refreshBourse();
}
function renderBourse() {
  const list = el('div', 'blist'),
    side = el('div', 'bside'),
    cv = el('canvas', 'bchart');
  cv.width = 560;
  cv.height = 260;
  B.rows = new Map();
  for (const c of COMPANIES) {
    const row = el('button', 'brow', undefined, () => {
      B.pick = c.id;
      refreshBourse();
    });
    const name = el('span', 'bn');
    name.append(el('b', null, c.name), el('small', null, SECTORS[c.sector]));
    const price = el('span', 'bp'),
      ch = el('span', 'bc'),
      own = el('span', 'bo');
    row.append(name, price, ch, own);
    list.append(row);
    B.rows.set(c.id, { row, price, ch, own });
  }
  const info = el('div', 'binfo'),
    buy = el('div', 'bbtns'),
    sell = el('div', 'bbtns');
  buy.append(el('span', null, 'Acheter'));
  for (const n of [1, 10, 100]) buy.append(el('button', 'chip', '+' + n, () => trade(n, true)));
  buy.append(el('button', 'chip', 'Max', () => trade(maxBuy(market().price[B.pick], player.bank), true)));
  sell.append(el('span', null, 'Vendre'));
  for (const n of [1, 10, 100]) sell.append(el('button', 'chip', '-' + n, () => trade(n, false)));
  sell.append(el('button', 'chip allin', 'Tout', () => trade(player.shares[B.pick] || 0, false)));
  const news = el('div', 'bnews');
  side.append(cv, info, buy, sell, news);
  body.replaceChildren(
    el('div', 'bourse'),
    el(
      'p',
      'fine',
      `Courtage : ${(FEE * 100).toFixed(1).replace('.', ',')} % par ordre, 1 € minimum. Les achats se paient avec le compte courant.`,
    ),
  );
  body.firstChild.append(list, side);
  B.chart = cv;
  B.info = info;
  B.newsEl = news;
  refreshBourse();
}
function refreshBourse() {
  if (!B.rows) return;
  const mk = market();
  for (const c of COMPANIES) {
    const r = B.rows.get(c.id),
      d = change(c.id);
    r.row.classList.toggle('on', c.id === B.pick);
    r.price.textContent = euros(mk.price[c.id]);
    r.ch.textContent = pct(d);
    r.ch.className = 'bc ' + (d >= 0 ? 'up' : 'down');
    const hd = holding(c.id);
    r.own.textContent = hd.n ? `x${hd.n} ${pct(hd.pct)}` : '';
    r.own.className = 'bo ' + (hd.n ? (hd.gain >= 0 ? 'up' : 'down') : '');
  }
  const c = COMPANIES.find((o) => o.id === B.pick),
    hd = holding(c.id);
  B.info.replaceChildren(
    el('b', null, `${c.name} · ${euros(mk.price[c.id])}`),
    el('span', change(c.id) >= 0 ? 'up' : 'down', ' ' + pct(change(c.id))),
    el('br'),
    el(
      'small',
      null,
      hd.n
        ? `Tu en as ${hd.n}, payées en moyenne ${euros(hd.pru)} (PRU, frais compris) : valeur ${euros(hd.value)}, `
        : `Tu n'en as pas. `,
    ),
    hd.n ? el('small', hd.gain >= 0 ? 'up' : 'down', `${signed(hd.gain)} (${pct(hd.pct)}) `) : '',
    el('br'),
    el(
      'small',
      null,
      `Compte courant : ${euros(player.bank)}. Plus-values réalisées cette période : ${signed(player.fisc.gains)}.`,
    ),
  );
  B.newsEl.textContent = B.news ? '📰 ' + B.news.text : '📰 Rien à signaler sur les marchés.';
  B.newsEl.className = 'bnews ' + (B.news ? (B.news.up ? 'up' : 'down') : '');
  drawChart(B.chart, mk.hist[c.id]);
  $('bmoney').textContent = `💶 ${euros(player.money)} · 🏦 ${euros(player.bank)}`;
}
function drawChart(cv, h) {
  const g = cv.getContext('2d'),
    W = cv.width,
    H = cv.height,
    L = 58,
    T = 14,
    Rm = 12,
    Bm = 22,
    lo = Math.min(...h),
    hi = Math.max(...h),
    span = hi - lo || hi * 0.01 || 1,
    X = (i) => L + ((W - L - Rm) * i) / (h.length - 1),
    Y = (p) => T + (H - T - Bm) * (1 - (p - lo) / span),
    up = h.at(-1) >= h[0],
    col = up ? '#3ddc84' : '#ff6b6b';
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#141722';
  g.fillRect(0, 0, W, H);
  g.font = '11px system-ui';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let k = 0; k <= 4; k++) {
    const p = lo + (span * k) / 4,
      y = Y(p);
    g.strokeStyle = 'rgba(255,255,255,.08)';
    g.beginPath();
    g.moveTo(L, y);
    g.lineTo(W - Rm, y);
    g.stroke();
    g.fillStyle = '#8b92a5';
    g.fillText(fmt(p), L - 6, y);
  }
  g.textAlign = 'left';
  g.fillText('il y a 2 min', L, H - 9);
  g.textAlign = 'right';
  g.fillText('maintenant', W - Rm, H - 9);
  g.beginPath();
  h.forEach((p, i) => (i ? g.lineTo(X(i), Y(p)) : g.moveTo(X(i), Y(p))));
  g.strokeStyle = col;
  g.lineWidth = 2;
  g.stroke();
  g.lineTo(X(h.length - 1), H - Bm);
  g.lineTo(X(0), H - Bm);
  g.closePath();
  const grad = g.createLinearGradient(0, T, 0, H - Bm);
  grad.addColorStop(0, up ? 'rgba(61,220,132,.35)' : 'rgba(255,107,107,.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.arc(X(h.length - 1), Y(h.at(-1)), 4, 0, 2 * Math.PI);
  g.fill();
}

/* portefeuille : tout ce qu'on détient, au même endroit, avec le gain ou la perte */
function walletRow(name, detail, value, gain, on) {
  const row = el('button', 'brow wrow', undefined, on);
  const n = el('span', 'bn');
  n.append(el('b', null, name), el('small', null, detail));
  row.append(
    n,
    el('span', 'bp', euros(value)),
    el('span', 'bc ' + (gain >= 0 ? 'up' : 'down'), gain === null ? '' : signed(gain)),
  );
  if (gain === null) row.lastChild.className = 'bc';
  return row;
}
function renderWallet() {
  const list = el('div', 'blist wallet');
  let invested = 0,
    value = 0;
  for (const c of COMPANIES) {
    const hd = holding(c.id);
    if (!hd.n) continue;
    invested += hd.cost;
    value += hd.value;
    list.append(
      walletRow(
        c.name,
        `${hd.n} actions · PRU ${euros(hd.pru)} · cours ${euros(market().price[c.id])} · ${pct(hd.pct)}`,
        hd.value,
        hd.gain,
        () => {
          B.pick = c.id;
          B.tab = 'bourse';
          render();
        },
      ),
    );
  }
  for (const b of player.bonds) {
    const v = r2(bondPrice(b, S.rate) * b.qty);
    invested += BOND.face * b.qty;
    value += v;
    list.append(
      walletRow(
        `OAT ${pctRate(b.rate)}`,
        `${b.qty} titre${b.qty > 1 ? 's' : ''} · remboursées dans ${Math.ceil(BOND.life - b.age)} min · coupon ${euros(coupon(b) * b.qty)} / ${BOND.every} min`,
        v,
        r2(v - BOND.face * b.qty),
      ),
    );
  }
  const av = player.av;
  if (av.value > 0) {
    invested += av.paid;
    value += av.value;
    list.append(
      walletRow(
        'Assurance vie',
        `Profil ${AV.profiles[av.risk].name} · versé ${euros(av.paid)}`,
        av.value,
        r2(av.value - av.paid),
      ),
    );
  }
  for (const [k, name] of [
    ['livret', 'Livret A'],
    ['ldds', 'LDDS'],
  ])
    if (player[k] > 0) list.append(walletRow(name, '3 % par an, sans risque ni impôt', player[k], null));
  for (const l of player.loans)
    list.append(
      walletRow(
        `Crédit ${pctRate(l.rate)}`,
        `reste ${l.left} échéance${l.left > 1 ? 's' : ''} de ${euros(l.pay)}${l.late ? ' · impayé, fiché !' : ''}`,
        -l.due,
        null,
      ),
    );
  if (!list.childNodes.length) list.append(el('p', 'fine', 'Rien pour le moment. Ton banquier est déçu.'));
  const gain = r2(value - invested);
  body.replaceChildren(el('div', 'bcards'), list);
  body.firstChild.append(
    card('Investi (placements)', euros(invested)),
    card('Valeur actuelle', euros(value)),
    card(gain >= 0 ? 'Tu gagnes' : 'Tu perds', signed(gain), invested ? pct(value / invested - 1) : ''),
    card(
      'Plus-values réalisées',
      signed(player.fisc.gains),
      `flat tax au prochain avis : ${euros(flatTax(player.fisc.gains))}`,
    ),
    card('Patrimoine net', euros(netWorth())),
  );
}

/* OAT : on prête à l'État, au taux du jour, pour 30 minutes */
function buyBonds(qty) {
  const cost = BOND.face * qty;
  if (cost > player.bank) return say(`Il faut ${euros(cost)} sur le compte courant.`, 'lose');
  player.bank = r2(player.bank - cost);
  player.bonds.push({ qty, rate: S.rate, age: 0, paid: 0 });
  sfxCoin();
  say(
    `${qty} OAT à ${pctRate(S.rate)} achetées. Tu possèdes maintenant un bout de la dette française, félicitations.`,
    'win',
  );
  render();
}
function sellBonds(b) {
  const v = r2(bondPrice(b, S.rate) * b.qty),
    gain = r2(v - BOND.face * b.qty);
  player.bonds = player.bonds.filter((o) => o !== b);
  player.bank = r2(player.bank + v);
  player.fisc.gains = r2(player.fisc.gains + gain);
  sfxCoin();
  say(
    `Revendu ${euros(v)} sur le marché : ${signed(gain)} par rapport au nominal (compte-titres, flat tax à l'avis).`,
    gain >= 0 ? 'win' : 'lose',
  );
  render();
}
function renderOat() {
  const buy = el('div', 'bbtns');
  buy.append(el('span', null, 'Acheter'));
  for (const n of [1, 5, 20, 100]) buy.append(el('button', 'chip', `${n} x 1 000 €`, () => buyBonds(n)));
  const list = el('div', 'blist wallet');
  for (const b of player.bonds) {
    const v = r2(bondPrice(b, S.rate) * b.qty),
      row = walletRow(
        `${b.qty} OAT à ${pctRate(b.rate)}`,
        `remboursées dans ${Math.ceil(BOND.life - b.age)} min · ${b.paid}/${BOND.life / BOND.every} coupons touchés · clic : revendre`,
        v,
        r2(v - BOND.face * b.qty),
        () => sellBonds(b),
      );
    list.append(row);
  }
  body.replaceChildren(
    el('div', 'bcards'),
    buy,
    list,
    el(
      'p',
      'fine',
      `Obligation assimilable du Trésor : 1 000 € prêtés à l'État, remboursés au bout de ${BOND.life} min. Un coupon tombe toutes les ${BOND.every} min, au taux fixé à l'achat. Revendre avant l'échéance se fait au prix du marché : si les taux ont monté depuis, ton OAT vaut moins (et inversement). Coupons et plus-values : flat tax à l'avis d'imposition.`,
    ),
  );
  body.firstChild.append(
    card("Taux de l'OAT du jour", pctRate(S.rate), 'par an (un an = 12 min)'),
    card(
      'Coupon pour 1 000 €',
      euros(coupon({ rate: S.rate })),
      `toutes les ${BOND.every} min, ${BOND.life / BOND.every} fois`,
    ),
    card('Tes OAT', euros(bondsValue()), 'valeur de marché'),
    card('Compte courant', euros(player.bank)),
  );
}

/* assurance vie */
function renderAv() {
  const av = player.av,
    profiles = el('div', 'bbtns');
  profiles.append(el('span', null, 'Profil'));
  AV.profiles.forEach((p, i) =>
    profiles.append(
      el('button', 'chip' + (av.risk === i ? ' on' : ''), p.name, () => {
        av.risk = i;
        say(`Profil ${p.name} : ${p.note}. Arbitrage gratuit, pour cette fois.`, 'win');
        render();
      }),
    ),
  );
  body.replaceChildren(
    el('div', 'bcards'),
    profiles,
    moneyForm('Montant', [
      [
        'Verser',
        (i) =>
          ask(i, (v) => {
            if (v > player.bank) return say('Fonds insuffisants sur le compte courant.', 'lose');
            player.bank = r2(player.bank - v);
            const fee = avDeposit(av, v);
            sfxCoin();
            say(
              `${euros(v)} versés, dont ${euros(fee)} de frais d'entrée. Ton conseiller a déjà dépensé sa commission.`,
              'win',
            );
            render();
          }),
      ],
      [
        'Racheter',
        (i) =>
          ask(i, (v) => {
            if (av.value <= 0) return say('Ton contrat est vide.', 'lose');
            const w = avWithdraw(av, v);
            player.bank = r2(player.bank + w.net);
            player.fisc.paid = r2(player.fisc.paid + w.tax);
            sfxCoin();
            say(
              `Rachat de ${euros(w.amount)} : ${euros(w.gain)} de gains, ${euros(w.tax)} d'impôt prélevé à la source. ${euros(w.net)} sur ton compte.`,
              'win',
            );
            render();
          }),
      ],
    ]),
    el(
      'p',
      'fine',
      `Frais d'entrée ${AV.entry * 100} % sur chaque versement, frais de gestion ${AV.fee * 100} % par an prélevés toutes les ${AV.every} min. Fonds euros garanti : ${(AV.euro * 100).toFixed(1).replace('.', ',')} % par an. Les unités de compte suivent la Bourse, à la hausse comme à la baisse. Au rachat, seuls les gains sont imposés : ${FLAT_TAX * 100} % avant 8 ans de contrat (${AV.old} min de jeu), ${(AV.oldTax * 100).toFixed(1).replace('.', ',')} % après, avec ${euros(AV.allowance)} de gains exonérés.`,
    ),
  );
  const gain = r2(av.value - av.paid);
  body.firstChild.append(
    card('Valeur du contrat', euros(av.value), `profil ${AV.profiles[av.risk].name}`),
    card('Versé', euros(av.paid)),
    card(gain >= 0 ? 'Gain' : 'Perte', signed(gain), av.paid ? pct(av.value / av.paid - 1) : ''),
    card(
      'Âge du contrat',
      `${Math.floor(av.age / 12)} an${av.age >= 24 ? 's' : ''}`,
      av.age >= AV.old ? 'fiscalité douce' : `fiscalité douce dans ${Math.ceil(AV.old - av.age)} min`,
    ),
  );
}

/* crédit : taux fixé à la signature, échéances à chaque avis d'imposition */
function renderCredit() {
  const rate = S.rate + LOAN.spread,
    min = periodMin(),
    input = el('input'),
    preview = el('p', 'fine');
  input.type = 'number';
  input.min = '1';
  input.value = '10000';
  const show = () => {
    const v = Math.max(0, Math.floor(Number(input.value)) || 0);
    preview.textContent = v
      ? LOAN.terms
          .map((n) => {
            const l = newLoan(v, rate, n, min);
            return `${n} échéances : ${euros(l.pay)} toutes les ${min} min (coût ${euros(loanCost(l))})`;
          })
          .join(' · ')
      : '';
  };
  input.oninput = show;
  show();
  const form = el('div', 'bform');
  form.append(el('label', null, 'Emprunter'), input);
  for (const n of LOAN.terms)
    form.append(
      el('button', 'chip', `sur ${n} échéances`, () => {
        const v = amountOf(input);
        if (!v) return;
        if (blacklisted())
          return say('Fiché à la Banque de France : régularise tes impayés avant de revenir.', 'lose');
        if (debtLeft() + v > LOAN.max)
          return say(`Taux d'endettement dépassé : ${euros(LOAN.max)} de crédits au maximum.`, 'lose');
        const l = newLoan(v, rate, n, min);
        player.loans.push(l);
        player.bank = r2(player.bank + v);
        sfxCoin();
        say(
          `Prêt accordé : ${euros(v)} à ${pctRate(rate)}, ${n} échéances de ${euros(l.pay)}. Signe ici, ici, et là. Et l'assurance emprunteur ? On verra.`,
          'win',
        );
        render();
      }),
    );
  const list = el('div', 'blist wallet');
  for (const l of player.loans)
    list.append(
      walletRow(
        `${euros(l.amount)} à ${pctRate(l.rate)}${l.late ? ' · fiché' : ''}`,
        `reste ${l.left} échéance${l.left > 1 ? 's' : ''} de ${euros(l.pay)} · clic : rembourser par anticipation (${euros(earlyRepay(l))})`,
        -l.due,
        null,
        () => {
          const v = earlyRepay(l);
          if (v > player.bank) return say(`Il faut ${euros(v)} sur le compte courant.`, 'lose');
          player.bank = r2(player.bank - v);
          player.loans = player.loans.filter((o) => o !== l);
          sfxCoin();
          say(
            `Crédit soldé, dont ${euros(v - l.due)} d'indemnités. La banque est triste de perdre ces intérêts.`,
            'win',
          );
          render();
        },
      ),
    );
  body.replaceChildren(
    el('div', 'bcards'),
    form,
    preview,
    list,
    el(
      'p',
      'fine',
      `Taux du crédit = taux directeur (${pctRate(S.rate)}, il bouge tout le temps) + ${pctRate(LOAN.spread)} de marge, fixé une fois pour toutes à la signature. Les échéances sont prélevées à chaque avis d'imposition (réglage « Impôts prélevés », toutes les ${min} min) : compte courant, puis liquide. Un impayé s'ajoute au capital avec 10 % de pénalité et te fait ficher (plus de nouveau crédit). Remboursement anticipé : ${LOAN.early * 100} % d'indemnité.`,
    ),
  );
  body.firstChild.append(
    card('Taux du jour', pctRate(rate), 'fixe à la signature'),
    card('Capital restant dû', euros(debtLeft())),
    card('Encore empruntable', euros(Math.max(0, LOAN.max - debtLeft()))),
    card('Compte courant', euros(player.bank)),
  );
}

function render() {
  tabsEl.replaceChildren(
    ...TABS.map(([k, label]) =>
      el('button', 'tab' + (k === B.tab ? ' on' : ''), label, () => {
        B.tab = k;
        say('');
        render();
      }),
    ),
  );
  B.rows = null;
  $('bmoney').textContent = `💶 ${euros(player.money)} · 🏦 ${euros(player.bank)}`;
  ({
    compte: renderCompte,
    livret: renderLivret,
    bourse: renderBourse,
    wallet: renderWallet,
    oat: renderOat,
    av: renderAv,
    credit: renderCredit,
  })[B.tab]();
}

function openBank(sh) {
  S.shop = sh;
  B.open = true;
  mouse.down = false;
  $('bname').textContent = sh.name;
  say("Bonjour ! Prenez un ticket... ah non, il n'y a personne. Que puis-je pour vous ?");
  render();
  root.classList.remove('hidden');
}
function closeBank() {
  B.open = false;
  B.rows = null;
  S.shop = null;
  root.classList.add('hidden');
}
const bankOpen = () => B.open;
$('bclose').onclick = closeBank;

/** À chaque image (même boutique ouverte) : cotations, et intérêts du Livret A hors des menus. */
function updBank(dt) {
  if (!S.running || S.paused) return;
  B.t += dt;
  while (B.t >= TICK) {
    B.t -= TICK;
    const mk = market(),
      before = COMPANIES.map((c) => mk.price[c.id]),
      news = stepMarket(mk, Math.random);
    // la part Bourse de l'assurance vie suit la moyenne du marché
    avMarket(
      player.av,
      COMPANIES.reduce((s, c, i) => s + mk.price[c.id] / before[i] - 1, 0) / COMPANIES.length,
    );
    S.rate = stepRate(S.rate, Math.random);
    if (news) {
      B.news = news;
      if (player.shares[news.id]) {
        toast((news.up ? '📈 ' : '📉 ') + news.text);
        if (!B.open) sfxBeep(news.up ? 880 : 300, 0.15, 'sine', 0.05);
      }
    }
    if (B.open && B.tab === 'bourse') refreshBourse();
    else if (B.open && (B.tab === 'wallet' || B.tab === 'oat') && document.activeElement?.tagName !== 'INPUT')
      render();
  }
  if (S.shop || S.over) return;
  updFinance(dt);
  B.month += dt;
  if (B.month >= MONTH) {
    B.month -= MONTH;
    const i = livretInterest(player.livret),
      j = livretInterest(player.ldds);
    player.livret = r2(player.livret + i);
    player.ldds = r2(player.ldds + j);
    if (i + j > 0) toast(`🇫🇷 Livrets : +${euros(i + j)} d'intérêts`);
  }
}

export { bankOpen, closeBank, openBank, updBank };
