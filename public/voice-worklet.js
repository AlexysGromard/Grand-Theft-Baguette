// Appels audio (src/net/voice.js) : découpe du micro en tranches de 20 ms, et lecture de la voix reçue avec
// un petit tampon contre les à-coups du réseau. Fichier servi tel quel (public/), chargé par audioWorklet.

class VoiceIn extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.size = o.processorOptions.frame;
    this.buf = new Float32Array(this.size);
    this.n = 0;
    // rééchantillonnage linéaire vers la fréquence d'Opus : step échantillons du micro par échantillon envoyé
    this.step = sampleRate / o.processorOptions.rate;
    this.t = 0;
    this.prev = 0;
  }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      while (this.t <= 1) {
        this.buf[this.n++] = this.prev + (x - this.prev) * this.t;
        this.t += this.step;
        if (this.n === this.size) {
          // le tampon part sans copie : il est vide (longueur 0) une fois transféré
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(this.size);
          this.n = 0;
        }
      }
      this.t -= 1;
      this.prev = x;
    }
    return true;
  }
}

// 80 ms d'avance avant de jouer, au plus 400 ms de retard : au-delà, le plus vieux saute
const START = 0.08,
  MAX = 0.4;

class VoiceOut extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = [];
    this.off = 0;
    this.len = 0;
    this.playing = false;
    this.port.onmessage = (e) => {
      if (e.data === 'clear') {
        this.q = [];
        this.len = this.off = 0;
        this.playing = false;
        return;
      }
      this.q.push(e.data);
      this.len += e.data.length;
      while (this.len - this.off > MAX * sampleRate && this.q.length > 1) {
        this.len -= this.q.shift().length;
        this.off = 0;
      }
    };
  }
  process(_, outputs) {
    const out = outputs[0][0];
    if (!this.playing && this.len - this.off >= START * sampleRate) this.playing = true;
    if (!this.playing) return true;
    for (let i = 0; i < out.length; i++) {
      const head = this.q[0];
      if (!head) {
        // plus rien : on se remet à attendre un peu d'avance
        this.playing = false;
        this.len = this.off = 0;
        break;
      }
      out[i] = head[this.off++];
      if (this.off === head.length) {
        this.q.shift();
        this.len -= head.length;
        this.off = 0;
      }
    }
    return true;
  }
}

registerProcessor('voice-in', VoiceIn);
registerProcessor('voice-out', VoiceOut);
