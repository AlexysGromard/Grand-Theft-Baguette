// Boucle de simulation : population, nettoyage, recherche, caméra, mort / arrestation.
import { sfxAlert, sfxBeep, updAudio } from '../audio/audio.js';
import { M, S, cam, mouse, player, pp, viewR } from '../core/state.js';
import { PI, fmt, hyp, mulberry, pick, rand } from '../core/utils.js';
import { RENT_EVERY, rentOf } from '../systems/poi.js';
import { STAGES, stageOf, stepDrunk } from '../systems/drunk.js';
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
import { ARMY_AFTER, DISPATCH, HEAT_STARS, SEARCH_AFTER, UNITS, searchTime } from '../systems/wanted.js';
import {
  MODELS,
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
import { spawnWorldCash, updPickups } from '../systems/pickups.js';
import { updJob } from './jobs.js';
import { declare, updTaxes } from './taxes.js';
import { updEvents } from './events.js';
import { updCliches } from './cliches.js';
import { HOURS_PER_FRAME } from '../systems/daynight.js';
import { blocks, insideSolid, nearestBlock } from '../world/city.js';
import { landmarkAt } from '../world/etoile.js';
import { pedestrianAt } from '../world/roads.js';
import { porteAt } from '../world/periph.js';
import { bridgeAt } from '../world/seine.js';
import { CELL, HALF_ROAD, KMH, NB, NR, ORIGIN, PARK, RC, RING, SEG } from '../world/layout.js';
import { POLICE_DOOR, RADARS, SHOPS, curbSpot } from '../world/places.js';
import { updSave } from './save.js';
import { updGps } from './gps.js';
import { updView } from './view.js';
import { updPigeons } from '../systems/pigeons.js';
import { updBoats } from '../systems/boats.js';

/* ================= BOUCLE ================= */
function respawnWorld() {
  const Rp = mulberry(77);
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
        if (S.cars.some((c) => hyp(c.x - q[0], c.y - q[1]) < 80)) continue;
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
  if (nT < 24 && Math.random() < 0.2) spawnTraffic(P, false);
  if (nR < 16 && Math.random() < 0.25) spawnRingCar(P, false);
  if (nC < 42 && Math.random() < 0.3) spawnCiv(P, false);
  if (nW < 50 && Math.random() < 0.03) spawnWorldCash();
  if (nM < 30 && Math.random() < 0.008) {
    const s = freeSlot('manif', 30);
    if (s >= 0) {
      const mx = 1650 + ORIGIN,
        my = RC(RING + 2),
        q = hyp(P.x - mx, P.y - my) > viewR() ? [mx, my] : [mx + 30, my + rand(-40, 40)];
      spawnManif(s, q[0], q[1]);
    }
  }
  if (nH < 8 && S.crsAngry <= 0 && S.wanted < 3 && Math.random() < 0.004) {
    const s = freeSlot('crs', 8);
    if (s >= 0) spawnCrs(s, 2200 + ORIGIN, 1690 + ORIGIN);
  }
  if (S.wanted > 0) {
    const lvl = DISPATCH[S.wanted];
    S.copT -= dt;
    if (S.copT <= 0) {
      S.copT = S.search ? 300 : 150;
      // un renfort à la fois, dans l'ordre : police, BAC, CRS, RAID
      const k = UNITS.find(
        (k) => S.cars.filter((c) => c.cop && !c.wreck && !c.block && c.model === k).length < (lvl[k] || 0),
      );
      if (k) spawnCopCar(k);
    }
    // barrages en pleine poursuite seulement, avec les moyens du niveau
    if (lvl.block && !S.search && player.car) {
      S.blockT = (S.blockT ?? 300) - dt;
      if (S.blockT <= 0) {
        const model = S.wanted >= 6 ? 'vab' : S.wanted >= 5 ? 'raid' : S.wanted >= 4 ? 'crs' : 'police';
        S.blockT = roadblock(model) ? lvl.block * 60 : 120;
      }
    }
  }
}
function cleanup() {
  const P = pp();
  S.cars = S.cars.filter((c) => {
    if (c === player.car || c === S.job?.van) return true;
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
/** Ivresse : dégrisement progressif, gueule de bois, et gauche-droite qui s'inversent quand on est ivre mort. */
function updDrunk(dt) {
  const d = player.drunk,
    was = stageOf(d.alc),
    hung = d.hang > 0,
    hp = stepDrunk(d, dt);
  if (hp && player.hp > 10) player.hp = Math.max(10, player.hp - hp); // une gueule de bois ne tue pas
  if (!hung && d.hang > 0) toast('🤕 Gueule de bois : mal au crâne, tu perds de la vie. Un Alka-Seltzer ?');
  const now = stageOf(d.alc);
  if (now < was) toast(now ? `${STAGES[now][1]} : ça redescend doucement.` : '💧 Tu as dessoûlé.');
  d.inv = Math.max(0, d.inv - dt);
  if (now >= 3 && d.inv <= 0 && Math.random() < 0.004 * dt) d.inv = rand(40, 100);
  if (now >= 2 && Math.random() < 0.003 * dt) popText(pp().x, pp().y - 20, '*hic*', '#e9d3a0');
}
/** Loyers des biens achetés à l'agence, encaissés chaque minute de jeu. */
function updRent(dt) {
  if (!player.homes.length) return;
  S.rentT = (S.rentT || 0) + dt;
  if (S.rentT < RENT_EVERY) return;
  S.rentT = 0;
  const r = rentOf(player.homes);
  player.money += r;
  declare(r);
  toast(`🏠 Loyers encaissés : +${fmt(r)} € (à déclarer, évidemment)`);
}
/** Le bonneteur de Barbès tient sa table quand le joueur passe dans le coin (sauf s'il a été chassé). */
function updBonneteur(dt) {
  if (S.bonnClosed > 0) {
    S.bonnClosed -= dt;
    return;
  }
  const s = SHOPS.find((s) => s.kind === 'bonneteau');
  if (hyp(s.dx - player.x, s.dy - player.y) > 900 || S.peds.some((p) => p.bonneteur)) return;
  const q = curbSpot(s),
    p = makePed('civ', s.dx, s.dy);
  Object.assign(p, { bonneteur: true, hx: s.dx, hy: s.dy, ha: Math.atan2(q.y - s.dy, q.x - s.dx) });
  Object.assign(p, { hat: 'beret', shirt: '#3b3b3b', stripes: false, baguette: false, acc: null });
  S.peds.push(p);
}
/**
 * Recherche à la GTA : tant qu'un flic te voit, il connaît ta position. Hors de vue, les étoiles
 * clignotent et les agents fouillent autour du dernier endroit où tu as été vu ; reste caché assez
 * longtemps et tu perds une étoile à la fois.
 */
function updWanted(dt) {
  if (S.wanted <= 0) {
    S.search = false;
    if (S.patrolT > 0) S.patrolT -= dt;
    return;
  }
  S.patrolT = 0;
  // tenir longtemps à 5 étoiles sans se faire semer : l'armée prend le relais
  if (S.wanted === 5 && !S.search) {
    S.hot5 = (S.hot5 || 0) + dt;
    if (S.hot5 > ARMY_AFTER) goArmy("Trois minutes de chaos à 5 étoiles : Paris appelle l'armée !");
  } else if (S.wanted < 5) S.hot5 = 0;
  const P = pp();
  S.seeT = (S.seeT || 0) - dt;
  if (S.seeT <= 0) {
    S.seeT = 6; // la ligne de vue coûte cher : 10 fois par seconde suffit
    // voiture de luxe volée : le traceur la suit, impossible de se faire oublier sans changer de voiture
    S.seen = copSees(P) || !!(player.car && player.car.flagged);
  }
  if (S.seen) {
    if (S.search) toast('👀 Repéré !');
    S.calm = 0;
    S.search = false;
    S.lkx = P.x;
    S.lky = P.y;
    return;
  }
  S.calm += dt;
  if (!S.search && S.calm > SEARCH_AFTER) {
    S.search = true;
    toast('🔎 Hors de vue : les flics fouillent le secteur. Reste caché.');
  }
  if (S.calm > SEARCH_AFTER + searchTime(S.wanted)) {
    S.wanted--;
    S.heat = HEAT_STARS[S.wanted];
    S.calm = SEARCH_AFTER;
    if (S.wanted === 0) {
      S.search = false;
      S.patrolT = 60 * 45; // les voitures restent patrouiller le quartier un moment
      toast(
        "😎 Les flics ont lâché l'affaire. Quelques patrouilles ratissent encore le coin, fais profil bas.",
      );
      obj('seme');
    } else toast('Gyrophares : ' + S.wanted);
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
      const lim = r.lim + (S.event?.radar || 0);
      if (kmh > lim + 0.5) {
        flashed(kmh, lim);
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
function updZone() {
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
  if (S.zoneT > 0) S.zoneT--;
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
function updCamera(dt) {
  const P = pp();
  let tx = P.x,
    ty = P.y;
  if (player.car) {
    const c = player.car;
    tx += c.vx * 14;
    ty += c.vy * 14;
  }
  if (!S.running) {
    const t = S.time * 0.004;
    tx = 1900 + ORIGIN + Math.cos(t) * 260;
    ty = 1700 + ORIGIN + Math.sin(t * 0.8) * 200;
  }
  const k = 1 - Math.pow(0.9, dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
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
  mouse.down = false;
  sfxBeep(300, 0.6, 'sawtooth', 0.15, 80);
}
function busted() {
  if (S.over) return;
  if (player.car) exitCar();
  S.over = { type: 'busted', t: 220 };
  mouse.down = false;
  sfxAlert();
}
function respawn() {
  const t = S.over.type;
  S.over = null;
  if (t === 'dead') {
    const s = SHOPS.filter((s) => s.kind === 'hopital').reduce((a, b) =>
      hyp(a.dx - player.x, a.dy - player.y) < hyp(b.dx - player.x, b.dy - player.y) ? a : b,
    );
    player.x = s.dx;
    player.y = s.dy;
    player.money = Math.max(0, player.money - 100);
    toast(`🏥 Remis sur pied : ${s.name}. Facture : 100 €.`);
  } else {
    player.x = POLICE_DOOR.x;
    player.y = POLICE_DOOR.y;
    player.money = Math.max(0, player.money - 100);
    toast('🚔 Sorti de garde à vue. Munitions confisquées, amende : 100 €.');
  }
  // on garde ses armes et, à l'hôpital, ses munitions ; la police, elle, les confisque
  if (t !== 'dead') for (const w in player.ammo) player.ammo[w] = 0;
  S.call = null;
  player.hp = 100;
  player.armor = 0;
  player.arrest = 0;
  // l'hôpital ou la cellule de dégrisement : on ressort sobre (la gueule de bois, elle, reste)
  Object.assign(player.drunk, { alc: 0, peak: 0, fast: 0, inv: 0 });
  player.kx = player.ky = 0;
  S.wanted = 0;
  S.heat = 0;
  S.calm = 0;
  S.search = false;
  S.crsAngry = 0;
  for (const c of S.cars) if (c.cop) c.remove = true;
  for (const p of S.peds)
    if (p.type === 'cop' || p.type === 'raid' || p.type === 'mil' || (p.type === 'crs' && p.van))
      p.remove = true;
  cam.x = player.x;
  cam.y = player.y;
}
function update(dt) {
  S.time += dt;
  S.clock += dt * HOURS_PER_FRAME;
  while (S.clock >= 24) {
    S.clock -= 24;
    S.day++;
  }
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
  updBoules(dt);
  updBonneteur(dt);
  updRent(dt);
  updDrunk(dt);
  if (S.louvreT > 0) S.louvreT -= dt;
  updDebris(dt);
  updGas(dt);
  updParts(dt);
  updPickups(dt);
  updPigeons(dt);
  updBoats(dt);
  if (S.running) {
    updWanted(dt);
    updCall(dt);
    updRadars(dt);
    updZone();
    updPedestrianZone(dt);
    updJob(dt);
    updTaxes(dt);
    updEvents(dt);
    updCliches(dt);
    updGps(dt);
    updSave();
  }
  population(dt);
  cleanup();
  updCamera(dt);
  updView(dt);
  updAudio(dt);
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

export { busted, respawnWorld, update, wasted };
