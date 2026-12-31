// Clavier, souris et bouton de démarrage.
import { applyVolume } from './audio/audio.js';
import { H, W, cv } from './core/canvas.js';
import { K, S, mouse, player } from './core/state.js';
import { clamp } from './core/utils.js';
import {
  cycleWeapon,
  honkPlayer,
  interact,
  nearDoor,
  selectCategory,
  vehicleAction,
} from './entities/player.js';
import { act } from './game/act.js';
import { cycleView, isThirdPerson, mouseLook, view } from './game/view.js';
import { isLocked, lockUnavailable, onUnexpectedUnlock, releaseLock, requestLock } from './ui/pointer.js';
import { toast } from './game/objectives.js';
import { setPaused } from './ui/menu.js';
import { buy, closeShop, shopTab } from './ui/shop.js';
import { casinoKey, casinoOpen, closeCasino } from './ui/casino.js';
import { bankOpen, closeBank } from './ui/bank.js';
import { closeGuide, guideOpen } from './ui/guide.js';
import { clickWheel, closeWheel, openWheel, releaseWheel, wheelOpen } from './ui/wheel.js';
import { closeMap, mapDown, mapMove, mapUp, mapWheel, openMap } from './ui/bigmap.js';
import { closePhone, openPhone, phoneBack, phoneKey, phoneOpen } from './ui/phone.js';
import { togglePerfOverlay } from './render/quality.js';
import { jumpBoat } from './systems/boats.js';
import { isOnline, requestCar } from './net/client.js';
import { choiceAt } from './render/missionHud.js';
import { choice, choose } from './ui/story.js';

/** Monter ou descendre de voiture. En ligne, c'est le serveur qui choisit la voiture et fait monter ou descendre. */
function toggleCar() {
  if (isOnline()) requestCar();
  else vehicleAction(player);
}
/** À pied, saute sur le bateau à portée (ou en redescend). Renvoie true si c'est fait. */
function boardBoat() {
  const said = !player.car && S.running && !S.over && jumpBoat();
  if (said) toast(said);
  return !!said;
}

