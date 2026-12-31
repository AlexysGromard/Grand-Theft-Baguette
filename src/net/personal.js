// État personnel d'un joueur en ligne : le serveur en décide (vie, argent, étoiles, armes...) et l'envoie à
// son seul navigateur avec chaque instantané (pur : partagé par le serveur et le navigateur).
import { noAmmo } from '../core/state.js';
import { BOUL_LABEL, WEAP } from '../entities/player.js';
import { MODELS } from '../entities/vehicles.js';
import { TAX_EVERY } from '../game/taxes.js';
import { sanitizeInv, sanitizeStory } from '../game/saveFormat.js';
import { CARRY } from '../missions/progress.js';
import { ALL, missionIds } from '../missions/registry.js';
import { BAG_MAX, BUFF_IDS, FRIDGE_IDS, isFood } from '../systems/inventory.js';
import { isEmote } from '../systems/emotes.js';
import { COMPANIES } from '../systems/market.js';
import { HOMES, LOOKS } from '../systems/poi.js';
import { carsOut, ringsOf } from '../systems/homes.js';
import { PLACES } from '../world/homes.js';

const COUNTS = ['wanted', 'bagDur', 'jobs'];
const CENTS = ['money', 'bank', 'livret', 'ldds', 'safe']; // au centime : les prix ont de la TVA
const LEVELS = ['hp', 'armor', 'arrest', 'calm', 'crsAngry', 'heat', 'taxT', 'louvreT', 'hitDir', 'pickN'];
// effets passagers : le navigateur garde le plus fort des deux (les siens viennent de ses propres chocs)
const FADES = ['hurtT', 'shake', 'flash', 'gasOn'];
const OVER = ['dead', 'busted'];
const AMMO = Object.keys(noAmmo());
const DRUNK = ['alc', 'peak', 'hang', 'fast', 'inv'];
// comptes et biens : gros, et changent rarement, ils ne partent que lorsqu'ils ont changé
const FISC = [
  't',
  'income',
  'tva',
  'cotis',
  'debt',
  'paid',
  'credit',
  'gains',
  'offshore',
  'declared',
  'audits',
];
const NOTICE = [
  'base',
  'ir',
  'used',
  'fonciere',
  'habitation',
  'ifi',
  'total',
  'income',
  'gains',
  'tva',
  'cotis',
  'rate',
];
const LOAN = ['amount', 'rate', 'r', 'n', 'left', 'due', 'pay'];
const BOND = ['qty', 'rate', 'age', 'paid'];
const AV = ['value', 'paid', 'risk', 'age', 't'];

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const pickNums = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? 0]));
// compteurs qui avancent à chaque image : arrondis, sinon les biens repartiraient à chaque instantané
const coarse = (o, k, step) => ({ ...o, [k]: Math.floor(o[k] / step) * step });

/** Comptes, biens et réglages du joueur, tels qu'envoyés quand ils changent. */
function assetsOf(pl) {
  const f = pl.fisc;
  return {
    look: pl.look,
    looks: pl.looks,
    homes: pl.homes,
    cars: pl.cars,
    garage: pl.garage,
    out: carsOut(pl), // voitures qui roulent en ce moment (le voiturier ne peut pas les amener)
    patron: pl.patron,
    boulMode: pl.boulMode,
    taxEvery: pl.taxEvery,
    fisc: { ...coarse(pickNums(f, FISC), 't', 600), last: f.last ? pickNums(f.last, NOTICE) : null },
    loans: pl.loans.map((l) => ({ ...pickNums(l, LOAN), late: !!l.late })),
    bonds: pl.bonds.map((b) => coarse(pickNums(b, BOND), 'age', 0.1)),
    av: coarse(coarse(pickNums(pl.av, AV), 'age', 0.1), 't', 0.1),
    shares: pl.shares,
    cost: pl.cost,
    story: coarseStory(pl.story),
    inv: pl.inv,
    tuto: pl.tuto,
    busy: pl.busy,
    replay: pl.replay,
  };
}

/** Les délais avancent à chaque image : arrondis à 10 s, les biens ne repartent pas sans cesse. */
const coarseStory = (s) => ({
  ...s,
  cd: Object.fromEntries(Object.entries(s.cd).map(([k, v]) => [k, Math.ceil(v / 600) * 600])),
});

/** Mission en cours, répliques, choix et invitation : envoyés quand ils changent. */
function liveOf(pl) {
  const m = pl.mission,
    c = pl.choice;
  return {
    mission: m && { ...m, time: Math.ceil(m.time / 60) * 60 },
    talk: pl.talk,
    choice: c && (c.time ? { ...c, time: Math.ceil(c.time / 60) * 60 } : c),
    invite: pl.invite,
    carry: pl.carry,
  };
}

