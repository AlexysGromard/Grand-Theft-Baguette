// Modèles de voitures, physique, collisions, dégâts et trafic.
import { emit } from '../core/events.js';
import { sfxDriver, sfxFor, sfxNear } from '../core/sfx.js';
import { S, cam, nextId, viewR } from '../core/state.js';
import { angDiff, clamp, hyp, PI, pick, rand, ri, rnd, shade } from '../core/utils.js';
import { STEERING, carPhysics, smoothInput, updEngine } from './carPhysics.js';
import { drunkLevel, wobble } from '../systems/drunk.js';
import { daylight, sundayJam } from '../systems/daynight.js';
import { hitPed, makePed, say, witnessBlast } from './peds.js';
import { addWanted, hurtPlayer } from './player.js';
import { deploy, updCopCar } from './police.js';
import { toast } from '../game/objectives.js';
import { debris, lightFlash, popText, sparks } from '../systems/effects.js';
import { PROPS, TOUGH, canBreak, propRadius } from '../world/props.js';
import { closestOnSeg, collideCircle, nearestBlock } from '../world/city.js';
import { ANG, DX, DY, KMH, LANE, NB, RC, RING } from '../world/layout.js';
import { ETOILE, ETOILE_C, RING_R, RO, circleEntry, exitPoint, ringPos } from '../world/etoile.js';
import { LANES, ringNearest, ringPoint } from '../world/periph.js';
import { roadOpen } from '../world/roads.js';

