// Histoire de Dédé la Mèche, artificier viré : le bouquet contre les drones.
import { blocks } from '../../world/city.js';
import d1 from './d1.js';
import d2 from './d2.js';

const champ = blocks.flat().find((b) => b.name === 'Champ-de-Mars');

export default {
  id: 'dede',
  name: 'Dédé la Mèche',
  emoji: '🎆',
  color: '#d83a3a',
  // trottoir nord du Champ-de-Mars, côté Seine
  at: { x: (champ.x0 + champ.x1) / 2, y: champ.y0 + 24 },
  look: {
    skin: '#f5d6b8',
    shirt: '#c0392b',
    pants: '#3b4a6b',
    hair: '#888',
    hairStyle: 'court',
    size: 1,
  },
  barks: ['HEIN ?', "J'ai encore trois doigts et demi.", 'Le 14, ça va péter.'],
  // ouvert après trois missions réussies, quelles qu'elles soient
  unlock: (done) => Object.keys(done).length >= 3,
  lockedText: 'Réussis 3 missions',
  missions: [d1, d2],
};
