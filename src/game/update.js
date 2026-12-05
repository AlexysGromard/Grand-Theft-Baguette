// Boucle de simulation : population, nettoyage, recherche, mort / arrestation. Sans navigateur (voir game/local.js).
import { sfxFor } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { M, S, player, posOf, viewR } from '../core/state.js';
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
 * Fait avancer la simulation de `dt` images réelles par pas fixes (avec `step`, update par défaut).
 * Renvoie le nombre de pas joués.
 * scale : ralenti du solo (roue d'armes) ; on garde 120 pas par seconde réelle, chacun plus court, pour que
 * le ralenti reste fluide. En ligne, scale vaut toujours 1.
 */
function advance(dt, scale = 1, step = update) {
  lag += dt;
  let n = 0;
  while (lag >= STEP && n < MAX_STEPS) {
    step(STEP * scale);
    lag -= STEP;
    n++;
  }
  if (n === MAX_STEPS) lag = 0;
  return n;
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
/** Distance du point (x, y) au joueur en jeu le plus proche. */
function nearestDist(x, y) {
  let d = Infinity;
  for (const pl of S.players) {
    const P = posOf(pl);
    d = Math.min(d, hyp(P.x - x, P.y - y));
  }
  return d;
}
// Plafonds pour toute la ville : à plusieurs, le serveur et le réseau restent légers même si chacun est dans
// son coin (en solo, les plafonds par joueur ci-dessous sont atteints avant).
const MAX_TRAFFIC = 60,
  MAX_RING = 30,
  MAX_CIVS = 110;
let total = { traffic: 0, ring: 0, civs: 0 };
// Trafic et passants : autant autour de chaque joueur qu'en solo, comptés dans le rayon où cleanup les garde.
function populateAround(pl, dt) {
  const P = posOf(pl),
    near = (e, r) => Math.abs(e.x - P.x) < r && Math.abs(e.y - P.y) < r && hyp(e.x - P.x, e.y - P.y) < r;
  let nT = 0,
    nR = 0,
    nC = 0;
  for (const c of S.cars) if (c.ai && near(c, 1900)) c.ring ? nR++ : nT++;
  for (const p of S.peds) if (p.type === 'civ' && p.state !== 'dead' && near(p, 1700)) nC++;
  if (nT < 24 && total.traffic < MAX_TRAFFIC && rnd() < 0.2 * dt) spawnTraffic(P, false);
  if (nR < 16 && total.ring < MAX_RING && rnd() < 0.25 * dt) spawnRingCar(P, false);
  if (nC < 42 && total.civs < MAX_CIVS && rnd() < 0.3 * dt) spawnCiv(P, false);
}
function population(dt) {
  total = { traffic: 0, ring: 0, civs: 0 };
  for (const c of S.cars) if (c.ai) c.ring ? total.ring++ : total.traffic++;
  for (const p of S.peds) if (p.type === 'civ' && p.state !== 'dead') total.civs++;
  for (const pl of S.players) populateAround(pl, dt);
  let nM = 0,
    nH = 0,
    nW = 0;
  for (const p of S.peds) {
    if (p.state === 'dead') continue;
    if (p.type === 'manif') nM++;
    else if (p.type === 'crs' && !p.van) nH++;
  }
  for (const k of S.pickups) if (k.world) nW++;
  if (nW < 50 && rnd() < 0.03 * dt) spawnWorldCash();
  if (nM < 30 && rnd() < 0.008 * dt) {
    const s = freeSlot('manif', 30);
    if (s >= 0) {
      const mx = 1650 + ORIGIN,
        my = RC(RING + 2),
        q = nearestDist(mx, my) > viewR() ? [mx, my] : [mx + 30, my + rand(-40, 40)];
      spawnManif(s, q[0], q[1]);
    }
  }
  const calm = S.players.every((pl) => pl.crsAngry <= 0 && pl.wanted < 3);
  if (nH < 8 && calm && rnd() < 0.004 * dt) {
    const s = freeSlot('crs', 8);
    if (s >= 0) spawnCrs(s, 2200 + ORIGIN, 1690 + ORIGIN);
  }
  // chaque joueur recherché a ses propres voitures de police à ses trousses
  for (const pl of S.players) {
    if (pl.wanted <= 0 || pl.over) continue;
    pl.copT -= dt;
    if (pl.copT > 0) continue;
    pl.copT = 150;
    const mine = S.cars.filter((c) => c.cop && !c.wreck && c.target === pl),
      nc = mine.filter((c) => !c.m.crs).length,
      nv = mine.length - nc;
    if (nc < pl.wanted) spawnCopCar('police', pl);
    else if (pl.wanted >= 3 && nv < pl.wanted - 2) spawnCopCar('crs', pl);
  }
}
function cleanup() {
  S.cars = S.cars.filter((c) => {
    if (c.player) return true;
    if (c.remove) return false;
    const d = nearestDist(c.x, c.y);
    if (c.ai && (d > 1900 || (c.stuck > 200 && d > viewR() + 50))) return false;
    if (c.wreck && d > 1600) return false;
    return true;
  });
  S.peds = S.peds.filter((p) => {
    if (p.remove) return false;
    if (p.state === 'dead' && p.deadT <= 0) return false;
    if (p.type === 'civ' && p.state === 'walk' && nearestDist(p.x, p.y) > 1700) return false;
    return true;
  });
  S.bullets = S.bullets.filter((b) => b.life > 0);
}
function updWanted(pl, dt) {
  if (pl.wanted <= 0) return;
  if (copsNear(posOf(pl), 650)) pl.calm = 0;
  else {
    pl.calm += dt;
    if (pl.calm > 60 * (6 + pl.wanted * 2.5)) {
      pl.wanted--;
      pl.calm = 0;
      if (pl.wanted === 0) {
        toast("😎 Les flics ont lâché l'affaire.", pl);
        obj('seme', pl);
      } else toast('Gyrophares : ' + pl.wanted, pl);
    }
  }
}
function updRadars(dt) {
  for (const r of RADARS) {
    r.cd = Math.max(0, r.cd - dt);
    if (r.cd > 0) continue;
    for (const pl of S.players) {
      if (!pl.car || pl.over) continue;
      const c = pl.car,
        al = r.ax === 'h' ? c.x - r.x : c.y - r.y,
        cr = r.ax === 'h' ? c.y - r.y : c.x - r.x;
      if (Math.abs(al) < 20 && Math.abs(cr) < r.half) {
        const kmh = Math.abs(c.fwd) * KMH;
        if (kmh > r.lim + 0.5) {
          flashed(pl, kmh, r.lim);
          r.cd = 90;
          break;
        }
      }
    }
  }
}
// rouler dans une rue piétonne : au bout d'un moment, quelqu'un appelle la police
function updPedestrianZone(pl, dt) {
  const c = pl.car;
  if (c && Math.abs(c.fwd || 0) > 0.4 && pedestrianAt(c.x, c.y)) {
    pl.pedT += dt;
    if (pl.pedT > 90) {
      pl.pedT = -600; // une seule plainte par passage
      addWanted(pl, 1, 'Rue piétonne ! Un riverain a appelé la police.');
    }
  } else if (pl.pedT > 0) pl.pedT = 0;
  else if (pl.pedT < 0) pl.pedT = Math.min(0, pl.pedT + dt);
}
function updZone(pl, dt) {
  const P = posOf(pl),
    spot = porteAt(P.x, P.y) || bridgeAt(P.x, P.y),
    rue = pedestrianAt(P.x, P.y),
    name =
      landmarkAt(P.x, P.y) ||
      (rue && rue.name + ' (piétonne)') ||
      (spot ? spot.name : nearestBlock(P.x, P.y).name);
  if (name !== pl.zone) {
    pl.zone = name;
    pl.zoneT = 220;
  }
  if (pl.zoneT > 0) pl.zoneT -= dt;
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
  if (S.running)
    for (const pl of S.players) {
      const P = posOf(pl);
      if (hyp(P.x - M.x, P.y - RC(RING + 2)) < 380) obj('manif', pl);
    }
}
function wasted(pl) {
  if (pl.over) return;
  if (pl.car) {
    const c = pl.car;
    pl.x = c.x;
    pl.y = c.y;
    c.player = false;
    c.driver = false;
    pl.car = null;
  }
  pl.over = { type: 'dead', t: 220 };
  emit('playerDown', pl);
  sfxFor(pl, 'beep', 300, 0.6, 'sawtooth', 0.15, 80);
}
function busted(pl) {
  if (pl.over) return;
  if (pl.car) exitCar(pl);
  pl.over = { type: 'busted', t: 220 };
  emit('playerDown', pl);
  sfxFor(pl, 'alert');
}
function respawn(pl) {
  const t = pl.over.type;
  pl.over = null;
  if (t === 'dead') {
    const s = SHOPS.find((s) => s.kind === 'hopital');
    pl.x = s.dx;
    pl.y = s.dy;
    pl.money = Math.max(0, pl.money - 100);
    toast("🏥 Remis sur pied à l'hôpital Sainte-Baguette. Facture : 100 €.", pl);
  } else {
    pl.x = POLICE_DOOR.x;
    pl.y = POLICE_DOOR.y;
    pl.money = Math.max(0, pl.money - 100);
    const bag = pl.owned.baguette;
    pl.owned = { fists: true, baguette: bag };
    pl.ammo = { pistol: 0, shotgun: 0 };
    if (pl.weapon !== 'baguette') pl.weapon = 'fists';
    toast('🚔 Sorti de garde à vue. Armes confisquées, amende : 100 €.', pl);
  }
  pl.hp = 100;
  pl.armor = 0;
  pl.arrest = 0;
  pl.kx = pl.ky = 0;
  pl.wanted = 0;
  pl.calm = 0;
  pl.crsAngry = 0;
  callOffPursuit(pl);
  emit('respawn', pl);
}
/** La police qui poursuivait `pl` rentre au poste. */
function callOffPursuit(pl) {
  for (const c of S.cars) if (c.cop && c.target === pl) c.remove = true;
  for (const p of S.peds)
    if (p.target === pl && (p.type === 'cop' || (p.type === 'crs' && p.van))) p.remove = true;
}
/** Minuteries personnelles : messages, secousses, délais entre deux plaintes. */
/** serverDecides : en ligne, dans le navigateur, c'est le serveur qui fait réapparaître le joueur. */
function updPersonal(pl, dt, serverDecides = false) {
  if (pl.over) {
    pl.over.t -= dt;
    if (pl.over.t <= 0 && !serverDecides) respawn(pl);
  }
  pl.flash = Math.max(0, pl.flash - 0.03 * dt);
  pl.shake = Math.max(0, pl.shake - 0.5 * dt);
  pl.hurtT = Math.max(0, pl.hurtT - dt);
  pl.gasOn = Math.max(0, pl.gasOn - dt);
  pl.crsAngry = Math.max(0, pl.crsAngry - dt);
  pl.lawHitCd = Math.max(0, pl.lawHitCd - dt);
  pl.ramCd = Math.max(0, pl.ramCd - dt);
  for (const t of pl.toasts) t.t -= dt;
  pl.toasts = pl.toasts.filter((t) => t.t > 0);
  if (pl.big) {
    pl.big.life -= dt;
    if (pl.big.life <= 0) pl.big = null;
  }
}
function update(dt) {
  S.time += dt;
  if (S.running) for (const pl of S.players) if (!pl.over) updatePlayer(pl, dt);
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
    updRadars(dt);
    for (const pl of S.players) {
      updWanted(pl, dt);
      updZone(pl, dt);
      updPedestrianZone(pl, dt);
      updJob(pl, dt);
    }
  }
  population(dt);
  cleanup();
  for (const pl of S.players) updPersonal(pl, dt);
}

export { STEP, advance, busted, callOffPursuit, respawnWorld, update, updPersonal, updZone, wasted };
