// Histoire du commandant Pastis : sa retraite à La Baule, par tous les moyens.
import { POLICE_DOOR } from '../../world/places.js';

export default {
  id: 'pastis',
  name: 'Commandant Pastis',
  emoji: '🥜',
  color: '#2e6fd8',
  // devant le commissariat central, à quelques pas de la porte
  at: { x: POLICE_DOOR.x + 110, y: POLICE_DOOR.y + 6 },
  look: {
    skin: '#e0ac80',
    shirt: '#1b2740',
    pants: '#222',
    hair: '#888',
    hairStyle: 'chauve',
    size: 1.06,
  },
  barks: ['Je prépare ma retraite.', 'Trois semaines. Trois petites semaines.', 'Circulez.'],
  unlock: () => true,
  lockedText: '',
  missions: [],
};
