// Capture de la souris (Pointer Lock) pour orienter la caméra en vue 3e personne.
// La capture ne peut être demandée que pendant un geste du joueur (clic, touche).
import { cv } from '../core/canvas.js';

let expectUnlock = false,
  failures = 0, // refus successifs du navigateur
  lastFailure = 0;
const isLocked = () => document.pointerLockElement === cv;
const onFail = () => {
  failures++;
  lastFailure = performance.now();
};
document.addEventListener('pointerlockerror', onFail);
document.addEventListener('pointerlockchange', () => {
  if (isLocked()) failures = 0;
});
/**
 * La capture semble impossible (API absente, ou refus répétés il y a moins de 4 s) : les clics reviennent
 * au jeu. Passé ce délai, on retente (Chrome refuse une capture juste après un Échap, puis l'accepte).
 */
const lockUnavailable = () =>
  !cv.requestPointerLock || (failures >= 2 && performance.now() - lastFailure < 4000);

function requestLock() {
  if (isLocked() || !cv.requestPointerLock) return;
  try {
    // Chrome refuse une nouvelle capture juste après un Échap : la promesse est rejetée, on ignore
    // (le HUD invite alors à cliquer).
    const p = cv.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(onFail);
  } catch {
    /* navigateur sans Pointer Lock : la caméra reste pilotable au clavier */
  }
}

function releaseLock() {
  if (!isLocked()) return;
  expectUnlock = true;
  document.exitPointerLock();
}

/** fn est appelée quand la capture est perdue sans qu'on l'ait demandé (le joueur a appuyé sur Échap). */
function onUnexpectedUnlock(fn) {
  document.addEventListener('pointerlockchange', () => {
    if (isLocked()) return;
    if (expectUnlock) expectUnlock = false;
    else fn();
  });
}

export { isLocked, lockUnavailable, onUnexpectedUnlock, releaseLock, requestLock };
