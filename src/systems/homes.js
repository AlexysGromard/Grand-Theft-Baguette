// Chez soi (#151) : entrer dans son appartement, descendre au parking, en sortir en voiture sans ralentir, y
// rentrer par la porte du garage, le voiturier du téléphone, le lit et le coffre-fort. Les plans sont dans
// world/homes.js, les immeubles dans world/homeSites.js.
//
// Une voiture achetée est toujours dans un de ces états :
// - au garage d'un appartement (pl.garage[kind]) : elle n'existe dans la ville que pendant que son
//   propriétaire est dans ce parking (c.home = kind) ;
// - dehors : une voiture de la ville à son nom (c.owner), hors d'un parking ;
// - au dépôt : ni l'un ni l'autre (déconnexion, épave...). Le voiturier va l'y chercher.
// Ainsi rien de ce qu'on a payé ne disparaît : au pire, la voiture attend au dépôt.
import { emit } from '../core/events.js';
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { clamp, fmt, hyp } from '../core/utils.js';
import { exitCar } from '../entities/player.js';
import { MODELS, makeCar, tune } from '../entities/vehicles.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import { insideSolid } from '../world/city.js';
import { HOME_KINDS, PLANS, SLOTS, locate, toWorld } from '../world/homes.js';
import { GARAGE_REACH, HOME_SITES } from '../world/homeSites.js';
import { offMap } from '../world/interiors.js';
import { inCathedral } from '../world/notredame.js';
import { HALF_ROAD, KMH, NB, PARK, RC, SEG } from '../world/layout.js';
import { EXIT } from './cathedral.js';
import { cure } from './drunk.js';
import { HOMES } from './poi.js';
import { callOffPursuit } from './wanted.js';

const REACH = 30, // portes et ascenseurs, à pied
  MAX_WANTED_IN = 2, // au-delà, on ne rentre pas : les flics verraient où l'on habite
  DRIVE_IN_SPEED = 45 / KMH, // il faut ralentir devant la porte du garage
  GATE_COOLDOWN = 150, // après une sortie, la porte ne vous ravale pas aussitôt
  LEAVE_SPEED = 0.2, // au parking, dès que la voiture bouge (~4 km/h), elle ressort dans la rue
  VALET_TIP = 20,
  VALET_DELAY = 5 * 60,
  VALET_NEAR = 400; // plus près, on va la chercher soi-même
const AREA = { studio: 'Marais', batignolles: 'Batignolles', foch: 'avenue Foch' };

const livable = (pl) => pl.homes.filter((k) => Object.hasOwn(PLANS, k));
const owns = (pl, kind) => pl.homes.includes(kind) && Object.hasOwn(PLANS, kind);

/** Case du joueur dans la rangée des appartements : la plus petite libre, gardée tant qu'il est là. */
function slotOf(pl) {
  if (Number.isInteger(pl.slot)) return pl.slot;
  const used = new Set(S.players.filter((o) => o !== pl).map((o) => o.slot));
  for (let s = 0; s < SLOTS; s++) if (!used.has(s)) return (pl.slot = s);
  return (pl.slot = 0);
}
/** Vrai si `pl` est chez lui (et pas en visite). */
const atHome = (pl, L) => !!L && L.slot === pl.slot && owns(pl, L.kind);

/* ---------- voitures ---------- */
const garageOf = (pl, kind) => pl.garage[kind] || (pl.garage[kind] = []);
const inGarage = (pl, k) => HOME_KINDS.find((h) => pl.garage[h]?.includes(k)) || null;
const live = (pl, k) => S.cars.find((c) => c.owner === pl && c.model === k && !c.remove && !c.wreck);
/** Modèles achetés qui roulent en ce moment dans la ville (hors parking). */
const carsOut = (pl) =>
  pl.cars.filter((k) =>
    S.cars.some((c) => c.owner === pl && c.model === k && !c.remove && !c.wreck && !c.home),
  );
