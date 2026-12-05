// Événements émis par la simulation (sons, explosions, ouverture de boutique...). La simulation ne sait pas
// qui écoute : dans le navigateur, l'audio et l'interface s'y abonnent ; sur le serveur, personne.
const listeners = new Map();

function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, []);
  listeners.get(type).push(fn);
}

function emit(type, ...args) {
  const fns = listeners.get(type);
  if (fns) for (const fn of fns) fn(...args);
}

export { emit, on };
