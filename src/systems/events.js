// Les petits malheurs de la vie parisienne : un événement de temps en temps, chacun avec un effet de jeu.
// Module pur ; game/events.js les déclenche. Effets possibles : metro (false = fermé), price (multiplicateur par
// type de boutique, '*' pour les boutiques ordinaires), radar (km/h ajoutés aux limites), jobPay, wanted
// (multiplicateur de recherche), taxReset (le prochain prélèvement repart de zéro), closed (boutiques fermées),
// jam (bouchons sur le périph), toll (péage des gilets jaunes à l'Étoile), trip (trottinettes sur les trottoirs),
// metroSlow (contrôleurs en grève du zèle).
const EVENTS = [
  {
    id: 'greve',
    icon: '🪧',
    name: 'Grève RATP',
    text: 'Mouvement social : le métro est fermé. « Merci de votre compréhension. »',
    min: 3,
    metro: false,
  },
  {
    id: 'boulangers',
    icon: '🥖',
    name: 'Pénurie de baguettes',
    text: 'Les moulins sont en grève : la baguette triple de prix. BFM en édition spéciale.',
    min: 3,
    price: { boulangerie: 3 },
  },
  {
    id: 'soldes',
    icon: '🏷️',
    name: 'Soldes',
    text: 'Soldes ! -30 % dans les boutiques, on se bat pour un pull aux fripes.',
    min: 3,
    price: { '*': 0.7 },
  },
  {
    id: 'pollution',
    icon: '😷',
    name: 'Pic de pollution',
    text: 'Pic de pollution : vitesses abaissées de 20 km/h. Les radars, eux, ont été prévenus.',
    min: 4,
    radar: -20,
  },
  {
    id: 'pont',
    icon: '🏖️',
    name: 'Pont de mai',
    text: "Pont de l'Ascension : la moitié du pays est en RTT, les boulots sont payés double.",
    min: 3,
    jobPay: 2,
  },
  {
    id: 'manif',
    icon: '✊',
    name: 'Manif géante',
    text: 'Manif contre la réforme : toute la police est à République. Pas vu, pas pris (ou presque).',
    min: 3,
    wanted: 0.4,
  },
  {
    id: 'canicule',
    icon: '🥵',
    name: 'Canicule',
    text: "Canicule : 41 °C, plan canicule activé. Les terrasses sont prises d'assaut, le café coûte double.",
    min: 3,
    price: { cafe: 2, grec: 1.5 },
  },
  {
    id: 'beaujolais',
    icon: '🍷',
    name: 'Beaujolais nouveau',
    text: "Le beaujolais nouveau est arrivé : -50 % chez le caviste. Personne ne dit que c'est bon.",
    min: 3,
    price: { caviste: 0.5 },
  },
  {
    id: 'eboueurs',
    icon: '🗑️',
    name: 'Grève des éboueurs',
    text: 'Grève des éboueurs : les poubelles débordent, les rats tiennent une assemblée générale.',
    min: 3,
  },
  {
    id: 'musique',
    icon: '🎸',
    name: 'Fête de la musique',
    text: 'Fête de la musique : à chaque coin de rue, un type joue Wonderwall. Faux.',
    min: 2,
  },
  {
    id: 'bercy',
    icon: '🧾',
    name: 'Bug à Bercy',
    text: 'Bercy a perdu ton dossier pendant une migration informatique : prochain prélèvement repoussé.',
    min: 1,
    taxReset: true,
  },
  {
    id: 'jo',
    icon: '🏅',
    name: 'Héritage des JO',
    text: "Héritage olympique : les Vélib' sont gratuits. La Seine est baignable, paraît-il.",
    min: 3,
    price: { velib: 0 },
  },
  {
    id: 'aout',
    icon: '🏖️',
    name: "Congés d'août",
    text: "C'est le mois d'août : toutes les boulangeries sont « en congés annuels ». Paris appartient aux touristes.",
    min: 3,
    closed: ['boulangerie'],
  },
  {
    id: 'bouchons',
    icon: '🚗',
    name: 'Retour de week-end',
    text: 'Retour du 15 août : le périph est un parking géant. Bison Futé voit tout en rouge.',
    min: 3,
    jam: true,
  },
  {
    id: 'gilets',
    icon: '🦺',
    name: 'Gilets jaunes',
    text: "Les gilets jaunes tiennent le rond-point de l'Étoile : « péage solidaire » de 5 € pour passer.",
    min: 3,
    toll: 5,
  },
  {
    id: 'trottinettes',
    icon: '🛴',
    name: 'Invasion de trottinettes',
    text: 'Des milliers de trottinettes en libre-service couchées sur les trottoirs. Attention en courant.',
    min: 3,
    trip: true,
  },
  {
    id: 'zele',
    icon: '🎫',
    name: 'Grève du zèle',
    text: 'Les contrôleurs font la grève du zèle : chaque trajet en métro prend une heure de plus.',
    min: 3,
    metroSlow: true,
  },
];

/** Multiplicateur de prix d'un type de boutique ; ordinary : boutique de biens courants (touchée par '*'). */
const priceMult = (ev, kind, ordinary) => ev?.price?.[kind] ?? (ordinary ? ev?.price?.['*'] : undefined) ?? 1;

/** Tire un événement, jamais deux fois le même d'affilée. */
function rollEvent(rnd, lastId) {
  const pool = EVENTS.filter((e) => e.id !== lastId);
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}

export { EVENTS, priceMult, rollEvent };