/* ================= VÉHICULES ================= */
// mass : poids en tonnes (chocs entre véhicules, mobilier renversé). tier : gamme des voitures ;
// cat : utilitaires et poids lourds, rangés à part chez le concessionnaire. body : silhouette (van, truck, tipper, bus).
const MODELS = {
  clio: {
    tier: 1,
    price: 900,
    name: 'Renault Clio',
    nick: 'la Clio de ta tante',
    l: 36,
    w: 19,
    acc: 0.16,
    kmh: 105,
    turn: 0.052,
    grip: 0.2,
    mass: 1.2,
    sound: 'city',
    colors: ['#c8102e', '#f2f2f2', '#1d3c78', '#7a7f87', '#2b2b2b', '#e3a21a'],
  },
  twingo: {
    tier: 1,
    price: 600,
    name: 'Renault Twingo',
    nick: 'petite mais vaillante',
    l: 31,
    w: 18,
    acc: 0.13,
    kmh: 90,
    turn: 0.06,
    grip: 0.22,
    mass: 1,
    sound: 'small',
    round: 8,
    colors: ['#3fa7d6', '#f4d35e', '#ee6c4d', '#6ab04c', '#c44569'],
  },
  r5: {
    tier: 2,
    price: 2200,
    name: 'Renault 5',
    nick: 'le retour de la légende',
    l: 34,
    w: 19,
    acc: 0.19,
    kmh: 125,
    turn: 0.055,
    grip: 0.21,
    mass: 1.4,
    sound: 'electric',
    colors: ['#f2c14e', '#5b8c5a', '#e0e0e0', '#2d6cdf'],
  },
  p206: {
    tier: 1,
    price: 800,
    name: 'Peugeot 206',
    nick: 'avec le spoiler tuning',
    l: 36,
    w: 19,
    acc: 0.15,
    kmh: 105,
    turn: 0.053,
    grip: 0.19,
    mass: 1,
    sound: 'city',
    spoiler: true,
    colors: ['#151515', '#c0c0c0', '#0a5bd3', '#b30000'],
  },
  p308: {
    tier: 2,
    price: 1800,
    name: 'Peugeot 308',
    nick: 'la caisse du commercial',
    l: 40,
    w: 20,
    acc: 0.17,
    kmh: 125,
    turn: 0.05,
    grip: 0.2,
    mass: 1.3,
    sound: 'city',
    colors: ['#5d6670', '#e8e8e8', '#24324a', '#7b1e1e'],
  },
  espace: {
    tier: 2,
    price: 1500,
    name: 'Renault Espace',
    nick: 'direction La Baule',
    l: 46,
    w: 23,
    acc: 0.14,
    kmh: 115,
    turn: 0.042,
    grip: 0.17,
    mass: 1.8,
    rails: true,
    sound: 'diesel',
    roll: 1.3,
    colors: ['#4a5a3a', '#3b4b6b', '#9a9a9a'],
  },
  deuxcv: {
    tier: 1,
    price: 400,
    name: 'Citroën 2CV',
    nick: 'ça passe… doucement',
    l: 34,
    w: 18,
    acc: 0.08,
    kmh: 70,
    turn: 0.06,
    grip: 0.15,
    mass: 0.6,
    sound: 'twin',
    roll: 2.2, // suspension très souple : beaucoup de roulis
    round: 9,
    colors: ['#b8a07a', '#8c2f39', '#3d5a80'],
  },
  scooter: {
    cat: 'moto',
    price: 300,
    name: 'Scooter',
    nick: 'le roi des couloirs de bus',
    l: 19,
    w: 7,
    acc: 0.2,
    kmh: 90,
    turn: 0.07,
    grip: 0.24,
    mass: 0.15,
    sound: 'scooter',
    scooter: true,
    colors: ['#7fc7c0', '#e8d8b0', '#c0392b', '#f2f2f2', '#2b2b2b'],
  },
  kangoo: {
    cat: 'util',
    price: 700,
    name: 'Renault Kangoo La Poste',
    nick: 'le facteur est pressé',
    l: 38,
    w: 21,
    acc: 0.14,
    kmh: 105,
    turn: 0.05,
    grip: 0.2,
    mass: 1.4,
    body: 'van',
    bh: 14,
    nose: 0.22,
    sound: 'diesel',
    poste: true,
    colors: ['#f6c500'],
  },
  police: {
    price: 3000,
    name: 'Peugeot 5008 Police',
    nick: 'pin-pon pin-pon',
    l: 42,
    w: 21,
    acc: 0.24,
    kmh: 150,
    turn: 0.055,
    grip: 0.22,
    mass: 1.6,
    rails: true,
    sound: 'diesel',
    police: true,
    colors: ['#f5f5f5'],
  },
  crs: {
    price: 4400,
    name: 'Renault Master CRS',
    nick: 'le fourgon',
    l: 54,
    w: 25,
    acc: 0.16,
    kmh: 125,
    turn: 0.04,
    grip: 0.2,
    mass: 3,
    body: 'van',
    bh: 18,
    nose: 0.13,
    sound: 'diesel',
    roll: 1.3,
    police: true,
    crs: true,
    colors: ['#1b2a4a'],
  },
  sandero: {
    tier: 1,
    price: 500,
    name: 'Dacia Sandero',
    nick: "le vrai luxe, c'est le prix",
    l: 36,
    w: 19,
    acc: 0.14,
    kmh: 100,
    turn: 0.05,
    grip: 0.19,
    mass: 1.15,
    sound: 'city',
    colors: ['#d9d9d9', '#3b4a5a', '#a63d2a', '#556b2f'],
  },
  p3008: {
    tier: 2,
    price: 2400,
    name: 'Peugeot 3008',
    nick: 'le SUV du lotissement',
    l: 39,
    w: 20,
    acc: 0.16,
    kmh: 125,
    turn: 0.047,
    grip: 0.19,
    mass: 1.5,
    rails: true,
    sound: 'diesel',
    bh: 10, // SUV : caisse haute,
    roll: 1.2,
    colors: ['#2b2b2b', '#e8e8e8', '#7b8794', '#8a1c1c'],
  },
  c5: {
    tier: 2,
    price: 1600,
    name: 'Citroën C5',
    nick: 'la voiture du préfet',
    l: 41,
    w: 20,
    acc: 0.16,
    kmh: 130,
    turn: 0.047,
    grip: 0.19,
    mass: 1.5,
    sound: 'diesel',
    roll: 1.5, // suspension hydropneumatique
    colors: ['#1f1f1f', '#5d6670', '#2a3b5c'],
  },
  gti205: {
    tier: 3,
    price: 3500,
    name: 'Peugeot 205 GTI',
    nick: 'la légende des années 80',
    l: 33,
    w: 18,
    acc: 0.23,
    kmh: 150,
    turn: 0.064,
    grip: 0.24,
    mass: 0.9,
    sound: 'sport',
    colors: ['#c8102e', '#f2f2f2', '#151515'],
  },
  cliors: {
    tier: 3,
    price: 3000,
    name: 'Renault Clio RS',
    nick: 'la Clio de ta tante, mais en colère',
    l: 36,
    w: 19,
    acc: 0.24,
    kmh: 155,
    turn: 0.058,
    grip: 0.23,
    mass: 1.2,
    sound: 'sport',
    spoiler: true,
    colors: ['#f2c14e', '#e86a10', '#151515', '#c8102e'],
  },
  golfgti: {
    tier: 3,
    price: 4500,
    name: 'Volkswagen Golf GTI',
    nick: 'la valeur sûre',
    l: 37,
    w: 19,
    acc: 0.24,
    kmh: 160,
    turn: 0.055,
    grip: 0.23,
    mass: 1.4,
    sound: 'sport',
    colors: ['#c8102e', '#f2f2f2', '#2b2b2b', '#5d6670'],
  },
  meganers: {
    tier: 3,
    price: 5500,
    name: 'Renault Mégane RS',
    nick: 'le chrono du Nürburgring',
    l: 38,
    w: 20,
    acc: 0.26,
    kmh: 165,
    turn: 0.056,
    grip: 0.25,
    mass: 1.4,
    sound: 'sport',
    spoiler: true,
    colors: ['#f2c14e', '#e86a10', '#f2f2f2', '#151515'],
  },
  a110: {
    tier: 4,
    price: 12000,
    name: 'Alpine A110',
    nick: 'la fierté de Dieppe',
    l: 37,
    w: 20,
    acc: 0.3,
    kmh: 180,
    turn: 0.066,
    grip: 0.27,
    mass: 1.1,
    sound: 'sport',
    bh: 6.5,
    colors: ['#1d4fa8', '#f2f2f2', '#151515'],
  },
  m3: {
    tier: 4,
    price: 15000,
    name: 'BMW M3',
    nick: 'le clignotant est en option',
    l: 42,
    w: 20,
    acc: 0.31,
    kmh: 185,
    turn: 0.055,
    grip: 0.22, // propulsion joueuse : ça glisse
    mass: 1.7,
    sound: 'six',
    colors: ['#1e5a8c', '#151515', '#f2f2f2', '#6b7a3a'],
  },
  rs6: {
    tier: 4,
    price: 16000,
    name: 'Audi RS6 Avant',
    nick: 'le break du dealer',
    l: 44,
    w: 21,
    acc: 0.3,
    kmh: 185,
    turn: 0.05,
    grip: 0.26,
    mass: 2.1,
    sound: 'v8', // break : pavillon long,
    colors: ['#7a7f87', '#151515', '#f2f2f2'],
  },
  p911: {
    tier: 4,
    price: 18000,
    name: 'Porsche 911',
    nick: 'le moteur est dans le coffre',
    l: 39,
    w: 20,
    acc: 0.32,
    kmh: 190,
    turn: 0.06,
    grip: 0.27,
    mass: 1.5,
    sound: 'flat6',
    bh: 6.5,
    colors: ['#c0c0c0', '#c8102e', '#151515', '#f2c14e'],
  },
  ferrari: {
    tier: 5,
    price: 55000,
    name: 'Ferrari SF90',
    nick: 'rouge, évidemment',
    l: 41,
    w: 21,
    acc: 0.36,
    kmh: 220,
    turn: 0.06,
    grip: 0.29,
    mass: 1.5,
    sound: 'v8',
    bh: 5.5,
    spoiler: true,
    fragile: 1.6, // carbone : chaque choc coûte cher
    colors: ['#d40000', '#f2c14e', '#151515'],
  },
  lambo: {
    tier: 5,
    price: 60000,
    name: 'Lamborghini Aventador',
    nick: "pour se garer devant le Fouquet's",
    l: 42,
    w: 22,
    acc: 0.37,
    kmh: 225,
    turn: 0.054,
    grip: 0.26,
    mass: 1.6,
    sound: 'v12',
    bh: 5.5,
    spoiler: true,
    fragile: 1.6,
    colors: ['#7ac143', '#f2c14e', '#e86a10', '#f2f2f2'],
  },
  chiron: {
    tier: 5,
    price: 75000,
    name: 'Bugatti Chiron',
    nick: 'made in Molsheim',
    l: 40,
    w: 22,
    acc: 0.38,
    kmh: 240,
    turn: 0.05,
    grip: 0.28,
    mass: 2,
    sound: 'w16',
    bh: 5.5,
    fragile: 1.6,
    colors: ['#1d3c78', '#151515', '#c8102e'],
  },
  trafic: {
    cat: 'util',
    price: 1800,
    name: 'Renault Trafic',
    nick: "l'utilitaire de l'artisan",
    l: 50,
    w: 21,
    acc: 0.12,
    kmh: 110,
    turn: 0.045,
    grip: 0.19,
    mass: 1.9,
    sound: 'diesel',
    roll: 1.4,
    body: 'van',
    bh: 17,
    nose: 0.16,
    colors: ['#f2f2f2', '#e8e8e8', '#9aa3ab', '#1d3c78'],
  },
  master: {
    cat: 'util',
    price: 2600,
    name: 'Renault Master',
    nick: 'le déménagement du dimanche',
    l: 57,
    w: 22,
    acc: 0.11,
    kmh: 105,
    turn: 0.04,
    grip: 0.18,
    mass: 2.6,
    sound: 'diesel',
    roll: 1.5,
    body: 'van',
    bh: 20,
    nose: 0.13,
    rack: true, // galerie et échelle sur le toit
    colors: ['#f2f2f2', '#c8102e', '#5d6670'],
  },
  porteur: {
    cat: 'lourd',
    price: 5200,
    name: 'Renault Trucks D',
    nick: 'livraison en double file',
    l: 82,
    w: 24,
    acc: 0.075,
    kmh: 90,
    turn: 0.032,
    grip: 0.17,
    mass: 12,
    sound: 'truck',
    roll: 1.2,
    body: 'truck',
    bh: 28,
    colors: ['#f2f2f2', '#c8102e', '#1d3c78'],
    colors2: ['#f2f2f2', '#e3a21a', '#2b6e3f'], // caisse
  },
  benne: {
    cat: 'lourd',
    price: 6500,
    name: 'Renault Trucks C benne',
    nick: 'le chantier qui roule',
    l: 75,
    w: 24,
    acc: 0.07,
    kmh: 85,
    turn: 0.03,
    grip: 0.18,
    mass: 16,
    sound: 'truck',
    roll: 1.2,
    body: 'tipper',
    bh: 28,
    colors: ['#f2f2f2', '#e3a21a'],
    colors2: ['#e07b1a', '#d9b310', '#b33a2a'], // benne
  },
  bus: {
    cat: 'lourd',
    price: 9000,
    name: 'Heuliez GX 337 RATP',
    nick: 'ligne 38, terminus tout le monde descend',
    l: 120,
    w: 25,
    acc: 0.065,
    kmh: 80,
    turn: 0.028,
    grip: 0.17,
    mass: 19,
    sound: 'bus',
    roll: 1.1,
    body: 'bus',
    bh: 31,
    colors: ['#e9ecef'],
  },
  // BAC : banalisée, gyrophare magnétique posé sur le toit (3 étoiles et plus)
  bac: {
    price: 3500,
    name: 'Peugeot 308 BAC',
    nick: 'banalisée, mais tout le monde la reconnaît',
    l: 40,
    w: 19,
    acc: 0.27,
    kmh: 170,
    turn: 0.058,
    grip: 0.24,
    mass: 1.3,
    sound: 'sport',
    police: true,
    bac: true,
    colors: ['#3a3d42', '#1c1f24', '#5b6168'],
  },
  // RAID : 4x4 blindé, lourd et increvable (5 étoiles)
  raid: {
    price: 9000,
    name: 'Renault Sherpa RAID',
    nick: 'blindé, noir, pas commode',
    l: 50,
    w: 23,
    acc: 0.18,
    kmh: 140,
    turn: 0.045,
    grip: 0.22,
    mass: 6,
    fragile: 0.4,
    body: 'van',
    bh: 19,
    nose: 0.26,
    sound: 'diesel',
    roll: 1.1,
    police: true,
    raid: true,
    colors: ['#151515'],
  },
  // armée (6e étoile, cachée) : ni à vendre ni dans le trafic
  vab: {
    name: "VAB de l'armée de Terre",
    nick: 'transport de troupes, lent mais increvable',
    l: 46,
    w: 20,
    acc: 0.13,
    kmh: 95,
    turn: 0.036,
    grip: 0.24,
    mass: 9,
    fragile: 0.22,
    body: 'van',
    bh: 21,
    nose: 0.24,
    sound: 'diesel',
    roll: 0.7,
    army: true,
    colors: ['#4b5320'],
  },
  leclerc: {
    name: 'Char Leclerc',
    nick: '56 tonnes de mauvaise humeur',
    l: 66,
    w: 28,
    acc: 0.1,
    kmh: 70,
    turn: 0.03,
    grip: 0.35,
    mass: 40,
    fragile: 0.05,
    body: 'tank',
    bh: 12,
    sound: 'diesel',
    roll: 0.25,
    army: true,
    tank: true,
    colors: ['#5b5e3a'],
  },
  // bloc de béton des barrages militaires (GBA) : posé, verrouillé, presque immobile
  beton: {
    name: 'Bloc de béton',
    nick: 'GBA',
    l: 26,
    w: 9,
    acc: 0,
    kmh: 1,
    turn: 0,
    grip: 1,
    mass: 60,
    fragile: 0,
    body: 'beton',
    bh: 8,
    sound: 'diesel',
    beton: true,
    colors: ['#b8b4aa'],
  },
  // fourgon blindé des braquages (game/jobs.js) : ni à vendre ni dans le trafic
  fourgon: {
    name: 'Fourgon blindé',
    nick: 'trois tonnes de blindage et de billets',
    l: 52,
    w: 22,
    acc: 0.1,
    kmh: 100,
    turn: 0.042,
    grip: 0.2,
    mass: 3.5,
    fragile: 0.35,
    sound: 'truck',
    roll: 1.2,
    body: 'van',
    bh: 18,
    nose: 0.16,
    colors: ['#8a8f99'],
  },
  // vélo de location (station Vélib') : ni à vendre ni dans le trafic
  velib: {
    name: "Vélib' électrique",
    nick: 'la batterie est à 12 %',
    l: 17,
    w: 6,
    acc: 0.13,
    kmh: 45,
    turn: 0.08,
    grip: 0.24,
    mass: 0.05,
    sound: 'bike',
    scooter: true,
    moto: 'velo',
    colors: ['#3b7dd8'],
  },
  // deux-roues français : du cyclomoteur de grand-père à la moto à moteur V8
  mobylette: {
    cat: 'moto',
    price: 250,
    name: 'Motobécane Mobylette',
    nick: 'pédaler pour démarrer',
    l: 18,
    w: 6,
    acc: 0.12,
    kmh: 50,
    turn: 0.072,
    grip: 0.22,
    mass: 0.06,
    sound: 'moby',
    scooter: true,
    moto: 'moby',
    colors: ['#1f6fb2', '#c0392b', '#e3a21a'],
  },
  pm01: {
    cat: 'moto',
    price: 2800,
    name: 'Peugeot PM-01',
    nick: 'le roadster qui sème la 5008',
    l: 21,
    w: 8,
    acc: 0.24,
    kmh: 150,
    turn: 0.07,
    grip: 0.25,
    mass: 0.18,
    sound: 'moto',
    scooter: true,
    moto: 'roadster',
    colors: ['#151515', '#c8102e', '#e8e8e8'],
  },
  brough: {
    cat: 'moto',
    price: 14000,
    name: 'Brough Superior SS100',
    nick: 'le V-twin de Toulouse',
    l: 22,
    w: 8,
    acc: 0.27,
    kmh: 165,
    turn: 0.066,
    grip: 0.25,
    mass: 0.2,
    sound: 'thumper',
    scooter: true,
    moto: 'classic',
    colors: ['#151515', '#7a1f2b', '#1f3d2b'],
  },
  voxan: {
    cat: 'moto',
    price: 26000,
    name: 'Voxan Wattman',
    nick: 'électrique, record du monde, zéro bruit, zéro pitié',
    l: 22,
    w: 8,
    acc: 0.36,
    kmh: 190,
    turn: 0.064,
    grip: 0.26,
    mass: 0.25,
    sound: 'electric',
    scooter: true,
    moto: 'sport',
    colors: ['#e8e8e8', '#151515', '#1d3f8f'],
  },
  lazareth: {
    cat: 'moto',
    price: 90000,
    name: 'Lazareth LM 847',
    nick: 'quatre roues, un V8 de 470 ch, aucune limite',
    l: 25,
    w: 11,
    acc: 0.38,
    kmh: 215,
    turn: 0.06,
    grip: 0.29,
    mass: 0.4,
    sound: 'super',
    scooter: true,
    moto: 'quad',
    colors: ['#151515', '#8a8f99', '#c8102e'],
  },
};
for (const k in MODELS) {
  const m = MODELS[k];
  m.max = m.kmh / KMH; // vitesse de pointe donnée en km/h, selon la gamme
  // gabarit réaliste à côté des piétons (une Clio fait ~50 unités ~ 3,6 m)
  m.l *= 1.4;
  m.w *= 1.4;
  m.acc *= 0.8;
  m.turn *= 1.08;
}
const TRAFFIC = [
  'clio',
  'clio',
  'clio',
  'twingo',
  'twingo',
  'p206',
  'p206',
  'p308',
  'espace',
  'deuxcv',
  'kangoo',
  'r5',
  'scooter',
  'scooter',
  'mobylette',
  'pm01',
  'sandero',
  'sandero',
  'p3008',
  'c5',
  // sportives : rares dans la circulation
  'gti205',
  'golfgti',
  // utilitaires et poids lourds
  'trafic',
  'trafic',
  'master',
  'porteur',
  'benne',
  'bus',
];