/** Premier appartement qui a une place libre (dans l'ordre d'achat), ou null. */
const garageWithRoom = (pl) => livable(pl).find((k) => garageOf(pl, k).length < PLANS[k].places) || null;
/** Une voiture achetée va au garage s'il reste une place : renvoie l'appartement choisi, ou null. */
function storeNew(pl, model) {
  const k = garageWithRoom(pl);
  if (!k) return null;
  garageOf(pl, k).push(model);
  return k;
}
/** La voiture quitte le garage où elle était notée (voiturier, boulot) : elle va rouler dans la ville. */
function takeOut(pl, model) {
  for (const h of Object.keys(pl.garage)) pl.garage[h] = pl.garage[h].filter((k) => k !== model);
}
/**
 * Nouvel appartement : les voitures du dépôt et celles garées dans la rue (devant la concession, par exemple)
 * y emménagent avec leur état, tant qu'il y a de la place. Celle qu'on conduit reste avec nous.
 */
function moveIn(pl, kind) {
  const list = garageOf(pl, kind),
    moved = [];
  for (const k of pl.cars) {
    if (list.length >= PLANS[kind].places) break;
    if (inGarage(pl, k)) continue;
    const c = live(pl, k);
    if (c && (c.player || c === pl.car)) continue;
    if (c) {
      remember(pl, c);
      c.remove = true;
    }
    list.push(k);
    moved.push(k);
  }
  return moved;
}
const SELL_FEE = 0.05, // commission de l'agence à la revente (les frais de notaire de l'achat sont perdus)
  SELL_CONFIRM = 5 * 60; // deuxième appui pour confirmer, dans les 5 s
/** Prix que l'agence paie pour le bien `kind`. */
const sellPrice = (kind) => Math.round(HOMES[kind].p * (1 - SELL_FEE));
/**
 * Revente d'un bien à l'agence. Rien de ce qu'il contenait ne se perd : les voitures du parking vont dans un
 * autre garage s'il reste de la place, sinon au dépôt (le voiturier les amène) ; le dernier logement vendu,
 * le coffre-fort est vidé dans la poche. Premier appui : demande de confirmation. Renvoie le texte du vendeur
 * ('!' devant : refus ou attente de confirmation).
 */
function sellHome(pl, kind) {
  if (!pl.homes.includes(kind)) return "!Ce bien n'est pas à toi.";
  const arm = pl.sellArm;
  if (!arm || arm.kind !== kind || arm.t < S.time) {
    pl.sellArm = { kind, t: S.time + SELL_CONFIRM };
    return `!Sûr ? Century 22 te le reprend ${fmt(sellPrice(kind))} €. Appuie encore pour signer.`;
  }
  pl.sellArm = null;
  if (pl.parkedIn === kind) emptyGarage(pl);
  pl.homes = pl.homes.filter((k) => k !== kind);
  const cars = pl.garage[kind] || [];
  delete pl.garage[kind];
  let moved = 0;
  for (const m of cars) if (storeNew(pl, m)) moved++;
  pl.rings = (pl.rings || []).filter((r) => r.kind !== kind);
  const v = sellPrice(kind);
  pl.money = cents(pl.money + v);
  const parts = [`Vendu ${fmt(v)} €, chèque encaissé.`];
  if (cars.length) {
    const dep = cars.length - moved;
    parts.push(
      [
        moved &&
          `${moved} voiture${moved > 1 ? 's' : ''} déménagée${moved > 1 ? 's' : ''} dans ton autre garage`,
        dep && `${dep} au dépôt (appli Voiturier)`,
      ]
        .filter(Boolean)
        .join(', ') + '.',
    );
  }
  if (!livable(pl).length && pl.safe > 0) {
    parts.push(`Le coffre-fort part avec : ${fmt(pl.safe)} € te reviennent.`);
    pl.money = cents(pl.money + pl.safe);
    pl.safe = 0;
  }
  return parts.join(' ');
}
/** La voiture n'appartient plus au joueur (revendue, livrée à un receleur) : on l'oublie partout. */
function forgetCar(pl, model) {
  pl.cars = pl.cars.filter((k) => k !== model);
  takeOut(pl, model);
  delete pl.carSt[model];
}
/** Nouvelle voiture de la ville au nom de `pl`, dans l'état où il l'a laissée. */
function ownedCar(pl, model, x, y, a) {
  const st = pl.carSt[model],
    c = makeCar(model, x, y, a, st?.color);
  if (st) {
    c.hp = st.hp;
    if (st.tuned) tune(c);
  }
  c.owner = pl;
  c.parked = true;
  return c;
}
function remember(pl, c) {
  pl.carSt[c.model] = { hp: Math.max(1, Math.round(c.hp)), color: c.color, tuned: !!c.tuned };
}
/** Avant d'enregistrer : l'état des voitures qui roulent (peinture, tuning payés dehors) est noté aussi. */
function rememberCars(pl) {
  for (const c of S.cars) if (c.owner === pl && !c.remove && !c.wreck && MODELS[c.model]) remember(pl, c);
}

