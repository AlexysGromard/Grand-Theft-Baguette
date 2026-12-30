// Mission « Vole la Joconde » (#175) : planque jusqu'à la fermeture, casse entre gardiens et lasers, fuite jusqu'au
// receleur. Un boulot comme les autres (pl.job) ; l'état du casse est dans pl.heist, envoyé en ligne à ce seul
// joueur. Un voleur à la fois : S.thief. Lasers et regards dans world/louvreHeist.js.
import { sfxFor, sfxNear } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { S, posOf } from '../core/state.js';
import { angDiff, clamp, hyp, pick } from '../core/utils.js';
import { makePed, say } from '../entities/peds.js';
import { addWanted } from '../entities/player.js';
import { addActions } from '../game/actions.js';
import { passTime } from '../game/metro.js';
import { obj, toast } from '../game/objectives.js';
import { busted } from '../game/update.js';
import { LOUVRE, collideCircle } from '../world/city.js';
import { JOCONDE, PATROLS, SERVICE_DOOR, inLouvre, roomAt } from '../world/louvre.js';
import {
  BOX,
  FENCE,
  FENCE_WAY,
  HIDE,
  HIDEOUT,
  LASERS,
  NIGHT,
  RUN,
  crosses,
  laserOn,
  spots,
} from '../world/louvreHeist.js';
import { QUAY_WALKS } from '../world/quais.js';
import { dangerNear } from './danger.js';
import { popText } from './effects.js';

const SEC = 60,
  MIN = 60 * SEC;

const COOLDOWN = 10 * MIN,
  VISIT_T = 15 * MIN,
  NIGHT_T = 5 * MIN,
  RUN_T = 6 * MIN,
  TAKE = 2.5 * SEC, // pour décrocher le tableau
  CUT = 40 * SEC, // lasers coupés au boîtier
  LATE = 45 * SEC, // sorti sans bruit : le vol n'est découvert qu'après
  PAY = 25000,
  QUIET_BONUS = 5000;

const REACH = 28,
  WALK = 1.1, // ronde
  CHASE = 2.9, // un peu moins vite qu'un voleur qui sprinte (3,3)
  LOOK = 50, // pause à chaque bout de ronde, le temps de se retourner
  RUNNING = 2.7, // au-delà, on court : ça se remarque
  DOUBT = 25, // il s'arrête et regarde
  SURE = 70,
  SEEN = 100, // jauge pleine : alarme
  HOLD = 22; // il t'attrape
const POSTS = ['galerie', 'joconde', 'couloir'];
const near = (P, q, r = REACH) => hyp(P.x - q.x, P.y - q.y) < r;
const inside = (pl) => !pl.car && inLouvre(pl.x, pl.y);

/* ---------- lancer, perdre, réussir ---------- */
/** Lance la mission ; renvoie le message de la billetterie ('!...' = refusé). `mission` : la campagne paie. */
function startHeist(pl, { mission = false } = {}) {
  if (pl.louvreT > 0) return `!Elle est en restauration. Reviens dans ${Math.ceil(pl.louvreT / MIN)} min.`;
  pl.heist = { step: HIDE, art: false, alarm: false, clock: 0, cut: 0, sus: 0, take: 0, mission };
  pl.job = { kind: 'joconde', icon: '🖼️', label: '', x: 0, y: 0, t: VISIT_T };
  guide(pl);
  return '🕶️ « Petit format, grand sourire. 25 000 €. Entre en visiteur, cache-toi dans la réserve, attends la fermeture. »';
}
/** Rend le musée : les gardiens de nuit s'en vont, les visiteurs peuvent revenir. */
function reopen(pl) {
  if (S.thief !== pl) return;
  S.thief = null;
  for (const p of S.peds) if (p.night) p.remove = true;
}
/** La mission s'arrête là. Le tableau, s'il était dans le dos du voleur, retourne au musée. */
function dropHeist(pl, msg = '') {
  const h = pl.heist;
  if (!h) return;
  reopen(pl);
  pl.heist = null;
  if (pl.job?.kind === 'joconde') pl.job = null;
  if (msg) toast(msg + (h.art ? ' Le tableau retourne au musée.' : ''), pl);
}
function sold(pl) {
  const { mission, alarm } = pl.heist,
    quiet = !alarm,
    n = PAY + (quiet ? QUIET_BONUS : 0);
  pl.jobs++;
  pl.heist = pl.job = null;
  obj('joconde', pl);
  if (mission) return emit('heistSold', pl, quiet);
  pl.money += n; // au noir : ni URSSAF ni fiche de paie
  popText(FENCE.x, FENCE.y - 16, `+${n} €`, '#7fe08a', 22);
  toast(
    quiet
      ? '🖼️ « Sans un bruit... Respect. » 30 000 € en liquide, prime de discrétion comprise.'
      : "🖼️ « Tout Paris t'a entendu, mais c'est bien elle. » 25 000 € en liquide.",
    pl,
  );
  sfxFor(pl, 'coin');
}

