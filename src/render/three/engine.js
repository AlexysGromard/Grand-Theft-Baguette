// Moteur three.js : renderer, scène, lumières, caméra et helpers de textures / matériaux.
import * as T from 'three';
import { H, W } from '../../core/canvas.js';
import { ORIGIN } from '../../world/layout.js';
import { lit } from './materials.js';
import { SunLight } from 'three/addons/lights/SunLight.js';

/* ================= MOTEUR 3D (Three.js) ================= */

const glc = document.getElementById('gl');
// Pas d'anticrénelage ni de profondeur sur le canevas : on dessine dans les tampons du post-traitement
// (postfx.js), qui fait l'anticrénelage, le passage du HDR à l'écran, et a sa propre profondeur.
const renderer = new T.WebGLRenderer({
  canvas: glc,
  antialias: false,
  stencil: false,
  depth: false,
  powerPreference: 'high-performance',
});
renderer.info.autoReset = false; // plusieurs passes par image : on remet les compteurs à zéro nous-mêmes
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap; // PCFSoftShadowMap a été retiré (r180), PCF filtre maintenant en doux
const MAXANI = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new T.Scene();
scene.fog = new T.Fog(0xffffff, 700, 2900);
const camera = new T.PerspectiveCamera(50, 1, 2, 8000);
// Le jour, l'ambiance vient du ciel (sky.js) ; celle-ci ne sert que la nuit et dans les intérieurs.
const hemi = new T.HemisphereLight(0xffffff, 0xffffff, 0);
scene.add(hemi);
// direction vers le soleil (ou la lune), mise à jour par daynight.js
const SUN_DIR = new T.Vector3(380, 720, 260).normalize();
// Deux cartes d'ombre ajustées au champ de la caméra : fine près du joueur, plus large jusqu'à SHADOW_FAR.
const SHADOW_FAR = 1300;
const sun = new SunLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.far = SHADOW_FAR;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun);
let maxPixelRatio = 1.5; // réglé par la qualité graphique (quality.js)
function setMaxPixelRatio(r) {
  maxPixelRatio = r;
  resize3D();
}
function resize3D() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize3D);
resize3D();

function ctex(w, h, draw, rep) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = MAXANI;
  if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const MC = {};
const mat = (col) => MC[col] || (MC[col] = lit({ color: col }));
const GC = {};
const box = (w, h, d) => {
  const k = w + ',' + h + ',' + d;
  return GC[k] || (GC[k] = new T.BoxGeometry(w, h, d));
};
/** UV en coordonnées du monde ; off décale la texture le long des façades (fenêtres centrées sur les travées). */
function worldUV(geo, tu, tv, off = 0) {
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i),
      ny = n.getY(i);
    if (Math.abs(ny) > 0.5) continue;
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    uv.setXY(i, (Math.abs(nx) > 0.5 ? z : x) / tu + off, y / tv);
  }
  uv.needsUpdate = true;
}

const camLook = new T.Vector3(1950 + ORIGIN, 0, 1650 + ORIGIN),
  camPos = new T.Vector3(1950 + ORIGIN, 500, 2300 + ORIGIN),
  TV = new T.Vector3(),
  TV2 = new T.Vector3();

export {
  MAXANI,
  SUN_DIR,
  TV,
  TV2,
  box,
  camLook,
  camPos,
  camera,
  ctex,
  hemi,
  mat,
  renderer,
  scene,
  setMaxPixelRatio,
  sun,
  worldUV,
};