/** Le joueur entre dans son parking : ses voitures rangées l'attendent sur leurs places. */
function fillGarage(pl, kind) {
  const list = garageOf(pl, kind),
    g = PLANS[kind].garage,
    slot = slotOf(pl);
  list.forEach((model, i) => {
    if (!MODELS[model] || S.cars.some((c) => c.owner === pl && c.model === model && !c.remove)) return;
    const p = g.places[Math.min(i, g.places.length - 1)],
      w = toWorld(kind, slot, 'garage', p.u, p.v),
      c = ownedCar(pl, model, w.x, w.y, p.a);
    c.home = kind;
    S.cars.push(c);
  });
  pl.parkedIn = kind;
}
/** Il en ressort : les voitures restées au parking retournent dans sa liste, avec leur état. */
function emptyGarage(pl) {
  const kind = pl.parkedIn;
  pl.parkedIn = null;
  for (const c of S.cars) {
    if (c.owner !== pl || c.home !== kind || c.player || c.remove) continue;
    c.remove = true;
    // une épave n'est plus au garage : l'assurance la remplace, le voiturier l'amènera neuve
    if (c.wreck) {
      pl.garage[kind] = garageOf(pl, kind).filter((k) => k !== c.model);
      delete pl.carSt[c.model];
    } else remember(pl, c);
  }
}

/* ---------- portes (à pied, touche E) ---------- */
const near = (P, w) => hyp(P.x - w.x, P.y - w.y) < REACH;
/**
 * Porte devant laquelle se tient `pl` (à pied) : { type, kind, L } ou null. Dans la rue : 'enter' (porte
 * cochère) ou 'garage' (porte du garage, réservée au propriétaire). Dedans : 'leave', 'down' (ascenseur
 * vers le parking), 'up' (vers l'appartement), 'gate' (porte piétonne du parking).
 */
function homeDoorOf(pl) {
  if (pl.car || pl.over) return null;
  const P = posOf(pl),
    L = locate(P.x, P.y);
  if (L) {
    // la porte palière et l'ascenseur sont côte à côte : le plus proche des deux
    const p = PLANS[L.kind],
      g = p.garage,
      doors =
        L.part === 'flat'
          ? [
              ['leave', p.door],
              ['down', p.lift],
            ]
          : [
              ['up', g.lift],
              ['gate', g.gateFoot],
            ];
    let best = null,
      bd = REACH;
    for (const [type, w] of doors) {
      const d = hyp(P.x - L.ox - w.u, P.y - L.oy - w.v);
      if (d < bd) {
        bd = d;
        best = { type, kind: L.kind, L };
      }
    }
    return best;
  }
  for (const k of HOME_KINDS) {
    const h = HOME_SITES[k];
    if (near(P, h.door)) return { type: 'enter', kind: k };
    if (owns(pl, k) && near(P, h.garage)) return { type: 'garage', kind: k };
  }
  return null;
}
/** En voiture : 'out' sur la rampe du parking, 'in' arrêté devant la porte de son garage, sinon null. */
function carGateOf(pl) {
  const c = pl.car;
  if (!c || pl.over) return null;
  const L = locate(c.x, c.y);
  // au parking, comme dans GTA : pas besoin de rouler jusqu'à la rampe, il suffit d'avancer (ou de reculer)
  if (L)
    return L.part === 'garage' && hyp(c.vx, c.vy) > LEAVE_SPEED ? { type: 'out', kind: L.kind, L } : null;
  if ((pl.gateT || 0) > S.time) return null;
  for (const k of livable(pl)) {
    const h = HOME_SITES[k];
    if (hyp(c.x - h.gate.x, c.y - h.gate.y) < GARAGE_REACH && Math.abs(c.fwd) < DRIVE_IN_SPEED)
      return { type: 'in', kind: k };
  }
  return null;
}

