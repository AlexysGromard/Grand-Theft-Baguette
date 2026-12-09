// Écran titre (continuer / nouvelle partie), menu pause avec réglages, bandeau d'erreur.
import { applyVolume, initAudio, pauseAudio } from '../audio/audio.js';
import { applyRadioVolume } from '../audio/radio.js';
import { moveKeys, onSettingsChange, setSetting, settings } from '../core/settings.js';
import { S, cam, player, releaseInput } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import { disableSave, freshOnline, resetGame } from '../game/save.js';
import { sanitizeName } from '../game/saveFormat.js';
import { joinOnline } from '../net/client.js';
import { closeWheel } from './wheel.js';
import { isThirdPerson } from '../game/view.js';
import { requestLock } from './pointer.js';
import { setQuality } from '../render/quality.js';
import { openGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const kbd = (k) => `<kbd>${k}</kbd>`;

/* ---------- contrôles (dépendent de la disposition du clavier) ---------- */
function controlsHTML() {
  const m = moveKeys();
  const rows = [
    [
      'À pied',
      `${kbd(`${m.up} ${m.left} ${m.down} ${m.right}`)} bouger · ${kbd('Maj')} courir · souris caméra · clic droit viser · clic gauche frapper / tirer`,
    ],
    [
      'Au volant',
      `${kbd(m.up)} accélérer · ${kbd(m.down)} freiner / reculer · ${kbd(m.left)} ${kbd(m.right)} tourner · ${kbd('Espace')} frein à main · ${kbd('C')} maintenu regarder derrière · ${kbd('H')} ou clic klaxon · ${kbd('R')} radio (maintenu : roue des stations) · ${kbd(m.sigL)} clignotant gauche · ${kbd('E')} droit · ${kbd('T')} warnings · ${kbd('X')} phares · ${kbd(m.beam)} pleins phares · ${kbd('Espace')} + ${kbd(m.up)} burn · ${kbd('Maj')} wheeling (moto)`,
    ],
    [
      'Partout',
      `${kbd('V')} changer de vue · ${kbd('F')} monter / descendre de voiture · ${kbd('E')} entrer dans une boutique · ${kbd('Tab')} maintenu : roue des armes · ${kbd('1')}–${kbd('5')} ou molette armes · ${kbd('G')} carte et GPS · ${kbd('↑')} téléphone (flèches et Entrée) · ${kbd('P')} pause · ${kbd('M')} son`,
    ],
  ];
  return rows.map(([t, d]) => `<div><b>${t}</b><span>${d}</span></div>`).join('');
}
function renderControls() {
  $('ctrl-title').innerHTML = controlsHTML();
  $('ctrl-pause').innerHTML = controlsHTML();
}
onSettingsChange((key) => {
  if (key === 'layout') renderControls();
});

/* ---------- écran titre ---------- */
function initTitle(save) {
  renderControls();
  if (save) {
    $('play').textContent = 'Continuer la partie ▶';
    $('savetext').textContent =
      `Partie en cours : ${fmt(save.money)} € · ${save.objectives}/${save.total} objectifs`;
    $('saveinfo').classList.remove('hidden');
  }
  $('newgame').onclick = () => {
    resetGame();
    $('play').textContent = "C'est parti, mon kiki ▶";
    $('saveinfo').classList.add('hidden');
  };
  $('play').onclick = () => startGame();
  initOnline();
}

/* ---------- multijoueur ---------- */
const NAME_KEY = 'gtb.name';
function initOnline() {
  let saved = '';
  try {
    saved = sanitizeName(localStorage.getItem(NAME_KEY));
  } catch {
    /* stockage indisponible */
  }
  $('mpname').value = saved;
  $('multi').onclick = () => {
    $('multi').classList.add('hidden');
    $('mpform').classList.remove('hidden');
    $('mpname').focus();
  };
  $('mpform').onsubmit = async (e) => {
    e.preventDefault();
    const name = sanitizeName($('mpname').value);
    if (!name) {
      $('mpmsg').textContent = 'Choisis un pseudo.';
      return;
    }
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* tant pis, on le redemandera */
    }
    $('mpjoin').disabled = true;
    $('mpmsg').textContent = 'Connexion...';
    try {
      await joinOnline(name);
    } catch (err) {
      $('mpmsg').textContent = err.message;
      $('mpjoin').disabled = false;
      return;
    }
    freshOnline();
    $('restart').classList.add('hidden'); // effacerait la sauvegarde solo
    $('pausetitle').textContent = 'Menu (en ligne, le jeu continue)';
    startGame(`Bienvenue en ligne, ${name} ! Tu repars de zéro.`);
  };
}