/* ================= ENTRÉES ================= */
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'text') return; // saisie du pseudo
  if (e.code === 'F3') {
    e.preventDefault(); // F3 = « rechercher » dans le navigateur
    if (!e.repeat) togglePerfOverlay();
    return;
  }
  if (guideOpen()) {
    if (e.code === 'Escape') {
      closeGuide();
      if (!S.paused) relockAfter(e);
    }
    return;
  }
  if (casinoOpen()) {
    if (e.code === 'Escape') {
      closeCasino();
      relockAfter(e);
    } else casinoKey(e);
    return;
  }
  if (bankOpen()) {
    // les champs de saisie gardent leurs touches ; Échap ferme
    if (e.code === 'Escape') {
      closeBank();
      relockAfter(e);
    }
    return;
  }
  if (S.shop) {
    // Maj + chiffre : acheter et consommer tout de suite
    if (/^Digit[1-9]$/.test(e.code)) buy(+e.code.slice(5) - 1, e.shiftKey);
    if (e.code === 'ArrowRight' || (e.code === 'Tab' && !e.shiftKey)) shopTab(1);
    if (e.code === 'ArrowLeft' || (e.code === 'Tab' && e.shiftKey)) shopTab(-1);
    if (e.code === 'Escape' || e.code === 'KeyE') {
      closeShop();
      relockAfter(e);
    }
    e.preventDefault();
    return;
  }
  if (S.paused) {
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      setPaused(false);
      relockAfter(e);
    }
    return;
  }
  if (S.mapOpen) {
    if ((e.code === 'KeyG' || e.code === 'Escape') && !e.repeat) {
      closeMap();
      relockAfter(e);
    }
    if (e.code === 'Tab') e.preventDefault();
    return;
  }
  // téléphone sorti (clavier seulement, la souris reste au jeu) : flèches, Entrée, Retour arrière et Échap
  // sont à lui ; le reste continue de piloter (on peut conduire en regardant Wazo)
  if (phoneOpen()) {
    // Échap revient en arrière dans le téléphone, sans ouvrir le menu pause
    if (e.code === 'Escape') {
      phoneBack();
      return;
    }
    // Entrée ou Retour arrière maintenus ne valident pas deux fois (décrocher puis raccrocher)
    if (e.repeat && (e.code === 'Enter' || e.code === 'Backspace')) {
      e.preventDefault();
      return;
    }
    if (phoneKey(e.code)) {
      e.preventDefault();
      return;
    }
  }
  // choix d'un dialogue : 1, 2, 3 répondent (au lieu de changer d'arme)
  if (choice() && /^Digit[1-3]$/.test(e.code)) {
    if (!e.repeat && choose(+e.code.slice(5) - 1) && wantLock()) requestLock();
    return;
  }
  K[e.code] = true;
  const k = e.key.toLowerCase();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code))
    e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyE') interact(player);
  if (/^Digit[1-5]$/.test(e.code)) selectCategory(player, +e.code.slice(5));
  if (e.code === 'KeyF') toggleCar();
  if (e.code === 'KeyT' && S.running && player.weapon === 'petanque') act('boulMode');
  if (e.code === 'KeyB' && S.running && !S.over) act('beer');
  if (e.code === 'Space' && boardBoat()) K.Space = false; // déjà servi : pas de saut en plus
  if (e.code === 'KeyG') {
    closePhone();
    openMap();
  }
  if (e.code === 'ArrowUp' && S.running && !S.over) openPhone();
  if (e.code === 'Tab' && S.running && !S.over) openWheel('weapon');
  if (e.code === 'KeyV' && S.running) {
    cycleView();
    if (wantLock()) requestLock(); // la touche est un geste du joueur : on peut capturer la souris
  }
  if (e.code === 'KeyC' && player.car && S.running) view.lookBack = true; // regarder derrière (maintenu)
  if (e.code === 'KeyH' && player.car && S.running) honkPlayer(player);
  if (player.car && S.running && !S.over) {
    // touches physiques (libellés AZERTY) : A clignotant gauche, E droit, T warnings, X phares, W pleins phares.
    // Près d'une boutique, E garde son rôle : entrer.
    if (e.code === 'KeyQ') act('signal', -1);
    if (e.code === 'KeyE' && !nearDoor(player)) act('signal', 1);
    if (e.code === 'KeyT') act('signal', 2);
    if (e.code === 'KeyX') act('lights');
    if (e.code === 'KeyZ') act('beam');
  }
  if (e.code === 'KeyR' && S.running && !S.over) openWheel(player.car ? 'radio' : 'bag');
  if ((e.code === 'KeyP' || e.code === 'Escape') && S.running && !S.over) setPaused(true);
  if (k === 'm' && S.running) {
    S.muted = !S.muted;
    applyVolume();
    toast(S.muted ? '🔇 Son coupé' : '🔊 Son activé');
  }
});
addEventListener('keyup', (e) => {
  K[e.code] = false;
  if (e.code === 'Tab') releaseWheel('weapon');
  if (e.code === 'KeyR') {
    releaseWheel('radio');
    releaseWheel('bag');
  }
  if (e.code === 'KeyC') view.lookBack = false;
});
addEventListener('blur', () => {
  closeWheel();
  for (const k in K) K[k] = false;
  mouse.down = false;
  view.aiming = view.lookBack = false;
});
cv.addEventListener('mousemove', (e) => {
  if (!isLocked()) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    if (S.mapOpen) mapMove();
    else cv.style.cursor = !choice() ? '' : choiceAt(mouse.x, mouse.y) < 0 ? 'default' : 'pointer';
  } else if (wheelOpen()) {
    // souris capturée : la roue de sélection suit un curseur virtuel
    mouse.x = clamp(mouse.x + e.movementX, 0, W);
    mouse.y = clamp(mouse.y + e.movementY, 0, H);
  } else mouseLook(e.movementX, e.movementY);
});
cv.addEventListener('mousedown', (e) => {
  if (!isLocked()) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  }
  if (S.mapOpen) {
    mapDown(e.button);
    if (!S.mapOpen) relockAfter(e); // trajet en métro : on repart directement
    return;
  }
  // choix affiché : la souris est libre pour cliquer une réponse, et ne tire pas à côté
  if (choice()) {
    if (e.button === 0 && choose(choiceAt(mouse.x, mouse.y)) && wantLock()) requestLock();
    return;
  }
  // en 3e personne, le premier clic sert à capturer la souris (pas de tir)
  if (wantLock() && !isLocked() && !wheelOpen() && !lockUnavailable()) return requestLock();
  if (e.button === 2) view.aiming = true;
  if (e.button === 0 && !clickWheel()) mouse.down = true;
});
addEventListener('mouseup', (e) => {
  if (S.mapOpen) mapUp(e.button);
  if (e.button === 0) mouse.down = false;
  if (e.button === 2) view.aiming = false;
});

/* ---------- capture de la souris (vue 3e personne) ---------- */
/** La souris doit être capturée : vue 3e personne en jeu, sans menu, carte ni choix à cliquer. */
function wantLock() {
  return isThirdPerson() && !S.paused && !S.shop && !S.mapOpen && !choice();
}
/**
 * Recapture la souris après la fermeture d'un menu, sauf si on l'a fermé avec Échap : Échap est la touche
 * qui libère la souris pour le navigateur, il la relâcherait aussitôt et le jeu croirait à une demande de
 * pause. Après Échap, un clic suffit (le HUD l'indique).
 */
function relockAfter(e) {
  if (e.code !== 'Escape' && wantLock()) requestLock();
}
/** Appelée à chaque frame : libère la souris dès qu'elle ne doit plus être capturée (menu, boutique, vue du dessus...). */
function syncPointer() {
  if (isLocked() && !wantLock()) releaseLock();
}
// Échap libère la souris (géré par le navigateur) : on met le jeu en pause, comme dans les jeux PC.
onUnexpectedUnlock(() => {
  view.aiming = false;
  mouse.down = false;
  // téléphone sorti : Échap revient en arrière dedans, pas de menu pause (le navigateur libère la souris ;
  // un clic la recapture sans tirer)
  if (phoneOpen()) return phoneBack(true);
  if (S.running && !S.over && !S.paused && !S.shop && !S.mapOpen) setPaused(true);
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (S.mapOpen) mapWheel(e);
    else if (S.running) cycleWeapon(player, e.deltaY > 0 ? 1 : -1);
  },
  { passive: false },
);
if ('ontouchstart' in window && !matchMedia('(pointer:fine)').matches) {
  const t = document.createElement('div');
  t.id = 'touch';
  t.textContent = 'Ce jeu se joue au clavier + souris 🖥️ ou à la manette 🎮';
  document.body.appendChild(t);
}

export { boardBoat, syncPointer, toggleCar };
