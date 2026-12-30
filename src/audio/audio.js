// Sons synthétisés avec la Web Audio API (aucun fichier audio).
import { on } from '../core/events.js';
import { S, cam, player } from '../core/state.js';
import { settings } from '../core/settings.js';
import { hyp } from '../core/utils.js';
import { createEngine } from './engineSound.js';
import { updEngine } from '../entities/carPhysics.js';
import { venueAt } from '../world/interiors.js';

/* ================= AUDIO ================= */
let spare = null, // contexte créé d'avance
  AC = null,
  MG = null,
  sirenO,
  sirenG,
  engine,
  voices = [],
  NBUF,
  revG, // part de réverbération (forte sous les voûtes de Notre-Dame)
  conv,
  convOn = false,
  murmurG;
/**
 * Réverbération : réponse impulsionnelle synthétique, bruit qui décroît en ~6 s (une nef de 130 m). Préparée au
 * premier passage sous les voûtes, pendant le fondu au noir : elle prend un quart de seconde.
 */
function vaultEcho() {
  const len = AC.sampleRate * 6,
    ir = AC.createBuffer(2, len, AC.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return ir;
}
const makeContext = () => new (window.AudioContext || window.webkitAudioContext)();
/** Pendant le chargement : le premier contexte réveille le service audio du navigateur, un quart de seconde. */
function prepareAudio() {
  try {
    spare = makeContext();
  } catch {
    // pas de son : initAudio s'en accommode
  }
}
function initAudio() {
  try {
    AC = spare || makeContext();
    spare = null;
    AC.resume();
    MG = AC.createGain();
    MG.gain.value = S.muted ? 0 : settings.volume;
    MG.connect(AC.destination);
    conv = AC.createConvolver();
    revG = AC.createGain();
    revG.gain.value = 0;
    conv.connect(revG);
    revG.connect(AC.destination);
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
    // rumeur des visiteurs, seulement dans la cathédrale
    const mur = AC.createBufferSource(),
      bp = AC.createBiquadFilter();
    mur.buffer = NBUF;
    mur.loop = true;
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 0.8;
    murmurG = AC.createGain();
    murmurG.gain.value = 0;
    mur.connect(bp);
    bp.connect(murmurG);
    murmurG.connect(MG);
    mur.start();
    engine = createEngine(AC, MG, NBUF, () => {
      sfxNoise(0.07, 0.16, 700);
      sfxBeep(70, 0.06, 'square', 0.06, 40);
    });
    // quelques voix pour les moteurs des voitures proches, chacune spatialisée gauche-droite
    voices = Array.from({ length: VOICES }, () => {
      const pan = AC.createStereoPanner();
      pan.connect(MG);
      return { pan, eng: createEngine(AC, pan, NBUF, () => {}), car: null };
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
/** Tir d'un agent, plus ou moins loin (v : volume). */
const sfxGun = (v) => {
  sfxNoise(0.05, 0.42 * v, 4500, 'highpass');
  sfxNoise(0.14, 0.3 * v, 1000);
  sfxBeep(170, 0.09, 'sine', 0.24 * v, 45);
  setTimeout(() => sfxNoise(0.4, 0.06 * v, 650), 70);
};
const sfxShotgun = () => {
  sfxNoise(0.35, 0.55, 1600);
  sfxBeep(90, 0.15, 'square', 0.2, 40);
};
// sons d'armes : couches ['n', délai ms, durée, volume, fréquence, filtre] (bruit)
// ou ['b', délai ms, fréquence, durée, onde, volume, fréquence finale] (ton)
const WSND = {
  fists: [['n', 0, 0.06, 0.06, 2500]],
  baguette: [['n', 0, 0.08, 0.08, 2500]],
  opinel: [
    ['n', 0, 0.09, 0.1, 5000, 'highpass'],
    ['b', 0, 2200, 0.07, 'sine', 0.04, 1200],
  ],
  // détonation en trois couches : claquement aigu, corps du coup, grave qui pousse ; puis l'écho des façades
  pistol: [
    ['n', 0, 0.05, 0.45, 4500, 'highpass'],
    ['n', 0, 0.14, 0.32, 1000],
    ['b', 0, 170, 0.09, 'sine', 0.26, 45],
    ['n', 70, 0.45, 0.07, 650],
  ],
  shotgun: [
    ['n', 0, 0.06, 0.5, 3500, 'highpass'],
    ['n', 0, 0.38, 0.55, 750],
    ['b', 0, 85, 0.2, 'sine', 0.32, 35],
    ['n', 110, 0.8, 0.12, 500],
    ['b', 330, 2200, 0.03, 'square', 0.05], // pompe : clac-clac
    ['b', 410, 1600, 0.03, 'square', 0.05],
  ],
  frf2: [
    ['n', 0, 0.07, 0.6, 5200, 'highpass'],
    ['n', 0, 0.22, 0.45, 1300],
    ['b', 0, 120, 0.14, 'sine', 0.3, 40],
    ['n', 90, 0.9, 0.16, 700], // écho entre les immeubles
    ['b', 650, 1900, 0.03, 'square', 0.05], // culasse
  ],
  famas: [
    ['n', 0, 0.04, 0.36, 5000, 'highpass'],
    ['n', 0, 0.09, 0.24, 1300],
    ['b', 0, 190, 0.06, 'sine', 0.17, 60],
    ['n', 45, 0.25, 0.05, 700],
  ],
  aa52: [
    ['n', 0, 0.05, 0.4, 3800, 'highpass'],
    ['n', 0, 0.13, 0.36, 900],
    ['b', 0, 110, 0.09, 'sine', 0.24, 40],
    ['n', 50, 0.3, 0.07, 600],
  ],
  petanque: [['n', 0, 0.2, 0.07, 1200, 'bandpass']],
  grenade: [
    ['b', 0, 3200, 0.02, 'square', 0.05], // goupille
    ['n', 60, 0.22, 0.1, 1500, 'bandpass'],
  ],
  lrac: [
    ['b', 0, 70, 0.3, 'sine', 0.35, 30],
    ['n', 0, 0.6, 0.4, 1100, 'bandpass'],
    ['b', 0, 300, 0.7, 'sawtooth', 0.04, 1400], // la roquette qui file
  ],
  artifice: [
    ['n', 0, 0.12, 0.25, 900], // allumage
    ['b', 60, 500, 1, 'sine', 0.05, 2400], // sifflement de la fusée qui monte
  ],
  mortier: [
    ['b', 0, 130, 0.16, 'sine', 0.35, 50], // ploc du départ
    ['n', 0, 0.15, 0.3, 600],
    ['b', 120, 700, 1.1, 'sine', 0.05, 2600], // sifflement
  ],
};
function sfxWeapon(w) {
  for (const s of WSND[w] || WSND.pistol) {
    const play = () =>
      s[0] === 'n' ? sfxNoise(s[2], s[3], s[4], s[5]) : sfxBeep(s[2], s[3], s[4], s[5], s[6]);
    if (s[1]) setTimeout(play, s[1]);
    else play();
  }
}
/** Boule contre boule : le « clac » métallique. */
const sfxClack = (v = 1) => {
  sfxBeep(2600, 0.06, 'triangle', 0.12 * v, 1900);
  sfxNoise(0.04, 0.15 * v, 4500, 'highpass');
};
const sfxThud = () => sfxNoise(0.1, 0.14, 300);
/** Bouquet final : une série de pétards. */
const sfxFirework = () => {
  for (let i = 0; i < 7; i++)
    setTimeout(
      () => sfxNoise(0.08, 0.18, 3000 + Math.random() * 3000, 'highpass'),
      300 + i * 70 + Math.random() * 60,
    );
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

// grand orgue : quelques accords tenus, jeux de fond (scie douce et triangle à l'octave), attaque lente
const ORGAN = [
  [
    [55, 82.4, 110, 138.6, 164.8],
    [49, 73.4, 98, 123.5, 146.8],
    [61.7, 92.5, 123.5, 155.6, 185],
  ],
  [
    [43.7, 65.4, 87.3, 110, 130.8],
    [49, 73.4, 98, 116.5, 146.8],
    [55, 82.4, 110, 130.8, 164.8],
  ],
  [
    [65.4, 98, 130.8, 164.8, 196],
    [58.3, 87.3, 116.5, 146.8, 174.6],
    [49, 73.4, 98, 123.5, 146.8],
    [65.4, 98, 130.8, 164.8, 196],
  ],
];
function sfxOrgan(k = 0) {
  if (!AC) return;
  const piece = ORGAN[Math.abs(k) % ORGAN.length],
    t0 = AC.currentTime,
    step = 2.6,
    lp = AC.createBiquadFilter(),
    out = AC.createGain();
  lp.type = 'lowpass';
  lp.frequency.value = 1300;
  out.gain.value = 0.05;
  lp.connect(out);
  out.connect(MG);
  piece.forEach((chord, i) => {
    const t = t0 + i * step,
      last = i === piece.length - 1,
      d = last ? step * 1.8 : step;
    for (const f of chord)
      for (const [type, mul, v] of [
        ['sawtooth', 1, 0.5],
        ['triangle', 2, 0.6],
      ]) {
        const o = AC.createOscillator(),
          g = AC.createGain();
        o.type = type;
        o.frequency.value = f * mul;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(v, t + 0.25);
        g.gain.setValueAtTime(v, t + d - 0.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + (last ? 1.2 : 0.05));
        o.connect(g);
        g.connect(lp);
        o.start(t);
        o.stop(t + d + 1.3);
      }
  });
  setTimeout(() => out.disconnect(), (piece.length * step + 6) * 1000);
}
// cloche : partiels inharmoniques d'un bourdon (hum, fondamentale, tierce mineure, quinte, nominal)
const BELL = [
  [0.5, 0.5, 7],
  [1, 0.6, 5],
  [1.2, 0.35, 4],
  [1.5, 0.25, 3],
  [2, 0.3, 3],
  [2.74, 0.12, 1.5],
];
function sfxBell(n = 1) {
  if (!AC) return;
  for (let i = 0; i < Math.min(12, n); i++) {
    const t = AC.currentTime + i * 2.4;
    for (const [mul, v, d] of BELL) {
      const o = AC.createOscillator(),
        g = AC.createGain();
      o.type = 'sine';
      o.frequency.value = 185 * mul;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * 0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g);
      g.connect(MG);
      o.start(t);
      o.stop(t + d + 0.05);
    }
  }
}

// manger : des coups de mâchoire croustillants pendant `d` secondes
function sfxEat(d = 1) {
  const n = Math.max(2, Math.round(Math.min(d, 6) / 0.28));
  for (let i = 0; i < n; i++)
    setTimeout(() => {
      sfxNoise(0.07, 0.2, 1500 + Math.random() * 900, 'bandpass');
      sfxNoise(0.05, 0.1, 500);
    }, i * 280);
}
// boire : des gorgées, puis un petit soupir
function sfxDrink(d = 1.4) {
  const n = Math.max(2, Math.round(Math.min(d, 4) / 0.34));
  for (let i = 0; i < n; i++)
    setTimeout(() => sfxBeep(170 + Math.random() * 40, 0.12, 'sine', 0.14, 420), i * 300);
  setTimeout(() => sfxNoise(0.3, 0.05, 1200, 'bandpass'), n * 300);
}

// la java de Ginette : quelques mesures d'accordéon musette
function sfxJava() {
  [392, 523, 659, 523, 698, 659, 587, 523, 494, 587, 784, 659, 523].forEach((f, i) =>
    setTimeout(() => {
      sfxBeep(f, 0.32, 'sawtooth', 0.035);
      sfxBeep(f * 1.006, 0.32, 'square', 0.02);
      if (i % 3 === 0) sfxBeep(f / 4, 0.3, 'triangle', 0.08);
    }, i * 370),
  );
}

// sons demandés par la simulation (voir core/sfx.js)
const SOUNDS = {
  alert: sfxAlert,
  beep: sfxBeep,
  bell: sfxBell,
  boom: sfxBoom,
  clack: sfxClack,
  coin: sfxCoin,
  crash: sfxCrash,
  drink: sfxDrink,
  eat: sfxEat,
  firework: sfxFirework,
  flash: sfxFlash,
  gun: sfxGun,
  hit: sfxHit,
  honk: sfxHonk,
  java: sfxJava,
  noise: sfxNoise,
  organ: sfxOrgan,
  scrape: sfxScrape,
  shotgun: sfxShotgun,
  thud: sfxThud,
  thump: sfxThump,
  weapon: sfxWeapon,
};
on('sfx', (name, args, at) => {
  if (!Object.hasOwn(SOUNDS, name)) return;
  if (at?.pl && at.pl !== player) return;
  if (at?.range && hyp(at.x - cam.x, at.y - cam.y) >= at.range) return;
  SOUNDS[name](...args);
});

const VOICES = 3, // moteurs d'autres voitures entendus en même temps
  HEAR = 650, // distance d'écoute des autres moteurs
  SOUND_SPEED = 80; // vitesse du son en unités par image (343 m/s)

/** Position et vitesse de l'auditeur (le joueur, ou sa voiture). */
function listener() {
  const c = player.car;
  return { x: cam.x, y: cam.y, vx: c ? c.vx : 0, vy: c ? c.vy : 0, a: c ? c.a : player.a };
}
/** Effet Doppler : plus aigu quand la source approche, plus grave quand elle s'éloigne. */
function doppler(src, L) {
  const dx = src.x - L.x,
    dy = src.y - L.y,
    d = Math.max(1, Math.hypot(dx, dy));
  const closing = ((src.vx - L.vx) * dx + (src.vy - L.vy) * dy) / d; // > 0 : s'éloigne
  return Math.min(1.25, Math.max(0.8, SOUND_SPEED / (SOUND_SPEED + closing)));
}
/** Gauche-droite selon la direction de la source par rapport au regard de l'auditeur. */
function panOf(src, L) {
  const ang = Math.atan2(src.y - L.y, src.x - L.x) - L.a;
  return Math.max(-0.8, Math.min(0.8, Math.sin(ang)));
}

function updVoices(L, dt) {
  const near = S.cars
    .filter((c) => !c.player && !c.wreck && !c.parked && Math.hypot(c.vx || 0, c.vy || 0) > 0.3)
    .map((c) => ({ c, d: hyp(c.x - L.x, c.y - L.y) }))
    .filter((o) => o.d < HEAR)
    .sort((a, b) => a.d - b.d)
    .slice(0, VOICES);
  const t = AC.currentTime;
  voices.forEach((v, i) => {
    const o = near[i];
    if (!o) return v.eng.update(null, dt);
    const c = o.c,
      speed = Math.hypot(c.vx, c.vy);
    // régime estimé pour les voitures qui n'ont pas de commandes (trafic) : charge selon qu'elles accélèrent
    const e = c.__eng || (c.__eng = { m: c.m, fwd: 0 });
    e.thr = c.cop && c.siren ? 1 : speed > e.fwd + 0.01 ? 0.7 : 0.15;
    e.fwd = speed;
    updEngine(e, dt);
    const vol = Math.pow(1 - o.d / HEAR, 2) * 0.6;
    v.eng.update(e, dt, { vol, pitch: doppler(c, L), tyres: false });
    v.pan.pan.setTargetAtTime(panOf(c, L), t, 0.05);
  });
}

function updAudio(dt = 1) {
  if (!AC) return;
  const t = AC.currentTime;
  const L = listener();
  let sd = 1e9,
    siren = null;
  if (S.wanted > 0)
    for (const c of S.cars)
      if (c.cop && c.siren && !c.wreck) {
        const d = hyp(c.x - L.x, c.y - L.y);
        if (d < sd) {
          sd = d;
          siren = c;
        }
      }
  sirenG.gain.setTargetAtTime(sd < 1000 ? 0.06 * (1 - sd / 1000) : 0, t, 0.1);
  // deux tons du pin-pon, décalés par l'effet Doppler de la voiture la plus proche
  const dop = siren ? doppler(siren, L) : 1;
  sirenO.frequency.setTargetAtTime((Math.floor(S.time / 34) % 2 ? 435 : 580) * dop, t, 0.02);
  updVoices(L, dt);
  const inside = venueAt(cam.x, cam.y)?.id;
  // la nef résonne bien plus que les salles du Louvre
  revG.gain.setTargetAtTime(inside ? (inside === 'louvre' ? 0.22 : 0.55) : 0, t, 0.4);
  // la convolution coûte cher : branchée seulement dedans (et le temps que la réverbération s'éteigne)
  if (inside && !convOn) {
    conv.buffer ||= vaultEcho();
    MG.connect(conv);
  }
  if (inside) convOn = t;
  else if (convOn && t - convOn > 8) {
    MG.disconnect(conv);
    convOn = false;
  }
  murmurG.gain.setTargetAtTime(inside ? 0.018 : 0, t, 0.6);
  engine.update(player.car && !S.over && !player.car.wreck ? player.car : null, dt);
}

/** Applique le volume général et la coupure du son (touche M). */
/** Pause : tout le son s'arrête (moteur, sirène, radio), et reprend là où il en était. */
function pauseAudio(on) {
  if (!AC) return;
  if (on) AC.suspend();
  else AC.resume();
}
function applyVolume() {
  if (MG) MG.gain.setTargetAtTime(S.muted ? 0 : settings.volume, AC.currentTime, 0.02);
}

export {
  AC,
  MG,
  applyVolume,
  initAudio,
  prepareAudio,
  pauseAudio,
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
  sfxClack,
  sfxDrink,
  sfxEat,
  sfxFirework,
  sfxThud,
  sfxWeapon,
};
