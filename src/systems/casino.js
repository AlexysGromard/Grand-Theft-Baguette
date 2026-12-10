// Jeux du casino et du bonneteau : règles et tirages (pur : pas de DOM, testable).
// La maison rend ~85 % des mises (machines, tiercé) ; la roulette garde ses vraies règles (un seul zéro) ;
// le bonneteau, lui, est truqué.
import { rnd } from '../core/utils.js';

// Mise maximale des tables où l'on peut gagner à coup sûr en jouant bien (questions connues, jauge maîtrisée,
// dame suivie des yeux à la première partie) : sans plafond, quelques coups doubleraient n'importe quelle fortune.
const TABLE_MAX = { quiz: 200, aim: 200, bonneteau: 500, patron: 1000 };

/* ---------- roulette française ---------- */
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
// ordre des cases sur le cylindre
const WHEEL = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22,
  18, 29, 7, 28, 12, 35, 3, 26,
];
/** Paris : gain total (mise comprise) et numéros gagnants. */
const ROULETTE = {
  rouge: { l: 'Rouge', pay: 2, win: (n) => RED.has(n) },
  noir: { l: 'Noir', pay: 2, win: (n) => n > 0 && !RED.has(n) },
  pair: { l: 'Pair', pay: 2, win: (n) => n > 0 && n % 2 === 0 },
  impair: { l: 'Impair', pay: 2, win: (n) => n % 2 === 1 },
  manque: { l: 'Manque 1-18', pay: 2, win: (n) => n >= 1 && n <= 18 },
  passe: { l: 'Passe 19-36', pay: 2, win: (n) => n >= 19 },
  d1: { l: '1re douzaine', pay: 3, win: (n) => n >= 1 && n <= 12 },
  d2: { l: '2e douzaine', pay: 3, win: (n) => n >= 13 && n <= 24 },
  d3: { l: '3e douzaine', pay: 3, win: (n) => n >= 25 },
  plein: { l: 'Plein', pay: 36, win: (n, pick) => n === pick },
};
const spinRoulette = (r = rnd) => Math.floor(r() * 37);
const rouletteGain = (bet, n, pick) => (ROULETTE[bet].win(n, pick) ? ROULETTE[bet].pay : 0);
const rouletteColor = (n) => (n === 0 ? 'vert' : RED.has(n) ? 'rouge' : 'noir');

/* ---------- machine à sous, 4 rouleaux ---------- */
const SYMBOLS = ['🥖', '🥐', '🧀', '🍷', '🐓', '7️⃣'];
// counts : nombre de cases de chaque symbole sur un rouleau ; pays : gain pour 2, 3 ou 4 symboles
// identiques en partant de la gauche (le dernier gain de 7️⃣ est le jackpot 7777)
const SLOTS = {
  pepere: {
    l: 'Pépère',
    counts: [4, 3, 2, 1, 1, 1],
    pays: [
      [1.4, 4.5, 8.5],
      [2, 7, 17],
      [3, 11.5, 35],
      [4.5, 20, 70],
      [4.5, 20, 70],
      [5.5, 30, 100],
    ],
  },
  normal: {
    l: 'Normal',
    counts: [6, 4, 3, 2, 1, 2],
    pays: [
      [0, 4.5, 12],
      [0, 9.5, 30],
      [0, 17.5, 70],
      [0, 35, 175],
      [0, 95, 450],
      [1.2, 45, 1000],
    ],
  },
  kamikaze: {
    l: 'Kamikaze',
    counts: [8, 5, 4, 2, 2, 1],
    pays: [
      [0, 0, 7.5],
      [0, 0, 25],
      [0, 15, 100],
      [0, 50, 750],
      [0, 50, 750],
      [0, 1000, 50000],
    ],
  },
};
const jackpot = (level) => SLOTS[level].pays[5][2];
function spinSlot(level, r = rnd) {
  const strip = SLOTS[level].counts.flatMap((c, i) => Array(c).fill(i));
  return [0, 1, 2, 3].map(() => strip[Math.floor(r() * strip.length)]);
}
/** Multiplicateur gagné pour des rouleaux (indices de SYMBOLS). */
function slotGain(level, reels) {
  let n = 1;
  while (n < 4 && reels[n] === reels[0]) n++;
  return n < 2 ? 0 : SLOTS[level].pays[reels[0]][n - 2];
}
/** Taux de redistribution exact d'un niveau. */
function slotRTP(level) {
  const { counts, pays } = SLOTS[level],
    L = counts.reduce((a, b) => a + b, 0);
  return counts.reduce((e, c, i) => {
    const p = c / L;
    return e + p * p * (1 - p) * pays[i][0] + p ** 3 * (1 - p) * pays[i][1] + p ** 4 * pays[i][2];
  }, 0);
}