/** Texte de la touche E devant une porte (à pied). */
function homeHint(pl) {
  const w = homeDoorOf(pl);
  if (!w) return '';
  const label = PLANS[w.kind].label;
  return {
    enter: owns(pl, w.kind) ? `E - Rentrer chez toi (${label})` : `E - Sonner à l'interphone (${label})`,
    garage: 'E - Entrer dans le garage',
    leave: 'E - Sortir dans la rue',
    down: 'E - Ascenseur : parking -1',
    up: "E - Ascenseur : remonter à l'appartement",
    gate: 'E - Sortir par la porte du garage',
  }[w.type];
}

/** En voiture, près de la porte de son garage : comment y entrer. */
function garageHint(pl) {
  const c = pl.car;
  if (!c || pl.over || locate(c.x, c.y)) return '';
  for (const k of livable(pl)) {
    const h = HOME_SITES[k];
    if (hyp(c.x - h.gate.x, c.y - h.gate.y) < 200)
      return Math.abs(c.fwd) < DRIVE_IN_SPEED
        ? `🅿️ Garage (${AREA[k]}) : avance jusqu'à la porte`
        : `🅿️ Garage (${AREA[k]}) : ralentis pour entrer`;
  }
  return '';
}
const place = (pl, to) => Object.assign(pl, { x: to.x, y: to.y, a: to.a, low: false, kx: 0, ky: 0 });
function flatSpot(kind, slot, u, v, a) {
  return { ...toWorld(kind, slot, 'flat', u, v), a };
}
function garageSpot(kind, slot, s) {
  return { ...toWorld(kind, slot, 'garage', s.u, s.v), a: s.a };
}
function tooHot(pl) {
  if ((pl.wanted || 0) <= MAX_WANTED_IN) return false;
  toast('🚔 Pas avec les flics aux trousses : ils verraient où tu habites.', pl);
  return true;
}

/** Passe la porte (ou la rampe) devant laquelle se tient `pl` : renvoie sa nouvelle position, ou null. */
function crossHome(pl) {
  if (pl.car) return driveThrough(pl);
  const w = homeDoorOf(pl);
  if (!w) return null;
  const p = PLANS[w.kind];
  let to;
  if (w.type === 'enter') {
    if (!owns(pl, w.kind)) return ring(pl, w.kind);
    if (tooHot(pl)) return null;
    to = flatSpot(w.kind, slotOf(pl), p.arrival.u, p.arrival.v, p.arrival.a);
    toast(`🏠 ${p.label}. Lit, frigo, armoire, télé, ordi : tout marche à la touche E.`, pl);
  } else if (w.type === 'garage') {
    if (tooHot(pl)) return null;
    to = garageSpot(w.kind, slotOf(pl), p.garage.footIn);
  } else if (w.type === 'leave' || w.type === 'gate') {
    const h = HOME_SITES[w.kind];
    to = w.type === 'leave' ? h.door : h.garage;
  } else if (w.type === 'down') {
    if (!atHome(pl, w.L)) {
      toast("🔒 L'ascenseur du parking demande le badge du propriétaire.", pl);
      return null;
    }
    to = garageSpot(w.kind, w.L.slot, p.garage.liftIn);
  } else to = flatSpot(w.kind, w.L.slot, p.lift.u, p.lift.v - 22, -Math.PI / 2);
  place(pl, to);
  sfxFor(pl, 'thud', 0.5);
  return { x: to.x, y: to.y, a: to.a };
}

