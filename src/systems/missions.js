// Moteur des missions de la campagne (simulation : solo et serveur). Parties en cours dans S.runs, une par histoire ;
// format des missions et règles : src/missions/README.md.
import { emit, on } from '../core/events.js';
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { PI, fmt, hyp } from '../core/utils.js';
import { makePed } from '../entities/peds.js';
import { WDEF, WEAP, addWanted } from '../entities/player.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import { plainVars, sanitizeStory } from '../game/saveFormat.js';
import {
  CARRY,
  FAIL_CD,
  FINALE_CD,
  REPLAY_RATE,
  WIN_CD,
  armsToSave,
  lockReason,
  lookToSave,
  nextOf,
  offered,
  placeReason,
  replayReward,
} from '../missions/progress.js';
import { say } from '../missions/talk.js';
import { ALL, FINALE, findMission, storyById } from '../missions/registry.js';
import { nearestBlock } from '../world/city.js';
import { crews, living } from './actorCrew.js';
import * as actors from './actors.js';
import { popText } from './effects.js';
import { dropHeist, startHeist } from './heist.js';
import { callOffPursuit } from './wanted.js';

const REACH = 30, // pour parler à un personnage
  JOIN_REACH = 40, // pour rejoindre le meneur
  LAG = 20, // marge du serveur : le navigateur a pu avancer depuis
  USE_REACH = 30,
  BAG_DUR = 15, // coups que tient une baguette neuve
  TEAM = 4,
  GIVER_SEE = 1400, // les personnages apparaissent quand un joueur approche
  GIVER_BACK = 5 * 60; // bousculé, il revient à sa place après 5 s

// compteurs globaux : l'interface repère une nouvelle étape ou question au numéro qui change (répliques :
// missions/talk.js)
let stepSeq = 0,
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
    run.step === run.start &&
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
    // le tutoriel l'envoie d'abord acheter un croissant : un E de trop ne lance pas la mission
    if (story.id === 'josiane' && (pl.tutoStep === 'buy' || pl.tutoStep === 'eat')) continue;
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
/** Point de reprise de `mission` gardé par `pl` (étape `checkpoint: true` atteinte avant un échec), ou null. */
function resumeOf(pl, mission) {
  const at = pl.story.at?.[mission.id];
  return at && mission.steps[at.step]?.checkpoint ? at : null;
}

function startMission(pl, id) {
  const found = findMission(id);
  if (!found || pl.over || pl.car || !S.running) return false;
  const { story, mission } = found;
  if (dist(pl, story.at) > REACH + LAG || offered(pl, story) !== mission) return false;
  const other = storyRun(story),
    clash = mission.place && S.runs.find((r) => r.mission.place === mission.place);
  const why = runOf(pl)
    ? "Finis d'abord ta mission"
    : lockReason(pl, story, mission) ||
      (other && `${other.leader.name || 'Un joueur'} est dessus`) ||
      (clash && placeReason(clash.leader.name));
  if (why) {
    toast(`❌ ${story.name} : ${why}`, pl);
    return false;
  }
  const back = resumeOf(pl, mission);
  const run = {
    story,
    mission,
    leader: pl,
    team: [pl],
    eligible: new Set([pl]), // payés à la réussite : pas de délai en cours à l'entrée
    vars: back ? { ...back.vars } : {},
    resume: back ? back.step : null,
    start: back ? back.step : mission.first, // tant qu'on y est, on peut rejoindre l'équipe
    step: null,
    def: null,
    time: 0,
    seq: 0,
    hold: new Map(), // joueur -> temps d'appui sur E
    used: new Set(), // E pas encore relâchée depuis la dernière action
    choice: null,
    heist: null,
    lends: [], // [arme, munitions] prêtées à l'équipe, rendues à la fin
    dress: null, // tenue prêtée à l'équipe (m.dress), rendue à la fin
    carry: null,
    down: new Set(), // équipiers à terre (morts ou arrêtés), qui peuvent revenir
    stats: { shots: 0, kills: 0, civHits: 0, wantedMax: 0, damageTaken: 0, alarm: false },
    seen: new Map(), // joueur -> { act, life } à l'image d'avant, pour les stats
    killed: new WeakSet(),
    ended: false,
  };
  run.m = context(run);
  pl.story.cd[mission.id] = FAIL_CD; // posé tout de suite : recharger la partie ne le contourne pas
  if (pl.replay === mission.id) pl.replay = null;
  S.runs.push(run);
  toast(
    back
      ? `${story.emoji} ${mission.title} : reprise à l'étape ${mission.steps[back.step].n}`
      : `${story.emoji} ${mission.title}`,
    pl,
  );
  mission.setup?.(run.m);
  goto(run, run.start);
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
  for (const [weapon, ammo] of run.lends) lendTo(pl, weapon, ammo);
  if (run.dress) dressUp(pl, run.dress);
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
  run.down.delete(pl);
  release(pl);
  if (run.eligible.delete(pl)) pl.story.cd[run.mission.id] = FAIL_CD;
  if (reason) toast(`❌ ${run.mission.title} : ${reason}`, pl);
  emit('progress', pl);
}

