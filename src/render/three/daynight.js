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
import { SUN_DIR, camera, hemi, renderer, scene, sun } from './engine.js';
import { beginLamps, drawLamps, putLamp } from './lampLight.js';
import { louvreCeilings, ndVaults } from './city3d.js';
import { shopLights } from './facades.js';
import { lightWindows } from './facadeMaterial.js';
import { lightLandmarks } from './landmarks3d.js';
import { lightPalace } from './palace3d.js';
import { lightMuseum } from './louvre3d.js';
import { mClear, mLancet, mRose, mSpots } from './notredame3d.js';
import { H, inCathedral } from '../../world/notredame.js';
import { ROOMS, inLouvre, roomAt } from '../../world/louvre.js';
import { setSky } from './sky.js';
import { bridgeLamps } from './props3d.js';
import { lightKit } from './kit.js';
import { ringLamps } from './streetDecor.js';

// [jour, crépuscule, nuit] : couleur, puis intensité (1 = le blanc de l'écran avant le tone mapping)
const PAL = Object.fromEntries(
  Object.entries({
    zenith: [
      ['#5a88bd', 0.6],
      ['#4a5c96', 0.4],
      ['#1a2030', 0.7],
    ],
    horizon: [
      ['#c3d8ea', 0.85],
      ['#f2a878', 0.75],
      ['#4a4252', 0.55],
    ],
    // ce que la rue renvoie vers le haut : de la pierre et du bitume éclairés
    ground: [
      ['#b3a48c', 0.55],
      ['#8a6f60', 0.3],
      ['#4a4038', 0.5],
    ],
    disc: [
      ['#fff1d6', 1],
      ['#ffb36b', 1],
      ['#c8d4ff', 0.3],
    ],
    cloud: [
      ['#f4f7fb', 1.1],
      ['#e8b8a8', 0.7],
      ['#1c2438', 0.6],
    ],
    light: [
      ['#fff0d8', 6.5],
      ['#ff9f60', 3],
      ['#b9c2dc', 0.8],
    ],
    hemiSky: [
      ['#c9dcf5', 0],
      ['#b79ab0', 0.25],
      ['#a9aec4', 1.5],
    ],
    hemiGround: [
      ['#7d705c', 0],
      ['#8a6a55', 0.25],
      ['#7c6a5e', 1.1],
    ],
  }).map(([k, v]) => [k, v.map(([c, gain]) => new T.Color(c).multiplyScalar(gain))]),
);
const OUT = Object.fromEntries(Object.keys(PAL).map((k) => [k, new T.Color()]));
/** Palette de l'instant : day et dusk de systems/daynight.js. */
function palette(day, dusk) {
  for (const [k, [d, u, n]] of Object.entries(PAL))
    OUT[k]
      .copy(n)
      .lerp(d, day)
      .lerp(u, dusk * 0.8);
  return OUT;
}

// ce que les lampes éclairent (lampLight.js) ; h : altitude du sol éclairé, r : rayon de la tache
const lamps = [
  ...[...PROPS, ...STREET_PROPS]
    .filter((p) => p.type === 'lamp')
    .map((p) => ({ x: p.x, y: p.y, h: 0, r: 230 })),
  ...[...bridgeLamps, ...ringLamps].map(([x, y]) => ({ x, y, h: 0, r: 230 })),
  ...SPOTS.filter((s) => s.type === 'lanterne').map((s) => ({
    x: s.x,
    y: fromWall(s.bank, 34),
    h: LOW_Y,
    r: 190,
  })),
  // sous les guirlandes des guinguettes et des péniches
  ...GUINGUETTES.flatMap((g) =>
    g.barge
      ? [40, 110].map((d) => ({ x: g.barge.x0 + d, y: g.dy, h: LOW_Y, r: 150 }))
      : [-90, -30, 30, 90].map((d) => ({ x: g.x + d, y: fromWall(g.bank, 34), h: LOW_Y, r: 150 })),
  ),
  ...BARGES.filter((b) => b.kind !== 'bar').map((b) => ({
    x: b.x1 - 80,
    y: (b.y0 + b.y1) / 2,
    h: LOW_Y,
    r: 100,
  })),
];
const MAX_BEAMS = 40;
const LAMP_COL = new T.Color(1, 0.7, 0.4),
  SHOP_COL = new T.Color(1, 0.76, 0.48),
  HEAD_COL = new T.Color(1, 0.96, 0.82);
let lastT = 0;
/** Phares d'une voiture : tache allongée devant le capot, plus longue en pleins phares. */
function beam(c, k) {
  const hi = c.beam,
    ahead = hi ? 270 : 150,
    fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  const x = c.x + fx * ahead,
    y = c.y + fy * ahead;
  // en bas (tranchée du périph, quai bas), les phares éclairent la chaussée du dessous, pas le pont
  putLamp(
    x,
    y,
    c.low ? groundY(x, y, true) : 0,
    hi ? 150 : 120,
    hi ? 380 : 230,
    Math.PI / 2 - c.a,
    HEAD_COL,
    k * 6,
  );
}

