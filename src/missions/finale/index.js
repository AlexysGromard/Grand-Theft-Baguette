// La finale « 14 Juillet » : les quatre réunis au Trocadéro, quand leurs histoires sont finies.
import { blocks } from '../../world/city.js';
import dede from '../dede/index.js';
import josiane from '../josiane/index.js';
import pastis from '../pastis/index.js';
import rocco from '../rocco/index.js';

const troca = blocks.flat().find((b) => b.type === 'trocadero');

export default {
  id: 'finale',
  name: '14 Juillet',
  emoji: '🇫🇷',
  color: '#0055a4',
  // trottoir sud du Trocadéro, face à la Seine
  at: { x: (troca.x0 + troca.x1) / 2, y: troca.y1 - 22 },
  look: null, // pas de personnage dans la rue avant la mission
  unlock: (done) =>
    [josiane, pastis, rocco, dede].every((s) => s.missions.length && s.missions.every((m) => done[m.id])),
  lockedText: 'Finis les quatre histoires',
  missions: [],
};