/* ---------- ce que le joueur doit faire ---------- */
/** Texte du boulot et prochaine destination : dehors, la porte ; dedans, l'endroit précis. */
function guide(pl) {
  const h = pl.heist,
    j = pl.job,
    to = (label, q) => Object.assign(j, { label, x: q.x, y: q.y }),
    within = inside(pl);
  if (h.step === RUN) {
    const P = posOf(pl);
    if (!P.low) return to('Joconde : descends sur le quai bas, rive gauche', FENCE_WAY);
    return to(pl.car ? 'Joconde : finis à pied, vers le receleur' : 'Joconde : porte-la au receleur', FENCE);
  }
  if (h.step !== NIGHT && !within) return to('Joconde : entre au Louvre par la pyramide', LOUVRE.entry);
  if (h.step === HIDE) return to('Joconde : cache-toi dans la réserve, au fond du couloir', HIDEOUT);
  if (h.take > 0)
    return to(`Joconde : décrochage ${Math.floor((100 * h.take) / TAKE)} %, ne bouge pas`, JOCONDE.stand);
  if (!h.art)
    return to(
      h.alarm ? 'ALARME ! Décroche-la et file' : 'Joconde : décroche-la sans te faire voir',
      JOCONDE.stand,
    );
  to(
    h.alarm ? 'ALARME ! Sors par le quai ou la pyramide' : 'Joconde : sors par la porte de service',
    SERVICE_DOOR,
  );
}

/** Ce que la touche E peut faire ici pour le voleur : { id, hint }, ou null. Lu aussi par l'affichage. */
function heistSpot(pl) {
  const h = pl.heist;
  if (!h || pl.over || !inside(pl)) return null;
  if (h.step === HIDE && near(pl, HIDEOUT)) return { id: 'hide', hint: "E - Se cacher jusqu'à la fermeture" };
  if (h.step !== NIGHT) return null;
  if (!h.art && !h.take && near(pl, JOCONDE.stand)) return { id: 'take', hint: 'E - Décrocher la Joconde' };
  if (!h.alarm && h.cut <= 0 && near(pl, BOX)) return { id: 'cut', hint: 'E - Couper les lasers' };
  return null;
}
/** Touche E, une fois le geste fait. Renvoie { fade } pour un fondu au noir, ou null. */
function heistAct(pl) {
  const h = pl.heist;
  switch (heistSpot(pl)?.id) {
    case 'hide':
      return closeUp(pl, h);
    case 'take':
      h.take = 0.01;
      sfxFor(pl, 'noise', 0.1, 0.15, 500);
      return { fade: false };
    case 'cut':
      h.cut = CUT;
      sfxFor(pl, 'beep', 500, 0.3, 'square', 0.1, 90);
      toast('⚡ Lasers coupés. Quarante secondes, pas une de plus.', pl);
      return { fade: false };
    default:
      return null;
  }
}

