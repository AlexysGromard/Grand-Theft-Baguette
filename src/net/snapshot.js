// Instantanés de la ville, du serveur vers chaque joueur (pur : partagé par le serveur et le navigateur).
// Chaque joueur ne reçoit que ce qui l'entoure. L'apparence d'une voiture ou d'un passant n'est envoyée
// qu'une fois, puis seulement ses changements : une voiture garée ne coûte rien tant qu'on ne la touche pas.
import { MODELS } from '../entities/vehicles.js';
import { ARMS } from '../systems/actorPeds.js';
import { KINDS } from '../systems/actorProps.js';

const SNAP_HZ = 15;
const VIEW = 1400; // rayon envoyé autour du joueur (l'écran en montre ~950)
const PED_TYPES = ['civ', 'manif', 'crs', 'cop', 'raid', 'mil', 'actor'];
const PED_STATES = [
  'walk',
  'knock',
  'dead',
  'flee',
  'return',
  'march',
  'hold',
  'chase',
  'cower',
  'sit',
  'toast',
  'queue',
  'ride',
];
// état d'un passant : arme levée, sursaut d'un coup léger, en bas (quais bas, tranchée du périph)
const AIMING = 1,
  FLINCHING = 2,
  BELOW = 4,
  HIT_DIR = 3; // les 4 bits suivants : sens du coup (octant)
const PICKUPS = ['cash', 'merguez', 'ammo'];
const PED_LOOK = [
  'skin',
  'shirt',
  'hair',
  'pants',
  'hat',
  'stripes',
  'baguette',
  'size',
  'hairStyle',
  'acc',
  'accColor',
  'sign',
  'rocket',
  'bonneteur',
  'rod',
  'night', // gardien du Louvre pendant un casse : sa lampe se dessine au sol
  'stand', // bénévole des Restos : sa table et son auvent se dessinent devant lui
  'hatColor', // personnages de mission
  'helmet',
];
// sortes d'objets de mission, et armes de leurs personnages
const PROP_KINDS = Object.keys(KINDS),
  ARM_KINDS = Object.keys(ARMS);
// drapeaux d'une voiture
const SIREN = 1,
  WRECK = 2,
  DRIVER = 4,
  COP = 8,
  BURNING = 16,
  PARKED = 32,
  DRIVEN = 64, // conduite par un joueur
  SIG_L = 128, // clignotant gauche (sig -1), droit (sig 1), warnings (sig 2)
  SIG_R = 256,
  HAZARD = 512,
  LIGHTS_SET = 1024, // phares réglés à la main (sinon automatiques, la nuit) ; LIGHTS : allumés
  LIGHTS = 2048,
  BEAM = 4096, // pleins phares
  LOCKED = 8192,
  MINE = 16384, // achetée par le joueur qui reçoit l'instantané
  LOW = 32768, // en bas : sous l'avenue aux portes du périph, sur un quai bas
  LOAN = 65536; // prêtée (Vélib', véhicule de service) : le garage ne la rachète pas

const q = (v) => Math.round(v * 4); // positions au quart d'unité
const qa = (a) => Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 1000);

/** Mémoire de ce qu'un joueur a déjà reçu (côté serveur). */
const makeView = () => ({ known: new Map(), looks: new Map() });

