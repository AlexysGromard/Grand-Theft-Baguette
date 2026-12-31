// Points d'intérêt : tenues de la friperie et biens de l'agence immobilière (pur : pas de DOM, testable).

/** Tenues du joueur (couleurs du modèle 3D) ; p = prix à la friperie. */
const LOOKS = {
  mariniere: {
    l: 'Marinière et béret',
    shirt: '#f5f5f5',
    stripes: true,
    hat: 'beret',
    pants: '#1f2a44',
    p: 30,
  },
  costard: {
    l: 'Costard trois pièces',
    shirt: '#2b2b2b',
    stripes: false,
    hat: null,
    pants: '#2b2b2b',
    p: 250,
  },
  survet: { l: "Survêt' en acétate", shirt: '#1d3f8f', stripes: false, hat: null, pants: '#1d3f8f', p: 60 },
  gilet: { l: 'Gilet jaune', shirt: '#f4d03f', stripes: false, hat: null, pants: '#3b4a6b', p: 40 },
  bleu: { l: 'Bleu de travail', shirt: '#2c4a8a', stripes: false, hat: 'beret', pants: '#2c4a8a', p: 50 },
  // pas en vente : au bout du tuyau « secret défense » (systems/jobs.js)
  treillis: {
    l: 'Treillis « secret défense »',
    shirt: '#4f5a33',
    stripes: false,
    hat: null,
    pants: '#4a4f36',
    p: 0,
    secret: true,
  },
};

/**
 * Biens à acheter : prix et loyer encaissé chaque minute de jeu. Le studio, l'haussmannien et l'hôtel
 * particulier sont habitables, avec un parking (world/homes.js). Les autres sont loués : `at` est leur
 * quartier (bloc, compté depuis le coin de Paris intra-muros) et `ic` leur icône sur les cartes.
 */
const HOMES = {
  bonne: { l: 'Chambre de bonne, 9 m² (Montmartre)', p: 12000, rent: 70, at: [5, 0], ic: '🛏️' },
  studio: { l: 'Studio dans le Marais', p: 60000, rent: 380 },
  peniche: { l: 'Péniche sur le canal Saint-Martin', p: 150000, rent: 1000, at: [4, 2], ic: '🛥️' },
  batignolles: { l: 'Haussmannien aux Batignolles', p: 220000, rent: 1450 },
  foch: { l: 'Hôtel particulier, avenue Foch', p: 600000, rent: 4200 },
  tour: { l: 'La tour Montparnasse (entière)', p: 5000000, rent: 37000, at: [0, 3], ic: '🏢' },
};
const RENT_EVERY = 60 * 60; // une minute de jeu, en images
const rentOf = (homes) => homes.reduce((s, k) => s + (HOMES[k]?.rent || 0), 0);

export { HOMES, LOOKS, RENT_EVERY, rentOf };
