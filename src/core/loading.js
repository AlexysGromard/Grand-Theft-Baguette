// Avancement du chargement (affiché par ui/loader.js) et pauses qui laissent la page respirer. Sans DOM.

// part de la barre prise par chaque étape, d'après sa durée mesurée
const WEIGHTS = { code: 8, city: 44, images: 14, people: 10, vehicles: 12, shaders: 12 };
const TOTAL = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
const done = {};
let listener = () => {};

/** Étape `part` faite à `k` (0 à 1). Elle ne recule jamais. */
function progress(part, k = 1) {
  done[part] = Math.max(done[part] || 0, Math.min(1, k));
  let sum = 0;
  for (const name in WEIGHTS) sum += WEIGHTS[name] * (done[name] || 0);
  listener(sum / TOTAL, part);
}
const onProgress = (f) => (listener = f);

/** Suit une liste de promesses : l'étape avance à chacune. */
function follow(part, promises) {
  let n = 0;
  const step = () => progress(part, ++n / promises.length);
  for (const p of promises) p.then(step, step);
  return promises;
}

const SLICE = 30; // ms de calcul d'affilée avant de rendre la main
const channel = new MessageChannel(),
  waiting = [];
channel.port1.onmessage = () => waiting.shift()?.();
let since = 0;
/**
 * Rend la main au navigateur si on l'occupe depuis trop longtemps : il peut dessiner et répondre. Un message plutôt
 * qu'un setTimeout, ralenti à une fois par seconde quand l'onglet est caché.
 */
async function breathe() {
  if (performance.now() - since < SLICE) return;
  await new Promise((ok) => {
    waiting.push(ok);
    channel.port2.postMessage(0);
  });
  since = performance.now();
}

export { breathe, follow, onProgress, progress };
