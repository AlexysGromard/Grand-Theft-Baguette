// Jour et nuit dans la scène : ciel, soleil puis lune, fenêtres allumées, halos des réverbères, phares
// des voitures et éclairs des explosions. L'heure vient de S.clock (systems/daynight.js).
import * as T from 'three';
import { S, cam } from '../../core/state.js';
import { inHome } from '../../world/homes.js';
import { FLASHES } from '../../systems/effects.js';
import { lightsOn } from '../../entities/vehicles.js';
import { BARGES, LOW_Y, fromWall, groundY } from '../../world/quais.js';
import { GUINGUETTES, SPOTS } from '../../world/berges.js';
import { daylight } from '../../systems/daynight.js';
import { PROPS, STREET_PROPS } from '../../world/props.js';
import { LEGACY_LIGHT, SUN_DIR, camera, ctex, hemi, scene, sun } from './engine.js';
import { WINDOW_MATS, ndVaults } from './city3d.js';
import { mClear, mLancet, mRose, mSpots } from './notredame3d.js';
import { H, inCathedral } from '../../world/notredame.js';
import { setSky } from './sky.js';
import { lightLamps } from './props3d.js';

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

// halos des réverbères, phares des voitures et éclairs (explosions, tirs) : des taches lumineuses au sol, toutes
// dans un seul maillage instancié. On ne garde que les réverbères proches de la caméra (avant : 2 000 halos
// dessinés à chaque image, la nuit divisait les i/s).
// h : altitude du sol éclairé, r : diamètre de la tache
const lamps = [
  ...[...PROPS, ...STREET_PROPS]
    .filter((p) => p.type === 'lamp')
    .map((p) => ({ x: p.x, y: p.y, h: 0, r: 130 })),
  ...SPOTS.filter((s) => s.type === 'lanterne').map((s) => ({
    x: s.x,
    y: fromWall(s.bank, 34),
    h: LOW_Y,
    r: 120,
  })),
  // sous les guirlandes des guinguettes et des péniches
  ...GUINGUETTES.flatMap((g) =>
    g.barge
      ? [40, 110].map((d) => ({ x: g.barge.x0 + d, y: g.dy, h: LOW_Y, r: 110 }))
      : [-90, -30, 30, 90].map((d) => ({ x: g.x + d, y: fromWall(g.bank, 34), h: LOW_Y, r: 130 })),
  ),
  ...BARGES.filter((b) => b.kind !== 'bar').map((b) => ({
    x: b.x1 - 80,
    y: (b.y0 + b.y1) / 2,
    h: LOW_Y,
    r: 80,
  })),
];
const glowMat = new T.MeshBasicMaterial({
  map: ctex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.45, 'rgba(255,255,255,.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }),
  transparent: true,
  opacity: 0.75,
  blending: T.AdditiveBlending,
  depthWrite: false,
  // décalage constant : un décalage selon la pente faisait passer les halos devant les voitures en vue rasante
  polygonOffset: true,
  polygonOffsetUnits: -4,
});
const MAX_GLOW = 420,
  NEAR = 1700,
  MAX_BEAMS = 40;
const glow = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat, MAX_GLOW);
glow.instanceMatrix.setUsage(T.DynamicDrawUsage);
glow.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_GLOW * 3), 3);
glow.instanceColor.setUsage(T.DynamicDrawUsage);
glow.frustumCulled = false;
glow.renderOrder = 2;
glow.count = 0;
scene.add(glow);

const LAMP_COL = new T.Color(1, 0.78, 0.5),
  HEAD_COL = new T.Color(1, 0.96, 0.82),
  GM = new T.Matrix4(),
  GQ = new T.Quaternion(),
  GY = new T.Vector3(0, 1, 0),
  GP = new T.Vector3(),
  GS = new T.Vector3(),
  GC = new T.Color();
let near = [],
  nearX = 1e9,
  nearZ = 1e9,
  n = 0,
  lastT = 0;
