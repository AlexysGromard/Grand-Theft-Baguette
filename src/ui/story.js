// La campagne vue par l'interface : répliques, bandeau d'étape, choix, personnages présents en ville et
// actions envoyées (act, validées par le serveur en ligne). Le moteur des missions est dans systems/missions.js.
import { sfxBeep } from '../audio/audio.js';
import { emit } from '../core/events.js';
import { S, player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { act } from '../game/act.js';
import { goToPlace } from '../game/gps.js';
import { storyById as storyOf } from '../missions/registry.js';
import { clockText } from '../systems/daynight.js';
import { streetPos } from '../systems/homes.js';
import { missionSpot } from '../systems/missions.js';
import { offMap } from '../world/interiors.js';
import { inCall } from './call.js';
import { choicePad, makeStepWatch, makeTalk, makeToastGate } from './missionView.js';

const talk = makeTalk(),
  watch = makeStepWatch(),
  gate = makeToastGate();
// ce que dit la dernière image : réplique en cours, bandeau, messages à montrer
const view = { line: null, banner: null, toasts: [] };
let lastTime = 0,
  chosen = null; // numéro du choix auquel on vient de répondre : il disparaît sans attendre le serveur

/** Choix proposé au joueur, ou null. Celui d'un équipier (c.wait : qui choisit) se lit sans se répondre. */
const choice = () => {
  const c = player.choice;
  return c && !c.wait && c.n !== chosen ? c : null;
};
/** Question posée au meneur, que l'équipier voit en attendant, ou null. */
const othersChoice = () => (player.choice?.wait ? player.choice : null);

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
  const before = talk.log.at(-1);
  talk.feed(player.talk, clockText(S.clock));
  // SMS et appels : le téléphone sonne (ui/phone.js)
  for (let i = talk.log.length - 1; i >= 0 && talk.log[i] !== before; i--)
    if (talk.log[i].kind === 'sms' || talk.log[i].kind === 'call') emit('talkPhone', talk.log[i]);
  view.line = talk.current(time);
  const m = player.mission;
  view.banner = watch(m, missionTarget()?.dist ?? null, time, !!S.big || !!S.over);
  if (view.banner?.fresh) chime(view.banner.again);
  view.toasts = gate(S.toasts, !!view.line || !!choice(), dt);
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
    if (!r) chosen = null; // pas pris en compte (réseau, refus) : on le repropose
  });
  return true;
}

/** Boutons de la manette qui répondent aux options, dans l'ordre. */
const choiceButtons = (n) => choicePad(n, inCall());

/** Bouton de la croix enfoncé pendant un choix : vrai s'il lui a servi. */
function choosePad(button) {
  const c = choice();
  if (!c) return false;
  const i = choiceButtons(c.options.length).indexOf(button);
  return i >= 0 && choose(i);
}

/* ---------- liste « Missions » ---------- */

/** « Rejouer » : le personnage repropose la mission ; on met le GPS sur lui. Renvoie le message à montrer. */
async function askReplay(id) {
  const r = await act('mission', { k: 'replay', id });
  if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return 'Impossible pour le moment.';
  goToPlace({ x: r.x, y: r.y, label: r.label });
  return `Va voir ${r.label}.`;
}

const abortMission = () => act('mission', { k: 'abort' });

/** Indice de la touche E devant un personnage (mission à lancer ou à rejouer, équipe à rejoindre). */
const storyHint = () => missionSpot(player)?.hint ?? '';

/** Distance en unités d'un point à soi, pour les listes. */
const distFrom = (p) => {
  const P = streetPos(pp());
  return hyp(p.x - P.x, p.y - P.y);
};

export {
  abortMission,
  askReplay,
  choice,
  choiceButtons,
  choose,
  choosePad,
  distFrom,
  missionTarget,
  othersChoice,
  storyHint,
  storyOf,
  talk,
  updStory,
  view as storyView,
};
