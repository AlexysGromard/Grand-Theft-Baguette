// Boucle de simulation : population, nettoyage, recherche, mort / arrestation. Sans navigateur (voir game/local.js).
import { sfxFor } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { M, S, player, posOf, viewR } from '../core/state.js';
import { fmt, hyp, mulberry, PI, pick, rand, rnd } from '../core/utils.js';
import {
  CHANTS,
  CRS_SAY,
  copSees,
  freeSlot,
  makePed,
  say,
  spawnCiv,
  spawnCrs,
  spawnManif,
  updCall,
  updPed,
} from '../entities/peds.js';
import { addWanted, exitCar, goArmy, updatePlayer } from '../entities/player.js';
import { roadblock, spawnCopCar } from '../entities/police.js';
import { MODELS, TRAFFIC, carPairs, carPeds, makeCar, spawnRingCar, updCar } from '../entities/vehicles.js';
import { updBody } from '../entities/carPhysics.js';
import { spawnTraffic } from '../entities/traffic.js';
import { flashed, toast } from './objectives.js';
import {
  popText,
  throwNade,
  updBoules,
  updBullets,
  updDebris,
  updGas,
  updNades,
  updParts,
} from '../systems/effects.js';
import { spawnPickup, spawnWorldCash, updPickups } from '../systems/pickups.js';
import { updJob } from '../systems/jobs.js';
import { RENT_EVERY, rentOf } from '../systems/poi.js';
import { STAGES, stageOf, stepDrunk } from '../systems/drunk.js';
import { FOOD, onDown, updInventory } from '../systems/inventory.js';
import { updTutorial } from '../systems/tutorial.js';
import { updEmote } from '../systems/emotes.js';
import { updRestos } from '../systems/restos.js';
import {
  ARMY_AFTER,
  DISPATCH,
  HEAT_STARS,
  SEARCH_AFTER,
  UNITS,
  callOffPursuit,
  searchTime,
} from '../systems/wanted.js';
import { HOURS_PER_FRAME } from '../systems/daynight.js';
import { updDangers } from '../systems/danger.js';
import { bells, updCathedral } from '../systems/cathedral.js';
import { updHeist } from '../systems/heist.js';
import { updMissions } from '../systems/missions.js';
import { updMuseum } from '../systems/museum.js';
import { updHomes } from '../systems/homes.js';
import { declare, updTaxes } from './taxes.js';
import { updAccounts, updMarket } from './finance.js';
import { updEvents } from './events.js';
import { updCliches } from './cliches.js';
import { blocks, insideSolid, nearestBlock } from '../world/city.js';
import { landmarkAt } from '../world/etoile.js';
import { pedestrianAt } from '../world/roads.js';
import { porteAt } from '../world/periph.js';
import { bridgeAt } from '../world/seine.js';
import { CELL, HALF_ROAD, KMH, NB, NR, ORIGIN, PARK, RC, RING, SEG } from '../world/layout.js';
import { POLICE_DOOR, RADARS, SHOPS, curbSpot } from '../world/places.js';
import { beforeGarage } from '../world/homeSites.js';
import { PLANS, locate } from '../world/homes.js';
import { venueAt } from '../world/interiors.js';
import { updPigeons } from '../systems/pigeons.js';
import { updRiverLife } from '../systems/riverLife.js';
import { updBoats } from '../systems/boats.js';
import { rememberParking, updRepair } from '../systems/repair.js';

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

