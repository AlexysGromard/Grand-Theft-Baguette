// Son du moteur de la voiture du joueur, synthétisé (aucun fichier audio).
// Plusieurs couches suivent le régime simulé par la physique (c.rpm, c.load, c.gear, voir carPhysics.js) :
// une dent de scie pour la combustion, une sous-octave pour le grave, une harmonique pour le mordant,
// un souffle filtré pour l'admission et l'échappement. Une modulation d'amplitude au rythme des explosions
// donne le « teuf-teuf ». Le tout passe dans une légère saturation puis un filtre qui s'ouvre avec la charge.

/** Timbres par catégorie : fréquences d'explosion au ralenti et au rupteur (Hz), dosage des couches. */
const PROFILES = {
  small: {
    idle: 30,
    max: 160,
    sub: 0.35,
    harm: 0.15,
    am: 0.55,
    amRate: 0.5,
    drive: 1.6,
    lo: 500,
    hi: 1900,
    noise: 0.25,
    gain: 0.9,
  },
  scooter: {
    idle: 48,
    max: 270,
    sub: 0.1,
    harm: 0.4,
    am: 0.3,
    amRate: 1,
    drive: 2.6,
    lo: 900,
    hi: 3400,
    noise: 0.3,
    gain: 0.7,
  },
  city: {
    idle: 26,
    max: 175,
    sub: 0.5,
    harm: 0.2,
    am: 0.25,
    amRate: 0.5,
    drive: 1.8,
    lo: 380,
    hi: 1600,
    noise: 0.2,
    gain: 1,
  },
  sport: {
    idle: 28,
    max: 225,
    sub: 0.6,
    harm: 0.32,
    am: 0.2,
    amRate: 0.5,
    drive: 3,
    lo: 450,
    hi: 2300,
    noise: 0.25,
    gain: 1.05,
    pops: true,
  },
  diesel: {
    idle: 20,
    max: 115,
    sub: 0.75,
    harm: 0.15,
    am: 0.45,
    amRate: 0.5,
    drive: 2.2,
    lo: 260,
    hi: 950,
    noise: 0.45,
    gain: 1.1,
  },
};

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
  const main = osc('sawtooth'),
    sub = osc('sine'),
    harm = osc('square');
  const subG = gain(0),
    harmG = gain(0),
    mix = gain(1);
  main.connect(mix);
  sub.connect(subG).connect(mix);
  harm.connect(harmG).connect(mix);

  const shaper = AC.createWaveShaper();
  const filter = AC.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.2;
  // modulation d'amplitude : un oscillateur lent ajouté au gain de base
  const amp = gain(1),
    lfo = osc('sine'),
    lfoG = gain(0);
  lfo.connect(lfoG).connect(amp.gain);
  const master = gain(0);
  mix.connect(shaper).connect(filter).connect(amp).connect(master).connect(out);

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

  const skidF = AC.createBiquadFilter();
  skidF.type = 'bandpass';
  skidF.Q.value = 3;
  const skidG = gain(0);
  loop().connect(skidF).connect(skidG).connect(out);

  let profile = null,
    lastLoad = 0,
    popCool = 0;

  return {
    /** À chaque image : c = voiture du joueur (ou null pour couper). */
    update(c, dt) {
      const t = AC.currentTime;
      if (!c) {
        master.gain.setTargetAtTime(0, t, 0.08);
        skidG.gain.setTargetAtTime(0, t, 0.05);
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
      const f = engineFreq(p, rpm);
      main.frequency.setTargetAtTime(f, t, 0.03);
      sub.frequency.setTargetAtTime(f / 2, t, 0.03);
      harm.frequency.setTargetAtTime(f * 2, t, 0.03);
      lfo.frequency.setTargetAtTime(f * p.amRate, t, 0.03);
      lfoG.gain.setTargetAtTime(p.am * (1 - 0.5 * rpm), t, 0.05);
      amp.gain.setTargetAtTime(1 - p.am * 0.5, t, 0.05);
      filter.frequency.setTargetAtTime(p.lo + (p.hi - p.lo) * (0.35 * rpm + 0.65 * load), t, 0.04);
      breath.frequency.setTargetAtTime(f * 6, t, 0.04);
      breathG.gain.setTargetAtTime(p.noise * (0.15 + 0.85 * load) * (0.4 + 0.6 * rpm) * 0.5, t, 0.05);
      master.gain.setTargetAtTime((0.032 + 0.028 * load + 0.014 * rpm) * p.gain, t, 0.06);

      // pétarades quand on lève le pied à haut régime (voitures sportives)
      popCool -= dt;
      if (p.pops && lastLoad > 0.6 && load < 0.3 && rpm > 0.6 && popCool <= 0) {
        popCool = 40;
        pop();
      }
      lastLoad = load;

      // crissement continu, proportionnel à la glisse
      const speed = Math.abs(c.fwd || 0);
      const slide = Math.min(1, Math.max(0, (Math.abs(c.lat || 0) - 1.1) / 2.5));
      const hb = c.brake && c.hb && speed > 2.5 ? 0.6 : 0;
      const sk = Math.max(slide, hb);
      skidF.frequency.setTargetAtTime(1300 + speed * 90, t, 0.05);
      skidG.gain.setTargetAtTime(0.07 * sk, t, 0.04);
    },
  };
}

export { PROFILES, createEngine, engineFreq };
