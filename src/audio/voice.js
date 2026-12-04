// Lecture des répliques pré-générées (public/voice, voir tools/radio-voices.mjs) dans le graphe Web Audio.
import { AC } from './audio.js';
import { clipId } from './radioScript.js';

// On garde le mp3 compressé (quelques Ko) et on décode à chaque lecture : décodées en 48 kHz,
// toutes les répliques pèseraient plusieurs centaines de Mo.
const files = new Map();
function fetchClip(id) {
  if (!files.has(id))
    files.set(
      id,
      fetch(`voice/${id}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    );
  return files.get(id);
}
async function decode(line) {
  const bytes = await fetchClip(clipId(line));
  if (!bytes) return null;
  try {
    return await AC.decodeAudioData(bytes.slice(0)); // decodeAudioData détache le tampon
  } catch {
    return null;
  }
}

/**
 * Joue des répliques à la suite. route(line) donne le noeud de sortie de chaque réplique.
 * before(t), appelée une fois les fichiers prêts, peut jouer une intro et renvoyer sa durée.
 * Une réplique sans fichier est sautée. Renvoie { start, end, stop } (temps AudioContext), ou null
 * si rien n'est jouable.
 */
async function playLines(lines, route, gap = 0.3, before = null) {
  if (!AC) return null;
  const bufs = await Promise.all(lines.map(decode));
  if (!bufs.some(Boolean)) return null;
  let t = AC.currentTime + 0.05;
  if (before) t += before(t);
  const start = t,
    sources = [];
  bufs.forEach((b, i) => {
    if (!b) return;
    const s = AC.createBufferSource();
    s.buffer = b;
    s.connect(route(lines[i]));
    s.start(t);
    sources.push(s);
    t += b.duration + gap;
  });
  return {
    start,
    end: t - gap,
    stop() {
      for (const s of sources)
        try {
          s.stop();
        } catch {
          /* source déjà terminée */
        }
    },
  };
}

export { playLines };
