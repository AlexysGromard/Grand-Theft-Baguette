// Boucle de simulation : population, nettoyage, recherche, mort / arrestation. Sans navigateur (voir game/local.js).
import { sfxAlert, sfxBeep } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { M, S, player, pp, viewR } from '../core/state.js';
import { hyp, mulberry, PI, pick, rand, rnd } from '../core/utils.js';
import {
  CHANTS,
  CRS_SAY,
  copsNear,
  freeSlot,
  say,
  spawnCiv,
  spawnCrs,
  spawnManif,
  updPed,
} from '../entities/peds.js';
import { addWanted, exitCar, updatePlayer } from '../entities/player.js';
import { spawnCopCar } from '../entities/police.js';
import {
  TRAFFIC,
  carPairs,
  carPeds,
  makeCar,
  spawnRingCar,
  spawnTraffic,
  updCar,
} from '../entities/vehicles.js';
import { updBody } from '../entities/carPhysics.js';
import { flashed, obj, toast } from './objectives.js';
import { throwNade, updBullets, updGas, updNades, updParts } from '../systems/effects.js';
import { spawnWorldCash, updPickups } from '../systems/pickups.js';
import { updJob } from '../systems/jobs.js';
import { blocks, insideSolid, nearestBlock } from '../world/city.js';
import { landmarkAt } from '../world/etoile.js';
import { pedestrianAt } from '../world/roads.js';
import { porteAt } from '../world/periph.js';
import { bridgeAt } from '../world/seine.js';
import { CELL, KMH, NB, NR, ORIGIN, PARK, RC, RING, SEG } from '../world/layout.js';
import { POLICE_DOOR, RADARS, SHOPS } from '../world/places.js';
import { updPigeons } from '../systems/pigeons.js';
import { updBoats } from '../systems/boats.js';

/* ================= BOUCLE ================= */
// La simulation avance toujours du même pas, quel que soit l'écran : 0,5 image à 60 i/s, soit 1/120 s.
// Les temps (dt) restent comptés en images à 60 i/s.
const STEP = 0.5;
const MAX_STEPS = 8; // au-delà (onglet en arrière-plan, gros ralentissement), on laisse filer le retard
let lag = 0;

/**
 * Fait avancer la simulation de `dt` images réelles par pas fixes, en appelant before() avant chacun.
 * scale : ralenti du solo (roue d'armes) ; on garde 120 pas par seconde réelle, chacun plus court, pour que
 * le ralenti reste fluide. En ligne, scale vaut toujours 1.
 */
function advance(dt, before, scale = 1) {
  lag += dt;
  let n = 0;
  while (lag >= STEP && n < MAX_STEPS) {
    before();
    update(STEP * scale);
    lag -= STEP;
    n++;
  }
  if (n === MAX_STEPS) lag = 0;
}