/** La tête passe au premier équipier debout (à défaut, au premier de l'équipe). */
function promote(run, why) {
  const next = run.team.find((pl) => !pl.over) || run.team[0];
  if (!next || next === run.leader) return;
  run.leader = next;
  toast(`👑 ${why} : tu prends la tête de la mission.`, next);
}

/** Abandon (`gone` : il quitte la partie en ligne, l'équipe continue avec un nouveau meneur). */
function leaveMission(pl, gone = false) {
  const run = runOf(pl);
  if (!run) return false;
  if (pl !== run.leader) drop(run, pl, gone ? '' : 'Tu as quitté la mission.');
  else if (gone && run.team.length > 1) {
    drop(run, pl);
    run.leader = run.team.find((o) => !o.over) || run.team[0];
    toast('👑 Le meneur est parti : tu prends la tête de la mission.', run.leader);
  } else if (gone) failRun(run, 'Connexion perdue.', 'disconnect');
  else failRun(run, 'Mission abandonnée.', 'abort');
  return true;
}

/* ---------- étapes et fin ---------- */
function goto(run, key) {
  if (run.ended) return;
  const def = run.mission.steps[key];
  if (!def) throw new Error(`étape inconnue : ${run.mission.id}.${key}`);
  Object.assign(run, { step: key, def, time: def.time || 0, seq: ++stepSeq, choice: null });
  run.hold.clear();
  // point de reprise : les variables d'avant l'étape, que son enter() retrouvera ; seulement pour qui a débloqué
  // l'histoire (un équipier venu aider ne la reprendrait pas de là)
  if (def.checkpoint)
    for (const pl of run.team)
      if (run.story.unlock(pl.story.done))
        (pl.story.at ??= {})[run.mission.id] = { step: key, vars: plainVars(run.vars) };
  def.enter?.(run.m);
}

/** Prête une arme à `pl` ; on garde ce qu'il avait avant, pour la reprendre et ne jamais la sauvegarder. */
function lendTo(pl, weapon, ammo) {
  pl.lent ??= {};
  pl.lent[weapon] ??= { owned: !!pl.owned[weapon], ammo: pl.ammo[weapon] || 0 };
  // une baguette prêtée est neuve ; la sienne garde son usure
  if (weapon === 'baguette' && !pl.owned.baguette) pl.bagDur = BAG_DUR;
  pl.owned[weapon] = true;
  if (ammo > 0 && Object.hasOwn(pl.ammo, weapon)) pl.ammo[weapon] += ammo;
}
function giveBack(pl) {
  if (pl.lentLook) {
    pl.look = lookToSave(pl);
    pl.lentLook = null;
  }
  if (!pl.lent) return;
  Object.assign(pl, armsToSave(pl));
  pl.lent = null;
}
/** Tenue prêtée à `pl` ; on garde la sienne, pour la lui rendre et ne jamais enregistrer celle du prêt. */
function dressUp(pl, look) {
  pl.lentLook ??= { look: pl.look, as: look };
  pl.lentLook.as = look;
  pl.look = look;
}

