// Écran titre (continuer / nouvelle partie), menu pause avec réglages, bandeau d'erreur.
import { AC, applyVolume, initAudio, pauseAudio } from '../audio/audio.js';
import { applyRadioVolume } from '../audio/radio.js';
import { moveKeys, onSettingsChange, setSetting, settings } from '../core/settings.js';
import { fillButtons, pad } from '../core/pad.js';
import { S, cam, player, releaseInput } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import { disableSave, freshOnline, resetGame } from '../game/save.js';
import { sanitizeName } from '../game/saveFormat.js';
import { cancelJoin, joinOnline, retryPasskey } from '../net/client.js';
import { MAX_PLAYERS } from '../net/protocol.js';
import { forgetAccount, savedAccount } from '../net/account.js';
import { on } from '../core/events.js';
import { closeWheel } from './wheel.js';
import { isThirdPerson } from '../game/view.js';
import { requestLock } from './pointer.js';
import { setQuality } from '../render/quality.js';
import { openGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const kbd = (k) => `<kbd>${k}</kbd>`;

/* ---------- contrôles (dépendent de la disposition du clavier) ---------- */
const PAD_ROWS = [
  [
    'À pied',
    '{stick G} bouger · {stick D} caméra · {a} maintenu courir · {x} sauter · {lt} viser · {rt} frapper / tirer (objet en main : manger) · {lb} arme suivante · {left} {right} armes · {rb} arme ou objet (maintenu : sac) · {l3} mode de pétanque · {down} acheter une bière',
  ],
  [
    'Au volant',
    '{rt} accélérer · {lt} freiner / reculer · {stick G} tourner · {rb} frein à main · {l3} klaxon · {r3} maintenu regarder derrière · {left} {right} clignotants · {x} warnings · {down} phares (maintenu : pleins phares) · {rb} + {rt} burn · {a} wheeling (moto)',
  ],
  [
    'Partout',
    '{y} monter / descendre de voiture · {b} entrer dans une boutique · {lb} maintenu : roue des armes, ou de la radio au volant · {select} changer de vue (maintenu : carte et GPS) · {up} téléphone (appel : décrocher, maintenu raccrocher) · {start} pause',
  ],
  [
    'Menus',
    '{a} valider (sur un montant : le changer à la croix) · {b} fermer · {lb} {rb} onglets · {left} {right} changer un réglage · {stick D} défiler',
  ],
];
const divs = (rows) => rows.map(([t, d]) => `<div><b>${t}</b><span>${d}</span></div>`).join('');
function controlsHTML() {
  if (pad.on)
    return divs(
      PAD_ROWS.map(([t, d]) => [
        t,
        d.replace(/\{([^}]+)\}/g, (all, b) =>
          kbd(b.startsWith('stick') ? b.replace('s', 'S') : fillButtons(all)),
        ),
      ]),
    );
  const m = moveKeys();
  const rows = [
    [
      'À pied',
      `${kbd(`${m.up} ${m.left} ${m.down} ${m.right}`)} bouger · ${kbd('Maj')} courir · ${kbd('Espace')} sauter (appui bref : petit saut) · souris caméra · clic droit viser · clic gauche frapper / tirer (objet en main : manger ou boire) · ${kbd('R')} arme ou objet (maintenu : ton sac) · ${kbd('B')} acheter une bière`,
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
  rows.push(['Manette', "Branche-la et appuie sur un bouton : ses commandes s'affichent ici."]);
  return divs(rows);
}
function renderControls() {
  $('ctrl-pause').innerHTML = controlsHTML();
}
onSettingsChange((key) => {
  if (key === 'layout') renderControls();
});
on('padChange', renderControls);

/**
 * Confirmation d'un choix sans retour. À la manette, une boîte de dialogue du navigateur serait hors d'atteinte :
 * le bouton pose la question et demande un second appui.
 */
function sure(btn, question) {
  if (!pad.on) return confirm(question);
  const now = performance.now();
  if (btn.dataset.sure) return now - btn.dataset.sure > 500; // un appui double n'est pas une réponse
  const text = btn.textContent;
  btn.dataset.sure = now;
  btn.textContent = `${question} Appuie encore pour confirmer.`;
  btn.scrollIntoView({ block: 'nearest' });
  setTimeout(() => {
    delete btn.dataset.sure;
    btn.textContent = text;
  }, 6000);
  return false;
}

/* ---------- écran titre ---------- */
function initTitle(save) {
  renderControls();
  if (save) {
    $('play').textContent = 'Continuer la partie ▶';
    $('savetext').textContent = `Partie en cours : ${fmt(save.money)} €`;
    $('saveinfo').classList.remove('hidden');
  }
  $('newgame').onclick = () => {
    if (pad.on && !sure($('newgame'), 'Ta partie sauvegardée sera effacée.')) return;
    resetGame();
    $('play').textContent = "C'est parti, mon kiki ▶";
    $('saveinfo').classList.add('hidden');
  };
  $('play').onclick = () => startGame();
  initOnline();
}

/* ---------- multijoueur ---------- */
const NAME_KEY = 'gtb.name';
// pourquoi le jeu est revenu au menu (session fermée par le serveur, voir net/client.js)
const BYE = {
  replaced: 'Ton compte vient de se connecter ailleurs (autre onglet ou autre ordinateur).',
  deleted: 'Compte supprimé.',
};
function initOnline() {
  let saved = '',
    bye = null;
  try {
    saved = sanitizeName(localStorage.getItem(NAME_KEY));
    bye = sessionStorage.getItem('gtb.bye');
    sessionStorage.removeItem('gtb.bye');
  } catch {
    /* stockage indisponible */
  }
  $('mpname').value = saved;
  let mode = 'key'; // key : ce navigateur (ou nouveau compte), code : code de récupération
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  const sync = () => {
    const acc = savedAccount();
    const who = document.createElement('b');
    who.textContent = acc?.name ?? '';
    $('mpwho').replaceChildren('Tu reviens en tant que ', who);
    show('mpwho', mode === 'key' && !!acc);
    show('mppasskey', mode === 'key' && $('mpretry').classList.contains('hidden'));
    show('mpname', mode === 'key' && !acc);
    show('mpcode', mode === 'code');
    show('mpnew', mode === 'key' && !!acc);
    $('mpcodebtn').textContent = mode === 'code' ? 'Retour' : "J'ai un code de récupération";
    $('mpjoin').textContent = mode === 'code' ? 'Récupérer mon compte ▶' : 'Rejoindre la partie ▶';
  };
  $('mpcap').textContent = `Paname · ${MAX_PLAYERS} joueurs max`;
  sync();
  if (bye && BYE[bye]) $('mpmsg').textContent = BYE[bye];

  const busy = (on) => {
    for (const id of ['mpjoin', 'mppasskey', 'mpcodebtn', 'mpnew']) $(id).disabled = on;
  };
  async function join(name, how) {
    busy(true);
    show('mpcancel', !!how?.passkey);
    $('mpmsg').textContent = how?.passkey ? 'Pose ton doigt ou valide sur ton appareil...' : 'Connexion...';
    let info;
    try {
      info = await joinOnline(name, how);
    } catch (err) {
      $('mpmsg').textContent = err.message;
      show('mpretry', false);
      show('mpcancel', false);
      busy(false);
      sync();
      return;
    }
    freshOnline();
    // la progression arrive avec les instantanés du serveur ; la position, tout de suite
    player.x = info.x;
    player.y = info.y;
    $('restart').classList.add('hidden'); // effacerait la sauvegarde solo
    $('pausetitle').textContent = 'Menu (en ligne, le jeu continue)';
    startGame(
      info.back
        ? `Bon retour, ${info.name} ! Ta progression t'attendait.`
        : `Bienvenue en ligne, ${info.name} ! Tu repars de zéro.`,
    );
    if (!info.secured)
      toast('🔐 Pour retrouver ton compte sur un autre ordinateur : téléphone (↑), appli Compte.');
  }
  on('passkeyRetry', () => {
    show('mpretry', true);
    show('mppasskey', false);
    $('mpmsg').textContent = 'Passkey non validée.';
  });
  $('mpcancel').onclick = cancelJoin;
  $('mpretry').onclick = () => {
    show('mpretry', false);
    $('mpmsg').textContent = 'Pose ton doigt ou valide sur ton appareil...';
    retryPasskey();
  };
  $('mppasskey').onclick = () => join('', { passkey: true });
  $('mpcodebtn').onclick = () => {
    mode = mode === 'code' ? 'key' : 'code';
    $('mpmsg').textContent = '';
    sync();
    if (mode === 'code') $('mpcode').focus();
  };
  $('mpnew').onclick = () => {
    const acc = savedAccount();
    if (
      acc &&
      !sure(
        $('mpnew'),
        `Ce navigateur oubliera le compte ${acc.name}. Tu ne le retrouveras qu'avec une passkey ou un code.`,
      )
    )
      return;
    forgetAccount();
    sync();
    $('mpname').focus();
  };
  $('mpform').onsubmit = async (e) => {
    e.preventDefault();
    if (mode === 'code') {
      const code = $('mpcode').value.trim();
      if (!code) return ($('mpmsg').textContent = 'Saisis ton code de récupération.');
      return join('', { code });
    }
    const acc = savedAccount();
    if (acc) return join(acc.name);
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
    join(name);
  };
}

/**
 * Pour certains navigateurs, un bouton de manette n'est pas un geste du joueur : le son reste bloqué jusqu'à un
 * clic ou une touche.
 */
function wakeAudio() {
  const types = ['keydown', 'pointerdown'],
    stop = () => types.forEach((t) => removeEventListener(t, wake));
  const wake = () => {
    if (!S.paused) pauseAudio(false);
    stop();
  };
  setTimeout(() => {
    if (AC?.state !== 'suspended' || S.paused) return;
    types.forEach((t) => addEventListener(t, wake));
    toast('🔈 Clique ou appuie sur une touche du clavier pour activer le son');
  }, 600);
}
function startGame(welcome) {
  initAudio();
  $('start').classList.add('hidden');
  S.running = true;
  if (isThirdPerson() && !pad.on) requestLock();
  if (pad.on) wakeAudio();
  cam.x = player.x;
  cam.y = player.y;
  toast(
    welcome ||
      ($('play').textContent.startsWith('Continuer')
        ? 'Bon retour à Paname !'
        : "Bienvenue à Paname ! Josiane, la boulangère, t'attend."),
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
  $('set-padsens').value = Math.round(settings.padSens * 100);
  $('set-paddead').value = Math.round(settings.padDead * 100);
  $('set-padinvert').checked = settings.padInvertY;
  $('set-rumble').checked = settings.rumble;
  $('set-aimassist').checked = settings.aimAssist;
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
  if (isThirdPerson() && !pad.on) requestLock();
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
$('set-padsens').oninput = (e) => setSetting('padSens', e.target.value / 100);
$('set-paddead').oninput = (e) => setSetting('padDead', e.target.value / 100);
$('set-padinvert').onchange = (e) => setSetting('padInvertY', e.target.checked);
$('set-rumble').onchange = (e) => setSetting('rumble', e.target.checked);
$('set-aimassist').onchange = (e) => setSetting('aimAssist', e.target.checked);
$('openguide').onclick = () => openGuide(null);
$('restart').onclick = () => {
  if (
    !sure(
      $('restart'),
      'Recommencer depuis le début ? Ta progression (argent, armes, missions) sera effacée.',
    )
  )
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
