// Points de vue du script de captures (tools/captures/run.mjs). Module chargé dans la page par le serveur de dev :
// il partage donc les modules du jeu, sans que src/ ait besoin d'une porte d'entrée pour les tests.
import { S, K, cam, player } from '/src/core/state.js';
import { mulberry, setRandom } from '/src/core/utils.js';
import { setSetting } from '/src/core/settings.js';
import { respawnWorld } from '/src/game/update.js';
import { onVehicleChange, view } from '/src/game/view.js';
import { enterCar } from '/src/entities/player.js';
import { MODELS, makeCar } from '/src/entities/vehicles.js';
import { makePed } from '/src/entities/peds.js';
import { LOOKS } from '/src/systems/poi.js';
import { RC, WORLD } from '/src/world/layout.js';
import { RIVER_MID } from '/src/world/seine.js';
import { BOATS } from '/src/systems/boats.js';
import { debris, fireball, updParts } from '/src/systems/effects.js';
import { remotes } from '/src/net/client.js';
import { flocks } from '/src/systems/pigeons.js';
import { render } from '/src/render/render.js';
import { camLook, camera, renderer } from '/src/render/three/engine.js';
import { peopleReady } from '/src/render/three/crowd.js';
import { surfacesReady } from '/src/render/three/surfaces.js';
import { treesReady } from '/src/render/three/trees.js';
import { Object3D } from 'three';

const { PI } = Math;
/**
 * Un lieu : x, y du joueur, son cap a, la vue, et le nombre d'images de simulation jouées avant de figer.
 * car : modèle conduit (touche avancer enfoncée). low : sur un quai bas. eye, look : caméra libre [x, altitude, y].
 * stage : ce qu'on pose devant la caméra une fois la ville vidée de ses voitures et passants ; act : images où la
 * partie est arrêtée mais où l'on bouge soi-même ces personnages, [nombre, geste à chaque image].
 */
