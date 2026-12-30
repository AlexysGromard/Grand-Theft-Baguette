// Histoire de Josiane, la boulangère : la guerre de la baguette contre PainPain.
import { SHOPS } from '../../world/places.js';

const shop = SHOPS.find((s) => s.name.includes('Chez Josiane'));

export default {
  id: 'josiane',
  name: 'Josiane',
  emoji: '🥖',
  color: '#e8862b',
  // sur le trottoir, à côté de la porte de sa boulangerie (assez loin pour ne pas gêner l'entrée)
  at: { x: Math.round(shop.dx - 64), y: shop.b.y0 + 26 },
  look: {
    skin: '#f1c9a5',
    shirt: '#e8862b',
    pants: '#4a3b2c',
    hair: '#a8763e',
    hairStyle: 'long',
    size: 0.96,
  },
  barks: ['Chaud devant !', "Le surgelé, c'est la mort.", 'Viens là, toi.'],
  unlock: () => true,
  lockedText: '',
  missions: [],
};