/**
 * Entrée en voiture au parking, comme dans GTA : la voiture est réparée et garée sur sa place, le joueur en
 * descend à côté de la rampe. Renvoie sa position, à pied (foot : le navigateur doit quitter la voiture).
 */
function parkInGarage(pl, c, kind) {
  const g = PLANS[kind].garage,
    slot = slotOf(pl),
    // la place de son rang dans la liste, comme celles que fillGarage remplit
    i = Math.max(0, garageOf(pl, kind).indexOf(c.model)),
    at = garageSpot(kind, slot, g.places[Math.min(i, g.places.length - 1)]);
  exitCar(pl);
  Object.assign(c, { x: at.x, y: at.y, a: at.a, vx: 0, vy: 0, fwd: 0, lat: 0, low: false, sig: 0 });
  Object.assign(c, { hp: 100, burning: 0, parked: true, home: kind });
  c.accepted = null;
  remember(pl, c);
  const to = garageSpot(kind, slot, g.footIn);
  Object.assign(pl, { x: to.x, y: to.y, a: to.a, low: false });
  sfxFor(pl, 'thud', 0.4);
  toast('🅿️ Garée et réparée. Remonte dedans (F) et avance : tu ressors dans la rue.', pl);
  return { x: to.x, y: to.y, a: to.a, foot: true };
}

/** En voiture : sortie par la rampe, ou entrée par la porte du garage. */
function driveThrough(pl) {
  const w = carGateOf(pl),
    c = pl.car;
  if (!w) return null;
  const speed = Math.abs(c.fwd);
  let to;
  if (w.type === 'out') {
    // la voiture débouche dans la rue sur la voie de droite, à la même vitesse
    to = HOME_SITES[w.kind].exit;
    pl.garage[w.kind] = garageOf(pl, w.kind).filter((k) => !(c.owner === pl && k === c.model));
    c.home = null;
    pl.gateT = S.time + GATE_COOLDOWN;
  } else {
    if (c.owner !== pl || !pl.cars.includes(c.model)) {
      toast('🅿️ Garage réservé à tes voitures. Celle-là, rends-la à son propriétaire.', pl);
      pl.gateT = S.time + GATE_COOLDOWN;
      return null;
    }
    if (pl.wanted > 0) {
      toast('🚔 Pas devant les flics : ils verraient où tu ranges ta voiture.', pl);
      pl.gateT = S.time + GATE_COOLDOWN;
      return null;
    }
    const list = garageOf(pl, w.kind);
    if (!list.includes(c.model)) {
      if (list.length >= PLANS[w.kind].places) {
        toast(
          `🅿️ Garage plein (${list.length} place${list.length > 1 ? 's' : ''}). Sors d'abord une voiture.`,
          pl,
        );
        pl.gateT = S.time + GATE_COOLDOWN;
        return null;
      }
      // une seule fois au garage : on la retire d'un autre parking où elle serait notée
      takeOut(pl, c.model);
      garageOf(pl, w.kind).push(c.model);
    }
    if (pl.parkedIn !== w.kind) {
      if (pl.parkedIn) emptyGarage(pl);
      fillGarage(pl, w.kind);
    }
    return parkInGarage(pl, c, w.kind);
  }
  const v = Math.max(speed, 1.5); // elle débouche en roulant
  Object.assign(c, {
    x: to.x,
    y: to.y,
    a: to.a,
    vx: Math.cos(to.a) * v,
    vy: Math.sin(to.a) * v,
    fwd: v,
    lat: 0,
  });
  c.accepted = null; // en ligne : le serveur reprend la position d'ici
  Object.assign(pl, { x: to.x, y: to.y, low: false });
  c.low = false;
  sfxFor(pl, 'thud', 0.4);
  return { x: to.x, y: to.y, a: to.a, car: { id: c.id, x: c.x, y: c.y, a: c.a, vx: c.vx, vy: c.vy } };
}

