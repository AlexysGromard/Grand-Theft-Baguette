// En ligne : la ville vient du serveur. On reconstruit ses voitures, passants et objets dans S.cars, S.peds et
// S.pickups pour que le rendu reste le même qu'en solo, et on lisse leurs mouvements entre deux instantanés.
import { emit } from '../core/events.js';
import { S, player } from '../core/state.js';
import { hyp, shade } from '../core/utils.js';
import { makePed } from '../entities/peds.js';
import { feetOf } from '../entities/jump.js';
import { carFx, makeCar } from '../entities/vehicles.js';
import { toast } from '../game/objectives.js';
import { hitsBody, hitsCar, hitsProp, stepNade } from '../systems/ballistics.js';
import { FLASH_COL, backblast, debris, fireball, flyShot, lightFlash, popText } from '../systems/effects.js';
import { addRocket, groundBurst } from '../systems/fireworks.js';
import { COMPANIES } from '../systems/market.js';
import { PROPS, breakProp, repairProp } from '../world/props.js';
import { readShared } from './shared.js';
import { tune } from '../entities/vehicles.js';
import { readFx } from './fx.js';
import { countOf } from '../systems/inventory.js';
import { CENTS, COUNTS, FADES, LEVELS, readPersonal } from './personal.js';
import { BOATS } from '../systems/boats.js';
import { clockOffset, lerpAngle } from './interp.js';
import { SNAP_HZ, readCarLook, readPedLook, readPickup, readProp, readRow } from './snapshot.js';

const DELAY = 130; // retard d'affichage : deux instantanés d'avance pour interpoler malgré la gigue
const GAP = 1000 / SNAP_HZ;
const KEEP = 4;

const cars = new Map(),
  peds = new Map(),
  props = new Map(), // objets de mission
  picks = new Map();
let offset = Infinity; // horloge locale - horloge du serveur (voir clockOffset)
let offsetAt = 0;
let active = false;

/** Repart de zéro (nouvelle session) : le serveur renverra toute la ville autour du joueur. */
function resetMirror() {
  cars.clear();
  peds.clear();
  props.clear();
  picks.clear();
  offset = Infinity;
  active = false;
}

// mémorise un état daté ; après une pause (objet immobile, donc pas envoyé), on repart d'un état au repos
// juste avant, sinon l'objet glisserait depuis l'heure de son dernier envoi
function remember(e, t, row) {
  const buf = e.__buf;
  const last = buf[buf.length - 1];
  if (last && t - last.t > GAP * 1.5) buf.push({ t: t - GAP, x: last.x, y: last.y, a: last.a });
  buf.push({ t, x: row.x, y: row.y, a: row.a });
  while (buf.length > KEEP) buf.shift();
}

// vrai si on a reçu des nouvelles d'un objet dont on n'a jamais eu l'apparence (instantané perdu)
let missing = false;

function applyRows(rows, map, isCar, t) {
  if (!Array.isArray(rows)) return;
  for (const r of rows) {
    const o = readRow(r, isCar);
    const e = o && map.get(o.id);
    if (!e) {
      if (o) missing = true;
      continue;
    }
    const { x, y, a, ...rest } = o;
    if (e.__own) {
      // notre voiture : le navigateur la conduit, le serveur garde la main sur son état
      e.hp = o.hp;
      e.wreck = o.wreck;
      e.burning = o.burning ? 1 : 0;
      Object.assign(e, {
        sig: o.sig,
        lights: o.lights,
        beam: o.beam,
        loan: o.loan,
        owner: o.mine ? player : null,
      });
      remember(e, t, { x, y, a });
      continue;
    }
    const { mine, ...fields } = rest;
    Object.assign(e, fields);
    if (isCar) {
      e.sayT = e.say ? 2 : 0;
      e.burning = o.burning ? 1 : 0;
      e.owner = mine ? player : null; // le rendu et les cartes reconnaissent ainsi nos voitures
    } else {
      e.sayT = e.say ? 2 : 0;
      // le sursaut se rejoue ici, à partir du moment où le serveur le signale
      if (o.hurt && !e.__hurt) e.flinch = 14;
      e.__hurt = o.hurt;
    }
    remember(e, t, { x, y, a });
    if (e.__buf.length === 1) setPos(e, { x, y, a });
  }
}

/**
 * Applique un instantané reçu du serveur. Renvoie vrai s'il manque des objets : il faut alors redemander
 * toute la ville (sinon une voiture garée, qui ne change jamais, resterait invisible).
 */
