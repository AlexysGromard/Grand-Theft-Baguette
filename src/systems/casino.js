// Jeux du casino et du bonneteau : règles et tirages (pur : pas de DOM, testable).
// La maison rend ~85 % des mises (machines, tiercé) ; la roulette garde ses vraies règles (un seul zéro) ;
// le bonneteau, lui, est truqué.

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
const spinRoulette = (r = Math.random) => Math.floor(r() * 37);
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
function spinSlot(level, r = Math.random) {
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
function makeRace(r = Math.random) {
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
function runRace(race, r = Math.random) {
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
const BONNETEAU = { win: 0.2, pay: 2 };
/** Le joueur montre une carte : on lui laisse gagner une fois sur cinq. Renvoie où était la dame. */
function playBonneteau(choice, r = Math.random) {
  if (r() < BONNETEAU.win) return choice;
  return (choice + 1 + Math.floor(r() * 2)) % 3;
}

export {
  BONNETEAU,
  HOUSE,
  ROULETTE,
  SLOTS,
  SYMBOLS,
  WHEEL,
  jackpot,
  makeRace,
  playBonneteau,
  rouletteColor,
  rouletteGain,
  runRace,
  slotGain,
  slotRTP,
  spinRoulette,
  spinSlot,
  tierceOdds,
};