/** Côté serveur : état du joueur `pl`, avec les messages qu'il n'a pas encore reçus. */
function personalOf(pl) {
  const me = { x: Math.round(pl.x), y: Math.round(pl.y), car: pl.car ? pl.car.id : 0 };
  for (const k of COUNTS) me[k] = Math.round(pl[k]);
  for (const k of CENTS) me[k] = r2(pl[k]);
  for (const k of LEVELS) me[k] = r1(pl[k] || 0);
  for (const k of FADES) me[k] = r1(pl[k]);
  me.search = !!pl.search;
  me.vest = !!pl.vest;
  me.drunk = DRUNK.map((k) => r1(pl.drunk[k]));
  // sac : geste en cours, effets, frigo et dernier aliment avalé
  const e = pl.eating;
  me.eat = e ? [e.id, r1(e.t), e.time] : null;
  me.buffs = BUFF_IDS.map((k) => Math.ceil(pl.buffs?.[k] || 0));
  me.frigo = FRIDGE_IDS.map((k) => Math.ceil(pl.frigo?.[k] || 0));
  me.ate = [pl.ateId || '', pl.ateN || 0];
  const g = pl.emote;
  me.emote = g ? [g.kind, r1(g.t), g.time, r1(g.a0)] : null;
  me.tutoStep = pl.tuto ? '' : pl.tutoStep || '';
  me.owned = WEAP.filter((w) => pl.owned[w]);
  me.ammo = AMMO.map((w) => pl.ammo[w]);
  me.over = pl.over ? [OVER.indexOf(pl.over.type), Math.round(pl.over.t)] : null;
  const j = pl.job;
  me.job = j
    ? [
        Math.round(j.x),
        Math.round(j.y),
        Math.round(j.t || 0),
        Math.round(j.reward || 0),
        j.name || '',
        j.icon || '',
        j.label || '',
        j.next ? Math.round(j.next.x) : null,
        j.next ? Math.round(j.next.y) : null,
        j.kind || '',
      ]
    : null;
  const h = pl.heist;
  me.heist = h
    ? [
        h.step,
        h.art ? 1 : 0,
        h.alarm ? 1 : 0,
        ...[h.clock, h.cut, h.sus, h.take].map((v) => Math.round(v || 0)),
      ]
    : null;
  const assets = JSON.stringify(assetsOf(pl));
  if (assets !== pl.assetsSent) {
    pl.assetsSent = assets;
    me.assets = JSON.parse(assets);
  }
  const live = JSON.stringify(liveOf(pl));
  if (live !== pl.liveSent) {
    pl.liveSent = live;
    me.live = JSON.parse(live);
  }
  me.rings = ringsOf(pl);
  me.toasts = [];
  for (const t of pl.toasts)
    if (!t.sent) {
      t.sent = true;
      me.toasts.push(t.s);
    }
  if (pl.big && !pl.big.sent) {
    pl.big.sent = true;
    const { t, s, c, max } = pl.big;
    me.big = [t, s, c, max];
  }
  return me;
}

// --- côté navigateur : lecture prudente ---

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12;
const int = (v) => Number.isInteger(v) && Math.abs(v) < 1e12;
const str = (v, n) => typeof v === 'string' && v.length <= n;
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Objet dont chaque clé de `keys` est un nombre, ou null. */
const nums = (v, keys) => (plain(v) && keys.every((k) => num(v[k])) ? pickNums(v, keys) : null);
/** Liste d'au plus `max` clés connues (`ok`). */
const keysIn = (v, ok, max) =>
  Array.isArray(v) ? v.filter((k) => typeof k === 'string' && ok(k)).slice(0, max) : [];
/** Table entreprise -> nombre. */
function perCompany(v) {
  const o = {};
  if (plain(v)) for (const c of COMPANIES) if (num(v[c.id])) o[c.id] = v[c.id];
  return o;
}

const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#fff');
const list = (v, max) => (Array.isArray(v) ? v.filter(plain).slice(0, max) : []);
const point = (p) => (plain(p) && num(p.x) && num(p.y) ? { x: p.x, y: p.y } : null);
const MARKS = ['target', 'foe', 'ally', 'prop'];
const TALK_KINDS = ['sms', 'call', 'news'];