const MAIN = {
  rue: { x: 4624, y: 5330, a: -PI / 2, pitch: 0.02, foot: 'shoulder' },
  poursuite: { x: 4700, y: 3946, a: PI, car: 'clio', carView: 'chase', frames: 80 },
  quais: { x: 2436, y: 5642, a: 0.12, low: true, foot: 'shoulder' },
  notredame: { x: 5470, y: 5110, a: -0.05, pitch: -0.12, foot: 'far' },
  dessus: { x: 4640, y: 4740, a: 0, foot: 'top' },
};
const free = (eye, look, more) => ({ x: look[0] + 400, y: look[2], a: 0, eye, look, ...more });
/** Quatre angles d'une voiture posée au milieu de l'avenue. */
const around = (model, color) => {
  const x = 4300,
    y = 3920,
    k = Math.max(0.5, MODELS[model].l / 50), // recul selon la longueur
    stage = () => addCar(model, x, y, 0, color),
    view = (dx, h, dy) => free([x + dx * k, h * k, y + dy * k], [x, 9, y], { stage, fov: 38 });
  return {
    [model + '-avant']: view(68, 24, 52),
    [model + '-arriere']: view(-70, 26, -50),
    [model + '-profil']: view(0, 14, 88),
    [model + '-haut']: view(-40, 74, 40),
  };
};
/** Modèles posés en quinconce et vus de près, de l'avant puis de l'arrière. */
const VITRINES = {
  citadines: ['clio', 'twingo', 'r5', 'p206', 'sandero', 'deuxcv'],
  familiales: ['p308', 'bac', 'c5', 'espace', 'p3008', 'police'],
  sportives: ['gti205', 'cliors', 'golfgti', 'meganers', 'a110', 'm3'],
  prestige: ['rs6', 'p911', 'ferrari', 'lambo', 'chiron'],
  deuxroues: ['scooter', 'velib', 'mobylette', 'pm01', 'brough', 'voxan', 'lazareth'],
  fourgons: ['kangoo', 'trafic', 'master', 'crs', 'fourgon', 'raid'],
  camions: ['porteur', 'benne', 'bus'],
  armee: ['vab', 'leclerc', 'beton'],
};
const VUES = {
  deuxroues: [15, 9, 0.8],
  fourgons: [30, 24, 1.25],
  camions: [62, 30, 1.05, 60],
  armee: [48, 20, 1.3],
}; // écarts en x et y, recul, angle
const vitrine = (models, [gx, gy], zoom, fov = 34) => {
  const x = 4300,
    y = 3920,
    view = (a) =>
      free([x, 44 * zoom, y + 130 * zoom], [x, 6, y + 6], {
        fov,
        stage: () =>
          models.forEach((k, i) => {
            const row = i % 2;
            addCar(k, x + (i - (models.length - 1) / 2) * gx, y + (row ? gy : -gy), a + (row ? 0.15 : -0.15));
            Object.assign(S.cars.at(-1), { driver: true, lights: false });
          }),
      });
  return [view(PI / 2 - 0.7), view(-PI / 2 - 0.7)];
};
const SHOWS = Object.fromEntries(
  Object.entries(VITRINES).flatMap(([name, models]) => {
    const [front, back] = vitrine(
      models,
      VUES[name]?.slice(0, 2) || [27, 20],
      VUES[name]?.[2] || 1,
      VUES[name]?.[3],
    );
    return [
      [name, front],
      [name + '-dos', back],
    ];
  }),
);
/** Tout ce qui change l'aspect d'un véhicule : feux, sirène, épave, tuning, roulis, cabrage, roues lancées. */
const ETATS = [
  ['clio', { lights: true, brake: true, sig: 2, driver: true }],
  ['golfgti', { lights: true, beam: true, sig: -1, driver: true }],
  ['clio', { wreck: true }],
  ['police', { siren: true, lights: true, driver: true }],
  ['m3', { tuned: true, driver: true, wheelSteer: 0.5 }],
  ['deuxcv', { roll: 0.12, pitch: 0.05, driver: true }],
  ['pm01', { wheelie: 0.6, driver: true }],
  ['a110', { spinBlur: 1, driver: true }],
];
const etats = (a) =>
  free([4300, 50, 4060], [4300, 6, 3925], {
    fov: 38,
    stage: () => {
      S.time -= S.time % 40; // clignotants dans leur phase allumée
      ETATS.forEach(([k, state], i) => {
        addCar(k, 4300 + ((i % 4) - 1.5) * 44, 3920 + (i < 4 ? -30 : 36), a);
        Object.assign(S.cars.at(-1), { lights: false }, state);
      });
    },
  });
const TYPES = Object.keys(MODELS).filter((k) => !MODELS[k].body);
/** Portière du conducteur ouverte, en quinconce : autos, puis utilitaires, blindés et bus (qui s'ouvre à droite). */
const portieres = (models, [gx, gy], fov) =>
  free([4300, fov, 4050], [4300, 8, 3922], {
    fov,
    stage: () =>
      models.forEach((k, i) => {
        const a = (i % 2 ? PI + 0.55 : PI - 0.45) + (k === 'bus' ? PI - 0.3 : 0);
        addCar(
          k,
          4300 + (i - (models.length - 1) / 2) * gx - (k === 'bus' ? 34 : 0),
          3920 + (i % 2 ? gy : -gy),
          a,
        );
        Object.assign(S.cars.at(-1), { doorShown: 1, lights: false });
      }),
  });
