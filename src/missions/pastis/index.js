// Histoire du commandant Pastis : sa retraite à La Baule, par tous les moyens.
import { PASTIS_AT } from './common.js';
import p1 from './p1.js';
import p2 from './p2.js';
import p3 from './p3.js';

export default {
  id: 'pastis',
  name: 'Commandant Pastis',
  emoji: '🥜',
  color: '#2e6fd8',
  // devant le commissariat central, à quelques pas de la porte
  at: PASTIS_AT,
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
  missions: [p1, p2, p3],
};
