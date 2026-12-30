// Le jeu : peuple le monde, attend que tout soit prêt et lance la boucle (appelé par boot.js).
import { prepareAudio } from './audio/audio.js';
import { updRadio } from './audio/radio.js';
import { S } from './core/state.js';
import { loadGame } from './game/save.js';
import { advance, respawnWorld } from './game/update.js';
import { toast } from './game/objectives.js';
import { initTitle, showError } from './ui/menu.js';
import { render, warmUp } from './render/render.js';
import { stockVehicles } from './render/three/cars3d.js';
import { peopleReady, theRig } from './render/three/crowd.js';
import { surfacesReady } from './render/three/surfaces.js';
import { treesReady } from './render/three/trees.js';
import { updPad } from './gamepad.js';
import { syncPointer } from './input.js';
import { timeScale } from './ui/wheel.js';
import { updMarket } from './game/finance.js';
import { updBank } from './ui/bank.js';
import { updPhone } from './ui/phone.js';
import { applyQualitySetting, qualityTick, stats } from './render/quality.js';
import { settings } from './core/settings.js';
import { isOnline, sendState, updRemotes } from './net/client.js';
import { updMirror } from './net/mirror.js';
import { predict, readInput, updLocal } from './game/local.js';

// raccourcis de test dans la console (gtb.give()), seulement avec le serveur de dev
if (import.meta.env.DEV) import('./dev.js');

const PATIENCE = 20000; // ms : au-delà, on joue avec ce qui est arrivé, le reste se mettra en place
async function start() {
  applyQualitySetting();
  initTitle(loadGame()); // avant respawnWorld : le trafic apparaît autour de la position sauvegardée
  respawnWorld();
  await Promise.race([
    Promise.all([surfacesReady, treesReady, peopleReady, stockVehicles()]),
    new Promise((ok) => setTimeout(ok, PATIENCE)),
  ]);
  prepareAudio();
  await warmUp();
  if (!theRig())
    toast("Les personnages n'ont pas pu se charger. Vérifie ta connexion, puis recharge la page.");
  last = performance.now();
  requestAnimationFrame(frame);
}
let last = 0;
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
  const spent = Math.max(0, now - last); // la première image peut dater d'avant la fin du chargement
  qualityTick(spent);
  const dt = Math.min(3, spent / 16.667);
  last = now;
  try {
    const t0 = performance.now();
    updPad(now, dt);
    // En ligne, le monde ne s'arrête pas pour un joueur : menu, boutique et carte ne figent rien, et la roue
    // de sélection ne ralentit pas le temps. En solo, ils mettent le jeu en pause.
    if (isOnline()) {
      // en ligne, la ville est celle du serveur : on ne simule que nos propres déplacements. Même en attendant
      // la ville (reconnexion) : la simulation du solo planterait sur les passants reçus du serveur, qui n'ont
      // pas ses données, et pourrait déplacer le joueur
      readInput();
      advance(dt, 1, predict);
      updMirror(now, dt);
      updLocal(dt);
    } else if (!S.paused && !S.shop && !S.mapOpen) {
      const scale = timeScale();
      readInput();
      advance(dt, scale);
      updLocal(dt * scale);
    } else if (S.running && S.shop && !S.paused) updMarket(dt); // la Bourse cote même boutique ouverte
    updBank();
    updPhone();
    stats.updNow = performance.now() - t0;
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

export { start };