/** Une portière de près, sous quatre angles ; more : autre état du véhicule. */
const doorViews = (model, more = {}, name = 'porte') => {
  const x = 4300,
    y = 3920,
    { l, w, bh } = MODELS[model],
    ahead = MODELS[model].body && !MODELS[model].army ? l / 2 - 20 : 0,
    h = MODELS[model].body && bh > 24 ? 20 : 10,
    k = bh > 24 ? 1.35 : 1,
    side = model === 'bus' ? 1 : -1,
    stage = () => {
      addCar(model, x, y, 0);
      Object.assign(S.cars.at(-1), { doorShown: 1, lights: false }, more);
    },
    view = (dx, up, dy) =>
      free(
        [x + ahead + dx * k, h + up * k, y + side * (w / 2 + dy * k)],
        [x + ahead, h, y + side * w * 0.4],
        {
          stage,
          fov: MODELS[model].body ? 40 : 30,
        },
      );
  return {
    [`${model}-${name}`]: view(-44, 16, 44),
    [`${model}-${name}-face`]: view(-2, 6, 62),
    [`${model}-${name}-avant`]: view(48, 16, 40),
    [`${model}-${name}-haut`]: view(-16, 46, 30),
  };
};
const DETAILS = {
  portieres: portieres(['clio', 'twingo', 'p911', 'deuxcv', 'lambo', 'police'], [29, 24], 48),
  'portieres-utilitaires': portieres(['bus', 'kangoo', 'vab', 'raid', 'porteur'], [44, 32], 66),
  facade: free([4640, 24, 5150], [4608, 34, 5080], { fov: 60 }),
  'facade-loin': free([4688, 60, 6200], [4640, 130, 4800], { fov: 40 }),
  vitrine: free([4650, 26, 5120], [4560, 28, 5060], { fov: 60 }),
  fenetre: free([4640, 116, 5085], [4560, 116, 5060], { fov: 55 }),
  faubourg: free([4690, 40, 2250], [4630, 110, 1800], { fov: 60 }),
  etoile: free([3400, 50, 3960], [2384, 130, 3920], { fov: 50 }),
  cite: free([1900, 110, 960], [1960, 130, 500], { fov: 65 }),
  pavillons: free([1080, 50, 850], [1250, 20, 500], { fov: 55 }),
  police: free([4700, 50, 2900], [4500, 70, 2700], { fov: 65 }),
  usine: free([5700, 90, 860], [5850, 30, 450], { fov: 60 }),
  studio: free([1909, 45, 3190], [1935, 35, 3032], { fov: 70 }),
  mitoyen: free([6700, 420, 3900], [6440, 250, 3690], { fov: 60 }),
  mall: free([8020, 45, 640], [8180, 45, 440], { fov: 65 }),
  chaillot: free([3536, 60, 4640], [3536, 80, 5100], { fov: 65 }),
  cathedrale: free([5520, 60, 5130], [5760, 120, 5070], { fov: 65 }),
  chevet: free([6250, 120, 5400], [5950, 110, 5080], { fov: 55 }),
  portail: free([5640, 26, 5095], [5760, 42, 5070], { fov: 65 }),
  arc: free([2640, 50, 4080], [2400, 140, 3920], { fov: 65 }),
  louvre: free([5072, 34, 5420], [5072, 78, 5100], { fov: 62 }),
  'louvre-pyramide': free([4990, 24, 5262], [5080, 46, 5090], { fov: 65 }),
  'louvre-haut': free([5290, 420, 5640], [5072, 60, 5060], { fov: 50 }),
  'louvre-quai': free([4760, 40, 5560], [5060, 90, 5200], { fov: 60 }),
  'louvre-rue': free([4690, 30, 4720], [4830, 80, 4960], { fov: 65 }),
  'louvre-facade': free([5040, 60, 5010], [4990, 78, 4900], { fov: 60 }),
  'louvre-bassin': free([5150, 26, 5206], [5150, 8, 5150], { fov: 60 }),
  'louvre-roi': free([4950, 40, 5310], [4972, 40, 5248], { fov: 55 }),
  'louvre-loin': free([4700, 60, 6240], [5040, 90, 5200], { fov: 42 }),
  toits: free([4688, 420, 5500], [4400, 180, 5000], { fov: 50 }),
  appartement: { x: 13376 + 60, y: 13376 + 60, a: 0.6, pitch: 0.05, foot: 'far' },
  'louvre-hall': free([13376 + 400, 44, 8600 + 100], [13376 + 150, 64, 8600 - 10], { fov: 75 }),
  'louvre-arrivee': { x: 13376 + 262, y: 8600, a: 0, pitch: 0, foot: 'far' },
  'louvre-galerie': { x: 13376 + 640, y: 8600 + 30, a: 0, pitch: -0.05, foot: 'far' },
  'louvre-joconde': { x: 13376 + 1090, y: 8600 - 214, a: -Math.PI / 2, pitch: 0.02, foot: 'shoulder' },
  'louvre-dessus': { x: 13376 + 1090, y: 8600 - 200, a: 0, foot: 'top' },
  'louvre-noces': free([13376 + 1180, 44, 8600 - 160], [13376 + 920, 58, 8600 - 250], { fov: 62 }),
  'louvre-statues': free([13376 + 670, 40, 8600 + 34], [13376 + 730, 40, 8600], { fov: 60 }),
  'louvre-tableau': free([13376 + 1090, 34, 8600 - 262], [13376 + 1090, 34, 8600 - 304], { fov: 50 }),
  'louvre-couloir': { x: 13376 + 1500, y: 8600 - 140, a: 0, pitch: 0.05, foot: 'shoulder' },
  'louvre-reserve': { x: 13376 + 1448, y: 8600 - 222, a: -Math.PI / 2, pitch: 0.1, foot: 'far' },
  nef: { x: WORLD + 4000 + 300, y: WORLD / 2, a: 0, pitch: -0.15, foot: 'far' },
  metro: free([2884, 32, 3112], [2934, 22, 3041], { fov: 55 }),
  // mobilier et arbres de près
  lampadaire: free([3700, 40, 3780], [3772, 40, 3724], { fov: 60 }),
  lanterne: free([3576, 66, 3752], [3617, 72, 3724], { fov: 40 }),
  morris: free([6186, 30, 3560], [6134, 26, 3532], { fov: 50 }),
  wallace: free([5722, 24, 3868], [5686, 18, 3830], { fov: 45 }),
  banc: free([3562, 20, 3748], [3532, 6, 3700], { fov: 45 }),
  terrasse: free([5016, 24, 3978], [4998, 8, 4031], { fov: 50 }),
  kiosque: free([4722, 28, 3414], [4778, 18, 3382], { fov: 50 }),
  poubelle: free([5240, 18, 3092], [5228, 7, 3062], { fov: 40 }),
  platane: free([4580, 26, 5262], [4602, 50, 5190], { fov: 60 }),
  guinguette: free([2460, -30, 5690], [2400, -38, 5600], { fov: 60 }),
  plage: free([2010, -34, 5670], [1960, -46, 5590], { fov: 55 }),
  velos: free([2650, -42, 5630], [2622, -54, 5589], { fov: 50 }),
  peniche: free([5010, -20, 5830], [5090, -56, 5700], { fov: 55 }),
  bouquiniste: free([4010, 22, 5538], [3970, 14, 5572], { fov: 55 }),
  bassin: free([6500, 46, 2660], [6608, 12, 2768], { fov: 50 }),
  colonne: free([3440, 40, 3560], [3536, 62, 3481], { fov: 60 }),
  trocadero: free([3420, 34, 5100], [3536, 16, 5210], { fov: 55 }),
  aigle: free([3480, 34, 5500], [3440, 26, 5562], { fov: 55 }),
  pont: free([3560, 34, 5600], [3440, 30, 5760], { fov: 60 }),
  potelets: free([2350, 24, 2440], [2312, 8, 2473], { fov: 50 }),
  mats: free([2150, 40, 1450], [2560, 30, 1386], { fov: 60 }),
  eiffel: free([3536, 30, 7060], [3536, 250, 6608], { fov: 75 }),
  'rond-point': free([RC(6) - 50, 34, RC(4) + 50], [RC(6), 2, RC(4)], { fov: 45 }),
  radar: free([4960, 34, 1360], [5060, 26, 1386], { fov: 45 }),
  bonneteau: free([4760, 24, 1960], [4784, 6, 1939], { fov: 45 }),
  bateau: free([4240, -20, 5668], [4420, -58, 5760], { fov: 55, stage: () => sail('mouche', 4420) }),
  fret: free([4240, -20, 5668], [4420, -58, 5760], { fov: 55, stage: () => sail('peniche', 4420) }),
  pigeons: free([3560, 12, 3420], [3536, 3, 3400], {
    fov: 45,
    stage: () => {
      flocks.length = 0;
      for (const flying of [false, true])
        flocks.push({
          x: 3536,
          y: 3400,
          flying,
          birds: Array.from({ length: 7 }, (_, i) => ({
            x: 3524 + i * 5,
            y: 3396 + (i % 3) * 5 - flying * 12,
            z: flying * (9 + i),
            t: i * 7,
            a: 0.4 + i,
          })),
        });
    },
  }),
  debris: free([3800, 24, 3930], [3780, 3, 3900], {
    fov: 50,
    stage: () => {
      for (const [i, type] of ['lamp', 'banc', 'poubelle', 'kiosque', 'morris'].entries())
        debris(type, 3760 + i * 12, 3900, 0, 0);
      for (const d of S.debris) d.z = d.sy / 2;
    },
  }),
  effets: free([3760, 40, 4030], [3760, 20, 3900], {
    fov: 78,
    stage: () => {
      S.gas.length = S.skids.length = 0;
      S.gas.push({ x: 3850, y: 3900, z: 0, r: 60, life: 300 });
      fireball(3750, 3900, 100, 12);
      updParts(14);
      for (let i = 0; i < 90; i++) {
        const k = i / 90;
        S.parts.push({
          x: 3650 + (i % 7) * 2,
          y: 3900,
          life: 70 * k + 1,
          max: 70,
          size: 8 + 9 * (1 - k),
          type: 'smoke',
        });
        if (i % 2)
          S.parts.push({ x: 3700 + (i % 9), y: 3950, life: 80 * k + 1, max: 80, size: 13, type: 'tire' });
        S.skids.push([3650 + i * 2, 3950 + k * k * 40, 3652 + i * 2, 3950 + (k + 1 / 90) ** 2 * 40]);
      }
      S.parts.push({ x: 3790, y: 3960, z: 18, life: 4, max: 4, size: 9, type: 'muzzle' });
    },
  }),
  manif: { x: 3300, y: 3100, a: 0.35, foot: 'far' },
  modeles: free([4200, 190, 4110], [4200, 0, 3925], {
    fov: 62,
    stage: () =>
      TYPES.forEach((k, i) =>
        addCar(k, 4025 + (i % 7) * 58, 3840 + Math.floor(i / 7) * 46, i % 2 ? PI / 2 : -PI / 2),
      ),
  }),
  utilitaires: free([4200, 130, 4120], [4200, 10, 3900], {
    fov: 60,
    stage: () =>
      Object.keys(MODELS)
        .filter((k) => MODELS[k].body)
        .forEach((k, i) => addCar(k, 4060 + (i % 4) * 95, 3850 + Math.floor(i / 4) * 70, 0.5)),
  }),
  ...around('clio', '#c8102e'),
  ...SHOWS,
  etats: etats(PI / 2 - 0.5),
  'etats-dos': etats(-PI / 2 - 0.5),
  personnages: free([4300, 26, 3990], [4300, 14, 3920], {
    fov: 50,
    stage: () =>
      ['civ', 'civ', 'civ', 'civ', 'manif', 'crs', 'cop', 'raid', 'mil'].forEach((t, i) =>
        addPed(t, 4244 + i * 14, 3925, PI / 2 + (i - 4) * 0.12),
      ),
    act: [30, () => {}],
  }),
  // les tenues du joueur
  tenues: free([4300, 20, 3972], [4300, 13, 3920], {
    fov: 45,
    stage: () =>
      Object.values(LOOKS).forEach((l, i) =>
        addPed('player', 4276 + i * 12, 3925, PI / 2 - (i - 2) * 0.15, { ...l, skin: '#f1c9a5', size: 1 }),
      ),
    act: [30, () => {}],
  }),
  passants: free([4300, 24, 3990], [4300, 13, 3930], {
    fov: 50,
    stage: () => {
      for (let i = 0; i < 24; i++)
        addPed('civ', 4256 + (i % 8) * 12 + (i >> 3) * 4, 3935 - (i >> 3) * 16, PI / 2);
    },
    act: [30, () => {}],
  }),
  visage: free([4300, 22.5, 3938], [4300, 21.6, 3925], {
    fov: 40,
    stage: () => {
      addPed('player', 4300, 3925, PI / 2, { ...LOOKS.mariniere, skin: '#f1c9a5', size: 1 });
      addPed('civ', 4295, 3922, PI / 2);
      addPed('civ', 4305, 3922, PI / 2);
    },
    act: [30, () => {}],
  }),
  // la même allure à six instants
  ...Object.fromEntries(
    [
      ['pas', 33],
      ['course', 126],
      ['sprint', 198],
    ].map(([name, speed]) => [
      name,
      free([4300, 12, 4000], [4300, 11, 3920], {
        fov: 50,
        stage: () => {
          for (let i = 0; i < 6; i++) addPed('player', 4240, 3925, 0, { ...LOOKS.mariniere, size: 1 });
        },
        act: [
          90,
          (i) =>
            S.peds.forEach((p, k) => {
              p.moving = i > k * 5;
              p.x = 4252 + 18 * k + (speed / 60) * (Math.max(0, i - k * 5) - 90 + k * 5);
            }),
        ],
      }),
    ]),
  ),
  visee: free([4310, 22, 3985], [4304, 12, 3925], {
    fov: 45,
    stage: () =>
      [
        ['cop', {}],
        ['raid', {}],
        ['mil', { rocket: false }],
        ['mil', { rocket: true }],
      ].forEach(([t, o], i) => addPed(t, 4272 + i * 18, 3925, 0.5, { ...o, aim: true, size: 1 })),
    act: [40, () => {}],
  }),
  // de dos : inscriptions, sacs, écharpes et capuches
  dos: free([4300, 24, 3975], [4300, 13, 3930], {
    fov: 50,
    stage: () => {
      for (let i = 0; i < 16; i++) addPed('manif', 4258 + (i % 8) * 12, 3935 - (i >> 3) * 16, -PI / 2);
    },
    act: [30, () => {}],
  }),
  gestes: free([4300, 20, 3985], [4300, 9, 3925], {
    fov: 45,
    stage: () =>
      ['cower', 'cower', 'sit', 'sit', 'walk'].forEach((state, i) =>
        addPed('civ', 4272 + i * 14, 3925, 0.6, { state, acc: null, flinch: i === 4 ? 9 : 0 }),
      ),
    act: [60, () => {}],
  }),
  chute: free([4300, 40, 3990], [4300, 6, 3925], {
    fov: 48,
    stage: () => [4, 12, 24, 70].forEach((_, i) => addPed('civ', 4264 + i * 24, 3925, 1.2)),
    act: [80, (i) => S.peds.forEach((p, k) => (p.state = i >= 80 - [6, 16, 28, 75][k] ? 'knock' : 'walk'))],
  }),
};
/**
 * Un même geste du joueur à plusieurs instants : at, les images écoulées depuis le début du geste ; play(view, t),
 * ce qui change ; walk, sa vitesse. Ce sont de faux joueurs en ligne, dessinés comme le nôtre.
 */
