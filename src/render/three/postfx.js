// Post-traitement : anticrénelage (SMAA), étalonnage des couleurs et vignettage.
// Quasiment gratuit pour le GPU (mesuré). L'occlusion ambiante (N8AO) a été essayée puis retirée :
// elle divisait les images par seconde par deux, même dans son mode le plus léger.
import {
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  VignetteEffect,
} from 'postprocessing';
import { H, W } from '../../core/canvas.js';
import { camera, renderer, scene } from './engine.js';

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

// Étalonnage : un peu plus de contraste et de couleur, vignettage léger.
const grade = () => [
  new BrightnessContrastEffect({ brightness: -0.03, contrast: 0.05 }), // sans brûler les tons clairs (places)
  new HueSaturationEffect({ saturation: 0.1 }),
  new VignetteEffect({ offset: 0.32, darkness: 0.42 }),
];
const fxFull = new EffectPass(camera, new SMAAEffect(), ...grade()),
  fxLight = new EffectPass(camera, ...grade());
composer.addPass(fxFull);
composer.addPass(fxLight);
// une seule des deux est active à la fois, et c'est elle qui doit écrire à l'écran (pas dans un tampon)
fxFull.renderToScreen = fxLight.renderToScreen = true;

/** Ajuste le post-traitement au niveau de qualité : pas d'anticrénelage en Basse. */
function setPostQuality(level) {
  fxFull.enabled = level !== 'low';
  fxLight.enabled = level === 'low';
}

function resizePost() {
  composer.setSize(W, H, false);
}
addEventListener('resize', resizePost); // après celui d'engine.js, qui met à jour la taille du rendu

function renderPost() {
  composer.render();
}

export { renderPost, resizePost, setPostQuality };