const SIGS = { '-1': SIG_L, 1: SIG_R, 2: HAZARD };
function carRow(c, me) {
  const flags =
    (c.siren ? SIREN : 0) |
    (c.wreck ? WRECK : 0) |
    (c.driver ? DRIVER : 0) |
    (c.cop ? COP : 0) |
    (c.burning > 0 ? BURNING : 0) |
    (c.parked ? PARKED : 0) |
    (c.player ? DRIVEN : 0) |
    (SIGS[c.sig] || 0) |
    (c.lights !== undefined ? LIGHTS_SET | (c.lights ? LIGHTS : 0) : 0) |
    (c.beam ? BEAM : 0) |
    (c.locked ? LOCKED : 0) |
    (me && c.owner === me ? MINE : 0) |
    (c.low ? LOW : 0) |
    (c.loan ? LOAN : 0);
  return [
    c.id,
    q(c.x),
    q(c.y),
    qa(c.a),
    Math.round((c.fwd || c.cur || 0) * 100),
    flags,
    Math.round(c.hp),
    c.sayT > 0 ? c.say : '',
  ];
}
function pedRow(p) {
  const row = [
    p.id,
    q(p.x),
    q(p.y),
    qa(p.a),
    PED_STATES.indexOf(p.state),
    p.moving ? 1 : 0,
    p.sayT > 0 ? p.say : '',
    (p.aim ? AIMING : 0) |
      (p.flinch > 0 ? FLINCHING | ((p.hitDir || 0) << HIT_DIR) : 0) |
      (p.low ? BELOW : 0),
  ];
  // personnage de mission : ses gestes, sa place en voiture, son champ de vision (portée, demi-angle en centièmes)
  // et son arme, qu'un ordre peut changer en cours de route
  if (p.type === 'actor')
    row.push([
      p.actN || 0,
      p.seat || 0,
      p.actor?.car?.id || 0,
      Math.round(p.cone || 0),
      Math.round((p.coneHalf || 0) * 100),
      ARM_KINDS.indexOf(p.weapon),
    ]);
  return row;
}
/** Objet de mission : [id, x, y, cap, sorte, points de vie en centièmes, détruit, obstacle]. */
const propRow = (o) => [
  o.id,
  q(o.x),
  q(o.y),
  qa(o.a),
  PROP_KINDS.indexOf(o.kind),
  Math.round((100 * Math.max(0, o.hp)) / o.maxHp),
  o.broken ? 1 : 0,
  o.solid ? 1 : 0,
];
function carLook(c) {
  return { id: c.id, model: c.model, color: c.color, rider: c.rider, tuned: !!c.tuned };
}
function pedLook(p) {
  const o = { id: p.id, type: PED_TYPES.indexOf(p.type) };
  for (const k of PED_LOOK) if (p[k] !== undefined && p[k] !== null && p[k] !== false) o[k] = p[k];
  return o;
}

/**
 * Ce que le joueur placé en P doit recevoir de la ville S, depuis son dernier instantané.
 * t : heure du serveur (ms) ; nc, np : nouvelles voitures et nouveaux passants (apparence) ;
 * c, p : changements ; k : nouveaux objets à ramasser ; o : objets de mission changés ; g : identifiants sortis
 * de la vue ; b : bateaux.
 * me : le joueur qui reçoit (ses voitures sont marquées).
 */
function snapshotFor(view, P, S, boats, t, me = null) {
  // full : premier envoi depuis une vue vierge, il contient tout ce qui entoure le joueur
  const out = {
    t,
    full: view.known.size === 0,
    nc: [],
    np: [],
    c: [],
    p: [],
    k: [],
    o: [],
    g: [],
    b: boats.map((b) => q(b.x)),
  };
  const seen = new Set();
  const near = (e) =>
    Math.abs(e.x - P.x) < VIEW && Math.abs(e.y - P.y) < VIEW && Math.hypot(e.x - P.x, e.y - P.y) < VIEW;
  // l'apparence d'une voiture change rarement (repeinte, tunée) : on la renvoie seulement à ce moment-là
  const lookKey = (e) => (e.m ? `${e.color}${e.tuned ? '+' : ''}` : '');
  const send = (e, row, look, rows, looks) => {
    seen.add(e.id);
    const key = row.join(),
      lk = lookKey(e);
    const last = view.known.get(e.id);
    if (last === undefined || view.looks.get(e.id) !== lk) {
      looks.push(look(e));
      view.looks.set(e.id, lk);
    }
    if (last !== key) {
      rows.push(row);
      view.known.set(e.id, key);
    }
  };
  for (const c of S.cars) if (near(c)) send(c, carRow(c, me), carLook, out.c, out.nc);
  for (const p of S.peds) if (near(p)) send(p, pedRow(p), pedLook, out.p, out.np);
  for (const o of S.missionProps || []) {
    if (!near(o)) continue;
    const row = propRow(o),
      key = row.join();
    seen.add(o.id);
    if (view.known.get(o.id) === key) continue;
    view.known.set(o.id, key);
    out.o.push(row);
  }
  for (const k of S.pickups) {
    if (!near(k) || k.life <= 0) continue;
    seen.add(k.id);
    if (view.known.has(k.id)) continue;
    view.known.set(k.id, '');
    out.k.push([k.id, q(k.x), q(k.y), PICKUPS.indexOf(k.kind), k.v]);
  }
  for (const id of view.known.keys())
    if (!seen.has(id)) {
      out.g.push(id);
      view.known.delete(id);
      view.looks.delete(id);
    }
  return out;
}

// --- côté navigateur : lecture prudente (un message mal formé est ignoré, jamais une erreur) ---

const int = (v) => Number.isInteger(v) && Math.abs(v) < 1e9;
const str = (v, n) => typeof v === 'string' && v.length <= n;
const COLOR_RE = /^#[0-9a-f]{3,6}$/i;