function applySnapshot(m, now) {
  if (!m || typeof m !== 'object' || !Number.isFinite(m.t)) return false;
  missing = false;
  if (!active) {
    // première réception : la ville locale du solo laisse la place à celle du serveur
    S.cars = [];
    S.peds = [];
    S.pickups = [];
    S.missionProps = [];
    S.bullets = [];
    S.gas = [];
    S.nades = [];
    S.boules = [];
    S.market = null; // la Bourse du serveur arrive avec l'instantané
    active = true;
  }
  offset = clockOffset(offset, offsetAt, now, m.t);
  offsetAt = now;
  if (m.full === true) forgetAbsent(m);
  for (const l of m.nc || []) {
    const v = readCarLook(l);
    if (!v) continue;
    const known = cars.get(v.id);
    if (known) {
      // repeinte ou tunée au garage
      if (v.color && v.color !== known.color) {
        known.color = v.color;
        known.roofCol = shade(v.color, -0.12);
      }
      if (v.tuned && !known.tuned) tune(known);
      continue;
    }
    const c = makeCar(v.model, 0, 0, 0, v.color);
    Object.assign(c, { id: v.id, rider: v.rider || c.rider, mirrored: true, __buf: [] });
    if (v.tuned) tune(c);
    cars.set(v.id, c);
  }
  for (const l of m.np || []) {
    const v = readPedLook(l);
    if (!v || peds.has(v.id)) continue;
    const p = makePed(v.type, 0, 0);
    for (const k of ['hat', 'stripes', 'baguette', 'acc', 'accColor', 'sign', 'rod']) delete p[k];
    Object.assign(p, v, { __buf: [] });
    peds.set(v.id, p);
  }
  applyRows(m.c, cars, true, m.t);
  applyRows(m.p, peds, false, m.t);
  for (const r of m.k || []) {
    const k = readPickup(r);
    if (k) picks.set(k.id, { ...k, t: Math.random() * 10, life: 1e9 });
  }
  for (const r of m.o || []) {
    const o = readProp(r);
    if (o) props.set(o.id, o);
  }
  for (const id of m.g || []) {
    cars.delete(id);
    peds.delete(id);
    props.delete(id);
    picks.delete(id);
  }
  if (Array.isArray(m.b))
    m.b.forEach((x, i) => {
      const b = BOATS[i];
      // les bateaux avancent aussi en local ; on ne recale que s'ils ont dérivé
      if (b && Number.isInteger(x) && Math.abs(b.x - x / 4) > 30) b.x = x / 4;
    });
  if (m.me) applyPersonal(readPersonal(m.me));
  applyShared(readShared(m));
  if (Array.isArray(m.fx)) for (const e of m.fx) applyFx(readFx(e));
  // les voitures et passants sans état reçu (apparence seule) attendent leur première position ; la voiture
  // d'un autre joueur est dessinée avec lui, à partir de ce qu'il envoie (plus frais que l'instantané)
  S.cars = [...cars.values()].filter((e) => e.__own || (e.__buf.length && !e.driven));
  S.peds = [...peds.values()].filter((e) => e.__buf.length);
  S.pickups = [...picks.values()];
  S.missionProps = [...props.values()];
  return missing;
}

/** Vie, argent, étoiles, armes, messages, mort et réapparition : c'est le serveur qui en décide. */
function applyPersonal(me) {
  if (!me) return;
  const pl = player;
  for (const k of [...COUNTS, ...CENTS, ...LEVELS]) pl[k] = me[k];
  pl.search = me.search;
  pl.vest = me.vest;
  pl.drunk = me.drunk;
  for (const k of ['eating', 'buffs', 'frigo', 'ateId', 'ateN', 'tutoStep', 'emote']) pl[k] = me[k];
  if (pl.over) pl.held = '';
  if (me.assets) {
    Object.assign(pl, me.assets);
    if (pl.held && !countOf(pl, pl.held)) pl.held = ''; // mangé ou confisqué
  }
  if (me.live) Object.assign(pl, me.live);
  pl.ringNames = me.rings; // visiteurs à l'interphone (le serveur garde les sonneries)
  for (const k of FADES) pl[k] = Math.max(pl[k], me[k]);
  // arme achetée à l'instant : on la prend en main, comme en solo
  const bought = Object.keys(me.owned).find((w) => !pl.owned[w]);
  pl.owned = me.owned;
  if (pl.held === 'baguette' && !pl.owned.baguette) pl.held = ''; // cassée ou croquée
  pl.ammo = me.ammo;
  if (bought) pl.weapon = bought;
  if (!pl.owned[pl.weapon]) pl.weapon = 'fists';
  pl.job = me.job;
  pl.heist = me.heist;
  for (const s of me.toasts) toast(s);
  if (me.big) pl.big = me.big;
  const was = pl.over;
  if (me.over) {
    pl.over = { type: me.over.type, t: me.over.t };
    if (!was) emit('playerDown', pl);
  } else if (was) {
    pl.over = null;
    pl.boat = null;
    pl.low = false;
    pl.x = me.x;
    pl.y = me.y;
    emit('respawn', pl);
  }
}