/** Mission affichée reçue, nettoyée, ou null. */
function readMission(m) {
  if (!plain(m) || !str(m.story, 24) || !str(m.id, 24) || !str(m.step, 40)) return null;
  if (!int(m.n) || !int(m.total) || !int(m.seq) || !num(m.time)) return null;
  const t = point(m.target),
    g = m.gauge,
    u = m.use;
  return {
    story: m.story,
    id: m.id,
    title: str(m.title, 80) ? m.title : '',
    step: m.step,
    n: m.n,
    total: m.total,
    text: str(m.text, 200) ? m.text : '',
    hint: str(m.hint, 200) ? m.hint : '',
    target: t && { ...t, label: str(m.target.label, 80) ? m.target.label : '' },
    time: m.time,
    markers: list(m.markers, 40)
      .filter((k) => point(k) && MARKS.includes(k.kind))
      .map((k) => ({ x: k.x, y: k.y, kind: k.kind, ...(num(k.hp) && { hp: k.hp }) })),
    gauge: plain(g) && str(g.label, 40) && num(g.value) ? { label: g.label, value: g.value } : null,
    use: plain(u) && str(u.hint, 120) && num(u.progress) ? { hint: u.hint, progress: u.progress } : null,
    seq: m.seq,
  };
}

/** Répliques, choix et invitation reçus, nettoyés. */
function readLive(v) {
  if (!plain(v)) return undefined;
  const c = v.choice,
    i = v.invite;
  return {
    mission: readMission(v.mission),
    talk: list(v.talk, 10)
      .filter((t) => int(t.n) && str(t.name, 40) && str(t.text, 240))
      .map((t) => ({
        n: t.n,
        name: t.name,
        emoji: str(t.emoji, 8) ? t.emoji : '',
        color: hex(t.color),
        text: t.text,
        ...(TALK_KINDS.includes(t.kind) && { kind: t.kind }),
      })),
    choice:
      plain(c) && int(c.n) && str(c.prompt, 200)
        ? {
            n: c.n,
            prompt: c.prompt,
            options: list(c.options, 3)
              .filter((o) => str(o.id, 24) && str(o.label, 120))
              .map((o) => ({ id: o.id, label: o.label })),
            ...(str(c.wait, 40) && { wait: c.wait }),
            ...(num(c.time) && c.time > 0 && { time: c.time }),
          }
        : null,
    invite:
      plain(i) && str(i.story, 24) && str(i.id, 24) && str(i.name, 40) && str(i.title, 80)
        ? { story: i.story, id: i.id, name: i.name, title: i.title }
        : null,
    carry: CARRY.includes(v.carry) ? v.carry : null,
  };
}

/** Histoires et lieux ('@lieu', voir mission.place) occupés par d'autres : clé connue -> pseudo. */
function readBusy(v) {
  const o = {};
  if (!plain(v)) return o;
  for (const s of ALL) {
    if (str(v[s.id], 40)) o[s.id] = v[s.id];
    for (const { place } of s.missions) if (place && str(v[`@${place}`], 40)) o[`@${place}`] = v[`@${place}`];
  }
  return o;
}

/** Comptes et biens reçus, nettoyés, ou null s'ils sont inutilisables. */
function readAssets(a) {
  if (!plain(a) || !plain(a.fisc)) return null;
  const fisc = nums(a.fisc, FISC),
    av = nums(a.av, AV);
  if (!fisc || !av || !Array.isArray(a.loans) || !Array.isArray(a.bonds)) return null;
  fisc.last = a.fisc.last ? nums(a.fisc.last, NOTICE) : null;
  return {
    look: str(a.look, 20) && Object.hasOwn(LOOKS, a.look) ? a.look : 'mariniere',
    looks: keysIn(a.looks, (k) => Object.hasOwn(LOOKS, k), 20),
    homes: keysIn(a.homes, (k) => Object.hasOwn(HOMES, k), 20),
    cars: keysIn(a.cars, (k) => Object.hasOwn(MODELS, k), 100),
    garage: Object.fromEntries(
      Object.keys(PLACES).map((h) => [h, keysIn(a.garage?.[h], (k) => Object.hasOwn(MODELS, k), PLACES[h])]),
    ),
    out: keysIn(a.out, (k) => Object.hasOwn(MODELS, k), 100),
    patron: a.patron === true,
    boulMode: Object.hasOwn(BOUL_LABEL, a.boulMode) ? a.boulMode : 'pointer',
    taxEvery: TAX_EVERY.includes(a.taxEvery) ? a.taxEvery : 30,
    fisc,
    loans: a.loans
      .slice(0, 50)
      .map((l) => (nums(l, LOAN) ? { ...nums(l, LOAN), late: l.late === true } : null))
      .filter(Boolean),
    bonds: a.bonds
      .slice(0, 200)
      .map((b) => nums(b, BOND))
      .filter(Boolean),
    av,
    shares: perCompany(a.shares),
    cost: perCompany(a.cost),
    story: sanitizeStory(a.story, missionIds()),
    inv: sanitizeInv(a.inv, BAG_MAX),
    tuto: a.tuto === true,
    busy: readBusy(a.busy),
    replay: str(a.replay, 24) ? a.replay : null,
  };
}

