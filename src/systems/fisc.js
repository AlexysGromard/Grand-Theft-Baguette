// Le fisc de Paname : TVA, cotisations, impôt sur le revenu, taxes locales, flat tax et contrôles
// (pur : pas de DOM, testable). Les taux sont les vrais, la périodicité est celle du jeu.

const r2 = (v) => Math.round(v * 100) / 100;

const COTIS = 0.22; // cotisations sociales d'un auto-entrepreneur de services (URSSAF)
const FLAT_TAX = 0.3; // prélèvement forfaitaire unique sur les plus-values : 12,8 % d'impôt + 17,2 % de prélèvements sociaux
// barème progressif de l'impôt sur le revenu : [plafond de la tranche, taux]
const BAREME = [
  [11497, 0],
  [29315, 0.11],
  [83823, 0.3],
  [180294, 0.41],
  [Infinity, 0.45],
];
// TVA par boutique (20 % sinon) ; l'agence immobilière prend des frais de notaire à la place
const TVA = {
  boulangerie: 0.055,
  fromagerie: 0.055,
  musee: 0.055,
  grec: 0.1,
  cafe: 0.1,
  guinguette: 0.1,
  velib: 0.1,
  metro: 0.1,
  pharmacie: 0.021,
  hopital: 0,
  prefecture: 0,
  interim: 0,
  impots: 0,
  offshore: 0,
  immo: 0.08,
};
const tvaRate = (kind) => TVA[kind] ?? 0.2;
const MALUS_CAP = 70000; // plafond du malus écologique au poids et au CO2

/** Dossier fiscal d'une nouvelle partie. declared : part des revenus déclarée (1 = honnête). */
const freshFisc = () => ({
  t: 0, // temps écoulé dans la période (images)
  income: 0, // revenus nets à déclarer pour la période
  tva: 0, // TVA payée pendant la période (pour l'avis)
  cotis: 0, // cotisations prélevées pendant la période
  debt: 0, // impayés majorés
  paid: 0, // total versé au Trésor
  credit: 0, // réductions d'impôt en attente (dons, niches)
  gains: 0, // plus-values et coupons du compte-titres de la période (négatif : moins-values)
  offshore: 0, // compte aux îles Caïmans
  declared: 1,
  audits: 0,
  last: null, // dernier avis d'imposition
});

/** Malus écologique d'une voiture neuve : rien pour une électrique ou une citadine, de plus en plus après. */
function malus(m) {
  if (m.sound === 'electric' || !m.tier || m.tier < 3) return 0;
  return Math.min(MALUS_CAP, Math.round(m.price * [0, 0, 0, 0.05, 0.15, 0.4][m.tier]));
}

/** Prix toutes taxes comprises et part de taxe. */
function priceTTC(p, rate, extra = 0) {
  const tva = r2(p * rate);
  return { ht: p, tva, extra, ttc: r2(p + tva + extra) };
}

/** Fiche de paie : le brut, les cotisations, le net (qui seul est imposable). */
function payslip(gross) {
  const cotis = r2(gross * COTIS);
  return { gross, cotis, net: r2(gross - cotis) };
}

/** Impôt sur le revenu progressif, tranche par tranche. */
function incomeTax(income) {
  let tax = 0,
    low = 0;
  for (const [top, rate] of BAREME) {
    if (income <= low) break;
    tax += (Math.min(income, top) - low) * rate;
    low = top;
  }
  return r2(tax);
}

/** Taux marginal (pour l'avis d'imposition). */
const marginalRate = (income) => BAREME.find(([top]) => income <= top)[1];

/** Flat tax sur une plus-value (rien sur une moins-value). */
const flatTax = (gain) => (gain > 0 ? r2(gain * FLAT_TAX) : 0);

/**
 * Avis d'imposition d'une période. income : revenus nets gagnés ; declared : part déclarée (1 = honnête) ;
 * homes : prix des biens possédés ; credit : réductions d'impôt (dons, niches) ; gains : plus-values et coupons
 * du compte-titres (les moins-values de la période s'imputent dessus).
 * La résidence principale (le bien le moins cher) échappe à la taxe d'habitation depuis 2023, pas les autres.
 */
function assess({ income, declared = 1, homes = [], credit = 0, gains = 0 }) {
  const base = r2(income * declared),
    gross = incomeTax(base),
    ir = r2(Math.max(0, gross - credit)),
    sorted = [...homes].sort((a, b) => a - b),
    fonciere = r2(sorted.reduce((s, p) => s + p * 0.01, 0)),
    // résidences secondaires : 0,5 % de la valeur, majoré de 60 % en zone tendue (Paris l'est)
    habitation = r2(sorted.slice(1).reduce((s, p) => s + p * 0.005 * 1.6, 0)),
    estate = sorted.reduce((s, p) => s + p, 0),
    ifi = estate > 1.3e6 ? r2((estate - 1.3e6) * 0.01) : 0,
    pfu = flatTax(gains);
  return {
    base,
    ir,
    used: r2(gross - ir), // réduction d'impôt réellement consommée
    fonciere,
    habitation,
    ifi,
    pfu,
    total: r2(ir + fonciere + habitation + ifi + pfu),
  };
}

/** Risque de contrôle fiscal à la fin d'une période (0..0.6). */
function auditRisk(offshore, declared) {
  let p = 0;
  if (offshore > 0) p += 0.08 + Math.min(0.3, offshore / 1e6);
  if (declared < 1) p += 0.2;
  return Math.min(0.6, p);
}

/** Redressement : la moitié du compte caché, l'impôt éludé majoré de 80 % (manoeuvres frauduleuses). */
function penalty(offshore, hiddenIncome) {
  return { seized: r2(offshore * 0.5), back: r2(incomeTax(hiddenIncome) * 1.8) };
}

export {
  BAREME,
  COTIS,
  FLAT_TAX,
  MALUS_CAP,
  TVA,
  assess,
  auditRisk,
  flatTax,
  freshFisc,
  incomeTax,
  malus,
  marginalRate,
  payslip,
  penalty,
  priceTTC,
  r2,
  tvaRate,
};