/** Heure, événement, Bourse, mobilier renversé et boules : la ville commune, telle que le serveur la voit. */
function applyShared(o) {
  if (o.world) {
    const { clock, day, event, rate } = o.world;
    Object.assign(S, { clock, day, rate });
    // la file des soldes est un détail de l'écran : on la garde tant que l'événement dure
    S.event = event && S.event?.id === event.id ? Object.assign(S.event, { left: event.left }) : event;
  }
  if (o.market) {
    const mk = (S.market ??= { price: {}, hist: {}, open: {}, trend: {} }),
      { price, hist, news, t } = o.market;
    COMPANIES.forEach((c, i) => {
      if (hist) mk.hist[c.id] = hist[i];
      else if (mk.hist[c.id] && mk.price[c.id] !== price[i]) {
        mk.hist[c.id].push(price[i]);
        mk.hist[c.id].shift();
      } else mk.hist[c.id] ??= [price[i], price[i]];
      mk.price[c.id] = price[i];
      mk.open[c.id] = mk.hist[c.id][0];
    });
    mk.t = t;
    S.news = news;
  }
  if (o.broken) applyBroken(o.broken);
  if (o.boules) S.boules = o.boules;
}

// au-delà, un mobilier qui tombe n'est pas visible : pas de débris
const DEBRIS_R = 1400;
/** Mobilier cassé selon le serveur (liste complète) : on casse ce qui manque, on relève ce qu'il a réparé. */
function applyBroken(list) {
  const now = new Set(list.map((i) => PROPS[i]));
  for (const p of S.broken) if (!now.has(p)) repairProp(p);
  for (const p of now) {
    if (p.broken) continue;
    breakProp(p);
    if (hyp(p.x - player.x, p.y - player.y) < DEBRIS_R) debris(p.type, p.x, p.y, 0, 0);
  }
  S.broken = [...now];
  S.propsV++;
}

/** Effet envoyé par le serveur : pour l'oeil et l'oreille seulement, il ne touche à rien. */
function applyFx(f) {
  if (!f) return;
  const { x, y } = f;
  switch (f.kind) {
    case 'bullet': {
      const { z, vx, vy, vz, life, owner, rocket } = f;
      S.bullets.push({ x, y, z, x0: x, y0: y, vx, vy, vz, life, owner, dmg: 0, boom: rocket ? 1 : 0 });
      const v = hyp(vx, vy);
      if (rocket && v) backblast(x, y, vx / v, vy / v, z + 2);
      break;
    }
    case 'text':
      popText(x, y, f.s, f.c, f.size);
      break;
    case 'part':
      S.parts.push({
        x,
        y,
        z: f.z,
        vx: f.vx,
        vy: f.vy,
        life: f.life,
        max: f.max,
        size: f.size,
        type: f.type,
      });
      if (f.type === 'muzzle') lightFlash(x, y, 45, 5, FLASH_COL.muzzle, 1, f.z);
      break;
    case 'nade': {
      const cochon = f.what === 'cochon',
        kind = cochon ? 'boule' : f.what === 'lacrymo' ? undefined : f.what,
        mode = cochon ? 'cochonnet' : undefined;
      S.nades.push({
        x0: x,
        y0: y,
        z0: f.z,
        x1: f.x1,
        y1: f.y1,
        z1: f.z1,
        t: 0,
        dur: f.dur,
        h: f.h,
        kind,
        mode,
      });
      break;
    }
    case 'gas':
      S.gas.push({ x, y, z: f.z, r: 10, max: f.max, life: f.life });
      break;
    case 'boom':
      fireball(x, y, 110, f.z);
      emit('explosion', x, y, f.z);
      break;
    case 'rocket':
      addRocket({ x, y, z: f.z, vx: f.vx, vy: f.vy, vz: f.vz, fuse: f.fuse, ci: f.ci, si: f.si });
      break;
    case 'sound':
      emit('sfx', f.name, f.args, f.range ? { x, y, range: f.range } : undefined);
      break;
  }
}