/** Place de stationnement impossible : rue piétonne, pont, ou devant la porte d'un garage. */
const noParking = (x, y) => !!pedestrianAt(x, y) || !!bridgeAt(x, y) || beforeGarage(x, y);
function respawnWorld() {
  const Rp = mulberry(77),
    // parkings du centre commercial : des places pour voitures et deux-roues, pas pour un bus ou un camion
    LOT = TRAFFIC.filter((k) => MODELS[k].tier || MODELS[k].cat === 'moto');
  // vitrine de la concession : premium à voler (alarme), hypercars verrouillées
  const cs = SHOPS.find((s) => s.kind === 'concession');
  [
    ['a110', -250],
    ['p911', -170],
    ['chiron', 110],
    ['lambo', 190],
    ['rs6', 270],
  ].forEach(([model, along]) => {
    const q = curbSpot(cs, along),
      c = makeCar(model, q.x, q.y, q.a);
    c.parked = true;
    c.locked = MODELS[model].tier >= 5;
    S.cars.push(c);
  });
  // quartier chic : voitures de luxe garées le long des trottoirs (graine dédiée)
  const Rl = mulberry(1789),
    lux = Object.keys(MODELS).filter((k) => MODELS[k].tier === 4),
    gapC = HALF_ROAD - PARK;
  for (const row of blocks)
    for (const b of row) {
      if (!b.chic) continue;
      for (const side of 'NSEW') {
        if (Rl() < 0.4) continue;
        const u = 0.15 + Rl() * 0.7,
          along = (x0, x1) => x0 + (x1 - x0) * u,
          q =
            side === 'S'
              ? [along(b.x0, b.x1), b.y1 + gapC, PI]
              : side === 'N'
                ? [along(b.x0, b.x1), b.y0 - gapC, 0]
                : side === 'E'
                  ? [b.x1 + gapC, along(b.y0, b.y1), PI / 2]
                  : [b.x0 - gapC, along(b.y0, b.y1), -PI / 2];
        const model = lux[Math.floor(Rl() * lux.length)];
        if (S.cars.some((c) => hyp(c.x - q[0], c.y - q[1]) < 80) || noParking(q[0], q[1])) continue;
        S.cars.push(Object.assign(makeCar(model, q[0], q[1], q[2]), { parked: true }));
      }
    }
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
    if (insideSolid(x, y) || S.cars.some((c) => hyp(c.x - x, c.y - y) < 80) || noParking(x, y)) continue;
    const c = makeCar(TRAFFIC[Math.floor(Rp() * TRAFFIC.length)], x, y, a);
    c.parked = true;
    S.cars.push(c);
  }
  // parkings de la banlieue : utilitaires devant les entrepôts, voitures au centre commercial
  for (const b of blocks.flat())
    for (const [x, y, a] of b.parking || []) {
      const model = b.type === 'entrepot' ? 'kangoo' : LOT[Math.floor(Rp() * LOT.length)];
      S.cars.push(Object.assign(makeCar(model, x, y, a), { parked: true }));
    }
  for (const x of [2580, 2660, 2900].map((v) => v + ORIGIN))
    S.cars.push(Object.assign(makeCar('police', x, RC(RING + 2) - PARK, PI), { parked: true }));
  S.cars.push(Object.assign(makeCar('crs', 2200 + ORIGIN, 1712 + ORIGIN, 0), { parked: true }));
  S.cars.push(
    Object.assign(makeCar('clio', 1420 + ORIGIN, RC(RING + 2) - PARK, PI, '#c8102e'), {
      parked: true,
      sig: 2,
    }), // en double file, warnings allumés
  );
  for (let i = 0; i < 30; i++) {
    const r = Math.floor(i / 5),
      c = i % 5;
    spawnManif(i, M.x - r * 24, RC(RING + 2) + (c - 2) * 18);
  }
  for (let i = 0; i < 8; i++) spawnCrs(i, 2288 + ORIGIN, 1548 + ORIGIN + i * 15);
  rememberParking();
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
  // chaque joueur recherché a ses propres renforts à ses trousses
  for (const pl of S.players) if (pl.wanted > 0 && !pl.over) dispatch(pl, dt);
}
/** Renforts selon le niveau de `pl` : un à la fois, dans l'ordre police, BAC, CRS, RAID ; barrages en poursuite. */
function dispatch(pl, dt) {
  const lvl = DISPATCH[pl.wanted];
  pl.copT -= dt;
  if (pl.copT <= 0) {
    pl.copT = pl.search ? 300 : 150;
    const k = UNITS.find(
      (k) =>
        S.cars.filter((c) => c.cop && !c.wreck && !c.block && c.target === pl && c.model === k).length <
        (lvl[k] || 0),
    );
    if (k) spawnCopCar(k, pl);
  }
  if (lvl.block && !pl.search && pl.car) {
    pl.blockT -= dt;
    if (pl.blockT <= 0) {
      const model = pl.wanted >= 6 ? 'vab' : pl.wanted >= 5 ? 'raid' : pl.wanted >= 4 ? 'crs' : 'police',
        // deux véhicules par barrage ; un barrage reste dressé tant qu'un joueur est à moins de 1 600 (cleanup)
        up = S.cars.filter((c) => c.block && c.target === pl && !c.wreck && c.model !== 'beton').length / 2;
      if (up >= lvl.blocks) pl.blockT = 120;
      else pl.blockT = roadblock(pl, model) ? lvl.block * 60 : 120;
    }
  }
}
/**
 * Voiture que plus rien ne retient : ni conducteur, ni place d'origine (une voiture garée volée la perd), ni
 * propriétaire en jeu (un véhicule prêté par l'agence ne compte pas : on ne le garde pas une fois laissé).
 * Sans ce nettoyage, les voitures abandonnées s'accumulent et ralentissent le serveur.
 */