/* ---------- interphone (visites en ligne) ---------- */
const RING_FOR = 30 * 60; // la sonnerie attend une réponse 30 s
/** Un visiteur sonne : les propriétaires présents de ce bien l'entendent, le premier qui ouvre le fait monter. */
function ring(pl, kind) {
  const hosts = S.players.filter((o) => o !== pl && owns(o, kind) && !o.over);
  if (!hosts.length) {
    toast(`🔔 Personne ne répond. ${PLANS[kind].label} : il faut l'acheter à l'agence.`, pl);
    return null;
  }
  for (const o of hosts) {
    o.rings = (o.rings || []).filter((r) => r.from !== pl && r.t > S.time);
    o.rings.push({ from: pl, kind, t: S.time + RING_FOR });
    toast(
      `🔔 ${pl.name || "Quelqu'un"} sonne à l'interphone (${AREA[kind]}). Téléphone : appli Interphone.`,
      o,
    );
    sfxFor(o, 'beep', 880, 0.12, 'sine', 0.1);
  }
  toast("🔔 Ça sonne... si quelqu'un est là, il peut t'ouvrir depuis son téléphone.", pl);
  return null;
}
/** Le propriétaire ouvre au visiteur `name` : celui-ci monte chez lui, s'il est toujours devant la porte. */
function openDoor(pl, name) {
  const r = (pl.rings || []).find((x) => x.from.name === name && x.t > S.time);
  if (!r) return { ok: false, msg: 'Plus personne à la porte.' };
  const L = locate(pl.x, pl.y);
  if (pl.car || !atHome(pl, L) || L.kind !== r.kind || L.part !== 'flat')
    return { ok: false, msg: `Rentre d'abord chez toi (${AREA[r.kind]}) pour lui ouvrir.` };
  const v = r.from,
    h = HOME_SITES[r.kind];
  if (!S.players.includes(v) || v.over || v.car || hyp(v.x - h.door.x, v.y - h.door.y) > 120)
    return { ok: false, msg: `${name} est reparti.` };
  // comme pour le propriétaire : les flics verraient où il se cache
  if ((v.wanted || 0) > MAX_WANTED_IN)
    return { ok: false, msg: `${name} a la police aux trousses : impossible de lui ouvrir.` };
  const p = PLANS[r.kind],
    to = flatSpot(r.kind, slotOf(pl), p.arrival.u, p.arrival.v, p.arrival.a);
  pl.rings = pl.rings.filter((x) => x !== r);
  place(v, to); // son navigateur apprend la nouvelle position quand le serveur refuse la suivante
  toast(`🏠 ${pl.name || 'Ton hôte'} t'ouvre. Fais comme chez toi (mais pas trop).`, v);
  sfxFor(v, 'thud', 0.5);
  return { ok: true, msg: `Porte ouverte à ${name}.` };
}
/** Sonneries en attente pour `pl` (noms), pour le téléphone. */
const ringsOf = (pl) =>
  (pl.rings || []).filter((r) => r.t > S.time && S.players.includes(r.from)).map((r) => r.from.name);