function makeCar(model, x, y, a, color) {
  const m = MODELS[model];
  const col = color || pick(m.colors);
  // les scooters ont un pilote visible : on lui choisit une tenue
  const rider = m.scooter
    ? {
        shirt: pick(['#2c3e50', '#c0392b', '#7f8c8d', '#e8e2d4', '#16a085']),
        pants: pick(['#2c3440', '#3b4a6b', '#222']),
        skin: pick(['#f1c9a5', '#e0ac80', '#c68863', '#8d5a3b']),
        helmet: pick(['#c0392b', '#f2f2f2', '#2b2b2b', '#c9a227']),
      }
    : null;
  return {
    id: nextId(),
    rider,
    m,
    model,
    x,
    y,
    a,
    vx: 0,
    vy: 0,
    fwd: 0,
    lat: 0,
    hp: 100,
    color: col,
    color2: m.colors2 ? pick(m.colors2) : null,
    roofCol: shade(col, -0.12),
    ai: false,
    driver: false,
    player: false,
    cop: false,
    siren: false,
    dir: 0,
    ti: 0,
    tj: 0,
    turn: 0,
    trig: 0,
    spd: 0,
    cur: 0,
    stuck: 0,
    ghost: 0,
    burning: 0,
    wreck: false,
    deployed: false,
    nav: null,
    navT: 0,
    rev: 0,
    angry: 0,
    say: '',
    sayT: 0,
    skid: null,
    lastHitBy: null,
    brake: false,
  };
}
/*
 * Murs : un choc de face arrête la voiture (rebond, dégâts) ; un choc de biais la fait glisser le long
 * du mur. Le nez est réorienté parallèlement au mur, sinon l'adhérence transformerait la vitesse le long
 * du mur en glissement latéral et l'effacerait : la voiture resterait collée au mur.
 */
