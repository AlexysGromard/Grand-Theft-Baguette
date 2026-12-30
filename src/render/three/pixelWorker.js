// Décode les images hors du fil principal : lire leurs pixels figeait la page une seconde à l'ouverture.
import { decode } from './decode.js';

self.onmessage = async ({ data: { id, job } }) => {
  try {
    const data = await decode(job);
    self.postMessage({ id, data }, [data.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
