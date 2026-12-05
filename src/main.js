// Point d'entrée : peuple le monde et lance la boucle de jeu.
import '@fontsource/anton/400.css'; // police hébergée avec le jeu (pas d'appel à Google Fonts)
import './style.css';
import { updRadio } from './audio/radio.js';
import { S } from './core/state.js';
import { loadGame } from './game/save.js';
import { advance, respawnWorld } from './game/update.js';
import { initTitle, showError } from './ui/menu.js';
import { render } from './render/render.js';
import { syncPointer } from './input.js';
import { timeScale } from './ui/wheel.js';
import { applyQualitySetting, qualityTick } from './render/quality.js';
import { isOnline, sendState, updRemotes } from './net/client.js';
import { mirrorActive, updMirror } from './net/mirror.js';
import { predict, readInput, updLocal } from './game/local.js';

applyQualitySetting();
initTitle(loadGame()); // avant respawnWorld : le trafic apparaît autour de la position sauvegardée
respawnWorld();
let last = performance.now();
function frame(now) {
  qualityTick(now - last);
  const dt = Math.min(3, (now - last) / 16.667);
  last = now;
  try {
    // En ligne, le monde ne s'arrête pas pour un joueur : menu, boutique et carte ne figent rien, et la roue
    // de sélection ne ralentit pas le temps. En solo, ils mettent le jeu en pause.
    const online = isOnline();
    if (online && mirrorActive()) {
      // en ligne, la ville est celle du serveur : on ne simule que nos propres déplacements
      readInput();
      advance(dt, 1, predict);
      updMirror(now, dt);
      updLocal(dt);
    } else if (online || (!S.paused && !S.shop && !S.mapOpen)) {
      const scale = online ? 1 : timeScale();
      readInput();
      advance(dt, scale);
      updLocal(dt * scale);
    }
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