const abandoned = (c) =>
  !c.ai && !c.driver && !c.parked && !(c.owner && !c.loan && S.players.includes(c.owner));
function cleanup() {
  S.cars = S.cars.filter((c) => {
    if (c.player || S.players.some((pl) => pl.job?.van === c || pl.job?.car === c)) return true;
    if (c.remove) return false;
    if (c.mission) return true; // véhicule de mission : retiré par sa partie
    const d = nearestDist(c.x, c.y);
    if (c.ai && (d > 1900 || (c.stuck > 200 && d > viewR() + 50))) return false;
    if ((c.wreck || abandoned(c)) && d > 1600) return false;
    return true;
  });
  S.peds = S.peds.filter((p) => {
    if (p.remove) return false;
    if (p.mission) return true;
    if (p.state === 'dead' && p.deadT <= 0) return false;
    if (p.type === 'civ' && (p.state === 'walk' || p.folk) && nearestDist(p.x, p.y) > 1700) return false;
    return true;
  });
  S.bullets = S.bullets.filter((b) => b.life > 0);
}
/** Ivresse : dégrisement progressif, gueule de bois, et gauche-droite qui s'inversent quand on est ivre mort. */
function updDrunk(pl, dt) {
  const d = pl.drunk,
    was = stageOf(d.alc),
    hung = d.hang > 0,
    hp = stepDrunk(d, dt);
  if (hp && pl.hp > 10) pl.hp = Math.max(10, pl.hp - hp); // une gueule de bois ne tue pas
  if (!hung && d.hang > 0)
    toast('🤕 Gueule de bois : mal au crâne, tu perds de la vie. Un Alka-Seltzer ?', pl);
  const now = stageOf(d.alc);
  if (now < was) toast(now ? `${STAGES[now][1]} : ça redescend doucement.` : '💧 Tu as dessoûlé.', pl);
  d.inv = Math.max(0, d.inv - dt);
  if (now >= 3 && d.inv <= 0 && rnd() < 0.004 * dt) d.inv = rand(40, 100);
  if (now >= 2 && rnd() < 0.003 * dt) {
    const P = posOf(pl);
    popText(P.x, P.y - 20, '*hic*', '#e9d3a0');
  }
}
/** Loyers des biens achetés à l'agence, encaissés chaque minute de jeu. */
function updRent(pl, dt) {
  if (!pl.homes.length) return;
  pl.rentT += dt;
  if (pl.rentT < RENT_EVERY) return;
  pl.rentT = 0;
  const r = rentOf(pl.homes);
  pl.money += r;
  declare(pl, r);
  toast(`🏠 Loyers encaissés : +${fmt(r)} € (à déclarer, évidemment)`, pl);
}
/** Le bonneteur de Pigalle tient sa table quand un joueur passe dans le coin (sauf s'il a été chassé). */
function updBonneteur(dt) {
  if (S.bonnClosed > 0) {
    S.bonnClosed -= dt;
    return;
  }
  const s = SHOPS.find((s) => s.kind === 'bonneteau');
  if (nearestDist(s.dx, s.dy) > 900 || S.peds.some((p) => p.bonneteur)) return;
  const q = curbSpot(s),
    p = makePed('civ', s.dx, s.dy);
  Object.assign(p, { bonneteur: true, hx: s.dx, hy: s.dy, ha: Math.atan2(q.y - s.dy, q.x - s.dx) });
  Object.assign(p, { hat: 'beret', shirt: '#3b3b3b', stripes: false, baguette: false, acc: null });
  S.peds.push(p);
}
/**
 * Recherche à la GTA : tant qu'un flic voit `pl`, il connaît sa position. Hors de vue, les étoiles
 * clignotent et les agents fouillent autour du dernier endroit où il a été vu ; caché assez longtemps,
 * il perd une étoile à la fois.
 */
