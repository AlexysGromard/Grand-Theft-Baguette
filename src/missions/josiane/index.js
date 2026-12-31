// Histoire de Josiane, la boulangère : la guerre de la baguette contre PainPain.
import { JOSIANE_LOOK, SHOP as shop } from './common.js';
import j1 from './j1.js';
import j2 from './j2.js';
import j3 from './j3.js';

export default {
  id: 'josiane',
  name: 'Josiane',
  emoji: '🥖',
  color: '#e8862b',
  // sur le trottoir, à côté de la porte de sa boulangerie (assez loin pour ne pas gêner l'entrée)
  at: { x: Math.round(shop.dx - 64), y: shop.b.y0 + 26 },
  look: JOSIANE_LOOK,
  barks: ['Chaud devant !', "Le surgelé, c'est la mort.", 'Viens là, toi.'],
  unlock: () => true,
  lockedText: '',
  missions: [j1, j2, j3],
};