function release(pl) {
  pl.mission = pl.choice = pl.carry = null;
  if (pl.job?.kind === 'mission') pl.job = null;
  giveBack(pl);
}

/** Fin de partie, quelle qu'en soit l'issue : la mission range ses affaires, puis l'équipe est libérée. */
function close(run, issue, reason = '') {
  run.ended = true;
  run.mission.cleanup?.(run.m, issue, reason);
  actors.clear(run.m);
  if (run.heist && run.leader.heist?.mission) dropHeist(run.leader);
  S.runs.splice(S.runs.indexOf(run), 1);
  for (const pl of run.team) release(pl);
  // enregistré seulement une fois les armes prêtées rendues
  for (const pl of run.team) emit('progress', pl);
}

/** issue : 'death' | 'arrest' | 'timeout' | 'abort' | 'disconnect' | 'fail' (m.fail). */
function failRun(run, reason = '', issue = 'fail') {
  if (run.ended) return;
  for (const pl of run.team) {
    if (run.eligible.has(pl)) pl.story.cd[run.mission.id] = FAIL_CD;
    toast(`❌ Mission ratée : ${run.mission.title}. ${reason}`, pl);
  }
  close(run, issue, reason);
}

function winRun(run, { bonus = 0, note = '', flags = null } = {}) {
  if (run.ended) return;
  const { story, mission } = run,
    cd = story === FINALE ? FINALE_CD : WIN_CD,
    marks = flags ? sanitizeStory({ flags }, []).flags : {};
  for (const pl of run.team) {
    // pleine prime et progression seulement pour qui c'est la prochaine mission d'une histoire débloquée,
    // meneur promu compris ; la finale rejouée paie 15 000 € tout rond, sans bonus (la vente du contrat ne paie
    // qu'une fois)
    const fresh = story.unlock(pl.story.done) && nextOf(story, pl.story.done) === mission,
      full = fresh ? mission.reward : replayReward(story, mission),
      share = pl === run.leader ? 1 : 0.5,
      extra = bonus * (fresh ? 1 : story === FINALE ? 0 : REPLAY_RATE),
      n = run.eligible.has(pl) ? Math.round((full + extra) * share) : 0;
    if (fresh) pl.story.done[mission.id] = true;
    // un simple renfort, dont l'histoire n'en est pas là, n'a pas fait ce choix
    if (run.eligible.has(pl) && pl.story.done[mission.id]) Object.assign(pl.story.flags, marks);
    if (pl.story.at) delete pl.story.at[mission.id];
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
  }
  close(run, 'win');
}

/* ---------- contexte donné aux missions ---------- */
const RADIO = { name: 'Flash info', emoji: '📻', color: '#d9b44a' };
const speaker = (who) => (typeof who === 'string' ? storyById(who) : who);
const lines = (v) => (Array.isArray(v) ? v : [v]);

/** Choix tranché (par le meneur, ou l'option par défaut quand le temps est écoulé). */
function settle(run, c, id) {
  run.choice = null;
  for (const pl of run.team) pl.choice = null;
  c.cb(run.m, id);
}

