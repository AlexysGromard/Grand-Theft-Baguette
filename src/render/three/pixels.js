// Pixels des images de public/, pour les textures en couches (voir decode.js).
import { decode } from './decode.js';

const jobs = new Map();
let worker = null,
  last = 0;
if (self.OffscreenCanvas) {
  worker = new Worker(new URL('./pixelWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: { id, data, error } }) => {
    const { ok, no } = jobs.get(id);
    jobs.delete(id);
    if (error) no(new Error(error));
    else ok(data);
  };
  // worker indisponible : ce qui attend et la suite se font sur la page
  worker.onerror = () => {
    worker = null;
    for (const { ok, job } of jobs.values()) ok(decode(job));
    jobs.clear();
  };
}
/** Pixels de `path` (dans public/) : voir decode() pour w, h et planes. */
function pixels(path, w, h, planes) {
  const job = {
    url: new URL((import.meta.env?.BASE_URL ?? '/') + path, document.baseURI).href,
    w,
    h,
    planes,
  };
  if (!worker) return decode(job);
  return new Promise((ok, no) => {
    jobs.set(++last, { ok, no, job });
    worker.postMessage({ id: last, job });
  });
}

export { pixels };
