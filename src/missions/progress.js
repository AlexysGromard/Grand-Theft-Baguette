// Progression de la campagne (pur) : ce qui est disponible, les marqueurs de carte et la liste « Missions ».
// Lit pl.story (sauvegardé), pl.busy (histoires jouées par un autre, et '@lieu' pour les lieux pris, rempli par
// le moteur), pl.replay (mission à rejouer choisie dans la liste) et pl.mission (partie en cours).
import { ALL, FINALE } from './registry.js';

const MIN = 60 * 60; // en images
const FAIL_CD = 3 * MIN; // posé dès le lancement : recharger la partie ne le contourne pas
const WIN_CD = 10 * MIN;
const FINALE_CD = 30 * MIN;
const REPLAY_RATE = 0.4;
const FINALE_REPLAY = 15000;
/** Objets de mission qu'un joueur peut porter (m.carry), visibles des autres. */
const CARRY = ['dossier', 'toile', 'mallette'];

const freshStory = () => ({ done: {}, cd: {}, flags: {}, at: {} });

/** Prochaine mission de l'histoire (la première non réussie), ou null si elle est finie. */
const nextOf = (story, done) => story.missions.find((m) => !done[m.id]) || null;

/** Mission que propose le personnage : celle à rejouer si on l'a choisie, sinon la prochaine. */
function offered(pl, story) {
  return (
    story.missions.find((m) => m.id === pl.replay && pl.story.done[m.id]) || nextOf(story, pl.story.done)
  );
}

/** Raison affichée quand le lieu d'une mission (mission.place) est pris par une autre histoire. */
const placeReason = (name) => `Lieu occupé : ${name || 'un joueur'} y mène une autre mission`;

/** Pourquoi `mission` ne peut pas être lancée par `pl` maintenant (texte affiché), ou null. */
function lockReason(pl, story, mission) {
  const { done, cd } = pl.story;
  if (!story.unlock(done)) return story.lockedText;
  const next = nextOf(story, done);
  if (!done[mission.id] && mission !== next) return `Finis d'abord « ${next.title} »`;
  const own = mission.locked?.(pl);
  if (own) return own;
  if (cd[mission.id] > 0) return `Reviens dans ${Math.ceil(cd[mission.id] / MIN)} min`;
  if (pl.busy?.[story.id]) return `${pl.busy[story.id]} est dessus`;
  if (mission.place && pl.busy?.[`@${mission.place}`]) return placeReason(pl.busy[`@${mission.place}`]);
  if (pl.wanted > 0) return 'Tu es recherché';
  if (pl.mission || (pl.job && pl.job.kind !== 'mission') || pl.heist) return "Finis d'abord ton boulot";
  return null;
}

/** Ce que rapporte `mission` à qui la rejoue (ou la joue hors de son ordre, en équipe). */
const replayReward = (story, mission) =>
  story === FINALE ? FINALE_REPLAY : Math.round(mission.reward * REPLAY_RATE);

/** Prime de `mission` pour `pl` : pleine la première fois, réduite quand on la rejoue. */
function rewardFor(pl, story, mission) {
  return pl.story.done[mission.id] ? replayReward(story, mission) : mission.reward;
}

/** Progression à enregistrer : une partie en cours compte comme un échec si la page ou la connexion tombe. */
function storyToSave(pl) {
  const id = pl.mission?.id;
  if (!id) return pl.story;
  return { ...pl.story, cd: { ...pl.story.cd, [id]: Math.max(FAIL_CD, pl.story.cd[id] || 0) } };
}

/**
 * Armes à enregistrer : celles prêtées par une mission (pl.lent, état d'avant le prêt) n'en font jamais partie,
 * quel que soit le moment de la sauvegarde. Sert aussi à les reprendre à la fin de la mission.
 */
function armsToSave(pl) {
  if (!pl.lent) return { weapon: pl.weapon, owned: pl.owned, ammo: pl.ammo };
  const owned = { ...pl.owned },
    ammo = { ...pl.ammo };
  for (const [w, was] of Object.entries(pl.lent)) {
    if (Object.hasOwn(ammo, w)) ammo[w] = Math.min(ammo[w], was.ammo);
    if (!was.owned) owned[w] = false;
  }
  return { weapon: owned[pl.weapon] ? pl.weapon : 'fists', owned, ammo };
}

/** Tenue à enregistrer : la sienne, pas celle qu'une mission lui prête (pl.lentLook, voir m.dress). */
const lookToSave = (pl) => (pl.lentLook && pl.look === pl.lentLook.as ? pl.lentLook.look : pl.look);

/** Les icônes des missions sur les cartes : au plus une par histoire, aucune pendant une partie. */
function missionMarkers(pl) {
  if (pl.mission) return [];
  const out = [];
  for (const story of ALL) {
    const m = offered(pl, story);
    if (!m || (story === FINALE && !story.unlock(pl.story.done))) continue;
    out.push({
      story: story.id,
      id: m.id,
      x: story.at.x,
      y: story.at.y,
      emoji: story.emoji,
      color: story.color,
      name: story.name,
      title: m.title,
      pitch: m.pitch,
      reward: rewardFor(pl, story, m),
      risk: m.risk,
      locked: lockReason(pl, story, m),
      replay: !!pl.story.done[m.id],
    });
  }
  return out;
}

/** La liste « Missions », par histoire : réussies (rejouables), la prochaine et les verrouillées. */
function missionList(pl) {
  return ALL.map((story) => {
    const next = nextOf(story, pl.story.done);
    return {
      story: story.id,
      name: story.name,
      emoji: story.emoji,
      color: story.color,
      x: story.at.x,
      y: story.at.y,
      missions: story.missions.map((m) => {
        const done = !!pl.story.done[m.id];
        return {
          id: m.id,
          title: m.title,
          pitch: m.pitch,
          risk: m.risk,
          reward: rewardFor(pl, story, m),
          state: done ? 'done' : m === next && story.unlock(pl.story.done) ? 'next' : 'locked',
          locked: lockReason(pl, story, m),
        };
      }),
    };
  });
}

export {
  CARRY,
  FAIL_CD,
  armsToSave,
  FINALE_CD,
  FINALE_REPLAY,
  REPLAY_RATE,
  WIN_CD,
  freshStory,
  lockReason,
  lookToSave,
  missionList,
  missionMarkers,
  nextOf,
  offered,
  placeReason,
  replayReward,
  rewardFor,
  storyToSave,
};
