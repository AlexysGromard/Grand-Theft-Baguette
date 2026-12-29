// Ciel : dôme en dégradé, soleil, nuages et étoiles calculés dans le shader. Le même ciel, sans le disque du
// soleil et avec un sol, est rendu dans la carte d'environnement qui éclaire la ville et se reflète dedans.
import * as T from 'three';
import { SUN_DIR, camera, renderer, scene } from './engine.js';
import { noiseTex } from './noise.js';

// partagés par les deux dômes : celui qu'on voit et celui de la carte d'environnement
const uniforms = {
  uZenith: { value: new T.Color() },
  uHorizon: { value: new T.Color() },
  uGround: { value: new T.Color() },
  uSun: { value: new T.Color() },
  uCloud: { value: new T.Color() },
  uSunDir: { value: SUN_DIR },
  uNight: { value: 0 },
  uDrift: { value: 0 },
  uNoise: { value: noiseTex },
};
const domeMaterial = (env) =>
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthFunc: T.LessEqualDepth,
    fog: false,
    defines: env ? { ENV: 1 } : {},
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; // au fond
      }`,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uGround, uSun, uCloud, uSunDir;
      uniform float uNight, uDrift;
      uniform sampler2D uNoise;
      varying vec3 vDir;
      float cloud(vec2 p) {
        float big = texture2D(uNoise, p * 0.045 + vec2(uDrift, 0.0)).r,
          fine = texture2D(uNoise, p * 0.19 + vec2(uDrift * 2.5, 0.31)).r;
        return smoothstep(0.52, 0.8, big * 0.72 + fine * 0.28);
      }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0), s = max(dot(d, uSunDir), 0.0);
        vec3 col = mix(uZenith, uHorizon, exp(-up * 4.2));
        col += uSun * (pow(s, 6.0) * 0.06 + pow(s, 90.0) * 0.25) * (1.0 - 0.85 * uNight);
      #ifndef ENV
        col += uSun * smoothstep(0.99955, 0.9998, s) * mix(30.0, 4.0, uNight);
        // étoiles : une cellule de direction sur quelques centaines s'allume, la nuit seulement
        float h = fract(sin(dot(floor(d * 260.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453);
        col += vec3(0.5 * step(0.997, h) * uNight * smoothstep(0.08, 0.35, d.y));
      #endif
        // nuages : une couche plane, plus dense vers l'horizon ; le côté tourné vers le soleil est plus clair
        vec2 p = d.xz / (up + 0.12) * 2.0;
        float c = cloud(p) * smoothstep(0.02, 0.22, up);
        if (c > 0.0) {
          float shade = cloud(p + uSunDir.xz * 0.35) * 0.55 + c * 0.25;
          col = mix(col, uCloud * (1.15 - shade) + uSun * pow(s, 8.0) * 0.35 * (1.0 - c), c * 0.92);
        }
      #ifdef ENV
        col = mix(col, uGround, smoothstep(0.02, -0.06, d.y));
      #endif
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
const sphere = new T.SphereGeometry(6000, 32, 16);
const dome = new T.Mesh(sphere, domeMaterial(false));
dome.frustumCulled = false;
dome.renderOrder = 2; // après le décor : on ne calcule que le ciel visible
scene.add(dome);

/* carte d'environnement : le ciel préfiltré selon la rugosité, refait quand l'heure a assez changé */
const envScene = new T.Scene().add(new T.Mesh(sphere, domeMaterial(true))),
  pmrem = new T.PMREMGenerator(renderer),
  ENV_STEP = 0.25; // heures de jeu, soit 15 s : le calcul prend 9 ms, on ne le fait pas à chaque image
let envTarget = null,
  envHour = -1,
  envLight = 1;
renderer.domElement.addEventListener('webglcontextrestored', () => (envHour = -1)); // carte perdue : à refaire
/** Clarté moyenne du ciel, pour suivre l'heure entre deux cartes : sinon l'aube avance par à-coups. */
const skyLight = () => {
  const { uZenith, uHorizon, uCloud } = uniforms,
    lum = ({ value: c }) => 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;
  return lum(uZenith) + lum(uHorizon) + 0.5 * lum(uCloud);
};

/**
 * Couleurs du ciel (daynight.js), en HDR ; night de 0 à 1 allume les étoiles. La brume prend celle de l'horizon.
 * Renvoie de combien corriger la carte d'environnement pour l'heure exacte.
 */
function setSky({ zenith, horizon, ground, disc, cloud }, night, hour) {
  uniforms.uZenith.value.copy(zenith);
  uniforms.uHorizon.value.copy(horizon);
  uniforms.uGround.value.copy(ground);
  uniforms.uSun.value.copy(disc);
  uniforms.uCloud.value.copy(cloud);
  uniforms.uNight.value = night;
  scene.fog.color.copy(horizon);
  if (Math.abs(hour - envHour) >= ENV_STEP) {
    const next = pmrem.fromScene(envScene, 0, 1, 10000);
    scene.environment = next.texture;
    envTarget?.dispose();
    envTarget = next;
    envHour = hour;
    envLight = skyLight();
  }
  return skyLight() / envLight;
}

let last = performance.now();
/** À chaque image : le dôme suit la caméra et les nuages dérivent. */
function updateSky() {
  const now = performance.now();
  uniforms.uDrift.value = (uniforms.uDrift.value + Math.min(100, now - last) * 4e-7) % 1;
  last = now;
  dome.position.copy(camera.position);
}

export { setSky, updateSky };
