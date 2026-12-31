// Alcool : ivresse progressive, dégrisement lent, gueule de bois (pur : pas de DOM, testable).

const SOBER_PER_MIN = 1; // verres éliminés par minute de jeu
const FAST = 3; // Dégrisol : élimination trois fois plus rapide
const HANGOVER_PEAK = 4; // au-delà de ce pic, la redescente finit en gueule de bois
const HANGOVER_TIME = 60 * 60; // une minute, en images
const HANGOVER_HP = 15; // PV perdus sur toute la gueule de bois
const MAX_ALC = 8;

const freshDrunk = () => ({ alc: 0, peak: 0, hang: 0, fast: 0, inv: 0 });

/** Intensité des effets de 0 à 1 : rien au premier verre, puis ça monte petit à petit. */
const drunkLevel = (alc) => Math.max(0, Math.min(1, (alc - 1) / 4.5));

const STAGES = [
  [0, ''],
  [1.2, '🍷 Pompette'],
  [2.5, '🥴 Bourré'],
  [4, '🤢 Ivre mort'],
];
function stageOf(alc) {
  let s = 0;
  for (let i = 1; i < STAGES.length; i++) if (alc >= STAGES[i][0]) s = i;
  return s;
}
const DRUNK_SAY = [
  '',
  'Tu te sens pompette.',
  'La tête tourne... tu es bourré.',
  'Tu vois double. Ivre mort.',
];

function drink(d, n) {
  d.alc = Math.min(MAX_ALC, d.alc + n);
  d.peak = Math.max(d.peak, d.alc);
}

/** Avance le temps : élimination, puis gueule de bois si on a trop bu. Renvoie les PV perdus. */
function stepDrunk(d, dt) {
  d.alc = Math.max(0, d.alc - (SOBER_PER_MIN / 3600) * (d.fast > 0 ? FAST : 1) * dt);
  d.fast = Math.max(0, d.fast - dt);
  if (d.alc < 1) {
    if (d.peak >= HANGOVER_PEAK) d.hang = HANGOVER_TIME;
    d.peak = d.alc;
  }
  if (d.hang <= 0) return 0;
  const t = Math.min(dt, d.hang);
  d.hang -= t;
  return (HANGOVER_HP / HANGOVER_TIME) * t;
}

/** Alka-Seltzer : soigne la gueule de bois et empêche celle qui venait. */
function cure(d) {
  d.hang = 0;
  d.peak = 0;
}

/** Dérive lente et irrégulière (démarche, volant, caméra), proportionnelle à l'intensité. */
const wobble = (lvl, t) => lvl * (0.6 * Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3 + 1));

export {
  DRUNK_SAY,
  FAST,
  HANGOVER_HP,
  STAGES,
  cure,
  drink,
  drunkLevel,
  freshDrunk,
  stageOf,
  stepDrunk,
  wobble,
};