const WALL = {
  bounce: 1.3, // 1 = plus de vitesse vers le mur, au-delà : rebond
  glance: 0.75, // sinus de l'angle d'impact en dessous duquel on glisse le long du mur (~50 degrés)
  align: 0.3, // part de l'écart de cap corrigée par image de contact
  scrape: 0.993, // frottement le long du mur, par image
  damageFrom: 2.5, // vitesse d'impact à partir de laquelle la voiture s'abîme
};
function carWalls(c, dt) {
  const r = c.m.w / 2 + 1;
  c.scraping = 0;
  for (const [qx, qy] of carCircles(c)) {
    const n = collideCircle(c, qx - c.x, qy - c.y, r);
    if (!n) continue;
    const vn = c.vx * n.nx + c.vy * n.ny;
    if (vn >= 0) continue;
    const speed = Math.hypot(c.vx, c.vy),
      imp = -vn,
      sin = imp / Math.max(speed, 0.001);
    c.vx -= n.nx * vn * WALL.bounce;
    c.vy -= n.ny * vn * WALL.bounce;
    const px = qx - n.nx * r,
      py = qy - n.ny * r;
    if (sin < WALL.glance && speed > 1) {
      // de biais : le nez suit le mur, dans le sens du mouvement, et on frotte
      const tx = -n.ny,
        ty = n.nx,
        vt = c.vx * tx + c.vy * ty,
        along = Math.atan2(ty * Math.sign(vt), tx * Math.sign(vt));
      const fwdDir = (c.fwd || 0) >= 0 ? along : along + Math.PI;
      c.a += angDiff(c.a, fwdDir) * WALL.align;
      c.vx *= WALL.scrape;
      c.vy *= WALL.scrape;
      c.scraping = Math.abs(vt);
      if (rnd() < 0.35 * dt) sparks(px, py, Math.min(4, Math.abs(vt) * 0.5));
    }
    if (imp > WALL.damageFrom) {
      carDamage(c, (imp - WALL.damageFrom) * 6);
      sparks(px, py, imp);
    }
    if (c.player) {
      if (imp > 1.2) sfxDriver(c.player, 'crash', imp);
      else if (imp > 0.5) sfxDriver(c.player, 'thump', imp);
      // secousse proportionnelle au choc (coupée par le réglage « secousses »)
      c.player.shake = Math.max(c.player.shake, imp * 1.4);
    }
  }
  if (c.player && c.scraping > 1 && rnd() < 0.3 * dt) sfxDriver(c.player, 'scrape', c.scraping);
}
/** Mobilier renversé par un véhicule assez lourd ou assez rapide ; sinon c'est un obstacle (carWalls). */
function carProps(c) {
  const sp = hyp(c.vx, c.vy);
  if (c.ai || sp < 0.8) return;
  const circles = carCircles(c),
    r = c.m.w / 2;
  for (const p of PROPS) {
    if (p.broken || !(p.type in TOUGH)) continue;
    if (Math.abs(p.x - c.x) > c.m.l || Math.abs(p.y - c.y) > c.m.l) continue;
    const pr = propRadius(p);
    if (!circles.some((q) => hyp(q[0] - p.x, q[1] - p.y) < r + pr)) continue;
    if (!canBreak(p.type, c.m.mass, sp)) continue;
    const tough = TOUGH[p.type],
      slow = 1 - Math.min(0.6, tough / (c.m.mass * sp));
    p.broken = true;
    if (p.solid) p.block.solids.splice(p.block.solids.indexOf(p.solid), 1);
    S.broken.push(p);
    debris(p.type, p.x, p.y, c.vx, c.vy);
    c.vx *= slow;
    c.vy *= slow;
    carDamage(c, (tough * 1.2) / c.m.mass);
    if (tough > 1) sparks(p.x, p.y, 3);
    if (c.player) {
      if (tough > 1) sfxDriver(c.player, 'crash', Math.min(6, 1.5 + tough / 4));
      else sfxDriver(c.player, 'thump', 1.5);
      c.player.shake = Math.max(c.player.shake, 1 + tough * 0.3);
    }
  }
}
/** Le joueur responsable de ce qui arrive à cette voiture : son conducteur, ou le dernier à l'avoir touchée. */
const culprit = (c) => c.player || c.lastHitBy || null;
// un choc ou un tir ne compte plus pour la mort du conducteur au-delà de 10 s (images à 60 i/s)
const ATTACK_MEMORY = 600;
/** Joueur qui a tiré sur la voiture ou l'a percutée récemment (autre que son conducteur), ou null. */
function attacker(c) {
  const by = c.lastHitBy;
  return by && by !== c.player && S.time - (c.lastHitT ?? -Infinity) < ATTACK_MEMORY ? by : null;
}
function carDamage(c, d) {
  if (c.wreck || c.mirrored || d <= 0) return;
  c.hp -= d * (c.m.fragile || 1);
  if (c.player && d > 6) hurtPlayer(c.player, d * 0.25, false, attacker(c));
  if (c.hp <= 0 && !c.burning) {
    c.hp = 0;
    c.burning = 150;
    if (c.ai) wake(c);
    if (c.player) toast('🔥 Ça sent le cramé ! Sors de là (F) !', c.player);
  }
}
function wake(c) {
  if (!c.ai) return;
  c.ai = false;
  c.driver = true;
  c.angry = rand(90, 170);
  c.say = pick(['EH OH !', "MAIS T'ES MALADE ?!", 'MA CAISSE !', 'RHOOO !']);
  c.sayT = 90;
}
function driverExit(c) {
  if (!c.driver || c.player) return;
  c.driver = false;
  const lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  if (c.cop) {
    c.cop = false;
    c.siren = false;
    deploy(c);
    return;
  }
  const p = makePed('civ', c.x + lx * (c.m.w / 2 + 10), c.y + ly * (c.m.w / 2 + 10));
  p.blk = nearestBlock(p.x, p.y);
  p.state = 'return';
  p.fleeT = 200;
  collideCircle(p, 0, 0, 7);
  say(p, pick(['Ma voiture !', 'Au voleur !', "Mais c'est pas vrai !", "J'appelle mon assurance !"]));
  S.peds.push(p);
}
function explode(c) {
  c.wreck = true;
  c.burning = 0;
  c.siren = false;
  c.ai = false;
  blast(c.x, c.y, 115, culprit(c), c, !!c.lastHitBy);
  if (c.player) hurtPlayer(c.player, 999, false, attacker(c));
  c.vx *= 0.2;
  c.vy *= 0.2;
  c.driver = false;
}
/**
 * Explosion : feu, souffle sur les passants, les voitures et les joueurs à pied. by : le joueur responsable
 * (ou null) ; report : des témoins appellent la police contre lui.
 */