function updWanted(pl, dt) {
  if (pl.wanted <= 0) {
    pl.search = false;
    if (pl.patrolT > 0) pl.patrolT -= dt;
    return;
  }
  pl.patrolT = 0;
  // tenir longtemps à 5 étoiles sans se faire semer : l'armée prend le relais
  if (pl.wanted === 5 && !pl.search) {
    pl.hot5 += dt;
    if (pl.hot5 > ARMY_AFTER) goArmy(pl, "Trois minutes de chaos à 5 étoiles : Paris appelle l'armée !");
  } else if (pl.wanted < 5) pl.hot5 = 0;
  const P = posOf(pl);
  pl.seeT -= dt;
  if (pl.seeT <= 0) {
    pl.seeT = 6; // la ligne de vue coûte cher : 10 fois par seconde suffit
    // voiture de luxe volée : le traceur la suit, impossible de se faire oublier sans changer de voiture
    pl.seen = copSees(P) || !!(pl.car && pl.car.flagged);
  }
  if (pl.seen) {
    if (pl.search) toast('👀 Repéré !', pl);
    pl.calm = 0;
    pl.search = false;
    pl.lkx = P.x;
    pl.lky = P.y;
    return;
  }
  pl.calm += dt;
  if (!pl.search && pl.calm > SEARCH_AFTER) {
    pl.search = true;
    toast('🔎 Hors de vue : les flics fouillent le secteur. Reste caché.', pl);
  }
  if (pl.calm > SEARCH_AFTER + searchTime(pl.wanted)) {
    pl.wanted--;
    pl.heat = HEAT_STARS[pl.wanted];
    pl.calm = SEARCH_AFTER;
    if (pl.wanted === 0) {
      pl.search = false;
      pl.patrolT = 60 * 45; // les voitures restent patrouiller le quartier un moment
      toast(
        "😎 Les flics ont lâché l'affaire. Quelques patrouilles ratissent encore le coin, fais profil bas.",
        pl,
      );
    } else toast('Gyrophares : ' + pl.wanted, pl);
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
        const kmh = Math.abs(c.fwd) * KMH,
          lim = r.lim + (S.event?.radar || 0);
        if (kmh > lim + 0.5) {
          flashed(pl, kmh, lim);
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
    home = locate(P.x, P.y),
    name =
      (home && (home.part === 'garage' ? 'Parking -1' : PLANS[home.kind].label)) ||
      venueAt(P.x, P.y)?.nameAt(P.x, P.y) ||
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
      throwNade(c, c.x, c.y, M.x - M.dir * rand(0, 40), RC(RING + 2) + rand(-40, 40));
      say(c, pick(CRS_SAY));
    }
  }
}
// en ligne : part de l'argent liquide qu'un joueur tué par un autre laisse tomber, à ramasser
const KILL_DROP = 0.25;
/** `pl` tué par le joueur `killer` : argent au sol, une étoile de plus pour le tueur, annonce à tous. */
function killedBy(killer, pl) {
  const lost = Math.floor(pl.money * KILL_DROP),
    who = (o) => o.name || 'un joueur';
  if (lost > 0) {
    pl.money -= lost;
    spawnPickup(pl.x, pl.y, 'cash', lost);
  }
  addWanted(killer, 1, `Meurtre de ${who(pl)} !`, Math.min(5, killer.wanted + 1));
  const cash = lost > 0 ? ` ${fmt(lost)} € sont tombés par terre.` : '';
  toast(`💀 ${who(killer)} t'a éliminé.${cash}`, pl);
  toast(`🎯 Tu as éliminé ${who(pl)} !${cash}`, killer);
  emit('kill', killer, pl, killer.car ? 'car' : killer.weapon);
}
/** killer : le joueur qui a porté le coup fatal (en ligne), ou null. */
function wasted(pl, killer = null) {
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
  if (killer && killer !== pl) killedBy(killer, pl);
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
  // le sac reste ; la police, elle, garde l'alcool et la trousse, et le dit
  const taken = onDown(pl, t !== 'dead'),
    seized = [
      'munitions',
      taken.some((id) => FOOD[id].drinks) && 'alcool',
      taken.includes('trousse') && 'trousse',
    ].filter(Boolean);
  // tombé sur un bateau ou un quai bas : l'hôpital et le commissariat sont en ville
  pl.boat = null;
  pl.low = false;
  if (t === 'dead') {
    const s = SHOPS.filter((s) => s.kind === 'hopital').reduce((a, b) =>
      hyp(a.dx - pl.x, a.dy - pl.y) < hyp(b.dx - pl.x, b.dy - pl.y) ? a : b,
    );
    pl.x = s.dx;
    pl.y = s.dy;
    pl.money = Math.max(0, pl.money - 100);
    toast(`🏥 Remis sur pied : ${s.name}. Facture : 100 €.`, pl);
  } else {
    pl.x = POLICE_DOOR.x;
    pl.y = POLICE_DOOR.y;
    const fine = Math.min(100, Math.max(0, pl.money));
    pl.money -= fine;
    if (fine > 0) pl.fine = fine;
    toast(`🚔 Sorti de garde à vue. Confisqué : ${seized.join(', ')}. Amende : 100 €.`, pl);
  }
  // on garde ses armes et, à l'hôpital, ses munitions ; la police, elle, les confisque
  if (t !== 'dead') for (const w in pl.ammo) pl.ammo[w] = 0;
  pl.call = null;
  pl.hp = 100;
  pl.armor = 0;
  pl.vest = false;
  pl.arrest = 0;
  // l'hôpital ou la cellule de dégrisement : on ressort sobre (la gueule de bois, elle, reste)
  Object.assign(pl.drunk, { alc: 0, peak: 0, fast: 0, inv: 0 });
  pl.kx = pl.ky = 0;
  pl.wanted = 0;
  pl.heat = 0;
  pl.calm = 0;
  pl.search = false;
  pl.crsAngry = 0;
  callOffPursuit(pl);
  emit('respawn', pl);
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
  S.clock += dt * HOURS_PER_FRAME;
  while (S.clock >= 24) {
    S.clock -= 24;
    S.day++;
  }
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
  updDangers();
  updNades(dt);
  updBoules(dt);
  updRiverLife(dt, nearestDist);
  updBonneteur(dt);
  updDebris(dt);
  updGas(dt);
  updParts(dt);
  updPickups(dt);
  updPigeons(dt);
  updBoats(dt);
  if (S.running) {
    updRadars(dt);
    updEvents(dt);
    updMarket(dt);
    for (const pl of S.players) {
      updWanted(pl, dt);
      updCall(pl, dt);
      updZone(pl, dt);
      updPedestrianZone(pl, dt);
      updJob(pl, dt);
      updRent(pl, dt);
      updDrunk(pl, dt);
      updInventory(pl, dt);
      updTutorial(pl);
      updEmote(pl, dt);
      updTaxes(pl, dt);
      updAccounts(pl, dt);
      updCliches(pl, dt);
      if (pl.louvreT > 0) pl.louvreT -= dt;
      if (pl.fenceT > 0) pl.fenceT -= dt;
    }
  }
  population(dt);
  updCathedral(dt);
  updHeist();
  updMuseum(dt);
  updHomes(dt);
  updRestos(dt);
  if (S.running) updMissions(dt);
  bells();
  updRepair(dt);
  cleanup();
  for (const pl of S.players) updPersonal(pl, dt);
}

export { STEP, advance, busted, callOffPursuit, respawn, respawnWorld, update, updPersonal, updZone, wasted };
