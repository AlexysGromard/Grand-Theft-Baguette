// Appel audio en cours, vu du téléphone : qui, dans quel état (out : ça sonne chez l'autre, in : ça sonne
// chez nous, live : décroché), la sonnerie et l'écran d'appel. Le téléphone (phone.js) l'affiche par-dessus
// toutes ses applis, et suit l'évènement phoneCall.
import { emit, on } from '../core/events.js';
import { label, pad } from '../core/pad.js';
import { toast } from '../game/objectives.js';
import { isOnline, remotes, sendCall } from '../net/client.js';
import { ringTone, setSending, startVoice, stopVoice, voiceLevel, voiceSupported } from '../net/voice.js';

const CALL = { state: null, id: null, name: '', color: '#5a55d6', since: 0, sel: 0, rang: 0, wait: false };

function reset(msg) {
  if (msg) toast(msg);
  stopVoice();
  Object.assign(CALL, { state: null, id: null, name: '', since: 0, sel: 0, wait: false });
  emit('phoneCall');
}
function live() {
  Object.assign(CALL, { state: 'live', since: performance.now(), wait: false });
  setSending(true);
  emit('phoneCall');
}

async function callPlayer(id) {
  const r = remotes.get(id);
  if (CALL.state || !r) return;
  if (!(await voiceSupported())) return toast("📵 Ton navigateur ne sait pas passer d'appels");
  Object.assign(CALL, { state: 'out', id, name: r.name, color: r.color, since: performance.now(), sel: 0 });
  sendCall('ring', id);
  emit('phoneCall');
  // le micro se demande pendant que ça sonne chez l'autre
  const ok = await startVoice();
  // raccroché pendant la demande de micro : on le referme
  if (CALL.id !== id) return CALL.state || stopVoice();
  if (!ok) {
    sendCall('end');
    reset('🎙️ Micro refusé : impossible de téléphoner');
  }
}

/** Décrocher (yes) ou refuser un appel entrant. */
async function answer(yes) {
  if (CALL.state !== 'in' || CALL.wait) return;
  const id = CALL.id;
  if (!yes) {
    sendCall('end');
    return reset();
  }
  CALL.wait = true;
  emit('phoneCall');
  const ok = await startVoice();
  if (CALL.id !== id) return CALL.state || stopVoice();
  if (!ok) {
    sendCall('end');
    return reset('🎙️ Micro refusé : impossible de décrocher');
  }
  sendCall('accept');
  live();
}

function hangUp() {
  if (!CALL.state) return;
  sendCall('end');
  reset();
}

on('call', ({ id, op, from }) => {
  if (op === 'ring') {
    if (CALL.state) return sendCall('end'); // le serveur l'évite déjà : un seul appel à la fois
    const r = remotes.get(id);
    Object.assign(CALL, {
      state: 'in',
      id,
      name: from || r?.name || '?',
      color: r?.color || '#5a55d6',
      since: performance.now(),
      sel: 0,
      rang: 0,
    });
    voiceSupported().then((ok) => {
      if (!ok && CALL.id === id) {
        sendCall('end');
        reset(`📵 ${CALL.name} t'appelle, mais ton navigateur ne sait pas téléphoner`);
      }
    });
    return emit('phoneCall', 'ring');
  }
  if (id !== CALL.id) return;
  if (op === 'accept') return CALL.state === 'out' && live();
  const n = CALL.name;
  const why = {
    end:
      CALL.state === 'live'
        ? `📞 ${n} a raccroché`
        : CALL.state === 'out'
          ? `📞 ${n} ne peut pas répondre`
          : `📞 Appel manqué : ${n}`,
    busy: `📞 ${n} est déjà en ligne`,
    gone: `📞 ${n} n'est plus joignable`,
    missed: `📞 ${n} ne répond pas`,
  }[op];
  reset(why);
});

/** À chaque image : sonnerie, et fin de l'appel si on a perdu la partie en ligne ou l'autre joueur. */
function updCall() {
  if (!CALL.state) return;
  if (!isOnline() || !remotes.has(CALL.id)) return reset(`📞 Appel coupé`);
  const now = performance.now();
  if (CALL.state !== 'live' && now - CALL.rang > (CALL.state === 'in' ? 2200 : 3000)) {
    CALL.rang = now;
    ringTone(CALL.state);
  }
}

const mmss = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Écran d'appel, dessiné dans `box` avec `el` (celui du téléphone). */
function renderCall(box, el) {
  const c = el('div', 'ph-call'),
    face = el('div', 'ph-face' + (CALL.state === 'live' && voiceLevel() > 0.02 ? ' talk' : ''), CALL.name[0]);
  face.style.background = CALL.color;
  const status =
    CALL.state === 'live'
      ? mmss(performance.now() - CALL.since)
      : CALL.state === 'out'
        ? 'Appel...'
        : CALL.wait
          ? 'Connexion...'
          : 'Appel entrant';
  const btns = el('div', 'ph-callbtns');
  const btn = (cls, icon, i) => {
    const b = el('span', 'ph-callbtn ' + cls + (CALL.sel === i && !pad.on ? ' sel' : ''), icon);
    btns.append(b);
  };
  if (CALL.state === 'in' && !CALL.wait) {
    btn('ok', '📞', 0);
    btn('no', '✕', 1);
  } else btn('no', '✕', CALL.sel);
  c.append(face, el('div', 'ph-callname', CALL.name), el('div', 'ph-callstate', status), btns);
  if (pad.on) {
    const up = label('up');
    c.append(
      el(
        'p',
        'ph-fine',
        CALL.state === 'in' && !CALL.wait
          ? `${up} : décrocher · maintenu : refuser`
          : `${up} maintenu : raccrocher`,
      ),
    );
  }
  box.append(c);
}

/** Touche pendant un appel, téléphone sorti : gauche et droite choisissent, Entrée valide, Retour arrière raccroche. */
function callKey(code) {
  if (code === 'ArrowLeft' || code === 'ArrowRight') {
    if (CALL.state === 'in') CALL.sel = code === 'ArrowLeft' ? 0 : 1;
  } else if (code === 'Enter') {
    if (CALL.state === 'in' && !CALL.wait) answer(CALL.sel === 0);
    else hangUp();
  } else if (code === 'Backspace') hangUp();
  else return code === 'ArrowUp' || code === 'ArrowDown'; // rien à choisir, mais la touche ne fuit pas
  emit('phoneCall');
  return true;
}

const inCall = () => !!CALL.state;

export { CALL, callKey, callPlayer, hangUp, inCall, renderCall, updCall };
