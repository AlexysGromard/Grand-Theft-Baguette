// Moteur des missions de la campagne (simulation : solo et serveur). Parties en cours dans S.runs, une par histoire ;
// format des missions et règles : src/missions/README.md.
import { emit, on } from '../core/events.js';
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { PI, fmt, hyp } from '../core/utils.js';
import { makePed } from '../entities/peds.js';
import { addWanted } from '../entities/player.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import {
  FAIL_CD,
  FINALE_CD,
  REPLAY_RATE,
  WIN_CD,
  lockReason,
  nextOf,
  offered,
  replayReward,
} from '../missions/progress.js';
import { ALL, FINALE, findMission, storyById } from '../missions/registry.js';
import { nearestBlock } from '../world/city.js';
import * as actors from './actors.js';
import { popText } from './effects.js';
import { dropHeist, startHeist } from './heist.js';

const REACH = 30, // pour parler à un personnage
  JOIN_REACH = 40, // pour rejoindre le meneur
  LAG = 20, // marge du serveur : le navigateur a pu avancer depuis
  USE_REACH = 30,
  TEAM = 4,
  TALK_KEPT = 5,
  GIVER_SEE = 1400, // les personnages apparaissent quand un joueur approche
  GIVER_BACK = 5 * 60; // bousculé, il revient à sa place après 5 s

// compteurs globaux : l'interface repère une nouvelle étape, réplique ou question au numéro qui change
let stepSeq = 0,
  talkSeq = 0,
  choiceSeq = 0;

const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
const value = (v, m) => (typeof v === 'function' ? v(m) : v) || '';

/** La partie de `pl` (meneur ou équipier), ou null. */
const runOf = (pl) => S.runs.find((r) => r.team.includes(pl)) || null;
const storyRun = (story) => S.runs.find((r) => r.story === story) || null;

/** `pl` peut-il rejoindre la partie `run` (avant la fin de la première étape, près du meneur) ? */
function canJoin(pl, run, slack = 0) {
  return (
    run.mission.coop &&
    run.step === run.mission.first &&
    run.team.length < TEAM &&
    !pl.over &&
    !pl.car &&
    !(pl.wanted > 0) &&
    !pl.job &&
    !pl.heist &&
    !runOf(pl) &&
    dist(pl, posOf(run.leader)) <= JOIN_REACH + slack
  );
}

/** Ce que la touche E peut faire ici pour la campagne : { kind, hint, story, id }, ou null. */
function missionSpot(pl) {
  if (!S.running || pl.over || pl.car) return null;
  if (pl.mission) return pl.mission.use ? { kind: 'use', hint: pl.mission.use.hint } : null;
  const i = pl.invite;
  if (i)
    return {
      kind: 'join',
      story: i.story,
      id: i.id,
      hint: `E - Rejoindre l'équipe de ${i.name} (${i.title})`,
    };
  for (const story of ALL) {
    if (dist(pl, story.at) > REACH) continue;
    const mission = offered(pl, story);
    if (!mission || (story === FINALE && !story.unlock(pl.story.done))) continue;
    const why = lockReason(pl, story, mission);
    return {
      kind: why ? 'locked' : 'start',
      story: story.id,
      id: mission.id,
      hint: why ? `${story.name} : ${why}` : `E - ${story.name} : ${mission.title}`,
    };
  }
  return null;
}

/* ---------- lancer, rejoindre, quitter ---------- */
function startMission(pl, id) {
  const found = findMission(id);
  if (!found || pl.over || pl.car || !S.running) return false;
  const { story, mission } = found;
  if (dist(pl, story.at) > REACH + LAG || offered(pl, story) !== mission) return false;
  const other = storyRun(story);
  const why = runOf(pl)
    ? "Finis d'abord ta mission"
    : lockReason(pl, story, mission) || (other && `${other.leader.name || 'Un joueur'} est dessus`);
  if (why) {
    toast(`❌ ${story.name} : ${why}`, pl);
    return false;
  }
  const run = {
    story,
    mission,
    leader: pl,
    team: [pl],
    eligible: new Set([pl]), // payés à la réussite : pas de délai en cours à l'entrée
    vars: {},
    step: null,
    def: null,
    time: 0,
    seq: 0,
    hold: new Map(), // joueur -> temps d'appui sur E
    used: new Set(), // E pas encore relâchée depuis la dernière action
    choice: null,
    heist: null,
    ended: false,
  };
  run.m = context(run);
  pl.story.cd[mission.id] = FAIL_CD; // posé tout de suite : recharger la partie ne le contourne pas
  if (pl.replay === mission.id) pl.replay = null;
  S.runs.push(run);
  toast(`${story.emoji} ${mission.title}`, pl);
  mission.setup?.(run.m);
  goto(run, mission.first);
  emit('progress', pl);
  if (run.ended) return false;
  publish(run, pl);
  return true;
}

