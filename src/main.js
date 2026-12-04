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
import { applyQualitySetting, qualityTick } from './render/quality.js';
import { sendState, updRemotes } from './net/client.js';

applyQualitySetting();
initTitle(loadGame()); // avant respawnWorld : le trafic apparaît autour de la position sauvegardée
respawnWorld();
let last = performance.now();
function frame(now) {
  qualityTick(now - last);
  const dt = Math.min(3, (now - last) / 16.667);
  last = now;
  try {
    if (!S.paused && !S.shop && !S.mapOpen) update(dt * timeScale()); // ralenti pendant la roue de sélection
    // en ligne, les autres continuent de bouger même quand notre jeu est en pause
    sendState(now);
    updRemotes(now, dt);
    render();
    updRadio();
    syncPointer();
  } catch (err) {
    showError(err); // le jeu continue de tourner, mais le joueur sait que quelque chose a cassé
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