/* ---------- le casse ---------- */
function closeUp(pl, h) {
  if (S.thief) {
    toast("🕶️ Il y a déjà quelqu'un sur le coup cette nuit. Repasse plus tard.", pl);
    return null;
  }
  S.thief = pl;
  Object.assign(h, { step: NIGHT, clock: 0, cut: 0, sus: 0, take: 0, v: 0 });
  Object.assign(h, { px: pl.x, py: pl.y });
  pl.job.t = NIGHT_T;
  if (S.clock > 5 && S.clock < 23) passTime(23 - S.clock);
  // toujours au même endroit : on peut apprendre leurs rondes
  POSTS.forEach((post) => S.peds.push(nightGuard(post)));
  toast('🌙 Le musée est fermé. Trois gardiens font leur ronde : reste hors de leur lampe.', pl);
  toast("🔴 Les lasers s'éteignent par moments. Le boîtier au bout du couloir les coupe 40 s.", pl);
  sfxFor(pl, 'thud', 0.8);
  return { fade: true };
}
const UNIFORM = {
  shirt: '#1b2740',
  pants: '#151b2a',
  hat: null,
  stripes: false,
  baguette: false,
  acc: null,
  hairStyle: 'court',
};
function nightGuard(post) {
  const [from, to] = PATROLS[post],
    p = makePed('civ', from.x, from.y);
  return Object.assign(p, UNIFORM, {
    night: true, // conduit par ce module, pas par entities/peds.js
    lv: 'night',
    post,
    hp: 55,
    hp0: 55,
    leg: 1,
    wait: 0,
    sus: 0,
    a: Math.atan2(to.y - from.y, to.x - from.x),
  });
}
const down = (g) => g.state === 'knock' || g.state === 'dead';
function face(g, a, dt, rate) {
  g.a += clamp(angDiff(g.a, a), -rate * dt, rate * dt);
}
function patrol(g, dt) {
  const path = PATROLS[g.post],
    to = path[g.leg],
    dx = to.x - g.x,
    dy = to.y - g.y,
    d = hyp(dx, dy),
    step = WALK * dt;
  if (g.wait > 0) {
    g.wait -= dt;
    g.moving = false;
    return face(g, Math.atan2(dy, dx), dt, 0.07);
  }
  g.moving = true;
  if (d <= step) {
    Object.assign(g, { x: to.x, y: to.y, leg: (g.leg + 1) % path.length, wait: LOOK });
    return;
  }
  face(g, Math.atan2(dy, dx), dt, 0.1);
  g.x += (dx / d) * step;
  g.y += (dy / d) * step;
}
function raise(pl, why) {
  const h = pl.heist;
  if (h.alarm) return;
  h.alarm = true;
  pl.louvreT = COOLDOWN;
  toast(`🚨 ${why}`, pl);
  toast("🏃 Les gardiens t'ont dans le viseur. Prends-la quand même, ou file !", pl);
  sfxFor(pl, 'alert');
  for (const g of S.peds) if (g.night && !down(g)) say(g, pick(['ALERTE !', 'AU VOLEUR !', 'HALTE !']));
}
/** Un gardien tranquille : il marche, doute, puis donne l'alerte. */
function watch(g, pl, h, dt) {
  const d = spots(g, pl);
  if (d < Infinity) {
    const was = g.sus;
    g.sus = Math.min(SEEN, g.sus + dt * (0.9 + 3 * (1 - d / 170)) * (h.v > RUNNING ? 1.6 : 1));
    g.seen = { x: pl.x, y: pl.y };
    if (was < DOUBT && g.sus >= DOUBT) say(g, '?');
    if (was < SURE && g.sus >= SURE) say(g, '!');
  } else g.sus = Math.max(0, g.sus - 0.6 * dt);
  h.sus = Math.max(h.sus, g.sus);
  if (g.sus >= DOUBT && g.seen) {
    g.moving = false;
    face(g, Math.atan2(g.seen.y - g.y, g.seen.x - g.x), dt, 0.05);
  } else patrol(g, dt);
}
/** Alarme : il court droit sur le voleur s'ils sont dans la même salle, sinon il reprend sa ronde. */
function pursue(g, pl, h, dt) {
  const dx = pl.x - g.x,
    dy = pl.y - g.y,
    d = hyp(dx, dy);
  if (roomAt(g.x, g.y) !== roomAt(pl.x, pl.y)) patrol(g, dt);
  else {
    face(g, Math.atan2(dy, dx), dt, 0.25);
    g.moving = d > 13;
    if (g.moving) {
      g.x += (dx / d) * CHASE * dt;
      g.y += (dy / d) * CHASE * dt;
    }
  }
  collideCircle(g, 0, 0, 7);
  if (d < HOLD && !(g.flinch > 0)) h.held = true;
}
function night(pl, h, dt) {
  if (!inside(pl)) return leave(pl, h);
  h.clock += dt;
  h.cut = Math.max(0, h.cut - dt);
  // en ligne, la position arrive par à-coups : allure lissée
  h.v += (Math.min(6, hyp(pl.x - h.px, pl.y - h.py) / dt) - h.v) * Math.min(1, 0.06 * dt);
  const from = { x: h.px, y: h.py };
  Object.assign(h, { px: pl.x, py: pl.y });
  // ce que le voleur voyait quand il a bougé : un rideau qui vient de se rallumer ne compte pas encore
  const lag = pl.remote ? Math.min(15, (pl.rtt ?? 80) * 0.06) : 0;
  if (!h.alarm && h.cut <= 0)
    for (const l of LASERS)
      if (laserOn(l, h.clock) && laserOn(l, h.clock - lag) && crosses(l, from, pl)) {
        raise(pl, "Tu as coupé un laser : l'alarme hurle !");
        break;
      }
  const guards = S.peds.filter((p) => p.night && !p.remove && p.state !== 'dead');
  h.sus = 0;
  h.held = false;
  if (!h.alarm) {
    if (S.peds.some((g) => g.night && g.hp < g.hp0))
      raise(pl, 'Un gardien frappé, tous les autres prévenus !');
    else if (dangerNear(pl.x, pl.y, 120))
      raise(pl, 'Un coup de feu au Louvre : même les statues ont entendu !');
  }
  if (h.alarm) {
    h.sirenT = (h.sirenT ?? 0) - dt;
    if (h.sirenT <= 0) {
      h.sirenT = 40;
      h.tone = !h.tone;
      sfxNear(pl.x, pl.y, 1200, 'beep', h.tone ? 880 : 620, 0.55, 'sawtooth', 0.05);
    }
  }
  for (const g of guards) {
    if (down(g)) continue;
    if (h.alarm) pursue(g, pl, h, dt);
    else watch(g, pl, h, dt);
    if (g.sus >= SEEN) raise(pl, "Un gardien t'a vu : l'alarme hurle !");
  }
  // la même jauge que la police, qui redescend toute seule (updatePlayer)
  if (h.held && (pl.arrest += 3 * dt) > 100) return busted(pl);
  if (h.take > 0) take(pl, h, dt);
}
function take(pl, h, dt) {
  if (!near(pl, JOCONDE.stand, REACH + 6)) {
    h.take = 0;
    toast("🖼️ Lâchée trop tôt. Reste devant jusqu'au bout.", pl);
    return;
  }
  h.take += dt;
  if (h.take < TAKE) return;
  h.take = 0;
  h.art = true;
  pl.louvreT = COOLDOWN;
  sfxFor(pl, 'thud', 0.5);
  toast(
    h.alarm
      ? '🖼️ Tu as la Joconde ! Dehors, vite !'
      : '🖼️ Tu as la Joconde dans le dos. Sors sans courir, par la porte de service.',
    pl,
  );
}
/** Il a passé une porte du musée, avec ou sans le tableau. */
function leave(pl, h) {
  reopen(pl);
  Object.assign(h, { sus: 0, take: 0, cut: 0 });
  if (!h.art) {
    if (h.alarm) return dropHeist(pl, '🚨 Dehors les mains vides, et tout le musée te cherche. Coup raté.');
    h.step = HIDE;
    pl.job.t = VISIT_T;
    toast('🕶️ Ressorti les mains vides, mais ni vu ni connu. Retourne te cacher dans la réserve.', pl);
    return;
  }
  h.step = RUN;
  pl.job.t = RUN_T;
  if (h.alarm) addWanted(pl, 1, 'Vol de la Joconde ! Toutes les unités !', 4);
  else {
    h.late = LATE;
    toast("😎 Ni vu ni connu. Tu as moins d'une minute avant qu'on voie le mur vide.", pl);
  }
  toast('🕶️ « Ma péniche est rive gauche, près du Garigliano. Descends par la rampe. »', pl);
}
function run(pl, h, dt) {
  if (h.late > 0 && (h.late -= dt) <= 0) addWanted(pl, 1, 'Le mur est vide : la Joconde a disparu !', 2);
  if (!pl.car && pl.low && near(pl, FENCE, 45)) sold(pl);
}