function respawnWorld() {
  const Rp = mulberry(77);
  for (let n = 0; n < 60; n++) {
    const h = Rp() < 0.5,
      k = Math.floor(Rp() * NR),
      seg = Math.floor(Rp() * NB),
      al = seg * SEG + CELL + 40 + Rp() * (SEG - CELL - 80),
      side = Rp() < 0.5 ? -1 : 1,
      off = side * PARK;
    if (h && k === 2 && seg === 2) continue;
    if ((k === 0 && side < 0) || (k === NB && side > 0)) continue;
    const x = h ? al : RC(k) + off,
      y = h ? RC(k) + off : al,
      a = h ? (side > 0 ? 0 : PI) : side > 0 ? -PI / 2 : PI / 2;
    if (insideSolid(x, y) || S.cars.some((c) => hyp(c.x - x, c.y - y) < 80)) continue;
    const c = makeCar(TRAFFIC[Math.floor(Rp() * TRAFFIC.length)], x, y, a);
    c.parked = true;
    S.cars.push(c);
  }
  // parkings de la banlieue : utilitaires devant les entrepôts, voitures au centre commercial
  for (const b of blocks.flat())
    for (const [x, y, a] of b.parking || []) {
      const model = b.type === 'entrepot' ? 'kangoo' : TRAFFIC[Math.floor(Rp() * TRAFFIC.length)];
      S.cars.push(Object.assign(makeCar(model, x, y, a), { parked: true }));
    }
  for (const x of [2580, 2660, 2900].map((v) => v + ORIGIN))
    S.cars.push(Object.assign(makeCar('police', x, RC(RING + 2) - PARK, PI), { parked: true }));
  S.cars.push(Object.assign(makeCar('crs', 2200 + ORIGIN, 1712 + ORIGIN, 0), { parked: true }));
  S.cars.push(
    Object.assign(makeCar('clio', 1420 + ORIGIN, RC(RING + 2) - PARK, PI, '#c8102e'), { parked: true }),
  );
  for (let i = 0; i < 30; i++) {
    const r = Math.floor(i / 5),
      c = i % 5;
    spawnManif(i, M.x - r * 24, RC(RING + 2) + (c - 2) * 18);
  }
  for (let i = 0; i < 8; i++) spawnCrs(i, 2288 + ORIGIN, 1548 + ORIGIN + i * 15);
  for (let i = 0; i < 50; i++) spawnWorldCash();
  for (let i = 0; i < 22; i++) spawnTraffic(player, true);
  for (let i = 0; i < 12; i++) spawnRingCar(player, true);
  for (let i = 0; i < 40; i++) spawnCiv(player, true);
}
function population(dt) {
  const P = pp();
  let nT = 0,
    nC = 0,
    nM = 0,
    nH = 0,
    nW = 0;
  let nR = 0;
  for (const c of S.cars) if (c.ai) c.ring ? nR++ : nT++;
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    if (p.type === 'civ') nC++;
    else if (p.type === 'manif') nM++;
    else if (p.type === 'crs' && !p.van) nH++;
  }
  for (const k of S.pickups) if (k.world) nW++;
  if (nT < 24 && rnd() < 0.2 * dt) spawnTraffic(P, false);
  if (nR < 16 && rnd() < 0.25 * dt) spawnRingCar(P, false);
  if (nC < 42 && rnd() < 0.3 * dt) spawnCiv(P, false);
  if (nW < 50 && rnd() < 0.03 * dt) spawnWorldCash();
  if (nM < 30 && rnd() < 0.008 * dt) {
    const s = freeSlot('manif', 30);
    if (s >= 0) {
      const mx = 1650 + ORIGIN,
        my = RC(RING + 2),
        q = hyp(P.x - mx, P.y - my) > viewR() ? [mx, my] : [mx + 30, my + rand(-40, 40)];
      spawnManif(s, q[0], q[1]);
    }
  }
  if (nH < 8 && S.crsAngry <= 0 && S.wanted < 3 && rnd() < 0.004 * dt) {
    const s = freeSlot('crs', 8);
    if (s >= 0) spawnCrs(s, 2200 + ORIGIN, 1690 + ORIGIN);
  }
  if (S.wanted > 0) {
    S.copT -= dt;
    if (S.copT <= 0) {
      S.copT = 150;
      const nc = S.cars.filter((c) => c.cop && !c.wreck && !c.m.crs).length,
        nv = S.cars.filter((c) => c.cop && !c.wreck && c.m.crs).length;
      if (nc < S.wanted) spawnCopCar('police');
      else if (S.wanted >= 3 && nv < S.wanted - 2) spawnCopCar('crs');
    }
  }
}
function cleanup() {
  const P = pp();
  S.cars = S.cars.filter((c) => {
    if (c === player.car) return true;
    if (c.remove) return false;
    const d = hyp(c.x - P.x, c.y - P.y);
    if (c.ai && (d > 1900 || (c.stuck > 200 && d > viewR() + 50))) return false;
    if (c.wreck && d > 1600) return false;
    return true;
  });
  S.peds = S.peds.filter((p) => {
    if (p.remove) return false;
    if (p.state === 'dead' && p.deadT <= 0) return false;
    if (p.type === 'civ' && p.state === 'walk' && hyp(p.x - P.x, p.y - P.y) > 1700) return false;
    return true;
  });
  S.bullets = S.bullets.filter((b) => b.life > 0);
}
function updWanted(dt) {
  if (S.wanted <= 0) return;
  const P = pp();
  if (copsNear(P, 650)) S.calm = 0;
  else {
    S.calm += dt;
    if (S.calm > 60 * (6 + S.wanted * 2.5)) {
      S.wanted--;
      S.calm = 0;
      if (S.wanted === 0) {
        toast("😎 Les flics ont lâché l'affaire.");
        obj('seme');
      } else toast('Gyrophares : ' + S.wanted);
    }
  }
}
function updRadars(dt) {
  for (const r of RADARS) {
    r.cd = Math.max(0, r.cd - dt);
    if (!player.car || r.cd > 0 || S.over) continue;
    const c = player.car,
      al = r.ax === 'h' ? c.x - r.x : c.y - r.y,
      cr = r.ax === 'h' ? c.y - r.y : c.x - r.x;
    if (Math.abs(al) < 20 && Math.abs(cr) < r.half) {
      const kmh = Math.abs(c.fwd) * KMH;
      if (kmh > r.lim + 0.5) {
        flashed(kmh, r.lim);
        r.cd = 90;
      }
    }
  }
}
// rouler dans une rue piétonne : au bout d'un moment, quelqu'un appelle la police
function updPedestrianZone(dt) {
  const c = player.car;
  if (c && Math.abs(c.fwd || 0) > 0.4 && pedestrianAt(c.x, c.y)) {
    S.pedT = (S.pedT || 0) + dt;
    if (S.pedT > 90) {
      S.pedT = -600; // une seule plainte par passage
      addWanted(1, 'Rue piétonne ! Un riverain a appelé la police.');
    }
  } else if (S.pedT > 0) S.pedT = 0;
  else if (S.pedT < 0) S.pedT = Math.min(0, S.pedT + dt);
}
function updZone(dt) {
  const P = pp(),
    spot = porteAt(P.x, P.y) || bridgeAt(P.x, P.y),
    rue = pedestrianAt(P.x, P.y),
    name =
      landmarkAt(P.x, P.y) ||
      (rue && rue.name + ' (piétonne)') ||
      (spot ? spot.name : nearestBlock(P.x, P.y).name);
  if (name !== S.zone) {
    S.zone = name;
    S.zoneT = 220;
  }
  if (S.zoneT > 0) S.zoneT -= dt;
}
function updManifLeader(dt) {
  if (M.pause > 0) M.pause -= dt;
  else {
    M.x += M.dir * 0.35 * dt;
    if (M.x > 2120 + ORIGIN) {
      M.x = 2120 + ORIGIN;
      M.dir = -1;
      M.pause = 220;
    }
    if (M.x < 1800 + ORIGIN) {
      M.x = 1800 + ORIGIN;
      M.dir = 1;
      M.pause = 160;
    }
  }
  M.chantT -= dt;
  if (M.chantT <= 0) {
    M.chantT = rand(90, 170);
    const ms = S.peds.filter((p) => p.type === 'manif' && p.state === 'march');
    if (ms.length) say(pick(ms), pick(CHANTS));
  }
  M.nadeT -= dt;
  if (M.nadeT <= 0) {
    M.nadeT = rand(420, 720);
    const cr = S.peds.filter((p) => p.type === 'crs' && p.state === 'hold');
    if (cr.length && M.x > 1900 + ORIGIN) {
      const c = pick(cr);
      throwNade(c.x, c.y, M.x - M.dir * rand(0, 40), RC(RING + 2) + rand(-40, 40));
      say(c, pick(CRS_SAY));
    }
  }
  if (S.running && hyp(pp().x - M.x, pp().y - RC(RING + 2)) < 380) obj('manif');
}
function wasted() {
  if (S.over) return;
  if (player.car) {
    const c = player.car;
    player.x = c.x;
    player.y = c.y;
    c.player = false;
    c.driver = false;
    player.car = null;
  }
  S.over = { type: 'dead', t: 220 };
  emit('playerDown', player);
  sfxBeep(300, 0.6, 'sawtooth', 0.15, 80);
}
function busted() {
  if (S.over) return;
  if (player.car) exitCar();
  S.over = { type: 'busted', t: 220 };
  emit('playerDown', player);
  sfxAlert();
}
function respawn() {
  const t = S.over.type;
  S.over = null;
  if (t === 'dead') {
    const s = SHOPS.find((s) => s.kind === 'hopital');
    player.x = s.dx;
    player.y = s.dy;
    player.money = Math.max(0, player.money - 100);
    toast("🏥 Remis sur pied à l'hôpital Sainte-Baguette. Facture : 100 €.");
  } else {
    player.x = POLICE_DOOR.x;
    player.y = POLICE_DOOR.y;
    player.money = Math.max(0, player.money - 100);
    const bag = player.owned.baguette;
    player.owned = { fists: true, baguette: bag };
    player.ammo = { pistol: 0, shotgun: 0 };
    if (player.weapon !== 'baguette') player.weapon = 'fists';
    toast('🚔 Sorti de garde à vue. Armes confisquées, amende : 100 €.');
  }
  player.hp = 100;
  player.armor = 0;
  player.arrest = 0;
  player.kx = player.ky = 0;
  S.wanted = 0;
  S.calm = 0;
  S.crsAngry = 0;
  for (const c of S.cars) if (c.cop) c.remove = true;
  for (const p of S.peds) if (p.type === 'cop' || (p.type === 'crs' && p.van)) p.remove = true;
  emit('respawn', player);
}
function update(dt) {
  S.time += dt;
  if (S.running && !S.over) updatePlayer(dt);
  for (const c of S.cars) {
    updCar(c, dt);
    updBody(c, dt);
  }
  carPairs();
  carPeds();
  for (const p of S.peds) updPed(p, dt);
  updManifLeader(dt);
  updBullets(dt);
  updNades(dt);
  updGas(dt);
  updParts(dt);
  updPickups(dt);
  updPigeons(dt);
  updBoats(dt);
  if (S.running) {
    updWanted(dt);
    updRadars(dt);
    updZone(dt);
    updPedestrianZone(dt);
    updJob(dt);
  }
  population(dt);
  cleanup();
  if (S.over) {
    S.over.t -= dt;
    if (S.over.t <= 0) respawn();
  }
  S.flash = Math.max(0, S.flash - 0.03 * dt);
  S.shake = Math.max(0, S.shake - 0.5 * dt);
  S.hurtT = Math.max(0, S.hurtT - dt);
  S.crsAngry = Math.max(0, S.crsAngry - dt);
  S.lawHitCd = Math.max(0, S.lawHitCd - dt);
  S.ramCd = Math.max(0, S.ramCd - dt);
  for (const t of S.toasts) t.t -= dt;
  S.toasts = S.toasts.filter((t) => t.t > 0);
  if (S.big) {
    S.big.life -= dt;
    if (S.big.life <= 0) S.big = null;
  }
}

export { STEP, advance, busted, respawnWorld, update, wasted };