const instants = (at, play, { a = PI / 2 - 0.6, walk = 0, gap = 16 } = {}) => {
  const cast = at.map((_, i) => ({ look: { ...LOOKS.mariniere, type: 'player', skin: '#f1c9a5' }, i })),
    x0 = (i) => 4300 + (i - (at.length - 1) / 2) * gap,
    n = 60 + Math.max(...at);
  return free([4300, 24, 3925 + at.length * gap * 0.75], [4300, 13, 3925], {
    fov: 50,
    stage: () => {
      remotes.delete = () => false; // inconnus du serveur, ils seraient retirés à chaque image
      for (const r of cast) {
        r.track = { sample: () => null };
        r.view = { x: x0(r.i), y: 3925, a, z: 0, weapon: 'fists', moving: walk > 0 };
        remotes.set('capture' + r.i, r);
      }
    },
    act: [
      n,
      (k) =>
        cast.forEach((r) => {
          const t = k - (n - 1 - at[r.i]);
          r.view.x = x0(r.i) + ((k - n + 1) * walk * Math.cos(a)) / 60;
          r.view.y = 3925 + ((k - n + 1) * walk * Math.sin(a)) / 60;
          play(r.view, t, r);
        }),
    ],
  });
};
const hop = (v, t, r) => {
  v.z = t <= 0 ? 0 : t < 15.5 ? 2.57 * t - 0.083 * t * t : Math.max(0, 20 - 0.125 * (t - 15.5) ** 2);
  r.air = t > 0 && v.z > 0;
};
const punch = (v, t) => (v.act = t < 0 ? 0 : 1 + Math.floor(t / 20));
Object.assign(DETAILS, {
  saut: instants([2, 8, 15, 24, 29, 33, 40, 55], hop),
  'saut-course': instants([2, 8, 15, 24, 29, 33, 40, 55], hop, { a: 0, walk: 126, gap: 18 }),
  poings: instants([1, 4, 10, 22, 26, 42, 62, 66, 72, 100], punch, { a: 0.5 }),
  'poings-marche': instants([4, 22, 42, 66], punch, { a: 0.5, walk: 60 }),
  encaisse: instants(
    [4, 10, 4, 10, 4, 10, 4, 10],
    (v, t, r) => {
      const s = (r.i >> 1) * 2 * (PI / 4);
      r.push = [Math.cos(s), Math.sin(s)];
      r.hitT = t < 0 ? 0 : Math.max(0, 14 - t);
    },
    { a: 0.5 },
  ),
  porte: instants([4, 10, 18, 28], (v, t) => (v.door = +(t >= 0))),
  ramasse: instants([4, 8, 13, 20], (v, t) => (v.pick = +(t >= 0))),
  'ramasse-course': instants([4, 8, 13, 20], (v, t) => (v.pick = +(t >= 0)), { a: 0, walk: 126 }),
  elan: instants(
    [3, 8, 16, 40],
    (v, t, r) => {
      v.x = 4300 + (r.i - 1.5) * 24 + (t > 0 ? t * 3.3 - 40 : -40);
      v.y = 3925;
      v.moving = t > 0;
    },
    { a: 0 },
  ),
  arret: instants(
    [2, 6, 12, 30],
    (v, t, r) => {
      v.x = 4300 + (r.i - 1.5) * 24 + Math.min(0, t) * 3.3;
      v.y = 3925;
      v.moving = t < 0;
    },
    { a: 0 },
  ),
});
const PLACES = { ...MAIN, ...DETAILS };
/** Fait passer un bateau de ce type à l'abscisse x, côté rive nord. */
function sail(kind, x) {
  Object.assign(
    BOATS.find((b) => b.kind === kind),
    { x, y: RIVER_MID - 70 },
  );
}
// les quatre angles de n'importe quel modèle, à demander par leur nom (--places=twingo-avant) : pas dans « tout »
for (const k in MODELS)
  Object.entries({
    ...around(k),
    ...doorViews(k),
    ...doorViews(k, { driver: true, doorShown: 0.5 }, 'demi'),
  }).forEach(([name, place]) => {
    if (!PLACES[name]) Object.defineProperty(PLACES, name, { value: place, enumerable: false });
  });
