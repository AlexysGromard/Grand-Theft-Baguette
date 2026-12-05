// Ciel : dôme en dégradé avec halo du soleil, et nuages low-poly qui dérivent lentement.
// Le brouillard prend la couleur de l'horizon pour que la ville se fonde dans le ciel.
import * as T from 'three';
import { SUN_DIR, camera, scene } from './engine.js';
import { WORLD } from '../../world/layout.js';

const ZENITH = new T.Color('#5b9bdc'),
  HORIZON = new T.Color('#d6e6ef'),
  SUN = new T.Color('#fff1d6');

const dome = new T.Mesh(
  new T.SphereGeometry(6000, 32, 16),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: ZENITH },
      uHorizon: { value: HORIZON },
      uSun: { value: SUN },
      uSunDir: { value: SUN_DIR },
      uNight: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSun, uSunDir;
      uniform float uNight;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, d.y));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.22 * (1.0 - 0.8 * uNight)); // disque + halo
        // étoiles : une cellule de direction sur quelques centaines s'allume, la nuit seulement
        float h = fract(sin(dot(floor(d * 260.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453);
        col += vec3(step(0.997, h) * uNight * smoothstep(0.08, 0.35, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  }),
);
dome.frustumCulled = false;
dome.renderOrder = -1; // dessiné en premier, derrière tout
scene.add(dome);
scene.background = HORIZON;
scene.fog.color.copy(HORIZON);

/* nuages : quelques boules aplaties par nuage, toutes dans un seul maillage instancié */
const CLOUDS = 26,
  PUFFS = 4,
  SPREAD = 9000;
const CLOUD_GLOW = new T.Color(0x9aa8b8),
  cloudMat = new T.MeshLambertMaterial({ color: 0xffffff, emissive: CLOUD_GLOW.clone(), fog: false });
const clouds = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), cloudMat, CLOUDS * PUFFS);
clouds.frustumCulled = false;
const cloudData = [];
{
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < CLOUDS; i++) {
    const c = { x: (rnd() - 0.5) * SPREAD, z: (rnd() - 0.5) * SPREAD, y: 800 + rnd() * 450, puffs: [] }; // au-dessus des toits, visibles vers l'horizon
    for (let k = 0; k < PUFFS; k++)
      c.puffs.push({ dx: (k - PUFFS / 2) * 120 + rnd() * 60, dz: (rnd() - 0.5) * 90, r: 110 + rnd() * 90 });
    cloudData.push(c);
  }
}
scene.add(clouds);

const M = new T.Matrix4(),
  Q = new T.Quaternion(),
  P = new T.Vector3(),
  S = new T.Vector3();
const CENTER = WORLD / 2;
let last = performance.now();
/** À chaque frame : le dôme suit la caméra, les nuages dérivent vers l'est (et reviennent par l'ouest). */
function updateSky() {
  const now = performance.now(),
    dt = Math.min(100, now - last) / 16.667; // en « frames à 60 i/s », comme le reste du jeu
  last = now;
  dome.position.copy(camera.position);
  let n = 0;
  for (const c of cloudData) {
    c.x += 0.15 * dt;
    if (c.x > SPREAD / 2) c.x -= SPREAD;
    for (const p of c.puffs) {
      P.set(CENTER + c.x + p.dx, c.y, CENTER + c.z + p.dz);
      S.set(p.r, p.r * 0.45, p.r * 0.8);
      clouds.setMatrixAt(n++, M.compose(P, Q, S));
    }
  }
  clouds.instanceMatrix.needsUpdate = true;
}

/** Couleurs du ciel (daynight.js) ; night de 0 à 1 allume les étoiles et éteint les nuages. */
function setSky(zenith, horizon, sunCol, night) {
  ZENITH.copy(zenith);
  HORIZON.copy(horizon); // aussi le fond de la scène
  SUN.copy(sunCol);
  dome.material.uniforms.uNight.value = night;
  scene.fog.color.copy(HORIZON);
  cloudMat.emissive.copy(CLOUD_GLOW).multiplyScalar(1 - 0.85 * night);
  cloudMat.color.setScalar(1 - 0.8 * night);
}

export { setSky, updateSky };
