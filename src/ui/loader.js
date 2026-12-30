// Écran de chargement : la baguette dore à mesure que la ville se construit (avancement : core/loading.js).
import { onProgress } from '../core/loading.js';

const $ = (id) => document.getElementById(id);
const LINES = {
  code: ['On sort la pâte du frigo...'],
  city: [
    'Pose des pavés, un par un...',
    'Négociation avec les syndicats...',
    'Livraison du zinc pour les toits...',
    'Ouverture des volets, il est déjà 11 h...',
    'Plantation des platanes, allergies comprises...',
    'Installation des radars, en priorité...',
    'La tour Eiffel est presque droite...',
  ],
  images: ['Salissure réglementaire des trottoirs...', 'Un coup de jet sur les quais...'],
  people: ['Réveil des Parisiens. Ils râlent déjà...', 'Repassage de la marinière...'],
  vehicles: ['Stationnement des Clio en double file...', 'Vol de deux rétroviseurs...'],
  shaders: ['Allumage des réverbères...', "Dernière fournée, c'est chaud..."],
};
const LINE_MS = 1100; // le temps de lire une phrase
const used = new Set();
let shown = -LINE_MS;

function say(part) {
  const now = performance.now(),
    left = LINES[part].filter((l) => !used.has(l)),
    line = left[Math.floor(Math.random() * left.length)];
  if (now - shown < LINE_MS || !line) return;
  used.add(line);
  shown = now;
  $('loadline').textContent = line;
}
function startLoader() {
  $('start').inert = true; // le menu est dessous : ni clic ni tabulation avant la fin
  onProgress((k, part) => {
    // deux glissements opposés découvrent la croûte dorée sans rien redessiner : l'animation reste fluide même
    // quand la page calcule
    const off = 100 * (1 - k);
    $('loadcrust').style.transform = `translateX(${-off}%)`;
    $('loadcrust').firstElementChild.style.transform = `translateX(${off}%)`;
    $('loadbar').setAttribute('aria-valuenow', Math.round(k * 100));
    say(part);
  });
}
function endLoader() {
  const el = $('loader');
  onProgress(() => {}); // une texture en retard, ou rechargée plus tard, n'a plus de barre à remplir
  $('start').inert = false;
  el.classList.add('done');
  setTimeout(() => el.remove(), 800); // une fois le fondu fini
}
/** Le jeu ne peut pas démarrer : on dit pourquoi, et quoi faire. */
function failLoader(err) {
  console.error(err);
  const noGl = /webgl/i.test(err?.message);
  $('loader').classList.add('failed');
  $('loadline').textContent = noGl
    ? "Ton navigateur ne peut pas afficher la 3D (WebGL 2). Essaie avec Chrome, Edge ou Firefox à jour, et vérifie que l'accélération matérielle est activée."
    : "La fournée est ratée : le jeu n'a pas pu se charger. Vérifie ta connexion, puis recharge la page.";
  $('loadretry').onclick = () => location.reload();
}

export { endLoader, failLoader, startLoader };
