// Lecture des pixels d'une image, sur la page ou dans un worker.

/**
 * Pixels de l'image `url`, ramenée à w x h. planes : l'image est faite de cette quantité de carrés gris côte à côte,
 * un par canal, qu'on range dans les canaux d'une seule (la compression les garde plus nets que des couleurs).
 */
async function decode({ url, w, h, planes = 0 }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const img = await createImageBitmap(await res.blob()),
    wide = w * (planes || 1),
    canvas = self.OffscreenCanvas
      ? new OffscreenCanvas(wide, h)
      : Object.assign(document.createElement('canvas'), { width: wide, height: h }),
    g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, wide, h);
  img.close();
  const src = g.getImageData(0, 0, wide, h).data;
  if (!planes) return src;
  const out = new Uint8Array(w * h * 4).fill(128);
  for (let k = 0; k < planes; k++)
    for (let y = 0; y < h; y++)
      for (let x = 0, s = (y * wide + k * w) * 4, d = y * w * 4 + k; x < w; x++, s += 4, d += 4)
        out[d] = src[s];
  return out;
}

export { decode };