/** Ligne d'une voiture ou d'un passant reçue, décodée, ou null si elle est invalide. */
function readRow(r, isCar) {
  if (!Array.isArray(r) || !int(r[0]) || !int(r[1]) || !int(r[2]) || !int(r[3])) return null;
  const o = {
    id: r[0],
    x: r[1] / 4,
    y: r[2] / 4,
    a: r[3] / 1000,
    say: str(r[isCar ? 7 : 6], 80) ? r[isCar ? 7 : 6] : '',
  };
  if (isCar) {
    if (!int(r[4]) || !int(r[5]) || !int(r[6])) return null;
    Object.assign(o, {
      fwd: r[4] / 100,
      siren: !!(r[5] & SIREN),
      wreck: !!(r[5] & WRECK),
      driver: !!(r[5] & DRIVER),
      cop: !!(r[5] & COP),
      burning: !!(r[5] & BURNING),
      parked: !!(r[5] & PARKED),
      driven: !!(r[5] & DRIVEN),
      sig: r[5] & SIG_L ? -1 : r[5] & SIG_R ? 1 : r[5] & HAZARD ? 2 : 0,
      lights: r[5] & LIGHTS_SET ? !!(r[5] & LIGHTS) : undefined,
      beam: !!(r[5] & BEAM),
      locked: !!(r[5] & LOCKED),
      mine: !!(r[5] & MINE),
      low: !!(r[5] & LOW),
      loan: !!(r[5] & LOAN),
      hp: r[6],
    });
  } else {
    if (!int(r[4]) || !PED_STATES[r[4]]) return null;
    const g = int(r[7]) ? r[7] : 0;
    Object.assign(o, {
      state: PED_STATES[r[4]],
      moving: r[5] === 1,
      aim: !!(g & AIMING),
      hurt: !!(g & FLINCHING),
      hitDir: (g >> HIT_DIR) & 15,
      low: !!(g & BELOW),
    });
    const x = r[8];
    if (Array.isArray(x) && x.length === 6 && x.every(int)) {
      Object.assign(o, { actN: x[0], seat: x[1], carId: x[2], cone: x[3], coneHalf: x[4] / 100 });
      if (ARM_KINDS[x[5]]) o.weapon = ARM_KINDS[x[5]];
    }
  }
  return o;
}

/** Apparence d'une voiture reçue, nettoyée, ou null. */
function readCarLook(l) {
  if (!l || !int(l.id) || typeof l.model !== 'string' || !Object.hasOwn(MODELS, l.model)) return null;
  const col = (v) => (str(v, 7) && COLOR_RE.test(v) ? v : undefined);
  const r = l.rider;
  return {
    id: l.id,
    model: l.model,
    color: col(l.color),
    rider:
      r && typeof r === 'object'
        ? { shirt: col(r.shirt), pants: col(r.pants), skin: col(r.skin), helmet: col(r.helmet) }
        : null,
    tuned: l.tuned === true,
  };
}

/** Apparence d'un passant reçue, nettoyée, ou null. */
function readPedLook(l) {
  if (!l || !int(l.id) || !PED_TYPES[l.type]) return null;
  const o = { id: l.id, type: PED_TYPES[l.type] };
  for (const k of PED_LOOK) {
    const v = l[k];
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || str(v, 40)) o[k] = v;
  }
  return o;
}

/** Objet de mission reçu, ou null. */
function readProp(r) {
  if (!Array.isArray(r) || r.length !== 8 || !r.every(int) || !PROP_KINDS[r[4]]) return null;
  const kind = PROP_KINDS[r[4]],
    { r: radius, h } = KINDS[kind];
  return {
    id: r[0],
    x: r[1] / 4,
    y: r[2] / 4,
    a: r[3] / 1000,
    kind,
    r: radius,
    h,
    solid: r[7] === 1,
    hp: r[5],
    maxHp: 100,
    broken: r[6] === 1,
  };
}

/** Objet à ramasser reçu, ou null. */
function readPickup(r) {
  if (!Array.isArray(r) || !int(r[0]) || !int(r[1]) || !int(r[2]) || !PICKUPS[r[3]] || !int(r[4]))
    return null;
  return { id: r[0], x: r[1] / 4, y: r[2] / 4, kind: PICKUPS[r[3]], v: r[4] };
}

export { SNAP_HZ, VIEW, makeView, readCarLook, readPedLook, readPickup, readProp, readRow, snapshotFor };
