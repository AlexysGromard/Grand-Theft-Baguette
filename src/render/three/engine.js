// Moteur three.js : renderer, scène, lumières, caméra et helpers de textures / matériaux.
import * as T from 'three';
import { H, W } from '../../core/canvas.js';
import { ORIGIN } from '../../world/layout.js';

/* ================= MOTEUR 3D (Three.js) ================= */

// Le rendu a été calé sur three.js r128. Depuis r152, three convertit les couleurs (sRGB <-> linéaire)
// et depuis r155 les intensités lumineuses sont physiques (÷ π). On garde l'ancien comportement
// pour conserver exactement le même rendu : pas de gestion des couleurs, sortie linéaire, lumières x π.
T.ColorManagement.enabled = false;
const LEGACY_LIGHT = Math.PI;

const glc = document.getElementById('gl');
// Pas d'anticrénelage ni de profondeur sur le canevas : on dessine dans les tampons du post-traitement
// (postfx.js), qui fait l'anticrénelage (SMAA) et a sa propre profondeur.
const renderer = new T.WebGLRenderer({
  canvas: glc,
  antialias: false,
  stencil: false,
  depth: false,
  powerPreference: 'high-performance',
});
renderer.info.autoReset = false; // plusieurs passes par image : on remet les compteurs à zéro nous-mêmes
renderer.outputColorSpace = T.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap; // PCFSoftShadowMap a été retiré (r180), PCF filtre maintenant en doux
const MAXANI = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new T.Scene();
const SKY = 0xb3d9f2;
scene.background = new T.Color(SKY);
scene.fog = new T.Fog(SKY, 1100, 2900);
const camera = new T.PerspectiveCamera(50, 1, 2, 8000);
// ambiance froide et plus faible, soleil chaud et plus fort : faces à l'ombre bleutées, faces au soleil dorées
const hemi = new T.HemisphereLight(0xc9dcf5, 0x7d705c, 0.6 * LEGACY_LIGHT);
scene.add(hemi);
// direction vers le soleil (ou la lune), mise à jour par daynight.js
const SUN_DIR = new T.Vector3(380, 720, 260).normalize();
const sun = new T.DirectionalLight(0xffe2b8, 0.92 * LEGACY_LIGHT);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -750, right: 750, top: 750, bottom: -750, near: 10, far: 3000 });
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);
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
  t.anisotropy = MAXANI;
  if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const MC = {};
const mat = (col) => MC[col] || (MC[col] = new T.MeshLambertMaterial({ color: new T.Color(col) }));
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
  LEGACY_LIGHT,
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
