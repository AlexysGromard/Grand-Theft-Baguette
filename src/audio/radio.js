// Autoradio : « Radio Musette » (valse d'accordéon générée en direct) et « Paname Info »
// (flash info lu par la synthèse vocale du navigateur, qui commente aussi tes exploits).
import { AC, MG } from './audio.js';
import { S, player } from '../core/state.js';
import { settings, setSetting } from '../core/settings.js';
import { pick } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import { JOKES, NEWS } from '../ui/shop.js';
import { ZN } from '../world/layout.js';

const hasSpeech = typeof window.speechSynthesis !== 'undefined';
const STATIONS = [
  { id: 'off', name: 'Radio éteinte', label: 'Éteinte', icon: '📴', desc: 'Le silence, enfin.' },
  {
    id: 'musette',
    name: 'Radio Musette 🪗',
    label: 'Radio Musette',
    icon: '🪗',
    desc: 'Valses et guinguettes',
  },
  ...(hasSpeech
    ? [
        {
          id: 'info',
          name: 'Paname Info 🎙️',
          label: 'Paname Info',
          icon: '🎙️',
          desc: 'Actu, trafic, avis de recherche',
        },
      ]
    : []),
];

let RG = null; // gain de la radio, branché sur le gain maître
let active = false;
let shownFor = null; // voiture pour laquelle on a déjà annoncé la station

const station = () => STATIONS.find((s) => s.id === settings.station) || STATIONS[1];
function stationName() {
  return active && station().id !== 'off' ? station().name : '';
}

function setStation(id) {
  if (id === station().id) return;
  setSetting('station', id);
  stopAll();
  if (active) startStation();
  toast('📻 ' + station().name);
}
function cycleStation() {
  const i = STATIONS.indexOf(station());
  setStation(STATIONS[(i + 1) % STATIONS.length].id);
}
const currentStation = () => station().id;

/* ---------- Radio Musette : séquenceur ---------- */
const BPM = 176,
  EIGHTH = 60 / BPM / 2; // une mesure à 3 temps = 6 croches
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = {
  C: { tones: [60, 64, 67], bass: [36, 43] },
  C7: { tones: [60, 64, 67, 70], bass: [36, 43] },
  F: { tones: [60, 65, 69], bass: [41, 36] },
  G7: { tones: [59, 62, 65, 67], bass: [43, 38] },
};
const PHRASE_A = ['C', 'C', 'G7', 'G7', 'G7', 'G7', 'C', 'C'];
const PHRASE_B = ['C', 'C7', 'F', 'F', 'C', 'G7', 'C', 'C'];
const SCALE = [0, 2, 4, 5, 7, 9, 11]; // do majeur
const RHYTHMS = [
  [2, 2, 2],
  [2, 1, 1, 2],
  [1, 1, 1, 1, 2],
  [3, 1, 2],
  [2, 1, 1, 1, 1],
  [4, 2],
];

const scaleNotes = [];
for (let n = 64; n <= 86; n++) if (SCALE.includes(n % 12)) scaleNotes.push(n);

// Une phrase = 8 mesures de [{step, note, len}] ; la mélodie suit les accords.
function composePhrase(chords) {
  let prev = 72;
  return chords.map((name) => {
    const tones = CHORDS[name].tones;
    const r = pick(RHYTHMS);
    let step = 0;
    return r.map((len, i) => {
      let note;
      if (i === 0) {
        // temps fort : note de l'accord la plus proche de la précédente
        const cands = [];
        for (const t of tones) for (const o of [12, 24]) if (t + o >= 64 && t + o <= 86) cands.push(t + o);
        cands.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev));
        note = cands[Math.random() < 0.7 ? 0 : 1] ?? cands[0];
      } else {
        // conjoint : on monte ou on descend d'une ou deux notes de la gamme
        const k = scaleNotes.indexOf(prev);
        const j = Math.max(0, Math.min(scaleNotes.length - 1, k + pick([-2, -1, -1, 1, 1, 2])));
        note = Math.random() < 0.12 ? null : scaleNotes[j]; // quelques silences
      }
      const ev = { step, note, len };
      step += len;
      if (note) prev = note;
      return ev;
    });
  });
}

let song = [],
  bar = 0,
  stepInBar = 0,
  nextTime = 0;
function newSong() {
  const a = composePhrase(PHRASE_A),
    b = composePhrase(PHRASE_B);
  song = [
    ...a.map((m, i) => ({ chord: PHRASE_A[i], mel: m })),
    ...a.map((m, i) => ({ chord: PHRASE_A[i], mel: m })),
  ];
  song.push(...b.map((m, i) => ({ chord: PHRASE_B[i], mel: m })));
  bar = 0;
  stepInBar = 0;
}

function voice(type, freq, t, dur, vol, cutoff, detune = 0) {
  const o = AC.createOscillator(),
    f = AC.createBiquadFilter(),
    g = AC.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detune;
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.setValueAtTime(vol, t + Math.max(0.02, dur - 0.06));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f);
  f.connect(g);
  g.connect(RG);
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}
function accordion(note, t, dur) {
  const lfo = AC.createOscillator(),
    depth = AC.createGain();
  lfo.frequency.value = 5.5;
  depth.gain.value = 6; // vibrato en cents
  lfo.connect(depth);
  for (const d of [-7, 7]) depth.connect(voice('sawtooth', midi(note), t, dur, 0.05, 2400, d).detune);
  lfo.start(t);
  lfo.stop(t + dur + 0.02);
}

