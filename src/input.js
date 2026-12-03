// Clavier, souris et bouton de démarrage.
import { applyVolume } from './audio/audio.js';
import { cv } from './core/canvas.js';
import { setSetting } from './core/settings.js';
import { K, S, mouse, player } from './core/state.js';
import { WEAP, cycleWeapon, honkPlayer, interact, selectWeapon } from './entities/player.js';
import { toast } from './game/objectives.js';
import { setPaused } from './ui/menu.js';
import { buy, closeShop } from './ui/shop.js';
import { clickWheel, closeWheel, openWheel, releaseWheel } from './ui/wheel.js';
import { closeMap, mapClick, openMap } from './ui/bigmap.js';

/* ================= ENTRÉES ================= */
addEventListener('keydown', (e) => {
  if (S.shop) {
    if (/^Digit[1-9]$/.test(e.code)) buy(+e.code.slice(5) - 1);
    if (e.code === 'Escape' || e.code === 'KeyE') closeShop();
    e.preventDefault();
    return;
  }
  if (S.paused) {
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) setPaused(false);
    return;
  }
  if (S.mapOpen) {
    if ((e.code === 'KeyG' || e.code === 'Escape') && !e.repeat) closeMap();
    if (e.code === 'Tab') e.preventDefault();
    return;
  }
  K[e.code] = true;
  const k = e.key.toLowerCase();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code))
    e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyE') interact();
  if (/^Digit[1-4]$/.test(e.code)) selectWeapon(WEAP[+e.code.slice(5) - 1]);
  if (e.code === 'KeyF') cycleWeapon(1);
  if (e.code === 'KeyG') openMap();
  if (e.code === 'Tab' && S.running && !S.over) openWheel('weapon');
  if (e.code === 'KeyC' && S.running) {
    S.camMode = S.camMode ? 0 : 1;
    setSetting('chaseCam', S.camMode === 1);
    toast(S.camMode ? '🎥 Caméra poursuite (en voiture)' : '🎥 Caméra du dessus');
  }
  if (e.code === 'KeyH' && player.car && S.running) honkPlayer();
  if (e.code === 'KeyR' && player.car && S.running && !S.over) openWheel('radio');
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
  if (e.code === 'KeyR') releaseWheel('radio');
});
addEventListener('blur', () => {
  closeWheel();
  for (const k in K) K[k] = false;
  mouse.down = false;
});
cv.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});
cv.addEventListener('mousedown', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (S.mapOpen) return mapClick(e.button);
  if (e.button === 0 && !clickWheel()) mouse.down = true;
});
addEventListener('mouseup', () => {
  mouse.down = false;
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (S.running && !S.mapOpen) cycleWeapon(e.deltaY > 0 ? 1 : -1);
  },
  { passive: false },
);
if ('ontouchstart' in window && !matchMedia('(pointer:fine)').matches) {
  const t = document.createElement('div');
  t.id = 'touch';
  t.textContent = 'Ce jeu se joue au clavier + souris 🖥️';
  document.body.appendChild(t);
}