function blast(x, y, R0, by = null, skip = null, report = !!by) {
  const src = by ? 'player' : 'boom';
  for (let i = 0; i < 34; i++)
    S.parts.push({
      x,
      y,
      vx: rand(-4, 4),
      vy: rand(-4, 4),
      life: rand(30, 60),
      max: 60,
      size: rand(8, 20),
      type: i % 3 ? 'fire' : 'smoke',
    });
  emit('explosion', x, y);
  popText(x, y - 20, 'BOUM !', '#ff9f1a', 26);
  lightFlash(x, y, R0 * 3, 45);
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    const d = hyp(p.x - x, p.y - y);
    if (d < R0) {
      const f = 1 - d / R0;
      hitPed(p, 120 * f, ((p.x - x) / (d || 1)) * 8 * f, ((p.y - y) / (d || 1)) * 8 * f, src, 0, by);
    }
  }
  for (const o of S.cars) {
    if (o === skip || o.wreck) continue;
    const d = hyp(o.x - x, o.y - y);
    if (d < R0) {
      const f = 1 - d / R0;
      if (o.ai) wake(o);
      o.lastHitBy = by;
      o.lastHitT = S.time;
      carDamage(o, 75 * f);
      o.vx += ((o.x - x) / (d || 1)) * 5 * f;
      o.vy += ((o.y - y) / (d || 1)) * 5 * f;
    }
  }
  for (const pl of S.players) {
    if (pl.car) continue;
    const d = hyp(pl.x - x, pl.y - y);
    if (d < R0) hurtPlayer(pl, 85 * (1 - d / R0), false, by);
  }
  if (report && by) witnessBlast(x, y, by);
}
/** Centres des cercles de collision le long du véhicule (plus nombreux sur un bus ou un camion). */
function carCircles(c) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    o = c.m.l / 2 - c.m.w / 2,
    n = Math.max(2, Math.ceil((2 * o) / (c.m.w * 0.9)) + 1),
    out = [];
  for (let i = 0; i < n; i++) {
    const t = -o + (2 * o * i) / (n - 1);
    out.push([c.x + fx * t, c.y + fy * t]);
  }
  return out;
}
/**
 * Rayon de contact entre deux véhicules. Le scooter, fin, se faufile entre deux files de voitures :
 * face à lui, les voitures n'ont pas de marge au-delà de leur largeur réelle.
 */
const bumper = (c, other) => (c.m.scooter ? c.m.w / 2 - 1.5 : c.m.w / 2 + (other.m.scooter ? -0.5 : 1));
/**
 * Chocs entre véhicules. Avec `own` (en ligne, dans le navigateur) : seulement ceux de la voiture du joueur,
 * contre les autres qui ne bougent pas (le serveur, qui les fait rouler, décide de la suite).
 */
/**
 * Chocs entre véhicules. own : en ligne, la voiture que conduit ce navigateur, seule à bouger (les autres
 * sont des obstacles fixes) ; cs : les véhicules à prendre en compte (en ligne, avec ceux des autres joueurs).
 */
function carPairs(own = null, cs = S.cars) {
  const n = cs.length;
  const fixed = (c) => c.ai || (own && c !== own);
  for (let i = 0; i < n; i++) {
    const a = cs[i];
    for (let j = i + 1; j < n; j++) {
      const b = cs[j];
      if (a.ai && b.ai) continue;
      if (own && a !== own && b !== own) continue;
      if (Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90) continue;
      const ca = carCircles(a),
        cb = carCircles(b),
        ra = bumper(a, b),
        rb = bumper(b, a);
      let best = null;
      for (const p of ca)
        for (const q of cb) {
          const dx = q[0] - p[0],
            dy = q[1] - p[1],
            d = hyp(dx, dy);
          if (d < ra + rb && (!best || d < best.d)) best = { d, dx, dy };
        }
      if (!best) continue;
      const d = best.d || 0.01,
        nx = best.dx / d,
        ny = best.dy / d,
        pen = ra + rb - d;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < -3.5) {
        if (a.ai) wake(a);
        if (b.ai) wake(b);
      }
      // un véhicule bien plus lourd bouscule la circulation au lieu de buter dessus
      if (vn < -0.5 && a.ai && b.m.mass > a.m.mass * 1.5) wake(a);
      if (vn < -0.5 && b.ai && a.m.mass > b.m.mass * 1.5) wake(b);
      const ma = fixed(a) ? 0 : 1 / a.m.mass,
        mb = fixed(b) ? 0 : 1 / b.m.mass,
        mt = ma + mb;
      if (mt === 0) continue;
      a.x -= (nx * pen * ma) / mt;
      a.y -= (ny * pen * ma) / mt;
      b.x += (nx * pen * mb) / mt;
      b.y += (ny * pen * mb) / mt;
      if (vn < 0) {
        const J = (-1.3 * vn) / mt;
        a.vx -= nx * J * ma;
        a.vy -= ny * J * ma;
        b.vx += nx * J * mb;
        b.vy += ny * J * mb;
        const imp = -vn;
        if (a.player) Object.assign(b, { lastHitBy: a.player, lastHitT: S.time });
        if (b.player) Object.assign(a, { lastHitBy: b.player, lastHitT: S.time });
        if (imp > 2.2) {
          // le plus léger encaisse : une Twingo contre un bus, c'est la Twingo qui plie
          const share = (o, s) => clamp((2 * o.m.mass) / (o.m.mass + s.m.mass), 0.15, 1.85);
          carDamage(a, (imp - 2.2) * 5 * share(b, a));
          carDamage(b, (imp - 2.2) * 5 * share(a, b));
          sparks((a.x + b.x) / 2, (a.y + b.y) / 2, imp);
          for (const pl of [a.player, b.player]) if (pl) sfxDriver(pl, 'crash', imp);
          if (a.player) a.player.shake = Math.max(a.player.shake, imp * 1.5);
          if (b.player) b.player.shake = Math.max(b.player.shake, imp * 1.5);
        }
        if (imp > 1.5 && !own) {
          ramCop(a.player, b);
          ramCop(b.player, a);
        }
      }
    }
  }
}
/** Un joueur qui percute une voiture de police : refus d'obtempérer. */
function ramCop(pl, o) {
  if (!pl || !o.cop || pl.ramCd > 0) return;
  addWanted(pl, 1, "Refus d'obtempérer !");
  pl.ramCd = 120;
}
// rayon de contact entre un joueur à pied et l'axe d'une voiture : sa demi-largeur, plus le corps
const BODY = 7;
/** Contact entre le joueur à pied `pl` et la voiture `c` : point de l'axe le plus proche et normale, ou null. */
function carContact(pl, c) {
  const reach = c.m.l / 2 + BODY + 8; // un bus fait 170 de long : on ne l'ignore pas à 70 de son centre
  if (Math.abs(pl.x - c.x) > reach || Math.abs(pl.y - c.y) > reach) return null;
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    off = c.m.l / 2 - c.m.w / 2,
    rad = c.m.w / 2 + BODY,
    q = closestOnSeg(pl.x, pl.y, c.x + fx * off, c.y + fy * off, c.x - fx * off, c.y - fy * off),
    dx = pl.x - q[0],
    dy = pl.y - q[1],
    d = hyp(dx, dy);
  if (d >= rad) return null;
  // pile sur l'axe : on sort par le flanc
  return d ? { q, nx: dx / d, ny: dy / d, rad } : { q, nx: -fy, ny: fx, rad };
}
/** Remet le joueur à pied au bord de la voiture touchée, sans le faire entrer dans un mur. */
function pushOut(pl, hit) {
  pl.x = hit.q[0] + hit.nx * hit.rad;
  pl.y = hit.q[1] + hit.ny * hit.rad;
  collideCircle(pl, 0, 0, 8);
}
/** Une voiture, même garée ou en épave, ne se traverse pas à pied (en ligne, le navigateur l'applique lui-même). */
function pushOutOfCars(pl, cars) {
  if (pl.car) return;
  for (const c of cars) {
    const hit = carContact(pl, c);
    if (hit) pushOut(pl, hit);
  }
}
function carPeds() {
  for (const c of S.cars) {
    const sp = hyp(c.vx, c.vy);
    // les joueurs à pied : renversés par une voiture rapide, sinon poussés sur le côté (une épave aussi)
    for (const pl of S.players) {
      if (pl.car || pl.over) continue;
      const hit = carContact(pl, c);
      if (!hit) continue;
      if (!c.wreck && sp > 2.2 && !c.ai && pl.hitCd <= 0) {
        hurtPlayer(pl, sp * 5, false, c.player || null);
        pl.kx = c.vx * 1.2;
        pl.ky = c.vy * 1.2;
        pl.hitCd = 30;
        popText(pl.x, pl.y - 16, 'OUCH !', '#ff6b6b');
      }
      pushOut(pl, hit);
    }
    if (c.wreck) continue;
    const fx = Math.cos(c.a),
      fy = Math.sin(c.a),
      off = c.m.l / 2 - c.m.w / 2;
    const ax = c.x + fx * off,
      ay = c.y + fy * off,
      bx = c.x - fx * off,
      by = c.y - fy * off,
      rad = c.m.w / 2 + 6;
    const lethal = sp > 1.6 && !c.ai && !c.cop;
    for (const p of S.peds) {
      if (p.state === 'dead') continue;
      if (Math.abs(p.x - c.x) > 70 || Math.abs(p.y - c.y) > 70) continue;
      const q = closestOnSeg(p.x, p.y, ax, ay, bx, by),
        dx = p.x - q[0],
        dy = p.y - q[1],
        d = hyp(dx, dy);
      if (d < rad) {
        if (lethal && p.state !== 'knock') {
          const guilty = culprit(c);
          hitPed(
            p,
            sp * 15,
            c.vx * 1.15 + (dx / (d || 1)) * 1.5,
            c.vy * 1.15 + (dy / (d || 1)) * 1.5,
            guilty ? 'player' : 'car',
            0,
            guilty,
          );
          const slow = p.type === 'crs' || p.type === 'raid' ? 0.8 : 0.93;
          c.vx *= slow;
          c.vy *= slow;
          if (c.player) {
            c.player.shake = Math.max(c.player.shake, 3);
            sfxFor(c.player, 'thump');
          }
        } else {
          const n = d || 1;
          p.x = q[0] + (dx / n) * rad;
          p.y = q[1] + (dy / n) * rad;
        }
      }
    }
  }
}