function joinMission(pl, id) {
  const run = S.runs.find((r) => r.mission.id === id && canJoin(pl, r, LAG));
  if (!run) return false;
  run.team.push(pl);
  if (!(pl.story.cd[id] > 0)) {
    run.eligible.add(pl);
    pl.story.cd[id] = FAIL_CD;
  }
  toast(`🤝 Tu rejoins ${run.leader.name || 'le meneur'} : ${run.mission.title}`, pl);
  toast(`🤝 ${pl.name || 'Un joueur'} rejoint ton équipe.`, run.leader);
  pl.invite = null;
  publish(run, pl);
  emit('progress', pl);
  return true;
}

/** Retire `pl` de l'équipe sans arrêter la partie. */
function drop(run, pl, reason) {
  run.team.splice(run.team.indexOf(pl), 1);
  run.hold.delete(pl);
  release(pl);
  if (run.eligible.delete(pl)) pl.story.cd[run.mission.id] = FAIL_CD;
  if (reason) toast(`❌ ${run.mission.title} : ${reason}`, pl);
  emit('progress', pl);
}

/** Abandon (`gone` : il quitte la partie en ligne, l'équipe continue avec un nouveau meneur). */
function leaveMission(pl, gone = false) {
  const run = runOf(pl);
  if (!run) return false;
  if (pl !== run.leader) drop(run, pl, gone ? '' : 'Tu as quitté la mission.');
  else if (gone && run.team.length > 1) {
    drop(run, pl);
    run.leader = run.team[0];
    toast('👑 Le meneur est parti : tu prends la tête de la mission.', run.leader);
  } else failRun(run, 'Mission abandonnée.');
  return true;
}

/* ---------- étapes et fin ---------- */
function goto(run, key) {
  if (run.ended) return;
  const def = run.mission.steps[key];
  if (!def) throw new Error(`étape inconnue : ${run.mission.id}.${key}`);
  Object.assign(run, { step: key, def, time: def.time || 0, seq: ++stepSeq, choice: null });
  run.hold.clear();
  def.enter?.(run.m);
}

function release(pl) {
  pl.mission = pl.choice = null;
  if (pl.job?.kind === 'mission') pl.job = null;
}

function close(run) {
  run.ended = true;
  run.mission.cleanup?.(run.m);
  actors.clear(run.m);
  if (run.heist && run.leader.heist?.mission) dropHeist(run.leader);
  S.runs.splice(S.runs.indexOf(run), 1);
  for (const pl of run.team) release(pl);
}

function failRun(run, reason = '') {
  if (run.ended) return;
  for (const pl of run.team) {
    if (run.eligible.has(pl)) pl.story.cd[run.mission.id] = FAIL_CD;
    toast(`❌ Mission ratée : ${run.mission.title}. ${reason}`, pl);
    emit('progress', pl);
  }
  close(run);
}

function winRun(run, { bonus = 0, note = '' } = {}) {
  if (run.ended) return;
  const { story, mission } = run,
    cd = story === FINALE ? FINALE_CD : WIN_CD;
  for (const pl of run.team) {
    // pleine prime et progression seulement pour qui c'est la prochaine mission d'une histoire débloquée,
    // meneur promu compris
    const fresh = story.unlock(pl.story.done) && nextOf(story, pl.story.done) === mission,
      full = fresh ? mission.reward : replayReward(story, mission),
      share = pl === run.leader ? 1 : 0.5,
      n = run.eligible.has(pl) ? Math.round((full + bonus * (fresh ? 1 : REPLAY_RATE)) * share) : 0;
    if (fresh) pl.story.done[mission.id] = true;
    pl.story.cd[mission.id] = cd;
    pl.money += n;
    pl.big = {
      t: 'MISSION RÉUSSIE',
      s: n ? `${mission.title} : +${fmt(n)} €` : `${mission.title} (sans prime : tu étais en délai)`,
      c: '#7fe08a',
      life: 220,
      max: 220,
    };
    toast(`✅ ${mission.title} : ${n ? `+${fmt(n)} €` : 'réussie'}${note ? `. ${note}` : ''}`, pl);
    if (n) sfxFor(pl, 'coin');
    emit('progress', pl);
  }
  close(run);
}

/* ---------- contexte donné aux missions ---------- */
function say(run, who, text) {
  const s = typeof who === 'string' ? storyById(who) : who,
    line = { n: ++talkSeq, name: s.name, emoji: s.emoji, color: s.color, text };
  for (const pl of run.team) pl.talk = [...pl.talk.slice(1 - TALK_KEPT), line];
}