/* ---------- voiturier ---------- */
/** Place libre au bord de la rue la plus proche de (x, y), pour y garer une voiture : { x, y, a } ou null. */
function curbNear(x, y, model) {
  const m = MODELS[model],
    i = clamp(Math.round((x - HALF_ROAD) / SEG), 0, NB),
    j = clamp(Math.round((y - HALF_ROAD) / SEG), 0, NB),
    sx = x < RC(i) ? -1 : 1,
    sy = y < RC(j) ? -1 : 1;
  // voie de stationnement côté joueur, dans le sens de la circulation (voir CURB dans world/places.js)
  const roads = [
    { x: RC(i) + sx * PARK, y, a: sx < 0 ? Math.PI / 2 : -Math.PI / 2, tx: 0, ty: 1 },
    { x, y: RC(j) + sy * PARK, a: sy < 0 ? Math.PI : 0, tx: 1, ty: 0 },
  ].sort((a, b) => hyp(a.x - x, a.y - y) - hyp(b.x - x, b.y - y));
  for (const r of roads)
    for (const d of [0, 50, -50, 100, -100, 150, -150, 220, -220]) {
      const q = { x: r.x + r.tx * d, y: r.y + r.ty * d, a: r.a };
      if (hyp(q.x - x, q.y - y) > 450) continue;
      const fx = Math.cos(q.a) * (m.l / 2),
        fy = Math.sin(q.a) * (m.l / 2);
      if ([0, 1, -1].some((k) => insideSolid(q.x + fx * k, q.y + fy * k))) continue;
      if (S.cars.some((c) => !c.remove && hyp(c.x - q.x, c.y - q.y) < (c.m.l + m.l) / 2)) continue;
      return q;
    }
  return null;
}
/** Pourquoi le voiturier ne peut pas amener `model` maintenant (texte), ou '' s'il peut. */
function valetRefusal(pl, model) {
  const P = posOf(pl);
  if (!pl.cars.includes(model)) return "Ce n'est pas ta voiture.";
  if (pl.over) return 'Pas maintenant.';
  if (pl.wanted > 0) return "🚔 Le voiturier ne se déplace pas pour un fugitif. Sème la police d'abord.";
  if (offMap(P.x, P.y)) return "Sors d'abord dans la rue : il ne monte pas les escaliers.";
  if (pl.car && pl.car.owner === pl && pl.car.model === model) return "T'es assis dedans, champion.";
  const c = live(pl, model);
  if (c && !c.home) {
    if (c.player && c.player !== pl) return "Quelqu'un roule avec en ce moment.";
    if (hyp(c.x - P.x, c.y - P.y) < VALET_NEAR) return 'Elle est juste à côté : regarde ta carte.';
  }
  if (pl.valet) return 'Le voiturier est déjà en route.';
  return '';
}
function callValet(pl, model) {
  const why = valetRefusal(pl, model);
  if (why) return { ok: false, msg: why };
  if (pl.money < VALET_TIP) return { ok: false, msg: `Il faut ${VALET_TIP} € de pourboire.` };
  pl.money -= VALET_TIP;
  pl.valet = { model, t: VALET_DELAY };
  const where = inGarage(pl, model),
    from = where ? `au garage (${AREA[where]})` : live(pl, model) ? "là où tu l'as laissée" : 'au dépôt';
  return {
    ok: true,
    msg: `🚗 Le voiturier va chercher ta ${MODELS[model].name} ${from}. Quelques secondes...`,
  };
}
function deliver(pl) {
  const v = pl.valet;
  pl.valet = null;
  const why = valetRefusal(pl, v.model),
    q = !why && curbNear(pl.x, pl.y, v.model);
  if (!q) {
    pl.money += VALET_TIP; // il repart sans rien : pourboire rendu
    toast(
      `🚗 Le voiturier n'a pas pu te la livrer${why ? ` (${why.replace(/^\S+ /, '')})` : " : pas de place au bord d'une rue ici"}. Pourboire rendu.`,
      pl,
    );
    return;
  }
  // sortie du garage (ou du dépôt) : une seule voiture de ce modèle dans la ville
  takeOut(pl, v.model);
  for (const c of S.cars)
    if (c.owner === pl && c.model === v.model && c !== pl.car && !c.remove) {
      if (!c.wreck) remember(pl, c); // ramenée telle quelle, rayures comprises
      c.remove = true;
    }
  S.cars.push(ownedCar(pl, v.model, q.x, q.y, q.a));
  toast(
    `🚗 Ta ${MODELS[v.model].name} t'attend au bord du trottoir. Le voiturier empoche ses ${VALET_TIP} €.`,
    pl,
  );
  sfxFor(pl, 'beep', 520, 0.08, 'square', 0.06);
}