function startGame(welcome) {
  initAudio();
  $('start').classList.add('hidden');
  S.running = true;
  if (isThirdPerson()) requestLock();
  cam.x = player.x;
  cam.y = player.y;
  toast(
    welcome ||
      ($('play').textContent.startsWith('Continuer')
        ? 'Bon retour à Paname !'
        : `Bienvenue à Paname ! Vole une caisse avec F.`),
  );
  S.zone = '';
}

/* ---------- menu pause ---------- */
function syncForm() {
  $('set-volume').value = Math.round(settings.volume * 100);
  $('set-radio').value = Math.round(settings.radioVolume * 100);
  $('set-layout').value = settings.layout;
  $('set-footview').value = settings.footView;
  $('set-carview').value = settings.carView;
  $('set-sens').value = Math.round(settings.mouseSens * 100);
  $('set-invert').checked = settings.invertY;
  $('set-autocam').checked = settings.autoCam;
  $('set-quality').value = settings.quality;
  $('set-steering').value = settings.steering;
  $('set-taxevery').value = settings.taxEvery;
  $('set-fpscap').value = settings.fpsCap;
  $('set-shake').checked = settings.shake;
  $('set-gpsvoice').checked = settings.gpsVoice;
}

function setPaused(v) {
  S.paused = v;
  pauseAudio(v);
  $('pause').classList.toggle('hidden', !v);
  if (v) {
    closeWheel();
    releaseInput();
    syncForm();
  } else document.activeElement?.blur?.();
}

$('resume').onclick = () => {
  setPaused(false);
  if (isThirdPerson()) requestLock();
};
$('set-volume').oninput = (e) => {
  setSetting('volume', e.target.value / 100);
  applyVolume();
};
$('set-radio').oninput = (e) => {
  setSetting('radioVolume', e.target.value / 100);
  applyRadioVolume();
};
$('set-layout').onchange = (e) => setSetting('layout', e.target.value);
$('set-footview').onchange = (e) => setSetting('footView', e.target.value);
$('set-carview').onchange = (e) => setSetting('carView', e.target.value);
$('set-sens').oninput = (e) => setSetting('mouseSens', e.target.value / 100);
$('set-invert').onchange = (e) => setSetting('invertY', e.target.checked);
$('set-autocam').onchange = (e) => setSetting('autoCam', e.target.checked);
$('set-quality').onchange = (e) => setQuality(e.target.value);
$('set-steering').onchange = (e) => setSetting('steering', e.target.value);
$('set-taxevery').onchange = (e) => setSetting('taxEvery', e.target.value);
$('set-fpscap').onchange = (e) => setSetting('fpsCap', e.target.value);
$('set-shake').onchange = (e) => setSetting('shake', e.target.checked);
$('set-gpsvoice').onchange = (e) => setSetting('gpsVoice', e.target.checked);
$('openguide').onclick = () => openGuide(null);
$('restart').onclick = () => {
  if (!confirm('Recommencer depuis le début ? Ta progression (argent, armes, objectifs) sera effacée.'))
    return;
  disableSave(); // pour que la sauvegarde de sortie de page ne réécrive pas la partie
  resetGame();
  location.reload();
};

/* ---------- erreurs ---------- */
let errShown = false;
function showError(err) {
  console.error(err);
  if (errShown) return;
  errShown = true;
  $('errmsg').textContent = err?.message || String(err);
  $('err').classList.remove('hidden');
}
$('errreload').onclick = () => location.reload();
addEventListener('error', (e) => showError(e.error || e.message));
addEventListener('unhandledrejection', (e) => showError(e.reason));

export { initTitle, setPaused, showError };
