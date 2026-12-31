// La finale « 14 Juillet » : les quatre réunis au Trocadéro, quand leurs histoires sont finies.
import dede from '../dede/index.js';
import josiane from '../josiane/index.js';
import pastis from '../pastis/index.js';
import rocco from '../rocco/index.js';
import f from './f.js';
import { FINALE_AT } from './spot.js';

export default {
  id: 'finale',
  name: 'Finale',
  emoji: '🇫🇷',
  color: '#0055a4',
  at: FINALE_AT,
  look: null, // pas de personnage dans la rue avant la mission
  unlock: (done) =>
    [josiane, pastis, rocco, dede].every((s) => s.missions.length && s.missions.every((m) => done[m.id])),
  lockedText: 'Finis les quatre histoires',
  missions: [f],
};