function context(run) {
  const tell = (who, text, kind) => {
    for (const pl of run.team) say(pl, speaker(who), text, kind);
  };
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
    get stats() {
      return run.stats;
    },
    /** Étape de reprise (checkpoint) si la partie reprend après un échec, sinon null : setup s'en sert. */
    get resume() {
      return run.resume;
    },
    next: (key) => goto(run, key),
    fail: (reason) => failRun(run, reason),
    win: (opts) => winRun(run, opts),
    say: (who, text) => tell(who, text),
    sms: (who, text) => tell(who, text, 'sms'),
    call(who, said) {
      for (const text of lines(said)) tell(who, text, 'call');
    },
    news(text) {
      for (const pl of S.players)
        if (run.team.includes(pl)) say(pl, RADIO, text, 'news');
        else if (!runOf(pl)) toast(`📻 ${text}`, pl);
    },
    /** opts : { default: id de l'option prise seule, time: images avant de la prendre } (facultatif). */
    choice(prompt, options, cb, opts = {}) {
      if (run.ended || run.choice) return;
      const list = options.slice(0, 3).map(({ id, label }) => ({ id, label })); // touches 1, 2, 3
      run.choice = {
        n: ++choiceSeq,
        prompt,
        options: list,
        cb,
        auto: list.some((o) => o.id === opts.default) ? opts.default : list[0]?.id,
        t: opts.time > 0 ? opts.time : 0,
      };
    },
    near: (point, r) => run.team.some((pl) => !pl.over && dist(posOf(pl), point) <= r),
    wanted(n, reason = 'La police est prévenue !') {
      for (const pl of run.team) addWanted(pl, n, reason);
    },
    clearWanted() {
      for (const pl of run.team) {
        Object.assign(pl, { wanted: 0, heat: 0, calm: 0, search: false, crsAngry: 0 });
        callOffPursuit(pl);
      }
    },
    money(n) {
      const pl = run.leader,
        P = posOf(pl);
      pl.money = Math.max(0, pl.money + n);
      popText(P.x, P.y - 16, `${n > 0 ? '+' : ''}${fmt(n)} €`, n > 0 ? '#7fe08a' : '#ff6b6b', 20);
    },
    /** Arme prêtée à l'équipe le temps de la mission (aussi à qui la rejoint), jamais sauvegardée. */
    lend(weapon, ammo = 0) {
      if (!WEAP.includes(weapon)) throw new Error(`arme inconnue : ${weapon}`);
      run.lends.push([weapon, ammo]);
      for (const pl of run.team) lendTo(pl, weapon, ammo);
    },
    /** Tenue (clé de LOOKS) prêtée à l'équipe le temps de la mission, jamais enregistrée ni rangée. */
    dress(look) {
      run.dress = look;
      for (const pl of run.team) dressUp(pl, look);
    },
    /** Arme donnée pour de bon à l'équipe (elle reste après la mission). */
    give(weapon, ammo = 0) {
      if (!WEAP.includes(weapon)) throw new Error(`arme inconnue : ${weapon}`);
      for (const pl of run.team) {
        pl.owned[weapon] = true;
        if (ammo > 0 && Object.hasOwn(pl.ammo, weapon)) pl.ammo[weapon] += ammo;
        const was = pl.lent?.[weapon];
        if (was) Object.assign(was, { owned: true, ammo: was.ammo + Math.max(0, ammo) });
      }
    },
    /** Objet porté par le meneur, que tout le monde voit : 'dossier' | 'toile' | 'mallette', ou null. */
    carry(kind) {
      if (kind && !CARRY.includes(kind)) throw new Error(`objet porté inconnu : ${kind}`);
      run.carry = kind || null;
      for (const pl of run.team) pl.carry = pl === run.leader ? run.carry : null;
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
    c = run.choice;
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
  // les équipiers voient la question sans pouvoir répondre (wait : qui choisit)
  pl.choice = c
    ? {
        n: c.n,
        prompt: c.prompt,
        options: c.options,
        ...(pl !== run.leader && { wait: run.leader.name || 'Le meneur' }),
        ...(c.t > 0 && { time: c.t }),
      }
    : null;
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

/** Équipiers à terre : la tête passe à un équipier debout ; la mission n'échoue que si tous sont à terre. */
function downs(run) {
  for (const pl of run.team) {
    if (pl.over && !run.down.has(pl)) {
      run.down.add(pl);
      const what = pl.over.type === 'dead' ? 'est à terre' : "s'est fait arrêter";
      for (const o of run.team) if (o !== pl) toast(`⚠️ ${pl.name || 'Un équipier'} ${what}.`, o);
    } else if (!pl.over && run.down.delete(pl))
      toast(`🤝 Toujours dans l'équipe : ${run.mission.title}. Rejoins les autres !`, pl);
  }
  if (run.team.every((pl) => pl.over)) {
    const dead = run.leader.over.type === 'dead';
    let why = "Toute l'équipe est à terre.";
    if (run.team.length === 1) why = dead ? 'Tu es mort.' : "Tu t'es fait arrêter.";
    return failRun(run, why, dead ? 'death' : 'arrest');
  }
  if (run.leader.over) promote(run, `${run.leader.name || 'Le meneur'} est à terre`);
}

/** Statistiques de la partie (m.stats) : tirs, ennemis abattus, passants touchés, étoiles, dégâts, alarme. */
function tally(run) {
  const st = run.stats;
  for (const pl of run.team) {
    const was = run.seen.get(pl),
      life = pl.hp + pl.armor,
      act = pl.actN || 0;
    if (was) {
      if (act > was.act && !pl.car && !WDEF[pl.weapon]?.melee) st.shots += act - was.act;
      if (life < was.life) st.damageTaken += Math.round(was.life - life);
    }
    run.seen.set(pl, { act, life });
    st.wantedMax = Math.max(st.wantedMax, pl.wanted || 0);
  }
  if (run.leader.heist?.alarm) st.alarm = true;
  for (const a of crews.get(run.m)?.list.values() || []) {
    const e = a.e,
      A = e.actor;
    if (a.kind !== 'ped' || !A) continue;
    if (A.guard && A.engaged) st.alarm = true;
    if (A.role === 'foe' && !living(a) && !run.killed.has(e) && run.team.includes(A.lastBy)) {
      run.killed.add(e);
      st.kills++;
    }
  }
}

function tickChoice(run, dt) {
  const c = run.choice;
  if (c?.t > 0 && (c.t -= dt) <= 0) settle(run, c, c.auto);
}

function stepRun(run, dt) {
  for (const pl of [...run.team]) {
    if (run.ended) return;
    if (!S.players.includes(pl)) leaveMission(pl, true);
  }
  if (!run.ended) downs(run);
  if (run.ended) return;
  if (run.time > 0 && (run.time -= dt) <= 0) return failRun(run, 'Temps écoulé.', 'timeout');
  tally(run);
  actors.update(run.m, dt);
  if (!run.ended) tickChoice(run, dt);
  if (!run.ended) run.def.update?.(run.m, dt);
  if (!run.ended) useSpot(run, dt);
  if (run.ended) return;
  for (const pl of run.team) {
    pl.carry = pl === run.leader ? run.carry : null;
    publish(run, pl);
  }
}

/**
 * Les personnages des histoires à leur place, quand un joueur est dans le coin. Une partie qui a créé un acteur de
 * la clé de l'histoire (Josiane passagère...) le joue elle-même : celui de la rue s'efface jusqu'à la fin.
 */
function updGivers(dt) {
  for (const story of ALL) {
    if (!story.look) continue;
    const p = S.peds.find((p) => p.giver === story.id && !p.remove),
      acting = S.runs.some((r) => actors.get(r.m, story.id));
    if (acting) {
      if (p) p.remove = true;
      continue;
    }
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
  for (const r of S.runs) {
    if (r === mine) continue;
    busy[r.story.id] = r.leader.name || 'Un joueur';
    if (r.mission.place) busy[`@${r.mission.place}`] = busy[r.story.id];
  }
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
  settle(run, c, id);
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

// passants touchés par un équipier (entities/peds.js) : m.stats.civHits
on('pedHit', (p, by) => {
  if (p.type !== 'civ' && p.type !== 'manif') return;
  const run = runOf(by);
  if (run) run.stats.civHits++;
});

export { joinMission, leaveMission, missionSpot, runOf, startMission, updMissions };