const put = (x, z, sx, sz, a, col, k, y = 0) => {
  if (n >= MAX_GLOW) return;
  GP.set(x, y + 1.6, z);
  GQ.setFromAxisAngle(GY, a);
  glow.setMatrixAt(n, GM.compose(GP, GQ, GS.set(sx, 1, sz)));
  glow.setColorAt(n++, GC.copy(col).multiplyScalar(k));
};
/** Phares d'une voiture : tache allongée devant le capot, plus longue en pleins phares. */
function beam(c, k) {
  const hi = c.beam,
    ahead = hi ? 270 : 150,
    fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  const x = c.x + fx * ahead,
    y = c.y + fy * ahead;
  // en bas (tranchée du périph, quai bas), la tache éclaire la chaussée du dessous, pas le pont
  put(x, y, hi ? 190 : 150, hi ? 480 : 260, Math.PI / 2 - c.a, HEAD_COL, k, c.low ? groundY(x, y, true) : 0);
}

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
  lightLamps(Math.min(1, night * 1.6)); // allumés dès le crépuscule
  interior(day);
  // la nuit, l'ombre de la lune ne se voit presque pas : on économise tout le rendu des ombres
  sun.shadow.intensity = Math.min(1, day * 1.5);
  const lit = night > 0.02,
    cx = camera.position.x,
    cz = camera.position.z;
  n = 0;
  if (lit) {
    if (Math.hypot(cx - nearX, cz - nearZ) > 200) {
      nearX = cx;
      nearZ = cz;
      near = lamps.filter((p) => Math.abs(p.x - cx) < NEAR && Math.abs(p.y - cz) < NEAR);
    }
    for (const p of near) put(p.x, p.y, p.r, p.r, 0, LAMP_COL, night, p.h);
    let b = 0;
    for (const c of S.cars) {
      if (b >= MAX_BEAMS) break;
      if (!lightsOn(c) || Math.abs(c.x - cx) > 1300 || Math.abs(c.y - cz) > 1300) continue;
      beam(c, night * (c.player ? 1 : 0.7));
      b++;
    }
  }
  // éclairs : visibles de jour aussi, ils s'éteignent en suivant le temps du jeu (figés en pause)
  const dt = Math.max(0, S.time - lastT);
  lastT = S.time;
  for (const f of FLASHES) {
    f.life -= dt;
    const k = Math.max(0, f.life / f.max);
    put(
      f.x,
      f.y,
      f.r * (1.3 - 0.3 * k) * 2,
      f.r * (1.3 - 0.3 * k) * 2,
      0,
      f.col,
      k * f.k * (0.35 + 0.75 * night),
      f.z,
    );
  }
  for (let i = FLASHES.length - 1; i >= 0; i--) if (FLASHES[i].life <= 0) FLASHES.splice(i, 1);
  glow.count = n;
  glow.visible = n > 0;
  if (n) {
    glow.instanceMatrix.clearUpdateRanges();
    glow.instanceMatrix.addUpdateRange(0, n * 16);
    glow.instanceMatrix.needsUpdate = true;
    glow.instanceColor.clearUpdateRanges();
    glow.instanceColor.addUpdateRange(0, n * 3);
    glow.instanceColor.needsUpdate = true;
  }
}

const FOG = { near: scene.fog.near, far: scene.fog.far },
  WARM = new T.Color('#ffcf94'),
  WARM_GROUND = new T.Color('#8a6a48');
/** Dans Notre-Dame : le soleil n'entre que par les vitraux, et la nef (130 m) ne doit pas se perdre dans la brume. */
function interior(day) {
  const { x, y, z } = camera.position,
    inside = inCathedral(x, z),
    home = inHome(cam.x, cam.y);
  ndVaults.visible = inside && y < H.vault;
  if (home) {
    // appartement : un peu de jour par les fenêtres, et les lampes allumées le soir
    sun.intensity *= 0.3;
    hemi.intensity = Math.max(hemi.intensity * 0.8, 0.7 * LEGACY_LIGHT);
    hemi.color.lerp(WARM, (1 - day) * 0.6);
    hemi.groundColor.lerp(WARM_GROUND, (1 - day) * 0.6);
    scene.fog.near = 6000;
    scene.fog.far = 12000;
    return;
  }
  if (inside) {
    // le soleil n'entre que par les vitraux ; la nuit, les lustres et les cierges éclairent la nef d'un jaune chaud
    sun.intensity *= 0.18;
    hemi.intensity = Math.max(hemi.intensity * 0.75, 0.62 * LEGACY_LIGHT);
    hemi.color.lerp(WARM, (1 - day) * 0.7);
    hemi.groundColor.lerp(WARM_GROUND, (1 - day) * 0.7);
  }
  scene.fog.near = inside ? 6000 : FOG.near;
  scene.fog.far = inside ? 12000 : FOG.far;
  if (!inside) return;
  const k = 0.35 + 0.65 * day;
  for (const m of [mClear, mLancet, mRose]) m.color.setScalar(k);
  mSpots.opacity = 0.45 * day;
}

export { updateDayNight };
