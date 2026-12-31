// La campagne : disponibilité des missions (pur), personnages à leur place et moteur.
import { afterEach, describe, expect, it } from 'vitest';
import { missionList, missionMarkers } from '../src/missions/progress.js';
import { ALL, STORIES } from '../src/missions/registry.js';
import { sanitizeInv, sanitizeStory } from '../src/game/saveFormat.js';
import { insideSolid, nearestBlock } from '../src/world/city.js';

const mission = (id, reward = 1000) => ({ id, title: id.toUpperCase(), pitch: '', reward, risk: 'faible' });
const player = (over = {}) => ({
  story: { done: {}, cd: {}, flags: {} },
  busy: {},
  wanted: 0,
  job: null,
  heist: null,
  mission: null,
  replay: null,
  ...over,
});

describe('campagne : progression', () => {
  const saved = ALL.map((s) => s.missions);
  const fill = () => {
    ALL.forEach((s) => (s.missions = [])); // les vraies missions des histoires ne comptent pas ici
    STORIES[0].missions = [mission('j1'), mission('j2')];
    STORIES[3].missions = [mission('d1')];
  };
  afterEach(() => ALL.forEach((s, i) => (s.missions = saved[i])));

  it('ne marque que la prochaine mission de chaque histoire, avec la raison du blocage', () => {
    fill();
    const marks = (pl) => Object.fromEntries(missionMarkers(pl).map((m) => [m.id, m.locked]));
    expect(marks(player())).toEqual({ j1: null, d1: 'Réussis 3 missions' });
    expect(marks(player({ wanted: 2 })).j1).toBe('Tu es recherché');
    expect(marks(player({ busy: { josiane: 'Karim' } })).j1).toBe('Karim est dessus');
    const pl = player();
    Object.assign(pl.story, { done: { j1: true }, cd: { j2: 5 * 60 * 60 } });
    expect(marks(pl).j2).toBe('Reviens dans 5 min');
    expect(missionMarkers(player({ mission: {} }))).toEqual([]);
  });

  it('propose de rejouer à 40 % et liste les missions verrouillées', () => {
    fill();
    const pl = player({ replay: 'j1' });
    pl.story.done.j1 = true;
    expect(missionMarkers(pl)[0]).toMatchObject({ id: 'j1', reward: 400, replay: true, locked: null });
    const josiane = missionList(pl)[0].missions;
    expect(josiane.map((m) => m.state)).toEqual(['done', 'next']);
    expect(missionList(player())[0].missions[1]).toMatchObject({ state: 'locked' });
  });

  it('place chaque personnage sur un trottoir, hors des obstacles', () => {
    for (const { id, at } of ALL) {
      expect(insideSolid(at.x, at.y), id).toBe(false);
      const { trees, ptrees } = nearestBlock(at.x, at.y);
      const tree = Math.min(...[...trees, ...ptrees].map(([x, y]) => Math.hypot(x - at.x, y - at.y)));
      expect(tree, `${id} derrière un arbre`).toBeGreaterThan(30);
      if (id === 'rocco') continue; // cour du Louvre
      const b = nearestBlock(at.x, at.y),
        edge = Math.min(at.x - b.x0, b.x1 - at.x, at.y - b.y0, b.y1 - at.y);
      expect(edge >= 0 && edge <= 40, id).toBe(true);
    }
  });

  it('ne garde de la sauvegarde que des missions connues et des valeurs bornées', () => {
    const story = sanitizeStory(
      {
        done: { j1: true, triche: true },
        cd: { j1: 1e12, j2: -5 },
        flags: { gege: 'sauve', x: '<b>', n: 2.5 },
        at: {
          j1: { step: 'acte2', vars: { renforts: 'farine', n: 2, o: {}, s: '<i>' } },
          j2: { step: '<b>' },
        },
      },
      ['j1', 'j2'],
    );
    expect(story).toEqual({
      done: { j1: true },
      cd: { j1: 108000 },
      flags: { gege: 'sauve' },
      at: { j1: { step: 'acte2', vars: { renforts: 'farine', n: 2 } } },
    });
    const inv = sanitizeInv(JSON.parse('{"croissant": 250, "demi": 1.5, "__proto__": 3, "A": 1}'));
    expect(inv).toEqual({ croissant: 99 });
  });
});
