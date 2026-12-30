// Histoire de Rocco, le type en imper : le Sourire, puis sa copie.
import { LOUVRE } from '../../world/city.js';

export default {
  id: 'rocco',
  name: 'Rocco',
  emoji: '🧥',
  color: '#8a7560',
  // cour Napoléon, à l'ouest de la grande pyramide
  at: { x: LOUVRE.pyramid.x - 104, y: LOUVRE.pyramid.y + 70 },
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
  missions: [],
};
