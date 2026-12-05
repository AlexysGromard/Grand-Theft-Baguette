// Son du moteur de la voiture du joueur, synthétisé (aucun fichier audio).
// Plusieurs couches suivent le régime simulé par la physique (c.rpm, c.load, c.gear, voir carPhysics.js) :
// une dent de scie pour la combustion, une sous-octave pour le grave, une harmonique pour le mordant,
// un souffle filtré pour l'admission et l'échappement. Une modulation d'amplitude au rythme des explosions
// donne le « teuf-teuf ». Le tout passe dans une légère saturation puis un filtre qui s'ouvre avec la charge.

/** Timbres par catégorie : fréquences d'explosion au ralenti et au rupteur (Hz), dosage des couches. */
const PROFILES = {
  small: {
    idle: 30,
    max: 135,
    sub: 0.4,
    harm: 0.12,
    am: 0.5,
    amRate: 0.5,
    drive: 1.3,
    lo: 420,
    hi: 1100,
    noise: 0.2,
    gain: 0.9,
  },
  scooter: {
    idle: 45,
    max: 210,
    sub: 0.15,
    harm: 0.25,
    am: 0.25,
    amRate: 1,
    drive: 1.6,
    lo: 650,
    hi: 1700,
    noise: 0.22,
    gain: 0.7,
  },
  city: {
    idle: 26,
    max: 150,
    sub: 0.55,
    harm: 0.15,
    am: 0.22,
    amRate: 0.5,
    drive: 1.4,
    lo: 320,
    hi: 950,
    noise: 0.15,
    gain: 1,
  },
  sport: {
    idle: 28,
    max: 180,
    sub: 0.65,
    harm: 0.2,
    am: 0.18,
    amRate: 0.5,
    drive: 1.8,
    lo: 380,
    hi: 1250,
    noise: 0.18,
    gain: 1,
    pops: true,
  },
  super: {
    idle: 32,
    max: 230,
    sub: 0.6,
    harm: 0.28,
    am: 0.14,
    amRate: 0.5,
    drive: 2,
    lo: 480,
    hi: 1600,
    noise: 0.16,
    gain: 1.05,
    pops: true,
  },
  moto: {
    idle: 38,
    max: 260,
    sub: 0.35,
    harm: 0.3,
    am: 0.2,
    amRate: 0.8,
    drive: 2,
    lo: 600,
    hi: 2200,
    noise: 0.18,
    gain: 0.95,
    pops: true,
  },
  // moteur électrique : sifflement aigu, pas d'explosions
  electric: {
    idle: 60,
    max: 520,
    sub: 0.05,
    harm: 0.08,
    am: 0.02,
    amRate: 0.1,
    drive: 1,
    lo: 900,
    hi: 3200,
    noise: 0.04,
    gain: 0.55,
  },
  truck: {
    idle: 15,
    max: 78,
    sub: 0.85,
    harm: 0.1,
    am: 0.45,
    amRate: 0.4,
    drive: 1.7,
    lo: 170,
    hi: 500,
    noise: 0.35,
    gain: 1.1,
  },
  // bicylindre à plat de la 2 CV : un teuf-teuf très marqué
  twin: {
    idle: 18,
    max: 80,
    sub: 0.5,
    harm: 0.1,
    am: 0.85,
    amRate: 0.5,
    drive: 1.2,
    lo: 300,
    hi: 800,
    noise: 0.2,
    gain: 0.85,
  },
  // six en ligne (BMW) : rond et aigu
  six: {
    idle: 30,
    max: 200,
    sub: 0.5,
    harm: 0.35,
    am: 0.08,
    amRate: 0.5,
    drive: 1.9,
    lo: 520,
    hi: 1700,
    noise: 0.12,
    gain: 1,
    pops: true,
  },
  // V8 : grave, gros glouglou au ralenti
  v8: {
    idle: 22,
    max: 150,
    sub: 0.9,
    harm: 0.18,
    am: 0.35,
    amRate: 0.25,
    drive: 2.2,
    lo: 300,
    hi: 1100,
    noise: 0.2,
    gain: 1.15,
    pops: true,
  },
  // flat 6 (Porsche) : rauque et métallique
  flat6: {
    idle: 34,
    max: 240,
    sub: 0.45,
    harm: 0.4,
    am: 0.12,
    amRate: 0.5,
    drive: 2.1,
    lo: 600,
    hi: 2000,
    noise: 0.15,
    gain: 1.05,
    pops: true,
  },
  // V12 : hurlement aigu
  v12: {
    idle: 40,
    max: 300,
    sub: 0.5,
    harm: 0.45,
    am: 0.05,
    amRate: 0.5,
    drive: 2.3,
    lo: 800,
    hi: 2600,
    noise: 0.12,
    gain: 1.1,
    pops: true,
  },
  // W16 : très grave, gros souffle des quatre turbos
  w16: {
    idle: 24,
    max: 170,
    sub: 1,
    harm: 0.25,
    am: 0.06,
    amRate: 0.5,
    drive: 2.4,
    lo: 400,
    hi: 1400,
    noise: 0.35,
    gain: 1.2,
  },
  bus: {
    idle: 14,
    max: 60,
    sub: 0.9,
    harm: 0.06,
    am: 0.3,
    amRate: 0.4,
    drive: 1.5,
    lo: 140,
    hi: 380,
    noise: 0.45,
    gain: 1.15,
  },
  // deux-temps de la mobylette : nasillard
  moby: {
    idle: 50,
    max: 260,
    sub: 0.05,
    harm: 0.35,
    am: 0.5,
    amRate: 1,
    drive: 1.8,
    lo: 900,
    hi: 2500,
    noise: 0.15,
    gain: 0.6,
  },
  // gros bicylindre ancien : pétarades lentes
  thumper: {
    idle: 20,
    max: 110,
    sub: 0.7,
    harm: 0.2,
    am: 0.7,
    amRate: 0.5,
    drive: 1.9,
    lo: 350,
    hi: 1000,
    noise: 0.2,
    gain: 1,
  },
  // vélo : juste le cliquetis de la roue libre
  bike: {
    idle: 3,
    max: 14,
    sub: 0,
    harm: 0,
    am: 0.9,
    amRate: 1,
    drive: 1,
    lo: 3000,
    hi: 4000,
    noise: 0.02,
    gain: 0.08,
  },
  diesel: {
    idle: 20,
    max: 105,
    sub: 0.75,
    harm: 0.12,
    am: 0.4,
    amRate: 0.5,
    drive: 1.6,
    lo: 240,
    hi: 700,
    noise: 0.3,
    gain: 1.05,
  },
};

