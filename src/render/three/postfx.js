// Post-traitement : la scène est dessinée en HDR (lumière linéaire, sans plafond), puis une seule passe la ramène
// à l'écran : anticrénelage, lueur, tone mapping (AgX : ACES sature trop les rouges et brûle les places) et
// étalonnage. L'occlusion ambiante (N8AO) a été essayée puis retirée : elle divisait les images par seconde par deux,
// même dans son mode le plus léger.
import { HalfFloatType, RGBFormat, SRGBColorSpace, UnsignedInt101111Type } from 'three';
import {
  BloomEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  MipmapBlurPass,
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
// lueur autour de ce qui est bien plus clair qu'une feuille blanche au soleil : lampes, phares, vitrines, explosions
const bloom = new BloomEffect({
  mipmapBlur: true,
  luminanceThreshold: 2.4,
  luminanceSmoothing: 1.2,
  intensity: 0.38,
  radius: 0.72,
  levels: 2, // chaque niveau de plus ajoute deux passes
});
const { luminancePass, mipmapBlurPass } = bloom;
// flou commencé au seizième de la définition : un halo large avec seulement deux niveaux
luminancePass.resolution.scale = 0.25;
// un feu rouge ou un gyrophare bleu, très vifs, ont une faible luminance : on regarde aussi le canal le plus fort
const brights = luminancePass.fullscreenMaterial;
brights.fragmentShader = brights.fragmentShader
  .replace(
    'texture2D(inputBuffer,vUv)',
    // quatre lectures : une petite lampe au loin clignoterait si l'on sautait des pixels
    `0.25 * (texture2D(inputBuffer, vUv + dFdx(vUv) * 0.25 + dFdy(vUv) * 0.25)
      + texture2D(inputBuffer, vUv - dFdx(vUv) * 0.25 - dFdy(vUv) * 0.25)
      + texture2D(inputBuffer, vUv + dFdx(vUv) * 0.25 - dFdy(vUv) * 0.25)
      + texture2D(inputBuffer, vUv - dFdx(vUv) * 0.25 + dFdy(vUv) * 0.25))`,
  )
  .replace('luminance(texel.rgb)', 'max(luminance(texel.rgb), 0.5 * max(texel.r, max(texel.g, texel.b)))');
mipmapBlurPass.setSize = (w, h) =>
  MipmapBlurPass.prototype.setSize.call(mipmapBlurPass, Math.round(w / 8), Math.round(h / 8));
const smaa = new SMAAEffect();
// seuil fait pour des couleurs d'écran : en linéaire, les bords sombres (corniches la nuit) passeraient dessous
smaa.edgeDetectionMaterial.edgeDetectionThreshold = 0.02;
// il demande la profondeur sans s'en servir dans ce mode : le composer la recopierait à chaque image
smaa.setAttributes(EffectAttribute.CONVOLUTION);
const fxFull = new EffectPass(camera, smaa, bloom, ...grade()),
  fxLight = new EffectPass(camera, ...grade());
fxFull.dithering = fxLight.dithering = true; // sans quoi le dégradé du ciel se voit par bandes
composer.addPass(fxFull);
composer.addPass(fxLight);
// 32 bits par pixel au lieu de 64 : on ne lit jamais l'opacité, et la bande passante coûte plus que les calculs
for (const { texture } of [
  composer.inputBuffer,
  composer.outputBuffer,
  luminancePass.renderTarget,
  ...mipmapBlurPass.downsamplingMipmaps,
  ...mipmapBlurPass.upsamplingMipmaps,
]) {
  texture.format = RGBFormat;
  texture.type = UnsignedInt101111Type;
}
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

/** Compile les shaders de la scène sans figer la page, dans l'état où renderPost les demandera. */
async function compileScene() {
  renderer.setRenderTarget(composer.inputBuffer); // le programme dépend du tampon visé
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await compiled;
}

export { compileScene, renderPost, resizePost, setPostQuality };
