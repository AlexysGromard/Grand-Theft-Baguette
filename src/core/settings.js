// Réglages du joueur, persistés dans le localStorage.
const KEY = 'gtb.settings.v1';

const DEFAULTS = {
  volume: 0.5, // volume général (gain maître)
  radioVolume: 0.6, // volume de la radio, relatif au volume général
  layout: 'auto', // 'auto' | 'azerty' | 'qwerty' : sert uniquement à l'affichage des touches
  footView: 'shoulder', // vue à pied (touche V) : 'top' | 'shoulder' | 'far'
  carView: 'chase', // vue en voiture (touche V) : 'top' | 'chase' | 'chaseFar' | 'hood'
  mouseSens: 0.5, // sensibilité de la souris en vue 3e personne (0..1)
  invertY: false, // inverser l'axe vertical de la souris
  quality: 'auto', // qualité graphique : 'auto' | 'high' | 'medium' | 'low'
  autoCam: true, // à pied, la caméra repasse dans le dos du personnage quand on joue au clavier
  shake: true, // tremblements d'écran (chocs, explosions)
  station: 'musette', // station de l'autoradio
  gpsVoice: true, // consignes vocales du GPS en voiture
  steering: 'normal', // réactivité de la direction au clavier : 'soft' | 'normal' | 'sharp'
  taxEvery: '30', // minutes de jeu entre deux prélèvements d'impôts
  padSens: 0.5, // sensibilité de la caméra à la manette (0..1)
  padDead: 0.35, // zone morte des sticks (0..1)
  padInvertY: false, // inverser l'axe vertical de la caméra à la manette
  rumble: true, // vibrations de la manette
  aimAssist: true, // la caméra ralentit quand le viseur passe sur quelqu'un (manette)
  fpsCap: '120', // images par seconde au maximum ('0' : pas de limite, celle de l'écran)
};

// Valeurs autorisées pour les réglages à choix.
const CHOICES = {
  layout: ['auto', 'azerty', 'qwerty'],
  station: ['off', 'musette', 'info', 'allo'],
  footView: ['top', 'shoulder', 'far'],
  carView: ['top', 'chase', 'chaseFar', 'hood'],
  quality: ['auto', 'high', 'medium', 'low'],
  steering: ['soft', 'normal', 'sharp'],
  taxEvery: ['5', '15', '30', '60'],
  fpsCap: ['30', '60', '120', '144', '0'],
};

/**
 * Valide des réglages relus du localStorage (modifiable à la main ou corrompu).
 * Liste blanche : seules les clés connues, du bon type, sont gardées. Pas d'Object.assign sur
 * l'objet brut, qui laisserait une clé "__proto__" modifier le prototype.
 */
function sanitizeSettings(raw) {
  const out = { ...DEFAULTS };
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of Object.keys(DEFAULTS)) {
    if (!Object.hasOwn(raw, key)) continue;
    const v = raw[key],
      def = DEFAULTS[key];
    if (typeof def === 'number' && Number.isFinite(v)) out[key] = Math.min(1, Math.max(0, v));
    else if (typeof def === 'boolean' && typeof v === 'boolean') out[key] = v;
    else if (CHOICES[key]?.includes(v)) out[key] = v;
  }
  return out;
}

let stored = null;
try {
  stored = JSON.parse(localStorage.getItem(KEY));
} catch {
  /* réglages corrompus ou stockage indisponible : valeurs par défaut */
}
const settings = sanitizeSettings(stored);

const listeners = new Set();
function onSettingsChange(fn) {
  listeners.add(fn);
}
function setSetting(key, value) {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* navigation privée ou quota plein : le réglage reste valable pour la session */
  }
  for (const fn of listeners) fn(key, value);
}

// Détection de la disposition du clavier : API Keyboard (Chrome/Edge), sinon la langue du navigateur.
let detected = /^fr|^be/i.test(navigator.language || '') ? 'azerty' : 'qwerty';
navigator.keyboard
  ?.getLayoutMap?.()
  .then((map) => {
    const k = map.get('KeyQ');
    if (k) detected = k.toLowerCase() === 'a' ? 'azerty' : 'qwerty';
    for (const fn of listeners) fn('layout', settings.layout);
  })
  .catch(() => {});

function layout() {
  return settings.layout === 'auto' ? detected : settings.layout;
}

// Libellés des touches de déplacement (le jeu lit les touches physiques, quelle que soit la disposition).
function moveKeys() {
  return layout() === 'azerty'
    ? { up: 'Z', left: 'Q', down: 'S', right: 'D', sigL: 'A', beam: 'W' }
    : { up: 'W', left: 'A', down: 'S', right: 'D', sigL: 'Q', beam: 'Z' };
}

export { moveKeys, onSettingsChange, sanitizeSettings, setSetting, settings };