/** État personnel reçu, nettoyé, ou null s'il est inutilisable. */
function readPersonal(m) {
  if (!m || typeof m !== 'object' || !num(m.x) || !num(m.y) || !int(m.car)) return null;
  const o = { x: m.x, y: m.y, car: m.car };
  for (const k of COUNTS) if (!int(m[k])) return null;
  for (const k of [...CENTS, ...LEVELS, ...FADES]) if (!num(m[k])) return null;
  for (const k of [...COUNTS, ...CENTS, ...LEVELS, ...FADES]) o[k] = m[k];
  o.search = m.search === true;
  o.vest = m.vest === true;
  if (!Array.isArray(m.drunk) || m.drunk.length !== DRUNK.length || !m.drunk.every(num)) return null;
  o.drunk = Object.fromEntries(DRUNK.map((k, i) => [k, m.drunk[i]]));
  const timers = (v, ids) =>
    Object.fromEntries(ids.map((k, i) => [k, Array.isArray(v) && num(v[i]) && v[i] > 0 ? v[i] : 0]));
  const e = m.eat;
  o.eating =
    Array.isArray(e) && isFood(e[0]) && num(e[1]) && num(e[2]) && e[2] > 0
      ? { id: e[0], t: e[1], time: e[2] }
      : null;
  o.buffs = timers(m.buffs, BUFF_IDS);
  o.frigo = timers(m.frigo, FRIDGE_IDS);
  o.ateId = isFood(m.ate?.[0]) ? m.ate[0] : '';
  o.ateN = int(m.ate?.[1]) ? m.ate[1] : 0;
  const g = m.emote;
  o.emote =
    Array.isArray(g) && isEmote(g[0]) && num(g[1]) && num(g[2]) && num(g[3])
      ? { kind: g[0], t: g[1], time: g[2], a0: g[3] }
      : null;
  o.tutoStep = ['gps', 'talk', 'buy', 'eat'].includes(m.tutoStep) ? m.tutoStep : '';
  if (
    !Array.isArray(m.owned) ||
    !Array.isArray(m.ammo) ||
    m.ammo.length !== AMMO.length ||
    !m.ammo.every(int)
  )
    return null;
  o.owned = { fists: true };
  for (const w of m.owned) if (WEAP.includes(w)) o.owned[w] = true;
  o.ammo = Object.fromEntries(AMMO.map((w, i) => [w, m.ammo[i]]));
  o.over =
    Array.isArray(m.over) && OVER[m.over[0]] && num(m.over[1])
      ? { type: OVER[m.over[0]], t: m.over[1] }
      : null;
  const j = m.job;
  o.job =
    Array.isArray(j) && num(j[0]) && num(j[1]) && num(j[2]) && int(j[3]) && str(j[4], 60)
      ? {
          x: j[0],
          y: j[1],
          t: j[2],
          reward: j[3],
          name: j[4],
          icon: str(j[5], 8) ? j[5] : '📍',
          label: str(j[6], 120) ? j[6] : j[4],
          next: num(j[7]) && num(j[8]) ? { x: j[7], y: j[8] } : null,
          kind: str(j[9], 20) ? j[9] : '',
        }
      : null;
  const t = m.heist;
  o.heist =
    Array.isArray(t) && t.length === 7 && t.every(int)
      ? {
          step: t[0],
          art: t[1] === 1,
          alarm: t[2] === 1,
          clock: t[3],
          cut: t[4],
          sus: t[5],
          take: t[6],
        }
      : null;
  o.assets = m.assets === undefined ? undefined : readAssets(m.assets);
  o.live = m.live === undefined ? undefined : readLive(m.live);
  o.rings = Array.isArray(m.rings) ? m.rings.filter((s) => str(s, 40)).slice(0, 5) : [];
  o.toasts = Array.isArray(m.toasts) ? m.toasts.filter((s) => str(s, 200)).slice(0, 5) : [];
  const b = m.big;
  o.big =
    Array.isArray(b) && str(b[0], 60) && str(b[1], 200) && str(b[2], 9) && num(b[3])
      ? { t: b[0], s: b[1], c: /^#[0-9a-f]{3,6}$/i.test(b[2]) ? b[2] : '#fff', life: b[3], max: b[3] }
      : null;
  return o;
}

export { CENTS, COUNTS, FADES, LEVELS, personalOf, readPersonal };