// deux modèles du même timbre ne sonnent pas pareil : léger décalage de hauteur tiré du nom
const TONES = new Map();
function toneOf(m) {
  if (!TONES.has(m)) {
    let h = 0;
    for (const ch of m.name) h = (h * 31 + ch.charCodeAt(0)) % 997;
    TONES.set(m, 0.9 + (h % 21) / 100);
  }
  return TONES.get(m);
}

/** Fréquence d'explosion pour un régime 0..1. */
const engineFreq = (p, rpm) => p.idle + (p.max - p.idle) * rpm;

function softClip(drive) {
  const n = 1024,
    curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/**
 * Crée la chaîne audio du moteur et du crissement des pneus.
 * @param AC contexte audio ; out : nœud de sortie ; noise : buffer de bruit blanc ; pop : petit bruit de pétarade.
 */
function createEngine(AC, out, noise, pop) {
  const osc = (type) => {
    const o = AC.createOscillator();
    o.type = type;
    o.start();
    return o;
  };
  const gain = (v) => {
    const g = AC.createGain();
    g.gain.value = v;
    return g;
  };
  // deux dents de scie légèrement désaccordées : un son plus rond qu'un oscillateur seul
  const main = osc('sawtooth'),
    main2 = osc('sawtooth'),
    sub = osc('sine'),
    harm = osc('triangle');
  const subG = gain(0),
    harmG = gain(0),
    mix = gain(1);
  const main2G = gain(0.6);
  main.connect(mix);
  main2.connect(main2G).connect(mix);
  sub.connect(subG).connect(mix);
  harm.connect(harmG).connect(mix);

  const shaper = AC.createWaveShaper();
  // deux passe-bas en série : coupe franche des aigus qui fatiguent l'oreille
  const filter = AC.createBiquadFilter(),
    filter2 = AC.createBiquadFilter();
  filter.type = filter2.type = 'lowpass';
  filter.Q.value = 0.7;
  filter2.Q.value = 0.5;
  // modulation d'amplitude : un oscillateur lent ajouté au gain de base
  const amp = gain(1),
    lfo = osc('sine'),
    lfoG = gain(0);
  lfo.connect(lfoG).connect(amp.gain);
  const master = gain(0);
  mix.connect(shaper).connect(filter).connect(filter2).connect(amp).connect(master).connect(out);

  const loop = () => {
    const s = AC.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.start();
    return s;
  };
  const breath = AC.createBiquadFilter();
  breath.type = 'bandpass';
  breath.Q.value = 1.4;
  const breathG = gain(0);
  loop().connect(breath).connect(breathG).connect(amp);

  // grondement sur les pavés : bruit grave, haché au rythme des pavés qui défilent
  const rumbleF = AC.createBiquadFilter();
  rumbleF.type = 'lowpass';
  rumbleF.frequency.value = 160;
  const rumbleAm = gain(0.5),
    rumbleLfo = osc('square'),
    rumbleLfoG = gain(0.5),
    rumbleG = gain(0);
  rumbleLfo.connect(rumbleLfoG).connect(rumbleAm.gain);
  loop().connect(rumbleF).connect(rumbleAm).connect(rumbleG).connect(out);

  const skidF = AC.createBiquadFilter();
  skidF.type = 'bandpass';
  skidF.Q.value = 3;
  const skidG = gain(0);
  loop().connect(skidF).connect(skidG).connect(out);
  // crissement de pneus : deux sifflements désaccordés qui vibrent (la gomme qui accroche et décroche),
  // filtrés autour de 1 kHz ; au freinage appuyé, l'ABS le hache une douzaine de fois par seconde
  const squeal = osc('sawtooth'),
    squeal2 = osc('triangle'),
    squealF = AC.createBiquadFilter(),
    squealG = gain(0),
    chop = gain(1),
    wob = osc('sine'),
    wobG = gain(40),
    abs = osc('square'),
    absG = gain(0);
  squealF.type = 'bandpass';
  squealF.Q.value = 5;
  wob.frequency.value = 9;
  abs.frequency.value = 12;
  wob.connect(wobG);
  wobG.connect(squeal.frequency);
  wobG.connect(squeal2.frequency);
  abs.connect(absG).connect(chop.gain);
  squeal.connect(squealF);
  squeal2.connect(squealF);
  squealF.connect(squealG).connect(chop).connect(out);

  let profile = null,
    lastLoad = 0,
    popCool = 0;

  return {
    /**
     * À chaque image : c = voiture (ou null pour couper). vol : volume (distance), pitch : facteur Doppler,
     * tyres : crissement et grondement des pneus (voiture du joueur seulement).
     */
    update(c, dt, { vol = 1, pitch = 1, tyres = true } = {}) {
      const t = AC.currentTime;
      if (!c) {
        master.gain.setTargetAtTime(0, t, 0.08);
        skidG.gain.setTargetAtTime(0, t, 0.05);
        squealG.gain.setTargetAtTime(0, t, 0.05);
        rumbleG.gain.setTargetAtTime(0, t, 0.05);
        return;
      }
      const p = PROFILES[c.m.sound] || PROFILES.city;
      if (p !== profile) {
        profile = p;
        shaper.curve = softClip(p.drive);
        subG.gain.setTargetAtTime(p.sub, t, 0.05);
        harmG.gain.setTargetAtTime(p.harm, t, 0.05);
      }
      const rpm = c.rpm || 0,
        load = c.load || 0;
      const f = engineFreq(p, rpm) * pitch * toneOf(c.m);
      main.frequency.setTargetAtTime(f, t, 0.03);
      main2.frequency.setTargetAtTime(f * 1.007, t, 0.03);
      sub.frequency.setTargetAtTime(f / 2, t, 0.03);
      harm.frequency.setTargetAtTime(f * 2, t, 0.03);
      lfo.frequency.setTargetAtTime(f * p.amRate, t, 0.03);
      lfoG.gain.setTargetAtTime(p.am * (1 - 0.5 * rpm), t, 0.05);
      amp.gain.setTargetAtTime(1 - p.am * 0.5, t, 0.05);
      const cut = p.lo + (p.hi - p.lo) * (0.35 * rpm + 0.65 * load);
      filter.frequency.setTargetAtTime(cut, t, 0.04);
      filter2.frequency.setTargetAtTime(cut * 1.6, t, 0.04);
      breath.frequency.setTargetAtTime(Math.min(f * 4, 900), t, 0.04);
      breathG.gain.setTargetAtTime(p.noise * (0.2 + 0.5 * load) * (0.5 + 0.5 * rpm) * 0.4, t, 0.05);
      master.gain.setTargetAtTime((0.034 + 0.016 * load + 0.008 * rpm) * p.gain * vol, t, 0.06);

      // moteur malade : ratés (coupures brèves) d'autant plus fréquents que la voiture est abîmée
      const hp = c.hp ?? 100;
      if (tyres && hp < 40 && Math.random() < ((40 - hp) / 40) * 0.06 * dt) {
        amp.gain.cancelScheduledValues(t);
        amp.gain.setValueAtTime(0.15, t);
        amp.gain.setTargetAtTime(1 - p.am * 0.5, t + 0.06, 0.03);
        if (Math.random() < 0.4) pop();
      }
      // pétarades quand on lève le pied à haut régime (voitures sportives)
      popCool -= dt;
      if (tyres && p.pops && lastLoad > 0.6 && load < 0.3 && rpm > 0.6 && popCool <= 0) {
        popCool = 40;
        pop();
      }
      lastLoad = load;

      const speed = Math.abs(c.fwd || 0);
      // pavés : grondement qui s'accélère avec la vitesse
      rumbleLfo.frequency.setTargetAtTime(4 + speed * 6, t, 0.05);
      rumbleG.gain.setTargetAtTime(tyres && c.cobbles ? Math.min(0.09, speed * 0.014) : 0, t, 0.06);
      if (!tyres) {
        skidG.gain.setTargetAtTime(0, t, 0.05);
        squealG.gain.setTargetAtTime(0, t, 0.05);
        return;
      }
      // crissement continu, proportionnel à la glisse ; pilage (freinage fort lancé) et burn aussi
      const slide = Math.min(1, Math.max(0, (Math.abs(c.lat || 0) - 1.1) / 2.5));
      const hb = c.brake && c.hb && speed > 2.5 ? 0.6 : 0;
      const pile =
        c.brake && !c.hb && (c.thr || 0) < -0.5 && speed > 2.2 ? Math.min(0.8, (speed - 2.2) / 3) : 0;
      const sk = c.burn ? 1 : Math.max(slide, hb, pile);
      skidF.frequency.setTargetAtTime(1300 + speed * 90, t, 0.05);
      skidG.gain.setTargetAtTime(0.045 * sk, t, 0.04);
      const sf = c.burn ? 820 : 950 + speed * 25 + slide * 150;
      squeal.frequency.setTargetAtTime(sf, t, 0.05);
      squeal2.frequency.setTargetAtTime(sf * 1.31, t, 0.05);
      squealF.frequency.setTargetAtTime(sf * 1.1, t, 0.05);
      squealG.gain.setTargetAtTime(0.05 * sk * sk, t, 0.04);
      absG.gain.setTargetAtTime(pile > slide ? 0.45 : 0, t, 0.05);
    },
  };
}

export { PROFILES, createEngine, engineFreq };