function context(run) {
  const m = {
    get pl() {
      return run.leader;
    },
    get team() {
      return run.team;
    },
    get vars() {
      return run.vars;
    },
    get step() {
      return run.step;
    },
    next: (key) => goto(run, key),
    fail: (reason) => failRun(run, reason),
    win: (opts) => winRun(run, opts),
    say: (who, text) => say(run, who, text),
    choice(prompt, options, cb) {
      if (run.ended || run.choice) return;
      run.choice = {
        n: ++choiceSeq,
        prompt,
        options: options.slice(0, 3).map(({ id, label }) => ({ id, label })), // touches 1, 2, 3
        cb,
      };
    },
    near: (point, r) => run.team.some((pl) => !pl.over && dist(posOf(pl), point) <= r),
    wanted(n, reason = 'La police est prévenue !') {
      for (const pl of run.team) addWanted(pl, n, reason);
    },
    news(text) {
      for (const pl of S.players) toast(`📻 FLASH : ${text}`, pl);
    },
    money(n) {
      const pl = run.leader,
        P = posOf(pl);
      pl.money = Math.max(0, pl.money + n);
      popText(P.x, P.y - 16, `${n > 0 ? '+' : ''}${fmt(n)} €`, n > 0 ? '#7fe08a' : '#ff6b6b', 20);
    },
    startHeist() {
      const msg = startHeist(run.leader, { mission: true });
      if (msg[0] === '!') {
        toast(msg.slice(1), run.leader);
        return false;
      }
      run.heist = { sold: false, quiet: false };
      return true;
    },
    heist: () => ({
      running: !!run.leader.heist?.mission,
      sold: !!run.heist?.sold,
      quiet: !!run.heist?.quiet,
    }),
    foe: (key, opts) => actors.foe(m, key, opts),
    ally: (key, opts) => actors.ally(m, key, opts),
    walker: (key, opts) => actors.walker(m, key, opts),
    car: (key, opts) => actors.car(m, key, opts),
    prop: (key, opts) => actors.prop(m, key, opts),
    get: (key) => actors.get(m, key),
    alive: (prefix) => actors.alive(m, prefix),
    order: (key, cmd) => actors.order(m, key, cmd),
    remove: (key) => actors.remove(m, key),
    spotted: (prefix) => actors.spotted(m, prefix),
    blast: (at, radius) => actors.blast(m, at, radius),
  };
  return m;
}

/* ---------- à chaque pas ---------- */
/** E maintenue près du point d'action de l'étape. */
function useSpot(run, dt) {
  const u = run.def.use,
    at = u?.at(run.m);
  for (const pl of run.team) {
    if (!pl.cmd.use) run.used.delete(pl);
    if (!at || !pl.cmd.use || run.used.has(pl) || pl.car || pl.over || dist(pl, at) > (u.r || USE_REACH)) {
      run.hold.delete(pl);
      continue;
    }
    const t = (run.hold.get(pl) || 0) + dt;
    if (t < (u.hold || 0)) {
      run.hold.set(pl, t);
      continue;
    }
    run.hold.delete(pl);
    run.used.add(pl);
    u.do(run.m, pl);
    return;
  }
}

/** Ce que l'interface de `pl` affiche : étape, destination, repères, jauge, action et choix. */
function publish(run, pl) {
  const { m, def, story, mission } = run,
    target = def.target?.(m) || null,
    text = value(def.text, m),
    u = def.use,
    at = u?.at(m),
    near = at && !pl.car && dist(pl, at) <= (u.r || USE_REACH),
    c = pl === run.leader && run.choice;
  pl.mission = {
    story: story.id,
    id: mission.id,
    title: mission.title,
    step: run.step,
    n: def.n,
    total: mission.total,
    text,
    hint: value(def.hint, m),
    target: target && { x: Math.round(target.x), y: Math.round(target.y), label: target.label || '' },
    time: Math.max(0, run.time),
    markers: actors.markers(m),
    gauge: def.gauge?.(m) || null,
    use: near ? { hint: u.hint, progress: (run.hold.get(pl) || 0) / (u.hold || 1) } : null,
    seq: run.seq,
  };
  pl.choice = c ? { n: c.n, prompt: c.prompt, options: c.options } : null;
  // le GPS, la carte et le faisceau suivent l'étape comme une livraison
  if (mission.job !== false)
    pl.job = target
      ? {
          kind: 'mission',
          icon: story.emoji,
          name: story.name,
          label: text,
          x: target.x,
          y: target.y,
          t: run.time,
        }
      : null;
}

