// Post-traitement : la scène est dessinée en HDR (lumière linéaire, sans plafond), puis une seule passe la ramène
// à l'écran : anticrénelage, tone mapping (AgX : ACES sature trop les rouges et brûle les places) et étalonnage. L'occlusion ambiante (N8AO) a été essayée
// puis retirée : elle divisait les images par seconde par deux, même dans son mode le plus léger.
import { HalfFloatType, SRGBColorSpace } from 'three';
import {
  Effect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import { H, W } from '../../core/canvas.js';
import { camera, renderer, scene } from './engine.js';

const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType });
composer.addPass(new RenderPass(scene, camera));

// Étalonnage discret, sur l'image déjà ramenée à l'écran : contraste en S (qui ne sort jamais de 0-1), un peu
// de couleur, et des coins à peine assombris.
class GradeEffect extends Effect {
  constructor() {
    super(
      'GradeEffect',
      `void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = clamp(inputColor.rgb, 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
        c = clamp(mix(vec3(luminance(c)), c, 1.12), 0.0, 1.0);
        c *= 1.0 - 0.45 * smoothstep(0.35, 0.95, length(uv - 0.5));
        outputColor = vec4(c, inputColor.a);
      }`,
    );
    this.inputColorSpace = SRGBColorSpace;
  }
}
const grade = () => [new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new GradeEffect()];
const smaa = new SMAAEffect();
// seuil fait pour des couleurs d'écran : en linéaire, les bords sombres (corniches la nuit) passeraient dessous
smaa.edgeDetectionMaterial.edgeDetectionThreshold = 0.02;
const fxFull = new EffectPass(camera, smaa, ...grade()),
  fxLight = new EffectPass(camera, ...grade());
fxFull.dithering = fxLight.dithering = true; // sans quoi le dégradé du ciel se voit par bandes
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
