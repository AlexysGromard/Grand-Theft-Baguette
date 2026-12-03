// Sons synthétisés avec la Web Audio API (aucun fichier audio).
import { S, cam, player } from '../core/state.js';
import { settings } from '../core/settings.js';
import { hyp } from '../core/utils.js';
import { createEngine } from './engineSound.js';

/* ================= AUDIO ================= */
let AC = null,
  MG = null,
  sirenO,
  sirenG,
  engine,
  NBUF;
function initAudio() {
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    MG = AC.createGain();
    MG.gain.value = S.muted ? 0 : settings.volume;
    MG.connect(AC.destination);
    NBUF = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = NBUF.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sirenO = AC.createOscillator();
    sirenO.type = 'square';
    sirenG = AC.createGain();
    sirenG.gain.value = 0;
    const f = AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    sirenO.connect(f);
    f.connect(sirenG);
    sirenG.connect(MG);
    sirenO.start();
    engine = createEngine(AC, MG, NBUF, () => {
      sfxNoise(0.07, 0.16, 700);
      sfxBeep(70, 0.06, 'square', 0.06, 40);
    });
  } catch {
    AC = null;
  }
}
function sfxBeep(f, d, type, v, f2) {
  if (!AC) return;
  const t = AC.currentTime,
    o = AC.createOscillator(),
    g = AC.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(v || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g);
  g.connect(MG);
  o.start(t);
  o.stop(t + d + 0.02);
}
function sfxNoise(d, v, freq, type) {
  if (!AC) return;
  const t = AC.currentTime,
    s = AC.createBufferSource();
  s.buffer = NBUF;
  const f = AC.createBiquadFilter();
  f.type = type || 'lowpass';
  f.frequency.value = freq || 2000;
  const g = AC.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  s.connect(f);
  f.connect(g);
  g.connect(MG);
  s.start(t);
  s.stop(t + d + 0.02);
}
const sfxGun = (v) => {
  sfxNoise(0.14, 0.4 * v, 3200, 'highpass');
  sfxBeep(140, 0.08, 'square', 0.18 * v, 50);
};
const sfxShotgun = () => {
  sfxNoise(0.35, 0.55, 1600);
  sfxBeep(90, 0.15, 'square', 0.2, 40);
};
const sfxHit = () => sfxNoise(0.08, 0.22, 700);
const sfxThump = (v = 1) => sfxNoise(0.12, Math.min(0.35, 0.12 + v * 0.1), 400);
/** Raclement de tôle contre un mur (appelé par à-coups pendant le frottement). */
const sfxScrape = (v) => {
  sfxNoise(0.09, Math.min(0.09, 0.025 + v * 0.008), 2600 + Math.random() * 900, 'bandpass');
  sfxNoise(0.07, Math.min(0.06, 0.02 + v * 0.005), 700, 'bandpass');
};
const sfxCrash = (i) => sfxNoise(0.25, Math.min(0.5, 0.1 + i * 0.05), 900);
const sfxCoin = () => {
  sfxBeep(988, 0.07, 'square', 0.08);
  setTimeout(() => sfxBeep(1319, 0.12, 'square', 0.08), 70);
};
const sfxFlash = () => {
  sfxBeep(2400, 0.06, 'sine', 0.2);
  sfxNoise(0.12, 0.25, 5000, 'highpass');
};
const sfxBoom = (v) => {
  sfxNoise(1.1, 0.75 * v, 450);
  sfxBeep(60, 0.6, 'sine', 0.3 * v, 30);
};
const sfxAlert = () => {
  sfxBeep(660, 0.1, 'square', 0.08);
  setTimeout(() => sfxBeep(880, 0.14, 'square', 0.08), 110);
};
function sfxHonk(v) {
  v = v || 1;
  sfxBeep(370, 0.17, 'square', 0.09 * v);
  sfxBeep(466, 0.17, 'square', 0.07 * v);
  setTimeout(() => {
    sfxBeep(370, 0.2, 'square', 0.09 * v);
    sfxBeep(466, 0.2, 'square', 0.07 * v);
  }, 220);
}

function updAudio(dt = 1) {
  if (!AC) return;
  const t = AC.currentTime;
  let sd = 1e9;
  if (S.wanted > 0)
    for (const c of S.cars)
      if (c.cop && c.siren && !c.wreck) {
        const d = hyp(c.x - cam.x, c.y - cam.y);
        if (d < sd) sd = d;
      }
  sirenG.gain.setTargetAtTime(sd < 1000 ? 0.06 * (1 - sd / 1000) : 0, t, 0.1);
  sirenO.frequency.setValueAtTime(Math.floor(S.time / 34) % 2 ? 435 : 580, t);
  engine.update(player.car && !S.over && !player.car.wreck ? player.car : null, dt);
}

/** Applique le volume général et la coupure du son (touche M). */
function applyVolume() {
  if (MG) MG.gain.setTargetAtTime(S.muted ? 0 : settings.volume, AC.currentTime, 0.02);
}

export {
  AC,
  MG,
  applyVolume,
  initAudio,
  sfxAlert,
  sfxBeep,
  sfxBoom,
  sfxCoin,
  sfxCrash,
  sfxScrape,
  sfxFlash,
  sfxGun,
  sfxHit,
  sfxHonk,
  sfxNoise,
  sfxShotgun,
  sfxThump,
  updAudio,
};