/** Étape du boulot, à chaque pas (systems/jobs.js). */
function stepHeist(pl, j, dt) {
  const h = pl.heist;
  if (!h) {
    pl.job = null;
    return;
  }
  if (j.t <= 0) return timeUp(pl, h);
  if (h.step === NIGHT) night(pl, h, dt);
  else if (h.step === RUN) run(pl, h, dt);
  if (pl.heist && pl.job && !pl.over) guide(pl);
}
function timeUp(pl, h) {
  if (h.step === NIGHT) return busted(pl); // la relève le trouve : le musée ne reste pas bloqué
  dropHeist(
    pl,
    h.step === RUN ? "⌛ Le receleur a levé l'ancre sans toi." : '⌛ Trop long : le type en imper a filé.',
  );
}

/* ---------- la ville autour ---------- */
/** Le receleur attend au pied de sa péniche quand un voleur approche. */
function updFence() {
  const busy = S.players.some((pl) => pl.heist?.step === RUN && near(posOf(pl), FENCE, 1300)),
    there = S.peds.find((p) => p.fence && !p.remove);
  if (!busy) {
    if (there && !S.players.some((pl) => near(posOf(pl), FENCE, 500))) there.remove = true;
    return;
  }
  if (there) return;
  const p = makePed('civ', FENCE.x, FENCE.y);
  Object.assign(p, {
    fence: true,
    low: true,
    a: FENCE.a,
    folk: { pose: 'walk', a: FENCE.a, say: ['Psst...', "T'as le cadre avec ?", 'On ne se connaît pas.'] },
    blk: QUAY_WALKS.find(({ pr }) => FENCE.y > pr.y0 - 60 && FENCE.x > pr.x0 && FENCE.x < pr.x1),
    shirt: '#b59d74',
    pants: '#2a2a2a',
    hat: 'beret',
    stripes: false,
    baguette: false,
    acc: null,
  });
  S.peds.push(p);
}
/** À chaque pas : voleur mort, arrêté ou parti. */
function updHeist() {
  for (const pl of S.players) {
    if (!pl.heist) continue;
    if (pl.over)
      dropHeist(pl, pl.over.type === 'dead' ? '💀 Mort pour un sourire.' : '🚔 Pris la main sur le cadre.');
    else if (pl.job?.kind !== 'joconde') dropHeist(pl);
  }
  if (S.thief && (!S.players.includes(S.thief) || S.thief.heist?.step !== NIGHT)) reopen(S.thief);
  updFence();
}

addActions({ heist: { run: (pl) => heistAct(pl) } });

export {
  COOLDOWN,
  CUT,
  HIDE,
  LATE,
  NIGHT,
  NIGHT_T,
  PAY,
  QUIET_BONUS,
  RUN,
  SEEN,
  TAKE,
  dropHeist,
  heistAct,
  heistSpot,
  startHeist,
  stepHeist,
  updHeist,
};
