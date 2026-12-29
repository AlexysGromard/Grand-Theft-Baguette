// Bruits qui se répètent sans couture, calculés au chargement (nuages, eau, salissures). Module sans DOM.
import * as T from 'three';
import { mulberry } from '../../core/utils.js';

/**
 * Bruit fractal de size x size valeurs entre 0 et 1, raccordable sur ses quatre bords.
 * cells : nombre de cellules de la première octave ; chaque octave suivante est deux fois plus fine et plus faible.
 */
function tileNoise(size, { seed = 1, cells = 4, octaves = 5, gain = 0.5 } = {}) {
  const out = new Float32Array(size * size),
    rnd = mulberry(seed);
  let amp = 1;
  for (let o = 0; o < octaves; o++, amp *= gain) {
    const n = cells << o,
      grid = Float32Array.from({ length: n * n }, () => rnd() * 2 - 1);
    if (n > size) break;
    for (let y = 0; y < size; y++) {
      const v = (y * n) / size,
        j = Math.floor(v),
        ty = v - j,
        sy = ty * ty * (3 - 2 * ty),
        r0 = j * n,
        r1 = ((j + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const u = (x * n) / size,
          i = Math.floor(u),
          tx = u - i,
          sx = tx * tx * (3 - 2 * tx),
          i1 = (i + 1) % n,
          a = grid[r0 + i] + (grid[r0 + i1] - grid[r0 + i]) * sx,
          b = grid[r1 + i] + (grid[r1 + i1] - grid[r1 + i]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const v of out) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - lo) / (hi - lo);
  return out;
}

// bruit partagé : usure, salissures, nuages
const NOISE = 256;
const noiseTex = new T.DataTexture(
  Uint8Array.from(tileNoise(NOISE, { seed: 11, cells: 4, octaves: 6, gain: 0.55 }), (v) => v * 255),
  NOISE,
  NOISE,
  T.RedFormat,
);
noiseTex.wrapS = noiseTex.wrapT = T.RepeatWrapping;
noiseTex.magFilter = T.LinearFilter;
noiseTex.minFilter = T.LinearMipmapLinearFilter;
noiseTex.generateMipmaps = true;
noiseTex.needsUpdate = true;

export { noiseTex, tileNoise };