function addPed(type, x, y, a, more) {
  const p = makePed(type === 'player' ? 'civ' : type, x, y);
  if (type === 'player') Object.assign(p, { baguette: false, acc: null, stripes: false, hat: null });
  S.peds.push(Object.assign(p, { type, a, moving: false }, more));
}
function addCar(model, x, y, a, color) {
  S.cars.push(Object.assign(makeCar(model, x, y, a, color), { parked: true }));
}
const HOURS = ['11h', '19h30', '23h'];
/** '17h30' -> 17.5 */
const clockOf = (hour) => {
  const [h, m] = hour.split('h');
  return +h + (+m || 0) / 60;
};

/** Place le joueur, repeuple la ville avec une graine fixe, joue quelques images puis fige la partie. */
async function setup(name, step) {
  await Promise.all([surfacesReady, treesReady, peopleReady]);
  const p = PLACES[name];
  setSetting('footView', p.foot || 'shoulder');
  setSetting('carView', p.carView || 'chase');
  setSetting('shake', false);
  setRandom(mulberry(1789));
  player.x = cam.x = p.x;
  player.y = cam.y = p.y;
  player.a = view.yaw = p.a;
  player.low = !!p.low;
  view.pitch = p.pitch ?? 0.2;
  S.clock = 11;
  for (const k of ['cars', 'peds', 'pickups', 'parts', 'parking', 'texts']) S[k].length = 0;
  respawnWorld();
  S.running = true;
  if (p.car) {
    const c = makeCar(p.car, p.x, p.y, p.a, '#c8102e');
    S.cars = S.cars.filter((o) => Math.hypot(o.x - p.x, o.y - p.y) > 200);
    S.cars.push(c);
    enterCar(player, c);
    onVehicleChange();
    K.KeyW = true;
  }
  if (p.stage) S.cars.length = S.peds.length = 0;
  p.stage?.();
  step(p.stage ? 0 : (p.frames ?? 60));
  K.KeyW = false;
  S.paused = true; // la simulation s'arrête, le rendu continue
  if (p.eye) {
    freeCamera(p);
    // sinon le joueur, resté derrière un monument, ferait ajourer les murs : on mesurerait un autre rendu
    if (!p.stage && !p.act) Object.assign(player, behind(p));
  }
  for (let i = 0; i < (p.act?.[0] ?? 0); i++) {
    p.act[1](i);
    S.time++;
    step(1);
  }
}