/* trafic */
// tronçon de la manif, ou rue qui s'arrête au bord de la Seine
const segBlocked = (i, j, d) =>
  (j === RING + 2 && ((i === RING + 2 && d === 0) || (i === RING + 3 && d === 2))) ||
  !roadOpen(i, j, i + DX[d], j + DY[d]);
function planTurn(c) {
  const i = c.ti,
    j = c.tj,
    d = c.dir,
    opts = [];
  for (let nd = 0; nd < 4; nd++) {
    if (nd === (d + 2) % 4) continue;
    const ni = i + DX[nd],
      nj = j + DY[nd];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB) continue;
    if (segBlocked(i, j, nd)) continue;
    opts.push(nd);
    if (nd === d) opts.push(nd, nd);
  }
  const nd = opts.length ? pick(opts) : (d + 2) % 4;
  c.turn = nd;
  if (nd === d || nd === (d + 2) % 4) c.trig = d === 0 || d === 2 ? RC(i) : RC(j);
  else c.trig = d === 0 || d === 2 ? RC(i) - DY[nd] * LANE : RC(j) + DX[nd] * LANE;
}
function spawnTraffic(P, init, forced, range) {
  const [lo, hi] = range || [init ? 0 : viewR() + 60, 1500];
  for (let t = 0; t < (forced ? 200 : 20); t++) {
    const i = ri(0, NB),
      j = ri(0, NB),
      d = ri(0, 3),
      ni = i + DX[d],
      nj = j + DY[d];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB || segBlocked(i, j, d)) continue;
    const tt = rand(90, 678),
      x = RC(i) + DX[d] * tt - DY[d] * LANE,
      y = RC(j) + DY[d] * tt + DX[d] * LANE;
    const dd = hyp(x - P.x, y - P.y);
    if (dd < lo || dd > hi) continue;
    const model = forced || pick(TRAFFIC),
      gap = 45 + MODELS[model].l / 2;
    if (S.cars.some((c) => Math.abs(c.x - x) < gap + c.m.l / 2 && Math.abs(c.y - y) < gap + c.m.l / 2))
      continue;
    const c = makeCar(model, x, y, ANG[d]);
    c.ai = true;
    c.driver = true;
    c.dir = d;
    c.ti = ni;
    c.tj = nj;
    c.spd = rand(2.2, 3);
    c.cur = c.spd;
    planTurn(c);
    S.cars.push(c);
    return c;
  }
}
/** Devant la voiture (cap fx, fy) : 1 voiture, 2 passant, 3 joueur à pied, 0 rien. */
function aheadBlock(c, fx, fy) {
  const reach = c.m.l / 2 + 30;
  for (const o of S.cars) {
    if (o === c) continue;
    const rx = o.x - c.x,
      ry = o.y - c.y;
    if (Math.abs(rx) > 120 || Math.abs(ry) > 120) continue;
    const ah = rx * fx + ry * fy;
    if (ah > 0 && ah < reach + o.m.l / 2 && Math.abs(-rx * fy + ry * fx) < (c.m.w + o.m.w) / 2) return 1;
  }
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    const rx = p.x - c.x,
      ry = p.y - c.y,
      ah = rx * fx + ry * fy;
    if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) return 2;
  }
  return 0;
}

