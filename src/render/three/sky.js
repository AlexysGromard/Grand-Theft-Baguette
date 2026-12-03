// Ciel : dôme en dégradé avec halo du soleil, et nuages low-poly qui dérivent lentement.
// Le brouillard prend la couleur de l'horizon pour que la ville se fonde dans le ciel.
import * as T from 'three';
import { camera, scene } from './engine.js';
import { WORLD } from '../../world/layout.js';

const ZENITH = new T.Color('#5b9bdc'),
  HORIZON = new T.Color('#d6e6ef'),
  SUN = new T.Color('#fff1d6');
// même direction que la lumière du soleil (engine.js : position relative à la cible)
const SUN_DIR = new T.Vector3(380, 720, 260).normalize();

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
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSun, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, d.y));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.22); // disque + halo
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
const clouds = new T.InstancedMesh(
  new T.IcosahedronGeometry(1, 1),
  new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa8b8, fog: false }),
  CLOUDS * PUFFS,
);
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

export { updateSky };