function scheduleStep(t) {
  const m = song[bar],
    ch = CHORDS[m.chord];
  // pompe de valse : basse sur le 1er temps, accord sur le 2e et le 3e
  if (stepInBar === 0) voice('triangle', midi(ch.bass[bar % 2]), t, EIGHTH * 1.8, 0.22, 900);
  if (stepInBar === 2 || stepInBar === 4)
    for (const n of ch.tones) voice('square', midi(n), t, EIGHTH * 0.9, 0.018, 1600);
  for (const ev of m.mel) if (ev.step === stepInBar && ev.note) accordion(ev.note, t, ev.len * EIGHTH * 0.95);
  if (++stepInBar === 6) {
    stepInBar = 0;
    if (++bar >= song.length) newSong();
  }
}
function tickMusic() {
  // reprise après une pause : on ne rattrape pas le retard d'un coup
  if (nextTime < AC.currentTime) nextTime = AC.currentTime + 0.05;
  while (nextTime < AC.currentTime + 0.25) {
    scheduleStep(nextTime);
    nextTime += EIGHTH;
  }
}

/* ---------- Paname Info : synthèse vocale ---------- */
let speechToken = 0,
  speaking = false,
  nextSpeechAt = 0,
  segment = 0;
const frVoice = () => speechSynthesis.getVoices().find((v) => /^fr(-|_|$)/i.test(v.lang));

function bulletin() {
  const c = player.car;
  if (S.wanted > 0 && c && segment % 2 === 1)
    return `Flash spécial. La police recherche activement un individu au volant d'une ${c.m.name}, aperçu dans le secteur ${S.zone || 'de Paname'}. Niveau d'alerte : ${S.wanted} gyrophare${S.wanted > 1 ? 's' : ''}. Prudence.`;
  const now = new Date();
  const items = [
    () => `Paname Info, il est ${now.getHours()} heures ${now.getMinutes()}. ${pick(NEWS)}`,
    () =>
      `Info trafic : ça bouchonne sévère du côté de ${pick(ZN.flat())}. Et attention, les radars sont de sortie.`,
    () => 'Météo : grand soleil sur Paname. Grève des nuages reconduite jusqu’à nouvel ordre.',
    () => 'Publicité. Baguette Express : votre tradition livrée en moins de dix minutes. Ou presque.',
    () => `La blague du jour. ${pick(JOKES)}`,
    () => pick(NEWS),
  ];
  return items[segment % items.length]();
}

function speak() {
  const token = ++speechToken;
  speaking = true;
  sfxJingle();
  const u = new SpeechSynthesisUtterance(bulletin());
  segment++;
  u.lang = 'fr-FR';
  const v = frVoice();
  if (v) u.voice = v;
  u.rate = 1.08;
  u.volume = S.muted ? 0 : Math.min(1, settings.volume * settings.radioVolume * 2);
  u.onend = u.onerror = () => {
    if (token !== speechToken) return;
    speaking = false;
    nextSpeechAt = performance.now() + 2500;
  };
  setTimeout(() => token === speechToken && speechSynthesis.speak(u), 700);
}
function sfxJingle() {
  if (!AC) return;
  const t = AC.currentTime;
  [72, 76, 79, 84].forEach((n, i) => voice('triangle', midi(n), t + i * 0.11, 0.25, 0.12, 3000));
}

/* ---------- voix du GPS ---------- */
/** Consigne GPS : coupe le flash info en cours (il reprendra au bulletin suivant). */
function gpsSay(text) {
  if (!hasSpeech || S.muted || !settings.gpsVoice) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  const v = frVoice();
  if (v) u.voice = v;
  u.rate = 1.05;
  u.volume = Math.min(1, settings.volume * 2);
  speechSynthesis.speak(u);
}

/* ---------- pilotage ---------- */
function startStation() {
  const id = station().id;
  if (id === 'musette') {
    newSong();
    nextTime = AC.currentTime + 0.1;
  } else if (id === 'info') {
    speaking = false;
    nextSpeechAt = 0;
  }
  RG.gain.cancelScheduledValues(AC.currentTime);
  RG.gain.setTargetAtTime(settings.radioVolume, AC.currentTime, 0.05);
}
function stopAll() {
  if (RG) {
    RG.gain.cancelScheduledValues(AC.currentTime);
    RG.gain.setTargetAtTime(0, AC.currentTime, 0.03);
  }
  if (hasSpeech) {
    speechToken++;
    speaking = false;
    speechSynthesis.cancel();
  }
}

/** Appelée à chaque frame, même en pause (pour couper la radio). */
function updRadio() {
  if (!AC) return;
  if (!RG) {
    RG = AC.createGain();
    RG.gain.value = 0;
    RG.connect(MG);
  }
  const want = S.running && !!player.car && !S.over && !S.paused && !S.shop;
  if (want !== active) {
    active = want;
    if (active) {
      startStation();
      if (shownFor !== player.car) {
        shownFor = player.car;
        toast(`📻 ${station().name} · R pour changer`);
      }
    } else stopAll();
  }
  if (!active) return;
  const id = station().id;
  if (id === 'musette') tickMusic();
  else if (id === 'info' && !speaking && performance.now() >= nextSpeechAt) speak();
}

function applyRadioVolume() {
  if (RG && active) RG.gain.setTargetAtTime(settings.radioVolume, AC.currentTime, 0.05);
}

export {
  STATIONS,
  applyRadioVolume,
  currentStation,
  cycleStation,
  gpsSay,
  setStation,
  stationName,
  updRadio,
};
