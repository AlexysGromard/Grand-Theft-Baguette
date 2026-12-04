// Jour et nuit dans la scène : ciel, soleil puis lune, fenêtres allumées, halos des réverbères et phares
// de la voiture du joueur. L'heure vient de S.clock (systems/daynight.js).
import * as T from 'three';
import { S, player } from '../../core/state.js';
import { daylight } from '../../systems/daynight.js';
import { PROPS, STREET_PROPS } from '../../world/props.js';
import { LEGACY_LIGHT, SUN_DIR, ctex, hemi, scene, sun } from './engine.js';
import { WINDOW_MATS } from './city3d.js';
import { setSky } from './sky.js';

// [jour, crépuscule, nuit]
const PAL = Object.fromEntries(
  Object.entries({
    zenith: ['#5b9bdc', '#40508a', '#060a1a'],
    horizon: ['#d6e6ef', '#f0a36e', '#141c33'],
    disc: ['#fff1d6', '#ffb36b', '#c8d4ff'],
    light: ['#ffe2b8', '#ff9d5c', '#8ea6e0'],
    hemiSky: ['#c9dcf5', '#b79ab0', '#5a6ea8'],
    hemiGround: ['#7d705c', '#6b5040', '#1a1820'],
  }).map(([k, v]) => [k, v.map((c) => new T.Color(c))]),
);
const OUT = Object.fromEntries(Object.keys(PAL).map((k) => [k, new T.Color()]));
const tint = (k, day, dusk) =>
  OUT[k]
    .copy(PAL[k][2])
    .lerp(PAL[k][0], day)
    .lerp(PAL[k][1], dusk * 0.8);

// halos des réverbères : un disque lumineux au sol sous chaque lampe, tous dans un seul maillage instancié
const lamps = [...PROPS, ...STREET_PROPS].filter((p) => p.type === 'lamp');
const glowMat = new T.MeshBasicMaterial({
  map: ctex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,214,150,1)');
    r.addColorStop(0.45, 'rgba(255,190,110,.45)');
    r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }),
  transparent: true,
  blending: T.AdditiveBlending,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
});
// la dernière instance sert aux phares du joueur : une tache allongée devant la voiture, sans vraie lumière
// (un projecteur ajoutait un calcul à chaque pixel de la ville, même de jour)
const BEAM = lamps.length;
const glow = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat, lamps.length + 1);
{
  const M = new T.Matrix4();
  lamps.forEach((p, i) => glow.setMatrixAt(i, M.makeScale(130, 1, 130).setPosition(p.x, 1.5, p.y)));
}
glow.setMatrixAt(BEAM, new T.Matrix4().makeScale(0, 0, 0));
glow.frustumCulled = false; // la tache des phares suit la voiture partout
glow.renderOrder = 2;
scene.add(glow);

const BM = new T.Matrix4(),
  BQ = new T.Quaternion(),
  BY = new T.Vector3(0, 1, 0),
  BP = new T.Vector3(),
  BS = new T.Vector3(150, 1, 260);
let beamOn = true;

function updateDayNight() {
  const { day, dusk, dir } = daylight(S.clock),
    night = 1 - day;
  SUN_DIR.set(...dir);
  setSky(tint('zenith', day, dusk), tint('horizon', day, dusk), tint('disc', day, dusk), night);
  sun.color.copy(tint('light', day, dusk));
  sun.intensity = (0.22 + 0.7 * day) * LEGACY_LIGHT;
  hemi.color.copy(tint('hemiSky', day, dusk));
  hemi.groundColor.copy(tint('hemiGround', day, dusk));
  hemi.intensity = (0.42 + 0.18 * day) * LEGACY_LIGHT; // la nuit reste jouable : on distingue les passants
  for (const m of WINDOW_MATS) m.emissive.setScalar(night * 0.95);
  glow.visible = night > 0.02;
  glowMat.opacity = night * 0.75;
  const c = player.car;
  if (c && glow.visible) {
    // tache longue de 260 unités, 150 de large, centrée un peu devant le capot
    BP.set(c.x + Math.cos(c.a) * 150, 1.6, c.y + Math.sin(c.a) * 150);
    BQ.setFromAxisAngle(BY, Math.PI / 2 - c.a);
    glow.setMatrixAt(BEAM, BM.compose(BP, BQ, BS));
  } else if (beamOn) glow.setMatrixAt(BEAM, BM.makeScale(0, 0, 0));
  beamOn = !!c && glow.visible;
  glow.instanceMatrix.clearUpdateRanges();
  glow.instanceMatrix.addUpdateRange(BEAM * 16, 16);
  glow.instanceMatrix.needsUpdate = true;
}

export { updateDayNight };
