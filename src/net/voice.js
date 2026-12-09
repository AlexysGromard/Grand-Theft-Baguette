// Voix des appels : micro -> tranches de 20 ms (public/voice-worklet.js) -> Opus (WebCodecs) -> serveur de jeu
// -> Opus -> haut-parleur. Tout passe par la connexion du jeu : aucune adresse IP échangée entre joueurs, aucun
// serveur relais à héberger, et le serveur ne transmet la voix que pendant un appel décroché.
import { onVoice, sendVoice } from './client.js';
import { VOICE_BATCH } from './protocol.js';

const RATE = 48000; // Opus travaille à 48 kHz ; la capture est rééchantillonnée dans la worklet
const FRAME = RATE / 50;
const CODEC = { codec: 'opus', sampleRate: RATE, numberOfChannels: 1 };
const BITRATE = 24000;
const worklet = () => new URL('voice-worklet.js', document.baseURI).href;

let supported = null;
let mic = null; // { stream, ctx, node, enc }
let out = null; // { ctx, node, dec, ts }
let sending = false,
  batch = [],
  encTs = 0,
  level = 0,
  levelAt = 0;

/** Le navigateur sait-il encoder et décoder de l'Opus ? (WebCodecs n'y oblige pas) */
async function voiceSupported() {
  if (supported !== null) return supported;
  supported = false;
  if (!('AudioEncoder' in window) || !('AudioDecoder' in window) || !navigator.mediaDevices?.getUserMedia)
    return false;
  try {
    const e = await AudioEncoder.isConfigSupported({ ...CODEC, bitrate: BITRATE }),
      d = await AudioDecoder.isConfigSupported(CODEC);
    supported = !!(e.supported && d.supported);
  } catch {
    /* reste false */
  }
  return supported;
}

/** Contexte de lecture à 48 kHz, gardé d'un appel à l'autre (il sert aussi à la sonnerie). */
async function output() {
  if (!out) {
    const ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
    out = { ctx, node: null, dec: null, ts: 0, ready: ctx.audioWorklet.addModule(worklet()) };
  }
  await out.ready;
  if (!out.node) {
    out.node = new AudioWorkletNode(out.ctx, 'voice-out', { numberOfInputs: 0, outputChannelCount: [1] });
    out.node.connect(out.ctx.destination);
  }
  if (out.ctx.state === 'suspended') await out.ctx.resume();
  return out;
}

function decoder() {
  if (out.dec && out.dec.state !== 'closed') return out.dec;
  out.dec = new AudioDecoder({
    output: (ad) => {
      const f = new Float32Array(ad.numberOfFrames);
      ad.copyTo(f, { planeIndex: 0, format: 'f32-planar' });
      ad.close();
      let s = 0;
      for (let i = 0; i < f.length; i += 8) s += f[i] * f[i];
      level = Math.max(level, Math.sqrt(s / (f.length / 8)));
      out.node?.port.postMessage(f, [f.buffer]);
    },
    error: () => {}, // un paquet abîmé ferme le décodeur : il est recréé au paquet suivant
  });
  out.dec.configure(CODEC);
  return out.dec;
}

onVoice((frames) => {
  if (!out?.node) return;
  const dec = decoder();
  for (const data of frames) {
    dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: out.ts, data }));
    out.ts += 20000;
  }
});

/** Ouvre le micro (le navigateur demande la permission la première fois). Renvoie false si refusé. */
async function startVoice() {
  if (mic) return true;
  try {
    await output();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    // capture au rythme du micro (Firefox refuse de mélanger les fréquences dans un même contexte)
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(worklet());
    const node = new AudioWorkletNode(ctx, 'voice-in', {
      numberOfOutputs: 0,
      processorOptions: { frame: FRAME, rate: RATE },
    });
    const enc = new AudioEncoder({
      output: (chunk) => {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        batch.push(b);
        if (batch.length >= VOICE_BATCH) {
          sendVoice(batch);
          batch = [];
        }
      },
      error: () => stopVoice(),
    });
    enc.configure({ ...CODEC, bitrate: BITRATE });
    node.port.onmessage = (e) => {
      if (!sending || enc.state !== 'configured') return;
      const ad = new AudioData({
        format: 'f32',
        sampleRate: RATE,
        numberOfFrames: e.data.length,
        numberOfChannels: 1,
        timestamp: encTs,
        data: e.data,
      });
      encTs += 20000;
      enc.encode(ad);
      ad.close();
    };
    ctx.createMediaStreamSource(stream).connect(node);
    if (mic) {
      // deux demandes en même temps : la seconde rend la main
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      return true;
    }
    mic = { stream, ctx, node, enc };
    return true;
  } catch {
    return false;
  }
}

/** La voix part seulement une fois l'appel décroché des deux côtés. */
function setSending(on) {
  sending = on;
  batch = [];
}

function stopVoice() {
  sending = false;
  batch = [];
  if (mic) {
    mic.stream.getTracks().forEach((t) => t.stop());
    if (mic.enc.state !== 'closed') mic.enc.close();
    mic.ctx.close();
    mic = null;
  }
  if (out) {
    if (out.dec && out.dec.state !== 'closed') out.dec.close();
    out.dec = null;
    out.node?.port.postMessage('clear');
  }
}

/** Volume de la voix reçue, de 0 à ~0,3 : pour montrer que l'autre parle. */
function voiceLevel() {
  const now = performance.now();
  level *= Math.pow(0.5, (now - levelAt) / 150);
  levelAt = now;
  return level;
}

/** Sonnerie : « in » pour un appel reçu, « out » pour la tonalité d'attente de l'appelant, « msg » pour un message. */
async function ringTone(kind) {
  try {
    const { ctx } = await output(),
      t = ctx.currentTime,
      g = ctx.createGain();
    g.connect(ctx.destination);
    const notes = { in: [880, 660, 880, 660], out: [440], msg: [1320, 1760] }[kind];
    const len = { in: 0.12, out: 1, msg: 0.07 }[kind];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(),
        start = t + i * (len + 0.04);
      o.frequency.value = f;
      o.connect(g);
      o.start(start);
      o.stop(start + len);
    });
    g.gain.setValueAtTime(0.06, t);
    g.gain.setValueAtTime(0, t + notes.length * (len + 0.04));
  } catch {
    /* pas de son : tant pis pour la sonnerie */
  }
}

export { ringTone, setSending, startVoice, stopVoice, voiceLevel, voiceSupported };
