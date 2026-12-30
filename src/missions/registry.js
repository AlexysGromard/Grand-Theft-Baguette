// Les histoires de la campagne (pur). Format d'une histoire et d'une mission : README.md.
import dede from './dede/index.js';
import finale from './finale/index.js';
import josiane from './josiane/index.js';
import pastis from './pastis/index.js';
import rocco from './rocco/index.js';

const STORIES = [josiane, pastis, rocco, dede];
const FINALE = finale;
const ALL = [...STORIES, FINALE];

const storyById = (id) => ALL.find((s) => s.id === id) || null;
/** La mission `id` et son histoire, ou null. */
function findMission(id) {
  for (const story of ALL) {
    const mission = story.missions.find((m) => m.id === id);
    if (mission) return { story, mission };
  }
  return null;
}
const missionIds = () => ALL.flatMap((s) => s.missions.map((m) => m.id));

export { ALL, FINALE, STORIES, findMission, missionIds, storyById };
