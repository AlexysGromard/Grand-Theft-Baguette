// Autoradio : « Radio Musette » (valse d'accordéon générée en direct), « Paname Info » (flash info,
// pubs, trafic, qui commente aussi tes exploits) et « Allô Paname » (libre antenne). Les voix sont des
// fichiers pré-générés (voir radioScript.js), passés dans un filtre de poste radio.
import { AC, MG } from './audio.js';
import { playLines } from './voice.js';
import { PANAME_ROTATION, callSegment, musetteLine, panameSegment, wantedFlash } from './radioScript.js';
import { S, player } from '../core/state.js';
import { settings, setSetting } from '../core/settings.js';
import { pick } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import { ZN } from '../world/layout.js';

const STATIONS = [
  { id: 'off', name: 'Radio éteinte', label: 'Éteinte', icon: '📴', desc: 'Le silence, enfin.' },
  {
    id: 'musette',
    name: 'Radio Musette 🪗',
    label: 'Radio Musette',
    icon: '🪗',
    desc: 'Valses et guinguettes',
  },
  {
    id: 'info',
    name: 'Paname Info 🎙️',
    label: 'Paname Info',
    icon: '🎙️',
    desc: 'Actu, trafic, avis de recherche',
  },
  {
    id: 'allo',
    name: 'Allô Paname 📞',
    label: 'Allô Paname',
    icon: '📞',
    desc: 'Libre antenne : les auditeurs râlent',
  },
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

function voice(type, freq, t, dur, vol, cutoff, detune = 0, out = RG) {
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
  g.connect(out);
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
    if (++bar >= song.length) {
      newSong();
      if (Math.random() < 0.6) interlude(t + EIGHTH * 2);
    }
  }
}
// Entre deux valses, l'animateur glisse un mot ; la musique reprend après lui.
let talkingUntil = 0;
function interlude(at) {
  talkingUntil = Infinity;
  const token = talkToken;
  playLines(musetteLine(), routeLine, 0, (t) => Math.max(0, at - t)).then((h) => {
    if (token !== talkToken) return h?.stop();
    current = h;
    talkingUntil = h ? h.end + 0.4 : 0;
    nextTime = Math.max(at, talkingUntil);
  });
}
function tickMusic() {
  if (AC.currentTime < talkingUntil) return;
  // reprise après une pause : on ne rattrape pas le retard d'un coup
  if (nextTime < AC.currentTime) nextTime = AC.currentTime + 0.05;
  while (nextTime < AC.currentTime + 0.25 && talkingUntil !== Infinity) {
    scheduleStep(nextTime);
    nextTime += EIGHTH;
  }
}

/* ---------- graphe audio ---------- */
// RG : volume de la station. DUCK : baisse la radio pendant les consignes du GPS.
// TALK : filtre de poste radio et compresseur pour les voix. PHONE : son de téléphone (auditeurs).
let DUCK = null,
  TALK = null,
  PHONE = null,
  BED = null,
  GPSG = null;
function filter(type, freq, gain = 0, Q = 0.7) {
  const f = AC.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.gain.value = gain;
  f.Q.value = Q;
  return f;
}
function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[0];
}
function ensureGraph() {
  if (RG) return;
  RG = AC.createGain();
  RG.gain.value = 0;
  DUCK = AC.createGain();
  chain(RG, DUCK, MG);
  const comp = AC.createDynamicsCompressor();
  comp.threshold.value = -24;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.25;
  const makeup = AC.createGain();
  makeup.gain.value = 1.6;
  TALK = chain(
    filter('highpass', 120),
    filter('peaking', 2800, 4, 1),
    filter('lowpass', 7000),
    comp,
    makeup,
    RG,
  );
  const clip = AC.createWaveShaper();
  clip.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(3 * (i / 128 - 1)) / Math.tanh(3));
  PHONE = chain(filter('highpass', 380), filter('lowpass', 3200), clip, TALK);
  BED = AC.createGain();
  BED.gain.value = 0;
  BED.connect(RG);
  GPSG = AC.createGain();
  GPSG.gain.value = 1.3;
  GPSG.connect(MG);
}
const routeLine = (line) => (line.fx === 'phone' ? PHONE : TALK);

/* ---------- Paname Info : fond musical sous la voix ---------- */
// Boucle la mineur / fa / do / sol, basse sur les temps et accord tenu à chaque mesure.
const BED_BEAT = 60 / 104,
  BED_CHORDS = [
    [45, [57, 60, 64]],
    [41, [57, 60, 65]],
    [48, [55, 60, 64]],
    [43, [55, 59, 62]],
  ],
  BED_IDLE = 0.8,
  BED_UNDER = 0.28;
let bedNext = 0,
  bedBeat = 0;
function tickBed() {
  if (bedNext < AC.currentTime) bedNext = AC.currentTime + 0.05;
  while (bedNext < AC.currentTime + 0.25) {
    const [bass, tones] = BED_CHORDS[Math.floor(bedBeat / 4) % 4];
    voice('triangle', midi(bass), bedNext, BED_BEAT * 0.7, 0.16, 700, 0, BED);
    if (bedBeat % 4 === 0)
      for (const n of tones) voice('sine', midi(n), bedNext, BED_BEAT * 3.8, 0.035, 2000, 0, BED);
    if (bedBeat % 2 === 1) voice('square', midi(96), bedNext, 0.03, 0.006, 9000, 0, BED);
    bedBeat++;
    bedNext += BED_BEAT;
  }
}
function setBed(level, at) {
  BED.gain.setTargetAtTime(level, Math.max(at, AC.currentTime), 0.15);
}

