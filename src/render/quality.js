// Qualité graphique (Haute / Moyenne / Basse / Auto) et compteur de performances (F3).
import { setSetting, settings } from '../core/settings.js';
import { S } from '../core/state.js';
import { toast } from '../game/objectives.js';
import { renderer, scene, setMaxPixelRatio, sun } from './three/engine.js';
import { resizePost, setPostQuality } from './three/postfx.js';

const LEVELS = {
  high: { label: 'Haute', pixelRatio: 1.5, shadows: 2048 },
  medium: { label: 'Moyenne', pixelRatio: 1, shadows: 1024 },
  low: { label: 'Basse', pixelRatio: 0.75, shadows: 0 }, // sans ombres, résolution réduite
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
const stats = { fps: 0, ms: 0, calls: 0, triangles: 0, visible: false };

function apply(name) {
  if (name === level) return;
  const q = LEVELS[name],
    shadowsChanged = !!q.shadows !== renderer.shadowMap.enabled;
  level = name;
  setMaxPixelRatio(q.pixelRatio);
  resizePost();
  setPostQuality(name);
  renderer.shadowMap.enabled = q.shadows > 0;
  if (q.shadows && sun.shadow.mapSize.x !== q.shadows) {
    sun.shadow.mapSize.set(q.shadows, q.shadows);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // recréée à la bonne taille au prochain rendu
  }
  // activer/désactiver les ombres change les shaders : on les recompile
  if (shadowsChanged)
    scene.traverse((o) => {
      if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true;
    });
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
  qualityLabel,
  qualityTick,
  recordRenderInfo,
  setQuality,
  stats,
  togglePerfOverlay,
};
