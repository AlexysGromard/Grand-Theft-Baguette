// La campagne vue par l'interface : répliques, bandeau d'étape, choix, personnages présents en ville et
// actions envoyées (act, validées par le serveur en ligne). Le moteur des missions est dans systems/missions.js.
import { sfxBeep } from '../audio/audio.js';
import { S, player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { act } from '../game/act.js';
import { goToPlace } from '../game/gps.js';
import { toast } from '../game/objectives.js';
import { missionMarkers } from '../missions/progress.js';
import { ALL, storyById } from '../missions/registry.js';
import { clockText } from '../systems/daynight.js';
import { streetPos } from '../systems/homes.js';
import { missionSpot } from '../systems/missions.js';
import { offMap } from '../world/interiors.js';
import { choicePad, makeStepWatch, makeTalk, makeToastGate } from './missionView.js';

const storyOf = storyById;
const REPLAY_AT = 100; // distance au personnage où « Rejouer » se redemande

const talk = makeTalk(),
  watch = makeStepWatch(),
  gate = makeToastGate();
// ce que dit la dernière image : réplique en cours, bandeau, messages à montrer
const view = { line: null, banner: null, toasts: [] };
let lastTime = 0,
  chosen = null, // numéro du choix auquel on vient de répondre : il disparaît sans attendre le serveur
  replay = null, // « Rejouer » demandé de loin : { id, at }
  folk = [];

/** Choix proposé au joueur, ou null. */
const choice = () => {
  const c = player.choice;
  return c && c.n !== chosen ? c : null;
};

/** Destination de l'étape en cours, et la distance jusqu'à elle (null si elle n'est pas comparable). */
function missionTarget() {
  const t = player.mission?.target;
  if (!t) return null;
  // hors de la carte (intérieur d'un monument), la distance n'a de sens que depuis le même lieu
  const inside = offMap(t.x, t.y),
    P = inside ? pp() : streetPos(pp()),
    known = !inside || offMap(P.x, P.y);
  return { ...t, dist: known ? hyp(t.x - P.x, t.y - P.y) : null };
}

const chime = (again) => {
  const notes = again ? [660, 660] : [523, 659, 784];
  notes.forEach((f, i) => setTimeout(() => sfxBeep(f, 0.14, 'triangle', 0.14), i * 110));
};

/** À chaque image (hud.js). */
function updStory() {
  const time = S.time,
    dt = Math.min(3, Math.max(0, time - lastTime));
  lastTime = time;
  talk.feed(player.talk, clockText(S.clock));
  view.line = talk.current(time);
  const m = player.mission;
  view.banner = watch(m, missionTarget()?.dist ?? null, time, !!S.big || !!S.over);
  if (view.banner?.fresh) chime(view.banner.again);
  view.toasts = gate(S.toasts, !!view.line || !!choice(), dt);
  updReplay();
}

/* ---------- choix ---------- */

/** Répond au choix en cours par l'option `i` (touche i + 1). */
function choose(i) {
  const c = choice(),
    o = c?.options[i];
  if (!o) return false;
  chosen = c.n;
  sfxBeep(880, 0.08, 'triangle', 0.12);
  act('mission', { k: 'choose', id: o.id, n: c.n }).then((r) => {
    if (r?.ok === false) {
      chosen = null; // refusé : on le repropose
      if (r.msg) toast(r.msg);
    }
  });
  return true;
}

/** Bouton de la croix (left, up, right) enfoncé pendant un choix : vrai s'il lui a servi. */
function choosePad(button) {
  const c = choice();
  if (!c) return false;
  const i = choicePad(c.options.length).indexOf(button);
  return i >= 0 && choose(i);
}

/* ---------- personnages en ville ---------- */

/**
 * Personnages à dessiner : ceux qui ont une mission sur la carte. Pendant sa mission, on garde les derniers
 * connus, sauf celui de l'histoire en cours quand il accompagne le joueur (il est alors un acteur).
 */
function storyFolk() {
  const m = player.mission;
  if (!m) return (folk = missionMarkers(player));
  const escorted = m.markers?.some((k) => k.kind === 'ally');
  return folk.filter((f) => !(escorted && f.story === m.story));
}

/* ---------- missions déjà réussies ---------- */

/**
 * « Rejouer » : le personnage repropose la mission. S'il est loin, le moteur renvoie sa place : on y met le GPS,
 * et on redemande en arrivant si le choix n'a pas été retenu. Renvoie le message à montrer.
 */
async function askReplay(id) {
  const r = await act('mission', { k: 'replay', id });
  if (!r) return 'Pas de réponse.';
  if (r.ok === false) return r.msg || 'Impossible pour le moment.';
  const story = ALL.find((s) => s.missions.some((m) => m.id === id));
  if (Number.isFinite(r.x) && Number.isFinite(r.y)) {
    replay = { id, at: { x: r.x, y: r.y } };
    goToPlace({ x: r.x, y: r.y, label: r.label || story?.name });
    return `Va voir ${story?.name ?? 'ton contact'}.`;
  }
  return r.msg || `${story?.name ?? 'Ton contact'} t'attend.`;
}

/** Arrivé près du personnage à qui rejouer une mission : on la lui redemande. */
function updReplay() {
  if (!replay) return;
  const P = pp();
  if (player.mission || player.replay === replay.id) replay = null;
  else if (!player.car && hyp(replay.at.x - P.x, replay.at.y - P.y) < REPLAY_AT) {
    const { id } = replay;
    replay = null;
    act('mission', { k: 'replay', id });
  }
}

/** Indice de la touche E devant un personnage (mission à lancer, à rejouer ou équipe à rejoindre). */
const storyHint = () => missionSpot(player)?.hint ?? '';

const abortMission = () => act('mission', { k: 'abort' });

/** Distance en unités d'un point à soi, pour les listes. */
const distFrom = (p) => {
  const P = streetPos(pp());
  return hyp(p.x - P.x, p.y - P.y);
};

export {
  abortMission,
  askReplay,
  choice,
  choose,
  choosePad,
  distFrom,
  missionTarget,
  storyFolk,
  storyHint,
  storyOf,
  talk,
  updStory,
  view as storyView,
};