/** Juste derrière la caméra libre : hors champ, rien entre elle et lui. */
function behind({ eye, look }) {
  const dx = eye[0] - look[0],
    dy = eye[2] - look[2],
    k = 40 / (Math.hypot(dx, dy) || 1);
  return { x: eye[0] + dx * k, y: eye[2] + dy * k };
}

/** Caméra libre : cam3D finit par orienter la caméra vers sa cible, on la déplace à ce moment-là. */
function freeCamera({ eye, look, fov = 50 }) {
  camera.lookAt = function () {
    this.position.set(...eye);
    this.fov = fov;
    this.updateProjectionMatrix();
    camLook.set(look[0], 0, look[2]); // les ombres et les objets visibles suivent
    Object3D.prototype.lookAt.call(this, ...look);
  };
}

/** Règle l'heure et dessine assez d'images pour que les ombres et les reflets soient à jour. */
function show(name, hour, step) {
  S.clock = clockOf(hour);
  if (PLACES[name].eye) freeCamera(PLACES[name]);
  step(6);
}

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
/**
 * Mesure le rendu figé. Les images s'enchaînent sans attendre l'écran : sinon le GPU baisse sa fréquence et
 * les temps changent d'un lancement à l'autre.
 */
async function measure(frames = 90) {
  const gl = renderer.getContext(),
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    queries = [],
    cpu = [],
    px = new Uint8Array(4);
  const breathe = () =>
    new Promise((ok) => {
      const c = new MessageChannel();
      c.port1.onmessage = ok;
      c.port2.postMessage(0);
    });
  let calls = 0,
    triangles = 0,
    t0 = 0;
  for (let i = -20; i < frames; i++) {
    if (i === 0) t0 = window.realNow();
    const a = window.realNow(),
      q = ext && i >= 0 && gl.createQuery();
    if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    render();
    if (q) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      queries.push(q);
    }
    if (i >= 0) cpu.push(window.realNow() - a);
    calls = Math.max(calls, renderer.info.render.calls);
    triangles = Math.max(triangles, renderer.info.render.triangles);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // attend la fin du dessin
    await breathe();
  }
  const total = (window.realNow() - t0) / frames,
    gpu = [];
  for (const q of queries) {
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await breathe();
    gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  }
  return {
    fps: +(1000 / total).toFixed(0),
    cpu: +median(cpu).toFixed(2),
    gpu: gpu.length ? +median(gpu).toFixed(2) : null,
    calls,
    ktri: Math.round(triangles / 1000),
    programs: renderer.info.programs.length,
    textures: renderer.info.memory.textures,
    geometries: renderer.info.memory.geometries,
  };
}

export { HOURS, MAIN, PLACES, measure, setup, show };
