// Point d'entrée : peuple le monde et lance la boucle de jeu.
import '@fontsource/anton/400.css'; // police hébergée avec le jeu (pas d'appel à Google Fonts)
import './style.css';
import { updRadio } from './audio/radio.js';
import { S } from './core/state.js';
import { loadGame } from './game/save.js';
import { respawnWorld, update } from './game/update.js';
import { initTitle, showError } from './ui/menu.js';
import { render } from './render/render.js';
import { syncPointer } from './input.js';
import { timeScale } from './ui/wheel.js';
import { updBank } from './ui/bank.js';
import { applyQualitySetting, qualityTick, stats } from './render/quality.js';
import { settings } from './core/settings.js';

applyQualitySetting();
initTitle(loadGame()); // avant respawnWorld : le trafic apparaît autour de la position sauvegardée
respawnWorld();
let last = performance.now();
let wait = 0; // limiteur : temps accumulé depuis la dernière image dessinée
function frame(now) {
  const cap = Number(settings.fpsCap);
  if (cap) {
    // au-dessus du plafond, on saute l'image ; l'accumulateur garde la cadence moyenne sans à-coups
    wait += now - (frame.prev ?? now);
    frame.prev = now;
    const step = 1000 / cap;
    if (wait < step - 1) return requestAnimationFrame(frame);
    wait = Math.min(wait - step, step);
  }
  qualityTick(Math.max(0, now - last)); // la première image peut dater d'avant le chargement du module
  const dt = Math.min(3, (now - last) / 16.667);
  last = now;
  try {
    const t0 = performance.now();
    if (!S.paused && !S.shop && !S.mapOpen) update(dt * timeScale()); // ralenti pendant la roue de sélection
    updBank(dt); // la Bourse cote même boutique ouverte
    stats.updNow = performance.now() - t0;
    render();
    updRadio();
    syncPointer();
  } catch (err) {
    showError(err); // le jeu continue de tourner, mais le joueur sait que quelque chose a cassé
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