function updateDayNight() {
  const { day, dusk, dir } = daylight(S.clock),
    night = 1 - day;
  SUN_DIR.set(...dir);
  const pal = palette(day, dusk);
  const skyK = setSky(pal, night, S.clock);
  sun.color.copy(pal.light);
  hemi.color.copy(pal.hemiSky); // la nuit reste jouable : on distingue les passants
  hemi.groundColor.copy(pal.hemiGround);
  sun.intensity = hemi.intensity = 1;
  scene.environmentIntensity = 1.3 * skyK; // le ciel vu entre les nuages ne suffit pas à déboucher les ombres
  lightWindows(night);
  lightLandmarks(night);
  lightPalace(night);
  lightKit(Math.min(1, night * 1.6)); // allumés dès le crépuscule
  // la nuit, l'ombre de la lune ne se voit presque pas : on économise tout le rendu des ombres
  sun.shadow.intensity = Math.min(1, day * 1.5);
  interior(day);
  const lit = night > 0.02,
    cx = camera.position.x,
    cz = camera.position.z;
  beginLamps(cx, cz);
  if (lit) {
    for (const p of lamps) putLamp(p.x, p.y, p.h, p.r, p.r, 0, LAMP_COL, night * 1.9);
    for (const p of shopLights) putLamp(p.x, p.y, 0, 58, 34, -p.a, SHOP_COL, night * 2.6);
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
    const r = f.r * (1.3 - 0.3 * k) * 1.6;
    putLamp(f.x, f.y, f.z, r, r, 0, f.col, k * f.k * 9);
  }
  for (let i = FLASHES.length - 1; i >= 0; i--) if (FLASHES[i].life <= 0) FLASHES.splice(i, 1);
  drawLamps(renderer);
}

const FOG = { near: scene.fog.near, far: scene.fog.far },
  DAYLIGHT = new T.Color('#e4e6e6'),
  WARM = new T.Color('#ffcf94'),
  WARM_GROUND = new T.Color('#8a6a48');
/** Dedans, le ciel n'éclaire presque plus : soleil réduit à `sunK`, lampes d'intensité `level`, chaudes selon `warm`. */
function indoors(sunK, level, warm) {
  sun.intensity = sunK;
  scene.environmentIntensity = 0.12;
  hemi.intensity = level;
  hemi.color.copy(DAYLIGHT).lerp(WARM, warm);
  hemi.groundColor.copy(DAYLIGHT).multiplyScalar(0.6).lerp(WARM_GROUND, warm);
}
/** Lumière et brume des intérieurs : la nef de Notre-Dame et la Grande Galerie ne doivent pas se perdre au loin. */
function interior(day) {
  const { x, y, z } = camera.position,
    inside = inCathedral(x, z),
    home = inHome(cam.x, cam.y);
  ndVaults.visible = inside && y < H.vault;
  const museum = inLouvre(x, z);
  louvreCeilings.visible = museum && y < ROOMS.hall.h - 4;
  if (museum) {
    // le soleil passe par la pyramide et éclaire vraiment le hall ; ailleurs, le plafond l'arrête. Vue de dessus, il
    // n'y a plus de plafond, donc pas de soleil
    const room = roomAt(cam.x, cam.y);
    if (ROOMS[room]?.staff) indoors(0, 2, 0.1);
    else
      indoors(
        louvreCeilings.visible ? day : 0,
        room === 'hall' ? 1.5 + 0.4 * day : 2.2 + 0.7 * day,
        0.6 - day * 0.5,
      );
    lightMuseum(day);
    scene.fog.near = 6000;
    scene.fog.far = 12000;
    return;
  }
  if (home) {
    // appartement : un peu de jour par les fenêtres, et les lampes allumées le soir
    indoors(0.3, 1.5 + 0.3 * day, 0.75 - day * 0.6);
    scene.fog.near = 6000;
    scene.fog.far = 12000;
    return;
  }
  // le soleil n'entre que par les vitraux ; la nuit, les lustres et les cierges éclairent la nef d'un jaune chaud
  if (inside) indoors(0.18, 0.75 + 0.45 * day, 0.7 - day * 0.6);
  scene.fog.near = inside ? 6000 : FOG.near;
  scene.fog.far = inside ? 12000 : FOG.far;
  if (!inside) return;
  const k = 0.35 + 0.65 * day;
  for (const m of [mClear, mLancet, mRose]) m.color.setScalar(k);
  mSpots.opacity = 0.45 * day;
}

export { updateDayNight };