/**
 * Balles, grenades et nuages reçus : ils avancent comme sur le serveur, sans dégâts (le serveur les compte).
 * Une balle s'arrête sur un mur, une voiture, un passant ou un autre joueur à pied (`bodies`) pour ne pas
 * traverser ce qu'elle a touché là-bas.
 */
// un joueur est affiché un peu dans le passé : s'il recule en tirant, sa balle part de derrière lui à l'écran
// et ne doit pas s'arrêter sur lui
const OWN_SHOT = 30;
function updEffects(dt, bodies = []) {
  for (const b of S.bullets) {
    for (let st = 0; st < 2 && b.life > 0; st++) {
      if (flyShot(b, dt / 2)) break;
      const on = (p) => hitsBody(p, feetOf(p), b.x, b.y, b.z);
      if (
        S.peds.some((p) => p.state !== 'dead' && on(p)) ||
        (hyp(b.x - b.x0, b.y - b.y0) > OWN_SHOT && bodies.some(on)) ||
        S.cars.some((c) => c !== player.car && !c.wreck && hitsCar(c, b.x, b.y, b.z)) ||
        S.missionProps.some((o) => !o.broken && hitsProp(o, b.x, b.y, b.z))
      )
        b.life = 0;
    }
    b.life -= dt;
  }
  S.bullets = S.bullets.filter((b) => b.life > 0);
  for (const n of S.nades) if (stepNade(n, dt) && n.kind === 'mortier') groundBurst(n.x1, n.y1, n.z1);
  S.nades = S.nades.filter((n) => n.t < n.dur);
  for (const g of S.gas) {
    g.life -= dt;
    g.r += (g.max - g.r) * 0.03 * dt;
  }
  S.gas = S.gas.filter((g) => g.life > 0);
}

// envoi complet (après une demande de rattrapage) : ce qui n'y figure pas a disparu entre-temps
function forgetAbsent(m) {
  const ids = (list) =>
    new Set((Array.isArray(list) ? list : []).map((l) => (Array.isArray(l) ? l[0] : l?.id)));
  const keepCars = ids(m.nc),
    keepPeds = ids(m.np),
    keepPicks = ids(m.k),
    keepProps = ids(m.o);
  for (const [id, c] of cars) if (!keepCars.has(id) && !c.__own) cars.delete(id);
  for (const id of peds.keys()) if (!keepPeds.has(id)) peds.delete(id);
  for (const id of picks.keys()) if (!keepPicks.has(id)) picks.delete(id);
  for (const id of props.keys()) if (!keepProps.has(id)) props.delete(id);
}

function setPos(e, s) {
  e.x = s.x;
  e.y = s.y;
  e.a = s.a;
}
function place(e, t) {
  const b = e.__buf;
  if (!b.length) return;
  if (t <= b[0].t) return setPos(e, b[0]);
  for (let i = b.length - 1; i > 0; i--) {
    const p = b[i - 1],
      n = b[i];
    if (t < p.t) continue;
    if (t >= n.t) break;
    const k = (t - p.t) / (n.t - p.t);
    e.x = p.x + (n.x - p.x) * k;
    e.y = p.y + (n.y - p.y) * k;
    e.a = lerpAngle(p.a, n.a, k);
    return;
  }
  setPos(e, b[b.length - 1]);
}

/** Positions affichées, une fois par image (dt en images à 60 i/s, pour l'animation de marche). */
function updMirror(now, dt) {
  if (!active) return;
  // les lasers battent au même rythme entre deux instantanés
  if (player.heist) player.heist.clock += dt;
  const t = now - offset - DELAY;
  for (const c of S.cars) {
    if (c.__own) continue;
    carFx(c, dt);
    const ox = c.x,
      oy = c.y;
    place(c, t);
    c.vx = c.x - ox;
    c.vy = c.y - oy;
    c.fwd = dt > 0 ? (c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a)) / dt : 0;
  }
  for (const p of S.peds) {
    place(p, t);
    if (p.moving) p.t += dt;
    if (p.flinch > 0) p.flinch -= dt;
  }
}

const mirrorActive = () => active;

/** La voiture `id` du serveur, que le joueur local va conduire, ou null si on ne l'a pas encore reçue. */
function takeCar(id) {
  const c = cars.get(id);
  if (!c) return null;
  c.__own = true;
  return c;
}

/** La voiture rendue au serveur : elle reprend les positions qu'il envoie. */
function releaseCar(c) {
  c.__own = false;
}

export { applySnapshot, mirrorActive, releaseCar, resetMirror, takeCar, updEffects, updMirror };
