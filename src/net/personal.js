// État personnel d'un joueur en ligne : le serveur en décide (vie, argent, étoiles, armes...) et l'envoie à
// son seul navigateur avec chaque instantané (pur : partagé par le serveur et le navigateur).
import { WEAP } from '../entities/player.js';
import { OBJ, doneBy } from '../game/objectives.js';

const COUNTS = ['money', 'wanted', 'permis', 'bagDur', 'jobs'];
const LEVELS = ['hp', 'armor', 'arrest', 'calm', 'crsAngry'];
// effets passagers : le navigateur garde le plus fort des deux (les siens viennent de ses propres chocs)
const FADES = ['hurtT', 'shake', 'flash', 'gasOn'];
const OVER = ['dead', 'busted'];

const r1 = (v) => Math.round(v * 10) / 10;

/** Côté serveur : état du joueur `pl`, avec les messages qu'il n'a pas encore reçus. */
function personalOf(pl) {
  const me = { x: Math.round(pl.x), y: Math.round(pl.y), car: pl.car ? pl.car.id : 0 };
  for (const k of COUNTS) me[k] = Math.round(pl[k]);
  for (const k of LEVELS) me[k] = r1(pl[k]);
  for (const k of FADES) me[k] = r1(pl[k]);
  me.owned = WEAP.filter((w) => pl.owned[w]);
  me.ammo = [pl.ammo.pistol, pl.ammo.shotgun];
  me.over = pl.over ? [OVER.indexOf(pl.over.type), Math.round(pl.over.t)] : null;
  const j = pl.job;
  me.job = j ? [Math.round(j.x), Math.round(j.y), Math.round(j.t), j.reward, j.name] : null;
  me.objs = [...doneBy(pl)];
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

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;
const int = (v) => Number.isInteger(v) && Math.abs(v) < 1e9;
const str = (v, n) => typeof v === 'string' && v.length <= n;

/** État personnel reçu, nettoyé, ou null s'il est inutilisable. */
function readPersonal(m) {
  if (!m || typeof m !== 'object' || !num(m.x) || !num(m.y) || !int(m.car)) return null;
  const o = { x: m.x, y: m.y, car: m.car };
  for (const k of COUNTS) if (!int(m[k])) return null;
  for (const k of [...LEVELS, ...FADES]) if (!num(m[k])) return null;
  for (const k of [...COUNTS, ...LEVELS, ...FADES]) o[k] = m[k];
  if (!Array.isArray(m.owned) || !Array.isArray(m.ammo) || !m.ammo.every(int)) return null;
  o.owned = { fists: true };
  for (const w of m.owned) if (WEAP.includes(w)) o.owned[w] = true;
  o.ammo = { pistol: m.ammo[0] || 0, shotgun: m.ammo[1] || 0 };
  o.over =
    Array.isArray(m.over) && OVER[m.over[0]] && num(m.over[1])
      ? { type: OVER[m.over[0]], t: m.over[1] }
      : null;
  const j = m.job;
  o.job =
    Array.isArray(j) && num(j[0]) && num(j[1]) && num(j[2]) && int(j[3]) && str(j[4], 60)
      ? { x: j[0], y: j[1], t: j[2], reward: j[3], name: j[4] }
      : null;
  o.objs = Array.isArray(m.objs) ? new Set(m.objs.filter((id) => OBJ.some((x) => x.id === id))) : new Set();
  o.toasts = Array.isArray(m.toasts) ? m.toasts.filter((s) => str(s, 200)).slice(0, 5) : [];
  const b = m.big;
  o.big =
    Array.isArray(b) && str(b[0], 60) && str(b[1], 200) && str(b[2], 9) && num(b[3])
      ? { t: b[0], s: b[1], c: /^#[0-9a-f]{3,6}$/i.test(b[2]) ? b[2] : '#fff', life: b[3], max: b[3] }
      : null;
  return o;
}

export { FADES, LEVELS, COUNTS, personalOf, readPersonal };
