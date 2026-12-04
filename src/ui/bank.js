// Agence bancaire : compte courant, Livret A et Bourse de Paname. Surcouche 2D comme le casino :
// le jeu est en pause (S.shop reste posé) mais les cours continuent de tomber pendant qu'on regarde.
import { sfxBeep, sfxCoin } from '../audio/audio.js';
import { S, mouse, player } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import {
  COMPANIES,
  FEE,
  LIVRET_CAP,
  LIVRET_RATE,
  SECTORS,
  livretInterest,
  maxBuy,
  newMarket,
  order,
  r2,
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
  ['compte', '💳 Compte courant'],
  ['livret', '🇫🇷 Livret A'],
  ['bourse', '📈 Bourse de Paname'],
];

const market = () => (S.market ??= newMarket(Math.random, S.marketSaved || {}));
const euros = (v) => fmt(v) + ' €';
const change = (id) => {
  const h = market().hist[id];
  return (h.at(-1) - h[0]) / h[0];
};
const pct = (v) => (v >= 0 ? '+' : '') + (v * 100).toFixed(2).replace('.', ',') + ' %';
const portfolio = () => COMPANIES.reduce((s, c) => s + (player.shares[c.id] || 0) * market().price[c.id], 0);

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
    card('Livret A', euros(player.livret)),
    card('Portefeuille', euros(portfolio())),
  );
}

/* Livret A */
function renderLivret() {
  const room = Math.max(0, Math.floor(LIVRET_CAP - player.livret));
  body.replaceChildren(
    el('div', 'bcards'),
    moneyForm('Montant', [
      [
        'Verser',
        (i) => {
          ask(i, (v) =>
            v > room
              ? say(`Plafond atteint : tu peux encore verser ${euros(room)}.`, 'lose')
              : move('bank', 'livret', v, `${euros(v)} versés sur le Livret A. Sans risque, sans impôt.`),
          );
        },
      ],
      [
        'Retirer',
        (i) => ask(i, (v) => move('livret', 'bank', v, `${euros(v)} virés sur le compte courant.`)),
      ],
    ]),
    el(
      'p',
      'fine',
      `Taux : ${(LIVRET_RATE * 100).toFixed(0)} % par an. Ici, un mois dure une minute de jeu : les intérêts tombent chaque minute. Plafond : ${euros(LIVRET_CAP)} (les intérêts peuvent le dépasser). Versements depuis le compte courant.`,
    ),
  );
  body.firstChild.append(
    card('Livret A', euros(player.livret)),
    card('Prochains intérêts', '+' + euros(livretInterest(player.livret)), "dans moins d'une minute"),
    card('Encore versable', euros(room)),
    card('Compte courant', euros(player.bank)),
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
  player.bank = r2(player.bank + (buying ? -o.total : o.total));
  player.shares[c.id] = have + (buying ? qty : -qty);
  if (!player.shares[c.id]) delete player.shares[c.id];
  sfxCoin();
  say(
    `${buying ? 'Achat' : 'Vente'} de ${qty} ${c.name} à ${euros(p)} : ${euros(o.total)} (frais ${euros(o.fee)}).`,
    'win',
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
    r.own.textContent = player.shares[c.id] ? 'x' + player.shares[c.id] : '';
  }
  const c = COMPANIES.find((o) => o.id === B.pick),
    n = player.shares[c.id] || 0;
  B.info.replaceChildren(
    el('b', null, `${c.name} · ${euros(mk.price[c.id])}`),
    el('span', change(c.id) >= 0 ? 'up' : 'down', ' ' + pct(change(c.id))),
    el('br'),
    el(
      'small',
      null,
      `Tu en as ${n} (${euros(n * mk.price[c.id])}). Compte courant : ${euros(player.bank)}. Portefeuille : ${euros(portfolio())}.`,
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
  ({ compte: renderCompte, livret: renderLivret, bourse: renderBourse })[B.tab]();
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
    const news = stepMarket(market(), Math.random);
    if (news) {
      B.news = news;
      if (player.shares[news.id]) {
        toast((news.up ? '📈 ' : '📉 ') + news.text);
        if (!B.open) sfxBeep(news.up ? 880 : 300, 0.15, 'sine', 0.05);
      }
    }
    if (B.open && B.tab === 'bourse') refreshBourse();
  }
  if (S.shop || S.over) return;
  B.month += dt;
  if (B.month >= MONTH) {
    B.month -= MONTH;
    const i = livretInterest(player.livret);
    if (i > 0) {
      player.livret = r2(player.livret + i);
      toast(`🇫🇷 Livret A : +${euros(i)} d'intérêts`);
    }
  }
}

export { bankOpen, closeBank, openBank, updBank };
