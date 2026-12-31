// Histoire de Rocco, le type en imper : le Sourire, puis sa copie.
import r1 from './r1.js';
import r2 from './r2.js';
import { ROCCO } from './spot.js';

export default {
  id: 'rocco',
  name: 'Rocco',
  emoji: '🧥',
  color: '#8a7560',
  at: ROCCO,
  look: {
    skin: '#c68863',
    shirt: '#b59d74',
    pants: '#2a2a2a',
    hair: '#111',
    hairStyle: 'court',
    hat: 'beret',
    size: 1.02,
  },
  barks: ['Psst...', 'On ne se connaît pas.', 'Petit format, grand sourire.'],
  unlock: () => true,
  lockedText: '',
  missions: [r1, r2],
};