/* ---------- stations parlées ---------- */
const ZONES = [...new Set(ZN.flat())];
let talkToken = 0,
  current = null, // répliques en cours, pour pouvoir les couper
  busy = false,
  nextTalkAt = 0,
  rotation = 0,
  flashNext = true,
  call = Math.floor(Math.random() * 100);

function nextSegment(id) {
  if (id === 'allo') return { intro: sfxRing, lines: callSegment(call++) };
  if (S.wanted > 0 && flashNext) {
    flashNext = false;
    const car = player.car ? player.car.m.name : null;
    return { intro: sfxJingle, lines: wantedFlash(car, S.zone || pick(ZONES), S.wanted) };
  }
  flashNext = true;
  const kind = PANAME_ROTATION[rotation++ % PANAME_ROTATION.length];
  const lines = panameSegment(kind, { hour: new Date().getHours(), zone: pick(ZONES) });
  return { intro: kind === 'titres' ? sfxJingle : null, lines };
}

function talk(id) {
  busy = true;
  const token = ++talkToken,
    seg = nextSegment(id);
  // le jingle ou la sonnerie ne part qu'une fois les fichiers prêts, la voix enchaîne derrière
  const intro = seg.intro && ((t) => (token === talkToken ? seg.intro(t) : 0));
  playLines(seg.lines, routeLine, 0.35, intro).then((h) => {
    if (token !== talkToken) return h?.stop();
    busy = false;
    if (!h) {
      // fichiers introuvables : on réessaie plus tard sans boucler à chaque image
      nextTalkAt = AC.currentTime + 3;
      return;
    }
    current = h;
    if (id === 'info') {
      setBed(BED_UNDER, h.start - 0.2);
      setBed(BED_IDLE, h.end + 0.2);
    }
    nextTalkAt = h.end + (id === 'info' ? 2.5 : 1.5);
  });
}

function sfxJingle(t) {
  [72, 76, 79, 84].forEach((n, i) => voice('triangle', midi(n), t + i * 0.11, 0.25, 0.12, 3000));
  return 0.75;
}
// sonnerie de téléphone : deux trains de 440 + 480 Hz, entendus à travers le filtre téléphone
function sfxRing(t) {
  for (const k of [0, 1])
    for (const f of [440, 480]) {
      const o = AC.createOscillator(),
        g = AC.createGain();
      o.frequency.value = f;
      const t0 = t + k * 0.9;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02);
      g.gain.setValueAtTime(0.08, t0 + 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
      chain(o, g, PHONE);
      o.start(t0);
      o.stop(t0 + 0.65);
    }
  return 2;
}

/* ---------- voix du GPS ---------- */
let gpsToken = 0,
  gpsCurrent = null;
/** Consigne GPS (réplique de radioScript.js) : la radio baisse le temps de la phrase. */
function gpsSay(line) {
  if (!AC || S.muted || !settings.gpsVoice) return;
  ensureGraph();
  const token = ++gpsToken;
  playLines([line], () => GPSG).then((h) => {
    if (!h) return;
    if (token !== gpsToken) return h.stop();
    gpsCurrent?.stop();
    gpsCurrent = h;
    const now = AC.currentTime;
    DUCK.gain.cancelScheduledValues(now);
    DUCK.gain.setTargetAtTime(0.3, now, 0.05);
    DUCK.gain.setTargetAtTime(1, h.end, 0.2);
  });
}

/* ---------- pilotage ---------- */
function startStation() {
  const id = station().id;
  if (id === 'musette') {
    newSong();
    nextTime = AC.currentTime + 0.1;
  } else {
    busy = false;
    nextTalkAt = 0;
    if (id === 'info') {
      bedNext = AC.currentTime + 0.1;
      BED.gain.cancelScheduledValues(AC.currentTime);
      setBed(BED_IDLE, AC.currentTime);
    }
  }
  RG.gain.cancelScheduledValues(AC.currentTime);
  RG.gain.setTargetAtTime(settings.radioVolume, AC.currentTime, 0.05);
}
function stopAll() {
  if (!RG) return;
  const now = AC.currentTime;
  RG.gain.cancelScheduledValues(now);
  RG.gain.setTargetAtTime(0, now, 0.03);
  BED.gain.cancelScheduledValues(now);
  BED.gain.setTargetAtTime(0, now, 0.03);
  talkToken++;
  current?.stop();
  current = null;
  busy = false;
  talkingUntil = 0;
}

/** Appelée à chaque frame, même en pause (pour couper la radio). */
function updRadio() {
  if (!AC) return;
  ensureGraph();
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
  else if (id !== 'off') {
    if (id === 'info') tickBed();
    if (!busy && AC.currentTime >= nextTalkAt) talk(id);
  }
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
