// Qualité graphique (Haute / Moyenne / Basse / Auto) et compteur de performances (F3).
import { setSetting, settings } from '../core/settings.js';
import { S } from '../core/state.js';
import { toast } from '../game/objectives.js';
import { renderer, scene, setResolution, sun } from './three/engine.js';
import { resizePost, setPostQuality } from './three/postfx.js';
import { refreshWalls } from './three/seeThrough.js';

// pixels : plafond de l'image entière, pour qu'un très grand écran ne coûte pas plus qu'un autre
const LEVELS = {
  high: { label: 'Haute', pixelRatio: 1.5, pixels: 2.9e6, shadows: 2048 },
  medium: { label: 'Moyenne', pixelRatio: 1, pixels: 2.1e6, shadows: 1024 },
  low: { label: 'Basse', pixelRatio: 0.75, pixels: 1.2e6, shadows: 0 },
};
const ORDER = ['high', 'medium', 'low'];

// mode Auto : on baisse d'un cran si le jeu tourne sous TARGET_FPS pendant WINDOW_MS (jamais de remontée
// automatique, pour éviter que la qualité fasse le yoyo)
const TARGET_FPS = 40,
  WINDOW_MS = 3000,
  COOLDOWN_MS = 5000;

let level = null,
  autoLevel = 'high',
  windowMs = 0,
  windowFrames = 0,
  cooldown = 0;
// mode debug (F3) : temps CPU par étape, temps GPU (si le navigateur l'expose), historique des images
const stats = {
  fps: 0,
  ms: 0,
  worst: 0,
  calls: 0,
  triangles: 0,
  upd: 0,
  r3d: 0,
  r2d: 0,
  gpu: null,
  hist: new Float32Array(150),
  histI: 0,
  visible: false,
};
let worstRun = 0;
const ema = (a, b) => a + (b - a) * 0.08;
/** Temps CPU (ms) de la simulation et des rendus 3D et 2D de cette image. */
function recordTimes(upd, r3d, r2d) {
  stats.upd = ema(stats.upd, upd);
  stats.r3d = ema(stats.r3d, r3d);
  stats.r2d = ema(stats.r2d, r2d);
}

// temps GPU réel du rendu 3D : une requête à la fois, lue quelques images plus tard
const gl = renderer.getContext(),
  timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
let query = null;
function gpuBegin() {
  if (!timer || !stats.visible || query) return false;
  query = gl.createQuery();
  gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
  return true;
}
function gpuEnd(started) {
  if (started) gl.endQuery(timer.TIME_ELAPSED_EXT);
  if (!query || started || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
  if (!gl.getParameter(timer.GPU_DISJOINT_EXT))
    stats.gpu = ema(stats.gpu ?? 0, gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
  gl.deleteQuery(query);
  query = null;
}

function apply(name) {
  if (name === level) return;
  const q = LEVELS[name],
    shadowsChanged = !!q.shadows !== renderer.shadowMap.enabled;
  level = name;
  setResolution(q.pixelRatio, q.pixels);
  resizePost();
  setPostQuality(name);
  renderer.shadowMap.enabled = q.shadows > 0;
  if (sun.shadow.mapSize.x !== q.shadows || !q.shadows) {
    if (q.shadows) sun.shadow.mapSize.set(q.shadows, q.shadows);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // recréée à la bonne taille au prochain rendu
  }
  // activer/désactiver les ombres change les shaders : on les recompile
  if (shadowsChanged) {
    scene.traverse((o) => {
      if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true;
    });
    refreshWalls();
  }
}

/** Niveau effectif (le réglage, ou celui choisi par le mode Auto). */
const currentLevel = () => (settings.quality === 'auto' ? autoLevel : settings.quality);
function applyQualitySetting() {
  apply(currentLevel());
}

/** Appelée à chaque frame avec la durée réelle de la frame (ms). */
function qualityTick(frameMs) {
  windowMs += frameMs;
  windowFrames++;
  stats.hist[stats.histI++ % stats.hist.length] = frameMs;
  worstRun = Math.max(worstRun, frameMs);
  if (windowMs >= 500) {
    stats.fps = (windowFrames * 1000) / windowMs;
    stats.ms = windowMs / windowFrames;
  }
  if (settings.quality === 'auto' && S.running && !S.paused && !S.shop && !S.mapOpen) {
    cooldown = Math.max(0, cooldown - frameMs);
    if (windowMs >= WINDOW_MS) {
      const fps = (windowFrames * 1000) / windowMs,
        i = ORDER.indexOf(autoLevel);
      if (fps < TARGET_FPS && cooldown === 0 && i < ORDER.length - 1) {
        autoLevel = ORDER[i + 1];
        apply(autoLevel);
        cooldown = COOLDOWN_MS;
        toast(`⚙️ Qualité graphique ajustée : ${LEVELS[autoLevel].label} (modifiable dans le menu pause)`);
      }
    }
  }
  if (windowMs >= WINDOW_MS) {
    windowMs = 0;
    windowFrames = 0;
    stats.worst = worstRun;
    worstRun = 0;
  }
}

/** Relevé des compteurs du dernier rendu 3D (appelé juste après renderer.render). */
function recordRenderInfo() {
  stats.calls = renderer.info.render.calls;
  stats.triangles = renderer.info.render.triangles;
}

function togglePerfOverlay() {
  stats.visible = !stats.visible;
}
const qualityLabel = () => LEVELS[currentLevel()].label + (settings.quality === 'auto' ? ' (auto)' : '');

/** Change le réglage et l'applique tout de suite. */
function setQuality(value) {
  setSetting('quality', value);
  if (value === 'auto') autoLevel = 'high';
  applyQualitySetting();
}

export {
  applyQualitySetting,
  gpuBegin,
  gpuEnd,
  qualityLabel,
  recordTimes,
  qualityTick,
  recordRenderInfo,
  setQuality,
  stats,
  togglePerfOverlay,
};