function stepRun(run, dt) {
  for (const pl of [...run.team]) {
    if (run.ended) return;
    if (!S.players.includes(pl)) leaveMission(pl, true);
    else if (pl.over) {
      const why = pl.over.type === 'dead' ? 'Tu es mort.' : "Tu t'es fait arrêter.";
      if (pl === run.leader) failRun(run, why);
      else drop(run, pl, why);
    }
  }
  if (run.ended) return;
  if (run.time > 0 && (run.time -= dt) <= 0) return failRun(run, 'Temps écoulé.');
  actors.update(run.m, dt);
  if (!run.ended) run.def.update?.(run.m, dt);
  if (!run.ended) useSpot(run, dt);
  if (!run.ended) for (const pl of run.team) publish(run, pl);
}

/** Les personnages des histoires à leur place, quand un joueur est dans le coin. */
function updGivers(dt) {
  for (const story of ALL) {
    if (!story.look) continue;
    const p = S.peds.find((p) => p.giver === story.id && !p.remove);
    if (p) {
      if (p.folk) p.backT = GIVER_BACK;
      else if ((p.backT -= dt) <= 0) p.remove = true;
      continue;
    }
    const { x, y } = story.at;
    if (S.players.some((pl) => dist(posOf(pl), story.at) < GIVER_SEE)) S.peds.push(giver(story, x, y));
  }
}
function giver(story, x, y) {
  const b = nearestBlock(x, y),
    // face à la rue la plus proche
    [, a] = [
      [x - b.x0, PI],
      [b.x1 - x, 0],
      [y - b.y0, -PI / 2],
      [b.y1 - y, PI / 2],
    ].sort((u, v) => u[0] - v[0])[0];
  return Object.assign(makePed('civ', x, y), {
    stripes: false,
    baguette: false,
    acc: null,
    hat: null,
    ...story.look,
    giver: story.id,
    hp: 1e5, // on peut le bousculer, pas le tuer
    a,
    blk: b,
    folk: { pose: 'walk', a, say: story.barks },
    backT: GIVER_BACK,
  });
}

/** Ce que `pl` voit des parties des autres : histoires occupées et équipe à rejoindre ici. */
function updOthers(pl) {
  const mine = runOf(pl),
    busy = {};
  for (const r of S.runs) if (r !== mine) busy[r.story.id] = r.leader.name || 'Un joueur';
  pl.busy = busy;
  const r = !mine && S.runs.find((r) => canJoin(pl, r));
  pl.invite = r
    ? { story: r.story.id, id: r.mission.id, name: r.leader.name || 'Un joueur', title: r.mission.title }
    : null;
}

/** Un pas de simulation de toutes les parties et des personnages de la campagne. */
function updMissions(dt) {
  for (const pl of S.players) {
    const cd = pl.story.cd;
    for (const id in cd) if ((cd[id] -= dt) <= 0) delete cd[id];
  }
  updGivers(dt);
  for (const run of [...S.runs]) stepRun(run, dt);
  for (const pl of S.players) updOthers(pl);
}

/* ---------- actions du joueur ---------- */
function choose(pl, id, n) {
  const run = runOf(pl),
    c = run?.choice;
  if (!c || pl !== run.leader || c.n !== n || !c.options.some((o) => o.id === id)) return false;
  run.choice = null;
  pl.choice = null;
  c.cb(run.m, id);
  return true;
}
/** « Rejouer » dans la liste : le personnage propose à nouveau la mission ; renvoie où aller. */
function replay(pl, id) {
  const found = findMission(id);
  if (!found || !pl.story.done[id]) return false;
  pl.replay = id;
  const { at, name } = found.story;
  return { x: at.x, y: at.y, label: name };
}

const KINDS = {
  start: (pl, a) => startMission(pl, a.id),
  join: (pl, a) => joinMission(pl, a.id),
  replay: (pl, a) => replay(pl, a.id),
  abort: (pl) => leaveMission(pl),
  choose: (pl, a) => choose(pl, a.id, a.n),
};
addActions({
  mission: {
    ok: (a) =>
      !!a &&
      Object.hasOwn(KINDS, a.k) &&
      (a.id === undefined || a.id === null || typeof a.id === 'string') &&
      (a.n === undefined || a.n === null || Number.isInteger(a.n)),
    run: (pl, a) => KINDS[a.k](pl, a),
  },
});

// le casse de la Joconde lancé par une mission : c'est elle qui paie (voir systems/heist.js)
on('heistSold', (pl, quiet) => {
  const run = runOf(pl);
  if (run?.heist) run.heist = { sold: true, quiet };
});

export { joinMission, leaveMission, missionSpot, runOf, startMission, updMissions };