/* ---------- tiercé PMU ---------- */
const HORSES = [
  'Petit Tonnerre',
  'Turbo Camembert',
  'Jolie Baguette',
  'Rillettes Express',
  'Sans Plomb 98',
  'Coup de Grisou',
  'Pas de Bol',
  'Éclair au Café',
  'Tonton Flingueur',
  'Fin de Mois',
  'Grève Générale',
  'RER B',
  'Croque Madame',
  'Ticket Resto',
  'Bourguignon',
  'Vent du Nord',
];
const HOUSE = 0.85;
const round1 = (v) => Math.floor(v * 10) / 10;
/** Une course de 8 chevaux : noms, cotes (x1,5 à x80) et probabilités de gagner qui en découlent. */
function makeRace(r = rnd) {
  const names = [...HORSES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const s = names.slice(0, 8).map(() => Math.exp(3.4 * r())),
    tot = s.reduce((a, b) => a + b, 0),
    odds = s.map((v) => Math.min(80, Math.max(1.5, round1((HOUSE * tot) / v)))),
    inv = odds.reduce((a, o) => a + 1 / o, 0);
  return names.slice(0, 8).map((name, i) => ({ name, odds: odds[i], p: 1 / odds[i] / inv }));
}
/** Arrivée complète : chaque place est tirée parmi les chevaux restants, selon leurs chances. */
function runRace(race, r = rnd) {
  const left = race.map((h, i) => i),
    order = [];
  while (left.length) {
    let x = r() * left.reduce((a, i) => a + race[i].p, 0),
      k = 0;
    while (k < left.length - 1 && (x -= race[left[k]].p) > 0) k++;
    order.push(left.splice(k, 1)[0]);
  }
  return order;
}
/** Cote du tiercé dans l'ordre (a, b, c). */
function tierceOdds(race, [a, b, c]) {
  const pa = race[a].p,
    pb = race[b].p,
    P = pa * (pb / (1 - pa)) * (race[c].p / (1 - pa - pb));
  return round1(HOUSE / P);
}

/* ---------- bonneteau (truqué) ---------- */
// La dame part d'une place visible et les échanges sont réels : on peut la suivre des yeux. Mais le bonneteur
// a un tour de main : une fois sur deux environ, il la glisse ailleurs au dernier moment. Jamais à la première
// partie, pour appâter le pigeon. Même en suivant parfaitement : 45 % x2 = 0,9, la maison gagne.
const BONNETEAU = { pay: 2, cheat: 0.55, swaps: 7 };
/** Une manche. first : première partie à cette table. Renvoie le départ, les échanges (places) et l'arrivée. */
function bonneteauRound(first, r = rnd) {
  const start = Math.floor(r() * 3),
    swaps = Array.from({ length: BONNETEAU.swaps }, () => {
      const a = Math.floor(r() * 3);
      return [a, (a + 1 + Math.floor(r() * 2)) % 3];
    });
  let seen = start;
  for (const [a, b] of swaps) seen = seen === a ? b : seen === b ? a : seen;
  const cheat = !first && r() < BONNETEAU.cheat;
  return { start, swaps, seen, queen: cheat ? (seen + 1 + Math.floor(r() * 2)) % 3 : seen, cheat };
}

/* ---------- vingt-et-un (blackjack) : le seul jeu où bien jouer réduit l'avantage de la maison ---------- */
// cartes = rangs 1 (as) à 13 (roi) ; sabot de 6 jeux
function newShoe(rand = rnd) {
  const d = [];
  for (let k = 0; k < 24; k++) for (let r = 1; r <= 13; r++) d.push(r);
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}
function handValue(cards) {
  let v = 0,
    aces = 0;
  for (const r of cards) {
    v += r === 1 ? 11 : Math.min(10, r);
    if (r === 1) aces++;
  }
  while (v > 21 && aces) {
    v -= 10;
    aces--;
  }
  return v;
}
const isBlackjack = (cards) => cards.length === 2 && handValue(cards) === 21;
/** Le croupier tire jusqu'à 17 et reste sur tout 17. */
function dealerPlay(hand, draw) {
  while (handValue(hand) < 17) hand.push(draw());
  return hand;
}
/** Gain total pour 1 € misé : blackjack x2,5, victoire x2, égalité remboursée. */
function blackjackGain(me, dealer) {
  const v = handValue(me),
    d = handValue(dealer);
  if (v > 21) return 0;
  if (isBlackjack(me)) return isBlackjack(dealer) ? 1 : 2.5;
  if (isBlackjack(dealer)) return 0;
  if (d > 21 || v > d) return 2;
  return v === d ? 1 : 0;
}

/* ---------- le coq qui s'envole : encaisser avant qu'il ne tombe ---------- */
const COQ_RTP = 0.96;
/** Multiplicateur auquel le coq tombe (u uniforme sur [0, 1[) : P(tombe après m) = 0,96 / m. */
const crashPoint = (u) => Math.max(1, Math.floor((COQ_RTP / (1 - u)) * 100) / 100);
/** Multiplicateur affiché après t secondes de vol. */
const coqMult = (t) => Math.floor(Math.exp(0.12 * t) * 100) / 100;

/* ---------- le carreau : pétanque, arrêter la jauge au bon moment ---------- */
// d = écart au cochonnet, de 0 (pile dessus) à 0,5 (au fond du terrain)
function carreauGain(d) {
  if (d < 0.015) return 4;
  if (d < 0.05) return 1.8;
  if (d < 0.1) return 0.8;
  return 0;
}
/** Position de la jauge (0 à 1, aller-retour) après t secondes ; elle accélère pendant la visée. */
const gaugePos = (t) => {
  const p = (t * (0.9 + t * 0.08)) % 2;
  return p < 1 ? p : 2 - p;
};

/* ---------- Questions pour un Champignon ---------- */
const QUIZ_PAY = 2.5;
const QUIZ = [
  ['Combien de fromages en France, selon de Gaulle ?', ['246', '12', '1 000', '3'], 0],
  [
    'Où mange-t-on une chocolatine ?',
    ['Dans le Sud-Ouest', 'À Lille', 'À Strasbourg', 'Nulle part, ça existe pas'],
    0,
  ],
  ['Combien de marches pour monter au 2e étage de la tour Eiffel ?', ['674', '120', '1 665', '42'], 0],
  ['Le Parisien moyen dit « pardon » pour...', ['Passer', "S'excuser", 'Rien', 'Commander'], 0],
  ['Quelle ligne de métro est automatique depuis 2012 ?', ['La 1', 'La 13', 'La 4', 'Le RER B'], 0],
  ['Quel animal est le symbole de la France ?', ['Le coq', 'Le pigeon', "L'escargot", 'Le rat'], 0],
  ['En quelle année la Joconde a-t-elle été volée au Louvre ?', ['1911', '1789', '1968', '2003'], 0],
  [
    'La baguette « tradition » contient...',
    ['Farine, eau, sel, levure', 'Du beurre', 'Du sucre', 'Du lait'],
    0,
  ],
  ["Combien d'arrondissements à Paris ?", ['20', '12', '16', '24'], 0],
  [
    'Le plat préféré des Français (sondage après sondage) ?',
    ['Le magret de canard', 'Le kebab', 'Les pâtes', 'Le hamburger'],
    0,
  ],
  ["Qui a peint « Le Déjeuner sur l'herbe » ?", ['Manet', 'Monet', 'Picasso', 'Bob Ross'], 0],
  ['Quel est le fleuve de Paris ?', ['La Seine', 'La Loire', 'Le Rhône', 'Le canal Saint-Martin'], 0],
  ['La 2CV est sortie en...', ['1948', '1923', '1965', '1980'], 0],
  ['La pétanque vient de...', ['La Ciotat', 'Paris', 'Lyon', 'Bruxelles'], 0],
  [
    "Le « carreau » à la pétanque, c'est...",
    ['Prendre la place de la boule adverse', 'Une boule perdue', 'Une faute', 'Un apéro'],
    0,
  ],
  ['Combien de pattes a un escargot ?', ['Un seul pied', '4', '6', '100'], 0],
  ['La Marseillaise a été écrite à...', ['Strasbourg', 'Marseille', 'Paris', 'Toulon'], 0],
  [
    'Le Tour de France finit traditionnellement...',
    ['Sur les Champs-Élysées', 'À Marseille', 'Au Mont Ventoux', 'Quand on en a marre'],
    0,
  ],
  ["Qu'est-ce qu'un « Paris-Brest » ?", ['Un gâteau', 'Un train', 'Une course de vélo', 'Les trois'], 3],
  [
    "Le plus vieux pont de Paris s'appelle...",
    ['Le Pont Neuf', 'Le Pont Vieux', 'Le pont des Arts', 'Le pont Alexandre III'],
    0,
  ],
  [
    'Combien de temps dure une grève SNCF en moyenne ?',
    ['On ne sait pas, elle dure encore', '1 heure', '1 an', 'Ça existe pas'],
    0,
  ],
  ['Quelle marque fabrique la Twingo ?', ['Renault', 'Peugeot', 'Citroën', 'Lamborghini'], 0],
  [
    "Le croque-madame, c'est un croque-monsieur avec...",
    ['Un œuf', 'Une madame', 'Du fromage en plus', 'Une tranche de jambon en plus'],
    0,
  ],
  [
    'La devise de la France ?',
    ['Liberté, Égalité, Fraternité', 'Métro, Boulot, Dodo', 'Pain, Vin, Fromage', 'Liberté, Égalité, Apéro'],
    0,
  ],
  ['Combien coûte (à peu près) une baguette en 2026 ?', ['1,20 €', '0,10 €', '5 €', '12 francs'], 0],
  ['Le Louvre était avant...', ['Un palais royal', 'Une gare', 'Une usine', 'Un supermarché'], 0],
  ['Quel fromage sent le plus fort ?', ['Le maroilles', 'Le comté', 'Le babybel', 'La vache qui rit'], 0],
  [
    'Où se trouve la Cité de la Peur ?',
    ['À Cannes, dans le film', 'À Paris', 'À Marseille', 'En Belgique'],
    0,
  ],
  ['Le périph parisien mesure environ...', ['35 km', '5 km', '100 km', 'Toute une vie'], 0],
  ['Quel est le vrai nom de la Joconde ?', ['Mona Lisa', 'Monique', 'Gioconda Baguetti', 'Josiane'], 0],
].map(([q, a, ok]) => ({ q, a, ok }));
/** Les quatre réponses dans un ordre mélangé ; renvoie aussi l'index de la bonne. */
function quizShuffle(item, rand = rnd) {
  const order = [0, 1, 2, 3].sort(() => rand() - 0.5);
  return { q: item.q, a: order.map((i) => item.a[i]), ok: order.indexOf(item.ok) };
}

export {
  COQ_RTP,
  QUIZ,
  QUIZ_PAY,
  blackjackGain,
  carreauGain,
  coqMult,
  crashPoint,
  dealerPlay,
  gaugePos,
  handValue,
  isBlackjack,
  newShoe,
  quizShuffle,
  BONNETEAU,
  HOUSE,
  ROULETTE,
  SLOTS,
  SYMBOLS,
  TABLE_MAX,
  WHEEL,
  jackpot,
  makeRace,
  bonneteauRound,
  rouletteColor,
  rouletteGain,
  runRace,
  slotGain,
  slotRTP,
  spinRoulette,
  spinSlot,
  tierceOdds,
};
