// Réglages du joueur, persistés dans le localStorage.
const KEY = 'gtb.settings.v1';

const DEFAULTS = {
  volume: 0.5, // volume général (gain maître)
  radioVolume: 0.6, // volume de la radio, relatif au volume général
  layout: 'auto', // 'auto' | 'azerty' | 'qwerty' : sert uniquement à l'affichage des touches
  chaseCam: false, // caméra poursuite par défaut en voiture
  shake: true, // tremblements d'écran (chocs, explosions)
  station: 'musette', // station de l'autoradio
  gpsVoice: true, // consignes vocales du GPS en voiture
};

const settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {
  /* réglages corrompus : on garde les valeurs par défaut */
}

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
    ? { up: 'Z', left: 'Q', down: 'S', right: 'D' }
    : { up: 'W', left: 'A', down: 'S', right: 'D' };
}

export { layout, moveKeys, onSettingsChange, setSetting, settings };
