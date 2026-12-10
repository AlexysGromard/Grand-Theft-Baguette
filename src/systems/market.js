// Banque : Livret A et Bourse de Paname, cours simulés (pur : pas de DOM, testable).
// Chaque action suit une marche aléatoire : la tendance de son secteur (qui entraîne ses voisines),
// son propre bruit, un lent rappel vers son prix de référence (pas de faillite ni de cours infini)
// et, rarement, une nouvelle qui la fait bondir ou plonger.

const SECTORS = {
  food: 'Agroalimentaire',
  auto: 'Automobile',
  lux: 'Luxe',
  tech: 'Tech',
  energy: 'Énergie',
  bank: 'Banque',
  btp: 'BTP',
  media: 'Médias',
  transport: 'Transports',
};

// p : prix de référence (€), vol : écart type d'un pas de cotation
const COMPANIES = [
  { id: 'baguette', name: 'Baguette & Fils', sector: 'food', p: 42, vol: 0.01 },
  { id: 'fromage', name: 'Fromageries Réunies', sector: 'food', p: 18, vol: 0.012 },
  { id: 'pinard', name: 'Pinard Group', sector: 'food', p: 65, vol: 0.011 },
  { id: 'renot', name: 'Renôt', sector: 'auto', p: 31, vol: 0.018 },
  { id: 'pijo', name: 'Pijo-Stellantoche', sector: 'auto', p: 14, vol: 0.02 },
  { id: 'lvmoche', name: 'LVMoche', sector: 'lux', p: 640, vol: 0.013 },
  { id: 'hermesse', name: 'Hermesse', sector: 'lux', p: 1900, vol: 0.009 },
  { id: 'croissoft', name: 'Croissoft', sector: 'tech', p: 120, vol: 0.025 },
  { id: 'coin', name: 'BaguetteCoin', sector: 'tech', p: 3, vol: 0.06 },
  { id: 'fondue', name: 'Électricité De la Fondue', sector: 'energy', p: 12, vol: 0.012 },
  { id: 'totale', name: 'TotaleÉnergie', sector: 'energy', p: 58, vol: 0.016 },
  { id: 'bnp', name: 'BNP Baguettas', sector: 'bank', p: 61, vol: 0.014 },
  { id: 'socgen', name: 'Société Généreuse', sector: 'bank', p: 27, vol: 0.017 },
  { id: 'vingtcinq', name: 'Vingt-Cinq Autoroutes', sector: 'btp', p: 104, vol: 0.011 },
  { id: 'bouygue', name: 'Bouygue-Toi', sector: 'btp', p: 33, vol: 0.013 },
  { id: 'tfun', name: 'TF Un Peu', sector: 'media', p: 8, vol: 0.02 },
  { id: 'ratp', name: 'RATP Grève Holding', sector: 'transport', p: 22, vol: 0.015 },
  { id: 'airfrance', name: 'Air Franchement', sector: 'transport', p: 11, vol: 0.022 },
];

const HIST = 120; // points gardés pour le graphique
const FEE = 0.005; // courtage : 0,5 %, 1 € minimum
const LIVRET_CAP = 22950; // le vrai plafond du Livret A
const LIVRET_RATE = 0.03; // par an ; un an de jeu = 12 minutes, les intérêts tombent chaque mois (une minute)
const LDDS_CAP = 12000; // Livret de développement durable et solidaire : même taux, plafond plus bas

const r2 = (v) => Math.round(v * 100) / 100;
const gauss = (rnd) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

/** Marché neuf. saved : derniers cours sauvegardés ; l'historique est inventé pour finir dessus. */
function newMarket(rnd, saved = {}) {
  const mk = { price: {}, hist: {}, open: {}, trend: {} };
  for (const s in SECTORS) mk.trend[s] = 0;
  for (const c of COMPANIES) {
    const h = [1];
    for (let i = 1; i < HIST; i++) h.push(h[i - 1] * Math.exp(c.vol * gauss(rnd)));
    const k = (saved[c.id] || c.p) / h.at(-1);
    mk.hist[c.id] = h.map((v) => Math.max(0.01, r2(v * k)));
    mk.price[c.id] = mk.hist[c.id].at(-1);
    mk.open[c.id] = mk.hist[c.id][0];
  }
  return mk;
}

const UP = [
  "contrat record, ça s'envole",
  'rumeur de rachat',
  'résultats au-dessus des attentes',
  'un ministre en parle à la télé',
];
const DOWN = [
  'scandale au siège, ça plonge',
  'grève surprise',
  'résultats décevants',
  'le patron part avec la caisse',
];

/** Une cotation. Renvoie la nouvelle du jour (une phrase) ou null. */
function stepMarket(mk, rnd) {
  for (const s in mk.trend) mk.trend[s] = mk.trend[s] * 0.97 + gauss(rnd) * 0.0015;
  let news = null;
  for (const c of COMPANIES) {
    const p = mk.price[c.id];
    let r = mk.trend[c.sector] + c.vol * gauss(rnd) + 0.003 * Math.log(c.p / p);
    if (rnd() < 0.003) {
      const up = rnd() < 0.5,
        jump = 0.08 + rnd() * 0.17;
      r += up ? jump : -jump;
      const why = (up ? UP : DOWN)[Math.floor(rnd() * 4)];
      news = { id: c.id, up, text: `${c.name} : ${why} (${up ? '+' : '-'}${Math.round(jump * 100)} %)` };
    }
    const np = Math.max(0.01, r2(p * Math.exp(r))),
      h = mk.hist[c.id];
    mk.price[c.id] = np;
    h.push(np);
    if (h.length > HIST) h.shift();
  }
  return news;
}

/** Vente de qty actions sur have détenues, au prix de revient total cost : part du coût et plus-value réalisée. */
function sale(cost, have, qty, total) {
  const basis = r2((cost * qty) / have);
  return { basis, gain: r2(total - basis) };
}

/**
 * Ordre de bourse : coût (achat) ou recette (vente) d'un nombre d'actions, frais compris. À la vente, les frais
 * ne dépassent pas le montant vendu : sinon vendre une action à quelques centimes coûtait de l'argent.
 */
function order(price, qty, buying) {
  const gross = r2(price * qty),
    fee = r2(Math.min(Math.max(1, gross * FEE), buying ? Infinity : gross));
  return { gross, fee, total: buying ? r2(gross + fee) : r2(gross - fee) };
}

/** Plus grand nombre d'actions qu'on peut acheter avec ce solde. */
function maxBuy(price, cash) {
  let n = Math.floor(cash / (price * (1 + FEE)));
  while (n > 0 && order(price, n, true).total > cash) n--;
  return n;
}

/** Intérêts mensuels du Livret A (au centime). */
const livretInterest = (bal) => r2((bal * LIVRET_RATE) / 12);

export {
  sale,
  COMPANIES,
  FEE,
  HIST,
  LDDS_CAP,
  LIVRET_CAP,
  LIVRET_RATE,
  SECTORS,
  livretInterest,
  maxBuy,
  newMarket,
  order,
  r2,
  stepMarket,
};