/* place de l'Étoile : on tourne autour de l'Arc avant de ressortir vers la rue prévue */
const ETOILE_SAY = ['PRIORITÉ À DROITE !', 'AVANCE !', 'POUET POUET !', "C'EST MOI QUI PASSE !"];
function updCircle(c, dt) {
  const k = c.circ,
    a = k.th - PI / 2,
    block = c.ghost > 0 ? 0 : aheadBlock(c, Math.cos(a), Math.sin(a));
  if (c.ghost > 0) c.ghost -= dt;
  c.cur += clamp((block ? 0 : c.spd * 0.85) - c.cur, -0.22 * dt, 0.06 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    if (c.stuck > 240 && block === 1) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  if (c.sayT <= 0 && rnd() < 0.004 * dt) {
    c.say = pick(ETOILE_SAY);
    c.sayT = 70;
    sfxNear(c.x, c.y, 500, 'honk', 0.4);
  }
  const step = (c.cur * dt) / RING_R;
  k.th -= step;
  k.left -= step;
  k.r += (RING_R - k.r) * Math.min(1, 0.08 * dt); // on rejoint le milieu de l'anneau en douceur
  const q = ringPos(k.th, k.r);
  c.x = q.x;
  c.y = q.y;
  c.vx = Math.cos(q.a) * c.cur;
  c.vy = Math.sin(q.a) * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = block > 0;
  c.a += angDiff(c.a, q.a) * Math.min(1, 0.3 * dt);
  if (k.left > 0) return;
  // sortie : sur la voie de droite de la rue choisie, vers le carrefour suivant
  const nd = k.nd,
    e = exitPoint(nd);
  c.circ = null;
  c.x = e.x;
  c.y = e.y;
  c.dir = nd;
  c.ti = ETOILE.i + DX[nd];
  c.tj = ETOILE.j + DY[nd];
  planTurn(c);
}

function updTraffic(c, dt) {
  if (c.circ) {
    updCircle(c, dt);
    return;
  }
  if (c.ti === ETOILE.i && c.tj === ETOILE.j && hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) < RO - 10) {
    const e = circleEntry(c.x, c.y, c.turn);
    c.circ = { ...e, nd: c.turn, r: hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) };
    return;
  }
  const d = c.dir,
    fx = DX[d],
    fy = DY[d];
  let block = 0,
    who = null;
  if (c.ghost > 0) c.ghost -= dt;
  else {
    const reach = c.m.l / 2 + 30;
    for (const o of S.cars) {
      if (o === c) continue;
      const rx = o.x - c.x,
        ry = o.y - c.y;
      if (Math.abs(rx) > 120 || Math.abs(ry) > 120) continue;
      const ah = rx * fx + ry * fy;
      if (ah <= 0) continue;
      if (ah < reach + o.m.l / 2 && Math.abs(-rx * fy + ry * fx) < (c.m.w + o.m.w) / 2) {
        block = 1;
        who = o;
        break;
      }
    }
    if (!block)
      for (const p of S.peds) {
        if (p.state === 'dead') continue;
        const rx = p.x - c.x,
          ry = p.y - c.y;
        if (Math.abs(rx) > 90 || Math.abs(ry) > 90) continue;
        const ah = rx * fx + ry * fy;
        if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) {
          block = 2;
          break;
        }
      }
    if (!block)
      for (const pl of S.players) {
        if (pl.car) continue;
        const rx = pl.x - c.x,
          ry = pl.y - c.y,
          ah = rx * fx + ry * fy;
        if (ah > 0 && ah < c.m.l / 2 + 26 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 6) block = 3;
      }
  }
  c.cur += clamp((block ? 0 : c.spd) - c.cur, -0.22 * dt, 0.06 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    // derrière le joueur, le Parisien klaxonne dans la demi-seconde
    if (who?.player && c.stuck > 30 && c.sayT <= 0 && rnd() < 0.15 * dt)
      honkAt(c, pick(["ALLEZ, C'EST VERT !", 'POUET ! On dort ?', 'Avance, toi !']));
    else if (block > 1 && c.stuck > 60 && c.sayT <= 0 && rnd() < 0.03 * dt) honkAt(c);
    if (c.stuck > 240 && block === 1 && !who?.player) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  const st = c.cur * dt;
  c.x += fx * st;
  c.y += fy * st;
  c.vx = fx * c.cur;
  c.vy = fy * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = block > 0;
  c.a += angDiff(c.a, ANG[d]) * Math.min(1, 0.3 * dt);
  const pos = d === 0 || d === 2 ? c.x : c.y;
  if (
    (d === 0 && pos >= c.trig) ||
    (d === 2 && pos <= c.trig) ||
    (d === 1 && pos >= c.trig) ||
    (d === 3 && pos <= c.trig)
  ) {
    const nd = c.turn;
    if (nd !== d) {
      if (d === 0 || d === 2) c.x = c.trig;
      else c.y = c.trig;
      if (nd === 0 || nd === 2) c.y = RC(c.tj) + DX[nd] * LANE;
      else c.x = RC(c.ti) - DY[nd] * LANE;
      c.dir = nd;
    }
    c.ti += DX[c.dir];
    c.tj += DY[c.dir];
    if (c.ti < 0 || c.ti > NB || c.tj < 0 || c.tj > NB) {
      c.remove = true;
      return;
    }
    planTurn(c);
  }
}
/* circulation du périph : chaque voiture suit l'anneau dans sa voie */
function spawnRingCar(P, init) {
  const near = ringNearest(P.x, P.y);
  if (near.d > 1500) return;
  for (let t = 0; t < 12; t++) {
    const dir = rnd() < 0.5 ? 1 : -1,
      off = dir * LANES[ri(0, 2)],
      s = near.s + rand(-1400, 1400),
      q = ringPoint(s, off),
      dd = hyp(q.x - P.x, q.y - P.y);
    if ((!init && dd < viewR() + 60) || dd > 1500) continue;
    if (S.cars.some((c) => Math.abs(c.x - q.x) < 90 && Math.abs(c.y - q.y) < 90)) continue;
    const c = makeCar(pick(TRAFFIC), q.x, q.y, q.a + (dir > 0 ? 0 : PI));
    c.ai = true;
    c.driver = true;
    c.ring = { s, dir, off, want: rand(3.4, 4.9) }; // ~60 à 90 km/h
    c.cur = c.ring.want;
    S.cars.push(c);
    return;
  }
}
function updRing(c, dt) {
  const R = c.ring,
    fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  // bouchons : des zones lentes qui glissent le long de l'anneau
  // retour de week-end (événement ou dimanche soir) : tout l'anneau roule au pas
  const jam = S.event?.jam || sundayJam(S.day, S.clock);
  let want = jam || Math.sin(R.s / 2600 + S.time * 0.0007) > 0.82 ? 1.1 : R.want,
    block = 0;
  if (c.ghost > 0) c.ghost -= dt;
  else {
    for (const o of S.cars) {
      if (o === c) continue;
      const rx = o.x - c.x,
        ry = o.y - c.y;
      if (Math.abs(rx) > 170 || Math.abs(ry) > 170) continue;
      const ah = rx * fx + ry * fy;
      if (ah <= 0 || Math.abs(-rx * fy + ry * fx) > (c.m.w + o.m.w) / 2) continue;
      const gap = ah - (c.m.l + o.m.l) / 2;
      if (gap < 25) {
        block = 1;
        want = 0;
        break;
      }
      if (gap < 120) want = Math.min(want, Math.max(0, Math.abs(o.fwd ?? o.cur ?? 0)) * 0.95);
    }
    for (const pl of S.players) {
      if (pl.car) continue;
      const rx = pl.x - c.x,
        ry = pl.y - c.y,
        ah = rx * fx + ry * fy;
      if (ah > 0 && ah < c.m.l / 2 + 40 && Math.abs(-rx * fy + ry * fx) < c.m.w / 2 + 8) {
        block = 3;
        want = 0;
      }
    }
  }
  c.cur += clamp(want - c.cur, -0.25 * dt, 0.05 * dt);
  if (block && c.cur < 0.15) {
    c.stuck += dt;
    if (c.stuck > 60 && c.sayT <= 0 && rnd() < 0.02 * dt) honkAt(c);
    if (c.stuck > 240 && block === 1) {
      c.ghost = 90;
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);
  R.s += R.dir * c.cur * dt;
  const q = ringPoint(R.s, R.off),
    a = q.a + (R.dir > 0 ? 0 : PI);
  c.x = q.x;
  c.y = q.y;
  c.vx = Math.cos(a) * c.cur;
  c.vy = Math.sin(a) * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = want < c.cur - 0.05;
  c.a += angDiff(c.a, a) * Math.min(1, 0.4 * dt);
}

function honkAt(c, say = 'POUET POUET !') {
  c.say = say;
  c.sayT = 70;
  sfxNear(c.x, c.y, 500, 'honk', 0.5);
}

/** Fumée et flammes d'une voiture abîmée (décor : aussi pour les voitures reçues du serveur). */
function carFx(c, dt) {
  if (c.wreck) {
    if (rnd() < 0.08 * dt)
      S.parts.push({
        x: c.x + rand(-8, 8),
        y: c.y + rand(-8, 8),
        vx: rand(-0.3, 0.3),
        vy: rand(-0.8, -0.2),
        life: 70,
        max: 70,
        size: rand(6, 12),
        type: 'smoke',
      });
  } else if (c.burning > 0) {
    if (rnd() < 0.6 * dt)
      S.parts.push({
        x: c.x + rand(-10, 10),
        y: c.y + rand(-6, 6),
        vx: rand(-0.4, 0.4),
        vy: rand(-1.2, -0.3),
        life: 30,
        max: 30,
        size: rand(5, 11),
        type: 'fire',
      });
  } else if (c.hp < 45 && rnd() < ((45 - c.hp) / 120) * dt)
    S.parts.push({
      x: c.x + Math.cos(c.a) * c.m.l * 0.4,
      y: c.y + Math.sin(c.a) * c.m.l * 0.4,
      vx: rand(-0.3, 0.3),
      vy: rand(-0.8, -0.2),
      life: 50,
      max: 50,
      size: rand(5, 10),
      type: 'smoke',
    });
}

/** Commandes du conducteur : ivre, le volant tire d'un côté puis de l'autre, et gauche et droite s'inversent. */
function driveCar(c, dt) {
  const pl = c.player,
    cmd = pl.cmd,
    dk = pl.drunk,
    st = clamp(cmd.strafe * (dk.inv > 0 ? -1 : 1) + wobble(drunkLevel(dk.alc), S.time / 60) * 0.5, -1, 1);
  const [thr, steer] = smoothInput(
    c,
    pl.over ? 0 : cmd.fwd,
    pl.over ? 0 : st,
    dt,
    Object.hasOwn(STEERING, cmd.steering) ? STEERING[cmd.steering] : 1,
  );
  carPhysics(c, thr, steer, cmd.brake, dt, cmd.run);
  updEngine(c, dt);
  // le clignotant s'arrête de lui-même une fois le virage pris, quand le volant revient au centre
  if (
    (c.sig === -1 || c.sig === 1) &&
    Math.abs(angDiff(c.sigA ?? c.a, c.a)) > 1.1 &&
    Math.abs(c.inSteer || 0) < 0.15
  )
    c.sig = 0;
  const lit = signalLit(c);
  if (c.sig && lit !== c.sigWas) sfxDriver(pl, 'beep', lit ? 1750 : 1250, 0.025, 'square', 0.035); // tic-tac
  c.sigWas = lit;
}

/**
 * Une image d'une voiture. c.mirrored : copie d'une voiture du serveur (en ligne), qui décide seul de son
 * état ; c.player.remote : sur le serveur, voiture conduite depuis le navigateur de son joueur, qui envoie
 * sa position (on la prolonge entre deux messages pour sentir les chocs).
 */
function updCar(c, dt) {
  if (c.sayT > 0) c.sayT -= dt;
  carFx(c, dt);
  if (c.wreck) {
    const f = Math.pow(0.92, dt);
    c.vx *= f;
    c.vy *= f;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (!c.mirrored) carProps(c);
    carWalls(c, dt);
    return;
  }
  if (c.burning > 0 && !c.mirrored) {
    c.burning -= dt;
    if (c.driver && !c.player && c.burning < 135) driverExit(c);
    if (c.burning <= 0) {
      explode(c);
      return;
    }
  }
  if (c.ai) {
    if (c.ring) updRing(c, dt);
    else {
      updTraffic(c, dt);
      aiSignal(c);
    }
    return;
  }
  const remote = c.player && c.player.remote;
  if (remote) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
  } else if (c.player) driveCar(c, dt);
  else if (c.cop) updCopCar(c, dt);
  else {
    carPhysics(c, 0, 0, false, dt);
    if (c.driver && c.angry > 0) {
      c.angry -= dt;
      if (c.angry <= 0) driverExit(c);
    }
  }
  if (!c.mirrored) carProps(c);
  carWalls(c, dt);
  if (
    !remote &&
    (c.burn || Math.abs(c.lat) > 1.5 || (c.player && c.player.cmd.brake && Math.abs(c.fwd) > 2.5))
  )
    addSkid(c);
  else c.skid = null;
  if (c.player) {
    c.player.x = c.x;
    c.player.y = c.y;
  }
}
function addSkid(c) {
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a),
    lx = -fy,
    ly = fx,
    bx = c.x - fx * c.m.l * 0.32,
    by = c.y - fy * c.m.l * 0.32,
    w = c.m.w * 0.38;
  const pts = [bx + lx * w, by + ly * w, bx - lx * w, by - ly * w];
  // fumée de pneus, d'autant plus dense que la voiture glisse (seulement près de la caméra)
  const slide = c.burn ? 1 : Math.min(1, (Math.abs(c.lat) - 1) / 2.5 + (c.hb ? 0.4 : 0));
  if (slide > 0 && hyp(c.x - cam.x, c.y - cam.y) < 900 && rnd() < slide * 0.7)
    for (const k of [1, -1])
      S.parts.push({
        x: bx + lx * w * k + rand(-2, 2),
        y: by + ly * w * k + rand(-2, 2),
        vx: rand(-0.3, 0.3) - c.vx * 0.1,
        vy: rand(-0.3, 0.3) - c.vy * 0.1,
        life: c.burn ? 80 : 45,
        max: c.burn ? 80 : 45,
        size: c.burn ? rand(10, 16) : rand(6, 10),
        type: 'tire',
      });
  if (c.skid) {
    S.skids.push([c.skid[0], c.skid[1], pts[0], pts[1]], [c.skid[2], c.skid[3], pts[2], pts[3]]);
    if (S.skids.length > 700) S.skids.splice(0, S.skids.length - 700);
  }
  c.skid = pts;
}