/* ---------- lit et coffre-fort ---------- */
/** Dormir chez soi : santé pleine, les étoiles retombent, partie enregistrée. En solo, réveil à 7 h. */
function sleep(pl) {
  pl.hp = 100;
  pl.wanted = 0;
  pl.heat = 0;
  pl.calm = 0;
  pl.search = false;
  pl.crsAngry = 0;
  callOffPursuit(pl);
  cure(pl.drunk);
  // en ligne, l'heure est la même pour tous : on ne la saute pas
  if (!pl.remote) {
    if (S.clock >= 7) S.day++;
    S.clock = 7;
  }
  emit('slept', pl);
  return pl.remote
    ? 'Petite sieste réparatrice. Santé au max, la police a perdu ta trace. Partie enregistrée.'
    : 'Réveil à 7 h, frais comme un gardon. La police a perdu ta trace. Partie enregistrée.';
}
const SAFE_MAX = 1e9,
  cents = (v) => Math.round(v * 100) / 100;
function deposit(pl, v) {
  v = Math.min(v, pl.money, SAFE_MAX - pl.safe);
  if (v <= 0) return '!Rien à déposer.';
  pl.money = cents(pl.money - v);
  pl.safe = cents(pl.safe + v);
  return `${fmt(v)} € au coffre. Dedans : ${fmt(pl.safe)} €. Personne ne te les prendra.`;
}
function withdraw(pl) {
  if (pl.safe <= 0) return '!Le coffre est vide.';
  const v = pl.safe;
  pl.safe = 0;
  pl.money = cents(pl.money + v);
  return `Tu reprends ${fmt(v)} €.`;
}

/** À chaque image : parkings à remplir ou à vider, voiturier qui arrive, sonneries qui s'éteignent. */
function updHomes(dt) {
  for (const pl of S.players) {
    if (pl.valet) {
      pl.valet.t -= dt;
      if (pl.valet.t <= 0) deliver(pl);
    }
    if (pl.rings?.length) pl.rings = pl.rings.filter((r) => r.t > S.time);
    if (!livable(pl).length && !pl.parkedIn) continue;
    const P = posOf(pl),
      L = locate(P.x, P.y),
      here = L && L.part === 'garage' && atHome(pl, L) ? L.kind : null;
    if (pl.parkedIn && pl.parkedIn !== here) emptyGarage(pl);
    if (here && pl.parkedIn !== here) fillGarage(pl, here);
  }
}

/**
 * Le joueur quitte la partie (avant l'enregistrement de sa progression) : ses voitures du parking retournent
 * dans sa liste avec leur état, et le pourboire d'un voiturier qui n'est pas encore arrivé lui est rendu.
 */
function leaveHomes(pl) {
  if (pl.parkedIn) emptyGarage(pl);
  if (pl.valet) {
    pl.money += VALET_TIP;
    pl.valet = null;
  }
}

/** Lieu sûr où réapparaître (sauvegarde) si `pl` est dans un appartement : la porte cochère. */
function homeExit(x, y) {
  const L = locate(x, y);
  return L ? HOME_SITES[L.kind].door : null;
}
/** Où placer le joueur sur les cartes et le GPS : chez lui ou dans Notre-Dame, à la porte sur la rue. */
function streetPos(P) {
  if (!offMap(P.x, P.y)) return P;
  return homeExit(P.x, P.y) || (inCathedral(P.x, P.y) ? EXIT : P);
}

addActions({
  home: { run: (pl) => crossHome(pl) },
  valet: { ok: (a) => typeof a === 'string' && Object.hasOwn(MODELS, a), run: callValet },
  door: { ok: (a) => typeof a === 'string' && a.length <= 40, run: openDoor },
});

export {
  AREA,
  VALET_TIP,
  callValet,
  carGateOf,
  carsOut,
  crossHome,
  deposit,
  forgetCar,
  garageHint,
  garageWithRoom,
  homeDoorOf,
  homeExit,
  homeHint,
  inGarage,
  leaveHomes,
  livable,
  moveIn,
  owns,
  rememberCars,
  ringsOf,
  sellHome,
  sellPrice,
  sleep,
  slotOf,
  storeNew,
  streetPos,
  takeOut,
  updHomes,
  valetRefusal,
  withdraw,
};