const isNight = () => daylight(S.clock).day < 0.45;
/** Phares : réglés à la main par le joueur (touche X), sinon allumés la nuit dès qu'il y a quelqu'un au volant. */
const lightsOn = (c) => !c.wreck && (!!c.beam || (c.lights ?? (!!(c.driver || c.player) && isNight())));
/** Clignotant allumé à cet instant (environ 1,5 clignotement par seconde, comme une vraie voiture). */
const signalLit = (c) => !!c.sig && Math.floor(S.time / 20) % 2 === 0;
/** Trafic : clignotant du côté du prochain virage, dans les derniers mètres avant le carrefour. */
function aiSignal(c) {
  if (c.circ || c.turn === undefined || c.trig === undefined) return (c.sig = 0);
  const along = c.dir % 2 === 0 ? c.x : c.y,
    soon = Math.abs(along - c.trig) < 380; // à peu près la moitié d'un pâté de maisons avant de tourner
  c.sig = !soon ? 0 : c.turn === (c.dir + 1) % 4 ? 1 : c.turn === (c.dir + 3) % 4 ? -1 : 0;
}

export {
  MODELS,
  TRAFFIC,
  isNight,
  lightsOn,
  signalLit,
  blast,
  carCircles,
  carDamage,
  carFx,
  carPairs,
  pushOutOfCars,
  carPeds,
  makeCar,
  spawnRingCar,
  spawnTraffic,
  updCar,
  wake,
};
